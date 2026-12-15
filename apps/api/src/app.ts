import { resolve } from "node:path";
import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import rateLimit from "express-rate-limit";
import morgan from "morgan";
import indexRouter from "./routes/index.router.ts";

const handleRequestError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const status = typeof error === "object" && error !== null && "status" in error
    ? error.status
    : undefined;

  if (status === 400) {
    res.status(400).json({ message: "Invalid request body" });
    return;
  }
  if (status === 413) {
    res.status(413).json({ message: "Request body is too large" });
    return;
  }

  console.error("API request failed:", error instanceof Error ? error.name : "Unknown error");
  res.status(500).json({ message: "Something went wrong" });
};

export function createApp() {
  const app = express();
  if (process.env.RENDER === "true") app.set("trust proxy", 1);
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
  });

  app.use(cors({ origin: process.env.WEB_ORIGIN || process.env.RENDER_EXTERNAL_URL || "*" }));
  app.use(express.json());
  app.use("/api", limiter);
  app.use(morgan("dev"));
  app.get("/healthz", (_req, res) => res.json({ status: "ok" }));
  app.use("/api", indexRouter);
  if (process.env.SERVE_WEB === "true") {
    const web = resolve(import.meta.dirname, "../../web/dist");
    app.use(express.static(web));
    app.get(["/chat", "/chat/:id", "/sign-in", "/sign-up"], (_req, res) => {
      res.sendFile(resolve(web, "index.html"));
    });
  }
  app.use((_req, res) => res.status(404).json({ message: "Not found" }));
  app.use(handleRequestError);

  return app;
}
