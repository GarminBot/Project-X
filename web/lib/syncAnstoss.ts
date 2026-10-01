// Der Sync-Anstoss — die REGELN an einer Stelle: wann ein Apple-Watch-Athlet
// zur Morgenzeit "öffne kurz die Sync-App" bekommt, und mit welchem Text. Der
// Ablauf (Reservierung, Zustellung) steht in lib/syncAnstossLauf.ts, gerufen
// vom proaktiven Lauf.
//
// GEFRAGT (01.10.2026): Ein Athlet mit nur einer Apple Watch ist um 05-06 Uhr
// wach, die Morgennachricht kam zwischen 07:20 und 11:00 (Median 09:15).
// Die Morgennachricht wartet auf die Nacht — und die liegt auf seinem iPhone,
// bis die Sync-App nach dem Aufwachen lesen kann; an den Tagen mit Protokoll
// war das das Oeffnen der App. ENTSCHIEDEN (nicht neu aufrollen): Variante C —
// zur Morgenzeit ein kurzer Anstoss ohne Modell, die volle Nachricht kommt mit
// der Nacht; die Notbremse um 11:00 bleibt.
//
// NUR MIT WACH-BELEG: ein Anstoss zur Morgenzeit weckt ihn an einem Tag, an
// dem er ausschlaeft (20.09.: Nachtende 10:49). Belegt ist "wach", wenn die
// Sync-App heute nach 04:00 Daten gelesen hat (gesperrt kann sie das nicht —
// das iPhone war also entsperrt) oder wenn er heute selbst geschrieben hat.
//
// Bewusst ohne Datenbank und ohne Modell: reine Funktionen, pruefbar ohne
// Konto (tests/syncAnstoss.test.mjs).

import { zonenTeile } from "./time";

/** Art in sent_notifications — ein Anstoss je Tag. */
export const SYNC_ANSTOSS_ART = "sync-anstoss";

/** Vor dieser Ortszeit ist nichts ein Wach-Beleg — dieselbe Grenze wie der Nachtschutz. */
export const NACHT_BIS_MIN = 4 * 60;

/** So weit zurueck zaehlt, welche Geraete Schlaf geliefert haben. */
export const SCHLAF_QUELLEN_TAGE = 14;

/** Die Quelle, die die Sync-App in health_metrics schreibt (lib/healthkit/abbildung.ts). */
export const APPLE_HEALTH_QUELLE = "Apple Health";

export type WachBeleg = { art: "iphone" | "nachricht"; minuten: number };

const ART_TEXT: Record<WachBeleg["art"], string> = {
  iphone: "Sync-App hat gelesen, das iPhone war entsperrt",
  nachricht: "eigene Nachricht",
};

function hhmm(min: number): string {
  return `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/**
 * Kommt die Nacht AUSSCHLIESSLICH ueber die Sync-App? Nur dann hilft es, sie zu
 * oeffnen. Wer daneben eine Uhr mit eigener Cloud hat (Garmin, Polar …), dem
 * fehlt die Nacht aus einem anderen Grund.
 */
export function schlafNurVomIphone(p: { syncAppGekoppelt: boolean; schlafQuellen: readonly string[] }): boolean {
  return p.syncAppGekoppelt && p.schlafQuellen.length === 1 && p.schlafQuellen[0] === APPLE_HEALTH_QUELLE;
}

/**
 * Der frueheste Beleg von heute, dass er wach ist — oder null.
 *
 * `letzteLieferung` ist die JUENGSTE Lieferung der Sync-App mit Daten
 * (connections.meta.letzteLieferung). Liegt sie heute nach 04:00, war das
 * iPhone heute entsperrt; frueher am Tag kann es nur ebenfalls so gewesen sein.
 */
export function wachBeleg(p: {
  heuteIso: string;
  zeitzone: string | null | undefined;
  letzteLieferung?: Date | string | null;
  eigeneNachrichten?: readonly (Date | string)[] | null;
}): WachBeleg | null {
  const heute = (wann: Date | string | null | undefined): number | null => {
    if (wann == null) return null;
    const ms = typeof wann === "string" ? Date.parse(wann) : wann.getTime();
    if (!Number.isFinite(ms)) return null;
    const z = zonenTeile(ms, p.zeitzone);
    return z.iso === p.heuteIso && z.minuten >= NACHT_BIS_MIN ? z.minuten : null;
  };
  const kandidaten: WachBeleg[] = [];
  const lieferung = heute(p.letzteLieferung);
  if (lieferung != null) kandidaten.push({ art: "iphone", minuten: lieferung });
  for (const n of p.eigeneNachrichten ?? []) {
    const m = heute(n);
    if (m != null) kandidaten.push({ art: "nachricht", minuten: m });
  }
  if (kandidaten.length === 0) return null;
  return kandidaten.reduce((a, b) => (b.minuten < a.minuten ? b : a));
}

export type AnstossLage = { faellig: boolean; grund: string };

/**
 * Ist der Anstoss jetzt dran? Vorausgesetzt ist, dass die Nacht NUR ueber die
 * Sync-App kommt (schlafNurVomIphone) — das prueft der Ablauf vorher.
 */
export function anstossLage(p: {
  jetztMin: number;
  /** Morgenzeit, sonst die frueheste Stunde fuer die Morgennachricht — in Minuten. */
  untergrenzeMin: number;
  /** Heutiger Schlafwert, wie ihn die Aufwach-Pruefung sieht. */
  schlafHeute: number | null;
  /** Hat die Aufwach-Pruefung die Morgennachricht freigegeben? */
  morgennachrichtBereit: boolean;
  /** Ist das Morgenfenster zu? */
  fensterZu: boolean;
  beleg: WachBeleg | null;
}): AnstossLage {
  if (p.morgennachrichtBereit) return { faellig: false, grund: "Die Morgennachricht selbst ist dran — kein Anstoss nötig." };
  if (p.fensterZu) return { faellig: false, grund: "Morgenfenster ist zu." };
  if (p.schlafHeute != null) return { faellig: false, grund: "Die Nacht ist schon beim Server — die Morgennachricht wartet aus einem anderen Grund." };
  if (p.jetztMin < p.untergrenzeMin) return { faellig: false, grund: `Noch vor der Morgenzeit (${hhmm(p.untergrenzeMin)}).` };
  if (!p.beleg) {
    return {
      faellig: false,
      grund: "Die Nacht fehlt, aber er ist nicht nachweislich wach (Sync-App hat heute nichts gelesen, keine eigene Nachricht) — kein Anstoss, er schläft womöglich.",
    };
  }
  return { faellig: true, grund: `Nacht fehlt, wach seit ${hhmm(p.beleg.minuten)} (${ART_TEXT[p.beleg.art]}).` };
}

/**
 * Der Text — fest, ohne Modell. "Die Sync-App" statt eines Namens: bis zum
 * Update heisst sie auf manchen iPhones noch "AI-Coach Sync", danach
 * "Sniixx Sync".
 */
export function anstossText(vorname: string | null): string {
  return `Guten Morgen${vorname ? `, ${vorname}` : ""}! Deine Nacht ist noch auf deinem iPhone und noch nicht bei mir. Öffne kurz die Sync-App, dann schicke ich dir gleich deine Morgennachricht.`;
}
