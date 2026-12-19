"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import {
  createVoiceSearchSession,
  speechErrorUserMessage,
  voiceSearchSupported,
  VOICE_LISTEN_TIMEOUT_MESSAGE,
  VOICE_LISTEN_TIMEOUT_MS,
  VOICE_START_RETRY_MS,
  VOICE_START_TIMEOUT_MS,
  type SpeechRecognitionErrorKind,
  type VoiceSearchSessionCallbacks,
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
  const retryRef = useRef<number | null>(null);
  const intentionalStop = useRef(false);
  const baselineRef = useRef(value);
  const generationRef = useRef(0);
  const listeningRef = useRef(false);
  const pendingTranscriptRef = useRef<string | null>(null);
  const commitInterimRef = useRef(commitInterim);
  const onChangeRef = useRef(onChange);
  const supported = useSyncExternalStore(subscribeSupported, clientSupported, serverSupported);
  const [listening, setListening] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    commitInterimRef.current = commitInterim;
    onChangeRef.current = onChange;
  }, [commitInterim, onChange]);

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

  const clearRetry = useCallback(() => {
    if (retryRef.current !== null) {
      window.clearTimeout(retryRef.current);
      retryRef.current = null;
    }
  }, []);

  const commitPending = useCallback(() => {
    const pending = pendingTranscriptRef.current;
    pendingTranscriptRef.current = null;
    if (pending === null || commitInterimRef.current) return;
    onChangeRef.current(pending);
  }, []);

  const abandon = useCallback(() => {
    intentionalStop.current = true;
    generationRef.current += 1;
    clearTimer();
    clearRetry();
    const session = sessionRef.current;
    sessionRef.current = null;
    session?.abort();
    pendingTranscriptRef.current = null;
    setListeningState(false);
    setPreview(null);
    setStatus(null);
    releaseVoiceSearch(owner.current);
  }, [clearRetry, clearTimer, setListeningState]);

  const armTimer = useCallback(
    (generation: number, delay: number) => {
      clearTimer();
      timeoutRef.current = window.setTimeout(() => {
        if (generationRef.current !== generation) return;
        commitPending();
        abandon();
        setStatus(VOICE_LISTEN_TIMEOUT_MESSAGE);
      }, delay);
    },
    [abandon, clearTimer, commitPending],
  );

  const stopSession = abandon;

  useEffect(() => {
    const id = owner.current;
    function releaseIfListening() {
      if (!listeningRef.current && sessionRef.current === null) return;
      commitPending();
      abandon();
    }
    function releaseIfHidden() {
      if (document.hidden) releaseIfListening();
    }
    document.addEventListener("visibilitychange", releaseIfHidden);
    window.addEventListener("pagehide", releaseIfListening);
    return () => {
      document.removeEventListener("visibilitychange", releaseIfHidden);
      window.removeEventListener("pagehide", releaseIfListening);
      intentionalStop.current = true;
      generationRef.current += 1;
      if (timeoutRef.current !== null) window.clearTimeout(timeoutRef.current);
      if (retryRef.current !== null) window.clearTimeout(retryRef.current);
      sessionRef.current?.abort();
      sessionRef.current = null;
      releaseVoiceSearch(id);
    };
  }, [abandon, commitPending]);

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
    pendingTranscriptRef.current = null;
    setListeningState(true);
    setStatus("Listening…");

    const callbacks: VoiceSearchSessionCallbacks = {
      onStart: () => {
        if (generationRef.current !== generation || sessionRef.current === null) return;
        setListeningState(true);
        setStatus("Listening…");
        armTimer(generation, VOICE_LISTEN_TIMEOUT_MS);
      },
      onEnd: () => {
        if (generationRef.current !== generation || sessionRef.current === null) return;
        clearTimer();
        clearRetry();
        commitPending();
        setListeningState(false);
        setPreview(null);
        sessionRef.current = null;
        releaseVoiceSearch(owner.current);
      },
      onTranscript: (text, kind) => {
        if (generationRef.current !== generation || sessionRef.current === null) return;
        armTimer(generation, VOICE_LISTEN_TIMEOUT_MS);
        const next = applyTranscript(text);
        pendingTranscriptRef.current = next;
        if (kind === "interim" && !commitInterim) {
          setPreview(next);
          return;
        }
        pendingTranscriptRef.current = null;
        setPreview(null);
        onChange(next);
        if (kind === "final") setStatus(null);
      },
      onError: (kind: SpeechRecognitionErrorKind) => {
        if (generationRef.current !== generation || sessionRef.current === null) return;
        if (kind === "aborted" && intentionalStop.current) return;
        setStatus(speechErrorUserMessage(kind));
      },
    };

    const attach = () => {
      const session = createVoiceSearchSession(callbacks);
      if (!session) return null;
      sessionRef.current = session;
      claimVoiceSearch(owner.current, () => abandon());
      return session;
    };

    const session = attach();
    if (!session) {
      setListeningState(false);
      setStatus(speechErrorUserMessage("other"));
      return;
    }

    armTimer(generation, VOICE_START_TIMEOUT_MS);
    let retried = false;
    const begin = (active: NonNullable<ReturnType<typeof createVoiceSearchSession>>) => {
      if (generationRef.current !== generation) return;
      try {
        active.start();
      } catch {
        if (retried) {
          abandon();
          setStatus(speechErrorUserMessage("other"));
          return;
        }
        retried = true;
        retryRef.current = window.setTimeout(() => {
          retryRef.current = null;
          if (generationRef.current !== generation) return;
          const previous = sessionRef.current;
          sessionRef.current = null;
          previous?.abort();
          const next = attach();
          if (!next) {
            abandon();
            setStatus(speechErrorUserMessage("other"));
            return;
          }
          begin(next);
        }, VOICE_START_RETRY_MS);
      }
    };
    begin(session);
  }, [
    abandon,
    applyTranscript,
    armTimer,
    clearRetry,
    clearTimer,
    commitInterim,
    commitPending,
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
      clearRetry();
      commitPending();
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
  }, [abandon, clearRetry, clearTimer, commitPending, setListeningState, startSession]);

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
