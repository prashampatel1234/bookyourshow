"use client";

import { useState, useRef, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api";
import { useAuthStore } from "@/stores/auth.store";
import { AuthPanel, TEXT_LINK } from "@/components/auth/AuthForm";
import { Button } from "@/components/ui";

// ═══════════════════════════════════════════════════════════════════════════
function VerifyEmailPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get("email") || "";
  const setUser = useAuthStore((s) => s.setUser);
  
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const otpRef = useRef<string[]>(Array(6).fill(""));
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Auto-focus first input
  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  // Cooldown timer
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  // Reads the latest digits from a ref, so fast typing or autofill never
  // works from a stale copy of state and drops characters.
  function handleChange(index: number, value: string) {
    const digits = value.replace(/\D/g, "");
    if (value && !digits) return; // ignore non-digits

    const next = [...otpRef.current];
    if (digits.length > 1) {
      // Autofill / fast input landed several digits in one box: spread them out
      digits.slice(0, 6 - index).split("").forEach((d, k) => { next[index + k] = d; });
    } else {
      next[index] = digits;
    }
    otpRef.current = next;
    setOtp(next);

    const filled = next.findIndex((d) => d === "");
    const focusIndex = filled === -1 ? 5 : Math.max(filled, digits ? Math.min(index + digits.length, 5) : index);
    if (digits) inputRefs.current[focusIndex]?.focus();

    if (next.every((d) => d !== "")) submitOtp(next.join(""));
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent) {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (pasted.length === 6) {
      const newOtp = pasted.split("");
      otpRef.current = newOtp;
      setOtp(newOtp);
      inputRefs.current[5]?.focus();
      submitOtp(pasted);
    }
  }

  async function submitOtp(code: string) {
    if (isVerifying || !email) return;
    setIsVerifying(true);
    try {
      const res = await api.post<{
        user: { id: string; name: string; email: string; role: "USER" | "ADMIN"; emailVerified: boolean };
        accessToken: string;
      }>("/auth/verify-otp", { email, otp: code });

      if (res.data) {
        // Save tokens and set user
        localStorage.setItem("bys_access_token", res.data.accessToken);
        setUser(res.data.user);
        toast.success("Email verified. You are signed in.");
        router.push("/");
      }
    } catch (err) {
      otpRef.current = ["", "", "", "", "", ""];
      setOtp(["", "", "", "", "", ""]);
      inputRefs.current[0]?.focus();
      if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error("Verification failed. Try again.");
      }
    } finally {
      setIsVerifying(false);
    }
  }

  async function resendOtp() {
    if (isResending || cooldown > 0 || !email) return;
    setIsResending(true);
    try {
      await api.post("/auth/resend-otp", { email });
      toast.success("New code sent. Check your email.");
      setCooldown(60);
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.message);
      } else {
        toast.error("We couldn't send a new code. Try again.");
      }
    } finally {
      setIsResending(false);
    }
  }

  if (!email) {
    return (
      <AuthPanel title="Verify your email" intro="This page needs the address you signed up with.">
        <Button onClick={() => router.push("/auth/signup")}>Go to sign up</Button>
      </AuthPanel>
    );
  }

  return (
    <AuthPanel
      title="Verify your email"
      intro={<>Enter the 6-digit code we sent to <span className="font-semibold [overflow-wrap:anywhere]">{email}</span>.</>}
    >
      <div className="mb-6 flex gap-2" onPaste={handlePaste}>
        {otp.map((digit, i) => (
          <input
            key={i}
            ref={(el) => { inputRefs.current[i] = el; }}
            type="text"
            inputMode="numeric"
            maxLength={6}
            autoComplete={i === 0 ? "one-time-code" : "off"}
            aria-label={`Digit ${i + 1}`}
            value={digit}
            onChange={(e) => handleChange(i, e.target.value)}
            onKeyDown={(e) => handleKeyDown(i, e)}
            className={`font-display h-17 min-w-0 flex-1 rounded-card border-2 border-card-ink text-center text-5xl text-card-ink ${digit ? "bg-ticket" : "bg-white"}`}
          />
        ))}
      </div>

      <Button
        onClick={() => submitOtp(otp.join(""))}
        isLoading={isVerifying}
        disabled={otp.some((d) => d === "")}
        className="w-full"
        size="lg"
      >
        Verify email
      </Button>

      <p className="mt-4">
        No email?{" "}
        <button
          onClick={resendOtp}
          disabled={cooldown > 0 || isResending}
          className={`min-h-11 disabled:cursor-not-allowed disabled:no-underline disabled:opacity-70 ${TEXT_LINK}`}
        >
          {cooldown > 0 ? `Send another in ${cooldown}s` : "Send another code"}
        </button>
      </p>

      {process.env.NODE_ENV === "development" && (
        <p className="mt-2 text-[15px]">
          Running locally: codes arrive in{" "}
          <a href="http://localhost:8025" target="_blank" rel="noreferrer" className={TEXT_LINK}>MailHog</a>.
        </p>
      )}
    </AuthPanel>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <VerifyEmailPageInner />
    </Suspense>
  );
}
