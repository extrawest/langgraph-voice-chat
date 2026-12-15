import { createHash, randomUUID } from "node:crypto";
import { QdrantClient, type Schemas } from "@qdrant/js-client-rest";
import { EMBEDDING_DIMENSIONS } from "../agent/embeddings.ts";

export type Chat = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
};

export type Message = {
  id: string;
  chatId: string;
  turnId: string;
  role: "user" | "assistant";
  source: "text" | "voice";
  text: string;
  position: number;
  createdAt: number;
};

const vectorName = "embedding";
const dimensions = EMBEDDING_DIMENSIONS;
const collection = process.env.QDRANT_COLLECTION || "chats";
let client: QdrantClient | undefined;
let collectionReady: Promise<void> | undefined;

async function prepareCollection(qdrant: QdrantClient) {
  if (!(await qdrant.collectionExists(collection)).exists) {
    try {
      await qdrant.createCollection(collection, {
        vectors: { [vectorName]: { size: dimensions, distance: "Cosine" } },
      });
    } catch (error) {
      // Another server can create the collection between the check and the write.
      if (!(await qdrant.collectionExists(collection)).exists) throw error;
    }
  }

  const details = await qdrant.getCollection(collection);
  const vectors = details.config.params.vectors as
    | Record<string, { size?: number; distance?: string }>
    | undefined;
  if (vectors?.[vectorName]?.size !== dimensions || vectors[vectorName].distance !== "Cosine") {
    throw new Error("The Qdrant chat collection needs a named 768-dimensional cosine embedding vector.");
  }

  const fields = {
    group_id: { type: "keyword", is_tenant: true },
    kind: "keyword",
    chat_id: "keyword",
    turn_id: "keyword",
    updated_at: "integer",
    position: "integer",
    vector_due: "integer",
    memory_due: "integer",
  } satisfies Record<string, Schemas["CreateFieldIndex"]["field_schema"]>;
  for (const [field_name, field_schema] of Object.entries(fields)) {
    if (field_name in details.payload_schema) continue;
    await qdrant.createPayloadIndex(collection, { field_name, field_schema, wait: true });
  }
}

async function getQdrant() {
  client ??= new QdrantClient({
    url: process.env.QDRANT_URL || "http://localhost:6333",
    apiKey: process.env.QDRANT_API_KEY || undefined,
    timeout: 10_000,
  });
  collectionReady ??= prepareCollection(client).catch((error: unknown) => {
    collectionReady = undefined;
    throw error;
  });
  await collectionReady;
  return client;
}

function forTenant(groupId: string, kind: "chat" | "message", chatId?: string) {
  const must: Schemas["Condition"][] = [
    { key: "group_id", match: { value: groupId } },
    { key: "kind", match: { value: kind } },
  ];
  if (chatId) must.push({ key: "chat_id", match: { value: chatId.toLowerCase() } });
  return must;
}

function readChat(point: Schemas["Record"]): Chat {
  const payload = point.payload;
  if (
    typeof point.id !== "string" ||
    typeof payload?.title !== "string" ||
    typeof payload.created_at !== "number" ||
    typeof payload.updated_at !== "number"
  ) throw new Error("Qdrant returned an invalid chat.");

  return {
    id: point.id,
    title: payload.title,
    createdAt: payload.created_at,
    updatedAt: payload.updated_at,
  };
}

function readMessage(point: Schemas["Record"]): Message {
  const payload = point.payload;
  if (
    typeof point.id !== "string" ||
    typeof payload?.chat_id !== "string" ||
    typeof payload.turn_id !== "string" ||
    typeof payload.text !== "string" ||
    typeof payload.position !== "number" ||
    typeof payload.created_at !== "number" ||
    (payload.role !== "user" && payload.role !== "assistant") ||
    (payload.source !== "text" && payload.source !== "voice")
  ) throw new Error("Qdrant returned an invalid chat message.");

  return {
    id: point.id,
    chatId: payload.chat_id,
    turnId: payload.turn_id,
    role: payload.role,
    source: payload.source,
    text: payload.text,
    position: payload.position,
    createdAt: payload.created_at,
  };
}

export async function createChat(groupId: string, title: string): Promise<Chat> {
  const qdrant = await getQdrant();
  const now = Date.now();
  const chat = { id: randomUUID(), title, createdAt: now, updatedAt: now };
  const stored = await qdrant.upsert(collection, {
    wait: true,
    points: [{
      id: chat.id,
      vector: {},
      payload: { kind: "chat", group_id: groupId, chat_id: chat.id, title, created_at: now, updated_at: now },
    }],
  });
  if (stored.status !== "completed") throw new Error("Qdrant did not confirm that the chat was saved.");
  return chat;
}

export type ChatCursor = { at: number; seen: string[] };

export async function listChats(groupId: string, cursor?: ChatCursor) {
  const qdrant = await getQdrant();
  const must = forTenant(groupId, "chat");
  if (cursor) must.push({ key: "updated_at", range: { lte: cursor.at } });
  // Qdrant ordered scroll is inclusive. Exclude only already returned IDs
  // at the boundary, so chats sharing a millisecond are never skipped.
  const { points } = await qdrant.scroll(collection, {
    filter: { must, must_not: cursor ? [{ has_id: cursor.seen }] : [] },
    order_by: { key: "updated_at", direction: "desc" },
    limit: 51,
    with_payload: true,
  });
  const chats = points.slice(0, 50).map(readChat);
  const at = chats.at(-1)?.updatedAt;
  let nextCursor: string | null = null;
  if (points.length > 50 && at !== undefined) {
    const seen = chats.filter(chat => chat.updatedAt === at).map(chat => chat.id);
    if (cursor?.at === at) seen.push(...cursor.seen);
    nextCursor = Buffer.from(JSON.stringify({ at, seen })).toString("base64url");
  }
  return { chats, nextCursor };
}

export async function getOwnedChat(groupId: string, chatId: string): Promise<Chat | null> {
  const qdrant = await getQdrant();
  const { points } = await qdrant.scroll(collection, {
    filter: { must: forTenant(groupId, "chat", chatId) },
    limit: 1,
    with_payload: true,
  });
  return points[0] ? readChat(points[0]) : null;
}

export async function listMessages(groupId: string, chatId: string, limit: number, before?: number) {
  const qdrant = await getQdrant();
  const must = forTenant(groupId, "message", chatId);
  if (before !== undefined) must.push({ key: "position", range: { lt: before } });
  const { points } = await qdrant.scroll(collection, {
    filter: { must },
    order_by: { key: "position", direction: "desc" },
    limit: limit + 1,
    with_payload: true,
  });
  const messages = points.slice(0, limit).map(readMessage).reverse();
  return {
    messages,
    nextBefore: points.length > limit ? messages[0]?.position ?? null : null,
  };
}

export async function findTurn(groupId: string, chatId: string, turnId: string): Promise<Message[]> {
  const qdrant = await getQdrant();
  const { points } = await qdrant.scroll(collection, {
    filter: { must: [...forTenant(groupId, "message", chatId), { key: "turn_id", match: { value: turnId } }] },
    limit: 2,
    with_payload: true,
  });
  return points.map(readMessage).sort((a, b) => a.position - b.position);
}

export async function recallMessages(groupId: string, chatId: string, vector: number[], before: number) {
  const qdrant = await getQdrant();
  const { points } = await qdrant.query(collection, {
    using: vectorName,
    query: vector,
    filter: { must: [...forTenant(groupId, "message", chatId), { key: "position", range: { lt: before } }] },
    limit: 3,
    score_threshold: 0.35,
    with_payload: true,
  });
  return points.map(readMessage).sort((a, b) => a.position - b.position);
}

function messagePointId(groupId: string, chatId: string, turnId: string, role: Message["role"]): string {
  const hash = createHash("sha256").update(JSON.stringify([groupId, chatId, turnId, role])).digest("hex");
  // A deterministic UUID lets a retry upsert the same points after an ambiguous write failure.
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export async function saveTurn(input: {
  groupId: string;
  chat: Chat;
  turnId: string;
  source: Message["source"];
  position: number;
  userText: string;
  assistantText: string;
  userVector: number[] | null;
  assistantVector: number[] | null;
}): Promise<[Message, Message]> {
  const qdrant = await getQdrant();
  const { groupId, chat, turnId, source, position } = input;
  const now = Date.now();
  const user: Message = {
    id: messagePointId(groupId, chat.id, turnId, "user"), chatId: chat.id, turnId, source,
    role: "user", position, text: input.userText, createdAt: now,
  };
  const assistant: Message = {
    id: messagePointId(groupId, chat.id, turnId, "assistant"), chatId: chat.id, turnId, source,
    role: "assistant", position: position + 1, text: input.assistantText, createdAt: now,
  };
  const points: Schemas["PointStruct"][] = [user, assistant].map((message) => {
    const vector = message.role === "user" ? input.userVector : input.assistantVector;
    return {
      id: message.id,
      vector: vector ? { [vectorName]: vector } : {},
      payload: {
        ...(vector ? {} : { vector_due: now + 120_000 }),
        ...(message.role === "user" ? { memory_due: now + 120_000 } : {}),
        kind: "message", group_id: groupId, chat_id: chat.id, turn_id: turnId,
        source, role: message.role, position: message.position, text: message.text, created_at: now,
      },
    };
  });
  points.push({
    id: chat.id,
    vector: {},
    payload: {
      kind: "chat", group_id: groupId, chat_id: chat.id, title: chat.title,
      created_at: chat.createdAt, updated_at: now,
    },
  });
  const stored = await qdrant.upsert(collection, { points, wait: true });
  if (stored.status !== "completed") throw new Error("Qdrant did not confirm that the turn was saved.");
  return [user, assistant];
}

// Due times are stored with each message so an API restart cannot lose work.
// A negative due time means the operation finished or exhausted its retries.
export async function markRemembered(id: string) {
  const qdrant = await getQdrant();
  await qdrant.setPayload(collection, { points: [id], payload: { memory_due: -1 }, wait: true });
}

export async function retryPending(
  embed: (text: string) => Promise<number[]>,
  remember: (userId: string, text: string) => Promise<void>,
  now = Date.now(),
) {
  const qdrant = await getQdrant();
  for (const key of ["vector_due", "memory_due"] as const) {
    const { points } = await qdrant.scroll(collection, {
      filter: { must: [{ key, range: { gte: 0, lte: now } }, { key: "kind", match: { value: "message" } }] },
      order_by: { key, direction: "asc" },
      with_payload: true,
      limit: 5,
    });
    for (const point of points) {
      const message = readMessage(point);
      const group = point.payload?.group_id;
      if (typeof group !== "string" || message.id !== messagePointId(group, message.chatId, message.turnId, message.role)) continue;
      const attempts = Number(point.payload?.[key + "_attempts"] ?? 0) + 1;
      try {
        if (key === "memory_due") {
          if (message.role !== "user") continue;
          await remember(group, message.text);
          await markRemembered(message.id);
        } else {
          const vector = await embed(message.text);
          await qdrant.updateVectors(collection, {
            points: [{ id: message.id, vector: { [vectorName]: vector } }], wait: true,
          });
          await qdrant.setPayload(collection, { points: [message.id], payload: { vector_due: -1 }, wait: true });
        }
      } catch {
        const due = attempts >= 6 ? -1 : now + 60_000 * 2 ** attempts;
        await qdrant.setPayload(collection, {
          points: [message.id], payload: { [key]: due, [key + "_attempts"]: attempts }, wait: true,
        });
        console.warn("Chat recovery failed", { id: message.id, key, attempts, due });
      }
    }
  }
}
