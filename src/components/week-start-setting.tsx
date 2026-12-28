"use client";

import { useRef, useState } from "react";
import { WEEK_START_CHOICES, type WeekStartsOn } from "@/domain/calendar";
import { setWeekStartsOn } from "@/server/actions";

export function WeekStartSetting({ value }: { value: WeekStartsOn }) {
  const [choice, setChoice] = useState(value);
  const [message, setMessage] = useState<string | null>(null);
  const request = useRef(0);

  async function choose(next: WeekStartsOn) {
    const previous = choice;
    const id = request.current + 1;
    request.current = id;
    setChoice(next);
    setMessage(null);
    try {
      const result = await setWeekStartsOn(next);
      if (request.current !== id) return;
      if (!result.ok) {
        setChoice(previous);
        setMessage("Could not save that week start.");
      }
    } catch {
      if (request.current !== id) return;
      setChoice(previous);
      setMessage("Could not save that week start.");
    }
  }

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-[0.95rem] font-semibold">Week starts on</legend>
      {WEEK_START_CHOICES.map((option) => (
        <label key={option.value} className="flex items-center gap-2 font-normal">
          <input
            type="radio"
            name="week-starts-on"
            value={option.value}
            checked={choice === option.value}
            onChange={() => {
              void choose(option.value);
            }}
          />
          {option.label}
        </label>
      ))}
      {message ? <p role="status">{message}</p> : null}
    </fieldset>
  );
}
