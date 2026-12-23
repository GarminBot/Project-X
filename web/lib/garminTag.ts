// Was die Uhr ueber einen Tag schickt und nirgends sonst eine Spalte hat: Puls,
// Stress und Body Battery im Lauf des Tages, Nickerchen, Ziele, einzelne
// Messungen, erkannte Bewegung.
//
// WO ES LIEGT: im Tages-Schnappschuss (garmin_metrics.payload) unter `tag` und
// `verlauf`. Beides kommt in vielen kleinen Meldungen ueber den Tag, deshalb
// wird hier zusammengelegt statt ersetzt (lib/garminSchnappschuss.ts).
//
// WER ES LIEST: der Kontext des Coachs nur, was sich im Gespraech regelmaessig
// lohnt (uhrTagKurz, bei jeder Nachricht bezahlt), das Live-Werkzeug alles
// (lib/garminLesen.ts), die Uhr-Ansicht den Block "Heute bisher".
//
// Garmins Urteilswoerter (calm, good, occasional …) bleiben, wie sie kommen.
// Rein und importfrei: Server, Browser und Tests.

// ── FORM ────────────────────────────────────────────────────────────────────

/** Viertelstunden in Ortszeit, Stelle 0 beginnt um 00:00. */
export const VIERTEL_JE_TAG = 96;

export const VERLAUF_REIHEN = ["puls", "stress", "bodyBattery", "atmung", "spo2", "hrv", "schritte", "aktivKcal", "aktiveMin"] as const;
export type VerlaufReihe = (typeof VERLAUF_REIHEN)[number];
/** Zaehler: ein spaeterer Stand derselben Viertelstunde ist nie kleiner. Alle anderen sind Messwerte. */
const ZAEHLER: ReadonlySet<VerlaufReihe> = new Set(["schritte", "aktivKcal", "aktiveMin"]);

/** null heisst: in dieser Viertelstunde nichts gemessen. */
export type GarminTagVerlauf = Partial<Record<VerlaufReihe, (number | null)[]>>;

export type BatterieEreignis = { um: string; art: string; minuten: number; wirkung: number };
export type Momentaufnahme = { um: string; puls?: number; atmung?: number; stress?: number; spo2?: number; rmssd?: number; sdrr?: number };
export type BlutdruckMessung = { um: string; sys: number; dia: number; puls?: number };
export type EssenVomTag = { kcal: number; kh: number; eiweiss: number; fett: number; mahlzeiten: { um: string; kcal: number; kh?: number; eiweiss?: number; fett?: number }[] };

/** Uhrzeiten sind Ortszeit der Uhr, "HH:MM". */
export type GarminTag = Partial<{
  // Bewegung
  aktivKcal: number;
  grundumsatzKcal: number;
  distanzM: number;
  aktiveMin: number;
  schrittziel: number;
  stockwerkziel: number;
  /** Von der Uhr selbst erkannte Bewegung. KEINE Einheiten: niemand hat sie aufgezeichnet, die Schritte stecken schon in der Tagessumme. */
  erkannt: { um: string; minuten: number; art: string }[];
  // Kreislauf und Stress
  pulsMin: number;
  pulsMax: number;
  stressMax: number;
  stressMinuten: Partial<Record<"ruhe" | "tief" | "mittel" | "hoch" | "bewegung", number>>;
  stressUrteil: string;
  // Body Battery
  batterieGeladen: number;
  batterieVerbraucht: number;
  batterieJetzt: { um: string; wert: number };
  batterieEreignisse: BatterieEreignis[];
  // Nacht
  /** Eingeschlafen und aufgewacht, und wann er dazwischen wach lag. */
  nacht: { von: string; bis: string; wach: { um: string; minuten: number }[] };
  hrvHoechst: number;
  schlafUrteile: Partial<Record<"dauer" | "stress" | "aufwachen" | "rem" | "unruhe" | "leicht" | "tief", string>>;
  nickerchen: { um: string; minuten: number }[];
  /** Hauttemperatur der Nacht als Abweichung von der eigenen Norm, wie die Uhr sie rechnet (°C). */
  hautAbweichungC: number;
  /** Wie oft die Atmung in der Nacht schwankte, in Garmins Wort. */
  atemVariation: string;
  // Einzelne Messungen
  momentaufnahmen: Momentaufnahme[];
  spo2Einzeln: { um: string; wert: number }[];
  blutdruck: BlutdruckMessung[];
  essen: EssenVomTag;
}>;

// ── ZUSAMMENLEGEN ───────────────────────────────────────────────────────────

/** Mehr Eintraege je Liste traegt kein normaler Tag. */
const MAX_EINTRAEGE = 40;

/** Listen nach Uhrzeit vereinen; derselbe Eintrag kommt mehrmals, und die Ablage soll nicht davon abhaengen, in welcher Reihenfolge. */
function vereine<T extends { um: string }>(alt: T[] | undefined, neu: T[] | undefined, schluessel: (e: T) => string, bleibt?: (alt: T, neu: T) => T): T[] | undefined {
  if (!neu?.length) return alt;
  const nach = new Map<string, T>((alt ?? []).map((e) => [schluessel(e), e]));
  for (const e of neu) {
    const da = nach.get(schluessel(e));
    nach.set(schluessel(e), da && bleibt ? bleibt(da, e) : e);
  }
  return [...nach.values()].sort((a, b) => a.um.localeCompare(b.um)).slice(-MAX_EINTRAEGE);
}

const laenger = <T extends { minuten: number }>(alt: T, neu: T): T => (neu.minuten >= alt.minuten ? neu : alt);

export function legeTagZusammen(alt: GarminTag | null | undefined, neu: GarminTag): GarminTag {
  const erg: GarminTag = { ...alt, ...neu };
  const listen: Pick<GarminTag, "erkannt" | "batterieEreignisse" | "momentaufnahmen" | "spo2Einzeln" | "blutdruck"> = {
    erkannt: vereine(alt?.erkannt, neu.erkannt, (e) => `${e.um} ${e.art}`, laenger),
    batterieEreignisse: vereine(alt?.batterieEreignisse, neu.batterieEreignisse, (e) => `${e.um} ${e.art}`, laenger),
    momentaufnahmen: vereine(alt?.momentaufnahmen, neu.momentaufnahmen, (e) => e.um),
    spo2Einzeln: vereine(alt?.spo2Einzeln, neu.spo2Einzeln, (e) => e.um),
    blutdruck: vereine(alt?.blutdruck, neu.blutdruck, (e) => e.um),
  };
  for (const [k, v] of Object.entries(listen)) if (v) (erg as Record<string, unknown>)[k] = v;
  if (alt?.batterieJetzt && neu.batterieJetzt && alt.batterieJetzt.um > neu.batterieJetzt.um) erg.batterieJetzt = alt.batterieJetzt;
  return erg;
}

export function legeVerlaufZusammen(alt: GarminTagVerlauf | null | undefined, neu: GarminTagVerlauf): GarminTagVerlauf {
  const erg: GarminTagVerlauf = { ...alt };
  for (const name of VERLAUF_REIHEN) {
    const n = neu[name];
    if (!n?.length) continue;
    const a = alt?.[name] ?? [];
    erg[name] = Array.from({ length: Math.min(VIERTEL_JE_TAG, Math.max(a.length, n.length)) }, (_, i) => {
      const [x, y] = [a[i] ?? null, n[i] ?? null];
      if (x == null || y == null) return y ?? x;
      return ZAEHLER.has(name) ? Math.max(x, y) : y;
    });
  }
  return erg;
}

/**
 * Hat er die Uhr an diesem Tag getragen? Ohne Uhr am Arm zaehlt sie keine
 * Kalorien, und ein halber Tag saehe aus wie einer im Bett. Gemessen am Puls:
 * mindestens 14 Stunden mit Werten.
 */
export function uhrGetragen(verlauf: GarminTagVerlauf | null | undefined): boolean {
  return (verlauf?.puls ?? []).filter((v) => v != null).length >= 14 * 4;
}

// ── KLARTEXT ────────────────────────────────────────────────────────────────

const r1 = (v: number) => Math.round(v * 10) / 10;
const tausend = (v: number) => Math.round(v).toLocaleString("de-CH");
const stunden = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${Math.round(min % 60)} Min` : `${Math.round(min)} Min`);
const mitVorzeichen = (v: number) => (v > 0 ? `+${v}` : String(v));

/** Fuer den Block, der bei jeder Nachricht mitgeht: nur, was heute etwas aendert. */
export function uhrTagKurz(t: GarminTag | null | undefined): string[] {
  if (!t) return [];
  const naps = nickerchenMinuten(t);
  return [
    t.batterieJetzt ? `Body Battery ${t.batterieJetzt.wert} (Stand ${t.batterieJetzt.um})` : null,
    naps > 0 ? `Nickerchen ${naps} Min` : null,
  ].filter((x): x is string => x != null);
}

export const nickerchenMinuten = (t: GarminTag | null | undefined): number => (t?.nickerchen ?? []).reduce((s, n) => s + n.minuten, 0);

const MINUTEN_NAME = { ruhe: "Ruhe", tief: "tief", mittel: "mittel", hoch: "hoch", bewegung: "in Bewegung" } as const;

export function stressText(t: GarminTag | null | undefined): string {
  if (!t) return "";
  const dauer = Object.entries(MINUTEN_NAME).flatMap(([k, name]) => {
    const m = t.stressMinuten?.[k as keyof typeof MINUTEN_NAME];
    return m ? [`${name} ${stunden(m)}`] : [];
  });
  return [
    t.stressMax != null ? `höchster ${t.stressMax}` : null,
    t.stressUrteil ? `Garmins Urteil "${t.stressUrteil}"` : null,
    dauer.length ? `Dauer: ${dauer.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

const EREIGNIS: Record<string, string> = { SLEEP: "Schlaf", RECOVERY: "Erholung", NAP: "Nickerchen", ACTIVITY: "Aktivität", STRESS: "Stress" };

export function batterieText(t: GarminTag | null | undefined): string {
  if (!t) return "";
  return [
    t.batterieJetzt ? `zuletzt ${t.batterieJetzt.wert}/100 um ${t.batterieJetzt.um}` : null,
    t.batterieGeladen != null ? `geladen ${t.batterieGeladen}` : null,
    t.batterieVerbraucht != null ? `verbraucht ${t.batterieVerbraucht}` : null,
    t.batterieEreignisse?.length
      ? `Was sie bewegt hat: ${t.batterieEreignisse.map((e) => `${e.um} ${EREIGNIS[e.art] ?? e.art.toLowerCase()} ${stunden(e.minuten)} (${mitVorzeichen(e.wirkung)})`).join(", ")}`
      : null,
  ]
    .filter(Boolean)
    .join(", ");
}

const URTEIL_NAME = { dauer: "Dauer", tief: "Tiefschlaf", rem: "REM", leicht: "Leichtschlaf", aufwachen: "Aufwachen", unruhe: "Unruhe", stress: "Stress im Schlaf" } as const;

/** Was zur Nacht gehoert und nicht im Schlafdetail steht. */
export function nachtText(t: GarminTag | null | undefined): string {
  if (!t) return "";
  const urteile = Object.entries(URTEIL_NAME).flatMap(([k, name]) => {
    const u = t.schlafUrteile?.[k as keyof typeof URTEIL_NAME];
    return u ? [`${name} ${u}`] : [];
  });
  const wach = t.nacht?.wach ?? [];
  return [
    t.nacht ? `Von ${t.nacht.von} bis ${t.nacht.bis}${wach.length ? `, wach um ${wach.map((w) => `${w.um} (${w.minuten} Min)`).join(", ")}` : ""}` : null,
    urteile.length ? `Garmins Urteile: ${urteile.join(", ")}` : null,
    t.hrvHoechst != null ? `HRV im besten 5-Minuten-Abschnitt ${t.hrvHoechst} ms` : null,
    t.hautAbweichungC != null ? `Hauttemperatur ${mitVorzeichen(t.hautAbweichungC)} °C gegenüber der eigenen Norm` : null,
    t.atemVariation ? `Schwankungen der Atmung: "${t.atemVariation}" (Angabe der Uhr, kein medizinischer Befund)` : null,
    t.nickerchen?.length ? `Nickerchen: ${t.nickerchen.map((n) => `${n.um} ${n.minuten} Min`).join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(". ");
}

export function blutdruckText(t: GarminTag | null | undefined): string {
  return (t?.blutdruck ?? []).map((b) => `${b.um} ${b.sys}/${b.dia} mmHg${b.puls != null ? ` (Puls ${b.puls})` : ""}`).join(", ");
}

export function essenText(e: EssenVomTag | null | undefined): string {
  if (!e) return "";
  const summe = `${tausend(e.kcal)} kcal, ${Math.round(e.kh)} g Kohlenhydrate, ${Math.round(e.eiweiss)} g Protein, ${Math.round(e.fett)} g Fett`;
  return e.mahlzeiten.length ? `${summe}. Einträge: ${e.mahlzeiten.map((m) => `${m.um} ${tausend(m.kcal)} kcal${m.eiweiss != null ? ` (${Math.round(m.eiweiss)} g Protein)` : ""}`).join(", ")}` : summe;
}

/** Bewegung und Einzelmessungen des Tages, eine Aussage je Eintrag. */
export function tagTeile(t: GarminTag | null | undefined): string[] {
  if (!t) return [];
  return [
    t.schrittziel != null ? `Schrittziel ${tausend(t.schrittziel)}` : null,
    t.distanzM != null ? `${r1(t.distanzM / 1000)} km über den ganzen Tag` : null,
    t.aktiveMin != null ? `${stunden(t.aktiveMin)} in Bewegung` : null,
    t.aktivKcal != null ? `${tausend(t.aktivKcal)} aktive kcal${t.grundumsatzKcal != null ? ` (dazu Grundumsatz ${tausend(t.grundumsatzKcal)})` : ""}` : null,
    t.pulsMin != null && t.pulsMax != null ? `Puls ${t.pulsMin} bis ${t.pulsMax} bpm` : null,
    stressText(t) ? `Stress: ${stressText(t)}` : null,
    batterieText(t) ? `Body Battery: ${batterieText(t)}` : null,
    t.nickerchen?.length ? `Nickerchen: ${t.nickerchen.map((n) => `${n.um} ${n.minuten} Min`).join(", ")}` : null,
    erkanntText(t) || null,
    t.spo2Einzeln?.length ? `Sauerstoff von Hand gemessen: ${t.spo2Einzeln.map((m) => `${m.um} ${m.wert} %`).join(", ")}` : null,
    blutdruckText(t) ? `Blutdruck: ${blutdruckText(t)}` : null,
    ...(t.momentaufnahmen ?? []).map(momentText),
  ].filter((x): x is string => x != null);
}

export function erkanntText(t: GarminTag | null | undefined): string {
  if (!t?.erkannt?.length) return "";
  return `von der Uhr erkannt, nicht als Einheit aufgezeichnet: ${t.erkannt.map((e) => `${e.um} ${e.art} ${e.minuten} Min`).join(", ")}`;
}

/** Zwei Minuten stillsitzen auf Wunsch. Die HRV daraus ist KEINE Nacht-HRV und heisst deshalb auch nicht so. */
function momentText(m: Momentaufnahme): string {
  const werte = [
    m.puls != null ? `Puls ${m.puls}` : null,
    m.atmung != null ? `Atmung ${m.atmung}/min` : null,
    m.stress != null ? `Stress ${m.stress}` : null,
    m.spo2 != null ? `Sauerstoff ${m.spo2} %` : null,
    m.rmssd != null ? `HRV im Sitzen ${m.rmssd} ms (nicht mit der Nacht vergleichbar)` : null,
  ].filter(Boolean);
  return `Zwei-Minuten-Messung ${m.um}: ${werte.join(", ")}`;
}

/**
 * Der Tag Stunde fuer Stunde — fuer "wie war mein Stress heute Nachmittag?".
 * Nur Stunden mit Werten; Messwerte gemittelt, Zaehler summiert, die Body
 * Battery als letzter Stand der Stunde.
 */
export function stundenText(v: GarminTagVerlauf | null | undefined, reihen: readonly VerlaufReihe[] = ["puls", "stress", "bodyBattery", "schritte"]): string {
  if (!v) return "";
  const NAME: Record<VerlaufReihe, (w: number) => string> = {
    puls: (w) => `Puls ${Math.round(w)}`,
    stress: (w) => `Stress ${Math.round(w)}`,
    bodyBattery: (w) => `Body Battery ${Math.round(w)}`,
    atmung: (w) => `Atmung ${r1(w)}`,
    spo2: (w) => `SpO2 ${Math.round(w)} %`,
    hrv: (w) => `HRV ${Math.round(w)}`,
    schritte: (w) => `${tausend(w)} Schritte`,
    aktivKcal: (w) => `${Math.round(w)} kcal`,
    aktiveMin: (w) => `${Math.round(w)} Min bewegt`,
  };
  const zeilen: string[] = [];
  for (let h = 0; h < 24; h++) {
    const teile = reihen.flatMap((name) => {
      const w = (v[name] ?? []).slice(h * 4, h * 4 + 4).filter((x): x is number => x != null);
      if (w.length === 0) return [];
      const wert = name === "bodyBattery" ? w[w.length - 1] : ZAEHLER.has(name) ? w.reduce((a, b) => a + b, 0) : w.reduce((a, b) => a + b, 0) / w.length;
      // Eine Stunde ohne Schritte sagt nichts; der Puls daneben schon.
      return ZAEHLER.has(name) && wert === 0 ? [] : [NAME[name](wert)];
    });
    if (teile.length) zeilen.push(`${String(h).padStart(2, "0")} Uhr: ${teile.join(", ")}`);
  }
  return zeilen.join("\n");
}
