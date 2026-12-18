"use client";

import { useEffect, useRef } from "react";
import { BarcodeFormat, BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { stopMediaTracks } from "@/domain/barcode-camera";
import { normalizeProductBarcode } from "@/domain/open-food-facts";

const PRODUCT_FORMATS = [BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.EAN_13, BarcodeFormat.EAN_8];

export function BarcodeScanner({
  stream,
  onDetected,
  onFailed,
}: {
  stream: MediaStream;
  onDetected: (barcode: string) => void;
  onFailed: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDetectedRef = useRef(onDetected);
  const onFailedRef = useRef(onFailed);

  useEffect(() => {
    onDetectedRef.current = onDetected;
    onFailedRef.current = onFailed;
  }, [onDetected, onFailed]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stopped = false;
    let controls: IScannerControls | undefined;
    const reader = new BrowserMultiFormatReader(new Map(), { delayBetweenScanAttempts: 200 });
    reader.possibleFormats = PRODUCT_FORMATS;
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    void startReading(video, () => stopped)
      .then((started) => {
        if (!started || stopped) {
          if (!stopped) onFailedRef.current();
          return;
        }
        controls = reader.scan(
          video,
          (result, _error, active) => {
            if (stopped || !result) return;
            const barcode = normalizeProductBarcode(result.getText());
            if (!barcode) return;
            stopped = true;
            active.stop();
            stopMediaTracks(stream);
            onDetectedRef.current(barcode);
          },
          () => {
            if (!stopped) onFailedRef.current();
          },
        );
        if (stopped) controls.stop();
      })
      .catch(() => {
        if (!stopped) onFailedRef.current();
      });

    return () => {
      // Leave the tracks running. React remounts this effect in development, and the parent owns the stream.
      stopped = true;
      controls?.stop();
      video.srcObject = null;
    };
  }, [stream]);

  return (
    <video
      ref={videoRef}
      className="aspect-video max-h-64 w-full rounded-md bg-black object-contain"
      muted
      playsInline
      autoPlay
      aria-label="Camera viewfinder"
    />
  );
}

async function startReading(video: HTMLVideoElement, stopped: () => boolean): Promise<boolean> {
  try {
    await video.play();
  } catch {
    return false;
  }
  const deadline = Date.now() + 4000;
  while (!stopped() && video.videoWidth === 0 && Date.now() < deadline) {
    await delay(50);
  }
  return !stopped() && video.videoWidth > 0;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}
