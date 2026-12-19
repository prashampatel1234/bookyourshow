"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api";
import { useRecaptcha } from "@/hooks/useRecaptcha";
import { AuthPanel, GoogleButton, TEXT_LINK } from "@/components/auth/AuthForm";
import { Button, TextField } from "@/components/ui";

// ── Schema ──────────────────────────────────────────────────────────────────
const signupSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(50),
  email: z.string().email("Enter a valid email"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[a-z]/, "Must contain at least one lowercase letter")
    .regex(/[A-Z]/, "Must contain at least one uppercase letter")
    .regex(/[0-9]/, "Must contain at least one number")
    .regex(/[^a-zA-Z0-9]/, "Must contain at least one special character (!@#$...)"),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Passwords don't match",
  path: ["confirmPassword"],
});
type SignupForm = z.infer<typeof signupSchema>;

// ═══════════════════════════════════════════════════════════════════════════
export default function SignupPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const { execute: executeRecaptcha } = useRecaptcha();

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupForm>({
    resolver: zodResolver(signupSchema),
  });

  async function onSubmit(data: SignupForm) {
    try {
      const captchaToken = await executeRecaptcha("signup");
      const res = await api.post<{
        requiresVerification: boolean;
        user: { email: string };
      }>("/auth/signup", {
        name: data.name,
        email: data.email,
        password: data.password,
        captchaToken,
      });

      if (res.data?.requiresVerification) {
        toast.success("Account created. Check your email for the code.");
        router.push(`/auth/verify-email?email=${encodeURIComponent(data.email)}`);
      } else {
        toast.success("Account created. You are signed in.");
        router.push("/");
      }
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error("Something went wrong. Try again.");
      }
    }
  }

  const password = { type: "password", reveal: true, shown: showPassword, onToggle: () => setShowPassword((v) => !v), autoComplete: "new-password" };

  return (
    <AuthPanel title="Create an account" intro="We email you a code to confirm the address, and your tickets after that.">
      <GoogleButton>Sign up with Google</GoogleButton>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <TextField {...register("name")} id="name" label="Full name" type="text" autoComplete="name" placeholder="John Doe" error={errors.name?.message} />
        <TextField {...register("email")} id="email" label="Email" type="email" autoComplete="email" placeholder="you@example.com" error={errors.email?.message} />
        <TextField {...register("password")} {...password} id="password" label="Password" placeholder="Min 8 characters" error={errors.password?.message} />
        <TextField {...register("confirmPassword")} {...password} reveal={false} id="confirmPassword" label="Confirm password" placeholder="Re-enter password" error={errors.confirmPassword?.message} />
        <Button type="submit" isLoading={isSubmitting} className="w-full" size="lg">
          Create account
        </Button>
      </form>

      <p className="mt-5">
        Already have an account? <Link href="/auth/login" className={TEXT_LINK}>Sign in</Link>
      </p>
    </AuthPanel>
  );
}
