"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { blurActiveElement, closeDialogAfterBlur } from "@/lib/ios-viewport";
import {
  MULTIPLIER_STEP,
  SCALE_PRESETS,
  appliedScaleFromSearch,
  clampMultiplier,
  clampServings,
  defaultAppliedScale,
  formatMultiplier,
  presetServings,
  recipeScaleHref,
  scaleBannerText,
  scaleFactor,
  scaleIngredientLines,
  scaleModeForServings,
  scalePillLabel,
  type AppliedScale,
} from "@/domain/recipe-scale";

export function RecipeIngredients({
  ingredients,
  servings,
  initialSearch,
}: {
  ingredients: string[];
  servings: number | null;
  initialSearch: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [applied, setApplied] = useState(() => appliedScaleFromSearch(servings, initialSearch));
  const [draft, setDraft] = useState(applied);
  const [open, setOpen] = useState(false);
  const factor = scaleFactor(servings, applied);
  const lines = scaleIngredientLines(ingredients, factor);
  const banner = scaleBannerText(servings, applied);
  const mode = scaleModeForServings(servings);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!(dialog instanceof HTMLDialogElement)) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) closeDialogAfterBlur(dialog);
  }, [open]);

  useEffect(() => {
    function syncFromLocation() {
      setApplied(appliedScaleFromSearch(servings, window.location.search));
    }
    window.addEventListener("popstate", syncFromLocation);
    return () => window.removeEventListener("popstate", syncFromLocation);
  }, [servings]);

  function commit(next: AppliedScale) {
    blurActiveElement();
    setApplied(next);
    setDraft(next);
    setOpen(false);
    const href = recipeScaleHref(pathname, window.location.search, servings, next);
    router.replace(href, { scroll: false });
  }

  function openPanel() {
    setDraft(applied);
    setOpen(true);
  }

  function closePanel() {
    blurActiveElement();
    setDraft(applied);
    setOpen(false);
  }

  return (
    <section className="w-full">
      <div className="flex w-full items-center justify-between gap-3">
        <h2 className="min-w-0 text-2xl">Ingredients</h2>
        <button
          type="button"
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-green/15 px-3 py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={openPanel}
        >
          {mode === "servings" ? <ServingsIcon /> : null}
          {scalePillLabel(servings, applied)}
        </button>
      </div>
      {banner ? (
        <p className="mt-2 flex w-full items-center justify-between gap-3 rounded-md bg-tomato/10 px-3 py-2 text-base">
          <span className="min-w-0">
            {applied.mode === "servings" ? (
              <>
                scaled from <strong>{servings}</strong> → <strong>{applied.servings}</strong>
              </>
            ) : (
              <>
                scaled to <strong>{formatMultiplier(applied.factor)}x</strong>
              </>
            )}
          </span>
          <button
            type="button"
            className="min-h-11 shrink-0 rounded-md border border-ink/20 px-3 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
            onClick={() => commit(defaultAppliedScale(servings))}
          >
            Reset
          </button>
        </p>
      ) : null}
      <ul className="mt-2 list-disc pl-5">
        {lines.map((line, index) => (
          <li key={`${index}-${ingredients[index]}`}>
            {line.scaled && line.quantity ? (
              <>
                <span className="rounded-full bg-tomato/15 px-1.5 py-0.5 font-semibold text-tomato">
                  {line.quantity}
                </span>
                {line.rest}
              </>
            ) : (
              line.text
            )}
          </li>
        ))}
      </ul>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="scale-recipe theme-overlay"
        onClose={closePanel}
        onCancel={(event) => {
          event.preventDefault();
          closePanel();
        }}
      >
        {open ? (
          <ScalePanel
            titleId={titleId}
            servings={servings}
            draft={draft}
            onDraft={setDraft}
            onClose={closePanel}
            onApply={() => commit(normalizeDraft(servings, draft))}
          />
        ) : null}
      </dialog>
    </section>
  );
}

function ScalePanel({
  titleId,
  servings,
  draft,
  onDraft,
  onClose,
  onApply,
}: {
  titleId: string;
  servings: number | null;
  draft: AppliedScale;
  onDraft: (next: AppliedScale) => void;
  onClose: () => void;
  onApply: () => void;
}) {
  const mode = scaleModeForServings(servings);
  const value = draft.mode === "servings" ? draft.servings : draft.factor;
  const step = mode === "servings" ? 1 : MULTIPLIER_STEP;
  const factor = scaleFactor(servings, draft);

  function setValue(next: number) {
    if (mode === "servings") {
      onDraft({ mode: "servings", servings: clampServings(next) });
      return;
    }
    onDraft({ mode: "multiplier", factor: clampMultiplier(next) });
  }

  function choosePreset(preset: number) {
    if (preset === 1) {
      onDraft(defaultAppliedScale(servings));
      return;
    }
    if (mode === "servings" && servings !== null) {
      onDraft({ mode: "servings", servings: presetServings(servings, preset) });
      return;
    }
    onDraft({ mode: "multiplier", factor: preset });
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onApply();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
          return;
        }
        if (event.key !== "Enter") return;
        const target = event.target;
        if (target instanceof HTMLButtonElement && target.type === "button") {
          event.preventDefault();
          onApply();
        }
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id={titleId} className="min-w-0 truncate text-lg sm:text-2xl">
          ⇅ Scale Recipe
        </h2>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            className="min-h-11 shrink-0 rounded-md border border-ink/20 px-3 py-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
            onClick={onClose}
          >
            ✕ Close
          </button>
          <button
            type="submit"
            className="min-h-11 shrink-0 rounded-md bg-green px-3 py-1 text-on-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          >
            ✓ Apply
          </button>
        </div>
      </div>
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          aria-label="Decrease"
          className="min-h-11 min-w-11 rounded-md border border-ink/20 text-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={() => setValue(value - step)}
        >
          −
        </button>
        <label className="sr-only" htmlFor={`${titleId}-value`}>
          {mode === "servings" ? "Servings" : "Scale"}
        </label>
        <input
          id={`${titleId}-value`}
          type="number"
          inputMode="decimal"
          min={mode === "servings" ? 1 : MULTIPLIER_STEP}
          step={step}
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
          className="w-24 rounded-md border border-ink/20 bg-field px-3 py-2 text-center text-xl"
        />
        <button
          type="button"
          aria-label="Increase"
          className="min-h-11 min-w-11 rounded-md border border-ink/20 text-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
          onClick={() => setValue(value + step)}
        >
          +
        </button>
      </div>
      <div className="mx-auto grid w-52 grid-cols-3 gap-2">
        {SCALE_PRESETS.map((preset) => {
          const selected = factor === preset;
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={selected}
              className={`min-h-11 w-full rounded-full px-2 py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato ${
                selected ? "bg-tomato text-on-accent" : "border border-ink/20"
              }`}
              onClick={() => choosePreset(preset)}
            >
              {preset}x
            </button>
          );
        })}
      </div>
    </form>
  );
}

function normalizeDraft(servings: number | null, draft: AppliedScale): AppliedScale {
  if (scaleModeForServings(servings) === "servings") {
    const next = draft.mode === "servings" ? draft.servings : (servings ?? 1) * draft.factor;
    return { mode: "servings", servings: clampServings(next) };
  }
  const factor = draft.mode === "multiplier" ? draft.factor : 1;
  return { mode: "multiplier", factor: clampMultiplier(factor) };
}

function ServingsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
      <circle cx="9" cy="8" r="3.15" fill="none" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M3.4 19.4v-.85A4.7 4.7 0 0 1 8.1 13.85h1.8A4.7 4.7 0 0 1 14.6 18.55v.85"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.15 5.05a3.05 3.05 0 0 1 0 5.9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M16.35 13.95c2.15.28 3.85 1.85 4.25 4.15"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}
