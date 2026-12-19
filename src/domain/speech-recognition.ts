export type SpeechRecognitionErrorKind = "denied" | "no-speech" | "network" | "aborted" | "capture" | "other";

export type SpeechRecognitionAlternativeLike = { transcript: string };

export type SpeechRecognitionResultLike = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
};

export type SpeechRecognitionResultListLike = {
  length: number;
  [index: number]: SpeechRecognitionResultLike | undefined;
};

export type SpeechRecognitionResultEventLike = {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
};

export type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
};

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

type AudioContextCtor = new () => AudioContext;
type SpeechSynthesisUtteranceCtor = new (text?: string) => SpeechSynthesisUtterance;

type WindowWithSpeech = Window & {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
  AudioContext?: AudioContextCtor;
  webkitAudioContext?: AudioContextCtor;
  SpeechSynthesisUtterance?: SpeechSynthesisUtteranceCtor;
};

export const speechErrorMessage: Record<SpeechRecognitionErrorKind, string> = {
  denied: "Microphone access was denied. You can type instead.",
  "no-speech": "No speech heard. Try again.",
  network: "Voice input needs a network connection.",
  aborted: "Voice input stopped. Try again, or use the keyboard microphone.",
  capture: "The microphone is unavailable. Close other apps using it, then try again.",
  other: "Voice input did not work. Try again.",
};

export const VOICE_START_TIMEOUT_MS = 20000;
export const VOICE_LISTEN_TIMEOUT_MS = 8000;
export const VOICE_START_RETRY_MS = 250;
export const VOICE_LISTEN_TIMEOUT_MESSAGE =
  "Listening timed out. Try again, or use the keyboard microphone.";
export const VOICE_TEARDOWN_WAIT_MS = 1000;
export const VOICE_EARLY_END_MS = 500;
export const VOICE_APPLE_PRIME_TIMEOUT_MS = 2500;
export const VOICE_APPLE_PRIME_PHRASE = "OK";

export function mapSpeechError(error: string): SpeechRecognitionErrorKind {
  switch (error) {
    case "not-allowed":
    case "service-not-allowed":
      return "denied";
    case "no-speech":
      return "no-speech";
    case "network":
      return "network";
    case "aborted":
      return "aborted";
    case "audio-capture":
      return "capture";
    default:
      return "other";
  }
}

export function speechRecognitionCtor(win?: Window): SpeechRecognitionCtor | null {
  if (typeof window === "undefined" && win === undefined) return null;
  const target = (win ?? window) as WindowWithSpeech;
  return target.SpeechRecognition ?? target.webkitSpeechRecognition ?? null;
}

export function voiceSearchSupported(win?: Window): boolean {
  return speechRecognitionCtor(win) !== null;
}

/** Full phrase accumulated so far in this recognition turn. */
export function readTranscript(results: SpeechRecognitionResultListLike): { text: string; hasFinal: boolean } {
  let text = "";
  let hasFinal = false;
  for (let i = 0; i < results.length; i++) {
    const result = results[i];
    const piece = result?.[0]?.transcript;
    if (piece) text += piece;
    if (result?.isFinal) hasFinal = true;
  }
  return { text: text.trim(), hasFinal };
}

export type VoiceSearchSessionCallbacks = {
  onTranscript: (text: string, kind: "interim" | "final") => void;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (kind: SpeechRecognitionErrorKind) => void;
};

let speechSessionsInFlight = 0;
let speechSessionsStarted = 0;
let speechIdleWaiters: Array<() => void> = [];

function markSpeechSessionStarted(): void {
  speechSessionsInFlight += 1;
  speechSessionsStarted += 1;
}

function markSpeechSessionEnded(): void {
  if (speechSessionsInFlight === 0) return;
  speechSessionsInFlight -= 1;
  if (speechSessionsInFlight > 0) return;
  const waiters = speechIdleWaiters;
  speechIdleWaiters = [];
  for (const waiter of waiters) waiter();
}

export function speechRecognitionInFlight(): boolean {
  return speechSessionsInFlight > 0;
}

export function speechRecognitionHasStarted(): boolean {
  return speechSessionsStarted > 0;
}

export function waitForSpeechRecognitionIdle(timeoutMs: number): Promise<void> {
  if (speechSessionsInFlight === 0) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = globalThis.setTimeout(() => {
      speechIdleWaiters = speechIdleWaiters.filter((waiter) => waiter !== finish);
      resolve();
    }, timeoutMs);
    function finish() {
      globalThis.clearTimeout(timer);
      resolve();
    }
    speechIdleWaiters.push(finish);
  });
}

export function resetSpeechRecognitionActivity(): void {
  speechSessionsInFlight = 0;
  speechSessionsStarted = 0;
  speechIdleWaiters = [];
}

export function isAppleTouchBrowser(win: Window = window): boolean {
  const ua = win.navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return win.navigator.platform === "MacIntel" && win.navigator.maxTouchPoints > 1;
}

function audioContextCtor(win: Window): AudioContextCtor | null {
  const speechWindow = win as WindowWithSpeech;
  if (typeof speechWindow.AudioContext === "function") return speechWindow.AudioContext;
  if (typeof speechWindow.webkitAudioContext === "function") return speechWindow.webkitAudioContext;
  return null;
}

function pulseAppleAudioContext(win: Window): Promise<void> {
  const Ctor = audioContextCtor(win);
  if (!Ctor) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    globalThis.setTimeout(finish, VOICE_APPLE_PRIME_TIMEOUT_MS);
    try {
      const context = new Ctor();
      const buffer = context.createBuffer(1, 1, context.sampleRate || 22050);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      const resume = context.state === "suspended" ? context.resume() : Promise.resolve();
      void resume
        .then(() => {
          source.start();
          return context.close();
        })
        .then(finish, finish);
    } catch {
      finish();
    }
  });
}

function speakSilentApplePrime(
  synth: SpeechSynthesis,
  Utterance: SpeechSynthesisUtteranceCtor,
): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    globalThis.setTimeout(finish, VOICE_APPLE_PRIME_TIMEOUT_MS);
    try {
      const utterance = new Utterance(VOICE_APPLE_PRIME_PHRASE);
      utterance.volume = 1;
      utterance.rate = 1.2;
      utterance.lang = "en-US";
      utterance.onend = finish;
      utterance.onerror = finish;
      synth.cancel();
      synth.speak(utterance);
    } catch {
      finish();
    }
  });
}

/** Wake later Apple listens with a short spoken phrase so capture can start again. */
export function primeAppleSpeechCapture(win: Window = window): Promise<void> {
  if (!isAppleTouchBrowser(win) || !speechRecognitionHasStarted()) return Promise.resolve();
  const speechWindow = win as WindowWithSpeech;
  const synth = speechWindow.speechSynthesis;
  const Utterance = speechWindow.SpeechSynthesisUtterance;
  if (synth && typeof Utterance === "function") {
    return speakSilentApplePrime(synth, Utterance);
  }
  return pulseAppleAudioContext(win);
}

export function createVoiceSearchSession(
  callbacks: VoiceSearchSessionCallbacks,
  ctor: SpeechRecognitionCtor | null = speechRecognitionCtor(),
): { start: () => void; stop: () => void; abort: () => void } | null {
  if (!ctor) return null;
  const recognition = new ctor();
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.lang = "en-US";
  recognition.maxAlternatives = 1;

  let started = false;
  let finished = false;
  const finish = () => {
    if (!started || finished) return;
    finished = true;
    markSpeechSessionEnded();
  };

  recognition.onstart = () => callbacks.onStart?.();
  recognition.onend = () => {
    finish();
    callbacks.onEnd?.();
    recognition.onstart = null;
    recognition.onend = null;
    recognition.onerror = null;
    recognition.onresult = null;
  };
  recognition.onerror = (event) => {
    callbacks.onError?.(mapSpeechError(event.error));
  };
  recognition.onresult = (event) => {
    const { text, hasFinal } = readTranscript(event.results);
    if (text === "") return;
    callbacks.onTranscript(text, hasFinal ? "final" : "interim");
  };

  return {
    start: () => {
      if (!started) {
        started = true;
        markSpeechSessionStarted();
      }
      try {
        recognition.start();
      } catch (error) {
        finish();
        throw error;
      }
    },
    stop: () => recognition.stop(),
    abort: () => {
      recognition.abort();
      globalThis.setTimeout(finish, VOICE_TEARDOWN_WAIT_MS);
    },
  };
}

export function speechErrorUserMessage(kind: SpeechRecognitionErrorKind): string {
  return speechErrorMessage[kind];
}
