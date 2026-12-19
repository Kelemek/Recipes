"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const ASK_BASIL_HREF = "https://x.ai/bot/agent/b176431e-4bf7-4fb9-9285-2db64f123118";
const ASK_BASIL_LABEL = "Ask Basil";
const BASIL_TEAL = "#1CC3B0";
const BASIL_BODY =
  "M 314 43 L 346 43 L 372 48 L 400 58 L 430 76 L 448 92 L 470 121 L 486 160 L 490 183 L 489 210 L 479 245 L 410 409 L 396 429 L 367 453 L 337 465 L 318 468 L 292 467 L 270 461 L 106 380 L 84 366 L 63 347 L 42 318 L 24 274 L 20 251 L 23 207 L 28 188 L 36 171 L 60 136 L 92 110 L 115 98 L 156 85 L 192 82 L 227 85 L 245 70 L 270 56 L 291 48 Z";
const EYE_TILT = -23.5;
const LEFT_EYE = { cx: 297.81, cy: 221.17, length: 116, width: 48 };
const RIGHT_EYE = { cx: 395.73, cy: 194.58, length: 116, width: 43 };
const EYE_MID_X = (LEFT_EYE.cx + RIGHT_EYE.cx) / 2;
const EYE_MID_Y = (LEFT_EYE.cy + RIGHT_EYE.cy) / 2;
const EYE_TRAVEL = { left: 72, right: 28, up: 60, down: 28 };
const EYE_LERP = 0.18;
const EYE_SETTLE = 0.05;
const BLINK_MS = 120;
const BLINK_WAIT_MS = 4000;
const BLINK_JITTER_MS = 2000;
const REST_OFFSET = { x: 0, y: 0 };

type EyeOffset = { x: number; y: number };

type EyePill = { cx: number; cy: number; length: number; width: number };

export function clampEyeOffset(dx: number, dy: number): EyeOffset {
  if (dx === 0 && dy === 0) return { x: 0, y: 0 };
  const maxX = dx < 0 ? EYE_TRAVEL.left : EYE_TRAVEL.right;
  const maxY = dy < 0 ? EYE_TRAVEL.up : EYE_TRAVEL.down;
  const length = Math.hypot(dx / maxX, dy / maxY);
  if (length <= 1) return { x: dx, y: dy };
  return { x: dx / length, y: dy / length };
}

export function basilEyesFollowPointer({ reducedMotion }: { reducedMotion: boolean }): boolean {
  return !reducedMotion;
}

function mediaMatches(query: string): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
}

function readEyesFollowPointer(): boolean {
  return basilEyesFollowPointer({
    reducedMotion: mediaMatches("(prefers-reduced-motion: reduce)"),
  });
}

function subscribeEyesFollowPointer(onStoreChange: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  reduce.addEventListener("change", onStoreChange);
  return () => {
    reduce.removeEventListener("change", onStoreChange);
  };
}

function serverEyesFollowPointer(): boolean {
  return false;
}

function EyePillShape({ cx, cy, length, width }: EyePill) {
  return (
    <rect
      x={cx - width / 2}
      y={cy - length / 2}
      width={width}
      height={length}
      rx={width / 2}
      fill="#000"
      transform={`rotate(${EYE_TILT} ${cx} ${cy})`}
    />
  );
}

export function AskBasilButton() {
  const buttonRef = useRef<HTMLAnchorElement>(null);
  const offsetRef = useRef<EyeOffset>(REST_OFFSET);
  const targetRef = useRef<EyeOffset>(REST_OFFSET);
  const [offset, setOffset] = useState<EyeOffset>(REST_OFFSET);
  const [blinking, setBlinking] = useState(false);
  const follow = useSyncExternalStore(
    subscribeEyesFollowPointer,
    readEyesFollowPointer,
    serverEyesFollowPointer,
  );
  const shownOffset = follow ? offset : REST_OFFSET;

  useEffect(() => {
    if (!follow) {
      offsetRef.current = REST_OFFSET;
      targetRef.current = REST_OFFSET;
      let alive = true;
      queueMicrotask(() => {
        if (alive) setOffset(REST_OFFSET);
      });
      return () => {
        alive = false;
      };
    }

    let frame = 0;
    let alive = true;

    const tick = () => {
      if (!alive) return;
      const current = offsetRef.current;
      const target = targetRef.current;
      const next = {
        x: current.x + (target.x - current.x) * EYE_LERP,
        y: current.y + (target.y - current.y) * EYE_LERP,
      };
      if (Math.hypot(target.x - next.x, target.y - next.y) < EYE_SETTLE) {
        offsetRef.current = target;
        setOffset(target);
        frame = 0;
        return;
      }
      offsetRef.current = next;
      setOffset(next);
      frame = window.requestAnimationFrame(tick);
    };

    const lookAt = (clientX: number, clientY: number) => {
      const box = buttonRef.current?.getBoundingClientRect();
      if (!box) return;
      targetRef.current = clampEyeOffset(
        clientX - (box.left + box.width / 2),
        clientY - (box.top + box.height / 2),
      );
      if (typeof window.requestAnimationFrame !== "function") {
        offsetRef.current = targetRef.current;
        setOffset(targetRef.current);
        return;
      }
      if (!frame) frame = window.requestAnimationFrame(tick);
    };

    const onPointerMove = (event: PointerEvent) => {
      lookAt(event.clientX, event.clientY);
    };

    const onTouch = (event: TouchEvent) => {
      const touch = event.touches[0] ?? event.changedTouches[0];
      if (!touch) return;
      lookAt(touch.clientX, touch.clientY);
    };

    const onPointerDown = (event: PointerEvent) => {
      const node = buttonRef.current;
      if (node && typeof node.setPointerCapture === "function") {
        node.setPointerCapture(event.pointerId);
      }
      lookAt(event.clientX, event.clientY);
    };

    const button = buttonRef.current;
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("touchstart", onTouch, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    button?.addEventListener("pointerdown", onPointerDown);
    return () => {
      alive = false;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("touchstart", onTouch);
      window.removeEventListener("touchmove", onTouch);
      button?.removeEventListener("pointerdown", onPointerDown);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [follow]);

  useEffect(() => {
    if (!follow) return;
    let waitTimer = 0;
    let blinkTimer = 0;
    const schedule = () => {
      waitTimer = window.setTimeout(() => {
        setBlinking(true);
        blinkTimer = window.setTimeout(() => {
          setBlinking(false);
          schedule();
        }, BLINK_MS);
      }, BLINK_WAIT_MS + Math.random() * BLINK_JITTER_MS);
    };
    schedule();
    return () => {
      window.clearTimeout(waitTimer);
      window.clearTimeout(blinkTimer);
    };
  }, [follow]);

  const blinkTransform =
    follow && blinking
      ? `translate(${EYE_MID_X} ${EYE_MID_Y}) scale(1 0.08) translate(${-EYE_MID_X} ${-EYE_MID_Y})`
      : undefined;

  return (
    <a
      ref={buttonRef}
      href={ASK_BASIL_HREF}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={ASK_BASIL_LABEL}
      title={ASK_BASIL_LABEL}
      className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex h-14 w-14 hover:scale-105 hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato active:scale-95 md:right-6 md:bottom-6"
    >
      <svg viewBox="0 0 512 512" aria-hidden className="h-full w-full overflow-visible drop-shadow-md">
        <defs>
          <clipPath id="ask-basil-silhouette">
            <path d={BASIL_BODY} />
          </clipPath>
        </defs>
        <g clipPath="url(#ask-basil-silhouette)">
          <path d={BASIL_BODY} fill={BASIL_TEAL} />
          <g data-basil-eyes="" transform={`translate(${shownOffset.x} ${shownOffset.y})`}>
            <g
              transform={blinkTransform}
              style={{ transition: follow ? `transform ${BLINK_MS}ms ease-in-out` : undefined }}
            >
              <EyePillShape {...LEFT_EYE} />
              <EyePillShape {...RIGHT_EYE} />
            </g>
          </g>
        </g>
      </svg>
    </a>
  );
}
