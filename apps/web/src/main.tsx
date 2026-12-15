import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { createRoot } from 'react-dom/client'
import './index.css'
import Auth from './pages/auth/Auth.tsx'
import { Suspense } from 'react'
import { Chat } from './pages/chat/lazy'
import ChatLayout from './layouts/Chat.layout.tsx'
import NewChat from './pages/chat/NewChat.tsx'
import { ThemeProvider } from './components/ui/theme-provider.tsx'
import { Toaster } from './components/ui/toast.tsx'

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
      <Routes>
        <Route index element={<Navigate to="/chat" replace />} />
        <Route path="sign-in" element={<Auth key="sign-in" mode="sign-in" />} />
        <Route path="sign-up" element={<Auth key="sign-up" mode="sign-up" />} />
        <Route path="chat" element={<ChatLayout />}>
          <Route index element={<NewChat />} />
          <Route path=":id" element={<Suspense fallback={<p role="status" className="m-auto">Loading chat…</p>}><Chat /></Suspense>} />
        </Route>
        <Route path="*" element={<Navigate to="/chat" replace />} />
      </Routes>
      <Toaster />
    </ThemeProvider>
  </BrowserRouter>,
)
