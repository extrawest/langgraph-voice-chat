const apiBaseUrl = (
  import.meta.env.VITE_API_BASE_URL?.trim() || (import.meta.env.PROD ? "/api" : "http://localhost:5000/api")
).replace(/\/+$/, "")

export type Chat = {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

export type ChatMessage = {
  id: string
  chatId: string
  turnId: string
  role: "user" | "assistant"
  source: "text" | "voice"
  text: string
  position: number
  createdAt: number
}

export type ChatTurnEvent =
  | { type: "delta"; text: string }
  | { type: "tool"; name: string; status: "started" | "completed" | "failed" }
  | { type: "done"; chatId: string; turnId: string; messages: ChatMessage[]; warnings?: string[] }
  | { type: "error"; message: string }

type Credentials = { email: string; password: string }

type RequestOptions = {
  token?: string
  body?: unknown
  signal?: AbortSignal
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

async function request(path: string, { token, body, signal }: RequestOptions = {}) {
  const headers = new Headers()
  if (token) headers.set("Authorization", `Bearer ${token}`)
  if (body !== undefined) headers.set("Content-Type", "application/json")

  const response = await fetch(`${apiBaseUrl}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })

  if (!response.ok) {
    const error: unknown = await response.json().catch(() => null)
    const message = typeof error === "object" && error !== null && "message" in error
      && typeof error.message === "string" ? error.message : ""
    throw new ApiError(response.status, message || `The request failed (${response.status}).`)
  }

  return response
}

export async function signIn(credentials: Credentials): Promise<string> {
  const response = await request("/auth/sign-in", { body: credentials })
  const { access_token } = await response.json()
  if (typeof access_token !== "string" || !access_token) {
    throw new Error("The API did not return an access token.")
  }
  return access_token
}

export async function signUp(credentials: Credentials): Promise<void> {
  await request("/auth/sign-up", { body: credentials })
}

export async function listChats(token: string, signal?: AbortSignal, cursor?: string):
  Promise<{ chats: Chat[]; nextCursor: string | null }> {
  const response = await request(cursor ? `/chats?cursor=${encodeURIComponent(cursor)}` : "/chats", { token, signal })
  return response.json()
}

export async function createChat(token: string, title?: string, signal?: AbortSignal): Promise<Chat> {
  const response = await request("/chats", { token, body: { title }, signal })
  const { chat } = await response.json()
  return chat
}

export async function listMessages(
  token: string,
  chatId: string,
  before?: number,
  signal?: AbortSignal,
): Promise<{ messages: ChatMessage[]; nextBefore: number | null }> {
  const query = before === undefined ? "" : `?before=${before}`
  const response = await request(`/chats/${encodeURIComponent(chatId)}/messages${query}`, { token, signal })
  return response.json()
}

export async function startVoiceSession(
  token: string,
  chatId: string,
  signal?: AbortSignal,
): Promise<{ serverUrl: string; token: string; room: string }> {
  const response = await request(`/chats/${encodeURIComponent(chatId)}/voice-session`, { token, body: {}, signal })
  return response.json()
}

export async function* streamTurn(
  token: string,
  chatId: string,
  turn: { text: string; requestId?: string },
  signal?: AbortSignal,
): AsyncGenerator<ChatTurnEvent> {
  const response = await request(`/chats/${encodeURIComponent(chatId)}/turns`, { token, body: turn, signal })
  if (!response.body) throw new Error("The API returned an empty reply.")

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let pending = ""

  try {
    while (true) {
      signal?.throwIfAborted()
      const { done, value } = await reader.read()
      signal?.throwIfAborted()
      if (done) break

      pending += decoder.decode(value, { stream: true })
      // An event or even a UTF-8 character can be split across chunks.
      const frames = pending.split(/\r?\n\r?\n/)
      pending = frames.pop() ?? ""
      for (const frame of frames) {
        signal?.throwIfAborted()
        const data = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n")

        if (!data) continue
        const event: ChatTurnEvent = JSON.parse(data)
        yield event
        if (event.type === "done" || event.type === "error") return
      }
    }

    throw new Error("The reply ended before it could finish.")
  } finally {
    await reader.cancel().catch(() => undefined)
    reader.releaseLock()
  }
}
