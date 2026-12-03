import Router from "express"
import authRouter from "./auth.router.ts"
import chatRouter from "./chat.router.ts"
import voiceRouter from "./voice.router.ts"

const router = Router();

router.use("/auth", authRouter);
router.use(voiceRouter);
router.use("/chats", chatRouter);

export default router
