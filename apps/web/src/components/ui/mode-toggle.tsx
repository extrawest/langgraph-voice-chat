import { Moon, Sun } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useTheme } from "@/lib/theme"

export function ModeToggle() {
  const { setTheme, theme } = useTheme()

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="relative"
      aria-label="Toggle theme"
      onClick={() => {
        const isDark = theme === "dark" || (
          theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches
        )
        setTheme(isDark ? "light" : "dark")
      }}
    >
      <Sun aria-hidden="true" className="size-4 scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
      <Moon aria-hidden="true" className="absolute size-4 scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
    </Button>
  )
}
