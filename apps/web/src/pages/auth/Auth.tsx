import { zodResolver } from "@hookform/resolvers/zod"
import { Sparkles } from "lucide-react"
import { useForm } from "react-hook-form"
import { Link, Navigate, useLocation, useNavigate } from "react-router"
import { z } from "zod"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ModeToggle } from "@/components/ui/mode-toggle"
import { signIn, signUp } from "@/lib/chat-api"
import { toast } from "@/lib/toast"
import { useAuthStore } from "@/store/auth.store"

const signInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
})

const signUpSchema = signInSchema.extend({
  password: z.string().min(8, "Use at least 8 characters.").refine(
    (value) => new TextEncoder().encode(value).length <= 72,
    "Use a shorter password (72 bytes maximum).",
  ),
})

export default function Auth({ mode }: { mode: "sign-in" | "sign-up" }) {
  const isSignUp = mode === "sign-up"
  const title = isSignUp ? "Create an account" : "Sign in"
  const token = useAuthStore((state) => state.token)
  const login = useAuthStore((state) => state.login)
  const { state } = useLocation()
  const navigate = useNavigate()
  const from: unknown = state?.from
  const destination = typeof from === "string" && (from === "/chat" || from.startsWith("/chat/"))
    ? from
    : "/chat"
  const form = useForm<z.infer<typeof signInSchema>>({
    resolver: zodResolver(isSignUp ? signUpSchema : signInSchema),
    defaultValues: { email: "", password: "" },
  })

  if (token) return <Navigate to={destination} replace />

  async function submit(credentials: z.infer<typeof signInSchema>) {
    try {
      if (isSignUp) {
        await signUp(credentials)
        toast.add({ type: "success", title: "Account created. You can now sign in." })
        navigate("/sign-in", { replace: true, state })
        return
      }
      const accessToken = await signIn(credentials)
      login(credentials.email, accessToken)
      navigate(destination, { replace: true })
    } catch (error) {
      form.setError("root", {
        message: error instanceof Error ? error.message : "Something went wrong. Try again.",
      })
    }
  }

  const { errors, isSubmitting } = form.formState

  return (
    <main className="flex min-h-svh flex-col bg-background">
      <header className="flex items-center justify-between px-6 py-5 sm:px-10">
        <Link to="/" className="inline-flex items-center gap-2.5 text-sm font-semibold tracking-tight">
          <span className="flex size-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Sparkles aria-hidden="true" className="size-4" />
          </span>
          Super Chat
        </Link>
        <ModeToggle />
      </header>

      <div className="flex flex-1 items-center justify-center px-6 pb-20 pt-8">
        <section className="w-full max-w-[26rem] rounded-3xl border bg-card px-7 py-9 shadow-sm sm:px-9">
          <h1 className="mb-7 text-3xl font-semibold tracking-tight">{title}</h1>
          <form noValidate onSubmit={form.handleSubmit(submit)}>
            <FieldGroup>
              <Field data-invalid={Boolean(errors.email)}>
                <FieldLabel htmlFor="email">Email</FieldLabel>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "email-error" : undefined}
                  {...form.register("email")}
                />
                {errors.email && <FieldError id="email-error" errors={[errors.email]} />}
              </Field>
              <Field data-invalid={Boolean(errors.password)}>
                <FieldLabel htmlFor="password">Password</FieldLabel>
                <Input
                  id="password"
                  type="password"
                  autoComplete={isSignUp ? "new-password" : "current-password"}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? "password-error" : undefined}
                  {...form.register("password")}
                />
                {errors.password && <FieldError id="password-error" errors={[errors.password]} />}
              </Field>
              {errors.root?.message && <FieldError>{errors.root.message}</FieldError>}
              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? (isSignUp ? "Creating account…" : "Signing in…") : title}
              </Button>
            </FieldGroup>
          </form>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            {isSignUp ? "Already have an account?" : "New to Super Chat?"}{" "}
            <Link className="font-medium text-foreground underline underline-offset-4" to={isSignUp ? "/sign-in" : "/sign-up"} state={state}>
              {isSignUp ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </section>
      </div>
    </main>
  )
}
