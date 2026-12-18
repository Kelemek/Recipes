"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import {
  createVoiceSearchSession,
  speechErrorUserMessage,
  voiceSearchSupported,
  VOICE_LISTEN_TIMEOUT_MESSAGE,
  VOICE_LISTEN_TIMEOUT_MS,
  type SpeechRecognitionErrorKind,
} from "@/domain/speech-recognition";
import { claimVoiceSearch, releaseVoiceSearch } from "@/domain/voice-search-registry";

function subscribeSupported() {
  return () => undefined;
}

function clientSupported(): boolean {
  return voiceSearchSupported();
}

function serverSupported(): boolean {
  return false;
}

export function useVoiceSearch({
  value,
  onChange,
  disabled = false,
  transcriptMode = "replace",
  commitInterim = true,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  transcriptMode?: "replace" | "append";
  commitInterim?: boolean;
}) {
  const owner = useRef(Symbol("voice-search"));
  const sessionRef = useRef<ReturnType<typeof createVoiceSearchSession>>(null);
  const timeoutRef = useRef<number | null>(null);
  const intentionalStop = useRef(false);
  const baselineRef = useRef(value);
  const supported = useSyncExternalStore(subscribeSupported, clientSupported, serverSupported);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const clearTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const stopSession = useCallback(() => {
    intentionalStop.current = true;
    clearTimer();
    sessionRef.current?.abort();
    sessionRef.current = null;
    setListening(false);
    setPreview(null);
    releaseVoiceSearch(owner.current);
  }, [clearTimer]);

  useEffect(() => {
    const id = owner.current;
    return () => {
      intentionalStop.current = true;
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
      sessionRef.current?.abort();
      releaseVoiceSearch(id);
    };
  }, []);

  const onType = useCallback(
    (next: string) => {
      if (listening) stopSession();
      setStatus(null);
      setPreview(null);
      onChange(next);
    },
    [listening, onChange, stopSession],
  );

  const applyTranscript = useCallback(
    (text: string) => {
      if (transcriptMode === "append") {
        const base = baselineRef.current.trim();
        return base === "" ? text : `${base} ${text}`;
      }
      return text;
    },
    [transcriptMode],
  );

  const startSession = useCallback(() => {
    if (disabled || !supported) return;
    stopSession();
    intentionalStop.current = false;
    baselineRef.current = value;
    const session = createVoiceSearchSession({
      onStart: () => {
        setListening(true);
        setStatus("Listening…");
        timeoutRef.current = window.setTimeout(() => {
          stopSession();
          setStatus(VOICE_LISTEN_TIMEOUT_MESSAGE);
        }, VOICE_LISTEN_TIMEOUT_MS);
      },
      onEnd: () => {
        clearTimer();
        setListening(false);
        setPreview(null);
        sessionRef.current = null;
        releaseVoiceSearch(owner.current);
      },
      onTranscript: (text, kind) => {
        const next = applyTranscript(text);
        if (kind === "interim" && !commitInterim) {
          setPreview(next);
          return;
        }
        setPreview(null);
        onChange(next);
        if (kind === "final") setStatus(null);
      },
      onError: (kind: SpeechRecognitionErrorKind) => {
        if (kind === "aborted" && intentionalStop.current) return;
        setStatus(speechErrorUserMessage(kind));
      },
    });
    if (!session) return;
    sessionRef.current = session;
    claimVoiceSearch(owner.current, () => session.abort());
    try {
      session.start();
    } catch {
      stopSession();
      setStatus(speechErrorUserMessage("other"));
    }
  }, [applyTranscript, clearTimer, commitInterim, disabled, onChange, stopSession, supported, value]);

  const toggleListening = useCallback(() => {
    if (listening) stopSession();
    else startSession();
  }, [listening, startSession, stopSession]);

  return {
    supported,
    listening,
    status,
    preview,
    stopSession,
    toggleListening,
    inputProps: {
      value: preview ?? value,
      onChange: (event: ChangeEvent<HTMLInputElement>) => onType(event.target.value),
      disabled,
    },
  };
}
