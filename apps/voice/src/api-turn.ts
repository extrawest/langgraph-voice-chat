import { createHash } from "node:crypto";

export type VoiceChat = {
  chatId: string;
  token: string;
  room: string;
  consoleMode?: boolean;
};

type TurnEvent = {
  type?: string;
  text?: string;
  message?: string;
  chatId?: string;
  turnId?: string;
};

function requestIdForMessage(room: string, messageId: string): string {
  const bytes = createHash("sha256").update(room).update("\0").update(messageId).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function* streamApiTurn(
  chat: VoiceChat,
  messageId: string,
  text: string,
  signal: AbortSignal,
): AsyncGenerator<TurnEvent> {
  const baseUrl = process.env.CHAT_API_URL || "http://localhost:5000";
  const path = chat.consoleMode ? "/api/chats" : "/api/internal/voice/chats";
  const url = new URL(`${path}/${encodeURIComponent(chat.chatId)}/turns`, baseUrl);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${chat.token}`,
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify({ text, source: "voice", requestId: requestIdForMessage(chat.room, messageId) }),
    signal,
  });

  if (!response.ok || !response.body) {
    throw new Error(`The chat turn failed (HTTP ${response.status}).`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Network chunks may split an event in the middle of a line.
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        const data = frame.split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).trimStart())
          .join("\n");
        if (!data) continue;

        const event: TurnEvent = JSON.parse(data);
        if (event.type === "error") {
          throw new Error(event.message || "The chat turn failed.");
        }
        yield event;
        if (event.type === "done") return;
      }
    }
    throw new Error("The chat stream closed before the turn was saved.");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
