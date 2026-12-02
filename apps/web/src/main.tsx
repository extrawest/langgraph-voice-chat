import { BrowserRouter, Route, Routes } from 'react-router'
import { createRoot } from 'react-dom/client'
import './index.css'
import AuthLayout from './layouts/Auth.layout.tsx'
import SignIn from './pages/auth/SignIn.tsx'
import SignUp from './pages/auth/SignUp.tsx'
import Chat from './pages/chat/Chat.tsx'
import ChatLayout from './layouts/Chat.layout.tsx'
import NewChat from './pages/chat/NewChat.tsx'
import { ThemeProvider } from './components/ui/theme-provider.tsx'
import GlobalLayout from './layouts/Global.layout.tsx'

createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
      <Routes>
        <Route element={<GlobalLayout />}>

          <Route element={<AuthLayout />}>
            <Route path="sign-in" element={<SignIn />} />
            <Route path="sign-up" element={<SignUp />} />
          </Route>

          <Route path="chat" element={<ChatLayout />}>
            <Route index element={<NewChat />} />
            <Route path=":id" element={<Chat />} />
          </Route>
        </Route>
      </Routes>
    </ThemeProvider>
  </BrowserRouter>,
)
