import test from "node:test";
import assert from "node:assert/strict";
import { initializeLogger, llm, voice } from "@livekit/agents";
import { ChatLLM } from "../src/chat-llm.ts";
import { streamApiTurn } from "../src/api-turn.ts";

initializeLogger({ pretty: false });
const chat = { chatId: "example", token: "scoped-token", room: "room" };
const frame = (data) => "data: " + JSON.stringify(data) + "\r\n\r\n";

for (const consoleMode of [true, false]) {
  test(consoleMode ? "terminal turns use the user route" : "room turns notify the UI after commit", async t => {
    const saved = [];
    const adapter = new ChatLLM({ ...chat, consoleMode }, async (...args) => { saved.push(args); });
    const session = new voice.AgentSession({ llm: adapter });
    const chatCtx = llm.ChatContext.empty();
    chatCtx.addMessage({ role: "user", content: "old message" });
    chatCtx.addMessage({ role: "user", content: "latest message" });
    const requests = [];
    t.mock.method(globalThis, "fetch", async (url, options) => {
      requests.push([url.pathname, options.headers.Authorization, JSON.parse(options.body)]);
      const bytes = new TextEncoder().encode(frame({ type: "delta", text: "Hello " }) +
        frame({ type: "delta", text: "🌎" }) + frame({ type: "done", chatId: "example", turnId: "turn" }));
      return new Response(new ReadableStream({
        start(controller) {
          for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
          controller.close();
        },
      }));
    });
    const chunks = await Array.fromAsync(session.llm.chat({ chatCtx }));
    assert.deepEqual(chunks.map(c => c.delta.content), ["Hello ", "🌎"]);
    assert.deepEqual(saved, consoleMode ? [] : [["example", "turn"]]);
    const [[path, authorization, body]] = requests;
    assert.equal(path, (consoleMode ? "/api" : "/api/internal/voice") + "/chats/example/turns");
    assert.equal(authorization, "Bearer scoped-token");
    assert.equal(body.source, "voice");
    assert.equal(body.text, "latest message");
    await Array.fromAsync(session.llm.chat({ chatCtx }));
    assert.equal(requests[1][2].requestId, body.requestId);
  });
}

test("truncated streams cannot report a committed turn", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response(frame({ type: "delta", text: "partial" })));
  await assert.rejects(Array.fromAsync(streamApiTurn(chat, "id", "text", new AbortController().signal)), /before the turn was saved/);
});
