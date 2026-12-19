import { NextResponse } from "next/server";
import {
  VOICE_MAX_BYTES,
  cleanTranscript,
  voiceInputMessage,
  voiceUploadFilename,
} from "@/domain/voice-input";
import { logKitchenError } from "@/server/kitchen-error";
import { currentRequester } from "@/server/session";
import { allowVoiceTranscribe } from "@/server/voice-rate-limit";

export const dynamic = "force-dynamic";

const XAI_STT_URL = "https://api.x.ai/v1/stt";

export async function POST(request: Request) {
  const requester = await currentRequester();
  if (requester === null) {
    return jsonError(voiceInputMessage.signIn, 401);
  }
  if (!allowVoiceTranscribe(requester.id)) {
    return jsonError(voiceInputMessage.rateLimit, 429);
  }

  const xaiKey = process.env.XAI_API_KEY?.trim() ?? "";
  if (xaiKey === "") {
    return jsonError(voiceInputMessage.missingKey, 503);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonError(voiceInputMessage.missingAudio, 400);
  }

  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) {
    return jsonError(audio instanceof Blob ? voiceInputMessage.emptyAudio : voiceInputMessage.missingAudio, 400);
  }
  if (audio.size > VOICE_MAX_BYTES) {
    return jsonError(voiceInputMessage.tooLarge, 400);
  }

  const filename =
    audio instanceof File && audio.name.trim() !== ""
      ? audio.name
      : voiceUploadFilename(audio.type);
  const bytes = await audio.arrayBuffer();
  const file = new Blob([bytes], { type: audio.type || "application/octet-stream" });

  const upstream = new FormData();
  upstream.append("language", "en");
  upstream.append("format", "false");
  upstream.append("file", file, filename);

  let xaiRes: Response;
  try {
    xaiRes = await fetch(XAI_STT_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${xaiKey}` },
      body: upstream,
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    logKitchenError("voice transcribe", error);
    return jsonError(voiceInputMessage.failed, 502);
  }

  const raw = await xaiRes.text();
  let payload: unknown = null;
  if (raw !== "") {
    try {
      payload = JSON.parse(raw) as unknown;
    } catch {
      logKitchenError("voice transcribe", `upstream ${xaiRes.status} returned non-JSON`);
      return jsonError(voiceInputMessage.failed, 502);
    }
  }

  if (!xaiRes.ok) {
    logKitchenError("voice transcribe", `upstream ${xaiRes.status}`);
    return jsonError(voiceInputMessage.failed, 502);
  }

  const text =
    typeof payload === "object" && payload !== null && "text" in payload && typeof payload.text === "string"
      ? cleanTranscript(payload.text)
      : "";
  if (text === "") {
    return jsonError(voiceInputMessage.noSpeech, 422);
  }

  return NextResponse.json({ text }, { headers: { "cache-control": "no-store" } });
}

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: { "cache-control": "no-store" } });
}
