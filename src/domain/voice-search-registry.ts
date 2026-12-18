let active: { id: symbol; stop: () => void } | null = null;

export function claimVoiceSearch(id: symbol, stop: () => void): void {
  if (active !== null && active.id !== id) active.stop();
  active = { id, stop };
}

export function releaseVoiceSearch(id: symbol): void {
  if (active?.id === id) active = null;
}

/** Test-only */
export function resetVoiceSearchRegistry(): void {
  active = null;
}