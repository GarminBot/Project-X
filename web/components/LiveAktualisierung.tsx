"use client";

/**
 * Holt die Seite in festem Takt neu, solange sie sichtbar ist.
 *
 * Die Uhrzeit selbst tickt im Browser (LiveUhr, useOrtszeit) — aber alles,
 * was daraus GERECHNET wird (das freie Fenster, die Stille, die Schlagzeile,
 * das Protokoll mit neuen Nachrichten), entsteht auf dem Server. Ohne diesen
 * Takt stimmte die Seite nach einer Stunde im offenen Tab nicht mehr: die
 * Jetzt-Linie waere weitergewandert, das Fenster nicht.
 *
 * FUENF MINUTEN, nicht eine: jeder router.refresh() rendert die Seite neu und
 * stoesst dabei den Hintergrund-Sync und die proaktive Pruefung an (beide
 * serverseitig gedrosselt, aber nicht kostenlos). Ein Tab, der den ganzen Tag
 * offen steht, waere mit einer Minute 1'440 Aufrufe — mit fuenf 288, so viele
 * wie der Cron ohnehin macht. Und im Hintergrund-Tab gar nichts.
 */

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const TAKT_MS = 5 * 60_000;
/** Beim Zurueckkehren in den Tab nur nachladen, wenn der letzte Stand aelter ist. */
const MINDESTALTER_MS = 2 * 60_000;

export default function LiveAktualisierung() {
  const router = useRouter();

  useEffect(() => {
    let zuletzt = Date.now();
    const nachladen = () => {
      if (document.visibilityState !== "visible") return;
      zuletzt = Date.now();
      router.refresh();
    };
    const id = setInterval(nachladen, TAKT_MS);
    const sichtbar = () => {
      if (document.visibilityState === "visible" && Date.now() - zuletzt > MINDESTALTER_MS) nachladen();
    };
    document.addEventListener("visibilitychange", sichtbar);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", sichtbar);
    };
  }, [router]);

  return null;
}
