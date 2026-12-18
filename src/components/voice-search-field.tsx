"use client";

import {
  forwardRef,
  useImperativeHandle,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { useVoiceSearch } from "@/components/use-voice-search";

const micButtonClass =
  "inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-md border border-ink/20 px-3 hover:bg-ink/5 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato motion-reduce:transition-none";

export type VoiceSearchHandle = {
  stopListening: () => void;
};

export const VoiceSearchField = forwardRef(function VoiceSearchField(
  {
    value,
    onChange,
    disabled,
    className,
    micLabel = { idle: "Search by voice", active: "Stop listening" },
    trailing,
    transcriptMode = "replace",
    commitInterim = true,
    inputRef,
    ...rest
  }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "disabled"> & {
    value: string;
    onChange: (value: string) => void;
    disabled?: boolean;
    micLabel?: { idle: string; active: string };
    trailing?: ReactNode;
    transcriptMode?: "replace" | "append";
    commitInterim?: boolean;
    inputRef?: RefObject<HTMLInputElement | null>;
  },
  ref: Ref<VoiceSearchHandle>,
) {
  const { supported, listening, status, toggleListening, stopSession, inputProps } = useVoiceSearch({
    value,
    onChange,
    disabled,
    transcriptMode,
    commitInterim,
  });

  useImperativeHandle(ref, () => ({ stopListening: stopSession }), [stopSession]);

  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex min-w-0 items-stretch gap-2">
        <input
          ref={inputRef}
          {...rest}
          {...inputProps}
          className={[className, "min-h-11 min-w-0 flex-1"].filter(Boolean).join(" ")}
        />
        {supported ? (
          <button
            type="button"
            className={`${micButtonClass} ${listening ? "border-tomato text-tomato" : ""}`}
            disabled={disabled}
            aria-pressed={listening}
            aria-label={listening ? micLabel.active : micLabel.idle}
            onClick={toggleListening}
          >
            <MicIcon listening={listening} />
          </button>
        ) : null}
        {trailing}
      </div>
      {status ? (
        <p className="text-sm text-muted" role="status">
          {status}
        </p>
      ) : null}
    </div>
  );
});

function MicIcon({ listening }: { listening: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`h-5 w-5 ${listening ? "animate-pulse motion-reduce:animate-none" : ""}`}>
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
