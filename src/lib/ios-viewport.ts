export const KEYBOARD_DISMISS_MS = 300;

export type BrowserIdentity = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
};

export type ViewportRecoveryState = {
  ios: boolean;
  editableFocused: boolean;
  visualViewportScale: number | null;
};

export type RecoverViewportInput = {
  identity: BrowserIdentity;
  activeElement: Element | null;
  visualViewportScale: number | null;
  scrollX: number;
  scrollY: number;
  scrollTo: (x: number, y: number) => void;
};

export function isIosWebKit(identity: BrowserIdentity): boolean {
  if (/iPhone|iPad|iPod/.test(identity.userAgent)) return true;
  return identity.platform === "MacIntel" && identity.maxTouchPoints > 1;
}

export function isEditableElement(node: EventTarget | Element | null): boolean {
  if (!(node instanceof HTMLElement)) return false;
  if (node.isContentEditable) return true;
  const mode = typeof node.contentEditable === "string" ? node.contentEditable.toLowerCase() : "";
  if (mode === "true" || mode === "plaintext-only") return true;
  return node.tagName === "INPUT" || node.tagName === "TEXTAREA";
}

export function shouldRecoverIosViewport(state: ViewportRecoveryState): boolean {
  if (!state.ios) return false;
  if (state.editableFocused) return false;
  if (state.visualViewportScale !== null && state.visualViewportScale > 1) return false;
  return true;
}

export function readBrowserIdentity(nav: Navigator): BrowserIdentity {
  return {
    userAgent: nav.userAgent,
    platform: nav.platform,
    maxTouchPoints: nav.maxTouchPoints,
  };
}

export function blurActiveElement(doc: Document = document): void {
  const active = doc.activeElement;
  if (active instanceof HTMLElement) active.blur();
}

export function closeDialogAfterBlur(dialog: HTMLDialogElement): void {
  blurActiveElement(dialog.ownerDocument);
  if (dialog.open) dialog.close();
}

export function recoverIosViewport(input: RecoverViewportInput): boolean {
  const allowed = shouldRecoverIosViewport({
    ios: isIosWebKit(input.identity),
    editableFocused: isEditableElement(input.activeElement),
    visualViewportScale: input.visualViewportScale,
  });
  if (!allowed) return false;
  input.scrollTo(input.scrollX, input.scrollY);
  return true;
}

export function recoverWindowViewport(win: Window = window): boolean {
  const viewport = win.visualViewport;
  return recoverIosViewport({
    identity: readBrowserIdentity(win.navigator),
    activeElement: win.document.activeElement,
    visualViewportScale: viewport ? viewport.scale : null,
    scrollX: win.scrollX,
    scrollY: win.scrollY,
    scrollTo: (x, y) => {
      win.scrollTo(x, y);
    },
  });
}
