"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { MessageCircle, SendHorizontal, X } from "lucide-react";
import { useAssistantStore } from "@/stores/assistant.store";
import { useAuthStore } from "@/stores/auth.store";
import { ChatHistory } from "./ChatHistory";
import { Markdown } from "./Markdown";
import { useAssistantChat, type Message } from "./useAssistantChat";

const SUGGESTIONS = [
  "What's showing tonight after 8 pm?",
  "Cheapest IMAX show this weekend?",
  "Recommend a feel-good comedy",
  "Which theatres have recliners?",
];

const HEADER_BUTTON = "min-h-11 px-2.5 text-[15px] font-semibold underline decoration-1 underline-offset-4 hover:decoration-2";

/** The box office: a chat panel that answers from live showtimes. */
export function Assistant() {
  const { isAuthenticated } = useAuthStore();
  const open = useAssistantStore((s) => s.open);
  const toggleOpen = useAssistantStore((s) => s.toggle);
  const setOpen = useAssistantStore((s) => s.setOpen);
  const chat = useAssistantChat();
  // The seat map needs its corners: there, the assistant opens from the search in the header
  const overSeats = usePathname()?.startsWith("/book/");

  return (
    <div className="no-print">
      <button
        id="ai-chat-toggle"
        onClick={toggleOpen}
        className={`fixed bottom-5 right-4 z-50 h-14 w-14 items-center justify-center rounded-full border-2 border-card-ink bg-ticket text-card-ink transition-transform duration-150 hover:scale-105 sm:right-6 ${
          overSeats && !open ? "hidden" : "flex"
        }`}
        aria-label={open ? "Close AI movie assistant" : "Open AI movie assistant"}
      >
        {open ? <X className="h-7 w-7" /> : <MessageCircle className="h-7 w-7" />}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.16 }}
            role="dialog"
            aria-label="Movie assistant"
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
            className="fixed bottom-22 right-3 z-50 flex h-[min(600px,calc(100dvh-7rem))] w-[500px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-card border-2 border-card-ink bg-card text-card-ink sm:right-6"
          >
            <header className="flex shrink-0 items-center gap-1 bg-velvet py-1.5 pl-4 pr-2 text-white [--color-card-ink:#ffd02e]">
              <div className="flex-1">
                <p className="font-display text-2xl">Box office</p>
                {!chat.available && <p className="text-sm">Closed at the moment</p>}
              </div>
              {isAuthenticated && (
                <>
                  <button onClick={() => (chat.view === "history" ? chat.setView("chat") : chat.showHistory())} className={HEADER_BUTTON}>
                    {chat.view === "history" ? "Back to chat" : "Past chats"}
                  </button>
                  <button onClick={chat.startNewChat} className={HEADER_BUTTON}>New chat</button>
                </>
              )}
            </header>

            {chat.view === "history" ? (
              <ChatHistory
                sessions={chat.sessions}
                loading={chat.loadingSessions}
                onOpen={chat.loadSession}
                onDelete={chat.deleteSession}
              />
            ) : (
              <Conversation chat={chat} />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Conversation({ chat }: { chat: ReturnType<typeof useAssistantChat> }) {
  const { messages, input, setInput, loading, available, sendMessage, cancel } = chat;
  const end = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [messages]);

  // The panel has just opened
  useEffect(() => {
    const t = setTimeout(() => field.current?.focus(), 200);
    return () => clearTimeout(t);
  }, []);

  return (
    <>
      <div className="flex-1 space-y-4 overflow-y-auto scroll-smooth px-4 py-4">
        {messages.map((msg, i) => (
          <Bubble key={i} message={msg} onRetry={() => sendMessage(messages[i - 1]?.content || "")} />
        ))}
        <div ref={end} />
      </div>

      {messages.length === 1 && available && (
        <ul className="shrink-0 px-4 pb-2">
          {SUGGESTIONS.map((s) => (
            <li key={s}>
              <button
                onClick={() => sendMessage(s)}
                className="min-h-11 w-full border-t border-card-line text-left font-medium hover:bg-ticket"
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex shrink-0 items-center gap-2 border-t-2 border-card-ink p-2.5">
        <input
          ref={field}
          id="ai-chat-input"
          type="text"
          aria-label="Your question"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && sendMessage(input)}
          placeholder={available ? "Ask about films or showtimes" : "The assistant is not available"}
          disabled={loading || !available}
          className="h-11 min-w-0 flex-1 rounded-card border-2 border-card-ink/45 px-3 placeholder:text-card-soft disabled:opacity-60"
        />
        {loading ? (
          <button onClick={cancel} className="h-11 rounded-card border-2 border-card-ink px-3 font-semibold hover:bg-card-line">
            Stop
          </button>
        ) : (
          <button
            id="ai-chat-send"
            aria-label="Send message"
            onClick={() => sendMessage(input)}
            disabled={!input.trim() || !available}
            className="flex h-11 w-12 items-center justify-center rounded-card bg-velvet text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            <SendHorizontal className="h-5 w-5" />
          </button>
        )}
      </div>
    </>
  );
}

function Bubble({ message: msg, onRetry }: { message: Message; onRetry: () => void }) {
  if (msg.role === "user") {
    return <p className="ml-auto w-fit max-w-[85%] rounded-card bg-ticket px-3 py-2">{msg.content}</p>;
  }
  if (msg.error) {
    return (
      <div className="border-l-4 border-alert pl-3">
        <p>{msg.content}</p>
        <button onClick={onRetry} className="min-h-11 font-semibold underline underline-offset-4">Try again</button>
      </div>
    );
  }
  return (
    <div className="min-w-0">
      {msg.content ? (
        <Markdown text={msg.content} />
      ) : msg.streaming ? (
        <p role="status" className="animate-pulse text-card-soft">{msg.status ? `${msg.status}…` : "One moment…"}</p>
      ) : null}
    </div>
  );
}
