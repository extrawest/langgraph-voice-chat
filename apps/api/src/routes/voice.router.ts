import { randomUUID } from "node:crypto";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { AccessToken, AgentDispatchClient, TrackSource } from "livekit-server-sdk";
import { getOwnedChat } from "../chats/repository.ts";
import { isUuid, streamChatTurn } from "../chats/stream-turn.ts";
import { userProtect } from "../middleware/auth.middleware.ts";

const router = Router();
const voiceTurnAudience = "voice-turn";

router.post("/chats/:chatId/voice-session", userProtect, async (req, res) => {
  const user = res.locals.user;
  if (!isUuid(req.params.chatId)) {
    return res.status(400).json({ message: "Invalid chat ID." });
  }
  const chatId = req.params.chatId.toLowerCase();
  const chat = await getOwnedChat(String(user.id), chatId);

  if (!chat) {
    return res.status(404).json({ message: "Chat not found." });
  }

  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, JWT_ACCESS_SECRET } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET || !JWT_ACCESS_SECRET) {
    return res.status(503).json({ message: "Voice mode is not configured." });
  }

  const room = `voice-${randomUUID()}`;
  const agentName = process.env.LIVEKIT_AGENT_NAME || "chat-voice";
  const dispatchUrl = new URL(LIVEKIT_URL);
  if (dispatchUrl.protocol === "ws:") dispatchUrl.protocol = "http:";
  if (dispatchUrl.protocol === "wss:") dispatchUrl.protocol = "https:";

  const browserUrl = new URL(LIVEKIT_URL);
  if (browserUrl.protocol === "http:") browserUrl.protocol = "ws:";
  if (browserUrl.protocol === "https:") browserUrl.protocol = "wss:";

  // The participant token grants microphone access to one room. The worker's token
  // is sent separately in dispatch metadata and is scoped to one chat.
  const accessToken = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
    identity: `user-${user.id}`,
    ttl: "10m",
  });
  accessToken.addGrant({
    room,
    roomJoin: true,
    canPublishSources: [TrackSource.MICROPHONE],
    canSubscribe: true,
    canPublishData: false,
  });
  const token = await accessToken.toJwt();
  const turnToken = jwt.sign({ chatId }, JWT_ACCESS_SECRET, {
    algorithm: "HS256",
    audience: voiceTurnAudience,
    subject: String(user.id),
    expiresIn: "1h",
  });

  const dispatch = new AgentDispatchClient(dispatchUrl.toString(), LIVEKIT_API_KEY, LIVEKIT_API_SECRET);
  await dispatch.createDispatch(room, agentName, {
    metadata: JSON.stringify({ chatId, room, turnToken }),
    deployment: process.env.LIVEKIT_AGENT_DEPLOYMENT,
  });

  return res.set("Cache-Control", "no-store").status(201).json({
    serverUrl: browserUrl.toString(),
    token,
    room,
  });
});

router.post("/internal/voice/chats/:chatId/turns", async (req, res) => {
  const token = req.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!token || !secret) {
    return res.status(401).json({ message: "Unauthorized." });
  }

  let userId: number;
  try {
    const claims = jwt.verify(token, secret, {
      audience: voiceTurnAudience,
      algorithms: ["HS256"],
    });
    if (typeof claims !== "object" || !isUuid(req.params.chatId) || claims.chatId !== req.params.chatId.toLowerCase()) {
      return res.status(401).json({ message: "Unauthorized." });
    }

    userId = Number(claims.sub);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      return res.status(401).json({ message: "Unauthorized." });
    }
  } catch {
    return res.status(401).json({ message: "Unauthorized." });
  }

  res.locals.user = { id: userId };
  await streamChatTurn(req, res, "voice");
});

export default router;
