import bcrypt from "bcrypt";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { Request, Response } from "express";
import { eq } from "drizzle-orm";
import { usersTable } from "../db/schema.ts";
import { db } from "../db/index.ts";

const register = async (req: Request, res: Response) => {
  const { email, password } = req.body;
  try {
    const user = (await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.email, email)))[0];
    if (user) return res.status(400).json({ message: "User already exists" });
    const hashedPassword = await bcrypt.hash(password, 12);
    await db.insert(usersTable).values({
      email,
      passwordHash: hashedPassword,
    });
    return res.status(201).json({ message: "User registered successfully" });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Something went wrong" });
  }
};


const login = async (req: Request, res: Response) => {
  const { email, password } = req.body;
  try {
    const user = (await db.select({ id: usersTable.id, email: usersTable.email, passwordHash: usersTable.passwordHash }).from(usersTable).where(eq(usersTable.email, email)))[0];
    if (!user) return res.status(400).json({ message: "User does not exist" });
    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch)
      return res.status(400).json({ message: "Incorrect password" });
    const access_token = jwt.sign({ id: user.id, email: user.email }, process.env.JWT_ACCESS_SECRET!, {
      expiresIn: "1d"
    });
    return res.status(200).json({
      access_token,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Something went wrong" });
  }
};

export default { register, login };
