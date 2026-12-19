export default function KitchenLoading() {
  return (
    <div className="grid gap-6" aria-busy="true" aria-live="polite">
      <div className="h-10 w-48 animate-pulse rounded-md bg-ink/10" />
      <div className="h-11 animate-pulse rounded-md border border-ink/10 bg-card" />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} className="overflow-hidden rounded-lg border border-ink/10 bg-card">
            <div className="h-40 animate-pulse bg-ink/10" />
            <div className="grid gap-2 p-3">
              <div className="h-6 w-2/3 animate-pulse rounded bg-ink/10" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-ink/10" />
            </div>
          </li>
        ))}
      </ul>
      <p className="sr-only">Loading the kitchen.</p>
    </div>
  );
}
