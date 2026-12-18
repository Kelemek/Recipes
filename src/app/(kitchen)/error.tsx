"use client";

export default function KitchenError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="grid gap-4">
      <h1 className="text-4xl">Could not load this page</h1>
      <p>Try again. If it keeps failing, sign out and sign back in.</p>
      <button
        type="button"
        className="min-h-11 w-fit rounded-md bg-tomato px-4 py-2 text-on-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato"
        onClick={reset}
      >
        Try again
      </button>
    </div>
  );
}
