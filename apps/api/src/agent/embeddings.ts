import { GoogleGenAI } from "@google/genai";

export const EMBEDDING_DIMENSIONS = 768;
export const GEMINI_EMBEDDING_MODEL = "gemini-embedding-2";

let client: GoogleGenAI | undefined;

export function getGeminiApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is required to use Gemini.");
  return apiKey;
}

export function getGeminiChatModel(): string {
  return process.env.GEMINI_CHAT_MODEL || "gemini-3.1-flash-lite";
}

// An embedding is a numeric representation of text that Qdrant can compare.
export async function embedText(text: string): Promise<number[]> {
  client ??= new GoogleGenAI({ apiKey: getGeminiApiKey() });
  const result = await client.models.embedContent({
    model: GEMINI_EMBEDDING_MODEL,
    contents: text,
    config: { outputDimensionality: EMBEDDING_DIMENSIONS },
  });
  const values = result.embeddings?.[0]?.values;
  if (values?.length !== EMBEDDING_DIMENSIONS || !values.every(Number.isFinite)) {
    throw new Error("Gemini returned an invalid embedding.");
  }
  return values;
}
