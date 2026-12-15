import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { ChevronUp, LoaderCircle, RotateCcw } from "lucide-react"
import { Link, Navigate, useLocation, useNavigate, useOutletContext, useParams } from "react-router"

import ChatComposer from "@/components/chat/ChatComposer"
import ChatMessageBody from "@/components/chat/ChatMessageBody"
import { Button } from "@/components/ui/button"
import type { ChatWorkspaceContext } from "@/layouts/Chat.layout"
import { ApiError, listMessages, streamTurn, type ChatMessage } from "@/lib/chat-api"

const ChatVoice = lazy(() => import("@/components/chat/ChatVoice"))

type TurnInput = { text: string; requestId: string }
type MessagePage = { messages: ChatMessage[]; nextBefore: number | null }
type PendingTurn = {
  input: TurnInput
  reply: string
  status: "streaming" | "stopped" | "failed"
  tools: string[]
  error?: string
}

const toolLabels: Record<string, string> = {
  tavily_search: "Searching the web",
  firecrawl_scrape: "Reading a source",
}
const warningLabels: Record<string, string> = {
  tool_failed: "A web tool failed. Some information may be unverified.",
  embeddings_unavailable: "Some embeddings are pending. The server will retry.",
  history_search_unavailable: "The assistant couldn’t search older messages for this reply.",
  memory_unavailable: "Memory is pending. The server will retry.",
}

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(current.map((message) => [message.id, message]))
  for (const message of incoming) byId.set(message.id, message)
  return [...byId.values()].sort((a, b) => a.position - b.position)
}

function readInitialTurn(state: unknown): TurnInput | null {
  if (!state || typeof state !== "object" || !("initialTurn" in state)) return null
  const turn = state.initialTurn
  if (!turn || typeof turn !== "object" || !("text" in turn) || !("requestId" in turn)) return null
  if (typeof turn.text !== "string" || typeof turn.requestId !== "string") return null
  return { text: turn.text, requestId: turn.requestId }
}

function ChatConversation({ id }: { id: string }) {
  const { token, refreshChats, handleUnauthorized } = useOutletContext<ChatWorkspaceContext>()
  const location = useLocation()
  const navigate = useNavigate()
  const initialTurn = useRef(readInitialTurn(location.state))
  const [history, setHistory] = useState<MessagePage | null>(null)
  const [historyError, setHistoryError] = useState("")
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [notice, setNotice] = useState("")
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState<PendingTurn | null>(null)
  const [voiceActive, setVoiceActive] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const followEnd = useRef(true)
  const restoreScroll = useRef<{ top: number; height: number } | null>(null)
  const activeTurn = useRef<AbortController | null>(null)
  const latest = useRef<AbortController | null>(null)
  const older = useRef<AbortController | null>(null)
  const streaming = pending?.status === "streaming"

  const loadLatest = useCallback(async () => {
    latest.current?.abort()
    const controller = new AbortController()
    latest.current = controller

    try {
      const page = await listMessages(token, id, undefined, controller.signal)
      if (controller.signal.aborted) return false
      setHistory((current) => current
        ? { messages: mergeMessages(current.messages, page.messages), nextBefore: current.nextBefore }
        : page)
      setHistoryError("")
      return true
    } catch (cause) {
      if (!controller.signal.aborted && !handleUnauthorized(cause)) {
        setHistoryError(cause instanceof ApiError ? cause.message : "Couldn’t load this chat.")
      }
      return false
    }
  }, [handleUnauthorized, id, token])

  const sendTurn = useCallback(async (input: TurnInput) => {
    if (activeTurn.current) return
    const controller = new AbortController()
    activeTurn.current = controller
    followEnd.current = true
    setNotice("")
    setPending({ input, reply: "", status: "streaming", tools: [] })

    try {
      for await (const event of streamTurn(token, id, input, controller.signal)) {
        if (controller.signal.aborted) break
        if (event.type === "delta") {
          setPending((turn) => turn && { ...turn, reply: turn.reply + event.text })
        } else if (event.type === "tool") {
          setPending((turn) => turn && {
            ...turn,
            tools: event.status === "started"
              ? [...new Set([...turn.tools, event.name])]
              : turn.tools.filter((name) => name !== event.name),
          })
        } else if (event.type === "done") {
          setHistory((current) => ({
            messages: mergeMessages(current?.messages ?? [], event.messages),
            nextBefore: current?.nextBefore ?? null,
          }))
          setPending(null)
          setNotice((event.warnings ?? []).map((code) => warningLabels[code]).filter(Boolean).join(" "))
          refreshChats()
        } else if (event.type === "error") {
          throw new Error(event.message)
        }
      }
      if (controller.signal.aborted && activeTurn.current === controller) {
        setPending((turn) => turn && { ...turn, status: "stopped", tools: [] })
      }
    } catch (cause) {
      if (activeTurn.current !== controller) return
      if (controller.signal.aborted) {
        setPending((turn) => turn && { ...turn, status: "stopped", tools: [] })
      } else if (!handleUnauthorized(cause)) {
        setPending((turn) => turn && {
          ...turn,
          status: "failed",
          tools: [],
          error: cause instanceof Error ? cause.message : "Couldn’t complete the reply. Try again.",
        })
      }
    } finally {
      if (activeTurn.current === controller) activeTurn.current = null
    }
  }, [handleUnauthorized, id, refreshChats, token])

  const openChat = useCallback(async () => {
    const loaded = await loadLatest()
    if (!loaded || latest.current?.signal.aborted || !initialTurn.current) return
    const turn = initialTurn.current
    initialTurn.current = null
    void navigate(`/chat/${id}`, { replace: true, state: null })
    void sendTurn(turn)
  }, [id, loadLatest, navigate, sendTurn])

  useEffect(() => {
    void openChat()
    return () => {
      latest.current?.abort()
      older.current?.abort()
      activeTurn.current?.abort()
      activeTurn.current = null
    }
  }, [openChat])

  useLayoutEffect(() => {
    const element = scroll.current
    if (!element) return
    if (restoreScroll.current) {
      element.scrollTop = restoreScroll.current.top + element.scrollHeight - restoreScroll.current.height
      restoreScroll.current = null
    } else if (followEnd.current) {
      element.scrollTop = element.scrollHeight
    }
  }, [history, pending])

  async function showOlder() {
    if (!history || history.nextBefore === null || older.current) return
    const controller = new AbortController()
    older.current = controller
    setLoadingOlder(true)
    setNotice("")

    try {
      const page = await listMessages(token, id, history.nextBefore, controller.signal)
      if (controller.signal.aborted) return
      if (scroll.current) {
        restoreScroll.current = { top: scroll.current.scrollTop, height: scroll.current.scrollHeight }
      }
      setHistory((current) => ({
        messages: mergeMessages(current?.messages ?? [], page.messages),
        nextBefore: page.nextBefore,
      }))
    } catch (cause) {
      if (!controller.signal.aborted && !handleUnauthorized(cause)) setNotice("Couldn’t load older messages. Try again.")
    } finally {
      if (older.current === controller) older.current = null
      if (!controller.signal.aborted) setLoadingOlder(false)
    }
  }

  const onVoiceTurnSaved = useCallback(() => {
    void loadLatest()
    refreshChats()
  }, [loadLatest, refreshChats])

  return (
    <>
      <div
        className="min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]"
        ref={scroll}
        onScroll={(event) => {
          const element = event.currentTarget
          followEnd.current = element.scrollHeight - element.scrollTop - element.clientHeight < 70
        }}
      >
        <section aria-label="Conversation" className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-7 px-4 pt-8 pb-5 sm:px-8">
          {historyError && (
            <div className="mx-auto my-auto rounded-2xl border border-border bg-card p-6 text-center" role="alert">
              <p className="mb-4 text-sm text-muted-foreground">{historyError}</p>
              <div className="flex justify-center gap-3 text-sm">
                <Button type="button" variant="outline" onClick={() => void openChat()}>Retry</Button>
                <Link className="self-center font-medium underline underline-offset-4" to="/chat">New chat</Link>
              </div>
            </div>
          )}
          {!history && !historyError && (
            <div className="m-auto flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> Loading chat…
            </div>
          )}
          {history?.nextBefore != null && (
            <div className="text-center">
              <Button type="button" variant="outline" onClick={() => void showOlder()} disabled={loadingOlder}>
                <ChevronUp aria-hidden="true" /> {loadingOlder ? "Loading…" : "Load older messages"}
              </Button>
            </div>
          )}
          {!historyError && history?.messages.length === 0 && !pending && (
            <p className="m-auto text-center text-sm text-muted-foreground">Send a message to start this conversation.</p>
          )}
          {history?.messages.map((message) => (
            <ChatMessageBody key={message.id} role={message.role} source={message.source} text={message.text} />
          ))}
          {pending && (
            <div className="space-y-7" aria-busy={streaming}>
              <ChatMessageBody role="user" text={pending.input.text} />
              {pending.reply && <ChatMessageBody role="assistant" text={pending.reply} />}
              {streaming && (pending.tools.length > 0 || !pending.reply) && (
                <p className="flex items-center gap-2 pl-11 text-sm text-muted-foreground" role="status">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  {pending.tools.length > 0
                    ? pending.tools.map((name) => toolLabels[name] ?? "Using a tool").join(" · ")
                    : "Preparing a reply…"}
                </p>
              )}
              {!streaming && (
                <div className="flex flex-wrap items-center gap-2 pl-11 text-sm text-muted-foreground">
                  <p role="status">{pending.error ?? "Reply stopped."}</p>
                  <Button type="button" variant="outline" size="sm" disabled={voiceActive} onClick={() => void sendTurn(pending.input)}>
                    <RotateCcw aria-hidden="true" /> Retry
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <footer className="shrink-0 bg-background px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-8">
        <div className="mx-auto max-w-[704px] space-y-2">
          {notice && <p className="px-2 text-xs text-muted-foreground" role="status">{notice}</p>}
          {history && !historyError && (
            <Suspense fallback={<p className="px-2 py-1 text-xs text-muted-foreground" role="status">Loading voice controls…</p>}>
              <ChatVoice chatId={id} token={token} onTurnSaved={onVoiceTurnSaved} disabled={streaming} onActiveChange={setVoiceActive} />
            </Suspense>
          )}
          <ChatComposer
            text={draft}
            setText={setDraft}
            sending={streaming}
            disabled={!history || !!historyError || voiceActive}
            placeholder={voiceActive ? "End the voice session to send a message" : "Write a message"}
            onSend={(text) => {
              if (activeTurn.current) return
              setDraft("")
              void sendTurn({ text, requestId: crypto.randomUUID() })
            }}
            onStop={() => activeTurn.current?.abort()}
          />
        </div>
      </footer>
    </>
  )
}

export default function Chat() {
  const { id } = useParams()
  if (!id) return <Navigate to="/chat" replace />
  return <ChatConversation key={id} id={id} />
}
