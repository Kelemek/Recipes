import {
  createVoiceSearchSession,
  isAppleTouchBrowser,
  primeAppleSpeechCapture,
  speechErrorUserMessage,
  speechRecognitionHasStarted,
  speechRecognitionInFlight,
  voiceSearchSupported,
  waitForSpeechRecognitionIdle,
  VOICE_EARLY_END_MS,
  VOICE_LISTEN_TIMEOUT_MESSAGE,
  VOICE_LISTEN_TIMEOUT_MS,
  VOICE_START_RETRY_MS,
  VOICE_START_TIMEOUT_MS,
  VOICE_TEARDOWN_WAIT_MS,
  type SpeechRecognitionErrorKind,
  type VoiceSearchSessionCallbacks,
} from "@/domain/speech-recognition";

export type VoiceSearchView = {
  listening: boolean;
  status: string | null;
  preview: string | null;
};

export type VoiceSearchClientOptions = {
  disabled: boolean;
  transcriptMode: "replace" | "append";
  commitInterim: boolean;
};

export type VoiceSearchClient = {
  getValue: () => string;
  onChange: (next: string) => void;
  getOptions: () => VoiceSearchClientOptions;
};

type VoiceSession = NonNullable<ReturnType<typeof createVoiceSearchSession>>;

const idleView: VoiceSearchView = { listening: false, status: null, preview: null };

const clients = new Map<symbol, VoiceSearchClient>();
const views = new Map<symbol, VoiceSearchView>();
const listeners = new Set<() => void>();

let activeId: symbol | null = null;
let session: VoiceSession | null = null;
let generation = 0;
let intentionalStop = false;
let baseline = "";
let pendingTranscript: string | null = null;
let heardTranscript = false;
let startedAt = 0;
let earlyRetries = 0;
let timeoutId: number | null = null;
let retryId: number | null = null;
let browserListenersInstalled = false;

function emit(): void {
  for (const listener of listeners) listener();
}

function viewFor(id: symbol): VoiceSearchView {
  return views.get(id) ?? idleView;
}

function setView(id: symbol, next: VoiceSearchView): void {
  const current = viewFor(id);
  if (
    current.listening === next.listening &&
    current.status === next.status &&
    current.preview === next.preview
  ) {
    return;
  }
  views.set(id, next);
  emit();
}

function clearTimer(): void {
  if (timeoutId === null) return;
  window.clearTimeout(timeoutId);
  timeoutId = null;
}

function clearRetry(): void {
  if (retryId === null) return;
  window.clearTimeout(retryId);
  retryId = null;
}

function haltRecognition(active: VoiceSession | null, force = false): void {
  if (!active) return;
  // iOS can keep later sessions silent after stop() or abort(). Let Apple
  // recognition end on its own unless a hung listen has to be released.
  if (isAppleTouchBrowser() && !force) return;
  try {
    if (isAppleTouchBrowser()) active.stop();
    else active.abort();
  } catch {
    active.abort();
  }
}

function applyTranscript(text: string, options: VoiceSearchClientOptions): string {
  if (options.transcriptMode === "append") {
    const base = baseline.trim();
    return base === "" ? text : `${base} ${text}`;
  }
  return text;
}

function commitPending(client: VoiceSearchClient | undefined): void {
  const pending = pendingTranscript;
  pendingTranscript = null;
  if (pending === null || client === undefined) return;
  if (client.getOptions().commitInterim) return;
  client.onChange(pending);
}

function armTimer(activeGeneration: number, delay: number): void {
  clearTimer();
  timeoutId = window.setTimeout(() => {
    if (generation !== activeGeneration || activeId === null) return;
    const id = activeId;
    commitPending(clients.get(id));
    abandonActive(true);
    setView(id, { listening: false, status: VOICE_LISTEN_TIMEOUT_MESSAGE, preview: null });
  }, delay);
}

function abandonActive(forceHalt = false): void {
  intentionalStop = true;
  generation += 1;
  clearTimer();
  clearRetry();
  const previous = session;
  session = null;
  haltRecognition(previous, forceHalt);
  pendingTranscript = null;
  if (activeId !== null) setView(activeId, idleView);
}

function finishListen(activeGeneration: number): void {
  if (generation !== activeGeneration || activeId === null) return;
  clearTimer();
  clearRetry();
  commitPending(clients.get(activeId));
  session = null;
  generation += 1;
  const status = viewFor(activeId).status;
  setView(activeId, {
    listening: false,
    status: status === "Listening…" ? null : status,
    preview: null,
  });
}

function isCurrentSession(
  id: symbol,
  activeGeneration: number,
  ownerSession: { current: VoiceSession | null },
): boolean {
  return (
    generation === activeGeneration &&
    activeId === id &&
    session !== null &&
    session === ownerSession.current
  );
}

function stopActiveForHide(): void {
  if (activeId === null) return;
  if (!viewFor(activeId).listening && session === null) return;
  commitPending(clients.get(activeId));
  abandonActive();
}

function ensureBrowserListeners(): void {
  if (browserListenersInstalled || typeof document === "undefined") return;
  browserListenersInstalled = true;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopActiveForHide();
      return;
    }
    if (activeId === null || !viewFor(activeId).listening) return;
    if (speechRecognitionInFlight()) return;
    stopActiveForHide();
  });
  window.addEventListener("pagehide", stopActiveForHide);
  window.addEventListener("pageshow", () => {
    if (document.hidden) return;
    if (activeId === null || !viewFor(activeId).listening) return;
    if (speechRecognitionInFlight()) return;
    stopActiveForHide();
  });
}

function callbacksFor(
  id: symbol,
  activeGeneration: number,
  ownerSession: { current: VoiceSession | null },
): VoiceSearchSessionCallbacks {
  return {
    onStart: () => {
      if (!isCurrentSession(id, activeGeneration, ownerSession)) return;
      setView(id, { listening: true, status: "Listening…", preview: viewFor(id).preview });
      armTimer(activeGeneration, VOICE_LISTEN_TIMEOUT_MS);
    },
    onEnd: () => {
      if (!isCurrentSession(id, activeGeneration, ownerSession)) return;
      const endedEarly =
        !intentionalStop &&
        !heardTranscript &&
        earlyRetries < 3 &&
        Date.now() - startedAt < VOICE_EARLY_END_MS;
      if (endedEarly) {
        earlyRetries += 1;
        session = null;
        ownerSession.current = null;
        retryId = window.setTimeout(() => {
          retryId = null;
          if (generation !== activeGeneration || activeId !== id) return;
          void waitForSpeechRecognitionIdle(VOICE_TEARDOWN_WAIT_MS).then(() => {
            if (generation !== activeGeneration || activeId !== id) return;
            const next = attachOwnedSession(id, activeGeneration);
            if (!next) {
              abandonActive();
              setView(id, { listening: false, status: speechErrorUserMessage("other"), preview: null });
              return;
            }
            startedAt = Date.now();
            begin(next, id, activeGeneration, false);
          });
        }, VOICE_START_RETRY_MS);
        return;
      }
      finishListen(activeGeneration);
    },
    onTranscript: (text, kind) => {
      if (!isCurrentSession(id, activeGeneration, ownerSession)) return;
      const current = clients.get(id);
      if (!current) return;
      heardTranscript = true;
      armTimer(activeGeneration, VOICE_LISTEN_TIMEOUT_MS);
      const next = applyTranscript(text, current.getOptions());
      pendingTranscript = next;
      if (kind === "interim" && !current.getOptions().commitInterim) {
        setView(id, { listening: true, status: viewFor(id).status, preview: next });
        return;
      }
      pendingTranscript = null;
      setView(id, {
        listening: true,
        status: kind === "final" ? null : viewFor(id).status,
        preview: null,
      });
      current.onChange(next);
    },
    onError: (kind: SpeechRecognitionErrorKind) => {
      if (!isCurrentSession(id, activeGeneration, ownerSession)) return;
      if (kind === "aborted" && intentionalStop) return;
      setView(id, {
        listening: viewFor(id).listening,
        status: speechErrorUserMessage(kind),
        preview: viewFor(id).preview,
      });
    },
  };
}

function attachOwnedSession(id: symbol, activeGeneration: number): VoiceSession | null {
  const ownerSession: { current: VoiceSession | null } = { current: null };
  const next = attach(callbacksFor(id, activeGeneration, ownerSession));
  ownerSession.current = next;
  return next;
}

function attach(callbacks: VoiceSearchSessionCallbacks): VoiceSession | null {
  const next = createVoiceSearchSession(callbacks);
  if (!next) return null;
  session = next;
  return next;
}

function begin(active: VoiceSession, id: symbol, activeGeneration: number, retried: boolean): void {
  if (generation !== activeGeneration || activeId !== id) return;
  try {
    active.start();
  } catch {
    if (retried) {
      abandonActive();
      setView(id, { listening: false, status: speechErrorUserMessage("other"), preview: null });
      return;
    }
    retryId = window.setTimeout(() => {
      retryId = null;
      if (generation !== activeGeneration || activeId !== id) return;
      const previous = session;
      session = null;
      haltRecognition(previous);
      void waitForSpeechRecognitionIdle(VOICE_TEARDOWN_WAIT_MS).then(() => {
        if (generation !== activeGeneration || activeId !== id) return;
        const next = attachOwnedSession(id, activeGeneration);
        if (!next) {
          abandonActive();
          setView(id, { listening: false, status: speechErrorUserMessage("other"), preview: null });
          return;
        }
        begin(next, id, activeGeneration, true);
      });
    }, VOICE_START_RETRY_MS);
  }
}

export function subscribeVoiceSearch(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getVoiceSearchView(id: symbol): VoiceSearchView {
  return viewFor(id);
}

export function bindVoiceSearchClient(id: symbol, client: VoiceSearchClient): void {
  ensureBrowserListeners();
  clients.set(id, client);
  if (!views.has(id)) views.set(id, idleView);
}

export function unbindVoiceSearchClient(id: symbol): void {
  if (activeId === id) {
    commitPending(clients.get(id));
    abandonActive();
    activeId = null;
  }
  clients.delete(id);
  views.delete(id);
  emit();
}

export function startVoiceSearch(id: symbol): void {
  const client = clients.get(id);
  if (!client || client.getOptions().disabled || !voiceSearchSupported()) return;
  if (activeId !== null && activeId !== id) {
    commitPending(clients.get(activeId));
    abandonActive();
  } else if (session !== null || viewFor(id).listening) {
    abandonActive();
  }

  activeId = id;
  const activeGeneration = generation;
  intentionalStop = false;
  baseline = client.getValue();
  pendingTranscript = null;
  heardTranscript = false;
  startedAt = Date.now();
  earlyRetries = 0;
  setView(id, { listening: true, status: "Listening…", preview: null });

  const attached = attachOwnedSession(id, activeGeneration);
  if (!attached) {
    setView(id, { listening: false, status: speechErrorUserMessage("other"), preview: null });
    return;
  }

  armTimer(activeGeneration, VOICE_START_TIMEOUT_MS);
  const launch = () => {
    if (generation !== activeGeneration || activeId !== id || session === null) return;
    begin(session, id, activeGeneration, false);
  };
  const startWhenReady = () => {
    if (speechRecognitionInFlight()) {
      void waitForSpeechRecognitionIdle(VOICE_TEARDOWN_WAIT_MS).then(launch);
      return;
    }
    launch();
  };
  if (isAppleTouchBrowser() && speechRecognitionHasStarted()) {
    void primeAppleSpeechCapture().then(startWhenReady);
  } else {
    startWhenReady();
  }
}

export function stopVoiceSearch(id: symbol): void {
  if (activeId !== id) {
    setView(id, idleView);
    return;
  }
  intentionalStop = true;
  clearTimer();
  clearRetry();
  commitPending(clients.get(id));
  setView(id, idleView);
  if (isAppleTouchBrowser()) {
    // Detach without stop() so later iPhone listens can still capture audio.
    generation += 1;
    session = null;
    return;
  }
  try {
    session?.stop();
  } catch {
    abandonActive();
  }
}

export function abortVoiceSearch(id: symbol): void {
  if (activeId !== id) {
    setView(id, idleView);
    return;
  }
  commitPending(clients.get(id));
  abandonActive();
}

/** Test-only */
export function resetVoiceSearchController(): void {
  intentionalStop = true;
  generation += 1;
  clearTimer();
  clearRetry();
  const previous = session;
  session = null;
  haltRecognition(previous);
  pendingTranscript = null;
  activeId = null;
  clients.clear();
  views.clear();
  emit();
}
