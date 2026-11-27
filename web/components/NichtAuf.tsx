"use client";

// Zeigt den Inhalt auf jeder Seite AUSSER auf den genannten Pfaden (und
// darunter). Fuer Dinge, die das Layout auf allen Seiten rendert, die aber auf
// ihrem eigenen Ziel nichts zu suchen haben: der Erinnerungsbalken der
// Probezeit fuehrt auf /abo — dort ist man schon angekommen.
//
// Eine Client-Komponente nur fuer usePathname: das Layout bekommt den Pfad
// auf dem Server nicht, und es bleibt bei der Navigation in der App stehen,
// waehrend die Seite darunter wechselt.

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

export default function NichtAuf({ pfade, children }: { pfade: string[]; children: ReactNode }) {
  const pfad = usePathname() ?? "";
  const verborgen = pfade.some((p) => pfad === p || pfad.startsWith(`${p}/`));
  return verborgen ? null : <>{children}</>;
}
