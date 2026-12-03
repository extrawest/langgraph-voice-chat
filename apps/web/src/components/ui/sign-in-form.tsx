import { cn } from "cn"

import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Link, useNavigate } from "react-router"
import * as z from "zod"
import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { useAuthStore } from "@/store/auth.store"
import { toast } from "@/components/ui/toast"

const formSchema = z.object({
  email: z
    .string()
    .email("Invalid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(32, "Password must be at most 32 characters."),
})

export function SignInForm({
  className,
  ...props
}: React.ComponentProps<"div">) {
  const login = useAuthStore((state) => state.login)
  const navigate = useNavigate()
  const form = useForm<z.infer<typeof formSchema>>({
      resolver: zodResolver(formSchema),
      defaultValues: {
        email: "",
        password: "",
      },
  })

  async function onSubmit(data: z.infer<typeof formSchema>) {
    try {
       const response = await fetch(
         `${import.meta.env.VITE_API_BASE_URL}/auth/sign-in`,
         {
           method: "POST",
           headers: { "Content-Type": "application/json" },
           body: JSON.stringify({ email: data.email, password: data.password }),
         },
       )
       const body = await response.json().catch(() => null)

      if (!response.ok || typeof body?.access_token !== "string") {
        toast.add({ title: "Error", description: body?.message ?? "Unable to sign up." })
        form.setError("root", {
           message: body?.message ?? "Unable to sign in.",
        })
        return
       }

      login(data.email, body.access_token)
      toast.add({title: "Signed in successfully."})
      navigate("/chat", { replace: true })
     } catch {
       form.setError("root", { message: "Could not reach the server." })
     }
  }

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader>
          <CardTitle>Sign In to your account</CardTitle>
          <CardDescription>
            Enter your email below to Sign In to your account
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <FieldGroup>
              <Controller
                name="email"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field>
                    <FieldLabel htmlFor="email">Email</FieldLabel>
                    <Input
                      {...field}
                      aria-invalid={fieldState.invalid}
                      id="email"
                      type="email"
                      placeholder="m@example.com"
                      required
                    />
                  </Field>)}/>
                <Controller
                name="password"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field>
                      <FieldLabel htmlFor="password">Password</FieldLabel>
                      <Input {...field} aria-invalid={fieldState.invalid} id="password" type="password" required />
                    </Field>
                )}/>
              <Field>
                <Button type="submit">Sign In</Button>
                <FieldDescription className="text-center">
                  Don&apos;t have an account? <Link to="/sign-up">Sign Up</Link>
                </FieldDescription>
              </Field>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
