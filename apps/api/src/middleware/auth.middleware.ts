import { eq } from "drizzle-orm";
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { requireEnv } from "../config.ts";
import { db } from "../db/index.ts";
import { usersTable } from "../db/schema.ts";

export type AuthenticatedUser = { id: number; email: string };
export type AuthLocals = { user: AuthenticatedUser };

export const userProtect: RequestHandler = async (req, res, next) => {
  const token = req.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  const secret = requireEnv("JWT_ACCESS_SECRET");
  let decoded: unknown;
  try {
    decoded = jwt.verify(token, secret, { algorithms: ["HS256"] });
  } catch {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  if (typeof decoded !== "object" || decoded === null || !("id" in decoded)
      || typeof decoded.id !== "number" || !Number.isSafeInteger(decoded.id) || decoded.id < 1) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  const [user] = await db.select({ id: usersTable.id, email: usersTable.email })
    .from(usersTable).where(eq(usersTable.id, decoded.id)).limit(1);
  if (!user) {
    res.status(401).json({ message: "Unauthorized" });
    return;
  }

  (res.locals as AuthLocals).user = user;
  next();
};
