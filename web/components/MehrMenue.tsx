"use client";

import Link from "next/link";
import AbmeldenKnopf from "./AbmeldenKnopf";
import NavSymbol from "./NavSymbol";
import { IM_MEHR } from "@/lib/appMenue";
import { darfRunclubsSehen } from "@/lib/runclubSichtbarkeit";

/**
 * Die Liste hinter «Mehr» — alles, was nicht in der Leiste steht.
 *
 * Fynn, 02.12.2026 abends, mit eingezeichnetem Rahmen über dem Knopf: „Ich
 * möchte nicht, dass wenn ich auf mehr drücke, dann einfach das profil kommt,
 * wenn ich auf mehr klicke soll wie ein drop up menü kommen … wo dann die
 * verschiedenen sachen sind“. Davor führte «Mehr» auf /profil mit Kacheln.
 *
 * Auf Handy und Tablet klappt sie über der Leiste auf, rechtsbündig über dem
 * Knopf (`richtung="hoch"`), ab md (Tablet, Rechner) unter «Mehr» in der Kopfzeile
 * (`richtung="runter"`). Auf und zu macht components/Nav.tsx.
 *
 * Die Einträge kommen aus lib/appMenue.ts (IM_MEHR) — dieselben, aus denen der
 * Coach seine Wege nennt (lib/appWegweiser.ts); hier steht kein eigener Name.
 * Runclubs und Admin hängen an der Rolle wie vorher im Menü: Runclubs am
 * Schalter in lib/runclubSichtbarkeit.ts, Admin am Admin-Zugang. Beide Seiten
 * prüfen das selbst noch einmal — das hier ist Anzeige, keine Absicherung.
 */

export type MehrEintrag = { href: string; label: string };

/** Was hinter «Mehr» steht — für die Liste und dafür, wann «Mehr» leuchtet. */
export function mehrEintraege(admin: boolean): MehrEintrag[] {
  return [
    ...IM_MEHR,
    ...(darfRunclubsSehen(admin) ? [{ href: "/runclubs", label: "Runclubs" }] : []),
    ...(admin ? [{ href: "/admin", label: "Admin" }] : []),
  ];
}

export default function MehrMenue({
  id,
  admin,
  aktiv,
  richtung,
  schliessen,
}: {
  id: string;
  admin: boolean;
  /** Ist dieser Eintrag die Seite, auf der man steht? */
  aktiv: (href: string) => boolean;
  /** "hoch": über der Leiste am unteren Rand. "runter": unter «Mehr» in der Kopfzeile. */
  richtung: "hoch" | "runter";
  schliessen: () => void;
}) {
  const lage =
    richtung === "hoch"
      ? // Rechtsbündig über dem Knopf, so hoch wie nötig; auf einem kleinen
        // Handy rollt die Liste in sich, statt unter die Kopfzeile zu laufen.
        "aufklappen-hoch bottom-full right-2 mb-2 max-h-[calc(100dvh-var(--leiste-hoehe)-4.75rem)]"
      : "aufklappen-runter right-0 top-full mt-2 max-h-[calc(100dvh-5rem)]";
  return (
    <div
      id={id}
      className={`absolute z-40 w-60 overflow-y-auto overscroll-contain rounded-2xl border border-surface-border bg-surface p-1.5 text-left shadow-[0_12px_36px_rgba(0,0,0,0.18)] ${lage}`}
    >
      <nav aria-label="Mehr">
        <ul>
          {mehrEintraege(admin).map((e) => {
            const hier = aktiv(e.href);
            return (
              <li key={e.href}>
                <Link
                  href={e.href}
                  aria-current={hier ? "page" : undefined}
                  // Beim Klick schliessen, nicht per Effect auf den Seitenwechsel:
                  // auf der SELBEN Seite gäbe es keinen Wechsel, und die Liste
                  // bliebe offen stehen.
                  onClick={schliessen}
                  // Tönung und Tinte wie der Chip der Vorlage — Signalrot als
                  // Schrift auf der Tönung hätte nur 4.0:1.
                  className={`flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[15px] ${
                    hier ? "bg-brand-tint font-semibold text-ink" : "text-ink hover:bg-surface-2"
                  }`}
                >
                  <NavSymbol href={e.href} className={`h-5 w-5 shrink-0 ${hier ? "text-ink" : "text-muted"}`} />
                  {e.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="mt-1 border-t border-hairline pt-1">
        <AbmeldenKnopf art="zeile" />
      </div>
    </div>
  );
}
