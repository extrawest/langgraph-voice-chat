import { useEffect, useRef, useState } from "react"
import { ArrowUpRight, FileText, Globe, Lightbulb, Mic, Sparkles } from "lucide-react"
import { useNavigate, useOutletContext } from "react-router"

import ChatComposer from "@/components/chat/ChatComposer"
import { Button } from "@/components/ui/button"
import type { ChatWorkspaceContext } from "@/layouts/Chat.layout"
import { ApiError, createChat } from "@/lib/chat-api"

const prompts = [
  { label: "Draft a project update", text: "Help me write a concise project update for my team.", icon: FileText },
  { label: "Understand a concept", text: "Explain how vector search works using an everyday example.", icon: Lightbulb },
  { label: "Research a topic", text: "Search the web for recent developments in renewable energy and summarize the sources.", icon: Globe },
]

export default function NewChat() {
  const { token, recordChat, handleUnauthorized } = useOutletContext<ChatWorkspaceContext>()
  const navigate = useNavigate()
  const [draft, setDraft] = useState("")
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState("")
  const active = useRef<AbortController | null>(null)

  useEffect(() => () => active.current?.abort(), [])

  async function startChat(text?: string) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setCreating(true)
    setError("")

    try {
      const title = text ? text.replace(/\s+/g, " ").slice(0, 72).trim() : "Voice chat"
      const chat = await createChat(token, title, controller.signal)
      if (controller.signal.aborted) return
      recordChat(chat)
      const state = text ? { initialTurn: { text, requestId: crypto.randomUUID() } } : null
      void navigate(`/chat/${chat.id}`, { state })
    } catch (cause) {
      if (controller.signal.aborted || handleUnauthorized(cause)) return
      setError(cause instanceof ApiError ? cause.message : "Couldn’t start your chat. Try again.")
    } finally {
      if (active.current === controller) {
        active.current = null
        if (!controller.signal.aborted) setCreating(false)
      }
    }
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-y-auto bg-[radial-gradient(ellipse_at_50%_15%,var(--color-indigo-100)_0%,transparent_66%)] dark:bg-[radial-gradient(ellipse_at_50%_15%,oklch(0.25_0.05_275)_0%,transparent_66%)]">
      <section aria-labelledby="welcome-heading" className="m-auto w-full max-w-[740px] px-4 py-12 sm:px-8">
        <div className="mb-7 sm:mb-8">
          <span className="mb-4 grid size-12 place-items-center rounded-[16px] border border-indigo-200/80 bg-indigo-100 text-indigo-700 dark:border-indigo-400/25 dark:bg-indigo-500/20 dark:text-indigo-300">
            <Sparkles className="size-5.5" aria-hidden="true" />
          </span>
          <h2 id="welcome-heading" className="text-balance text-[clamp(2.4rem,6vw,4rem)] leading-[1.05] font-semibold tracking-[-0.06em]">What’s on your mind?</h2>
        </div>

        <ChatComposer text={draft} setText={setDraft} onSend={(text) => void startChat(text)} sending={creating} disabled={creating} placeholder="Ask anything…" />
        {creating && <p className="mt-2 text-sm text-muted-foreground" role="status">Starting chat…</p>}
        {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}

        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          {prompts.map(({ icon: Icon, label, text }) => (
            <button
              key={label}
              type="button"
              disabled={creating}
              onClick={() => setDraft(text)}
              className="group flex items-center gap-2.5 rounded-xl border border-border bg-card/85 px-3 py-3 text-left text-xs font-medium text-foreground transition-colors hover:border-indigo-300 focus-visible:ring-2 disabled:opacity-55 dark:hover:border-indigo-400/40"
            >
              <Icon className="size-4 shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden="true" />
              <span className="min-w-0 flex-1">{label}</span>
              <ArrowUpRight className="size-3 shrink-0 text-muted-foreground opacity-60 transition-opacity group-hover:opacity-100" aria-hidden="true" />
            </button>
          ))}
        </div>
        <Button
          className="mt-3 text-indigo-700 dark:text-indigo-300"
          type="button"
          variant="ghost"
          onClick={() => void startChat()}
          disabled={creating}
        >
          <Mic aria-hidden="true" /> New voice chat
        </Button>
      </section>
    </div>
  )
}
