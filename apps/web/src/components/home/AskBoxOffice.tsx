"use client";

import { useRef, useState } from "react";
import { useAssistantStore } from "@/stores/assistant.store";
import { BoxOfficeWindow } from "@/components/foyer/BoxOfficeWindow";
import { Button } from "@/components/ui";

const EXAMPLES = [
  "A thriller tonight after 8",
  "Cheapest IMAX this weekend",
  "Family film on Sunday morning",
  "Which theatres have recliners?",
];

/** Say what you want in your own words: hands the question to the assistant. */
export function AskBoxOffice() {
  const ask = useAssistantStore((s) => s.ask);
  const [value, setValue] = useState("");
  const field = useRef<HTMLInputElement>(null);

  function submit(question: string) {
    if (!question.trim()) return field.current?.focus();
    ask(question);
    setValue("");
  }

  return (
    <section aria-labelledby="ask-title" className="mx-auto mt-20 grid max-w-7xl items-end gap-x-14 px-4 sm:px-6 md:grid-cols-[280px_1fr] lg:grid-cols-[340px_1fr] lg:px-8">
      <BoxOfficeWindow className="order-last mx-auto block w-56 md:order-none md:w-full" />
      <div className="self-center pb-10">
        <h2 id="ask-title" className="font-display text-5xl !font-black sm:text-6xl">Ask at the box office</h2>
        <p className="mt-4 max-w-xl text-lg">
          Say what you feel like and when you are free. The assistant checks today&apos;s real showtimes, prices and free
          seats, and answers with a link to the seat map.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(value);
          }}
          className="mt-6 flex max-w-2xl flex-col gap-3 sm:flex-row"
        >
          <input
            ref={field}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Something funny tonight, under ₹250"
            className="h-13 min-w-0 flex-1 rounded-card border-2 border-card-ink bg-white px-4 text-lg text-card-ink placeholder:text-card-soft max-sm:flex-none"
            aria-label="Ask the movie assistant"
          />
          <Button type="submit" size="lg">Ask</Button>
        </form>
        <ul className="mt-3 flex flex-wrap gap-x-6">
          {EXAMPLES.map((ex) => (
            <li key={ex}>
              <button onClick={() => submit(ex)} className="min-h-11 text-left underline decoration-1 underline-offset-4 hover:decoration-2">
                {ex}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
