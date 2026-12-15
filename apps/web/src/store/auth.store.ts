import { create } from "zustand"
import { createJSONStorage, persist } from "zustand/middleware"

type AuthState = {
  email: string | null
  token: string | null
  login: (email: string, token: string) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(persist((set) => ({
  email: null,
  token: null,
  login: (email, token) => set({ email, token }),
  logout: () => set({ email: null, token: null }),
}), {
  name: "chat-session",
  storage: createJSONStorage(() => sessionStorage),
}))
