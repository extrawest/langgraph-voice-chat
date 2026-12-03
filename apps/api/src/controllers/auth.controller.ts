import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { requireEnv } from "../config.ts";
import { db } from "../db/index.ts";
import { usersTable } from "../db/schema.ts";

function readCredentials(body: unknown) {
  if (typeof body !== "object" || body === null || !("email" in body) || !("password" in body)) {
    return;
  }
  if (typeof body.email !== "string" || typeof body.password !== "string") {
    return;
  }

  const email = body.email.trim();
  if (email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || body.password.length === 0) {
    return;
  }

  return { email, password: body.password };
}

const register: RequestHandler = async (req, res) => {
  const credentials = readCredentials(req.body);
  if (!credentials || credentials.password.length < 8 || Buffer.byteLength(credentials.password) > 72) {
    res.status(400).json({ message: "Provide a valid email and a password of at least 8 characters and at most 72 bytes" });
    return;
  }

  const { email, password } = credentials;
  const passwordHash = await bcrypt.hash(password, 12);
  const inserted = await db.insert(usersTable)
    .values({ email, passwordHash })
    .onConflictDoNothing({ target: usersTable.email })
    .returning({ id: usersTable.id });

  if (inserted.length === 0) {
    res.status(409).json({ message: "User already exists" });
    return;
  }

  res.status(201).json({ message: "User registered successfully" });
};

const login: RequestHandler = async (req, res) => {
  const credentials = readCredentials(req.body);
  if (!credentials) {
    res.status(400).json({ message: "Provide a valid email and password" });
    return;
  }

  const { email, password } = credentials;
  const [user] = await db.select({
    id: usersTable.id,
    email: usersTable.email,
    passwordHash: usersTable.passwordHash,
  }).from(usersTable).where(eq(usersTable.email, email)).limit(1);

  if (!user || !await bcrypt.compare(password, user.passwordHash)) {
    res.status(401).json({ message: "Invalid email or password" });
    return;
  }

  const access_token = jwt.sign({ id: user.id, email: user.email }, requireEnv("JWT_ACCESS_SECRET"), {
    algorithm: "HS256",
    expiresIn: "1d",
    subject: String(user.id),
  });

  res.set("Cache-Control", "no-store").json({ access_token });
};

export default { register, login };
