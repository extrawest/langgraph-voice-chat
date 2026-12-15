import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { once } from "node:events";

test("production web routes serve the SPA and keep API errors separate", {
  skip: !existsSync(new URL("../../web/dist/index.html", import.meta.url)),
}, async t => {
  process.env.DATABASE_URL = "postgresql://localhost/unused";
  process.env.SERVE_WEB = "true";
  const { createApp } = await import("../src/app.ts");
  const server = createApp().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  for (const path of ["/", "/sign-in", "/chat", "/chat/example"]) {
    assert.match(await (await fetch(base + path)).text(), /id="root"/);
  }
  assert.equal((await fetch(base + "/api/missing")).status, 404);
  assert.equal((await fetch(base + "/api/chats")).status, 401);
  assert.equal((await fetch(base + "/healthz")).status, 200);
});
