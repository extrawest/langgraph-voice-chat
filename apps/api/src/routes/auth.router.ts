import Router from "express"
import authController from "../controllers/auth.controller.ts";

const router = Router();

router.post("/sign-in", authController.login);
router.post("/sign-up", authController.register);

export default router
