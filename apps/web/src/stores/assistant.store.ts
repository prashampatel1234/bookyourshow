import { create } from "zustand";

// Lets any part of the UI (command bar, hero prompt, movie pages) open the
// AI assistant, optionally with a question that is sent right away.
interface AssistantState {
  open: boolean;
  pendingPrompt: string | null;
  setOpen: (open: boolean) => void;
  toggle: () => void;
  ask: (prompt: string) => void;
  takePendingPrompt: () => string | null;
}

export const useAssistantStore = create<AssistantState>((set, get) => ({
  open: false,
  pendingPrompt: null,
  setOpen: (open) => set({ open }),
  toggle: () => set((s) => ({ open: !s.open })),
  ask: (prompt) => set({ open: true, pendingPrompt: prompt.trim() || null }),
  takePendingPrompt: () => {
    const prompt = get().pendingPrompt;
    if (prompt) set({ pendingPrompt: null });
    return prompt;
  },
}));
