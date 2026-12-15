import { Router } from "express";
import { type ChatCursor, createChat, getOwnedChat, listChats, listMessages } from "../chats/repository.ts";
import { isUuid, streamChatTurn } from "../chats/stream-turn.ts";
import { userProtect } from "../middleware/auth.middleware.ts";

const router = Router();
router.use(userProtect);

router.post("/", async (req, res) => {
  const title: unknown = req.body?.title ?? "New chat";
  if (typeof title !== "string" || !title.trim() || title.length > 120) {
    return res.status(400).json({ message: "Chat title must contain 1 to 120 characters." });
  }

  const chat = await createChat(String(res.locals.user.id), title.trim());
  return res.status(201).json({ chat });
});

router.get("/", async (req, res) => {
  let cursor: ChatCursor | undefined;
  if (req.query.cursor !== undefined) {
    try {
      const raw = req.query.cursor;
      if (typeof raw !== "string") throw new Error();
      const value = JSON.parse(Buffer.from(raw, "base64url").toString());
      if (!Number.isSafeInteger(value.at) || !Array.isArray(value.seen) ||
          !value.seen.length || !value.seen.every(isUuid)) throw new Error();
      cursor = value;
    } catch {
      return res.status(400).json({ message: "Invalid chat cursor." });
    }
  }
  res.json(await listChats(String(res.locals.user.id), cursor));
});

router.get("/:chatId/messages", async (req, res) => {
  const { chatId } = req.params;
  const { before } = req.query;
  if (!isUuid(chatId)) return res.status(400).json({ message: "Invalid chat ID." });
  if (before !== undefined && (typeof before !== "string" || !/^\d+$/.test(before) || !Number.isSafeInteger(Number(before)))) {
    return res.status(400).json({ message: "Invalid message cursor." });
  }

  const userId = String(res.locals.user.id);
  const id = chatId.toLowerCase();
  if (!(await getOwnedChat(userId, id))) return res.status(404).json({ message: "Chat not found." });
  const page = await listMessages(userId, id, 50, before === undefined ? undefined : Number(before));
  return res.json(page);
});

router.post("/:chatId/turns", (req, res) => streamChatTurn(req, res, req.body?.source === "voice" ? "voice" : "text"));

export default router;
