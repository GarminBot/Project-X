/**
 * Baut aus dem, was die Datenbank ohnehin haelt, die Tagesachse des
 * Dashboards: Bloecke, Stille und Fenster.
 *
 * NICHTS WIRD ERFUNDEN. Eine geplante Einheit hat in diesem Projekt KEINE
 * Startzeit, nur einen Tagesabschnitt (am/pm/ganztags). Sie bekommt deshalb
 * einen unscharfen Block, der gestrichelt gezeichnet und "vormittags" statt
 * "09:00" beschriftet wird. Eine erfundene Uhrzeit waere die bequemere und
 * die falsche Loesung.
 */

import type { AchsenBlock, AchsenStille } from "@/components/dashboard/TagesAchse";
import { dauerText } from "@/components/dashboard/TagesAchse";

/**
 * Liest die Uhrzeit aus einem Zeitstempel, OHNE Zeitzonen umzurechnen.
 *
 * Strava liefert start_date_local ("2026-08-27T18:03:11Z" — das Z ist dort
 * bedeutungslos, die Zeit ist bereits lokal), Garmin startTimeLocal
 * ("2026-08-27 18:03:11"). Beide meinen die Uhr am Ort des Athleten. Wer das
 * durch new Date() schickt, verschiebt eine Einheit um zwei Stunden.
 */
export function stundeAusZeitstempel(wert: string | null | undefined): number | null {
  if (!wert) return null;
  const m = /\d{4}-\d{2}-\d{2}[T ](\d{2}):(\d{2})/.exec(wert);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return null;
  return h + min / 60;
}

/** "18:30" oder "18:30:00" zu Dezimalstunden. */
export function stundeAusUhrzeit(wert: string | null | undefined): number | null {
  if (!wert) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(wert.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h + min / 60;
}

/** Mittelpunkt des Tagesabschnitts — nur fuer die POSITION, nie als Uhrzeit. */
const SLOT_MITTE: Record<string, number> = { am: 9, pm: 18, ganztags: 13 };

export type AchsenEingabe = {
  /** Aktivitaeten von HEUTE, mit Startzeit soweit vorhanden. */
  aktivitaeten: { title: string; startedAt?: string | null; durationMin: number; type?: string }[];
  /** Geplante Einheiten von heute. */
  geplant: { title: string; detail?: string; slot?: string | null; durationMin?: number | null }[];
  /** Termine von heute aus verbundenen Kalendern. */
  termine: {
    title: string | null;
    startTime: string | null;
    endTime: string | null;
    allDay: boolean;
    busy: boolean;
  }[];
  /** Uhrzeit jetzt, in Dezimalstunden Ortszeit. */
  jetzt: number;
  /**
   * Ende der Nacht laut Geraet, in Dezimalstunden ORTSZEIT.
   *
   * Bewusst nicht der rohe Zeitstempel: sleep_end_at ist ein timestamp, und
   * die Uhrzeit daraus in UTC zu lesen verschoebe das Nachtende in der Schweiz
   * um ein bis zwei Stunden. Die Umrechnung gehoert dorthin, wo die Zeitzone
   * des Athleten bekannt ist.
   */
  nachtBisStd?: number | null;
};

export type Achse = {
  von: number;
  bis: number;
  jetzt: number | null;
  bloecke: AchsenBlock[];
  stille: AchsenStille[];
  nachtBis: number | null;
  /** Ein Satz, der den Tag zusammenfasst — fuer Vorleser und als Fallback. */
  zusammenfassung: string;
};

export function baueAchse(e: AchsenEingabe): Achse {
  const bloecke: AchsenBlock[] = [];

  // ── Absolvierte Einheiten ──────────────────────────────────────────────
  // Ohne Startzeit gibt es keinen Block: die Einheit taucht dann in der
  // Belegzeile und in den letzten Aktivitaeten auf, aber nicht an einer
  // Uhrzeit, die niemand kennt.
  for (const a of e.aktivitaeten) {
    const start = stundeAusZeitstempel(a.startedAt);
    if (start == null) continue;
    const dauer = Math.max(5, a.durationMin) / 60;
    bloecke.push({
      art: "gemacht",
      von: start,
      bis: Math.min(24, start + dauer),
      titel: a.title,
      detail: a.type ?? null,
    });
  }

  // ── Geplante Einheiten ─────────────────────────────────────────────────
  for (const p of e.geplant) {
    const dauerMin = p.durationMin ?? 0;
    if (dauerMin <= 0) continue; // Ruhetag ist kein Block
    const mitte = SLOT_MITTE[p.slot ?? "ganztags"] ?? 13;
    const dauer = dauerMin / 60;
    const start = Math.max(0, mitte - dauer / 2);
    bloecke.push({
      art: "geplant",
      von: start,
      bis: Math.min(24, start + dauer),
      titel: p.title,
      detail: p.detail || null,
      unscharf: true,
    });
  }

  // ── Termine ────────────────────────────────────────────────────────────
  // Ganztaegige Termine bekommen keinen Block: sie wuerden die ganze Achse
  // schraffieren und damit alles andere unlesbar machen.
  for (const t of e.termine) {
    if (t.allDay || !t.busy) continue;
    const von = stundeAusUhrzeit(t.startTime);
    const bis = stundeAusUhrzeit(t.endTime);
    if (von == null || bis == null || bis <= von) continue;
    bloecke.push({
      art: "belegt",
      von,
      bis,
      // Ohne Titel-Freigabe steht hier bewusst nur, DASS die Zeit belegt ist.
      titel: t.title?.trim() || "Belegt",
    });
  }

  // ── Fenster ────────────────────────────────────────────────────────────
  // Standard 06 bis 22 wie im Entwurf, aber es weicht, wenn echte Daten
  // ausserhalb liegen: eine Einheit um 05:30 darf nicht abgeschnitten werden.
  const alleZeiten = [
    ...bloecke.flatMap((b) => [b.von, b.bis]),
    e.jetzt,
    ...(e.nachtBisStd != null ? [e.nachtBisStd] : []),
  ];
  const von = Math.max(0, Math.min(6, ...alleZeiten.map((z) => Math.floor(z))));
  const bis = Math.min(24, Math.max(22, ...alleZeiten.map((z) => Math.ceil(z))));

  // ── Stille ─────────────────────────────────────────────────────────────
  // Nur in der VERGANGENHEIT: was nach jetzt kommt, ist nicht ruhig, es ist
  // offen. Und nur ab einer Stunde — kuerzere Pausen sind keine Aussage.
  const belegt = bloecke
    .filter((b) => !b.unscharf && b.von < e.jetzt)
    .map((b) => ({ von: b.von, bis: Math.min(b.bis, e.jetzt) }))
    .sort((a, b) => a.von - b.von);

  const verschmolzen: { von: number; bis: number }[] = [];
  for (const b of belegt) {
    const letzt = verschmolzen[verschmolzen.length - 1];
    if (letzt && b.von <= letzt.bis) letzt.bis = Math.max(letzt.bis, b.bis);
    else verschmolzen.push({ ...b });
  }

  const luecken: { von: number; bis: number }[] = [];
  let cursor = von;
  for (const b of verschmolzen) {
    if (b.von > cursor) luecken.push({ von: cursor, bis: b.von });
    cursor = Math.max(cursor, b.bis);
  }
  if (e.jetzt > cursor) luecken.push({ von: cursor, bis: e.jetzt });

  // Hoechstens zwei, sonst zerfranst die Achse. Die laengsten gewinnen, und
  // die Auswahl ist sichtbar: was wegfaellt, war kuerzer als das Gezeigte.
  const stille: AchsenStille[] = luecken
    .filter((l) => l.bis - l.von >= 1)
    .sort((a, b) => b.bis - b.von - (a.bis - a.von))
    .slice(0, 2)
    .sort((a, b) => a.von - b.von)
    .map((l) => ({ von: l.von, bis: l.bis, label: `${dauerText((l.bis - l.von) * 60)} ruhig` }));

  const nachtRoh = e.nachtBisStd ?? null;
  const nachtBis = nachtRoh != null && nachtRoh > von && nachtRoh < bis ? nachtRoh : null;

  return { von, bis, jetzt: e.jetzt >= von && e.jetzt <= bis ? e.jetzt : null, bloecke, stille, nachtBis, zusammenfassung: fasseZusammen(bloecke, stille) };
}

function fasseZusammen(bloecke: AchsenBlock[], stille: AchsenStille[]): string {
  const gemacht = bloecke.filter((b) => b.art === "gemacht").length;
  const geplant = bloecke.filter((b) => b.art === "geplant").length;
  const belegt = bloecke.filter((b) => b.art === "belegt").length;
  const teile: string[] = [];
  if (gemacht) teile.push(gemacht === 1 ? "eine Einheit absolviert" : `${gemacht} Einheiten absolviert`);
  if (geplant) teile.push(geplant === 1 ? "eine geplant" : `${geplant} geplant`);
  if (belegt) teile.push(belegt === 1 ? "ein Termin im Kalender" : `${belegt} Termine im Kalender`);
  if (stille.length) teile.push(`${stille.map((s) => s.label).join(" und ")}`);
  return teile.length ? `Heute: ${teile.join(", ")}.` : "Heute ist bisher nichts eingetragen.";
}
