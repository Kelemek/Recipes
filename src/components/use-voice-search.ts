"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import {
  createVoiceSearchSession,
  speechErrorUserMessage,
  voiceSearchSupported,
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
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const owner = useRef(Symbol("voice-search"));
  const sessionRef = useRef<ReturnType<typeof createVoiceSearchSession>>(null);
  const supported = useSyncExternalStore(subscribeSupported, clientSupported, serverSupported);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const stopSession = useCallback(() => {
    sessionRef.current?.abort();
    sessionRef.current = null;
    setListening(false);
    releaseVoiceSearch(owner.current);
  }, []);

  useEffect(() => {
    const id = owner.current;
    return () => {
      sessionRef.current?.abort();
      releaseVoiceSearch(id);
    };
  }, []);

  const onType = useCallback(
    (next: string) => {
      if (listening) stopSession();
      setStatus(null);
      onChange(next);
    },
    [listening, onChange, stopSession],
  );

  const startSession = useCallback(() => {
    if (disabled || !supported) return;
    stopSession();
    const session = createVoiceSearchSession({
      onStart: () => {
        setListening(true);
        setStatus(null);
      },
      onEnd: () => {
        setListening(false);
        sessionRef.current = null;
        releaseVoiceSearch(owner.current);
      },
      onTranscript: (text, kind) => {
        onChange(text);
        if (kind === "final") setStatus(null);
      },
      onError: (kind: SpeechRecognitionErrorKind) => {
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
  }, [disabled, onChange, stopSession, supported]);

  const toggleListening = useCallback(() => {
    if (listening) stopSession();
    else startSession();
  }, [listening, startSession, stopSession]);

  return {
    supported,
    listening,
    status,
    toggleListening,
    inputProps: {
      value,
      onChange: (event: ChangeEvent<HTMLInputElement>) => onType(event.target.value),
      disabled,
    },
  };
}