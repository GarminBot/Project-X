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
import { dauerText, uhrzeit } from "@/components/dashboard/TagesAchse";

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
  // Die Stille beginnt NACH der Nacht. Schlaf ist keine ruhige Stunde, in der
  // man haette trainieren koennen — ohne diese Grenze stand "3 Std ruhig"
  // ueber einer Zeit, in der der Athlet geschlafen hat.
  let cursor = Math.max(von, e.nachtBisStd ?? von);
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

/* ══════════════════════════════════════════════════════════════════════════
   DAS URTEIL
   ═══════════════════════════════════════════════════════════════════════════

   Die Schlagzeile des Entwurfs ist NICHT der Trainingstitel, sondern die
   Antwort auf die Frage, mit der jemand das Dashboard oeffnet: wann habe ich
   heute Platz. "Gruenes Fenster ab 17 Uhr." Das Fenster ist eine gerechnete
   Groesse — die laengste freie Strecke zwischen jetzt und der naechsten
   geplanten Einheit, an den Kalenderterminen vorbei.

   Der Ton ist Teil der Aussage: gruen heisst "du hast Platz". Ein "kein
   Fenster" gruen zu setzen waere eine Luege in der Farbe.
   ══════════════════════════════════════════════════════════════════════════ */

export type Fenster = { von: number; bis: number };

export type Urteil = {
  /** Der hervorgehobene Teil der Schlagzeile. */
  kopf: string;
  /** Der Rest, inklusive Punkt. Leer, wenn der Kopf allein steht. */
  rest: string;
  /** brand = du hast Platz. ink = neutral bis eng. */
  ton: "brand" | "ink";
  /** Das freie Fenster — die Achse tont genau diese Strecke ein. */
  fenster: Fenster | null;
};

/** Kuerzeste freie Strecke, die fuer ein Training ueberhaupt reicht. */
const MIN_FENSTER_STD = 0.75;

/**
 * "17 Uhr" statt "16:42": ein Fensterbeginn wird auf die naechste halbe
 * Stunde aufgerundet — aber nur, wenn danach noch genug Zeit bleibt.
 */
function rundeBeginn(von: number, bis: number): number {
  const auf = Math.ceil(von * 2 - 1e-9) / 2;
  return bis - auf >= MIN_FENSTER_STD ? auf : von;
}

function zeitWort(std: number): string {
  const h = Math.floor(std);
  const m = Math.round((std - h) * 60);
  return m === 0 ? `${h} Uhr` : `${uhrzeit(std)} Uhr`;
}

/**
 * Die laengste freie Strecke zwischen `ab` und `bisSpaetestens`, an allen
 * belegten und bereits absolvierten Bloecken vorbei.
 */
export function freiesFenster(bloecke: AchsenBlock[], ab: number, bisSpaetestens: number): Fenster | null {
  const sperren = bloecke
    .filter((b) => b.art === "belegt" || b.art === "gemacht")
    .map((b) => ({ von: b.von, bis: b.bis }))
    .sort((a, b) => a.von - b.von);

  const luecken: Fenster[] = [];
  let cursor = ab;
  for (const s of sperren) {
    if (s.bis <= cursor) continue;
    if (s.von >= bisSpaetestens) break;
    if (s.von > cursor) luecken.push({ von: cursor, bis: Math.min(s.von, bisSpaetestens) });
    cursor = Math.max(cursor, s.bis);
    if (cursor >= bisSpaetestens) break;
  }
  if (cursor < bisSpaetestens) luecken.push({ von: cursor, bis: bisSpaetestens });

  const beste = luecken
    .filter((l) => l.bis - l.von >= MIN_FENSTER_STD)
    .sort((a, b) => b.bis - b.von - (a.bis - a.von))[0];
  return beste ?? null;
}

export function bestimmeUrteil(achse: Achse, ruhetag: boolean): Urteil {
  const jetzt = achse.jetzt ?? achse.von;
  const geplant = achse.bloecke.filter((b) => b.art === "geplant").sort((a, b) => a.von - b.von)[0] ?? null;
  const gemacht = achse.bloecke.filter((b) => b.art === "gemacht").sort((a, b) => a.von - b.von);

  // Laeuft gerade etwas? Dann ist das die Antwort, nicht das naechste Fenster.
  const laeuft = achse.bloecke.find((b) => !b.unscharf && b.von <= jetzt && b.bis > jetzt && b.art !== "belegt");
  if (laeuft) {
    return { kopf: `${laeuft.titel} läuft`, rest: `seit ${uhrzeit(laeuft.von)}.`, ton: "brand", fenster: null };
  }

  if (!geplant) {
    if (gemacht.length > 0) {
      const letzte = gemacht[gemacht.length - 1];
      return { kopf: `${letzte.titel} erledigt`, rest: `seit ${uhrzeit(letzte.von)}.`, ton: "brand", fenster: null };
    }
    if (ruhetag) return { kopf: "Ruhetag", rest: "", ton: "brand", fenster: null };
    return { kopf: "Nichts geplant", rest: "für heute.", ton: "ink", fenster: null };
  }

  // Eine Einheit ohne feste Uhrzeit gibt kein Ziel vor — dann zaehlt der
  // ganze Rest des Tages als moeglicher Zeitraum.
  const ziel = geplant.unscharf ? achse.bis : geplant.von;
  const roh = freiesFenster(achse.bloecke, jetzt, ziel);

  if (!roh) {
    return {
      kopf: "Kein freies Fenster",
      rest: geplant.unscharf ? "mehr heute." : `vor ${uhrzeit(geplant.von)}.`,
      ton: "ink",
      fenster: null,
    };
  }

  const beginn = rundeBeginn(roh.von, roh.bis);
  const fenster = { von: beginn, bis: roh.bis };
  // "jetzt" heisst: das Fenster steht bereits offen, nicht erst in einer
  // Viertelstunde.
  const offen = beginn <= jetzt + 1 / 60;
  return {
    kopf: "Grünes Fenster",
    rest: offen ? `bis ${uhrzeit(fenster.bis)}.` : `ab ${zeitWort(beginn)}.`,
    ton: "brand",
    fenster,
  };
}
