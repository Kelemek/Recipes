import { describe, expect, test } from "vitest";
import {
  VOICE_MAX_MS,
  VOICE_NO_SPEECH_MS,
  VOICE_SILENCE_AFTER_SPEECH_MS,
  cleanTranscript,
  observeSilence,
  parseTranscriptPayload,
  parseVoiceError,
  pickRecorderMimeType,
  rmsFromTimeDomain,
  startSilenceWatch,
  voiceRecordingSupported,
  voiceUploadFilename,
} from "@/domain/voice-input";

describe("voice recording support", () => {
  test("needs a secure context, getUserMedia, and MediaRecorder", () => {
    expect(
      voiceRecordingSupported({
        isSecureContext: true,
        hasGetUserMedia: true,
        hasMediaRecorder: true,
      }),
    ).toBe(true);
    expect(
      voiceRecordingSupported({
        isSecureContext: false,
        hasGetUserMedia: true,
        hasMediaRecorder: true,
      }),
    ).toBe(false);
    expect(
      voiceRecordingSupported({
        isSecureContext: true,
        hasGetUserMedia: false,
        hasMediaRecorder: true,
      }),
    ).toBe(false);
  });
});

describe("recorder MIME and filename", () => {
  test("prefers webm opus, then webm, then mp4, then the browser default", () => {
    expect(pickRecorderMimeType((type) => type === "audio/webm;codecs=opus")).toBe("audio/webm;codecs=opus");
    expect(pickRecorderMimeType((type) => type === "audio/webm")).toBe("audio/webm");
    expect(pickRecorderMimeType((type) => type === "audio/mp4")).toBe("audio/mp4");
    expect(pickRecorderMimeType(() => false)).toBeUndefined();
    expect(pickRecorderMimeType(undefined)).toBeUndefined();
  });

  test("names the upload from the blob type", () => {
    expect(voiceUploadFilename("audio/mp4")).toBe("recording.m4a");
    expect(voiceUploadFilename("audio/m4a")).toBe("recording.m4a");
    expect(voiceUploadFilename("audio/mpeg")).toBe("recording.mp3");
    expect(voiceUploadFilename("audio/wav")).toBe("recording.wav");
    expect(voiceUploadFilename("audio/ogg")).toBe("recording.ogg");
    expect(voiceUploadFilename("audio/webm;codecs=opus")).toBe("recording.webm");
    expect(voiceUploadFilename("")).toBe("recording.webm");
  });
});

describe("transcript cleanup", () => {
  test("trims and strips trailing sentence punctuation", () => {
    expect(cleanTranscript("  chicken soup.  ")).toBe("chicken soup");
    expect(cleanTranscript("tacos!?")).toBe("tacos");
    expect(cleanTranscript("milk")).toBe("milk");
  });

  test("reads text from a transcribe payload and rejects an empty result", () => {
    expect(parseTranscriptPayload({ text: "  lemon bars. " })).toBe("lemon bars");
    expect(parseTranscriptPayload({ text: "..." })).toBeNull();
    expect(parseTranscriptPayload({ error: "nope" })).toBeNull();
    expect(parseVoiceError({ error: "Sign in required." })).toBe("Sign in required.");
    expect(parseVoiceError(null)).toBe("Could not transcribe that recording.");
  });
});

describe("silence detection", () => {
  test("stops after no speech, after silence following speech, and at the hard cap", () => {
    const start = 1_000;
    let watch = startSilenceWatch(start);
    expect(observeSilence(watch, 0.001, start + VOICE_NO_SPEECH_MS - 1).stop).toBeNull();
    expect(observeSilence(watch, 0.001, start + VOICE_NO_SPEECH_MS).stop).toBe("no-speech");

    watch = startSilenceWatch(start);
    const heard = observeSilence(watch, 0.2, start + 200);
    expect(heard.stop).toBeNull();
    expect(heard.watch.heardSpeech).toBe(true);
    expect(observeSilence(heard.watch, 0.001, start + 200 + VOICE_SILENCE_AFTER_SPEECH_MS - 1).stop).toBeNull();
    expect(observeSilence(heard.watch, 0.001, start + 200 + VOICE_SILENCE_AFTER_SPEECH_MS).stop).toBe("silence");

    watch = startSilenceWatch(start);
    expect(observeSilence(watch, 0.2, start + VOICE_MAX_MS).stop).toBe("max");
  });

  test("treats a quiet buffer as silence and a loud buffer as speech", () => {
    expect(rmsFromTimeDomain(new Uint8Array(8).fill(128))).toBe(0);
    expect(rmsFromTimeDomain(new Uint8Array(8).fill(255))).toBeGreaterThan(0.5);
  });
});
