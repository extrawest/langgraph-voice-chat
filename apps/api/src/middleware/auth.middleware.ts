import jwt from "jsonwebtoken";
import { db } from "../db/index.ts";
import { eq } from 'drizzle-orm';
import { usersTable } from "../db/schema.ts";
import type { NextFunction, Request, Response } from "express";

export const userProtect = async (req: Request & { user: { id: number, email: string } }, res: Response, next: NextFunction) => {
  const { access_token } = req.cookies;
  if (!access_token) return res.status(401).json({ message: "Unauthorized" });
  else {
    try {
      const decoded = jwt.verify(access_token, process.env.JWT_ACCESS_SECRET!);
      const user = await db.select({ id: usersTable.id, email: usersTable.email }).from(usersTable).where(eq(usersTable.id, decoded.id)).limit(1);
      if (!user) return res.status(401).json({ message: "Unauthorized" });
      req.user = user[0];
      next();
    } catch (error) {
      console.log(error);
      return res.status(401).json({ message: "Unauthorized, invalid token" });
    }
  }
};
