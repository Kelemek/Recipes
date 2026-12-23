"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import {
  KEYBOARD_DISMISS_MS,
  isEditableElement,
  isIosWebKit,
  readBrowserIdentity,
  recoverWindowViewport,
} from "@/lib/ios-viewport";

export function IosViewportRecovery() {
  const pathname = usePathname();

  useEffect(() => {
    if (!isIosWebKit(readBrowserIdentity(window.navigator))) return;

    let timer = 0;
    const recover = () => {
      recoverWindowViewport(window);
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(recover, KEYBOARD_DISMISS_MS);
    };
    const onFocusOut = (event: FocusEvent) => {
      if (isEditableElement(event.target)) schedule();
    };
    const onPageShow = () => {
      recover();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") recover();
    };

    recover();
    document.addEventListener("focusout", onFocusOut);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [pathname]);

  return null;
}
