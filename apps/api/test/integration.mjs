import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { QdrantClient } from "@qdrant/js-client-rest";
import { createApp } from "../src/app.ts";
import { db } from "../src/db/index.ts";
import { recallMemories } from "../src/agent/memory.ts";
import { retryPending, listMessages, saveTurn, recallMessages } from "../src/chats/repository.ts";

test("authenticated chat, isolation and history", async (t) => {
  const server = createApp().listen(0, "127.0.0.1");
  t.after(async () => { server.close(); await db.$client.end(); });
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  async function request(path, token, body, status = 200) {
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status, path + " returned " + response.status);
    return response;
  }
  async function login(email) {
    const credentials = { email, password: randomUUID() };
    await request("/auth/sign-up", "", credentials, 201);
    return (await (await request("/auth/sign-in", "", credentials)).json()).access_token;
  }
  const a = await login("one@example.org");
  const b = await login("two@example.org");
  const create = async () => (await (await request("/chats", a, { title: "Integration" }, 201)).json()).chat;
  const chat = await create();
  const path = "/chats/" + chat.id;
  await request("/chats", "", undefined, 401);
  await request(path + "/messages", b, undefined, 404);
  await request(path + "/turns", b, { text: "hello" }, 404);
  await request(path + "/voice-session", b, {}, 404);
  await request("/internal/voice" + path + "/turns", a, { text: "hello" }, 401);
  await request("/chats?cursor=oops", a, undefined, 400);
  const q = new QdrantClient({ url: process.env.QDRANT_URL });
  const collection = await q.getCollection("chats");
  assert.equal(collection.payload_schema.group_id.params.is_tenant, true);
  assert.equal(collection.config.params.vectors.embedding.size, 768);
  await q.upsert("chats", { wait: true, points: Array.from({ length: 105 }, () => ({
    id: randomUUID(), vector: {}, payload: { group_id: "1", kind: "chat", title: "Tie", created_at: 1, updated_at: 1 },
  })) });
  const ids = [];
  let cursor = null;
  do {
    const page = await (await request("/chats" + (cursor ? "?cursor=" + cursor : ""), a)).json();
    ids.push(...page.chats.map(c => c.id));
    cursor = page.nextCursor;
    assert.ok(ids.length <= 106);
  } while (cursor);
  assert.equal(new Set(ids).size, 106);
  assert.deepEqual((await (await request("/chats", b)).json()).chats, []);
  const vector = Array(768).fill(0.1);
  const turn = { chat, groupId: "1", turnId: randomUUID(), source: "voice", position: 1,
    userText: "Question", assistantText: "Answer", userVector: vector, assistantVector: vector };
  await saveTurn(turn);
  await saveTurn(turn);
  assert.equal((await listMessages("1", chat.id, 5)).messages.length, 2);
  assert.equal((await recallMessages("1", chat.id, vector, 3)).length, 2);
  assert.equal((await recallMessages("2", chat.id, vector, 3)).length, 0);
  const pending = await saveTurn({ ...turn, turnId: randomUUID(), position: 3, userVector: null });
  const restored = [];
  const retry = () => retryPending(async () => vector, async (group, text) => { restored.push([group, text]); }, Date.now() + 180_000);
  await retry();
  await retry();
  assert.deepEqual(restored, [["1", "Question"], ["1", "Question"]]);
  const [repaired] = await q.retrieve("chats", { ids: [pending[0].id], with_vector: true });
  assert.equal(repaired.vector.embedding.length, 768);
  assert.equal(repaired.payload.memory_due, -1);
  assert.equal(repaired.payload.vector_due, -1);
  if (process.env.LIVE_AI !== "1") return;

  await t.test("live streaming and cross-chat memory", async () => {
    async function ask(text) {
      const fresh = await create();
      const result = await request("/chats/" + fresh.id + "/turns", a, { text });
      const events = (await result.text()).split("\n").filter(l => l.startsWith("data: ")).map(l => JSON.parse(l.slice(6)));
      assert.equal(events.at(-1)?.type, "done");
      assert.deepEqual(events.at(-1).warnings, []);
      const deltas = events.filter(e => e.type === "delta");
      assert.ok(deltas.length > 0);
      assert.equal(deltas.map(e => e.text).join(""), events.at(-1).messages[1].text);
      return events;
    }
    await ask("Please remember that my favorite hobby is underwater basket weaving.");
    const question = "What is my favorite hobby?";
    assert.match((await recallMemories("1", question)).join(" "), /basket/i);
    assert.deepEqual(await recallMemories("2", question), []);
    assert.match((await ask(question)).at(-1).messages[1].text, /basket/i);
    for (const [name, prompt] of [
      ["tavily_search", "Use Tavily search for the IANA example domains and cite a URL."],
      ["firecrawl_scrape", "Use Firecrawl to scrape https://example.com and summarize the page."],
    ]) {
      // Space out full graph runs on low per-minute provider quotas.
      await new Promise(resolve => setTimeout(resolve, 32_000));
      const events = await ask(prompt);
      assert.ok(events.some(e => e.type === "tool" && e.name === name && e.status === "completed"), name);
    }
  });
});
