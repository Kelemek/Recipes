export const filterToggleClass =
  "inline-flex h-11 w-full shrink-0 items-center justify-center whitespace-nowrap rounded-md border border-ink/20 px-3 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato sm:w-auto";

export function FilterToggle({
  open,
  count,
  controls,
  onClick,
}: {
  open: boolean;
  count: number;
  controls: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`${filterToggleClass} ${open || count > 0 ? "bg-ink/5" : ""}`}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onClick}
    >
      {count > 0 ? `Filters (${count})` : "Filters"}
    </button>
  );
}
