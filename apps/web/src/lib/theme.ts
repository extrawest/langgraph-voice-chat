import { createContext, useContext } from "react"

export type Theme = "dark" | "light" | "system"

export const ThemeContext = createContext<{
  theme: Theme
  setTheme: (theme: Theme) => void
} | null>(null)

export function useTheme() {
  const theme = useContext(ThemeContext)
  if (!theme) throw new Error("useTheme must be used within a ThemeProvider")
  return theme
}
