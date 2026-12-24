// Garmins Meldungen zum Tag in die Form von lib/garminTag.ts uebersetzen — rein.
//
// Wie in lib/garminPushDaten.ts: tolerant gelesen, ein fehlendes Feld heisst
// "kein Wert". Nichts hier ist eine Einheit, und nichts davon plant Training.

import type { BatterieEreignis, BlutdruckMessung, GarminTag, GarminTagVerlauf, Momentaufnahme, VerlaufReihe } from "./garminTag";
import { legeTagZusammen, legeVerlaufZusammen, uhrGetragen, VIERTEL_JE_TAG } from "./garminTag";
import { istObj, kalendertag, nachtEnde, nachtTag, ortszeit, positiv, text, versatzAb, zahl, type Eintrag, type GesundheitsZeile } from "./garminPushDaten";

/** Was eine Meldung zu EINEM Tag beitraegt. */
export type TagesStueck = { date: string; tag?: GarminTag; verlauf?: GarminTagVerlauf };

const r1 = (v: number) => Math.round(v * 10) / 10;
const imBand = (v: unknown, min: number, max: number): number | null => {
  const n = zahl(v);
  return n != null && n >= min && n <= max ? n : null;
};
const ganz = (v: unknown, min: number, max: number): number | null => {
  const n = imBand(v, min, max);
  return n == null ? null : Math.round(n);
};
const minuten = (sek: unknown): number | null => {
  const s = positiv(sek);
  return s == null ? null : Math.round(s / 60);
};
const versatzVon = (e: Eintrag): number | null => zahl(e.startTimeOffsetInSeconds) ?? zahl(e.offsetStartTimeInSeconds) ?? zahl(e.timeOffsetInSeconds);
const uhrzeit = (sek: unknown, versatz: unknown): string | null => ortszeit(sek, versatz)?.slice(11, 16) ?? null;
/** Nur gesetzte Felder; null, wenn nichts uebrig bleibt. */
function gesetzt<T extends object>(o: { [K in keyof T]?: T[K] | null }): T | null {
  const da = Object.entries(o).filter(([, v]) => v != null && !(Array.isArray(v) && v.length === 0));
  return da.length ? (Object.fromEntries(da) as T) : null;
}

// ── Viertelstunden ──────────────────────────────────────────────────────────

type Punkt = { sek: number; wert: number };

/** Die Punkte einer Karte "Sekunden seit Beginn -> Wert", in Ortszeit (Sekunden). */
function punkte(e: Eintrag, karte: unknown, min: number, max: number): Punkt[] {
  const start = positiv(e.startTimeInSeconds);
  if (start == null || !istObj(karte)) return [];
  const versatz = versatzAb(start, versatzVon(e) ?? 0);
  return Object.entries(karte).flatMap(([k, w]) => {
    const sek = start + Number(k);
    return Number.isFinite(sek) && typeof w === "number" && w >= min && w <= max ? [{ sek: sek + versatz(sek), wert: w }] : [];
  });
}

const tagVon = (sek: number): string => new Date(sek * 1000).toISOString().slice(0, 10);
const viertelVon = (sek: number): number => Math.floor((sek % 86_400) / 900);

/** Punkte je Tag und Viertelstunde: gemittelt, oder bei einem Stand der letzte. */
function jeViertel(p: Punkt[], wie: "mittel" | "letzter"): Map<string, (number | null)[]> {
  const toepfe = new Map<string, Punkt[][]>();
  for (const x of p) {
    const tag = tagVon(x.sek);
    if (!toepfe.has(tag)) toepfe.set(tag, Array.from({ length: VIERTEL_JE_TAG }, () => []));
    toepfe.get(tag)![viertelVon(x.sek)].push(x);
  }
  return new Map(
    [...toepfe].map(([tag, viertel]) => {
      const reihe = viertel.map((v) => {
        if (v.length === 0) return null;
        if (wie === "letzter") return v.reduce((a, b) => (b.sek >= a.sek ? b : a)).wert;
        return r1(v.reduce((s, x) => s + x.wert, 0) / v.length);
      });
      // Was hinten leer ist, muss nicht gespeichert werden.
      return [tag, reihe.slice(0, reihe.findLastIndex((v) => v != null) + 1)];
    }),
  );
}

function stuecke(reihen: Partial<Record<VerlaufReihe, Map<string, (number | null)[]>>>, nurTag?: string | null): Map<string, GarminTagVerlauf> {
  const erg = new Map<string, GarminTagVerlauf>();
  for (const [name, karte] of Object.entries(reihen)) {
    for (const [tag, werte] of karte) {
      if (nurTag && tag !== nurTag) continue;
      erg.set(tag, { ...erg.get(tag), [name]: werte });
    }
  }
  return erg;
}

const alsStuecke = (karte: Map<string, GarminTagVerlauf>): TagesStueck[] => [...karte].map(([date, verlauf]) => ({ date, verlauf }));

// ── Der Tag ─────────────────────────────────────────────────────────────────

/** Bewegung, Puls, Stress und Body Battery eines Tages, dazu der Puls je Viertelstunde. */
export function tagAusTageswerten(e: Eintrag): TagesStueck | null {
  const date = kalendertag(e);
  if (!date) return null;
  const urteil = text(e.stressQualifier);
  const tag = gesetzt<GarminTag>({
    aktivKcal: ganz(e.activeKilocalories, 1, 15_000),
    grundumsatzKcal: ganz(e.bmrKilocalories, 1, 6_000),
    distanzM: ganz(e.distanceInMeters, 1, 400_000),
    aktiveMin: minuten(e.activeTimeInSeconds),
    pulsMin: ganz(e.minHeartRateInBeatsPerMinute, 25, 250),
    pulsMax: ganz(e.maxHeartRateInBeatsPerMinute, 25, 250),
    stressMax: ganz(e.maxStressLevel, 1, 100),
    stressMinuten: gesetzt<NonNullable<GarminTag["stressMinuten"]>>({
      ruhe: minuten(e.restStressDurationInSeconds),
      tief: minuten(e.lowStressDurationInSeconds),
      mittel: minuten(e.mediumStressDurationInSeconds),
      hoch: minuten(e.highStressDurationInSeconds),
      bewegung: minuten(e.activityStressDurationInSeconds),
    }),
    stressUrteil: urteil && !/^unknown$/i.test(urteil) ? urteil.slice(0, 40) : null,
    batterieGeladen: ganz(e.bodyBatteryChargedValue, 0, 200),
    batterieVerbraucht: ganz(e.bodyBatteryDrainedValue, 0, 200),
    schrittziel: ganz(e.stepsGoal, 1, 200_000),
    stockwerkziel: ganz(e.floorsClimbedGoal, 1, 1_000),
  });
  const verlauf = stuecke({ puls: jeViertel(punkte(e, e.timeOffsetHeartRateSamples, 25, 250), "mittel") }, date).get(date);
  return tag || verlauf ? { date, ...(tag ? { tag } : {}), ...(verlauf ? { verlauf } : {}) } : null;
}

/** Ab so vielen Sekunden ist ein Tag ganz gemessen. Der kuerzeste (Umstellung auf Sommerzeit) hat 23 Stunden. */
const GANZER_TAG_SEK = 23 * 3600;

/**
 * Die aktiven Kalorien eines GANZEN Tages, ohne Grundumsatz. Sie ersetzen im
 * Energiebedarf die Schaetzung aus Alltag und Training (lib/tdee.ts). Deshalb
 * nur, wenn der Tag vorbei ist und die Uhr am Arm war: ein halber Tag, oder eine
 * Uhr auf dem Nachttisch, saehe aus wie ein Tag im Bett.
 */
export function aktiveKalorienAus(e: Eintrag, s: TagesStueck | null = tagAusTageswerten(e)): GesundheitsZeile | null {
  if ((zahl(e.durationInSeconds) ?? 0) < GANZER_TAG_SEK || !s?.tag?.aktivKcal || !uhrGetragen(s.verlauf)) return null;
  return { date: s.date, activeKcal: s.tag.aktivKcal };
}

/** Mehrere Stuecke desselben Tages zu einem, in ihrer Reihenfolge. */
export function jeTag(stuecke: readonly (TagesStueck | null)[]): TagesStueck[] {
  const erg = new Map<string, TagesStueck>();
  for (const s of stuecke) {
    if (!s) continue;
    const da = erg.get(s.date);
    erg.set(s.date, {
      date: s.date,
      ...(s.tag || da?.tag ? { tag: legeTagZusammen(da?.tag, s.tag ?? {}) } : {}),
      ...(s.verlauf || da?.verlauf ? { verlauf: legeVerlaufZusammen(da?.verlauf, s.verlauf ?? {}) } : {}),
    });
  }
  return [...erg.values()];
}

/** Stress und Body Battery im Lauf des Tages, und was die Body Battery bewegt hat. */
export function tagAusStress(e: Eintrag): TagesStueck | null {
  const date = kalendertag(e);
  if (!date) return null;
  const stress = punkte(e, e.timeOffsetStressLevelValues, 1, 100).filter((p) => tagVon(p.sek) === date);
  const batterie = punkte(e, e.timeOffsetBodyBatteryValues, 0, 100).filter((p) => tagVon(p.sek) === date);
  const letzter = batterie.length ? batterie.reduce((a, b) => (b.sek >= a.sek ? b : a)) : null;
  const roh = [e.bodyBatteryActivityEvents, e.bodyBatteryActivityEventList].find(Array.isArray) ?? [];
  const ereignisse = (roh as unknown[]).flatMap((x): BatterieEreignis[] => {
    if (!istObj(x)) return [];
    const um = uhrzeit(x.eventStartTimeInSeconds, zahl(x.eventStartTimeOffsetInSeconds) ?? versatzVon(e));
    const art = text(x.eventType)?.toUpperCase();
    const min = minuten(x.duration);
    const wirkung = zahl(x.bodyBatteryImpact);
    return um && art && min && wirkung != null ? [{ um, art, minuten: min, wirkung: Math.round(wirkung) }] : [];
  });
  const tag = gesetzt<GarminTag>({
    batterieJetzt: letzter ? { um: new Date(letzter.sek * 1000).toISOString().slice(11, 16), wert: Math.round(letzter.wert) } : null,
    batterieEreignisse: ereignisse,
  });
  const verlauf = stuecke({ stress: jeViertel(stress, "mittel"), bodyBattery: jeViertel(batterie, "letzter") }).get(date);
  return tag || verlauf ? { date, ...(tag ? { tag } : {}), ...(verlauf ? { verlauf } : {}) } : null;
}

/** Atmung ueber den Tag. Kommt in kurzen Stuecken ohne Kalendertag. */
export const tagAusAtmung = (e: Eintrag): TagesStueck[] => alsStuecke(stuecke({ atmung: jeViertel(punkte(e, e.timeOffsetEpochToBreaths, 4, 60), "mittel") }));

/** Sauerstoff: die laufende Messung als Verlauf, eine von Hand ausgeloeste einzeln. */
export function tagAusSauerstoff(e: Eintrag): TagesStueck[] {
  const p = punkte(e, e.timeOffsetSpo2Values, 50, 100);
  if (e.onDemand !== true) return alsStuecke(stuecke({ spo2: jeViertel(p, "mittel") }));
  const jeTag = new Map<string, { um: string; wert: number }[]>();
  for (const x of p) {
    const ort = new Date(x.sek * 1000).toISOString();
    jeTag.set(ort.slice(0, 10), [...(jeTag.get(ort.slice(0, 10)) ?? []), { um: ort.slice(11, 16), wert: Math.round(x.wert) }]);
  }
  return [...jeTag].map(([date, spo2Einzeln]) => ({ date, tag: { spo2Einzeln } }));
}

/**
 * Schritte, aktive Kalorien und Minuten in Bewegung je Viertelstunde. Je
 * Bewegungsart kommt ein eigener Eintrag, erst ihre Summe ist die Viertelstunde.
 */
export function tagAusViertelstunden(eintraege: Eintrag[]): TagesStueck[] {
  const jeTag = new Map<string, Record<"schritte" | "aktivKcal" | "aktiveMin", (number | null)[]>>();
  for (const e of eintraege) {
    const start = positiv(e.startTimeInSeconds);
    if (start == null) continue;
    const ort = start + (versatzVon(e) ?? 0);
    const art = text(e.activityType)?.toUpperCase() ?? "";
    const werte = {
      schritte: ganz(e.steps, 0, 5_000),
      aktivKcal: imBand(e.activeKilocalories, 0, 1_000),
      aktiveMin: art === "SEDENTARY" || art === "SLEEP" ? null : imBand(e.activeTimeInSeconds, 0, 900),
    };
    const tag = tagVon(ort);
    const i = viertelVon(ort);
    const da = jeTag.get(tag) ?? { schritte: [], aktivKcal: [], aktiveMin: [] };
    for (const k of ["schritte", "aktivKcal", "aktiveMin"] as const) {
      const w = werte[k];
      if (w == null) continue;
      while (da[k].length <= i) da[k].push(null);
      da[k][i] = (da[k][i] ?? 0) + w;
    }
    jeTag.set(tag, da);
  }
  return [...jeTag].flatMap(([date, d]) => {
    const verlauf = gesetzt<GarminTagVerlauf>({
      schritte: d.schritte,
      aktivKcal: d.aktivKcal.map((v) => (v == null ? null : r1(v))),
      aktiveMin: d.aktiveMin.map((v) => (v == null ? null : Math.min(15, r1(v / 60)))),
    });
    return verlauf ? [{ date, verlauf }] : [];
  });
}

/** Von der Uhr selbst erkannte Bewegung ("Running / Hurdles"). Ohne Aufzeichnung, also keine Einheit. */
export function tagAusErkannt(e: Eintrag): TagesStueck | null {
  const ort = ortszeit(e.startTimeInSeconds, zahl(e.offsetInSeconds) ?? versatzVon(e));
  const min = minuten(e.durationInSeconds);
  const art = [text(e.activityType), text(e.activitySubType)].filter((x): x is string => x != null);
  if (!ort || !min || art.length === 0) return null;
  const name = [...new Set(art)].join(", ").slice(0, 60);
  return { date: ort.slice(0, 10), tag: { erkannt: [{ um: ort.slice(11, 16), minuten: min, art: name }] } };
}

// ── Die Nacht ───────────────────────────────────────────────────────────────

const URTEILE = {
  dauer: "totalDuration",
  stress: "stress",
  aufwachen: "awakeCount",
  rem: "remPercentage",
  unruhe: "restlessness",
  leicht: "lightPercentage",
  tief: "deepPercentage",
} as const;

/** Unter drei Minuten wach ist kein Aufwachen, an das sich jemand erinnert. */
const WACH_AB_MIN = 3;

/** Nickerchen, Einschlafzeit, Wachphasen und Garmins Urteile zur Nacht. */
export function tagAusSchlaf(e: Eintrag): TagesStueck | null {
  const versatz = versatzVon(e);
  const nickerchen = (Array.isArray(e.naps) ? e.naps : []).flatMap((n): { ort: string; minuten: number }[] => {
    if (!istObj(n)) return [];
    const ort = ortszeit(n.napStartTimeInSeconds, zahl(n.napOffsetInSeconds) ?? versatz);
    const min = minuten(n.napDurationInSeconds);
    return ort && min ? [{ ort, minuten: min }] : [];
  });
  // Ein Nickerchen kommt auch ohne Nacht: dann gehoert die Meldung zu seinem Tag.
  const date = nachtTag(e) ?? nickerchen[0]?.ort.slice(0, 10) ?? null;
  if (!date) return null;

  const urteile = istObj(e.sleepScores) ? e.sleepScores : {};
  const wort = (k: string) => (istObj(urteile[k]) ? (text((urteile[k] as Eintrag).qualifierKey)?.toLowerCase().slice(0, 20) ?? null) : null);

  const start = positiv(e.startTimeInSeconds);
  const jetzt = start != null && versatz != null ? versatzAb(start, versatz) : () => versatz;
  const von = positiv(e.durationInSeconds) != null ? uhrzeit(start, versatz) : null;
  const ende = nachtEnde(e);
  const bis = ende ? uhrzeit(ende.getTime() / 1000, jetzt(ende.getTime() / 1000)) : null;
  const wach = istObj(e.sleepLevelsMap) && Array.isArray(e.sleepLevelsMap.awake) ? e.sleepLevelsMap.awake : [];
  const wachPhasen = wach.flatMap((a): { um: string; minuten: number }[] => {
    if (!istObj(a)) return [];
    const [s, b] = [positiv(a.startTimeInSeconds), positiv(a.endTimeInSeconds)];
    const um = s != null ? uhrzeit(s, jetzt(s)) : null;
    const min = s != null && b != null ? Math.round((b - s) / 60) : 0;
    return um && min >= WACH_AB_MIN ? [{ um, minuten: min }] : [];
  });

  const tag = gesetzt<GarminTag>({
    nacht: von && bis ? { von, bis, wach: wachPhasen } : null,
    nickerchen: nickerchen.map((n) => ({ um: n.ort.slice(11, 16), minuten: n.minuten })),
    schlafUrteile: gesetzt<NonNullable<GarminTag["schlafUrteile"]>>(Object.fromEntries(Object.entries(URTEILE).map(([k, feld]) => [k, wort(feld)]))),
  });
  return tag ? { date, tag } : null;
}

/** Der beste Abschnitt und der Verlauf der Nacht-HRV. Der Nachtwert selbst steht in health_metrics. */
export function tagAusHrv(e: Eintrag): TagesStueck[] {
  const date = kalendertag(e);
  const hoechst = ganz(e.lastNight5MinHigh, 1, 400);
  const erg = alsStuecke(stuecke({ hrv: jeViertel(punkte(e, e.hrvValues, 1, 400), "mittel") }));
  if (date && hoechst != null) erg.push({ date, tag: { hrvHoechst: hoechst } });
  return erg;
}

export function tagAusHaut(e: Eintrag): TagesStueck | null {
  const date = kalendertag(e);
  const grad = imBand(e.avgDeviationCelsius, -10, 10);
  return date && grad != null ? { date, tag: { hautAbweichungC: r1(grad) } } : null;
}

export function tagAusAtemvariation(e: Eintrag): TagesStueck | null {
  const date = kalendertag(e);
  const wort = text(e.variation)?.toLowerCase();
  return date && wort && wort !== "unmeasurable" ? { date, tag: { atemVariation: wort.slice(0, 20) } } : null;
}

// ── Einzelne Messungen ──────────────────────────────────────────────────────

export function tagAusMomentaufnahme(e: Eintrag): TagesStueck | null {
  const ort = ortszeit(e.startTimeInSeconds, versatzVon(e));
  if (!ort || !Array.isArray(e.summaries)) return null;
  const mittel = (art: string, min: number, max: number) => {
    const s = (e.summaries as unknown[]).find((x) => istObj(x) && x.summaryType === art);
    return istObj(s) ? ganz(s.avgValue, min, max) : null;
  };
  const m = gesetzt<Omit<Momentaufnahme, "um">>({
    puls: mittel("heart_rate", 25, 250),
    atmung: mittel("respiration", 4, 60),
    stress: mittel("stress", 1, 100),
    spo2: mittel("spo2", 50, 100),
    rmssd: mittel("rmssd_hrv", 1, 400),
    sdrr: mittel("sdrr_hrv", 1, 400),
  });
  return m ? { date: kalendertag(e) ?? ort.slice(0, 10), tag: { momentaufnahmen: [{ um: ort.slice(11, 16), ...m }] } } : null;
}

/** Dieselben Grenzen wie bei Apple Health (lib/healthkit/abbildung.ts). */
export function tagAusBlutdruck(e: Eintrag): TagesStueck | null {
  const ort = ortszeit(e.measurementTimeInSeconds, e.measurementTimeOffsetInSeconds);
  const [sys, dia] = [ganz(e.systolic, 60, 260), ganz(e.diastolic, 30, 160)];
  if (!ort || sys == null || dia == null || dia >= sys) return null;
  const puls = ganz(e.pulse, 25, 250);
  const messung: BlutdruckMessung = { um: ort.slice(11, 16), sys, dia, ...(puls != null ? { puls } : {}) };
  return { date: ort.slice(0, 10), tag: { blutdruck: [messung] } };
}

export function trinkenAus(e: Eintrag): { date: string; ml: number } | null {
  const date = kalendertag(e);
  const ml = ganz(e.fluidIntakeInML, 0, 30_000);
  return date && ml != null ? { date, ml } : null;
}

/** Was er in Garmins App gegessen hat. `essen: null` heisst: der Tag ist wieder leer. */
export function essenAus(e: Eintrag): { date: string; essen: NonNullable<GarminTag["essen"]> | null } | null {
  const date = kalendertag(e);
  if (!date || !istObj(e.dailyNutritionIntake)) return null;
  const lies = (o: Eintrag) => ({
    kcal: ganz(o.kiloCalories, 0, 20_000),
    kh: imBand(o.carbsInGrams, 0, 3_000),
    eiweiss: imBand(o.proteinInGrams, 0, 1_000),
    fett: imBand(o.fatInGrams, 0, 1_500),
  });
  const s = lies(e.dailyNutritionIntake);
  const mahlzeiten = (Array.isArray(e.loggedFoods) ? e.loggedFoods : []).flatMap((f) => {
    if (!istObj(f) || !istObj(f.nutritionContentIntake)) return [];
    const m = lies(f.nutritionContentIntake);
    const um = /^\d{2}:\d{2}/.exec(text(f.mealConsumedTimeInLocal) ?? "")?.[0];
    return um && m.kcal != null ? [{ um, kcal: m.kcal, ...(m.kh != null ? { kh: r1(m.kh) } : {}), ...(m.eiweiss != null ? { eiweiss: r1(m.eiweiss) } : {}), ...(m.fett != null ? { fett: r1(m.fett) } : {}) }] : [];
  });
  if (!s.kcal && !s.kh && !s.eiweiss && !s.fett) return { date, essen: null };
  // Ein Eintrag kann aus zehn Lebensmitteln bestehen: je Uhrzeit eine Mahlzeit.
  const jeZeit = new Map<string, (typeof mahlzeiten)[number]>();
  for (const m of mahlzeiten) {
    const da = jeZeit.get(m.um);
    const plus = (a?: number, b?: number) => (a == null && b == null ? undefined : r1((a ?? 0) + (b ?? 0)));
    jeZeit.set(m.um, da ? { um: m.um, kcal: da.kcal + m.kcal, kh: plus(da.kh, m.kh), eiweiss: plus(da.eiweiss, m.eiweiss), fett: plus(da.fett, m.fett) } : m);
  }
  return {
    date,
    essen: {
      kcal: s.kcal ?? 0,
      kh: r1(s.kh ?? 0),
      eiweiss: r1(s.eiweiss ?? 0),
      fett: r1(s.fett ?? 0),
      mahlzeiten: [...jeZeit.values()].sort((a, b) => a.um.localeCompare(b.um)).slice(0, 20),
    },
  };
}
