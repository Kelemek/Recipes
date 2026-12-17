import { PAGE_SIZE_STORAGE_KEY, parsePageSize, type PageSize } from "@/domain/pagination";

export function readStoredPageSize(): PageSize | null {
  try {
    return parsePageSize(window.localStorage.getItem(PAGE_SIZE_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writeStoredPageSize(size: PageSize): void {
  try {
    window.localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(size));
  } catch {
    // Private mode still keeps the choice in the URL.
  }
}
