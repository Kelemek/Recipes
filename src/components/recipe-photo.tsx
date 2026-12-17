"use client";

import { useState } from "react";
import Image from "next/image";

export function RecipePhoto({
  title,
  photoPath,
  className,
}: {
  title: string;
  photoPath: string | null;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const frame = className ?? "h-40";
  if (!photoPath || failed || !photoPath.startsWith("/")) {
    const letter = title.trim().charAt(0).toUpperCase() || "?";
    return (
      <div aria-hidden className={`${frame} flex items-center justify-center bg-green/15 font-display text-4xl text-green`}>
        {letter}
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
