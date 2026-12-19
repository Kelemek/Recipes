"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { browserVoiceRecordingSupported, type VoicePhase } from "@/domain/voice-input";
import {
  cancelVoiceSession,
  finishVoiceSession,
  getVoiceSessionServerView,
  getVoiceSessionView,
  startVoiceSession,
  subscribeVoiceSession,
} from "@/components/voice-recorder";

function subscribeSupported() {
  return () => undefined;
}

function clientSupported(): boolean {
  return browserVoiceRecordingSupported();
}

function serverSupported(): boolean {
  return false;
}

export function useVoiceInput({
  onText,
  disabled = false,
}: {
  onText: (text: string) => void;
  disabled?: boolean;
}) {
  const [owner] = useState(() => Symbol("voice-input"));
  const supported = useSyncExternalStore(subscribeSupported, clientSupported, serverSupported);
  const view = useSyncExternalStore(subscribeVoiceSession, getVoiceSessionView, getVoiceSessionServerView);
  const mine = view.owner === owner;
  const phase: VoicePhase = mine ? view.phase : "idle";
  const error = mine ? view.error : null;

  useEffect(() => {
    return () => {
      void cancelVoiceSession(owner);
    };
  }, [owner]);

  const toggle = useCallback(() => {
    if (disabled) return;
    const current = getVoiceSessionView();
    if (current.owner === owner && current.phase === "recording") {
      void finishVoiceSession(owner);
      return;
    }
    if (current.owner === owner && current.phase === "transcribing") return;
    void startVoiceSession(owner, onText);
  }, [disabled, onText, owner]);

  const cancel = useCallback(() => {
    void cancelVoiceSession(owner);
  }, [owner]);

  return { supported, phase, error, toggle, cancel };
}
