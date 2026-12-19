"use client";

import type { InputHTMLAttributes, ReactNode, RefObject } from "react";
import { useVoiceInput } from "@/components/use-voice-input";

const micButtonClass =
  "inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-ink/20 px-3 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato motion-reduce:transition-none";

export function VoiceInputField({
  value,
  onChange,
  disabled,
  className,
  micLabel = { idle: "Search by voice", active: "Stop recording" },
  trailing,
  toolbar,
  inputRef,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "disabled"> & {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  micLabel?: { idle: string; active: string };
  trailing?: ReactNode;
  toolbar?: ReactNode;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const { supported, phase, error, toggle, cancel } = useVoiceInput({
    onText: onChange,
    disabled,
  });
  const recording = phase === "recording";
  const transcribing = phase === "transcribing";

  const inputRow = (
    <div className="flex min-w-0 items-stretch gap-2">
      <input
        ref={inputRef}
        {...rest}
        value={value}
        disabled={disabled}
        className={[className, "min-h-11 min-w-0 flex-1"].filter(Boolean).join(" ")}
        onChange={(event) => {
          cancel();
          onChange(event.target.value);
        }}
      />
      {supported ? (
        <button
          type="button"
          className={`${micButtonClass} ${recording ? "border-tomato text-tomato" : ""}`}
          disabled={disabled || transcribing}
          aria-pressed={recording}
          aria-label={recording ? micLabel.active : micLabel.idle}
          onClick={toggle}
        >
          <MicIcon recording={recording} />
        </button>
      ) : null}
      {trailing}
    </div>
  );

  return (
    <div className="grid min-w-0 gap-1">
      {toolbar ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
          <div className="min-w-0 flex-1">{inputRow}</div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">{toolbar}</div>
        </div>
      ) : (
        inputRow
      )}
      {transcribing ? (
        <p className="text-sm text-muted" role="status">
          Transcribing…
        </p>
      ) : null}
      {recording ? (
        <p className="text-sm text-muted" role="status">
          Recording…
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-tomato" role="status">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function MicIcon({ recording }: { recording: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`h-5 w-5 ${recording ? "animate-pulse motion-reduce:animate-none" : ""}`}
    >
      <path
        d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
      />
      <path
        d="M6 11a6 6 0 0 0 12 0M12 17v4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
