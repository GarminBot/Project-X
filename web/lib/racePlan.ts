/**
 * Wettkampfplan aus einem hinterlegten Streckenprofil:
 * - Abschnitt 13.5: Verpflegung entlang der Strecke
 * - Abschnitt 7.3: Pacing je Abschnitt
 *
 * DIE RANGORDNUNG IST DER KERN VON 13.5. Das Dokument sagt ausdruecklich, die
 * Topografie sei eine VERFEINERUNG der zeitbasierten Grundregel aus 13.4, kein
 * Ersatz. Deshalb entstehen die Zeitpunkte zuerst rein zeitlich (Beginn nach
 * 45-60 Min, danach alle 15-20 Min) und werden erst DANACH auf die Strecke
 * gelegt. Und wenn ein Zeitpunkt in einen Anstieg faellt, wird er VORVERLEGT,
 * nie nach hinten geschoben — sonst risse man das 15-20-Minuten-Intervall nach
 * oben auf und verletzte damit genau die Regel, die man verfeinern wollte.
 *
 * Ohne Streckenprofil passiert hier nichts: dann gilt unveraendert das reine
 * Zeitschema aus 13.4, das der Coach ohnehin kennt.
 */

import type { Streckenprofil, Streckensegment } from "./gpx";
import { gapGiltFuer, pacingFaktor, paceText, zielpaceBand } from "./gap";

/** 13.4: spaetester Beginn der Kohlenhydratzufuhr. Zu spaet anzufangen ist der haeufigste Fehler. */
export const FUELING_START_MIN = 45;
/** 13.4: Abstand danach. 20 als Obergrenze — das ist die Grenze, die nicht gerissen werden darf. */
export const FUELING_INTERVALL_MIN = 20;
/** Kleinster sinnvoller Abstand; naeher zusammen belastet den Magen ohne Zusatznutzen. */
export const FUELING_MIN_ABSTAND_MIN = 12;
/** Ab dieser Dauer lohnt sich ueberhaupt ein Verpflegungsplan (13.4). */
export const FUELING_AB_MIN = 90;

export type Verpflegungspunkt = {
  /** Zeitpunkt laut reiner Zeitregel aus 13.4, Minuten ab Start. */
  planMinute: number;
  /** Tatsaechlich empfohlener Zeitpunkt nach der topografischen Verfeinerung. */
  minute: number;
  km: number;
  lage: "essfenster" | "vorgezogen" | "im_anstieg";
  hinweis: string | null;
};

export type Abschnittspacing = {
  vonKm: number;
  bisKm: number;
  klasse: Streckensegment["klasse"];
  steigungProzent: number;
  /** null, wenn fuer diese Sportart keine steigungsbereinigte Pace gilt (Rad). */
  zielpace: string | null;
};

export type Wettkampfplan = {
  distanzKm: number;
  /** Geschaetzte Gesamtzeit in Minuten. */
  dauerMin: number;
  /** Aequivalente Pace in der Ebene, aus der die Abschnittspaces entstehen. */
  flachPace: string | null;
  abschnitte: Abschnittspacing[];
  verpflegung: Verpflegungspunkt[];
  hinweise: string[];
};

/**
 * Liest eine angestrebte Zielzeit aus der Wettkampf-Notiz.
 *
 * BEWUSST STRENG: es braucht ein Schluesselwort davor. Eine Notiz wie
 * "Start 10:00 Uhr" enthaelt ebenfalls eine Zeitangabe, ist aber die
 * Startzeit — daraus eine Zielzeit von 10 Stunden zu machen wuerde jede
 * Pace-Vorgabe und jeden Verpflegungszeitpunkt verfaelschen. Lieber keine
 * Zielzeit finden und danach fragen, als eine falsche annehmen.
 */
export function zielzeitAusNotiz(note: string | null | undefined): number | null {
  if (!note) return null;
  const m = /(?:zielzeit|ziel|sub|unter)\D{0,12}(\d{1,2}):(\d{2})(?::(\d{2}))?/i.exec(note);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const sek = m[3] ? Number(m[3]) : 0;
  if (min > 59 || sek > 59) return null;
  const gesamt = h * 60 + min + sek / 60;
  // Plausibilitaet: unter 10 Minuten ist keine Wettkampfzeit, ueber 48 Stunden
  // auch nicht.
  return gesamt >= 10 && gesamt <= 48 * 60 ? Math.round(gesamt) : null;
}

/** Ein Segment fuer eine Strecke ohne Hoehendaten: alles flach. */
function flachesSegment(distanzM: number): Streckensegment {
  return { vonM: 0, bisM: distanzM, laengeM: distanzM, hoehendiffM: 0, steigungProzent: 0, klasse: "flach" };
}

/**
 * Verteilt die Zielzeit ueber die Abschnitte und liefert die Zeitachse.
 *
 * Kern von 7.3: gleichmaessige ANSTRENGUNG, nicht gleichmaessiges Tempo. Ein
 * Anstieg braucht deshalb mehr Zeit pro Kilometer als das flache Stueck — der
 * Faktor dafuer kommt aus lib/gap.ts.
 */
function zeitachse(segmente: Streckensegment[], flachSekProKm: number) {
  let t = 0;
  return segmente.map((s) => {
    const km = s.laengeM / 1000;
    const dauerSek = km * flachSekProKm * pacingFaktor(s.steigungProzent / 100);
    const von = t;
    t += dauerSek;
    return { segment: s, vonSek: von, bisSek: t };
  });
}

/** Kilometerstand zu einem Zeitpunkt (Minuten). */
function kmBeiMinute(achse: ReturnType<typeof zeitachse>, minute: number): number {
  const sek = minute * 60;
  for (const a of achse) {
    if (sek <= a.bisSek || a === achse[achse.length - 1]) {
      const anteil = a.bisSek > a.vonSek ? Math.min(1, Math.max(0, (sek - a.vonSek) / (a.bisSek - a.vonSek))) : 0;
      return (a.segment.vonM + anteil * a.segment.laengeM) / 1000;
    }
  }
  return 0;
}

/**
 * Baut den Wettkampfplan.
 *
 * @param zielzeitMin  Angestrebte Gesamtzeit. Ohne sie gibt es keine Zeitachse
 *                     und damit keine Verpflegungszeitpunkte — dann bleibt es
 *                     bei den reinen Streckenangaben.
 */
export function baueWettkampfplan(
  profil: Streckenprofil,
  opts: { sport: string; zielzeitMin?: number | null },
): Wettkampfplan {
  const distanzKm = profil.distanzM / 1000;
  const hinweise: string[] = [];
  const segmente = profil.hatHoehen && profil.segmente.length > 0 ? profil.segmente : [flachesSegment(profil.distanzM)];

  if (profil.unsicher) {
    hinweise.push("Das Hoehenprofil ist verrauscht — die Abschnittsangaben sind grobe Richtwerte.");
  }
  if (!profil.hatHoehen) {
    hinweise.push("Ohne Hoehendaten gilt das rein zeitbasierte Verpflegungsschema (13.4).");
  }

  // Steigungsbereinigte Pace gilt nur fuers Laufen — siehe gapGiltFuer.
  const mitPacing = gapGiltFuer(opts.sport) && profil.hatHoehen;
  if (!mitPacing && profil.hatHoehen) {
    hinweise.push(
      "Fuer diese Sportart gibt es keine steigungsbereinigte Pace — am Rad steuerst du ueber die Leistung, nicht ueber das Tempo.",
    );
  }

  if (!opts.zielzeitMin || opts.zielzeitMin <= 0) {
    return {
      distanzKm: Math.round(distanzKm * 100) / 100,
      dauerMin: 0,
      flachPace: null,
      abschnitte: segmente.map((s) => ({
        vonKm: Math.round((s.vonM / 1000) * 10) / 10,
        bisKm: Math.round((s.bisM / 1000) * 10) / 10,
        klasse: s.klasse,
        steigungProzent: s.steigungProzent,
        zielpace: null,
      })),
      verpflegung: [],
      hinweise: [
        ...hinweise,
        "Ohne angestrebte Zielzeit lassen sich weder Abschnittspaces noch Verpflegungszeitpunkte berechnen — nenn mir deine Zielzeit.",
      ],
    };
  }

  // Aequivalente Flach-Pace so waehlen, dass die Summe der Abschnittszeiten
  // genau die Zielzeit ergibt. Dadurch ist das Pacing in sich konsistent: die
  // Summe der Abschnittsvorgaben IST die Zielzeit, nicht ungefaehr.
  const gewichteteKm = segmente.reduce((sum, s) => sum + (s.laengeM / 1000) * pacingFaktor(s.steigungProzent / 100), 0);
  const flachSekProKm = gewichteteKm > 0 ? (opts.zielzeitMin * 60) / gewichteteKm : 0;
  const achse = zeitachse(segmente, flachSekProKm);

  const abschnitte: Abschnittspacing[] = segmente.map((s) => ({
    vonKm: Math.round((s.vonM / 1000) * 10) / 10,
    bisKm: Math.round((s.bisM / 1000) * 10) / 10,
    klasse: s.klasse,
    steigungProzent: s.steigungProzent,
    zielpace: mitPacing ? zielpaceBand(flachSekProKm, s.steigungProzent / 100).text : null,
  }));

  // ---------------------------------------------------------------- 13.5
  const verpflegung: Verpflegungspunkt[] = [];
  if (opts.zielzeitMin >= FUELING_AB_MIN) {
    const imFenster = (km: number) =>
      profil.essFenster.some((f) => km * 1000 >= f.vonM && km * 1000 <= f.bisM);

    // Der Takt setzt auf der TATSAECHLICHEN letzten Zufuhr auf, nicht auf einem
    // starren Raster. Sonst entsteht genau der Fehler, den 13.5 verhindern
    // soll: wird ein Punkt vor einen Anstieg vorgezogen, bliebe der naechste
    // auf seinem Rasterplatz stehen — und der Abstand dazwischen risse die
    // 20-Minuten-Grenze aus 13.4 auf. Die Verfeinerung wuerde die Grundregel
    // verletzen statt sie zu schaerfen.
    let vorherige = 0;
    let plan = FUELING_START_MIN;
    for (let runde = 0; plan < opts.zielzeitMin - 5 && runde < 200; runde++) {
      let minute = plan;
      let lage: Verpflegungspunkt["lage"] = "essfenster";
      let hinweis: string | null = null;

      if (profil.hatHoehen && profil.essFenster.length > 0 && !imFenster(kmBeiMinute(achse, plan))) {
        // Rueckwaerts das naechste Ess-Fenster suchen — nie vorwaerts, siehe
        // Modulkopf. Die Untergrenze ist der Mindestabstand zur vorigen Zufuhr.
        const frueheste = Math.max(vorherige + FUELING_MIN_ABSTAND_MIN, 0);
        let gefunden: number | null = null;
        for (let m = plan; m >= frueheste; m -= 1) {
          if (imFenster(kmBeiMinute(achse, m))) {
            gefunden = m;
            break;
          }
        }
        if (gefunden !== null && gefunden < plan) {
          minute = gefunden;
          lage = "vorgezogen";
          hinweis = `vor dem Anstieg vorgezogen (statt Minute ${plan})`;
        } else if (gefunden === null) {
          lage = "im_anstieg";
          hinweis = "liegt im Anstieg — kleinere Portion, dafuer nicht auslassen";
        }
      }

      verpflegung.push({
        planMinute: plan,
        minute: Math.round(minute),
        km: Math.round(kmBeiMinute(achse, minute) * 10) / 10,
        lage,
        hinweis,
      });
      vorherige = minute;
      plan = minute + FUELING_INTERVALL_MIN;
    }
  } else {
    hinweise.push(
      `Unter ${FUELING_AB_MIN} Minuten Wettkampfdauer braucht es unterwegs keine Kohlenhydratzufuhr — Trinken reicht.`,
    );
  }

  return {
    distanzKm: Math.round(distanzKm * 100) / 100,
    dauerMin: Math.round(opts.zielzeitMin),
    flachPace: mitPacing ? `${paceText(flachSekProKm)}/km` : null,
    abschnitte,
    verpflegung,
    hinweise,
  };
}

/**
 * Rendert den Plan fuer den Coach-Kontext.
 *
 * Bewusst kompakt: nur Segmentliste und Verpflegungszeitpunkte, nie die
 * Anzeigekurve. Und immer mit dem Hinweis, dass es Richtwerte sind — 7.3
 * verlangt das ausdruecklich.
 */
export function renderWettkampfplan(name: string, datum: string, plan: Wettkampfplan, profil: Streckenprofil): string {
  const z: string[] = [];
  const hm = profil.hatHoehen ? `, ${profil.hmAuf} Hm auf / ${profil.hmAb} Hm ab (Schwelle ${profil.schwelleM} m)` : "";
  z.push(`## Streckenprofil ${name} (${datum})`);
  z.push(`${plan.distanzKm} km${hm}.`);

  if (plan.abschnitte.length > 1) {
    const teile = plan.abschnitte.map((a) => {
      const art = a.klasse === "anstieg" ? "Anstieg" : a.klasse === "abfahrt" ? "Abfahrt" : "flach";
      const steig = a.klasse === "flach" ? "" : ` ${a.steigungProzent > 0 ? "+" : ""}${a.steigungProzent}%`;
      return `${a.vonKm}-${a.bisKm} km ${art}${steig}${a.zielpace ? ` -> ${a.zielpace}` : ""}`;
    });
    z.push(`Abschnitte: ${teile.join(" | ")}`);
  }

  if (plan.verpflegung.length > 0) {
    const teile = plan.verpflegung.map((v) => {
      const marke = v.lage === "vorgezogen" ? " (vorgezogen)" : v.lage === "im_anstieg" ? " (im Anstieg)" : "";
      return `Min ${v.minute} / km ${v.km}${marke}`;
    });
    z.push(`Verpflegung (13.4-Zeitregel, an die Strecke angepasst): ${teile.join(", ")}`);
  }

  if (plan.flachPace) {
    z.push(
      `Zielzeit ${Math.floor(plan.dauerMin / 60)}:${String(plan.dauerMin % 60).padStart(2, "0")} h, entspricht ${plan.flachPace} in der Ebene. ` +
        "Die Abschnittspaces sind Richtwerte fuer gleichmaessige ANSTRENGUNG, keine exakten Vorgaben — sag sie als Spanne weiter.",
    );
  }
  for (const h of plan.hinweise) z.push(h);
  return z.join("\n");
}
