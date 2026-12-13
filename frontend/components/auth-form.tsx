"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Logo } from "@/components/logo";
import { Button, Field, Input } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import type { User } from "@/lib/types";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(80),
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "Use at least 8 characters").max(72),
});

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(1, "Enter your password").max(72),
});

function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const [show, setShow] = useState(false);
  const schema = mode === "register" ? registerSchema : loginSchema;
  const form = useForm<{ name?: string; email: string; password: string }>({
    resolver: zodResolver(schema),
  });
  const mutation = useMutation({
    mutationFn: (values: z.infer<typeof schema>) =>
      api<User>(mode === "register" ? "/api/auth/register" : "/api/auth/login", {
        method: "POST",
        body: JSON.stringify(values),
      }),
    onSuccess: () => {
      router.replace(params.get("next") || "/dashboard");
      router.refresh();
    },
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-mist px-4">
      <div className="w-full max-w-md rounded-3xl border border-line bg-white p-8 shadow-card">
        <Logo />
        <h1 className="mt-6 text-2xl font-semibold">{mode === "register" ? "Create your account" : "Welcome back"}</h1>
        <p className="mt-1 text-sm text-zinc-500">
          {mode === "register" ? "Your documents stay private to this account." : "Log in to continue with your documents."}
        </p>
        <form
          data-testid={mode === "register" ? "register-form" : "login-form"}
          className="mt-6 space-y-4"
          onSubmit={form.handleSubmit((values) => mutation.mutate(values))}
        >
          {mode === "register" ? (
            <Field label="Name" error={form.formState.errors.name?.message}>
              <Input data-testid="name" {...form.register("name")} />
            </Field>
          ) : null}
          <Field label="Email" error={form.formState.errors.email?.message}>
            <Input data-testid="email" type="email" autoComplete="email" {...form.register("email")} />
          </Field>
          <Field label="Password" error={form.formState.errors.password?.message}>
            <div className="relative">
              <Input data-testid="password" type={show ? "text" : "password"} autoComplete={mode === "register" ? "new-password" : "current-password"} {...form.register("password")} />
              <button type="button" className="absolute right-3 top-2.5 text-zinc-400" onClick={() => setShow((value) => !value)} aria-label="Toggle password visibility">
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </Field>
          {mutation.error ? (
            <p className="text-sm text-rose-600">{mutation.error instanceof ApiError ? mutation.error.message : "Something went wrong"}</p>
          ) : null}
          <Button className="w-full" type="submit" loading={mutation.isPending}>
            {mode === "register" ? "Create account" : "Log in"}
          </Button>
        </form>
        <p className="mt-4 text-sm text-zinc-500">
          {mode === "register" ? (
            <>Already have an account? <Link className="font-medium text-accent" href="/login">Log in</Link></>
          ) : (
            <>New here? <Link className="font-medium text-accent" href="/register">Create an account</Link></>
          )}
        </p>
      </div>
    </div>
  );
}

export function LoginPage() {
  return (
    <Suspense>
      <AuthForm mode="login" />
    </Suspense>
  );
}

export function RegisterPage() {
  return (
    <Suspense>
      <AuthForm mode="register" />
    </Suspense>
  );
}
