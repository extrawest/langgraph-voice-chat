import { Router } from "express";
import authController from "../controllers/auth.controller.ts";
import { userProtect, type AuthLocals } from "../middleware/auth.middleware.ts";

const router = Router();

router.post("/sign-in", authController.login);
router.post("/sign-up", authController.register);
router.get("/me", userProtect, (_req, res) => {
  const { user } = res.locals as AuthLocals;
  res.set("Cache-Control", "no-store").json({ user });
});

export default router;
