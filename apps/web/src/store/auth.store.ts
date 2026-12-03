import { create } from "zustand"

type AuthState = {
  email: string | null
  token: string | null
  login: (email: string, token: string) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()((set) => ({
  email: null,
  token: null,
  login: (email, token) => set({ email, token }),
  logout: () => set({ email: null, token: null }),
}))
