"use client";

import { useEffect } from "react";
import { MotionConfig } from "framer-motion";
import { Toaster } from "react-hot-toast";
import { useAuthStore } from "@/stores/auth.store";
import { ErrorBoundary } from "@/components/ErrorBoundary";

export function Providers({ children }: { children: React.ReactNode }) {
  const hydrate = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <ErrorBoundary>
      <Toaster
        position="top-right"
        containerClassName="no-print"
        containerStyle={{ top: 80 }} // below the navbar
        toastOptions={{
          duration: 4000,
          style: {
            background: "var(--color-card)",
            color: "var(--color-card-ink)",
            border: "2px solid var(--color-card-ink)",
            borderRadius: "var(--radius-card)",
            boxShadow: "none",
            fontWeight: 500,
          },
          success: { iconTheme: { primary: "#2c6b58", secondary: "white" } },
          error: { iconTheme: { primary: "var(--color-alert)", secondary: "white" } },
        }}
      />
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </ErrorBoundary>
  );
}
