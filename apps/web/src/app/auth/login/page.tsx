"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { useAuthStore } from "@/stores/auth.store";
import { ApiError } from "@/lib/api";
import { useRecaptcha } from "@/hooks/useRecaptcha";
import { AuthPanel, GoogleButton, TEXT_LINK } from "@/components/auth/AuthForm";
import { Button, TextField } from "@/components/ui";

// ── Schema ──────────────────────────────────────────────────────────────────
const loginSchema = z.object({
  email: z.string().email("Enter a valid email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});
type LoginForm = z.infer<typeof loginSchema>;

// ═══════════════════════════════════════════════════════════════════════════
function LoginPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const login = useAuthStore((s) => s.login);
  const { execute: executeRecaptcha } = useRecaptcha();

  // Show Google error if redirected back
  const googleError = searchParams.get("error");
  const redirectTo = searchParams.get("redirect") || "/";

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  async function onSubmit(data: LoginForm) {
    try {
      const captchaToken = await executeRecaptcha("login");
      await login(data.email, data.password, captchaToken);
      toast.success("Welcome back!");
      router.push(redirectTo);
    } catch (err) {
      if (err instanceof ApiError) {
        // If email not verified, redirect to verify page
        if (err.code === "EMAIL_NOT_VERIFIED") {
          toast("Please verify your email first");
          router.push(`/auth/verify-email?email=${encodeURIComponent(data.email)}`);
          return;
        }
        toast.error(err.message);
      } else {
        toast.error("Something went wrong. Try again.");
      }
    }
  }

  return (
    <AuthPanel title="Sign in" intro="To book seats and see your tickets.">
      {googleError && (
        <p role="alert" className="mb-5 border-l-4 border-alert bg-white px-4 py-3 text-card-ink">
          Google sign-in failed. Please try again.
        </p>
      )}

      <GoogleButton
        onLeave={() => {
          // Store redirect target so Google callback can restore it
          if (redirectTo !== "/") sessionStorage.setItem("bys_auth_redirect", redirectTo);
        }}
      >
        Sign in with Google
      </GoogleButton>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <TextField {...register("email")} id="email" label="Email" type="email" autoComplete="email" placeholder="you@example.com" error={errors.email?.message} />
        <TextField {...register("password")} id="password" label="Password" type="password" reveal autoComplete="current-password" error={errors.password?.message} />
        <Button type="submit" isLoading={isSubmitting} className="w-full" size="lg">
          Sign in
        </Button>
      </form>

      <div className="mt-4 flex flex-wrap justify-between gap-x-6">
        <Link href="/auth/forgot-password" className={`inline-flex min-h-11 items-center ${TEXT_LINK}`}>Forgot password?</Link>
        <Link href="/auth/signup" className={`inline-flex min-h-11 items-center ${TEXT_LINK}`}>Create an account</Link>
      </div>
    </AuthPanel>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginPageInner />
    </Suspense>
  );
}
