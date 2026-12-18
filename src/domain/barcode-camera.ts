export type CameraBlock = "denied" | "unavailable" | "failed";

export type CameraOpener = (constraints: MediaStreamConstraints) => Promise<MediaStream>;

export const cameraBlockMessage: Record<CameraBlock, string> = {
  denied: "Camera access was denied. You can type the item instead.",
  unavailable: "No camera is available. You can type the item instead.",
  failed: "The camera could not start. You can type the item instead.",
};

const REAR_CAMERA: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: { ideal: "environment" } },
};

const ANY_CAMERA: MediaStreamConstraints = { audio: false, video: true };

const DENIED = new Set(["NotAllowedError", "PermissionDeniedError", "SecurityError"]);
const UNAVAILABLE = new Set([
  "AbortError",
  "ConstraintNotSatisfiedError",
  "DevicesNotFoundError",
  "NotFoundError",
  "NotReadableError",
  "OverconstrainedError",
  "TrackStartError",
]);

export function classifyCameraBlock(error: unknown): CameraBlock {
  const name = errorName(error);
  if (DENIED.has(name)) return "denied";
  if (UNAVAILABLE.has(name)) return "unavailable";
  return "failed";
}

export function browserCameraOpener(): CameraOpener | null {
  if (typeof navigator === "undefined" || typeof navigator.mediaDevices?.getUserMedia !== "function") {
    return null;
  }
  const open = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  return (constraints) => open(constraints);
}

export async function openRearCamera(open: CameraOpener | null): Promise<MediaStream> {
  if (!open) throw namedError("NotFoundError");
  try {
    return await open(REAR_CAMERA);
  } catch (error) {
    if (classifyCameraBlock(error) === "denied") throw error;
    return open(ANY_CAMERA);
  }
}

export function stopMediaTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) track.stop();
}

function errorName(error: unknown): string {
  if (typeof error !== "object" || error === null || !("name" in error)) return "";
  return typeof error.name === "string" ? error.name : "";
}

function namedError(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}
