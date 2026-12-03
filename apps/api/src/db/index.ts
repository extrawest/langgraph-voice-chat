import { drizzle } from "drizzle-orm/node-postgres";
import { requireEnv } from "../config.ts";

export const db = drizzle(requireEnv("DATABASE_URL"));
