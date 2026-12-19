import {
  VOICE_MAX_MS,
  VOICE_STOP_TAIL_MS,
  VOICE_TRANSCRIBE_PATH,
  browserVoiceRecordingSupported,
  observeSilence,
  parseTranscriptPayload,
  parseVoiceError,
  pickRecorderMimeType,
  rmsFromTimeDomain,
  startSilenceWatch,
  voiceInputMessage,
  voiceUploadFilename,
  type SilenceWatch,
  type VoicePhase,
} from "@/domain/voice-input";

export type VoiceSessionView = {
  owner: symbol | null;
  phase: VoicePhase;
  error: string | null;
};

type Session = {
  owner: symbol;
  token: number;
  onText: (text: string) => void;
  stream: MediaStream | null;
  recorder: MediaRecorder | null;
  chunks: Blob[];
  audioContext: AudioContext | null;
  analyser: AnalyserNode | null;
  source: MediaStreamAudioSourceNode | null;
  silence: SilenceWatch | null;
  silenceTimer: ReturnType<typeof setInterval> | null;
  maxTimer: ReturnType<typeof setTimeout> | null;
  stopPromise: Promise<void> | null;
  abort: AbortController | null;
};

const idleView: VoiceSessionView = { owner: null, phase: "idle", error: null };

let view: VoiceSessionView = idleView;
let session: Session | null = null;
let tokenSeq = 0;
const listeners = new Set<() => void>();

export function subscribeVoiceSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getVoiceSessionView(): VoiceSessionView {
  return view;
}

export function getVoiceSessionServerView(): VoiceSessionView {
  return idleView;
}

export async function startVoiceSession(owner: symbol, onText: (text: string) => void): Promise<void> {
  if (!browserVoiceRecordingSupported()) {
    setView({ owner, phase: "idle", error: voiceInputMessage.micFailed });
    return;
  }
  await cancelVoiceSession();
  const token = ++tokenSeq;
  const next: Session = {
    owner,
    token,
    onText,
    stream: null,
    recorder: null,
    chunks: [],
    audioContext: null,
    analyser: null,
    source: null,
    silence: null,
    silenceTimer: null,
    maxTimer: null,
    stopPromise: null,
    abort: null,
  };
  session = next;
  setView({ owner, phase: "recording", error: null });

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!isCurrent(next, token)) {
      stopTracks(stream);
      return;
    }
    next.stream = stream;
    const mimeType = pickRecorderMimeType(
      typeof MediaRecorder.isTypeSupported === "function"
        ? (type) => MediaRecorder.isTypeSupported(type)
        : undefined,
    );
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) next.chunks.push(event.data);
    };
    recorder.start();
    next.recorder = recorder;
    attachSilenceWatch(next, token);
    next.maxTimer = setTimeout(() => {
      void finishVoiceSession(owner);
    }, VOICE_MAX_MS);
  } catch (error) {
    if (!isCurrent(next, token)) return;
    await releaseSession(next);
    session = null;
    setView({
      owner,
      phase: "idle",
      error: micError(error),
    });
  }
}

export function finishVoiceSession(owner: symbol): Promise<void> {
  const current = session;
  if (!current || current.owner !== owner) return Promise.resolve();
  if (current.stopPromise) return current.stopPromise;
  current.stopPromise = runFinish(current).finally(() => {
    if (session === current) current.stopPromise = null;
  });
  return current.stopPromise;
}

export async function cancelVoiceSession(owner?: symbol): Promise<void> {
  const current = session;
  if (!current) {
    if (view.phase !== "idle" || view.error !== null) setView(idleView);
    return;
  }
  if (owner && current.owner !== owner) return;
  current.token = ++tokenSeq;
  current.abort?.abort();
  await releaseSession(current);
  if (session === current) session = null;
  setView(idleView);
}

export function stopActiveVoiceInput(): Promise<void> {
  const current = session;
  if (!current) return Promise.resolve();
  if (view.phase === "recording") return finishVoiceSession(current.owner);
  return cancelVoiceSession(current.owner);
}

async function runFinish(current: Session): Promise<void> {
  const token = current.token;
  setView({ owner: current.owner, phase: "transcribing", error: null });
  await delay(VOICE_STOP_TAIL_MS);
  if (!isCurrent(current, token)) return;

  const blob = await stopRecorder(current);
  await releaseMedia(current);
  if (!isCurrent(current, token)) return;
  if (!blob || blob.size === 0) {
    session = null;
    setView({ owner: current.owner, phase: "idle", error: voiceInputMessage.emptyAudio });
    return;
  }

  const form = new FormData();
  form.append("audio", blob, voiceUploadFilename(blob.type));
  const abort = new AbortController();
  current.abort = abort;
  try {
    const response = await fetch(VOICE_TRANSCRIBE_PATH, {
      method: "POST",
      body: form,
      signal: abort.signal,
    });
    if (!isCurrent(current, token)) return;
    const body: unknown = await response.json().catch(() => null);
    if (!isCurrent(current, token)) return;
    if (!response.ok) {
      session = null;
      setView({ owner: current.owner, phase: "idle", error: parseVoiceError(body) });
      return;
    }
    const text = parseTranscriptPayload(body);
    session = null;
    if (text === null) {
      setView({ owner: current.owner, phase: "idle", error: voiceInputMessage.noSpeech });
      return;
    }
    current.onText(text);
    setView(idleView);
  } catch (error) {
    if (!isCurrent(current, token)) return;
    session = null;
    if (error instanceof DOMException && error.name === "AbortError") {
      setView(idleView);
      return;
    }
    setView({ owner: current.owner, phase: "idle", error: voiceInputMessage.failed });
  }
}

function attachSilenceWatch(current: Session, token: number) {
  try {
    const AudioContextCtor = window.AudioContext ?? window.webkitAudioContext;
    if (!AudioContextCtor || !current.stream) return;
    const audioContext = new AudioContextCtor();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 2048;
    const source = audioContext.createMediaStreamSource(current.stream);
    source.connect(analyser);
    current.audioContext = audioContext;
    current.analyser = analyser;
    current.source = source;
    current.silence = startSilenceWatch(Date.now());
    const samples = new Uint8Array(analyser.fftSize);
    const tick = () => {
      if (!isCurrent(current, token) || view.phase !== "recording" || !current.analyser || !current.silence) {
        return;
      }
      current.analyser.getByteTimeDomainData(samples);
      const observed = observeSilence(current.silence, rmsFromTimeDomain(samples), Date.now());
      current.silence = observed.watch;
      if (observed.stop === "no-speech") {
        void cancelVoiceSession(current.owner).then(() => {
          setView({ owner: current.owner, phase: "idle", error: voiceInputMessage.noSpeech });
        });
        return;
      }
      if (observed.stop === "silence" || observed.stop === "max") {
        void finishVoiceSession(current.owner);
      }
    };
    current.silenceTimer = setInterval(tick, 50);
    tick();
  } catch {
    current.audioContext = null;
    current.analyser = null;
    current.source = null;
    current.silence = null;
  }
}

function stopRecorder(current: Session): Promise<Blob | null> {
  const recorder = current.recorder;
  current.recorder = null;
  const type = recorder?.mimeType || current.chunks[0]?.type || "audio/webm";
  if (!recorder || recorder.state === "inactive") {
    return Promise.resolve(current.chunks.length ? new Blob(current.chunks, { type }) : null);
  }
  return new Promise((resolve) => {
    recorder.onstop = () => {
      resolve(current.chunks.length ? new Blob(current.chunks, { type }) : null);
    };
    try {
      recorder.stop();
    } catch {
      resolve(current.chunks.length ? new Blob(current.chunks, { type }) : null);
    }
  });
}

async function releaseSession(current: Session) {
  if (current.recorder && current.recorder.state !== "inactive") {
    try {
      current.recorder.stop();
    } catch {
      current.recorder = null;
    }
  }
  current.recorder = null;
  current.chunks = [];
  await releaseMedia(current);
}

async function releaseMedia(current: Session) {
  if (current.maxTimer) {
    clearTimeout(current.maxTimer);
    current.maxTimer = null;
  }
  if (current.silenceTimer !== null) {
    clearInterval(current.silenceTimer);
    current.silenceTimer = null;
  }
  try {
    current.source?.disconnect();
  } catch {
    current.source = null;
  }
  current.source = null;
  current.analyser = null;
  if (current.audioContext) {
    try {
      await current.audioContext.close();
    } catch {
      current.audioContext = null;
    }
    current.audioContext = null;
  }
  stopTracks(current.stream);
  current.stream = null;
}

function stopTracks(stream: MediaStream | null) {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}

function isCurrent(current: Session, token: number): boolean {
  return session === current && current.token === token;
}

function setView(next: VoiceSessionView) {
  view = next;
  for (const listener of listeners) listener();
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function micError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return voiceInputMessage.micDenied;
  }
  return voiceInputMessage.micFailed;
}

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}
