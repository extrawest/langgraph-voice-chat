import { Router } from "express";
import { createChat, getOwnedChat, listChats, listMessages } from "../chats/repository.ts";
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

router.get("/", async (_req, res) => {
  const chats = await listChats(String(res.locals.user.id));
  res.json({ chats });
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

router.post("/:chatId/turns", (req, res) => streamChatTurn(req, res, "text"));

export default router;
