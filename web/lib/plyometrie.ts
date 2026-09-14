// R-67 / Abschnitt 8.6 — Plyometrie und Reaktivkraft.
//
// ── WARUM ALS REGEL UND NICHT ALS PROSA ─────────────────────────────────────
// Die Stufenprogression ist laut Dokument "verbindlich, verletzungspraeventiv":
// Landing -> reaktiv beidbeinig -> reaktiv einbeinig, Stufenwechsel NUR nach
// 2-4 beschwerdefreien Wochen, Einsteiger nur Stufe 1-2, Masters langsamer.
// Sehnengewebe adaptiert langsamer als Muskulatur — wer die Stufe ueberspringt,
// merkt es nicht in der Einheit, sondern Wochen spaeter an der Achillessehne.
//
// Ein Prompt, der das erklaert, ist eine Bitte. Was hier steht, ist pruefbar:
// welche Stufe der Athlet gerade traegt (aus den vergangenen Planzeilen), ob
// ein Wechsel erlaubt ist, und ob eine geplante Einheit ueber der
// Kontaktzahl ihrer Stufe liegt.
//
// ── BODENKONTAKTE UND DIE BELASTUNGSSUMME (R-20) ────────────────────────────
// R-67 verlangt, Bodenkontakte "in die Belastungssumme (R-20-Logik)"
// einzubeziehen. R-20 ist die Session-RPE-Naeherung (RPE x Dauer,
// lib/trainingLoad.ts) — eine aufgezeichnete Plyometrie-Einheit mit RPE geht
// dort bereits ein. Was hier dazukommt, ist die DOSIERUNG vorab: die
// Kontaktzahl steht im Plan, wird gegen die Stufe geprueft und ist damit die
// Groesse, an der die RPE-Angabe des Athleten spaeter haengt. Eine eigene
// Kontakt-zu-Last-Formel gibt das Dokument nicht her, und eine erfundene
// waere schlechter als die validierte RPE-Naeherung.

import type { Level } from "./framework";
import { istMasters } from "./kraftphase";

export type PlyoStufe = 1 | 2 | 3;

export const PLYO_STUFEN: Record<PlyoStufe, { name: string; inhalt: string; kontakteMax: number | null }> = {
  1: {
    name: "Landing/Absorption",
    inhalt: "beidbeinige Landungen, Sprungseil, geringe Hoehe (Einstieg, 2-4 Wochen)",
    // 8.6 nennt fuer Stufe 1 keine Kontaktzahl — dann wird auch keine geprueft.
    kontakteMax: null,
  },
  2: {
    name: "Reaktiv beidbeinig",
    inhalt: "Counter-Movement-Spruenge, niedrige Huerden",
    kontakteMax: 60, // "~40-60 Bodenkontakte/Einheit"
  },
  3: {
    name: "Reaktiv einbeinig / sportartnah",
    inhalt: "Spruenge einbeinig, Richtungswechsel",
    kontakteMax: 100, // "bis ~80-100 Kontakte/Einheit"
  },
};

/** 8.6: Stufenwechsel "nur nach beschwerdefreien 2-4 Wochen" — die Untergrenze. */
export const STUFENWECHSEL_MIN_WOCHEN = 2;
/** Masters: "Progression langsamer" — die Obergrenze derselben Spanne. */
export const STUFENWECHSEL_MIN_WOCHEN_MASTERS = 4;

/** Ein Baustein im Kraft-Slot: "10-15 Min" (R-67). */
export const PLYO_BAUSTEIN_MIN = "10-15";

export type PlyoRahmen = {
  maxStufe: PlyoStufe;
  wechselNachWochen: number;
  hinweis: string | null;
};

/**
 * Was fuer diesen Athleten erlaubt ist.
 *
 * Einsteiger: nur Stufe 1-2 (woertlich). Masters: Stufe 3 "nur bei
 * etablierter Kraftbasis" — ob die besteht, weiss die Engine nicht, deshalb
 * bleibt Stufe 3 moeglich, aber mit dem Hinweis und der langsameren
 * Progression. Eine Sperre haette den 55-jaehrigen Fussballer mit zwanzig
 * Jahren Krafttraining bevormundet.
 */
export function plyoRahmen(a: { level: Level; alter: number | null | undefined }): PlyoRahmen {
  const masters = istMasters(a.alter);
  if (a.level === "einsteiger") {
    return {
      maxStufe: 2,
      wechselNachWochen: masters ? STUFENWECHSEL_MIN_WOCHEN_MASTERS : STUFENWECHSEL_MIN_WOCHEN,
      hinweis: "Einsteiger: nur Stufe 1-2 (8.6).",
    };
  }
  return {
    maxStufe: 3,
    wechselNachWochen: masters ? STUFENWECHSEL_MIN_WOCHEN_MASTERS : STUFENWECHSEL_MIN_WOCHEN,
    hinweis: masters
      ? "Masters (>=50): Progression langsamer, Stufe 3 nur bei etablierter Kraftbasis — Sehnengewebe adaptiert langsamer als Muskulatur (8.6)."
      : null,
  };
}

/** Erkennt eine Plyometrie-Einheit am Text. */
export function istPlyoEinheit(title: string, detail?: string | null): boolean {
  return /plyo|reaktiv|sprungseil|spr(?:ue|ü)nge|counter.?movement|h(?:ue|ü|u)rden|box.?jump|drop.?jump|landing|absorption/i.test(
    `${title} ${detail ?? ""}`,
  );
}

/** "Stufe 2" aus dem Text; null, wenn keine genannt ist. */
export function plyoStufeAus(text: string): PlyoStufe | null {
  const m = /stufe\s*([123])\b/i.exec(text);
  return m ? (Number(m[1]) as PlyoStufe) : null;
}

/** "60 Bodenkontakte" / "80 Kontakte" aus dem Text; null ohne Angabe. */
export function kontakteAus(text: string): number | null {
  const m = /(\d{2,3})\s*(?:boden)?kontakte/i.exec(text);
  return m ? Number(m[1]) : null;
}

export type PlyoLage = {
  stufe: PlyoStufe;
  /** Seit wie vielen Wochen diese Stufe trainiert wird (im Fenster). */
  wochenInStufe: number;
  /** Darf die naechste Stufe kommen? */
  wechselErlaubt: boolean;
};

/**
 * Wo steht der Athlet in der Progression — abgeleitet aus dem, was in den
 * vergangenen Wochen im Plan stand.
 *
 * KEIN GESPEICHERTER ZAEHLER. Die Stufe steht ohnehin im Text jeder
 * Plyometrie-Einheit ("Stufe 2, 50 Bodenkontakte"), und der Verlauf der
 * Planzeilen bleibt erhalten (replacePlannedWorkouts ersetzt nur ab heute).
 * Ein Zaehler koennte steckenbleiben; der Verlauf nicht.
 *
 * Gezaehlt wird die HOECHSTE Stufe der letzten acht Wochen, und wie lange sie
 * schon vorkommt. "Beschwerdefrei" kann die Engine nicht wissen — die Frage
 * gehoert dem Coach, der Text sagt ihm das.
 */
export function plyoLage(
  vergangene: { date: string; title: string; detail?: string | null }[],
  heute: string,
  rahmen: PlyoRahmen,
): PlyoLage | null {
  const fensterAb = tageZurueck(heute, 56);
  const plyo = vergangene
    .filter((p) => p.date < heute && p.date >= fensterAb && istPlyoEinheit(p.title, p.detail))
    .map((p) => ({ date: p.date, stufe: plyoStufeAus(`${p.title} ${p.detail ?? ""}`) ?? (1 as PlyoStufe) }));
  if (plyo.length === 0) return null;

  const stufe = plyo.reduce((m, p) => (p.stufe > m ? p.stufe : m), 1 as PlyoStufe);
  const erste = plyo.filter((p) => p.stufe === stufe).map((p) => p.date).sort()[0];
  const tage = Math.round((Date.parse(`${heute}T00:00:00Z`) - Date.parse(`${erste}T00:00:00Z`)) / 86_400_000);
  const wochenInStufe = Math.floor(tage / 7);
  return {
    stufe,
    wochenInStufe,
    wechselErlaubt: stufe < rahmen.maxStufe && wochenInStufe >= rahmen.wechselNachWochen,
  };
}

function tageZurueck(iso: string, tage: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - tage);
  return d.toISOString().slice(0, 10);
}

/**
 * Der Block fuer den Planungs-Prompt. Leer, wenn die Sportart keinen
 * Plyometrie-Baustein traegt — das entscheidet der Aufrufer.
 */
export function plyoBlock(rahmen: PlyoRahmen, lage: PlyoLage | null): string {
  const zeilen = [
    `## Plyometrie (R-67, Abschnitt 8.6) — eigener Baustein im Kraft-Slot, ${PLYO_BAUSTEIN_MIN} Min`,
    `Stufen: 1 ${PLYO_STUFEN[1].name} (${PLYO_STUFEN[1].inhalt}) -> 2 ${PLYO_STUFEN[2].name} (${PLYO_STUFEN[2].inhalt}, bis ${PLYO_STUFEN[2].kontakteMax} Bodenkontakte) -> 3 ${PLYO_STUFEN[3].name} (${PLYO_STUFEN[3].inhalt}, bis ${PLYO_STUFEN[3].kontakteMax} Kontakte).`,
    lage
      ? `Aktuell: Stufe ${lage.stufe} seit ${lage.wochenInStufe} Woche${lage.wochenInStufe === 1 ? "" : "n"}. ` +
        (lage.wechselErlaubt
          ? `Ein Wechsel auf Stufe ${lage.stufe + 1} ist zeitlich moeglich — NUR wenn die Vorstufe beschwerdefrei war; frag das ab, nimm es nicht an.`
          : lage.stufe >= rahmen.maxStufe
            ? `Hoechste erlaubte Stufe erreicht.`
            : `Stufenwechsel erst nach ${rahmen.wechselNachWochen} beschwerdefreien Wochen — noch nicht.`)
      : `Noch keine Plyometrie im Verlauf: mit Stufe 1 beginnen.`,
    `Hoechste erlaubte Stufe: ${rahmen.maxStufe}.${rahmen.hinweis ? " " + rahmen.hinweis : ""}`,
    `Immer FRISCH platzieren (Einheitenbeginn oder eigener Tag, nie ans Ende einer harten Einheit), harte Untergruende zu Beginn meiden. Schreib Stufe UND Bodenkontakte ins detail ("Stufe 2, 50 Bodenkontakte") — die Kontakte sind die Dosierungsgroesse und werden geprueft.`,
  ];
  return zeilen.join("\n");
}
