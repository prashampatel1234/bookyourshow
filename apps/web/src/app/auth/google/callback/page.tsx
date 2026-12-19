"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuthStore } from "@/stores/auth.store";
import { API_BASE_URL } from "@/lib/constants";
import { AuthPanel } from "@/components/auth/AuthForm";

function GoogleCallbackInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setUser = useAuthStore((s) => s.setUser);
  const [status, setStatus] = useState("loading");
  const [errorMsg, setErrorMsg] = useState("Something went wrong. Please try again.");

  useEffect(() => {
    const code = searchParams.get("code");
    const error = searchParams.get("error");

    if (error || !code) {
      setErrorMsg(error === "google_failed" ? "Google sign-in failed." : "No authorization code received.");
      setStatus("error");
      setTimeout(() => router.push("/auth/login?error=google_failed"), 2500);
      return;
    }

    (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/auth/google/exchange`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ code }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.error?.message || "Exchange failed");
        const { accessToken, refreshToken, user } = data.data;
        localStorage.setItem("bys_access_token", accessToken);
        if (refreshToken) localStorage.setItem("bys_refresh_token", refreshToken);
        setUser({ id: user.id, name: user.name, email: user.email, role: user.role });
        setStatus("success");
        const redirectTo = sessionStorage.getItem("bys_auth_redirect") || "/";
        sessionStorage.removeItem("bys_auth_redirect");
        setTimeout(() => router.push(redirectTo), 1500);
      } catch (err) {
        console.error("Google token exchange failed:", err);
        setErrorMsg("Failed to complete sign-in. Please try again.");
        setStatus("error");
        setTimeout(() => router.push("/auth/login?error=google_failed"), 2500);
      }
    })();
  }, [searchParams, setUser, router]);

  return (
    <div role="status">
      {status === "loading" && <AuthPanel title="Signing you in" intro="Checking with Google." />}
      {status === "success" && <AuthPanel title="You're in" intro="Taking you back to where you were." />}
      {status === "error" && <AuthPanel title="Sign-in failed" intro={errorMsg} />}
    </div>
  );
}

export default function GoogleCallbackPage() {
  return (
    <Suspense>
      <GoogleCallbackInner />
    </Suspense>
  );
}
