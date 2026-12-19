export const VOICE_MAX_BYTES = 4 * 1024 * 1024;
export const VOICE_STOP_TAIL_MS = 400;
export const VOICE_NO_SPEECH_MS = 4500;
export const VOICE_SILENCE_AFTER_SPEECH_MS = 1300;
export const VOICE_MAX_MS = 15_000;
export const VOICE_SPEECH_RMS = 0.02;
export const VOICE_TRANSCRIBE_PATH = "/api/voice/transcribe";

export const voiceInputMessage = {
  signIn: "Sign in required.",
  rateLimit: "Voice input is busy. Type instead.",
  missingKey: "Voice input is not configured.",
  missingAudio: "Record something, then try again.",
  emptyAudio: "No audio recorded. Try again.",
  tooLarge: "That recording is too long.",
  noSpeech: "No speech detected.",
  failed: "Could not transcribe that recording.",
  micDenied: "Microphone access was denied. You can type instead.",
  micFailed: "The microphone could not start. You can type instead.",
} as const;

const RECORDER_MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"] as const;

export type VoicePhase = "idle" | "recording" | "transcribing";

export type SilenceWatch = {
  startedAt: number;
  heardSpeech: boolean;
  lastLoudAt: number | null;
};

export type SilenceStop = "no-speech" | "silence" | "max";

export function voiceRecordingSupported(input: {
  isSecureContext: boolean;
  hasGetUserMedia: boolean;
  hasMediaRecorder: boolean;
}): boolean {
  return input.isSecureContext && input.hasGetUserMedia && input.hasMediaRecorder;
}

export function browserVoiceRecordingSupported(): boolean {
  if (typeof window === "undefined" || !window.isSecureContext) return false;
  if (typeof navigator === "undefined" || typeof navigator.mediaDevices?.getUserMedia !== "function") {
    return false;
  }
  return typeof MediaRecorder !== "undefined";
}

export function pickRecorderMimeType(
  isTypeSupported: ((type: string) => boolean) | undefined,
): string | undefined {
  if (!isTypeSupported) return undefined;
  for (const type of RECORDER_MIME_CANDIDATES) {
    if (isTypeSupported(type)) return type;
  }
  return undefined;
}

export function voiceUploadFilename(blobType: string): string {
  const type = blobType.toLowerCase();
  if (type.includes("mp4") || type.includes("m4a")) return "recording.m4a";
  if (type.includes("mpeg") || type.includes("mp3")) return "recording.mp3";
  if (type.includes("wav")) return "recording.wav";
  if (type.includes("ogg")) return "recording.ogg";
  return "recording.webm";
}

export function cleanTranscript(text: string): string {
  return text.trim().replace(/[.!?]+$/u, "").trim();
}

export function startSilenceWatch(now: number): SilenceWatch {
  return { startedAt: now, heardSpeech: false, lastLoudAt: null };
}

export function observeSilence(
  watch: SilenceWatch,
  rms: number,
  now: number,
): { watch: SilenceWatch; stop: SilenceStop | null } {
  if (now - watch.startedAt >= VOICE_MAX_MS) return { watch, stop: "max" };
  const next =
    rms >= VOICE_SPEECH_RMS ? { ...watch, heardSpeech: true, lastLoudAt: now } : watch;
  if (!next.heardSpeech && now - next.startedAt >= VOICE_NO_SPEECH_MS) {
    return { watch: next, stop: "no-speech" };
  }
  if (
    next.heardSpeech &&
    next.lastLoudAt !== null &&
    now - next.lastLoudAt >= VOICE_SILENCE_AFTER_SPEECH_MS
  ) {
    return { watch: next, stop: "silence" };
  }
  return { watch: next, stop: null };
}

export function rmsFromTimeDomain(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const centered = (samples[i]! - 128) / 128;
    sum += centered * centered;
  }
  return Math.sqrt(sum / samples.length);
}

export function parseTranscriptPayload(body: unknown): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  if (!("text" in body) || typeof body.text !== "string") return null;
  const text = cleanTranscript(body.text);
  return text === "" ? null : text;
}

export function parseVoiceError(body: unknown): string {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return voiceInputMessage.failed;
  if (!("error" in body) || typeof body.error !== "string" || body.error.trim() === "") {
    return voiceInputMessage.failed;
  }
  return body.error;
}
