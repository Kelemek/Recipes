/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { VOICE_STOP_TAIL_MS, voiceInputMessage } from "@/domain/voice-input";
import {
  cancelVoiceSession,
  finishVoiceSession,
  getVoiceSessionView,
  startVoiceSession,
  stopActiveVoiceInput,
} from "@/components/voice-recorder";

class FakeTrack {
  stopped = false;
  stop() {
    this.stopped = true;
  }
}

class FakeStream {
  tracks = [new FakeTrack()];
  getTracks() {
    return this.tracks;
  }
}

class FakeRecorder {
  static isTypeSupported(type: string) {
    return type === "audio/webm;codecs=opus" || type === "audio/webm" || type === "audio/mp4";
  }
  state: "inactive" | "recording" = "inactive";
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  startCalls: Array<number | undefined> = [];
  constructor(_stream: MediaStream, options?: { mimeType?: string }) {
    this.mimeType = options?.mimeType ?? "audio/webm";
  }
  start(timeslice?: number) {
    this.startCalls.push(timeslice);
    this.state = "recording";
  }
  stop() {
    this.state = "inactive";
    this.ondataavailable?.({ data: new Blob(["voice"], { type: this.mimeType }) });
    this.onstop?.();
  }
}

class FakeAudioContext {
  closed = false;
  createAnalyser() {
    return {
      fftSize: 8,
      getByteTimeDomainData(target: Uint8Array) {
        target.fill(128);
      },
    };
  }
  createMediaStreamSource() {
    return { connect() {}, disconnect() {} };
  }
  async close() {
    this.closed = true;
  }
}

describe("voice recorder session", () => {
  const fetchMock = vi.fn();
  let lastRecorder: FakeRecorder | null = null;
  let lastStream: FakeStream | null = null;

  beforeEach(() => {
    lastRecorder = null;
    lastStream = null;
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
    vi.stubGlobal(
      "MediaRecorder",
      class extends FakeRecorder {
        constructor(stream: MediaStream, options?: { mimeType?: string }) {
          super(stream, options);
          lastRecorder = this as FakeRecorder;
        }
      },
    );
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: vi.fn(async () => {
          lastStream = new FakeStream();
          return lastStream;
        }),
      },
    });
    vi.stubGlobal("AudioContext", FakeAudioContext);
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ text: "oat milk." }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers();
  });

  afterEach(async () => {
    await cancelVoiceSession();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test("records without a timeslice, posts the blob, and fills the field", async () => {
    const owner = Symbol("one");
    const onText = vi.fn();
    await startVoiceSession(owner, onText);
    expect(getVoiceSessionView()).toEqual({ owner, phase: "recording", error: null });
    expect(lastRecorder?.startCalls).toEqual([undefined]);

    const finished = finishVoiceSession(owner);
    await vi.advanceTimersByTimeAsync(VOICE_STOP_TAIL_MS);
    await finished;
    expect(onText).toHaveBeenCalledWith("oat milk");
    expect(getVoiceSessionView().phase).toBe("idle");
    expect(lastStream?.tracks[0]?.stopped).toBe(true);
    const body = fetchMock.mock.calls[0]?.[1]?.body as FormData;
    expect(body.get("audio")).toBeInstanceOf(Blob);
  });

  test("a second tap stops immediately and grocery scan can stop the active recorder", async () => {
    const owner = Symbol("scan");
    await startVoiceSession(owner, vi.fn());
    const stopped = stopActiveVoiceInput();
    await vi.advanceTimersByTimeAsync(VOICE_STOP_TAIL_MS);
    await stopped;
    expect(getVoiceSessionView().phase).toBe("idle");
  });

  test("stops with no speech when the mic stays quiet", async () => {
    const owner = Symbol("quiet");
    await startVoiceSession(owner, vi.fn());
    await vi.advanceTimersByTimeAsync(4500);
    await Promise.resolve();
    expect(getVoiceSessionView().error).toBe(voiceInputMessage.noSpeech);
    expect(lastStream?.tracks[0]?.stopped).toBe(true);
  });

  test("shows a clean error when transcription fails", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: voiceInputMessage.failed }), { status: 502 }),
    );
    const owner = Symbol("fail");
    await startVoiceSession(owner, vi.fn());
    const finished = finishVoiceSession(owner);
    await vi.advanceTimersByTimeAsync(VOICE_STOP_TAIL_MS);
    await finished;
    expect(getVoiceSessionView().error).toBe(voiceInputMessage.failed);
  });
});
