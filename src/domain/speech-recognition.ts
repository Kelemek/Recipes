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

type WindowWithSpeech = Window & {
  SpeechRecognition?: SpeechRecognitionCtor;
  webkitSpeechRecognition?: SpeechRecognitionCtor;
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

  recognition.onstart = () => callbacks.onStart?.();
  recognition.onend = () => callbacks.onEnd?.();
  recognition.onerror = (event) => {
    callbacks.onError?.(mapSpeechError(event.error));
  };
  recognition.onresult = (event) => {
    const { text, hasFinal } = readTranscript(event.results);
    if (text === "") return;
    callbacks.onTranscript(text, hasFinal ? "final" : "interim");
  };

  return {
    start: () => recognition.start(),
    stop: () => recognition.stop(),
    abort: () => recognition.abort(),
  };
}

export function speechErrorUserMessage(kind: SpeechRecognitionErrorKind): string {
  return speechErrorMessage[kind];
}