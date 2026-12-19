"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ChangeEvent,
} from "react";
import { voiceSearchSupported } from "@/domain/speech-recognition";
import {
  abortVoiceSearch,
  bindVoiceSearchClient,
  getVoiceSearchView,
  startVoiceSearch,
  stopVoiceSearch,
  subscribeVoiceSearch,
  unbindVoiceSearchClient,
  type VoiceSearchView,
} from "@/domain/voice-search-controller";

const idleView: VoiceSearchView = { listening: false, status: null, preview: null };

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
  const supported = useSyncExternalStore(subscribeSupported, clientSupported, serverSupported);

  const subscribe = useCallback((onStoreChange: () => void) => subscribeVoiceSearch(onStoreChange), []);
  const getSnapshot = useCallback(() => getVoiceSearchView(owner.current), []);
  const getServerSnapshot = useCallback(() => idleView, []);
  const view = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    bindVoiceSearchClient(owner.current, {
      getValue: () => value,
      onChange,
      getOptions: () => ({ disabled, transcriptMode, commitInterim }),
    });
  }, [commitInterim, disabled, onChange, transcriptMode, value]);

  useEffect(() => {
    const id = owner.current;
    return () => unbindVoiceSearchClient(id);
  }, []);

  const onType = useCallback(
    (next: string) => {
      abortVoiceSearch(owner.current);
      onChange(next);
    },
    [onChange],
  );

  const toggleListening = useCallback(() => {
    if (getVoiceSearchView(owner.current).listening) {
      stopVoiceSearch(owner.current);
      return;
    }
    startVoiceSearch(owner.current);
  }, []);

  const stopSession = useCallback(() => {
    abortVoiceSearch(owner.current);
  }, []);

  return {
    supported,
    listening: view.listening,
    status: view.status,
    preview: view.preview,
    stopSession,
    toggleListening,
    inputProps: {
      value: view.preview ?? value,
      onChange: (event: ChangeEvent<HTMLInputElement>) => onType(event.target.value),
      disabled,
    },
  };
}
