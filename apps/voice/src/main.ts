import "dotenv/config";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { cli, defineAgent, ServerOptions, voice } from "@livekit/agents";
import * as elevenlabs from "@livekit/agents-plugin-elevenlabs";
import * as silero from "@livekit/agents-plugin-silero";
import { streamApiTurn, type VoiceChat } from "./api-turn.ts";

export default defineAgent({
  prewarm: async (proc) => {
    proc.userData.vad = await silero.VAD.load();
  },

  entry: async (ctx) => {
    const voiceId = process.env.ELEVENLABS_VOICE_ID;
    if (!process.env.ELEVEN_API_KEY || !voiceId) {
      throw new Error("Set ELEVEN_API_KEY and ELEVENLABS_VOICE_ID for voice mode.");
    }

    let chat: VoiceChat;
    if (ctx.isFakeJob && process.env.NODE_ENV !== "production") {
      const chatId = process.env.VOICE_CONSOLE_CHAT_ID;
      const token = process.env.VOICE_CONSOLE_ACCESS_TOKEN;
      if (!chatId || !token) {
        throw new Error("Set VOICE_CONSOLE_CHAT_ID and VOICE_CONSOLE_ACCESS_TOKEN for terminal mode.");
      }
      chat = { chatId, token, room: `console-${randomUUID()}`, consoleMode: true };
    } else {
      const metadata = JSON.parse(ctx.job.metadata || "{}");
      if (
        typeof metadata.chatId !== "string"
        || typeof metadata.room !== "string"
        || typeof metadata.turnToken !== "string"
        || metadata.room !== ctx.job.room?.name
      ) {
        throw new Error("Start voice mode with the authenticated chat voice-session endpoint.");
      }
      chat = { chatId: metadata.chatId, token: metadata.turnToken, room: metadata.room };
    }

    const session = new voice.AgentSession({
      stt: new elevenlabs.STT({ model: "scribe_v2_realtime" }),
      tts: new elevenlabs.TTS({ model: "eleven_flash_v2_5", voiceId }),
      vad: ctx.proc.userData.vad as silero.VAD,
      turnDetection: "vad",
      turnHandling: { preemptiveGeneration: { enabled: false } },
    });

    await session.start({
      room: ctx.room,
      agent: voice.Agent.create({
        instructions: "You are the voice interface for the chat service.",

        async *llmNode(_ctx, chatContext) {
          const message = chatContext.items.findLast((item) =>
            item.type === "message" && item.role === "user"
          );
          if (message?.type !== "message" || !message.textContent?.trim()) return;

          const controller = new AbortController();
          try {
            for await (const event of streamApiTurn(chat, message.id, message.textContent, controller.signal)) {
              if (event.type === "delta" && event.text) yield event.text;
              if (event.type === "done" && !chat.consoleMode) {
                // The UI can reload its transcript once it receives the committed IDs.
                await ctx.room.localParticipant?.sendText(JSON.stringify({
                  chatId: event.chatId,
                  turnId: event.turnId,
                }), { topic: "chat.turn.saved" }).catch(() => undefined);
              }
            }
          } finally {
            controller.abort();
          }
        },
      }),
    });
    await ctx.connect();
  },
});

cli.runApp(new ServerOptions({
  agent: fileURLToPath(import.meta.url),
  agentName: process.env.LIVEKIT_AGENT_NAME || "chat-voice",
}));
