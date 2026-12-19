"use client";

import { useCallback, useRef, useState } from "react";
import Image from "next/image";
import { PhotoViewer } from "@/components/photo-viewer";

const CARD_SIZES = "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw";

export function RecipePhoto({
  title,
  photoPath,
  className,
  zoomable = false,
  priority = false,
  sizes = CARD_SIZES,
}: {
  title: string;
  photoPath: string | null;
  className?: string;
  zoomable?: boolean;
  priority?: boolean;
  sizes?: string;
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
      <div
        aria-hidden
        className={`${zoomable ? "aspect-[4/3] w-full" : frame} flex items-center justify-center bg-green/15 font-display text-4xl text-green`}
      >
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
            width={1200}
            height={900}
            className="aspect-[4/3] h-auto w-full rounded-lg bg-green/15 object-contain"
            onError={() => setFailed(true)}
          />
        </button>
        <p className="text-sm text-muted">Tap the photo to zoom and pan.</p>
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
      sizes={sizes}
      priority={priority}
      unoptimized
      className={`${frame} w-full object-cover`}
      onError={() => setFailed(true)}
    />
  );
}
