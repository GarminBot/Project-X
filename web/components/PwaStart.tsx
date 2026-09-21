"use client";

import { useEffect } from "react";
import { syncThemeColor } from "@/lib/pwa";
import { THEME_EREIGNIS } from "./ThemeSchalter";

/**
 * Laeuft einmal je Seitenaufbau im Wurzel-Layout und rendert nichts.
 *
 * 1. theme-color an die gewaehlte Darstellung angleichen (lib/pwa.ts sagt,
 *    warum das noetig ist) — beim Start und bei jedem Wechsel.
 * 2. Den Service Worker registrieren, NUR in Produktion: ein Service Worker
 *    bleibt im Browser fuer die ganze Herkunft registriert, also fuer
 *    localhost:3000 — und damit fuer jedes andere Projekt, das dort spaeter
 *    laeuft. Lokal wuerde er dessen Ausfaelle mit unserer Offline-Seite
 *    beantworten. Wer den Worker lokal sehen will: npm run build && npm start.
 */
export default function PwaStart() {
  useEffect(() => {
    syncThemeColor();
    window.addEventListener(THEME_EREIGNIS, syncThemeColor);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        // Kein Fehler fuer den Athleten: ohne Worker fehlt nur die
        // Offline-Seite, die App selbst laeuft unveraendert.
        console.warn("Service Worker nicht registriert:", err);
      });
    }
    return () => window.removeEventListener(THEME_EREIGNIS, syncThemeColor);
  }, []);
  return null;
}
