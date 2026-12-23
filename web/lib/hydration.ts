/**
 * Abschnitt 14.2.1 / R-45 — Taeglicher Fluessigkeitsbedarf.
 *
 * Das Dokument sagt zu dieser Formel zwei Dinge, die den ganzen Aufbau hier
 * bestimmen:
 *
 * 1. "Kein einzelnes Goldstandard wie bei Kalorien" — die Schweissrate
 *    unterscheidet sich zwischen zwei Personen unter gleichen Bedingungen um
 *    den Faktor 2-3. Deshalb IMMER eine Spanne, nie eine Einzelzahl, und der
 *    ausdrueckliche Vorrang einer individuellen Schweissratenmessung
 *    (Gewicht vorher/nachher) vor jedem hier gerechneten Richtwert.
 *
 * 2. "Reiner Datenabruf/-abgleich, gehoert in die deterministische
 *    Backend-Pipeline, nicht in eine Claude-Berechnung." Deshalb ist dieses
 *    Modul reine Arithmetik; das Modell bekommt nur den fertigen Satz.
 *
 * Die drei Bausteine STAPELN sich (nicht "der hoechste gewinnt"), aber
 * Baustein 2 und 3 werden nach den TATSAECHLICHEN Bedingungen skaliert, nicht
 * nach der Tageshoechsttemperatur — genau der Fehler, den das Dokument
 * benennt: weder ein klimatisierter Buerojob noch ein schattiges Waldtraining
 * bekommen den vollen Hitzezuschlag, nur weil irgendwo am Tag 38 Grad
 * gemessen wurden.
 */

import type { GarminActivityDetail } from "@/db/schema";
import { anbieterFetch } from "./anbieterFetch";
import { wetterDerEinheit } from "./wetterPlausibel";

/** Baustein 1, EFSA-Richtwert fuer sedentaere Erwachsene. */
export const BASIS_ML_PRO_KG = { min: 30, max: 35 } as const;

/** Ab dieser Temperatur greift der Hitzezuschlag (Baustein 2) ueberhaupt. */
export const HITZE_AB_GRAD = 30;

/**
 * Wie lange der Athlet tatsaechlich in der Hitze war.
 *
 * "unbekannt" ist der Normalfall: die App misst keine Aufenthaltsdauer im
 * Freien. Sie wird dann wie "teilweise" behandelt UND das wird im Text
 * gesagt — eine stille Annahme waere hier besonders schaedlich, weil der
 * Unterschied zwischen den Stufen bis zu 850 ml betraegt.
 */
export type Hitzeexposition = "keine" | "teilweise" | "voll" | "unbekannt";

/** Baustein 2, gestaffelt nach Expositionsdauer (14.2.1). */
const HITZE_STUFEN: Record<Exclude<Hitzeexposition, "keine">, { min: number; max: number; label: string }> = {
  voll: { min: 500, max: 1000, label: "ueber 4 h in der Hitze" },
  teilweise: { min: 150, max: 350, label: "1-2 h in der Hitze" },
  unbekannt: { min: 150, max: 350, label: "1-2 h angenommen" },
};

/**
 * Baustein 3, gestaffelt nach der Bedingung ZUM TRAININGSZEITPUNKT.
 *
 * Werte je Stunde. Das Dokument gibt sie fuer "moderate" bzw. bei der
 * obersten Stufe "intensive" Belastung an; die Intensitaet geht hier bewusst
 * NICHT zusaetzlich ein — die Spannen sind mit +-20-30 % ohnehin breiter als
 * der Effekt, den eine weitere Multiplikation vortaeuschen wuerde.
 */
const TRAINING_STUFEN = [
  { bisGrad: 25, min: 500, max: 750, label: "kuehl bis moderat" },
  { bisGrad: 32, min: 750, max: 1250, label: "warm" },
  { bisGrad: Infinity, min: 1500, max: 2500, label: "heiss" },
] as const;

/**
 * Ab dieser relativen Luftfeuchte wird der Trainingszuschlag angehoben.
 *
 * Das Dokument verlangt, die Feuchte zu beruecksichtigen ("trockene 38 Grad
 * sind physiologisch etwas anderes als schwuele 38 Grad"), nennt aber keine
 * Zahl. Schwelle und Aufschlag sind deshalb ausdruecklich UNSERE
 * Operationalisierung, nicht aus dem Dokument uebernommen — der Aufschlag
 * bleibt bewusst klein gegenueber der Stufenbreite selbst.
 */
export const FEUCHTE_SCHWELLE_PCT = 70;
export const FEUCHTE_AUFSCHLAG = 0.2;
/** Unter dieser Temperatur ist hohe Feuchte fuer die Schweissrate unerheblich. */
const FEUCHTE_AB_GRAD = 20;

export type Trainingsbedingung = {
  tempC: number | null;
  feuchtePct: number | null;
  /**
   * Woher die Werte stammen. Steht im Ausgabetext, weil "Garmin hat 31 Grad
   * gemessen" eine andere Aussagekraft hat als "die Wetterstation der
   * naechsten Stadt meldete 31 Grad" (bekannte Grenze in 14.2.1: Mikroklima).
   */
  quelle: "session" | "wetterdienst" | "unbekannt";
  indoor: boolean;
};

export type Spanne = { minMl: number; maxMl: number };

const runde50 = (ml: number) => Math.round(ml / 50) * 50;

/** Baustein 1. */
export function basisBedarf(gewichtKg: number): Spanne {
  return {
    minMl: runde50(gewichtKg * BASIS_ML_PRO_KG.min),
    maxMl: runde50(gewichtKg * BASIS_ML_PRO_KG.max),
  };
}

/** Baustein 2 — greift nur oberhalb von 30 Grad und nur anteilig. */
export function hitzeZuschlag(maxTempC: number | null, exposition: Hitzeexposition): (Spanne & { label: string }) | null {
  if (maxTempC == null || maxTempC <= HITZE_AB_GRAD) return null;
  if (exposition === "keine") return null;
  const stufe = HITZE_STUFEN[exposition];
  return { minMl: stufe.min, maxMl: stufe.max, label: stufe.label };
}

/** Baustein 3 — nach der Bedingung der einzelnen Einheit. */
export function trainingsZuschlag(
  dauerMin: number,
  bed: Trainingsbedingung,
): (Spanne & { label: string; stunden: number }) | null {
  if (dauerMin <= 0) return null;
  const stunden = Math.round((dauerMin / 60) * 100) / 100;

  // Ohne gemessene Temperatur (Indoor, kein Wetterabgleich) faellt es auf die
  // unterste Stufe zurueck — das ist der im Dokument vorgesehene Fallback und
  // die konservative Richtung: lieber zu wenig empfehlen als jemandem in einer
  // klimatisierten Halle 2 l/h anzuraten.
  const temp = bed.indoor || bed.tempC == null ? 20 : bed.tempC;
  const stufe = TRAINING_STUFEN.find((s) => temp < s.bisGrad) ?? TRAINING_STUFEN[TRAINING_STUFEN.length - 1];

  const schwuel =
    !bed.indoor && bed.feuchtePct != null && bed.feuchtePct >= FEUCHTE_SCHWELLE_PCT && temp >= FEUCHTE_AB_GRAD;
  const faktor = schwuel ? 1 + FEUCHTE_AUFSCHLAG : 1;

  return {
    minMl: runde50(stufe.min * stunden * faktor),
    maxMl: runde50(stufe.max * stunden * faktor),
    label: schwuel ? `${stufe.label}, schwuel` : stufe.label,
    stunden,
  };
}

/**
 * Wie viel des Schweissverlusts nach der Einheit noch offen ist.
 *
 * DER FEHLER, DEN DAS BEHEBT: bis zum 03.09.2026 gab renderRehydration den
 * VOLLEN Schweissverlust als "nachtrinken" aus. Fuer eine 115-km-Radfahrt
 * (4.85 h bei 26 Grad) stand damit woertlich "3650-6050 ml nachtrinken" im
 * Post-Training-Prompt, fuer 6 h bei 33 Grad waeren es 15 Liter gewesen. Das
 * ist doppelt falsch: der Schweissverlust ist ein Baustein des TAGESbedarfs
 * (14.2.1 Punkt 3), und der Athlet hat waehrend der Einheit bereits getrunken.
 * Abschnitt 14.2 warnt ausdruecklich davor — "Zu viel Trinken relativ zum
 * tatsaechlichen Verlust ist ein reales Risiko (Hyponatriaemie) — die App
 * sollte nicht pauschal 'mehr trinken' empfehlen".
 *
 * Offen bleibt nur das DEFIZIT: was nicht schon unterwegs getrunken wurde.
 * ACSM nennt 0.4-0.8 l/h als realistische Aufnahme waehrend der Belastung,
 * unsere Schweissraten-Stufen liegen bei 0.5-2.5 l/h — je heisser, desto
 * groesser die Luecke. 20-40 % ist die konservative Mitte davon und
 * ausdruecklich UNSERE Operationalisierung, keine Zahl aus dem Dokument.
 */
const DEFIZIT_ANTEIL = { min: 0.2, max: 0.4 } as const;

/**
 * Nachgetrunken wird MEHR als das Defizit — ein Teil geht als Urin verloren.
 * 125-150 % ist der etablierte Bereich; wir nehmen die untere Kante, weil
 * unser Defizit selbst schon geschaetzt ist und sich zwei Aufschlaege sonst
 * multiplizieren.
 */
const NACHHOL_FAKTOR = 1.25;

/**
 * Die harte Schranke, und der eigentliche Schutz.
 *
 * Der Magen entleert hoechstens rund 1 l/h (15-20 ml/min), und das nur bei
 * gefuelltem Magen. Was darueber hinaus empfohlen wird, kann der Koerper gar
 * nicht aufnehmen — es erhoeht nur das Hyponatriaemie-Risiko. 800 ml/h ueber
 * ein Erholungsfenster von 4 Stunden ist die konservative Auslegung davon.
 *
 * Die Grenze steht bewusst im CODE und nicht im Prompt: eine Zahl, die dem
 * Athleten schaden kann, darf nicht davon abhaengen, ob das Modell eine Regel
 * befolgt.
 */
export const MAX_NACHHOL_ML_PRO_STUNDE = 800;
export const NACHHOL_FENSTER_STUNDEN = 4;
const MAX_NACHHOL_ML = MAX_NACHHOL_ML_PRO_STUNDE * NACHHOL_FENSTER_STUNDEN;

/** Ab dieser Nachholmenge lohnt der Hinweis auf Natrium (14.2). */
const NATRIUM_AB_ML = 1000;

/** Ab dieser Dauer ist Wiegen die bessere Grundlage als jede Schaetzung. */
const WIEGEN_AB_MIN = 120;

export type Nachholbedarf = Spanne & { gedeckelt: boolean; schweissMinMl: number; schweissMaxMl: number; label: string };

/**
 * Was nach der Einheit noch zu trinken ist — NICHT der Schweissverlust.
 *
 * Getrennt von renderRehydration, damit die Zahl testbar ist, ohne den Text
 * zu parsen.
 */
export function nachholBedarf(dauerMin: number, bed: Trainingsbedingung): Nachholbedarf | null {
  const z = trainingsZuschlag(dauerMin, bed);
  if (!z) return null;
  const roh = {
    min: z.minMl * DEFIZIT_ANTEIL.min * NACHHOL_FAKTOR,
    max: z.maxMl * DEFIZIT_ANTEIL.max * NACHHOL_FAKTOR,
  };
  const gedeckelt = roh.max > MAX_NACHHOL_ML;
  return {
    minMl: runde50(Math.min(roh.min, MAX_NACHHOL_ML)),
    maxMl: runde50(Math.min(roh.max, MAX_NACHHOL_ML)),
    gedeckelt,
    schweissMinMl: z.minMl,
    schweissMaxMl: z.maxMl,
    label: z.label,
  };
}

/**
 * Die Rehydrations-Zeile fuer den Post-Training-Bericht (5.12).
 *
 * Ausdruecklich fuer DIE ABGESCHLOSSENE EINHEIT, nicht aus einem pauschalen
 * Tageswert — das ist der Punkt, an dem 5.12 die Regel verschaerft.
 */
export function renderRehydration(dauerMin: number, bed: Trainingsbedingung): string | null {
  const n = nachholBedarf(dauerMin, bed);
  if (!n) return null;
  const woher =
    bed.quelle === "session"
      ? `${bed.tempC} Grad bei der Einheit`
      : bed.quelle === "wetterdienst"
        ? `${bed.tempC} Grad laut Wetterdienst`
        : bed.indoor
          ? "drinnen, keine Wetterdaten"
          : "keine Wetterdaten — unterste Stufe angenommen";

  const teile = [
    `Rehydration fuer diese Einheit: ${n.minMl}-${n.maxMl} ml ueber die naechsten ${NACHHOL_FENSTER_STUNDEN} Stunden verteilt`,
    `(${woher}, ${n.label}, geschaetzter Schweissverlust ${n.schweissMinMl}-${n.schweissMaxMl} ml, davon ist der Grossteil unterwegs schon getrunken).`,
  ];
  if (n.gedeckelt) {
    teile.push(
      `Gedeckelt auf ${MAX_NACHHOL_ML_PRO_STUNDE} ml/h — mehr nimmt der Koerper nicht auf, und zu viel auf einmal ist gefaehrlich (Hyponatriaemie).`,
    );
  }
  if (n.maxMl >= NATRIUM_AB_ML) teile.push("Bei dieser Menge gehoert Natrium dazu, nicht nur Wasser.");
  if (dauerMin >= WIEGEN_AB_MIN) {
    teile.push("Genauer waere Wiegen vor und nach der Einheit: 1 kg Verlust entspricht rund 1 l Defizit.");
  }
  teile.push("Spanne, keine Zielvorgabe. NIE mehr empfehlen als hier steht.");
  return teile.join(" ");
}

export type TagesBedarf = Spanne & { zeilen: string[] };

/**
 * Der komplette Tagesbedarf aus allen drei Bausteinen.
 *
 * Ohne Koerpergewicht gibt es KEINE Zahl — Baustein 1 ist gewichtsabhaengig,
 * und ein geratenes Gewicht wuerde den ganzen Rest verschieben. Dieselbe
 * Regel wie beim TDEE (6.5).
 */
export function tagesFluessigkeit(p: {
  gewichtKg: number | null;
  maxTempC: number | null;
  exposition?: Hitzeexposition;
  sessions?: { dauerMin: number; bedingung: Trainingsbedingung }[];
}): TagesBedarf | null {
  if (p.gewichtKg == null || p.gewichtKg < 25 || p.gewichtKg > 250) return null;

  const basis = basisBedarf(p.gewichtKg);
  const zeilen = [`Basis ${basis.minMl}-${basis.maxMl} ml (${BASIS_ML_PRO_KG.min}-${BASIS_ML_PRO_KG.max} ml/kg)`];
  let min = basis.minMl;
  let max = basis.maxMl;

  const hitze = hitzeZuschlag(p.maxTempC, p.exposition ?? "unbekannt");
  if (hitze) {
    min += hitze.minMl;
    max += hitze.maxMl;
    zeilen.push(`Hitze +${hitze.minMl}-${hitze.maxMl} ml (${p.maxTempC} Grad, ${hitze.label})`);
  }

  for (const s of p.sessions ?? []) {
    const z = trainingsZuschlag(s.dauerMin, s.bedingung);
    if (!z) continue;
    min += z.minMl;
    max += z.maxMl;
    zeilen.push(`Training +${z.minMl}-${z.maxMl} ml (${z.stunden} h, ${z.label})`);
  }

  return { minMl: runde50(min), maxMl: runde50(max), zeilen };
}

/**
 * Woher die Bedingungen einer Einheit kommen — in dieser Reihenfolge.
 *
 * 1. Garmins eigenes Wetterfeld der Aktivitaet. Das ist genau das, was 14.2.1
 *    fordert (Bedingungen am Ort und im Zeitfenster der Session), liegt beim
 *    Post-Training-Bericht ohnehin schon vor und kostet KEINEN zusaetzlichen
 *    Abruf. Es traegt Wind und Luftfeuchte, kommt also aus Garmins
 *    Wetterdienst und nicht vom Handgelenk-Sensor — den das Dokument
 *    ausdruecklich als durch Koerperwaerme verfaelscht verwirft.
 * 2. Der Wetterdienst fuer den Wohnort zur Startstunde der Einheit.
 *    Aktivitaeten tragen KEINE Koordinaten in diesem Datenmodell (bewusst:
 *    Streckendaten werden nicht gespeichert), deshalb der Wohnort — die im
 *    Dokument benannte Grenze (Wetterstation bildet die Gegend ab, nicht das
 *    Mikroklima) gilt hier verschaerft.
 * 3. Sonst: unbekannt, und der Trainingszuschlag faellt auf die unterste
 *    Stufe zurueck.
 */
export async function bedingungFuerSession(p: {
  detail?: GarminActivityDetail | null;
  datum: string;
  city?: string | null;
  indoor?: boolean;
}): Promise<Trainingsbedingung> {
  const indoor = p.indoor ?? false;

  // Ueber lib/wetterPlausibel.ts: alte Zeilen des inoffiziellen Garmin-Wegs tragen
  // Fahrenheit (23.12.2026). Bleibt nichts Glaubhaftes, fragt der Weg darunter
  // den Wetterdienst.
  const w = indoor ? null : wetterDerEinheit({ date: p.datum, garminDetail: p.detail });
  if (w && typeof w.tempC === "number") {
    return {
      tempC: Math.round(w.tempC),
      feuchtePct: w.feuchte != null ? Math.round(w.feuchte) : null,
      quelle: "session",
      indoor: false,
    };
  }

  if (indoor) return { tempC: null, feuchtePct: null, quelle: "unbekannt", indoor: true };

  const startStunde = stundeAus(p.detail?.startZeit);
  const abgerufen = await wetterZurStunde(p.city ?? null, p.datum, startStunde);
  if (abgerufen) return { ...abgerufen, quelle: "wetterdienst", indoor: false };

  return { tempC: null, feuchtePct: null, quelle: "unbekannt", indoor: false };
}

function stundeAus(startZeit: string | undefined): number | null {
  if (!startZeit) return null;
  const m = /T(\d{2}):/.exec(startZeit);
  if (m) return Number(m[1]);
  const d = new Date(startZeit);
  return Number.isFinite(d.getTime()) ? d.getUTCHours() : null;
}

/**
 * Temperatur und Luftfeuchte fuer einen bestimmten Tag und eine bestimmte
 * Stunde.
 *
 * Bewusst der forecast-Endpunkt mit `past_days` statt des Archivs: das Archiv
 * hinkt mehrere Tage hinterher, und der Post-Training-Bericht laeuft Minuten
 * bis Stunden nach der Einheit — dort haette das Archiv fuer den relevanten
 * Tag noch gar nichts.
 *
 * Ohne Stundenangabe wird der Tagesmittelwert genommen, nicht das Maximum —
 * das Maximum ist genau der Wert, den 14.2.1 ausdruecklich verwirft.
 */
async function wetterZurStunde(
  city: string | null,
  datum: string,
  stunde: number | null,
): Promise<{ tempC: number; feuchtePct: number | null } | null> {
  if (!city) return null;
  const tageZurueck = Math.ceil((Date.now() - Date.parse(`${datum}T12:00:00Z`)) / 86_400_000);
  if (!Number.isFinite(tageZurueck) || tageZurueck < 0 || tageZurueck > 90) return null;

  try {
    const geo = await anbieterFetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=de`,
      { next: { revalidate: 86_400 } },
    );
    if (!geo.ok) return null;
    const gd = await geo.json();
    const hit = gd.results?.[0];
    if (!hit) return null;

    const res = await anbieterFetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}` +
        `&hourly=temperature_2m,relative_humidity_2m&past_days=${Math.max(1, tageZurueck)}&forecast_days=1&timezone=auto`,
      { next: { revalidate: 3600 } },
    );
    if (!res.ok) return null;
    const d = await res.json();
    const zeiten: string[] = d.hourly?.time ?? [];
    const temps: number[] = d.hourly?.temperature_2m ?? [];
    const feuchte: number[] = d.hourly?.relative_humidity_2m ?? [];
    if (zeiten.length === 0) return null;

    const indizes = zeiten
      .map((t, i) => ({ t, i }))
      .filter((x) => x.t.startsWith(datum))
      .map((x) => x.i);
    if (indizes.length === 0) return null;

    if (stunde != null) {
      const treffer = indizes.find((i) => zeiten[i].startsWith(`${datum}T${String(stunde).padStart(2, "0")}`));
      if (treffer != null && Number.isFinite(temps[treffer])) {
        return {
          tempC: Math.round(temps[treffer]),
          feuchtePct: Number.isFinite(feuchte[treffer]) ? Math.round(feuchte[treffer]) : null,
        };
      }
    }

    const mittel = (xs: number[]) => xs.reduce((s, v) => s + v, 0) / xs.length;
    const t = indizes.map((i) => temps[i]).filter((v) => Number.isFinite(v));
    if (t.length === 0) return null;
    const f = indizes.map((i) => feuchte[i]).filter((v) => Number.isFinite(v));
    return { tempC: Math.round(mittel(t)), feuchtePct: f.length ? Math.round(mittel(f)) : null };
  } catch {
    return null;
  }
}
