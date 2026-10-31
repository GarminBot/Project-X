// Der Batch, den die Sync-App auf ANDROID schickt (Health Connect) — Form
// pruefen, bevor irgendetwas geschrieben wird. Reine Funktion, ohne
// Datenbank, pruefbar in tests/healthConnectFormat.test.mjs.
//
// ── WARUM EIN EIGENES FORMAT UND NICHT DAS DER iOS-APP ─────────────────────
//
// Die iOS-App schickt HealthKit-Samples (lib/healthkit/batch.ts): Schlaf als
// Dutzende Kategorie-Samples, Schritte als hunderte kleine Zeitscheiben, und
// der Server baut daraus im Tresor die Tage. Das ist dort noetig, weil
// HealthKit nichts anderes hergibt.
//
// Health Connect ist anders gebaut: eine Nacht ist EIN Datensatz mit ihren
// Phasen, ein Training EIN Datensatz, und die Tageszaehler (Schritte, aktive
// Kalorien) rechnet Health Connect auf dem Telefon selbst zusammen — und
// zwar ENTDOPPELT ueber alle Apps, die schreiben (Uhr und Telefon zaehlen
// beide Schritte; die Reihenfolge der Quellen legt der Athlet in Health
// Connect fest). Roh geschickt und hier addiert, kaeme jeder Schritt doppelt.
//
// Deshalb schickt die App hier fertige Einheiten, Naechte, Messungen und
// Tageszaehler — und der iOS-Weg, der bei echten Athleten laeuft, bleibt
// unberuehrt. Der Tresor (healthkit_samples) kennt dieses Format nicht.
//
// ── DAS FENSTER IST MASSGEBLICH ────────────────────────────────────────────
//
// Jeder Lauf liest ein Fenster lokaler Tage (`fenster`, normal die letzten
// acht, beim ersten Lauf so weit, wie Health Connect zurueckreicht) und
// schickt fuer jede VOLLSTAENDIG gelesene Art alles, was darin liegt. Was im
// Fenster bei uns steht und nicht mehr mitkommt, hat der Athlet in Health
// Connect geloescht — so braucht es keine Loeschliste und keine
// Aenderungsmarken, die nach 30 Tagen verfallen.
//
// `vollstaendig` ist der Riegel dafuer: fehlt einer Art die Freigabe oder
// scheitert ihr Lesen, meldet die App sie als unvollstaendig, und der
// Server loescht in ihr nichts. Ohne diesen Riegel wuerde ein entzogenes
// Recht alle Trainings der letzten Woche loeschen.
//
// Einheiten, die die App schon einmal ganz geschickt hat und die sich seither
// nicht geaendert haben (letzte Aenderung in Health Connect), kommen nur als
// Kennung (`stub`) — die Pulskurve einer Woche bei jedem Lauf neu zu lesen,
// kostete auf dem Telefon Dutzende Abfragen gegen die Grenzen von Health
// Connect.

import type { WorkoutVerlauf } from "@/db/schema";
import { BATCH_GRENZEN, type ProtokollEintrag } from "@/lib/healthkit/batch";

export const HC_FORMAT = "hc1";

/** Obergrenzen je Batch — dieselbe Absicht wie BATCH_GRENZEN der iOS-App. */
export const HC_GRENZEN = {
  einheiten: 500,
  naechte: 200,
  messungen: 5000,
  tage: 120,
  phasenJeNacht: 400,
  fensterTage: 100,
  protokoll: 50,
  kennungZeichen: 64,
  verlaufPunkte: BATCH_GRENZEN.verlaufPunkte,
} as const;

/** Was Health Connect je Zeitpunkt misst und wir als Tageswert fuehren. */
export const HC_MESSARTEN = [
  "ruhepuls",
  "hrv_rmssd",
  "gewicht",
  "koerperfett",
  "vo2max",
  "spo2",
  "atemfrequenz",
] as const;
export type HcMessart = (typeof HC_MESSARTEN)[number];

/** Schlafstufen in Health Connect (SleepSessionRecord.Stage), als Name. */
export const HC_SCHLAFSTUFEN = ["AWAKE", "SLEEPING", "OUT_OF_BED", "LIGHT", "DEEP", "REM", "AWAKE_IN_BED", "UNKNOWN"] as const;
export type HcSchlafstufe = (typeof HC_SCHLAFSTUFEN)[number];

export type HcEinheit = {
  id: string;
  /** Unveraendert seit dem letzten vollen Versand: nur die Kennung zaehlt. */
  stub: boolean;
  /** Paketname der schreibenden App (dataOrigin), z.B. com.sec.android.app.shealth. */
  herkunft: string | null;
  geraet: string | null;
  start: Date;
  ende: Date;
  /** Zeitzonen-Versatz des Starts in Minuten, wie Health Connect ihn speichert — sonst null. */
  startOffsetMin: number | null;
  /** Health-Connect-Sportart als NAME (ExerciseSessionRecord), z.B. "RUNNING". */
  typ: string;
  titel: string | null;
  /** Bewegungszeit ohne Pausen, wenn die App sie aus den Segmenten kennt. */
  aktivSek: number | null;
  distanzM: number | null;
  kcal: number | null;
  hoehenmeterAuf: number | null;
  pulsMittel: number | null;
  pulsMax: number | null;
  leistungMittel: number | null;
  verlauf: WorkoutVerlauf | null;
};

export type HcPhase = { start: Date; ende: Date; stufe: HcSchlafstufe };

export type HcNacht = {
  id: string;
  herkunft: string | null;
  geraet: string | null;
  start: Date;
  ende: Date;
  endeOffsetMin: number | null;
  phasen: HcPhase[];
};

export type HcMessung = {
  id: string;
  herkunft: string | null;
  geraet: string | null;
  art: HcMessart;
  zeit: Date;
  offsetMin: number | null;
  wert: number;
};

export type HcTag = {
  /** Lokaler Tag des Telefons, JJJJ-MM-TT. */
  datum: string;
  schritte: number | null;
  aktivKcal: number | null;
  /** Paketnamen, die zu den Zaehlern beigetragen haben. */
  herkunft: string[];
};

export type HcVollstaendig = { einheiten: boolean; naechte: boolean; messungen: boolean; tage: boolean };

export type HcBatch = {
  app: { version: string; build: string | null; android: string | null };
  device: { tzOffsetMin: number; model: string | null; hersteller: string | null };
  trigger: string;
  fenster: { von: string; bis: string };
  vollstaendig: HcVollstaendig;
  einheiten: HcEinheit[];
  naechte: HcNacht[];
  messungen: HcMessung[];
  tage: HcTag[];
  protokoll: ProtokollEintrag[];
};

export type HcAbgelehnt = { id: string; grund: string };

export type HcBatchErgebnis = { ok: true; batch: HcBatch; abgelehnt: HcAbgelehnt[] } | { ok: false; fehler: string };

type Obj = Record<string, unknown>;

function istObj(v: unknown): v is Obj {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function text(v: unknown, max = 200): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t ? t.slice(0, max) : null;
}
function zahl(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}
/** Eine nicht-negative Zahl oder null — eine negative Distanz ist ein Lesefehler, kein Wert. */
function nichtNegativ(v: unknown): number | null {
  const n = zahl(v);
  return n != null && n >= 0 ? n : null;
}
function zeit(v: unknown): Date | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
function offset(v: unknown): number | null {
  const n = zahl(v);
  return n != null && Number.isInteger(n) && Math.abs(n) <= 14 * 60 ? n : null;
}

const KENNUNG = /^[A-Za-z0-9._:-]+$/;
const DATUM = /^\d{4}-\d{2}-\d{2}$/;

function kennung(v: unknown): string | null {
  const t = text(v, HC_GRENZEN.kennungZeichen);
  return t && KENNUNG.test(t) ? t : null;
}

function datum(v: unknown): string | null {
  if (typeof v !== "string" || !DATUM.test(v)) return null;
  // Gueltiger Kalendertag? "2026-02-30" wuerde Date stillschweigend verschieben.
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}

function tageZwischen(von: string, bis: string): number {
  return Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86_400_000);
}

function verlaufAus(v: unknown): { verlauf: WorkoutVerlauf | null; fehler?: string } {
  if (v == null) return { verlauf: null };
  if (!istObj(v)) return { verlauf: null, fehler: "verlauf ist kein Objekt" };
  const schrittSek = zahl(v.schrittSek);
  const startAt = zeit(v.startAt);
  if (!schrittSek || schrittSek <= 0 || !startAt) return { verlauf: null, fehler: "verlauf ohne schrittSek/startAt" };
  if (!istObj(v.reihen)) return { verlauf: null, fehler: "verlauf ohne reihen" };
  const reihen: Record<string, (number | null)[]> = {};
  let punkte = 0;
  for (const [name, werte] of Object.entries(v.reihen)) {
    if (!Array.isArray(werte)) continue;
    const r = werte.map((w) => (typeof w === "number" && Number.isFinite(w) ? w : null));
    punkte += r.length;
    if (punkte > HC_GRENZEN.verlaufPunkte) return { verlauf: null, fehler: `verlauf ueber ${HC_GRENZEN.verlaufPunkte} Punkte` };
    reihen[name.slice(0, 40)] = r;
  }
  return { verlauf: { schrittSek, startAt: startAt.toISOString(), reihen } };
}

function zeitraum(roh: Obj): { start: Date; ende: Date } | { grund: string } {
  const start = zeit(roh.start);
  const ende = zeit(roh.ende);
  if (!start || !ende) return { grund: "start/ende unlesbar" };
  if (ende.getTime() < start.getTime()) return { grund: "ende vor start" };
  return { start, ende };
}

function einheitAus(roh: unknown): { einheit: HcEinheit } | HcAbgelehnt {
  if (!istObj(roh)) return { id: "?", grund: "kein Objekt" };
  const id = kennung(roh.id);
  if (!id) return { id: String(roh.id ?? "?").slice(0, 64), grund: "id fehlt oder unzulaessig" };
  const z = zeitraum(roh);
  if ("grund" in z) return { id, grund: z.grund };
  const dauerSek = (z.ende.getTime() - z.start.getTime()) / 1000;
  if (dauerSek > 24 * 3600) return { id, grund: "Einheit ueber 24 Stunden" };
  const stub = roh.stub === true;
  const basis = {
    id,
    stub,
    herkunft: text(roh.herkunft, 160),
    geraet: text(roh.geraet, 120),
    start: z.start,
    ende: z.ende,
    startOffsetMin: offset(roh.startOffsetMin),
  };
  if (stub) {
    return {
      einheit: {
        ...basis,
        typ: "",
        titel: null,
        aktivSek: null,
        distanzM: null,
        kcal: null,
        hoehenmeterAuf: null,
        pulsMittel: null,
        pulsMax: null,
        leistungMittel: null,
        verlauf: null,
      },
    };
  }
  const typ = text(roh.typ, 60);
  if (!typ) return { id, grund: "typ fehlt" };
  if (dauerSek <= 0) return { id, grund: "Einheit ohne Dauer" };
  const { verlauf, fehler } = verlaufAus(roh.verlauf);
  if (fehler) return { id, grund: fehler };
  const aktivSek = nichtNegativ(roh.aktivSek);
  return {
    einheit: {
      ...basis,
      typ,
      titel: text(roh.titel, 120),
      // Mehr Bewegungszeit als Spanne kann es nicht geben — dann gilt die Spanne.
      aktivSek: aktivSek != null && aktivSek > 0 && aktivSek <= dauerSek ? aktivSek : null,
      distanzM: nichtNegativ(roh.distanzM),
      kcal: nichtNegativ(roh.kcal),
      hoehenmeterAuf: nichtNegativ(roh.hoehenmeterAuf),
      pulsMittel: nichtNegativ(roh.pulsMittel),
      pulsMax: nichtNegativ(roh.pulsMax),
      leistungMittel: nichtNegativ(roh.leistungMittel),
      verlauf,
    },
  };
}

function nachtAus(roh: unknown): { nacht: HcNacht } | HcAbgelehnt {
  if (!istObj(roh)) return { id: "?", grund: "kein Objekt" };
  const id = kennung(roh.id);
  if (!id) return { id: String(roh.id ?? "?").slice(0, 64), grund: "id fehlt oder unzulaessig" };
  const z = zeitraum(roh);
  if ("grund" in z) return { id, grund: z.grund };
  if (z.ende.getTime() - z.start.getTime() > 24 * 3600 * 1000) return { id, grund: "Nacht ueber 24 Stunden" };
  const phasenRoh = Array.isArray(roh.phasen) ? roh.phasen : [];
  if (phasenRoh.length > HC_GRENZEN.phasenJeNacht) return { id, grund: `ueber ${HC_GRENZEN.phasenJeNacht} Phasen` };
  const phasen: HcPhase[] = [];
  for (const p of phasenRoh) {
    if (!istObj(p)) continue;
    const pz = zeitraum(p);
    if ("grund" in pz) continue;
    const stufe = text(p.stufe, 20)?.toUpperCase() ?? "";
    // Eine unbekannte Stufe (ein neues Health Connect) zaehlt als UNKNOWN —
    // sie verschwindet nicht, wird aber auch nicht als Schlaf gerechnet.
    phasen.push({ start: pz.start, ende: pz.ende, stufe: (HC_SCHLAFSTUFEN as readonly string[]).includes(stufe) ? (stufe as HcSchlafstufe) : "UNKNOWN" });
  }
  return {
    nacht: {
      id,
      herkunft: text(roh.herkunft, 160),
      geraet: text(roh.geraet, 120),
      start: z.start,
      ende: z.ende,
      endeOffsetMin: offset(roh.endeOffsetMin),
      phasen,
    },
  };
}

function messungAus(roh: unknown): { messung: HcMessung } | HcAbgelehnt {
  if (!istObj(roh)) return { id: "?", grund: "kein Objekt" };
  const id = kennung(roh.id);
  if (!id) return { id: String(roh.id ?? "?").slice(0, 64), grund: "id fehlt oder unzulaessig" };
  const art = text(roh.art, 30);
  if (!art || !(HC_MESSARTEN as readonly string[]).includes(art)) return { id, grund: `unbekannte Messart ${art ?? "?"}` };
  const z = zeit(roh.zeit);
  if (!z) return { id, grund: "zeit unlesbar" };
  const wert = zahl(roh.wert);
  if (wert == null) return { id, grund: "wert fehlt" };
  return {
    messung: {
      id,
      herkunft: text(roh.herkunft, 160),
      geraet: text(roh.geraet, 120),
      art: art as HcMessart,
      zeit: z,
      offsetMin: offset(roh.offsetMin),
      wert,
    },
  };
}

function tagAus(roh: unknown): HcTag | null {
  if (!istObj(roh)) return null;
  const d = datum(roh.datum);
  if (!d) return null;
  const schritte = nichtNegativ(roh.schritte);
  const aktivKcal = nichtNegativ(roh.aktivKcal);
  const herkunft = (Array.isArray(roh.herkunft) ? roh.herkunft : [])
    .map((h) => text(h, 160))
    .filter((h): h is string => h !== null)
    .slice(0, 10);
  return {
    datum: d,
    schritte: schritte != null ? Math.round(schritte) : null,
    aktivKcal: aktivKcal != null ? Math.round(aktivKcal) : null,
    herkunft,
  };
}

export function parseHcBatch(body: unknown): HcBatchErgebnis {
  if (!istObj(body)) return { ok: false, fehler: "Rumpf ist kein JSON-Objekt." };
  if (body.format !== HC_FORMAT) return { ok: false, fehler: `format fehlt oder ist nicht ${HC_FORMAT}.` };
  const app = istObj(body.app) ? body.app : {};
  const device = istObj(body.device) ? body.device : {};
  const version = text(app.version, 40);
  if (!version) return { ok: false, fehler: "app.version fehlt." };
  const tzOffsetMin = offset(device.tzOffsetMin);
  if (tzOffsetMin == null) return { ok: false, fehler: "device.tzOffsetMin fehlt oder ist unplausibel (Minuten, -840..840)." };

  const fenster = istObj(body.fenster) ? body.fenster : {};
  const von = datum(fenster.von);
  const bis = datum(fenster.bis);
  if (!von || !bis) return { ok: false, fehler: "fenster.von/bis fehlen (JJJJ-MM-TT)." };
  const spanne = tageZwischen(von, bis);
  if (spanne < 0) return { ok: false, fehler: "fenster.bis liegt vor fenster.von." };
  if (spanne > HC_GRENZEN.fensterTage) return { ok: false, fehler: `fenster ueber ${HC_GRENZEN.fensterTage} Tage.` };

  const v = istObj(body.vollstaendig) ? body.vollstaendig : {};
  // Nur ein ausdrueckliches true zaehlt — im Zweifel wird nichts geloescht.
  const vollstaendig: HcVollstaendig = {
    einheiten: v.einheiten === true,
    naechte: v.naechte === true,
    messungen: v.messungen === true,
    tage: v.tage === true,
  };

  const liste = (k: string) => (Array.isArray(body[k]) ? (body[k] as unknown[]) : []);
  const einheitenRoh = liste("einheiten");
  const naechteRoh = liste("naechte");
  const messungenRoh = liste("messungen");
  const tageRoh = liste("tage");
  if (einheitenRoh.length > HC_GRENZEN.einheiten) return { ok: false, fehler: `einheiten ueber ${HC_GRENZEN.einheiten} — Batch teilen.` };
  if (naechteRoh.length > HC_GRENZEN.naechte) return { ok: false, fehler: `naechte ueber ${HC_GRENZEN.naechte} — Batch teilen.` };
  if (messungenRoh.length > HC_GRENZEN.messungen) return { ok: false, fehler: `messungen ueber ${HC_GRENZEN.messungen} — Batch teilen.` };
  if (tageRoh.length > HC_GRENZEN.tage) return { ok: false, fehler: `tage ueber ${HC_GRENZEN.tage}.` };

  const abgelehnt: HcAbgelehnt[] = [];
  // Dieselbe Kennung zweimal: die spaetere gewinnt — dasselbe Ergebnis wie
  // zwei getrennte Laeufe.
  const einheiten = new Map<string, HcEinheit>();
  for (const roh of einheitenRoh) {
    const r = einheitAus(roh);
    if ("einheit" in r) einheiten.set(r.einheit.id, r.einheit);
    else abgelehnt.push(r);
  }
  const naechte = new Map<string, HcNacht>();
  for (const roh of naechteRoh) {
    const r = nachtAus(roh);
    if ("nacht" in r) naechte.set(r.nacht.id, r.nacht);
    else abgelehnt.push(r);
  }
  const messungen = new Map<string, HcMessung>();
  for (const roh of messungenRoh) {
    const r = messungAus(roh);
    if ("messung" in r) messungen.set(r.messung.id, r.messung);
    else abgelehnt.push(r);
  }
  const tage = new Map<string, HcTag>();
  for (const roh of tageRoh) {
    const t = tagAus(roh);
    if (t) tage.set(t.datum, t);
  }

  const protokoll: ProtokollEintrag[] = liste("protokoll")
    .slice(-HC_GRENZEN.protokoll)
    .map((e): ProtokollEintrag | null => {
      if (!istObj(e)) return null;
      const at = zeit(e.at);
      const trigger = text(e.trigger, 40);
      const ergebnis = text(e.ergebnis, 200);
      if (!at || !trigger || !ergebnis) return null;
      return { at: at.toISOString(), trigger, dauerMs: zahl(e.dauerMs), samples: zahl(e.samples), ergebnis };
    })
    .filter((e): e is ProtokollEintrag => e !== null);

  return {
    ok: true,
    batch: {
      app: { version, build: text(app.build, 40), android: text(app.android, 40) },
      device: { tzOffsetMin, model: text(device.model, 80), hersteller: text(device.hersteller, 80) },
      trigger: text(body.trigger, 40) ?? "unbekannt",
      fenster: { von, bis },
      vollstaendig,
      einheiten: [...einheiten.values()],
      naechte: [...naechte.values()],
      messungen: [...messungen.values()],
      tage: [...tage.values()],
      protokoll,
    },
    abgelehnt,
  };
}
