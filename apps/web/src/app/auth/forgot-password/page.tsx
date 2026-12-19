"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api";
import { AuthPanel, TEXT_LINK } from "@/components/auth/AuthForm";
import { Button, TextField } from "@/components/ui";
import { useRecaptcha } from "@/hooks/useRecaptcha";

const schema = z.object({ email: z.string().email("Enter a valid email") });
type Form = z.infer<typeof schema>;

export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { execute: executeRecaptcha } = useRecaptcha();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Form>({ resolver: zodResolver(schema) });

  async function onSubmit({ email }: Form) {
    try {
      const captchaToken = await executeRecaptcha("forgot_password");
      await api.post("/auth/forgot-password", { email, captchaToken });
      // The API answers the same way whether or not the account exists
      setSentTo(email);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    }
  }

  return (
    <AuthPanel title="Reset your password" intro={!sentTo && "We'll email you a link to choose a new one."}>
      {sentTo ? (
        <div role="status">
          <p className="text-lg">
            If an account exists for <span className="font-semibold [overflow-wrap:anywhere]">{sentTo}</span>, a reset link is on its way. The
            link is valid for 1 hour.
          </p>
          <button type="button" onClick={() => setSentTo(null)} className={`mt-2 min-h-11 ${TEXT_LINK}`}>
            Use a different email
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
          <TextField {...register("email")} id="email" label="Email" type="email" autoComplete="email" placeholder="you@example.com" error={errors.email?.message} />
          <Button type="submit" isLoading={isSubmitting} className="w-full" size="lg">
            Send reset link
          </Button>
        </form>
      )}
      <Link href="/auth/login" className={`mt-3 inline-flex min-h-11 items-center ${TEXT_LINK}`}>Back to sign in</Link>
    </AuthPanel>
  );
}
