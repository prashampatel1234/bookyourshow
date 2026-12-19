"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/constants";
import { useAssistantStore } from "@/stores/assistant.store";
import { useCityStore } from "@/stores/city.store";

export interface Message {
  role: "user" | "assistant";
  content: string;
  streaming?: boolean;
  error?: boolean;
  /** What the assistant is looking up right now (tool call in progress) */
  status?: string;
}

export interface Session {
  id: string;
  title: string;
  lastMessageAt: string;
  messageCount: number;
  preview: string;
}

const STREAM_TIMEOUT_MS = 50_000;
const GREETING: Message = {
  role: "assistant",
  content:
    "Hello. I can look up **showtimes, prices and free seats**, suggest a film, or find your bookings. What would you like to see?",
};

function authHeader(): Record<string, string> {
  const token = localStorage.getItem("bys_access_token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/** One conversation with the assistant: streaming replies, saved sessions, cancel and retry. */
export function useAssistantChat() {
  const { city } = useCityStore();
  const open = useAssistantStore((s) => s.open);
  const pendingPrompt = useAssistantStore((s) => s.pendingPrompt);
  const [view, setView] = useState<"chat" | "history">("chat");
  const [messages, setMessages] = useState<Message[]>([GREETING]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [available, setAvailable] = useState(true);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Check if the assistant is configured
  useEffect(() => {
    fetch(`${API_BASE_URL}/ai/status`)
      .then((r) => r.json())
      .then((d) => setAvailable(d.data?.available ?? false))
      .catch(() => setAvailable(false));
  }, []);

  async function showHistory() {
    setView("history");
    setLoadingSessions(true);
    try {
      const res = await fetch(`${API_BASE_URL}/ai/sessions`, { headers: authHeader() });
      const data = await res.json();
      if (data.success) setSessions(data.data.sessions);
    } catch {}
    setLoadingSessions(false);
  }

  async function loadSession(sessionId: string) {
    try {
      const res = await fetch(`${API_BASE_URL}/ai/sessions/${sessionId}`, { headers: authHeader() });
      const data = await res.json();
      if (data.success) {
        setMessages(data.data.session.messages.map((m: Message) => ({ role: m.role, content: m.content })));
        setCurrentSessionId(sessionId);
        setView("chat");
      }
    } catch {}
  }

  async function deleteSession(sessionId: string) {
    try {
      await fetch(`${API_BASE_URL}/ai/sessions/${sessionId}`, { method: "DELETE", headers: authHeader() });
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (currentSessionId === sessionId) {
        setCurrentSessionId(null);
        setMessages([GREETING]);
      }
    } catch {}
  }

  function startNewChat() {
    // Cancel any in-flight request
    if (abortRef.current) abortRef.current.abort();
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    setCurrentSessionId(null);
    setMessages([GREETING]);
    setInput("");
    setLoading(false);
    setView("chat");
  }

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || loading) return;
    setInput("");

    const userMsg: Message = { role: "user", content: text };
    const assistantMsg: Message = { role: "assistant", content: "", streaming: true };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setLoading(true);

    // Cancel any previous in-flight request
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();

    // Client-side timeout — never stay stuck
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => {
      if (abortRef.current) abortRef.current.abort();
    }, STREAM_TIMEOUT_MS);

    const markError = (msg: string) => {
      setMessages((prev) =>
        prev.map((m, i) =>
          i === prev.length - 1
            ? { ...m, content: msg, streaming: false, error: true }
            : m
        )
      );
    };

    try {
      const token = localStorage.getItem("bys_access_token");
      const history = messages
        .filter((m) => !m.streaming && !m.error)
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch(`${API_BASE_URL}/ai/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message: text,
          history,
          city,
          ...(currentSessionId ? { sessionId: currentSessionId } : {}),
        }),
        signal: abortRef.current.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error("AI service unavailable");
      }

      // Capture session ID from response headers
      const newSessionId = res.headers.get("X-Session-Id");
      if (newSessionId && !currentSessionId) {
        setCurrentSessionId(newSessionId);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const json = JSON.parse(line.slice(6));
            if (json.done) {
              setMessages((prev) =>
                prev.map((m, i) => (i === prev.length - 1 ? { ...m, streaming: false } : m))
              );
              if (timeoutRef.current) clearTimeout(timeoutRef.current);
            } else if (json.error) {
              markError(`I encountered an issue: ${json.error}`);
              if (timeoutRef.current) clearTimeout(timeoutRef.current);
            } else if (json.tool) {
              setMessages((prev) =>
                prev.map((m, i) => (i === prev.length - 1 ? { ...m, status: json.tool.label } : m))
              );
            } else if (json.content) {
              setMessages((prev) =>
                prev.map((m, i) =>
                  i === prev.length - 1 ? { ...m, content: m.content + json.content, status: undefined } : m
                )
              );
            }
          } catch {}
        }
      }

      // Ensure streaming is always resolved
      setMessages((prev) =>
        prev.map((m, i) => (i === prev.length - 1 ? { ...m, streaming: false } : m))
      );
    } catch (err) {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (err instanceof Error && err.name === "AbortError") {
        markError("Request timed out. Please try again with a shorter question.");
      } else {
        markError("Connection error. Please check your network and try again.");
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }, [loading, messages, currentSessionId, city]);

  // A question asked from elsewhere (search, home page, film page) is sent on open
  useEffect(() => {
    if (!open || !pendingPrompt || loading) return;
    const prompt = useAssistantStore.getState().takePendingPrompt();
    if (prompt) {
      setView("chat");
      sendMessage(prompt);
    }
  }, [open, pendingPrompt, loading, sendMessage]);

  return {
    view,
    setView,
    messages,
    input,
    setInput,
    loading,
    available,
    sessions,
    loadingSessions,
    showHistory,
    loadSession,
    deleteSession,
    startNewChat,
    sendMessage,
    cancel: () => abortRef.current?.abort(),
  };
}
