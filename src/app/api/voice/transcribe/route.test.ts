import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { VOICE_MAX_BYTES, voiceInputMessage } from "@/domain/voice-input";
import { POST } from "@/app/api/voice/transcribe/route";

const session = vi.hoisted(() => ({
  currentRequester: vi.fn(
    async (): Promise<{ id: string; label: string | null } | null> => ({
      id: "user-1",
      label: "cook@example.com",
    }),
  ),
}));

vi.mock("@/server/session", () => ({
  currentRequester: session.currentRequester,
}));

function audioFile(contents: BlobPart | BlobPart[] = "audio-bytes", name = "recording.webm"): File {
  const parts = Array.isArray(contents) ? contents : [contents];
  return new File(parts, name, { type: "audio/webm" });
}

function call(form: FormData) {
  return POST(
    new Request("http://localhost/api/voice/transcribe", {
      method: "POST",
      body: form,
    }),
  );
}

describe("POST /api/voice/transcribe", () => {
  const fetchMock = vi.fn();
  const originalKey = process.env.XAI_API_KEY;

  beforeEach(() => {
    session.currentRequester.mockReset();
    session.currentRequester.mockResolvedValue({ id: `user-${Math.random()}`, label: "cook@example.com" });
    process.env.XAI_API_KEY = "test-key";
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.XAI_API_KEY;
    else process.env.XAI_API_KEY = originalKey;
    vi.unstubAllGlobals();
  });

  test("rejects a signed-out caller before it calls xAI", async () => {
    session.currentRequester.mockResolvedValue(null);
    const form = new FormData();
    form.append("audio", audioFile());
    const response = await call(form);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: voiceInputMessage.signIn });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("returns 503 when XAI_API_KEY is unset or blank", async () => {
    delete process.env.XAI_API_KEY;
    const form = new FormData();
    form.append("audio", audioFile());
    const missing = await call(form);
    expect(missing.status).toBe(503);
    expect(await missing.json()).toEqual({ error: voiceInputMessage.missingKey });

    process.env.XAI_API_KEY = "   ";
    const blank = await call(form);
    expect(blank.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects missing, empty, or oversized audio without calling xAI", async () => {
    expect((await call(new FormData())).status).toBe(400);

    const empty = new FormData();
    empty.append("audio", audioFile([], "empty.webm"));
    expect((await call(empty)).status).toBe(400);

    const oversized = new FormData();
    oversized.append("audio", audioFile([new Uint8Array(VOICE_MAX_BYTES + 1)], "big.webm"));
    const tooBig = await call(oversized);
    expect(tooBig.status).toBe(400);
    expect(await tooBig.json()).toEqual({ error: voiceInputMessage.tooLarge });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("posts language, format false, and the file last, then returns cleaned text", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ text: "  chicken soup.  " }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const form = new FormData();
    form.append("audio", audioFile());
    const response = await call(form);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: "chicken soup" });
    expect(response.headers.get("cache-control")).toBe("no-store");

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.x.ai/v1/stt");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: "Bearer test-key" });
    const body = init.body as FormData;
    const keys = [...body.keys()];
    expect(keys[0]).toBe("language");
    expect(keys[1]).toBe("format");
    expect(body.get("language")).toBe("en");
    expect(body.get("format")).toBe("false");
    expect(keys.at(-1)).toBe("file");
    expect(body.get("model")).toBeNull();
    const forwarded = body.get("file");
    expect(forwarded).toBeInstanceOf(Blob);
    expect(await (forwarded as Blob).text()).toBe("audio-bytes");
  });

  test("maps empty speech and upstream failure to clean errors", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: "   " }), { status: 200 }));
    const emptySpeech = new FormData();
    emptySpeech.append("audio", audioFile());
    const silent = await call(emptySpeech);
    expect(silent.status).toBe(422);
    expect(await silent.json()).toEqual({ error: voiceInputMessage.noSpeech });

    fetchMock.mockResolvedValueOnce(new Response("nope", { status: 500 }));
    const failedForm = new FormData();
    failedForm.append("audio", audioFile());
    const failed = await call(failedForm);
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({ error: voiceInputMessage.failed });

    fetchMock.mockRejectedValueOnce(new Error("down"));
    const downForm = new FormData();
    downForm.append("audio", audioFile());
    expect((await call(downForm)).status).toBe(502);
  });

  test("limits transcripts for one kitchen member", async () => {
    session.currentRequester.mockResolvedValue({ id: "rate-voice-user", label: null });
    fetchMock.mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ text: "ok" }), { status: 200 })));
    for (let i = 0; i < 12; i += 1) {
      const form = new FormData();
      form.append("audio", audioFile());
      expect((await call(form)).status).toBe(200);
    }
    const limitedForm = new FormData();
    limitedForm.append("audio", audioFile());
    const limited = await call(limitedForm);
    expect(limited.status).toBe(429);
    expect(await limited.json()).toEqual({ error: voiceInputMessage.rateLimit });
    expect(fetchMock).toHaveBeenCalledTimes(12);
  });
});
