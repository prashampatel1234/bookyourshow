"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { clock } from "@/lib/showtimes";

const STEP = 15;

interface TimeRailProps {
  /** Start time in minutes → how many shows start then. */
  counts: Map<number, number>;
  /** Start times whose films are listed below the rail. */
  picked: number[];
  /** Minutes after midnight the marker is on. */
  value: number;
  onChange: (minutes: number) => void;
  /** First and last hour on the board. */
  from: number;
  to: number;
  valueText: string;
}

/**
 * The day's timetable as a letter board: one slip per show, stacked over its
 * start time, and a marker to say when you are free. The marker is a native
 * range input laid over the board, so drag, tap, arrow keys, Home and End work.
 */
export function TimeRail({ counts, picked, value, onChange, from, to, valueText }: TimeRailProps) {
  const at = (minutes: number) => `${((minutes - from) / (to - from)) * 100}%`;
  const tallest = Math.max(1, ...counts.values());
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);
  const crowded = hours.length > 11;

  return (
    <div className="letterboard relative select-none px-6 pb-2 pt-12 sm:px-12">
      <div className="relative">
        <div className="flex h-18 items-end border-b-2 border-white" aria-hidden="true">
          {[...counts].map(([time, count]) => (
            <div key={time} className="absolute bottom-[calc(100%-4.5rem)] w-7 -translate-x-1/2 sm:w-10" style={{ left: at(time), height: "4.25rem" }}>
              <div className="flex h-full flex-col-reverse gap-[2px]">
                {Array.from({ length: count }, (_, i) => (
                  <span
                    key={i}
                    className={`max-h-2.5 w-full ${picked.includes(time) ? "bg-ticket" : "bg-white/45"}`}
                    style={{ height: `calc(${100 / tallest}% - 2px)` }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="relative h-8" aria-hidden="true">
          {hours.map((h, i) => (
            <span
              key={h}
              className={`font-display absolute top-2 -translate-x-1/2 whitespace-nowrap text-xl !font-bold ${crowded && i % 2 ? "max-sm:hidden" : ""}`}
              style={{ left: at(h) }}
            >
              {h / 60 % 12 || 12}
              {(i === 0 || h === 720) && <span className="ml-0.5 text-[15px]">{h % 1440 < 720 ? "am" : "pm"}</span>}
            </span>
          ))}
        </div>

        <input
          type="range"
          min={from}
          max={to}
          step={STEP}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label="When are you free?"
          aria-valuetext={valueText}
          className="time-rail peer absolute -inset-x-[22px] -top-10 bottom-0 z-10 w-[calc(100%+44px)] opacity-0"
        />

        {/* The marker the range input drives */}
        <div
          className="pointer-events-none absolute -top-10 bottom-8 w-0.5 bg-ticket ring-ticket peer-focus-visible:[&>span]:outline-3"
          style={{ left: at(value) }}
          aria-hidden="true"
        >
          <span
            className="font-display absolute top-0 flex items-center whitespace-nowrap rounded-card bg-ticket px-1 py-1.5 text-[23px] leading-none text-card-ink outline-offset-2 outline-white"
            style={{ transform: `translateX(-${at(value)})` }}
          >
            <ChevronLeft className="h-5 w-5" />
            {clock(value)}
            <ChevronRight className="h-5 w-5" />
          </span>
        </div>
      </div>
    </div>
  );
}
