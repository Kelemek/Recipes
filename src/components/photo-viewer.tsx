"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  DOUBLE_TAP_SCALE,
  clampPan,
  fittedSize,
  midpoint,
  panBy,
  pinchDistance,
  zoomAt,
  type Point,
  type Size,
  type ZoomView,
} from "@/domain/photo-zoom";

const REST: ZoomView = { scale: 1, x: 0, y: 0 };
const TAP_MS = 300;
const TAP_SLOP = 28;

export function PhotoViewer({
  src,
  title,
  onClose,
}: {
  src: string;
  title: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const viewRef = useRef<ZoomView>(REST);
  const fittedRef = useRef<Size>({ width: 0, height: 0 });
  const stageSizeRef = useRef<Size>({ width: 0, height: 0 });
  const naturalRef = useRef<Size>({ width: 0, height: 0 });
  const pointersRef = useRef(new Map<number, Point>());
  const pinchRef = useRef<{ distance: number; mid: Point } | null>(null);
  const panRef = useRef<Point | null>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const movedRef = useRef(false);
  const [view, setView] = useState<ZoomView>(REST);

  function apply(next: ZoomView) {
    const clamped = clampPan(next, fittedRef.current, stageSizeRef.current);
    viewRef.current = clamped;
    setView(clamped);
  }

  function stagePoint(clientX: number, clientY: number): Point {
    const stage = stageRef.current;
    if (!stage) return { x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    return {
      x: clientX - rect.left - rect.width / 2,
      y: clientY - rect.top - rect.height / 2,
    };
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    const stage = stageRef.current;
    function measureStage() {
      if (!stage) return;
      const stageSize = { width: stage.clientWidth, height: stage.clientHeight };
      stageSizeRef.current = stageSize;
      fittedRef.current = fittedSize(naturalRef.current, stageSize);
      const clamped = clampPan(viewRef.current, fittedRef.current, stageSize);
      viewRef.current = clamped;
      setView(clamped);
    }
    const observer = stage ? new ResizeObserver(measureStage) : null;
    if (stage && observer) observer.observe(stage);
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      const next = zoomAt(
        viewRef.current,
        viewRef.current.scale * factor,
        stagePoint(event.clientX, event.clientY),
        fittedRef.current,
        stageSizeRef.current,
      );
      viewRef.current = next;
      setView(next);
    }
    stage?.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
      observer?.disconnect();
      stage?.removeEventListener("wheel", onWheel);
    };
  }, [onClose]);

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    movedRef.current = false;
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchRef.current = { distance: pinchDistance(a, b), mid: midpoint(a, b) };
      panRef.current = null;
      return;
    }
    panRef.current = { x: event.clientX, y: event.clientY };
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size >= 2 && pinchRef.current) {
      const [a, b] = [...pointersRef.current.values()];
      const distance = pinchDistance(a, b);
      const mid = midpoint(a, b);
      if (pinchRef.current.distance > 0) {
        const ratio = distance / pinchRef.current.distance;
        const zoomed = zoomAt(
          viewRef.current,
          viewRef.current.scale * ratio,
          stagePoint(mid.x, mid.y),
          fittedRef.current,
          stageSizeRef.current,
        );
        apply(panBy(zoomed, mid.x - pinchRef.current.mid.x, mid.y - pinchRef.current.mid.y, fittedRef.current, stageSizeRef.current));
      }
      pinchRef.current = { distance, mid };
      movedRef.current = true;
      return;
    }
    const pan = panRef.current;
    if (!pan) return;
    const dx = event.clientX - pan.x;
    const dy = event.clientY - pan.y;
    if (Math.hypot(dx, dy) > 3) movedRef.current = true;
    if (viewRef.current.scale > 1) {
      apply(panBy(viewRef.current, dx, dy, fittedRef.current, stageSizeRef.current));
    }
    panRef.current = { x: event.clientX, y: event.clientY };
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size === 1) {
      const remaining = [...pointersRef.current.values()][0];
      panRef.current = remaining;
      return;
    }
    panRef.current = null;
    if (movedRef.current || pointersRef.current.size > 0) return;
    const now = Date.now();
    const previous = lastTapRef.current;
    if (previous && now - previous.time < TAP_MS && Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < TAP_SLOP) {
      lastTapRef.current = null;
      if (viewRef.current.scale > 1.05) apply(REST);
      else {
        apply(
          zoomAt(
            viewRef.current,
            DOUBLE_TAP_SCALE,
            stagePoint(event.clientX, event.clientY),
            fittedRef.current,
            stageSizeRef.current,
          ),
        );
      }
      return;
    }
    lastTapRef.current = { time: now, x: event.clientX, y: event.clientY };
  }

  function zoomBy(factor: number) {
    apply(zoomAt(viewRef.current, viewRef.current.scale * factor, { x: 0, y: 0 }, fittedRef.current, stageSizeRef.current));
  }

  return createPortal(
    <dialog
      ref={dialogRef}
      className="fixed inset-0 z-50 m-0 grid h-full max-h-none w-full max-w-none grid-rows-[auto_1fr_auto] rounded-none border-0 bg-paper p-0"
      aria-label={`Photo of ${title}`}
      onClose={onClose}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="min-w-0 truncate font-semibold">{title}</p>
        <button
          ref={closeRef}
          type="button"
          className="rounded-md border border-ink/20 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <div
        ref={stageRef}
        className="relative min-h-0 touch-none overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        {/* The viewer needs the photo's natural size so pinch and pan can stay inside the card. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt=""
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
          onLoad={(event) => {
            const image = event.currentTarget;
            const stage = stageRef.current;
            if (!stage || image.naturalWidth <= 0) return;
            naturalRef.current = { width: image.naturalWidth, height: image.naturalHeight };
            const stageSize = { width: stage.clientWidth, height: stage.clientHeight };
            stageSizeRef.current = stageSize;
            fittedRef.current = fittedSize(naturalRef.current, stageSize);
            apply(viewRef.current);
          }}
        />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 px-4 py-3">
        <button
          type="button"
          className="rounded-md border border-ink/20 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={() => zoomBy(1 / 1.4)}
        >
          Zoom out
        </button>
        <button
          type="button"
          className="rounded-md border border-ink/20 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={() => zoomBy(1.4)}
        >
          Zoom in
        </button>
        <button
          type="button"
          className="rounded-md border border-ink/20 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={() => apply(REST)}
        >
          Fit
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
