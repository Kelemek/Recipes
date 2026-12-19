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
  const generationRef = useRef(0);
  const listeningRef = useRef(false);
  const supported = useSyncExternalStore(subscribeSupported, clientSupported, serverSupported);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const setListeningState = useCallback((next: boolean) => {
    listeningRef.current = next;
    setListening(next);
  }, []);

  const clearTimer = useCallback(() => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, []);

  const abandon = useCallback(() => {
    intentionalStop.current = true;
    generationRef.current += 1;
    clearTimer();
    const session = sessionRef.current;
    sessionRef.current = null;
    session?.abort();
    setListeningState(false);
    setPreview(null);
    releaseVoiceSearch(owner.current);
  }, [clearTimer, setListeningState]);

  const armTimer = useCallback(
    (generation: number) => {
      clearTimer();
      timeoutRef.current = window.setTimeout(() => {
        if (generationRef.current !== generation) return;
        abandon();
        setStatus(VOICE_LISTEN_TIMEOUT_MESSAGE);
      }, VOICE_LISTEN_TIMEOUT_MS);
    },
    [abandon, clearTimer],
  );

  const stopSession = abandon;

  useEffect(() => {
    const id = owner.current;
    return () => {
      intentionalStop.current = true;
      generationRef.current += 1;
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
      sessionRef.current?.abort();
      sessionRef.current = null;
      releaseVoiceSearch(id);
    };
  }, []);

  const onType = useCallback(
    (next: string) => {
      if (listeningRef.current || sessionRef.current !== null) abandon();
      setStatus(null);
      setPreview(null);
      onChange(next);
    },
    [abandon, onChange],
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
    abandon();
    const generation = generationRef.current;
    intentionalStop.current = false;
    baselineRef.current = value;
    setListeningState(true);
    setStatus("Listening…");
    const session = createVoiceSearchSession({
      onStart: () => {
        if (generationRef.current !== generation) return;
        setListeningState(true);
        setStatus("Listening…");
      },
      onEnd: () => {
        if (generationRef.current !== generation) return;
        clearTimer();
        setListeningState(false);
        setPreview(null);
        sessionRef.current = null;
        releaseVoiceSearch(owner.current);
      },
      onTranscript: (text, kind) => {
        if (generationRef.current !== generation) return;
        armTimer(generation);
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
        if (generationRef.current !== generation) return;
        if (kind === "aborted" && intentionalStop.current) return;
        setStatus(speechErrorUserMessage(kind));
      },
    });
    if (!session) {
      setListeningState(false);
      setStatus(speechErrorUserMessage("other"));
      return;
    }
    sessionRef.current = session;
    claimVoiceSearch(owner.current, () => abandon());
    armTimer(generation);
    try {
      session.start();
    } catch {
      abandon();
      setStatus(speechErrorUserMessage("other"));
    }
  }, [
    abandon,
    applyTranscript,
    armTimer,
    clearTimer,
    commitInterim,
    disabled,
    onChange,
    setListeningState,
    supported,
    value,
  ]);

  const toggleListening = useCallback(() => {
    if (listeningRef.current) {
      intentionalStop.current = true;
      clearTimer();
      setListeningState(false);
      setPreview(null);
      setStatus(null);
      try {
        sessionRef.current?.stop();
      } catch {
        abandon();
      }
      return;
    }
    startSession();
  }, [abandon, clearTimer, setListeningState, startSession]);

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
