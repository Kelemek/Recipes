"use client";

import { useCallback, useRef, useState } from "react";
import Image from "next/image";
import { PhotoViewer } from "@/components/photo-viewer";

export function RecipePhoto({
  title,
  photoPath,
  className,
  zoomable = false,
}: {
  title: string;
  photoPath: string | null;
  className?: string;
  zoomable?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLButtonElement>(null);
  const closeViewer = useCallback(() => {
    setOpen(false);
    openerRef.current?.focus();
  }, []);
  const frame = className ?? "h-40";
  if (!photoPath || failed || !photoPath.startsWith("/")) {
    const letter = title.trim().charAt(0).toUpperCase() || "?";
    return (
      <div aria-hidden className={`${frame} flex items-center justify-center bg-green/15 font-display text-4xl text-green`}>
        {letter}
      </div>
    );
  }
  if (zoomable) {
    return (
      <div className="grid gap-2">
        <button
          ref={openerRef}
          type="button"
          className="block w-full cursor-zoom-in rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          aria-label={`View full photo of ${title}`}
          onClick={() => setOpen(true)}
        >
          {/* The recipe page shows the whole card, so the photo keeps its own shape. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photoPath}
            alt=""
            className="h-auto w-full rounded-lg"
            onError={() => setFailed(true)}
          />
        </button>
        <p className="text-sm text-ink/70">Tap the photo to zoom and pan.</p>
        {open ? (
          <PhotoViewer
            src={photoPath}
            title={title}
            onClose={closeViewer}
          />
        ) : null}
      </div>
    );
  }
  return (
    <Image
      src={photoPath}
      alt=""
      width={640}
      height={480}
      unoptimized
      className={`${frame} w-full object-cover`}
      onError={() => setFailed(true)}
    />
  );
}
