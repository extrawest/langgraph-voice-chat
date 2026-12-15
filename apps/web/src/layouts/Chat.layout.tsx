import { useCallback, useEffect, useRef, useState } from "react"
import { LogOut, MessageSquare, PanelLeft, Plus } from "lucide-react"
import { Link, Navigate, NavLink, Outlet, useLocation, useParams } from "react-router"
import { cn } from "cn"

import { Button } from "@/components/ui/button"
import { ModeToggle } from "@/components/ui/mode-toggle"
import { ApiError, listChats, type Chat } from "@/lib/chat-api"
import { useAuthStore } from "@/store/auth.store"

export type ChatWorkspaceContext = {
  token: string
  refreshChats: () => void
  recordChat: (chat: Chat) => void
  handleUnauthorized: (error: unknown) => boolean
}

function ChatWorkspace({ token, email, logout }: {
  token: string
  email: string | null
  logout: () => void
}) {
  const { id } = useParams()
  const [chats, setChats] = useState<Chat[] | null>(null)
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const historyRequest = useRef<AbortController | null>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const newChatLink = useRef<HTMLAnchorElement>(null)

  const handleUnauthorized = useCallback((cause: unknown) => {
    if (!(cause instanceof ApiError) || cause.status !== 401) return false
    logout()
    return true
  }, [logout])

  const loadChats = useCallback((cursor?: string) => {
    historyRequest.current?.abort()
    const controller = new AbortController()
    historyRequest.current = controller
    void listChats(token, controller.signal, cursor).then((page) => {
      if (controller.signal.aborted) return
      setNextCursor(page.nextCursor)
      setChats((previous) => {
        if (!cursor) return page.chats
        const existing = new Set(previous?.map(chat => chat.id))
        return [...(previous ?? []), ...page.chats.filter(chat => !existing.has(chat.id))]
      })
      setError(false)
    }).catch((cause: unknown) => {
      if (controller.signal.aborted || handleUnauthorized(cause)) return
      setError(true)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
  }, [handleUnauthorized, token])

  const refreshChats = useCallback(() => loadChats(), [loadChats])

  useEffect(() => {
    refreshChats()
    return () => historyRequest.current?.abort()
  }, [refreshChats])

  useEffect(() => {
    if (sidebarOpen) newChatLink.current?.focus()
  }, [sidebarOpen])

  function closeSidebar() {
    setSidebarOpen(false)
    menuButton.current?.focus()
  }

  function recordChat(chat: Chat) {
    historyRequest.current?.abort()
    setChats((current) => [chat, ...(current ?? []).filter(({ id }) => id !== chat.id)])
    refreshChats()
  }

  const title = chats?.find((chat) => chat.id === id)?.title
  const context: ChatWorkspaceContext = { token, refreshChats, recordChat, handleUnauthorized }

  return (
    <div className="relative isolate flex h-dvh min-h-0 overflow-hidden bg-background text-foreground">
      {sidebarOpen && (
        <button
          type="button"
          className="absolute inset-0 z-20 bg-black/45 md:hidden"
          aria-label="Close chat history"
          onClick={closeSidebar}
        />
      )}
      <aside
        id="chat-sidebar"
        onKeyDown={(event) => {
          if (event.key === "Escape" && sidebarOpen) closeSidebar()
        }}
        className={cn(
          "absolute inset-y-0 left-0 z-30 flex w-[min(18rem,85vw)] shrink-0 flex-col border-r border-sidebar-border bg-sidebar px-3 py-4 text-sidebar-foreground shadow-xl md:relative md:z-auto md:w-64 md:shadow-none",
          !sidebarOpen && "hidden md:flex",
        )}
      >

        <Link to="/chat" ref={newChatLink} onClick={() => setSidebarOpen(false)} className="mx-1 flex h-10 items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-sm font-medium text-indigo-800 transition-colors hover:bg-indigo-100 focus-visible:ring-2 dark:border-indigo-400/25 dark:bg-indigo-500/12 dark:text-indigo-200 dark:hover:bg-indigo-500/20">
          <Plus className="size-4" aria-hidden="true" />
          New chat
        </Link>

        <nav aria-label="Chat history" className="mt-7 min-h-0 flex-1 overflow-y-auto px-1">
          <p className="mb-2 px-2 text-xs font-medium text-muted-foreground">Recent chats</p>
          {error && (
            <div className="px-2 py-1.5 text-sm text-muted-foreground">
              Couldn’t load your chats.{" "}
              <button type="button" onClick={refreshChats} className="font-medium text-foreground underline underline-offset-4">Retry</button>
            </div>
          )}
          {!error && chats === null && <p className="px-2 py-1.5 text-sm text-muted-foreground" role="status">Loading chats…</p>}
          {!error && chats?.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">No chats yet.</p>}
          <ul className="space-y-0.5">
            {chats?.map((chat) => (
              <li key={chat.id}>
                <NavLink
                  to={`/chat/${chat.id}`}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) => cn(
                    "flex min-w-0 items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors focus-visible:ring-2",
                    isActive ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                  )}
                >
                  <MessageSquare className="size-3.5 shrink-0 opacity-70" aria-hidden="true" />
                  <span title={chat.title} className="truncate">{chat.title}</span>
                </NavLink>
              </li>
            ))}
          </ul>
          {nextCursor && (
            <Button variant="ghost" size="sm" className="mt-2 w-full" disabled={loading}
              onClick={() => { setLoading(true); loadChats(nextCursor) }}>
              {loading ? "Loading…" : "Load older chats"}
            </Button>
          )}
        </nav>

        <div className="mt-4 flex items-center gap-2.5 border-t border-sidebar-border px-1 pt-3">
          <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground">
            {email?.slice(0, 2).toUpperCase() || "SC"}
          </span>
          <span title={email ?? undefined} className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{email}</span>
          <Button type="button" variant="ghost" size="icon" onClick={logout} aria-label="Sign out" title="Sign out">
            <LogOut />
          </Button>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border/75 px-4 sm:px-6">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="md:hidden"
            ref={menuButton}
            aria-label="Open chat history"
            aria-expanded={sidebarOpen}
            aria-controls="chat-sidebar"
            onClick={() => setSidebarOpen(true)}
          >
            <PanelLeft />
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">{title ?? (id ? "Chat" : "New chat")}</h1>
          <ModeToggle />
        </header>
        <Outlet context={context} />
      </main>
    </div>
  )
}

export default function ChatLayout() {
  const token = useAuthStore((state) => state.token)
  const email = useAuthStore((state) => state.email)
  const logout = useAuthStore((state) => state.logout)
  const location = useLocation()

  if (!token) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />
  return <ChatWorkspace key={token} token={token} email={email} logout={logout} />
}
