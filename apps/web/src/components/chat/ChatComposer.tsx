import { ArrowUp, Square } from "lucide-react"

import { Button } from "@/components/ui/button"

const maxLength = 12_000

type ChatComposerProps = {
  text: string
  setText: (text: string) => void
  onSend: (text: string) => void
  onStop?: () => void
  sending?: boolean
  disabled?: boolean
  placeholder?: string
}

export default function ChatComposer({
  text,
  setText,
  onSend,
  onStop,
  sending = false,
  disabled = false,
  placeholder = "Write a message",
}: ChatComposerProps) {
  const canSend = !!text.trim() && !disabled && !sending

  return (
    <form
      className="rounded-[22px] border border-border bg-card px-3 pb-2.5 pt-2 shadow-sm transition-shadow focus-within:border-indigo-400/45 focus-within:ring-2 focus-within:ring-indigo-500/10"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSend) onSend(text.trim())
      }}
    >
      <textarea
        className="field-sizing-content block max-h-44 min-h-[52px] w-full resize-none bg-transparent px-2.5 py-2.5 text-base outline-none placeholder:text-muted-foreground sm:text-sm"
        aria-label="Message"
        placeholder={placeholder}
        value={text}
        rows={1}
        maxLength={maxLength}
        disabled={disabled}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return
          event.preventDefault()
          if (canSend) onSend(text.trim())
        }}
      />
      <div className="flex items-center gap-3 px-0.5">
        <p className="mx-2 flex-1 text-xs text-muted-foreground">
          {text.length === maxLength ? "Message limit reached." : ""}
        </p>
        {sending && onStop ? (
          <Button type="button" variant="outline" size="icon-lg" className="rounded-xl" aria-label="Stop reply" title="Stop reply" onClick={onStop}>
            <Square className="size-3 fill-current" />
          </Button>
        ) : (
          <Button type="submit" size="icon-lg" className="rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 dark:bg-indigo-600 dark:hover:bg-indigo-500" aria-label="Send message" title="Send message" disabled={!canSend}>
            <ArrowUp className="size-[19px]" />
          </Button>
        )}
      </div>
    </form>
  )
}
