"use client";

import { useCallback, useEffect, useRef } from "react";

// ═══════════════════════════════════════════════════════════════════════════
// Google reCAPTCHA v3 — React Hook
// Invisible, score-based bot detection
// ═══════════════════════════════════════════════════════════════════════════

// NEXT_PUBLIC_ variables are baked in at build time.
// The hardcoded value is the same as what's in .env.production — a safe,
// public site key (not a secret).
const RECAPTCHA_SITE_KEY =
  process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY ||
  '6LfHs2stAAAAAN9YYyie9UFC8irAVHXQKjqWQ9VQ';

interface Grecaptcha {
  ready?: (callback: () => void) => void;
  execute: (siteKey: string, options: { action: string }) => Promise<string>;
}

const messageOf = (err: unknown) => (err instanceof Error ? err.message : undefined);

const MAX_WAIT_MS = 8_000;

/**
 * Load the reCAPTCHA v3 script once globally.
 * Returns an `execute(action)` function that resolves to a token.
 *
 * If NEXT_PUBLIC_RECAPTCHA_SITE_KEY is not set, `execute()` returns `undefined`
 * (dev-friendly — backend will also skip verification).
 */
export function useRecaptcha() {
  const loadedRef = useRef(false);

  useEffect(() => {
    if (loadedRef.current) return;
    if (document.querySelector(`script[src*="recaptcha/api.js"]`)) {
      loadedRef.current = true;
      return;
    }

    const script = document.createElement('script');
    script.src = `https://www.google.com/recaptcha/api.js?render=${RECAPTCHA_SITE_KEY}`;
    script.async = true;
    script.defer = true;
    document.head.appendChild(script);
    loadedRef.current = true;
  }, []);

  const execute = useCallback(
    async (action: string): Promise<string | undefined> => {
      if (!RECAPTCHA_SITE_KEY) return undefined;

      // Wait for grecaptcha to be ready
      return new Promise((resolve) => {
        // Never leave sign-in or payment hanging when Google is slow (later resolves are ignored)
        setTimeout(() => resolve('FRONTEND_ERROR: timed_out'), MAX_WAIT_MS);
        const w = window as Window & { grecaptcha?: Grecaptcha };
        if (w.grecaptcha?.ready) {
          const grecaptcha = w.grecaptcha;
          w.grecaptcha.ready(async () => {
            try {
              const token = await grecaptcha.execute(RECAPTCHA_SITE_KEY, { action });
              resolve(token);
            } catch (err) {
              resolve(`FRONTEND_ERROR: ${messageOf(err) || 'unknown_execute_error'}`);
            }
          });
        } else {
          // Script not loaded yet, retry after a delay
          setTimeout(async () => {
            try {
              if (w.grecaptcha?.execute) {
                const token = await w.grecaptcha.execute(RECAPTCHA_SITE_KEY, { action });
                resolve(token);
              } else {
                resolve('FRONTEND_ERROR: grecaptcha_not_found (Adblocker?)');
              }
            } catch (err) {
              resolve(`FRONTEND_ERROR: timeout_execute_failed: ${messageOf(err)}`);
            }
          }, 1000);
        }
      });
    },
    []
  );

  return { execute, isConfigured: !!RECAPTCHA_SITE_KEY };
}
