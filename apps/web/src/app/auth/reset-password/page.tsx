"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api";
import { AuthPanel, TEXT_LINK } from "@/components/auth/AuthForm";
import { Button, TextField } from "@/components/ui";

// Mirrors the API's password policy so users see problems before submitting
const schema = z
  .object({
    password: z
      .string()
      .min(8, "At least 8 characters")
      .max(128, "At most 128 characters")
      .regex(/[a-z]/, "Add a lowercase letter")
      .regex(/[A-Z]/, "Add an uppercase letter")
      .regex(/[0-9]/, "Add a number")
      .regex(/[^a-zA-Z0-9]/, "Add a special character"),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { message: "Passwords do not match", path: ["confirm"] });
type Form = z.infer<typeof schema>;

function ResetPasswordInner() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const [show, setShow] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Form>({ resolver: zodResolver(schema) });

  async function onSubmit({ password }: Form) {
    try {
      await api.post("/auth/reset-password", { token, password });
      toast.success("Password updated. Sign in with your new password.");
      router.push("/auth/login");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    }
  }

  if (!token) {
    return (
      <AuthPanel title="Choose a new password">
        <div role="alert">
          <p className="text-lg">This reset link is incomplete. Request a new one.</p>
          <Link href="/auth/forgot-password" className={`mt-2 inline-flex min-h-11 items-center ${TEXT_LINK}`}>Request a new link</Link>
        </div>
      </AuthPanel>
    );
  }

  const password = { type: "password", reveal: true, shown: show, onToggle: () => setShow((v) => !v), autoComplete: "new-password" };

  return (
    <AuthPanel title="Choose a new password">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
        <TextField {...register("password")} {...password} id="password" label="New password" placeholder="Min 8 characters" error={errors.password?.message} />
        <TextField {...register("confirm")} {...password} reveal={false} id="confirm" label="Confirm password" placeholder="Re-enter password" error={errors.confirm?.message} />
        <Button type="submit" isLoading={isSubmitting} className="w-full" size="lg">
          Update password
        </Button>
      </form>
    </AuthPanel>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordInner />
    </Suspense>
  );
}
