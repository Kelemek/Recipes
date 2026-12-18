function isPublicSiteAsset(pathname: string): boolean {
  if (pathname === "/favicon.ico") return true;
  if (pathname === "/icon" || pathname.startsWith("/icon.")) return true;
  if (pathname === "/apple-icon" || pathname.startsWith("/apple-icon.")) return true;
  if (pathname === "/manifest.webmanifest") return true;
  if (pathname === "/icons" || pathname.startsWith("/icons/")) return true;
  return false;
}

export function isPublicPath(pathname: string): boolean {
  if (isPublicSiteAsset(pathname)) return true;
  if (pathname === "/login") return true;
  if (pathname === "/auth" || pathname.startsWith("/auth/")) return true;
  if (pathname === "/photos" || pathname.startsWith("/photos/")) return true;
  return false;
}

export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return "/";
  }
  if (!decoded.startsWith("/") || decoded.startsWith("//") || decoded.includes("\\") || decoded.includes("://")) {
    return "/";
  }
  const stop = decoded.search(/[?#]/);
  const pathOnly = stop === -1 ? decoded : decoded.slice(0, stop);
  if (pathOnly === "/login" || pathOnly.startsWith("/login/")) return "/";
  if (pathOnly === "/auth" || pathOnly.startsWith("/auth/")) return "/";
  return value;
}
