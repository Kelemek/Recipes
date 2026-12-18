import { describe, expect, test, vi } from "vitest";
import {
  browserCameraOpener,
  cameraBlockMessage,
  classifyCameraBlock,
  openRearCamera,
  stopMediaTracks,
  type CameraOpener,
} from "@/domain/barcode-camera";

function named(name: string): Error {
  const error = new Error(name);
  error.name = name;
  return error;
}

function stream(): MediaStream {
  return { getTracks: () => [] } as unknown as MediaStream;
}

describe("classifyCameraBlock", () => {
  test("sorts permission, missing hardware, and other failures", () => {
    expect(classifyCameraBlock(named("NotAllowedError"))).toBe("denied");
    expect(classifyCameraBlock(named("SecurityError"))).toBe("denied");
    expect(classifyCameraBlock(named("NotFoundError"))).toBe("unavailable");
    expect(classifyCameraBlock(named("OverconstrainedError"))).toBe("unavailable");
    expect(classifyCameraBlock(new Error("boom"))).toBe("failed");
    expect(cameraBlockMessage.denied).toMatch(/type the item/i);
    expect(cameraBlockMessage.unavailable).toMatch(/type the item/i);
  });
});

describe("openRearCamera", () => {
  test("asks for the rear camera before any other camera", async () => {
    const open = vi.fn<CameraOpener>(async () => stream());
    await openRearCamera(open);
    expect(open).toHaveBeenCalledOnce();
    expect(open.mock.calls[0]?.[0]).toEqual({
      audio: false,
      video: { facingMode: { ideal: "environment" } },
    });
  });

  test("falls back to any camera when the rear camera is unavailable", async () => {
    const open = vi.fn<CameraOpener>(async (constraints) => {
      const video = constraints.video;
      if (typeof video === "object" && video && "facingMode" in video) throw named("OverconstrainedError");
      return stream();
    });
    await expect(openRearCamera(open)).resolves.toBeTruthy();
    expect(open).toHaveBeenCalledTimes(2);
    expect(open.mock.calls[1]?.[0]).toEqual({ audio: false, video: true });
  });

  test("does not open another camera after permission is denied", async () => {
    const open = vi.fn<CameraOpener>(async () => {
      throw named("NotAllowedError");
    });
    await expect(openRearCamera(open)).rejects.toMatchObject({ name: "NotAllowedError" });
    expect(open).toHaveBeenCalledOnce();
  });

  test("fails closed when this browser cannot open a camera", async () => {
    await expect(openRearCamera(null)).rejects.toMatchObject({ name: "NotFoundError" });
    const original = globalThis.navigator;
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: {} });
    expect(browserCameraOpener()).toBeNull();
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: original });
  });
});

describe("stopMediaTracks", () => {
  test("stops every track and ignores a missing stream", () => {
    const stop = vi.fn();
    stopMediaTracks({ getTracks: () => [{ stop }, { stop }] } as unknown as MediaStream);
    expect(stop).toHaveBeenCalledTimes(2);
    stopMediaTracks(null);
  });
});
