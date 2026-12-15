import { startRecovery } from "./chats/recovery.ts";
import { createApp } from "./app.ts";
import { requireEnv } from "./config.ts";

const configuredPort = process.env.PORT ?? "5000";
const port = Number(configuredPort);
if (!/^\d+$/.test(configuredPort) || !Number.isInteger(port) || port > 65535) {
  throw new Error("PORT must be an integer between 0 and 65535.");
}

requireEnv("JWT_ACCESS_SECRET");
const app = createApp();
const server = app.listen(port, (error) => {
  if (error) {
    console.error(`Could not start the API on port ${port}: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  startRecovery();
  const address = server.address();
  if (address && typeof address === "object") {
    console.log(`API is listening on port ${address.port}`);
  }
});
