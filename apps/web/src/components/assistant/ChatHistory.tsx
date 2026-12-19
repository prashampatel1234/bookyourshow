"use client";

import { Trash2 } from "lucide-react";
import type { Session } from "./useAssistantChat";

interface ChatHistoryProps {
  sessions: Session[];
  loading: boolean;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
}

export function ChatHistory({ sessions, loading, onOpen, onDelete }: ChatHistoryProps) {
  if (loading) return <p role="status" className="flex-1 p-4 text-card-soft">Looking for your past chats…</p>;
  if (!sessions.length) return <p className="flex-1 p-4">No saved chats yet. Questions you ask while signed in are kept here.</p>;

  return (
    <ul className="flex-1 overflow-y-auto">
      {sessions.map((s) => (
        <li key={s.id} className="flex items-center border-b border-card-line">
          <button onClick={() => onOpen(s.id)} className="min-w-0 flex-1 px-4 py-3 text-left hover:bg-ticket focus-visible:-outline-offset-3">
            <span className="block truncate font-semibold">{s.title}</span>
            {s.preview && <span className="block truncate text-[15px] text-card-soft">{s.preview}</span>}
            <span className="block text-sm text-card-soft">{s.messageCount} messages</span>
          </button>
          <button
            onClick={() => onDelete(s.id)}
            aria-label={`Delete chat: ${s.title}`}
            className="flex h-11 w-11 shrink-0 items-center justify-center hover:text-alert"
          >
            <Trash2 className="h-5 w-5" />
          </button>
        </li>
      ))}
    </ul>
  );
}
