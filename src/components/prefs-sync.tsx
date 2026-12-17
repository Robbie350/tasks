"use client";

import { useEffect } from "react";
import { applyPreferencesInBrowser, type Look } from "@/lib/preferences";

/**
 * If the user changed their appearance on another device, the saved profile
 * wins: fix this browser's cookies and appearance.
 */
export function PrefsSync({ theme, accent, density, textSize }: Look) {
  useEffect(() => {
    const d = document.documentElement.dataset;
    if (d.theme !== theme || d.accent !== accent || d.density !== density || d.text !== textSize) {
      applyPreferencesInBrowser({ theme, accent, density, textSize });
    }
  }, [theme, accent, density, textSize]);
  return null;
}
