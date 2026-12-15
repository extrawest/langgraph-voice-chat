import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import type { Request, Response } from "express";
import { embedText } from "../agent/embeddings.ts";
import { rememberTurn } from "../agent/memory.ts";
import { runTurn } from "../agent/run-turn.ts";
import { markRemembered, findTurn, getOwnedChat, listMessages, recallMessages, saveTurn, type Message } from "./repository.ts";

const activeTurns = new Set<string>();
const maxTextLength = 12_000;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
}

function openStream(res: Response) {
  res.status(200).set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
}

async function sendEvent(res: Response, event: { type: string } & Record<string, unknown>, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (res.destroyed || res.writableEnded) return;
  if (!res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)) {
    await once(res, "drain", { signal });
  }
}

async function optionalResult<T>(operation: Promise<T>, timeout: number): Promise<T | undefined> {
  const timer = new AbortController();
  try {
    return await Promise.race([operation, delay(timeout, undefined, { signal: timer.signal, ref: false })]);
  } catch {
    return undefined;
  } finally {
    timer.abort();
  }
}

export async function streamChatTurn(req: Request, res: Response, source: Message["source"]) {
  const user = res.locals.user as { id: number } | undefined;
  const { chatId } = req.params;
  const text: unknown = req.body?.text;
  const requestId: unknown = req.body?.requestId;
  if (!user) {
    res.status(401).json({ message: "Sign in to continue." });
    return;
  }
  if (!isUuid(chatId)) {
    res.status(400).json({ message: "Invalid chat ID." });
    return;
  }
  if (typeof text !== "string" || !text.trim() || text.length > maxTextLength) {
    res.status(400).json({ message: `Message text must contain 1 to ${maxTextLength} characters.` });
    return;
  }
  if (requestId !== undefined && !isUuid(requestId)) {
    res.status(400).json({ message: "Invalid request ID." });
    return;
  }

  const userId = String(user.id);
  const id = chatId.toLowerCase();
  const userText = text.trim();
  const turnId = requestId?.toLowerCase() ?? randomUUID();
  const chat = await getOwnedChat(userId, id);
  if (!chat) {
    res.status(404).json({ message: "Chat not found." });
    return;
  }

  const turnKey = `${userId}:${id}`;
  if (activeTurns.has(turnKey)) {
    res.status(409).json({ message: "A reply is already being generated for this chat." });
    return;
  }
  activeTurns.add(turnKey);
  const disconnect = new AbortController();
  const timeout = AbortSignal.timeout(120_000);
  const signal = AbortSignal.any([disconnect.signal, timeout]);
  const cancel = () => disconnect.abort();
  res.once("close", cancel);

  try {
    const previous = requestId ? await findTurn(userId, id, turnId) : [];
    const previousUser = previous.find((message) => message.role === "user");
    const previousAssistant = previous.find((message) => message.role === "assistant");
    if (previousUser && (previousUser.text !== userText || previousUser.source !== source)) {
      res.status(409).json({ message: "This request ID already belongs to a different message." });
      return;
    }

    signal.throwIfAborted();
    openStream(res);
    if (previousUser && previousAssistant) {
      await sendEvent(res, { type: "delta", text: previousAssistant.text }, signal);
      await sendEvent(res, { type: "done", chatId: id, turnId, messages: previous }, signal);
      return;
    }

    const warnings: string[] = [];
    const pendingUserVector = optionalResult(embedText(userText), 5_000);
    const retryPosition = previousUser?.position ?? (previousAssistant ? previousAssistant.position - 1 : undefined);
    const { messages: recent, nextBefore } = await listMessages(userId, id, 30, retryPosition);
    let older: Message[] = [];
    if (nextBefore !== null) {
      const userVector = await pendingUserVector;
      if (userVector) {
        try {
          older = await recallMessages(userId, id, userVector, nextBefore);
        } catch {
          warnings.push("history_search_unavailable");
        }
      }
    }

    signal.throwIfAborted();
    const messages = [...older, ...recent].map(({ role, text }) => ({ role, text }));
    let reply = "";
    for await (const event of runTurn({ userId, chatId: id, messages, text: userText, source, signal })) {
      if (event.type === "delta") reply += event.text;
      if (event.type === "tool" && event.status === "failed" && !warnings.includes("tool_failed")) {
        warnings.push("tool_failed");
      }
      await sendEvent(res, event, signal);
    }
    if (!reply.trim()) throw new Error("The model returned an empty reply.");
    signal.throwIfAborted();

    const [userVector, assistantVector] = await Promise.all([
      pendingUserVector,
      optionalResult(embedText(reply), 5_000),
    ]);
    if (!userVector || !assistantVector) warnings.push("embeddings_unavailable");
    signal.throwIfAborted();
    const saved = await saveTurn({
      groupId: userId,
      chat,
      turnId,
      source,
      position: retryPosition ?? (recent.at(-1)?.position ?? 0) + 1,
      userText,
      assistantText: reply,
      userVector: userVector ?? null,
      assistantVector: assistantVector ?? null,
    });

    const remembered = await optionalResult(
      rememberTurn(userId, userText).then(() => markRemembered(saved[0].id)).then(() => true),
      10_000,
    );
    if (!remembered) warnings.push("memory_unavailable");

    await sendEvent(res, { type: "done", chatId: id, turnId, messages: saved, warnings }, disconnect.signal);
  } catch (error) {
    if (disconnect.signal.aborted) return;
    if (!res.headersSent) throw error;
    console.error("Chat turn failed", { chatId: id, turnId, error: error instanceof Error ? error.name : "Unknown" });
    await sendEvent(res, {
      type: "error",
      message: timeout.aborted ? "The reply took too long. Try again." : "The reply could not be completed. Try again.",
    }, disconnect.signal);
  } finally {
    activeTurns.delete(turnKey);
    res.off("close", cancel);
    if (res.headersSent && !res.writableEnded && !res.destroyed) res.end();
  }
}
