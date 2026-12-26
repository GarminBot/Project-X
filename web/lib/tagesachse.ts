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
import { sportName } from "@/lib/einheitBildDaten";
import { dauerText, tageszeitWort, uhrzeit } from "@/lib/zeitformat";
import { startzeitAusSpalte } from "@/lib/planStartzeit";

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
  // "24:00" ist das erlaubte ENDE eines Blocks ("Schicht bis Mitternacht",
  // manage_day_blocks laesst es zu). Ohne diese Zeile fiel der Block auf der
  // Achse still weg, waehrend er im Coach-Kontext als belegt stand.
  if (h === 24 && min === 0) return 24;
  if (h > 23 || min > 59) return null;
  return h + min / 60;
}

/** Mittelpunkt des Tagesabschnitts — nur fuer die POSITION, nie als Uhrzeit. */
const SLOT_MITTE: Record<string, number> = { am: 9, pm: 18, ganztags: 13 };

/**
 * Was ein Block beim Anklicken zeigt — fertige Zeilen, keine Rohdaten. Die
 * Achse selbst rechnet nichts nach; wer den Block baut, kennt die Quelle und
 * formuliert dort ("Ø Puls 132 bpm", "Ort: Praxis Meier").
 */
export type BlockInfo = {
  id?: string;
  zeilen?: string[];
  /** Ein Link ins Detail (Aktivitaet, Plan). */
  link?: { href: string; text: string } | null;
  /** Womit eine Garmin-Einheit aufgezeichnet wurde (lib/garminNennung.ts) — die Karte und das Protokoll nennen es. */
  nennung?: string | null;
  /** Vom Athleten selbst eingetragen — darf hier geloescht werden. */
  loeschbar?: boolean;
  /**
   * Bei einem wiederkehrenden eigenen Block: die Regel dahinter. "Von der
   * Achse nehmen" setzt dann nur eine Ausnahme fuer diesen Tag — die Regel
   * (und ihre anderen Ausnahmen) bleibt. Ohne das loeschte ein Klick, der
   * nach "heute nicht" aussieht, die ganze Wochenregel.
   */
  regelId?: string | null;
  datum?: string;
};

export type AchsenEingabe = {
  /** Aktivitaeten von HEUTE, mit Startzeit soweit vorhanden. */
  aktivitaeten: ({ title: string; startedAt?: string | null; durationMin: number; type?: string } & BlockInfo)[];
  /** Geplante Einheiten von heute. */
  geplant: ({
    title: string;
    detail?: string;
    slot?: string | null;
    durationMin?: number | null;
    /**
     * Aufgeloeste Startzeit "HH:MM" aus ladePlanSicht — gesetzt oder aus dem
     * Freitext gelesen. null heisst: nur der Tagesabschnitt steht fest.
     */
    startTime?: string | null;
    /**
     * Der Athlet hat die Einheit ausdruecklich als ausgefallen markiert
     * ('mark' in lib/planEditTool.ts). Sie bleibt auf der Achse stehen, wird
     * aber NICHT nach vorn geschoben: was ausfaellt, steht nicht mehr an.
     */
    ausgefallen?: boolean;
  } & BlockInfo)[];
  /** Termine von heute aus verbundenen Kalendern — und die eigenen Zeitangaben. */
  termine: ({
    title: string | null;
    startTime: string | null;
    endTime: string | null;
    allDay: boolean;
    busy: boolean;
    /** "kalender" (fremder Anbieter) oder "eigen" (vom Athleten ueber den Coach). */
    quelle?: "kalender" | "eigen";
    /**
     * Dieser Termin IST ein Wettkampf aus dem Programm (races, ueber
     * source_event_id an den Kalendertermin gebunden — oder gleicher Tag und
     * gleicher Name). Er wird dann wie der Wettkampf gezeigt, nicht als
     * "belegt": ein Match, das im Plan steht, ist keine fremde Verpflichtung,
     * sondern die Belastung des Tages.
     */
    wettkampf?: { name: string; prio?: string | null; abgesagt?: boolean } | null;
  } & BlockInfo)[];
  /**
   * Feste Einheiten von heute MIT Uhrzeit (sessionTyp "fix": Vereinstraining,
   * Match) — auch die bereits absolvierten. Ein Kalendertermin, den so eine
   * Einheit zeitlich abdeckt, ist dieselbe Verabredung und bekommt keinen
   * zweiten Block. Bewusst NUR fix-Einheiten: ein normales Training zur Zeit
   * eines Termins ist ein echter Konflikt, und der soll sichtbar bleiben.
   */
  festeEinheiten?: { startTime?: string | null; durationMin?: number | null }[];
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
  /** Schlafdauer der Nacht in Stunden (health_metrics.sleep_hours) — fuer die Beschriftung des Nachtblocks. */
  nachtDauerStd?: number | null;
  /** Wer die Nacht gemessen hat, wenn es Garmin war — das Protokoll nennt es in der Zeile. */
  nachtNennung?: string | null;
};

export type Achse = {
  von: number;
  bis: number;
  jetzt: number | null;
  bloecke: AchsenBlock[];
  stille: AchsenStille[];
  /**
   * Ende der Nacht im Fenster. Die Nacht ist die VIERTE Art von Zeit auf der
   * Achse: sie wird als Block vom linken Rand bis hierhin gezeichnet, nicht
   * nur als Text darueber — "Nacht bis 09:07" ueber einem leeren Band las
   * sich, als haette der Tag um 06:00 begonnen.
   */
  nachtBis: number | null;
  /** Schlafdauer in Stunden, nur wenn nachtBis gesetzt ist. */
  nachtDauerStd: number | null;
  /** Garmin als Quelle der Nacht, nur wenn nachtBis gesetzt ist. */
  nachtNennung?: string | null;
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
      detail: a.type ? sportName(a.type) : null,
      id: a.id,
      quelle: "aktivitaet",
      nennung: a.nennung ?? null,
      info: a.zeilen,
      link: a.link ?? null,
    });
  }

  // ── Geplante Einheiten ─────────────────────────────────────────────────
  //
  // ZWEI EINHEITEN OHNE UHRZEIT IM SELBEN ABSCHNITT liegen sonst exakt
  // uebereinander: beide werden mittig im Tagesabschnitt gesetzt, und die
  // obere verdeckt die untere vollstaendig. Genau der Doppeltag-Fall (8.4),
  // wenn kein am/pm gesetzt ist. Sie werden deshalb nebeneinander gelegt —
  // die Reihenfolge bleibt, nur der Startpunkt rueckt.
  const ohneZeit = new Map<string, number>();
  for (const p of e.geplant) {
    if (startzeitAusSpalte(p.startTime) != null) continue;
    if ((p.durationMin ?? 0) <= 0) continue;
    const k = p.slot ?? "ganztags";
    ohneZeit.set(k, (ohneZeit.get(k) ?? 0) + 1);
  }
  const versatzZaehler = new Map<string, number>();
  /** Je Tagesabschnitt die noch offenen unscharfen Bloecke samt echter Dauer. */
  const offeneNachSlot = new Map<string, { block: AchsenBlock; dauer: number }[]>();

  for (const p of e.geplant) {
    const dauerMin = p.durationMin ?? 0;
    if (dauerMin <= 0) continue; // Ruhetag ist kein Block
    const dauer = dauerMin / 60;

    // MIT Startzeit steht die Einheit an ihrer Stunde und ist scharf. OHNE
    // wird der Tagesabschnitt mittig gesetzt und der Block gestrichelt — er
    // behauptet dann nichts ueber den Zeitpunkt.
    const genau = startzeitAusSpalte(p.startTime);
    // Die Zeit selbst wird NIE gekappt — nur die gezeichnete Laenge endet am
    // Tagesrand. Sonst nennt die Schlagzeile "23:30", waehrend die Spalte
    // "23:45" sagt.
    const slot = p.slot ?? "ganztags";
    // Bei mehreren unscharfen Bloecken desselben Abschnitts wird die Gruppe um
    // ihre Mitte verteilt: der erste links, der zweite rechts davon.
    let start: number;
    if (genau != null) {
      start = genau;
    } else {
      const anzahl = ohneZeit.get(slot) ?? 1;
      const i = versatzZaehler.get(slot) ?? 0;
      versatzZaehler.set(slot, i + 1);
      const abstand = dauer + 0.25;
      const mitte = (SLOT_MITTE[slot] ?? 13) + (i - (anzahl - 1) / 2) * abstand;
      start = Math.max(0, mitte - dauer / 2);
    }

    const block: AchsenBlock = {
      art: "geplant",
      von: start,
      bis: Math.min(24, start + dauer),
      titel: p.title,
      detail: p.detail || null,
      unscharf: genau == null,
      // Das Wort kommt aus dem PLAN, nicht aus der Stelle: ein unscharfer
      // Block wird unten womoeglich verschoben, und dann stuende sonst
      // "nachmittags" an einer Einheit, die fuer den Morgen geplant ist.
      tageszeit: genau == null ? tageszeitWort(SLOT_MITTE[slot] ?? 13) : undefined,
      id: p.id,
      quelle: "plan",
      info: p.zeilen,
      link: p.link ?? null,
    };
    bloecke.push(block);
    // Was noch aussteht, wird gleich nach vorn geschoben — gruppenweise, und
    // die ECHTE Dauer muss dafuer erhalten bleiben (bis ist oben schon am
    // Tagesrand gekappt).
    if (genau == null && !p.ausgefallen) {
      const g = offeneNachSlot.get(slot) ?? [];
      g.push({ block, dauer });
      offeneNachSlot.set(slot, g);
    }
  }

  // ── Was noch aussteht, steht nicht in der Vergangenheit ─────────────────
  //
  // Ein unscharfer Block sagt NICHTS ueber den Zeitpunkt: seine Lage ist die
  // Mitte des Tagesabschnitts, also eine reine Zeichenentscheidung. Am
  // 20.09.2026 gemeldet — der Feldtest stand um 13:40 noch offen und lag
  // trotzdem links von "jetzt", als waere er vorbei.
  //
  // GRUPPENWEISE, nicht je Block: zwei Einheiten desselben Abschnitts liegen
  // oben nebeneinander (Doppeltag, 8.4). Jede einzeln auf `jetzt` zu setzen
  // legte sie wieder uebereinander — genau der Fehler vom 04.09.2026.
  //
  // NICHT verschoben werden scharfe Bloecke: "war fuer 12:00 geplant" ist
  // eine Aussage ueber den Plan, keine Zeichenentscheidung. Und nicht die
  // ausgefallenen: die stehen nicht mehr an.
  //
  // Bleibt der Block dabei ueber dem Tagesrand haengen, wird er kurz gezeichnet
  // statt verschoben zu werden — der Tag ist dann fast vorbei, und das ist die
  // ehrlichere Aussage.
  for (const gruppe of offeneNachSlot.values()) {
    const frueheste = Math.min(...gruppe.map((g) => g.block.von));
    const schub = e.jetzt - frueheste;
    if (schub <= 0) continue;
    for (const { block, dauer } of gruppe) {
      block.von = Math.min(24, block.von + schub);
      block.bis = Math.min(24, block.von + dauer);
    }
  }

  // ── Termine ────────────────────────────────────────────────────────────
  // Ganztaegige Termine bekommen keinen Block: sie wuerden die ganze Achse
  // schraffieren und damit alles andere unlesbar machen.
  //
  // Und EIN Block je Verabredung: das Fussballspiel stand als Kalendertermin
  // (belegt, 20:00-22:00) UND als Fix-Einheit des Plans (20:00, 90 Min)
  // uebereinander. Was eine feste Einheit zeitlich abdeckt, ist dieselbe
  // Sache — der Termin faellt weg, das Training bleibt. Ein Wettkampf aus dem
  // Programm ohne Einheit dazu wird selbst als Training gezeigt, nicht als
  // fremde Belegung.
  const feste = (e.festeEinheiten ?? [])
    .map((f) => {
      const start = startzeitAusSpalte(f.startTime);
      const dauer = (f.durationMin ?? 0) / 60;
      return start != null && dauer > 0 ? { von: start, bis: start + dauer } : null;
    })
    .filter((f): f is { von: number; bis: number } => f != null);
  const ueberlappt = (a: { von: number; bis: number }, von: number, bis: number) => a.von < bis && a.bis > von;

  for (const t of e.termine) {
    if (t.allDay || !t.busy) continue;
    const von = stundeAusUhrzeit(t.startTime);
    const bis = stundeAusUhrzeit(t.endTime);
    if (von == null || bis == null || bis <= von) continue;

    const durchFeste = feste.some((f) => ueberlappt(f, von, bis));
    // Fuer einen Wettkampf zaehlt jeder scharfe Trainingsblock: die geplante
    // Einheit dazu ODER die Aufzeichnung der Uhr. Ein unscharfer Block hat
    // eine gesetzte, keine bekannte Position und deckt nichts.
    const durchTraining =
      t.wettkampf != null && bloecke.some((b) => (b.art === "geplant" || b.art === "gemacht") && !b.unscharf && ueberlappt(b, von, bis));
    if (durchFeste || durchTraining) continue;

    if (t.wettkampf) {
      // Ein ABGESAGTER Wettkampf verschwindet nicht, er wird gekennzeichnet —
      // dieselbe Regel wie im Wochenband und in der Terminliste. Ohne sie
      // stuende der Kalendertermin des Vereins weiter als "belegt" da, obwohl
      // der Athlet ausdruecklich gesagt hat, dass das Spiel ausfaellt.
      const ab = t.wettkampf.abgesagt === true;
      bloecke.push({
        art: "geplant",
        von,
        bis,
        titel: t.wettkampf.name,
        abgesagt: ab,
        detail: ab
          ? null
          : t.wettkampf.prio
            ? `Wettkampf, Prio ${t.wettkampf.prio}`
            : "Wettkampf",
        id: t.id,
        quelle: t.quelle ?? "kalender",
        info: t.zeilen,
        link: t.link ?? null,
      });
      continue;
    }

    bloecke.push({
      art: "belegt",
      von,
      bis,
      // Ohne Titel-Freigabe steht hier bewusst nur, DASS die Zeit belegt ist.
      titel: t.title?.trim() || "Belegt",
      id: t.id,
      quelle: t.quelle ?? "kalender",
      info: t.zeilen,
      link: t.link ?? null,
      loeschbar: t.loeschbar === true,
      regelId: t.regelId ?? null,
      datum: t.datum,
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
  //
  // UNSCHARFE BLOECKE ZAEHLEN MIT. Sie waren hier ausgeschlossen, weil ihre
  // Uhrzeit nicht feststeht — die Folge war aber schlimmer als die Unschaerfe:
  // ueber einem Vormittag mit geplantem Longrun stand "7 Std ruhig", und die
  // Beschriftung lag mitten auf dem Block. Der Zeitraum ist nicht ruhig, er
  // ist verplant; nur die Stunde steht nicht fest.
  const belegt = bloecke
    .filter((b) => b.von < e.jetzt)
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
    // Auf ganze Stunden gerundet, und das ist keine Ungenauigkeit, sondern
    // die passende Aufloesung: die Stille ist die Luecke zwischen zwei
    // Bloecken, "6 Std 30 Min ruhig" behauptet eine Minutengenauigkeit, die
    // hier nichts bedeutet. Ausserdem passt die kurze Form neben die Bloecke —
    // die lange stiess auf der Achse in den Nachbarn.
    .map((l) => {
      const std = Math.round(l.bis - l.von);
      return { von: l.von, bis: l.bis, label: std >= 1 ? `${std} Std ruhig` : `${Math.round((l.bis - l.von) * 60)} Min ruhig` };
    });

  const nachtRoh = e.nachtBisStd ?? null;
  const nachtBis = nachtRoh != null && nachtRoh > von && nachtRoh < bis ? nachtRoh : null;
  const nachtDauerStd =
    nachtBis != null && e.nachtDauerStd != null && Number.isFinite(e.nachtDauerStd) && e.nachtDauerStd > 0 ? e.nachtDauerStd : null;

  return {
    von,
    bis,
    jetzt: e.jetzt >= von && e.jetzt <= bis ? e.jetzt : null,
    bloecke,
    stille,
    nachtBis,
    nachtDauerStd,
    nachtNennung: nachtBis != null ? (e.nachtNennung ?? null) : null,
    zusammenfassung: fasseZusammen(bloecke, stille, nachtBis, nachtDauerStd),
  };
}

function fasseZusammen(bloecke: AchsenBlock[], stille: AchsenStille[], nachtBis: number | null, nachtDauerStd: number | null): string {
  const gemacht = bloecke.filter((b) => b.art === "gemacht").length;
  const geplant = bloecke.filter((b) => b.art === "geplant").length;
  const belegt = bloecke.filter((b) => b.art === "belegt").length;
  const teile: string[] = [];
  if (nachtBis != null) teile.push(`Nacht bis ${uhrzeit(nachtBis)}${nachtDauerStd != null ? ` (${dauerText(nachtDauerStd * 60)})` : ""}`);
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
   heute Platz. "Freies Fenster ab 17 Uhr." Das Fenster ist eine gerechnete
   Groesse — die laengste freie Strecke zwischen jetzt und der naechsten
   geplanten Einheit, an den Kalenderterminen vorbei.

   Der Ton ist Teil der Aussage: die Akzentfarbe heisst "du hast Platz".
   Ein "kein Fenster" in der Akzentfarbe zu setzen waere eine Luege in der
   Farbe. Bis zum 25.09.2026 hiess der Kopf "Gruenes Fenster" — mit
   Signalrot als Akzent haette dort ein rotes "Gruenes" gestanden.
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
 * belegten, bereits absolvierten und fest terminierten Bloecken vorbei.
 *
 * Eine GEPLANTE Einheit sperrt nur, wenn sie eine Uhrzeit hat: um 19:30 ist
 * das Vereinstraining, dort ist nichts frei. Eine Einheit OHNE Uhrzeit ist
 * gerade das, wofuer das Fenster gesucht wird — sie sperrt sich nicht selbst.
 * (Gefunden am 20.09.2026: steht die offene Einheit ohne Zeit da, reicht das
 * Fenster bis Tagesende — und lief damit quer ueber das Vereinstraining.)
 */
export function freiesFenster(bloecke: AchsenBlock[], ab: number, bisSpaetestens: number): Fenster | null {
  const sperren = bloecke
    .filter((b) => b.art === "belegt" || b.art === "gemacht" || (b.art === "geplant" && !b.unscharf))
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

/**
 * Was heute gilt — alles, was die Schlagzeile ausser der Achse braucht.
 *
 * Bewusst FERTIGE Urteile, keine Rohdaten: die Ueberlastung wird in
 * lib/overload.ts gerechnet, das Gate in lib/gating.ts, der Taper in
 * lib/framework.ts. Diese Funktion entscheidet nur, WELCHES davon die
 * Schlagzeile traegt — sie rechnet nichts nach.
 */
/**
 * Zaehlt eine Planzeile von heute als noch offen (Tageslage.offeneZeilen)?
 *
 * Nicht "gemacht", "ruhetag" oder "trotzdem trainiert" (comparePlanToActual,
 * lib/plan.ts). Bis zum 01.12.2026 zaehlte das Dashboard alles ausser
 * "gemacht" als offen — eine Ruhetag-Zeile (auch die des Standardplans) war
 * damit eine offene Zeile ohne Dauer, und die Schlagzeile sagte am Ruhetag
 * "Heute steht noch etwas an im Plan, ohne feste Dauer".
 */
export function zaehltAlsOffen(outcome: string | null | undefined): boolean {
  return outcome !== "gemacht" && outcome !== "ruhetag" && outcome !== "trotzdem trainiert";
}

export type Tageslage = {
  /** Fuer heute ist ausdruecklich Ruhe geplant. */
  ruhetag: boolean;
  /**
   * Alles, was fuer heute geplant war, ist absolviert.
   *
   * Kommt aus comparePlanToActual (lib/plan.ts) — derselben Zuordnung, die
   * den Rueckblick auf /plan speist. KEINE zweite Rechnung: genau davor
   * warnen die Waechter-Tests dieses Projekts.
   */
  erledigt: boolean;
  /** Was absolviert wurde, fuer den Text. */
  erledigtTitel?: string | null;
  /** An einem Ruhetag wurde trainiert — das interessanteste Muster (5.4). */
  trotzdemTrainiert?: boolean;
  /** Heute ist Wettkampf. */
  wettkampf?: { name: string; prio?: string | null; abgesagt?: boolean } | null;
  /** Urteil aus lib/overload.ts. */
  ueberlastung?: {
    level: "ok" | "beobachten" | "reduzieren";
    nfor?: boolean;
    grund?: string | null;
    /** Der letzte Tag, bis zu dem die Lastpruefung Umfang herausgenommen hat («Mi 30.12.»); null = am Plan ist nichts geaendert. */
    wenigerBis?: string | null;
  } | null;
  /** Taper laeuft (lib/framework.ts raceStatus). */
  taper?: { rennen: string; tageBis: number } | null;
  /** Trainingslager laeuft (lib/zyklus.ts lagerLage). */
  lager?: { tag: number; von: number } | null;
  /** Weder Geraet noch Aktivitaet noch Messwert — es gibt schlicht nichts. */
  ohneDaten?: boolean;
  /**
   * Wieviele Planzeilen fuer heute noch offen sind.
   *
   * Nicht dasselbe wie die Zahl der Bloecke: eine Zeile ohne Dauerangabe
   * erzeugt keinen Block (lib/tagesachse.ts ueberspringt sie), steht aber
   * sehr wohl im Plan. Ohne diese Zahl sagte die Schlagzeile "Nichts
   * geplant", waehrend /plan die Einheit zeigte.
   */
  offeneZeilen?: number;
  /**
   * Der Athlet hat den GANZEN Tag als belegt eingetragen ("am Freitag bin ich
   * weg", manage_day_blocks mit allDay). Ein solcher Block hat keine Uhrzeit
   * und damit keinen Platz auf der Achse — ohne diese Angabe rechnete das
   * Urteil trotzdem ein Fenster aus und bot ein Training an.
   */
  ganztagsBelegt?: string | null;
  /** Fuer heute gibt es ueberhaupt keine Planzeile — nicht dasselbe wie Ruhe. */
  keinPlan?: boolean;
};

/**
 * Die Schlagzeile des Dashboards.
 *
 * RANGFOLGE: Fakt vor Prognose, Sicherheit vor Angebot. Ab Rang 2 wird
 * `fenster` konsequent auf null gesetzt — ein gruenes Angebot darf nicht
 * neben einem Wettkampf, einer Reduktions-Empfehlung oder einem erledigten
 * Tag stehen.
 *
 * DER ANLASS FUER DIE RANGFOLGE (gemeldet, 01.09.2026): wenn alles gemacht
 * war, stand dort "Kein freies Fenster mehr heute." — eine Aussage ueber
 * fehlende Gelegenheit an einem Tag, an dem nichts mehr aussteht.
 */
export function bestimmeUrteil(achse: Achse, lage: Tageslage | boolean): Urteil {
  // Rueckwaertskompatibel: frueher nahm die Funktion nur ein Ruhetag-Boolean.
  const l: Tageslage = typeof lage === "boolean" ? { ruhetag: lage, erledigt: false } : lage;

  const jetzt = achse.jetzt ?? achse.von;
  const geplant = achse.bloecke.filter((b) => b.art === "geplant").sort((a, b) => a.von - b.von)[0] ?? null;
  const gemacht = achse.bloecke.filter((b) => b.art === "gemacht").sort((a, b) => a.von - b.von);
  const ohne = (u: Omit<Urteil, "fenster">): Urteil => ({ ...u, fenster: null });

  // ── 1. WAS GERADE PASSIERT ──────────────────────────────────────────────
  // Beobachtete Gegenwart schlaegt jede Ableitung.
  const laeuft = achse.bloecke.find((b) => b.art === "gemacht" && !b.unscharf && b.von <= jetzt && b.bis > jetzt);
  if (laeuft) return ohne({ kopf: `${laeuft.titel} läuft`, rest: `seit ${uhrzeit(laeuft.von)}.`, ton: "brand" });

  // ── 2. WETTKAMPF ────────────────────────────────────────────────────────
  // Der Tag gehoert dem Rennen. Ein Trainingsfenster daneben waere falsch.
  if (l.wettkampf) {
    return ohne({
      kopf: "Wettkampf heute",
      rest: l.wettkampf.prio ? `${l.wettkampf.name} (Prio ${l.wettkampf.prio}).` : `${l.wettkampf.name}.`,
      ton: "brand",
    });
  }

  // ── 3. SICHERHEIT VOR ANGEBOT ───────────────────────────────────────────
  // Ein freies Fenster neben "reduzieren" waere ein Widerspruch in der Farbe.
  if (l.ueberlastung && (l.ueberlastung.level === "reduzieren" || l.ueberlastung.nfor)) {
    return ohne({
      // Bis zum 25.12.2026 stand hier «Heute zurückschrauben», und die Lastpruefung sagte daneben, die
      // harte Einheit bleibe. Jetzt die Lage, und sobald der Plan geaendert ist, was sich geaendert hat (R-128).
      kopf: l.ueberlastung.nfor ? "Entlastungswoche nötig" : l.ueberlastung.wenigerBis ? `Weniger Umfang bis ${l.ueberlastung.wenigerBis}` : "Deine Last ist gerade hoch",
      rest: kurz(l.ueberlastung.grund) ?? "Deine Werte zeigen mehr Last, als du gerade wegsteckst.",
      ton: "ink",
    });
  }

  // ── 4. WAS SCHON ERLEDIGT IST ───────────────────────────────────────────
  if (l.trotzdemTrainiert) {
    return ohne({
      kopf: "Ruhetag, trotzdem trainiert",
      rest: l.erledigtTitel ? `${l.erledigtTitel}.` : "",
      ton: "ink",
    });
  }
  if (l.erledigt) {
    const letzte = gemacht[gemacht.length - 1];
    return ohne({
      kopf: "Alles gemacht heute",
      rest:
        gemacht.length > 1
          ? `${gemacht.length} Einheiten, zuletzt ${uhrzeit(letzte.von)}.`
          : // Titel UND Zeit aus derselben Zeile — sonst stand der Titel der
            // Morgeneinheit neben der Uhrzeit der Abendeinheit.
            letzte
            ? `${letzte.titel} seit ${uhrzeit(letzte.von)}.`
            : // Ohne Startzeit gibt es keinen Block. Die Tatsache bleibt
              // trotzdem wahr — nur der Nebensatz entfaellt.
              `${l.erledigtTitel ?? "Erledigt"}.`,
      ton: "brand",
    });
  }

  // ── 5. DER RAHMEN, IN DEM DER TAG STEHT ─────────────────────────────────
  // Nur wenn nichts mehr aussteht — sonst gewinnt das Fenster weiter unten.
  if (!geplant && !(l.offeneZeilen ?? 0)) {
    if (l.lager) {
      return ohne({ kopf: "Trainingslager", rest: `Tag ${l.lager.tag} von ${l.lager.von}.`, ton: "brand" });
    }
    if (gemacht.length > 0) {
      const letzte = gemacht[gemacht.length - 1];
      return ohne({ kopf: `${letzte.titel} erledigt`, rest: `seit ${uhrzeit(letzte.von)}.`, ton: "brand" });
    }
    if (l.taper) {
      return ohne({
        kopf: "Taper läuft",
        rest: l.taper.tageBis === 1 ? `morgen ${l.taper.rennen}.` : `noch ${l.taper.tageBis} Tage bis ${l.taper.rennen}.`,
        ton: "brand",
      });
    }
    if (l.ruhetag && !l.keinPlan) return ohne({ kopf: "Ruhetag", rest: "", ton: "brand" });
    if (l.ohneDaten) {
      return ohne({ kopf: "Noch keine Daten", rest: "verbinde dein Gerät, dann plane ich mit.", ton: "ink" });
    }
    return ohne({ kopf: "Nichts geplant", rest: "für heute.", ton: "ink" });
  }

  if (!geplant) {
    // Es gibt offene Planzeilen, aber keine mit Dauer — also kein Block, ueber
    // den sich ein Fenster rechnen liesse.
    return ohne({ kopf: "Heute steht noch etwas an", rest: "im Plan, ohne feste Dauer.", ton: "ink" });
  }

  // ── 5b. DIE EINHEIT IST VORBEI ──────────────────────────────────────────
  //
  // Ein Fussballtraining um 19:30, um 23 Uhr aufgerufen: "Kein freies Fenster
  // vor 19:30" ist dann formal richtig und trotzdem Unsinn — der Zeitpunkt
  // liegt hinter uns. Ohne Aufzeichnung wissen wir nicht, ob es stattfand;
  // die Schlagzeile sagt deshalb, was feststeht, und nicht mehr.
  if (geplant.bis <= jetzt) {
    return ohne({
      kopf: geplant.titel,
      rest: geplant.unscharf ? "stand für heute an." : `war für ${uhrzeit(geplant.von)} geplant.`,
      ton: "ink",
    });
  }

  // ── 5c. DER GANZE TAG IST BELEGT ────────────────────────────────────────
  // Der Athlet hat es selbst gesagt. Ein Fenster zu rechnen hiesse, seine
  // Angabe zu ueberstimmen — die Einheit bleibt im Plan, aber die Schlagzeile
  // bietet nichts an, was er nicht hat.
  if (l.ganztagsBelegt) {
    return ohne({ kopf: "Heute belegt", rest: `${l.ganztagsBelegt}, ganztägig.`, ton: "ink" });
  }

  // ── 5d. WAS NOCH AUSSTEHT, HAT SEINE ZEIT SCHON ─────────────────────────
  //
  // Der gemeldete Fall (03.09.2026): Lauf am Morgen gemacht, abends das
  // Vereinstraining um 19:30 — und die Schlagzeile bot "Gruenes Fenster ab
  // 13 Uhr" an. Ein Fenster ist Platz fuer etwas, das noch keinen Platz hat.
  // Ist schon trainiert UND steht bei allem, was noch aussteht, die Uhrzeit
  // fest, gibt es nichts zu legen: die Schlagzeile sagt dann, was erledigt
  // ist und was noch kommt. Ohne absolvierte Einheit bleibt das Fenster der
  // Normalfall — freie Zeit vor dem Vereinstraining ist eine Aussage.
  const offenOhneZeit = achse.bloecke.some((b) => b.art === "geplant" && b.unscharf);
  if (gemacht.length > 0 && !offenOhneZeit) {
    const letzte = gemacht[gemacht.length - 1];
    return ohne({
      kopf: `${letzte.titel} erledigt`,
      rest: `${tagesabschnitt(geplant.von)} ${geplant.titel}, ${uhrzeit(geplant.von)}.`,
      ton: "brand",
    });
  }

  // ── 6. DAS FENSTER ──────────────────────────────────────────────────────
  // Eine Einheit ohne feste Uhrzeit gibt kein Ziel vor — dann zaehlt der
  // ganze Rest des Tages als moeglicher Zeitraum.
  const ziel = geplant.unscharf ? achse.bis : geplant.von;
  const roh = freiesFenster(achse.bloecke, jetzt, ziel);

  if (!roh) {
    return ohne({
      kopf: "Kein freies Fenster",
      rest: geplant.unscharf ? "mehr heute." : `vor ${uhrzeit(geplant.von)}.`,
      ton: "ink",
    });
  }

  const beginn = rundeBeginn(roh.von, roh.bis);
  const fenster = { von: beginn, bis: roh.bis };
  // "jetzt" heisst: das Fenster steht bereits offen, nicht erst in einer
  // Viertelstunde.
  const offen = beginn <= jetzt + 1 / 60;
  return {
    kopf: "Freies Fenster",
    rest: offen ? `bis ${uhrzeit(fenster.bis)}.` : `ab ${zeitWort(beginn)}.`,
    ton: "brand",
    fenster,
  };
}

/** "heute Abend noch …" — der Tagesabschnitt einer Uhrzeit, wie man ihn sagt. */
function tagesabschnitt(stunde: number): string {
  if (stunde < 11) return "heute Morgen noch";
  if (stunde < 14) return "heute Mittag noch";
  if (stunde < 17.5) return "heute Nachmittag noch";
  return "heute Abend noch";
}

/** Der erste Satz des Grundes — die Schlagzeile traegt keinen Absatz. */
function kurz(text: string | null | undefined): string | null {
  if (!text) return null;
  // Erster Satz, davon der erste Halbsatz: eine Schlagzeile traegt EINE Aussage. Zwei Gruende auf
  // einmal liefen ueber drei Zeilen; der zweite steht in der Nachricht zur Planaenderung. «Der Lauf
  // vom 20.12. hatte …» ist kein Satzende.
  const satz = text.split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ«])/)[0].trim();
  const halb = satz.split(/\s+(?:und|sowie|—)\s+|;\s*/)[0].trim();
  const s = halb.length >= 20 ? halb : satz;
  const mitPunkt = /[.!?…]$/.test(s) ? s : `${s}.`;
  return mitPunkt.length > 72 ? mitPunkt.slice(0, 69).replace(/\s+\S*$/, "") + "…" : mitPunkt;
}
