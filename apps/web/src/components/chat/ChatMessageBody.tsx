import { Sparkles } from "lucide-react"
import Markdown from "react-markdown"
import remarkGfm from "remark-gfm"

type MessageBodyProps = {
  text: string
  role: "user" | "assistant"
  source?: "text" | "voice"
}

export default function ChatMessageBody({ text, role, source }: MessageBodyProps) {
  if (role === "user") {
    return (
      <div aria-label="Your message" className="ml-auto w-fit max-w-[88%]">
        {source === "voice" && <p className="mb-1 text-right text-xs text-muted-foreground">Voice message</p>}
        <p className="whitespace-pre-wrap rounded-[19px] rounded-br-md bg-indigo-50 px-4 py-2.5 text-sm leading-6 break-words text-indigo-950 dark:bg-indigo-500/15 dark:text-indigo-100">
          {text}
        </p>
      </div>
    )
  }

  return (
    <div className="flex min-w-0 items-start gap-3" aria-label="Assistant reply">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-[10px] border border-indigo-200/75 bg-indigo-50 text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/15 dark:text-indigo-300">
        <Sparkles className="size-4" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 pt-1.5 text-sm leading-7 break-words [&_a]:font-medium [&_a]:text-indigo-700 [&_a]:underline [&_a]:underline-offset-3 dark:[&_a]:text-indigo-300 [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:pl-4 [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_h1]:mt-3 [&_h1]:font-semibold [&_h2]:mt-3 [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:font-semibold [&_li]:ml-5 [&_ol]:my-2 [&_ol]:list-decimal [&_p]:mb-3 [&_p:last-child]:mb-0 [&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_table]:my-3 [&_td]:border [&_td]:px-2 [&_th]:border [&_th]:bg-muted [&_th]:px-2 [&_ul]:my-2 [&_ul]:list-disc">
        <Markdown
          remarkPlugins={[remarkGfm]}
          skipHtml
          components={{
            a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>,
            img: ({ alt }) => alt ? <span>{alt}</span> : null,
            table: ({ children }) => <div className="overflow-x-auto"><table>{children}</table></div>,
          }}
        >
          {text}
        </Markdown>
      </div>
    </div>
  )
}
