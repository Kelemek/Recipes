import type { MouseEvent } from "react";
import { safeRestaurantMenuHref } from "@/domain/restaurants";

const linkClass =
  "inline-flex shrink-0 items-center gap-1 rounded-md border border-ink/20 px-2.5 py-1 text-sm font-medium text-ink/80 hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomato";

export function RestaurantMenuLink({
  menuUrl,
  name,
  className = linkClass,
  onClick,
}: {
  menuUrl: string | null;
  name?: string;
  className?: string;
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const href = safeRestaurantMenuHref(menuUrl);
  if (href === null) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      aria-label={name ? `Menu for ${name}` : "Menu"}
      onClick={onClick}
    >
      Menu
      <ExternalLinkIcon />
    </a>
  );
}

function ExternalLinkIcon() {
  return (
    <svg aria-hidden="true" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 3h6v6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 14 21 3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}