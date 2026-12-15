import { DEFAULT_API_CONNECT_OPTIONS, llm } from "@livekit/agents";
import { streamApiTurn, type VoiceChat } from "./api-turn.ts";

type Saved = (chatId: string, turnId: string) => Promise<void>;
type Options = Parameters<llm.LLM["chat"]>[0];

// LiveKit schedules replies only when the session has an LLM. The API owns
// history, tool execution and memory, so forward only the latest utterance.
export class ChatLLM extends llm.LLM {
  readonly chatSession: VoiceChat;
  readonly onSaved: Saved;

  constructor(chat: VoiceChat, onSaved: Saved) {
    super();
    this.chatSession = chat;
    this.onSaved = onSaved;
  }

  label() { return "langgraph-api"; }

  chat(options: Options) {
    return new ChatStream(this, options);
  }
}

class ChatStream extends llm.LLMStream {
  private readonly adapter: ChatLLM;

  constructor(adapter: ChatLLM, options: Options) {
    super(adapter, { ...options, connOptions: options.connOptions ?? DEFAULT_API_CONNECT_OPTIONS });
    this.adapter = adapter;
  }

  protected async run() {
    const message = this.chatCtx.items.findLast((item) => item.type === "message" && item.role === "user");
    if (message?.type !== "message" || !message.textContent?.trim()) return;
    const { chatSession, onSaved } = this.adapter;
    const signal = this.abortController.signal;
    for await (const event of streamApiTurn(chatSession, message.id, message.textContent, signal)) {
      if (event.type === "delta" && event.text) {
        this.queue.put({ id: message.id, delta: { role: "assistant", content: event.text } });
      }
      if (event.type === "done" && !chatSession.consoleMode && event.chatId && event.turnId) {
        await onSaved(event.chatId, event.turnId).catch(() => console.warn("Could not notify chat UI."));
      }
    }
  }
}
