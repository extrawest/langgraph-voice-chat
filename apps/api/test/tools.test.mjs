import test from "node:test";
import assert from "node:assert/strict";
import { createTools } from "../src/agent/tools.ts";
import { isUuid } from "../src/chats/stream-turn.ts";

process.env.LANGSMITH_TRACING = "false";
process.env.FIRECRAWL_API_KEY = "test";
process.env.TAVILY_API_KEY = "test";

test("MCP failures reject instead of producing successful tool results", async t => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("network unavailable"); });
  const tools = createTools();
  assert.deepEqual(tools.map(tool => tool.name), ["tavily_search", "firecrawl_scrape"]);
  await assert.rejects(tools[0].invoke({ query: "test" }), /temporarily unavailable/);
  await assert.rejects(tools[1].invoke({ url: "https://example.com" }), /temporarily unavailable/);
});

test("a private URL is rejected before invoking Firecrawl", async t => {
  const network = t.mock.method(globalThis, "fetch", async () => { throw new Error(); });
  await assert.rejects(createTools()[1].invoke({ url: "http://127.0.0.1" }), /public website/);
  assert.equal(network.mock.callCount(), 0);
});

test("chat IDs must be UUIDs", () => {
  assert.ok(isUuid(crypto.randomUUID()));
  for (const input of [null, undefined, "123", "../another-chat", {}, ["test"]]) assert.equal(isUuid(input), false);
});
