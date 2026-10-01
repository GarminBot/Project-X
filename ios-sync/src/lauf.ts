// Ein Sync-Lauf — die Reihenfolge, die Anker-Regel, das Zeitbudget.
//
// Diese Datei kennt weder HealthKit noch das Dateisystem noch fetch: alles
// kommt als Adapter herein (hk, speicher, upload). Damit ist der Kern mit
// node:test pruefbar (tests/lauf.test.mjs), und sync.ts verdrahtet nur noch
// die echten Teile.
//
// DIE EINE REGEL, an der alles haengt: ein Anker wird erst fortgeschrieben,
// wenn der Server den Upload bestaetigt hat. Ein Sample, das die App gelesen,
// aber nicht abgeliefert hat, wird beim naechsten Lauf einfach nochmals
// gelesen — HealthKit ist der Speicher, nicht die App. Deshalb gibt es KEINE
// Warteschlange auf der Platte: Gesundheitsdaten liegen nirgends
// unverschluesselt herum, und ein abgebrochener Lauf verliert nichts.

import { familieAus, kuerzeVerlauf, teileSamples, type ServerAntwort, type WireBatch, type WireFamilie, type WireProtokoll, type WireSample } from "./wire";
import type { Kopplung } from "./kopplung";

export type Zustand = {
  /** HealthKit-Anker je Typ (base64 aus der Bibliothek). */
  anker: Record<string, string>;
  typesWanted: string[];
  typeUnits: Record<string, string>;
  /** Rueckblick in Tagen je Typ — nur Hochfrequenz-Typen haben einen (siehe seitFuer). */
  typeLookbackDays: Record<string, number>;
  typesAktualisiertAt: string | null;
  consentCycle: boolean;
  /** Fuer welche Typen die Freigabe schon einmal angefragt wurde. */
  freigabeGefragt: string[];
  merkmaleGesendetAt: string | null;
  /** Wo die Typen-Schleife beim letzten Lauf aufgehoert hat (Zeitbudget). */
  naechsterTypIndex: number;
  letzterErfolgAt: string | null;
  gesamtSamples: number;
  zuletztGesehen: Partial<Record<WireFamilie, string>>;
  protokoll: WireProtokoll[];
  /** Der Server hat das Token abgewiesen — neu koppeln. */
  tokenUngueltig: boolean;
  /** Typen, fuer die Background Delivery nativ eingerichtet ist (hintergrund.ts). */
  hintergrundTypen: string[];
  /** Wie oft iOS die App wegen neuer Health-Daten geweckt hat. */
  hintergrundWecker: number;
  letzterHintergrundAt: string | null;
};

/**
 * Was HealthKit in requestAuthorization annimmt. Korrelationstypen NICHT:
 * "Authorization to read the following types is disallowed:
 * HKCorrelationTypeIdentifierBloodPressure" ist eine NSInvalidArgumentException
 * — und die Bibliothek faengt sie nicht ab, die App ist sofort weg (Geraet,
 * 07.09.2026, EXC_BREAKPOINT in CoreModule.requestAuthorization). Gelesen
 * werden Korrelationen ueber ihre Bestandteile; systolisch/diastolisch stehen
 * selbst in der Liste, die Korrelations-Abfrage braucht nur deren Freigabe.
 */
/**
 * Startdatum-Filter fuer einen Typ. Der Server nennt je Hochfrequenz-Typ einen
 * Rueckblick in Tagen (typeLookbackDays, 90 — Entscheid 07.09.2026: Puls,
 * Energie und Distanz schreibt die Watch minuetlich, die volle Historie waeren
 * dutzende Laeufe a 20 MB). Ohne Eintrag: kein Filter, volle Historie.
 *
 * Der Filter gilt bei JEDER Abfrage, nicht nur der ersten: HealthKit-Anker
 * zaehlen die Einfuegereihenfolge, nicht das Datum — ein spaeter eingetragener
 * alter Wert (Import einer anderen App) faellt damit ebenfalls durchs Fenster.
 * Ein aelterer Zustand ohne das Feld (vor dem 07.09.) verhaelt sich wie ohne
 * Fenster, bis der naechste Handshake es bringt.
 */
export function seitFuer(z: Pick<Zustand, "typeLookbackDays">, type: string, jetzt: Date): Date | null {
  const tage = (z.typeLookbackDays ?? {})[type];
  if (!Number.isFinite(tage) || tage <= 0) return null;
  return new Date(jetzt.getTime() - tage * 86_400_000);
}

export function freigabeTypen(types: string[]): string[] {
  return types.filter((t) => familieAus(t) !== "correlation");
}

export function leererZustand(): Zustand {
  return {
    anker: {},
    typesWanted: [],
    typeUnits: {},
    typeLookbackDays: {},
    typesAktualisiertAt: null,
    consentCycle: false,
    freigabeGefragt: [],
    merkmaleGesendetAt: null,
    naechsterTypIndex: 0,
    letzterErfolgAt: null,
    gesamtSamples: 0,
    zuletztGesehen: {},
    protokoll: [],
    tokenUngueltig: false,
    hintergrundTypen: [],
    hintergrundWecker: 0,
    letzterHintergrundAt: null,
  };
}

/**
 * Der Zustand nach einer NEUEN Kopplung: die Sperre nach einem 401 faellt,
 * die Anker bleiben (derselbe Server, dasselbe iPhone; Doppeltes entdoppelt
 * der Server an der UUID).
 *
 * Bis zum 25.09.2026 schrieb Koppeln nur den Schluesselbund. Nach einem 401
 * blieb tokenUngueltig stehen, und jeder Lauf brach vor dem Upload ab — der
 * Hinweis "bitte neu koppeln" half also nicht, nur "Entkoppeln" und dann
 * koppeln. Beim Umzug der App auf app.sniixx.com trifft genau das jedes
 * gekoppelte iPhone.
 */
export function nachNeuerKopplung(z: Zustand): Zustand {
  return { ...z, tokenUngueltig: false };
}

export type Abfrage = { samples: WireSample[]; deleted: string[]; anker: string | null; fehler?: string };

export type HkAdapter = {
  verfuegbar(): boolean;
  /**
   * Sind Health-Daten JETZT lesbar? Bei gesperrtem iPhone nicht: jede Abfrage
   * scheitert dann (errorDatabaseInaccessible), und was die Watch waehrenddessen
   * schreibt, liegt bis zum Entsperren in einer temporaeren Datei. Fehlt die
   * Methode (Attrappen), gilt: lesbar.
   */
  lesbar?(): boolean;
  /** Fragt die Leserechte an; false = abgelehnt (die Abfragen liefern dann leer). */
  freigabe(types: string[]): Promise<boolean>;
  /** `seit`: Startdatum-Filter (Erst-Sync-Fenster der Hochfrequenz-Typen), sonst null. */
  quantity(type: string, anker: string | null, limit: number, unit: string | null, seit: Date | null): Promise<Abfrage>;
  category(type: string, anker: string | null, limit: number): Promise<Abfrage>;
  /** Korrelationen (Blutdruck = systolisch + diastolisch): die Bestandteile stehen in metadata.objekte. */
  correlation(type: string, anker: string | null, limit: number): Promise<Abfrage>;
  workouts(anker: string | null, limit: number): Promise<Abfrage>;
  /** Einmalige Angaben (Geburtsdatum, Geschlecht …) als Samples. */
  merkmale(types: string[]): Promise<WireSample[]>;
};

export type UploadErgebnis = { ok: true; antwort: ServerAntwort } | { ok: false; fehler: string; status?: number };

export type LaufOptionen = {
  trigger: string;
  kopplung: Kopplung | null;
  zustand: Zustand;
  hk: HkAdapter;
  upload: (k: Kopplung, batch: WireBatch, fristMs?: number) => Promise<UploadErgebnis>;
  app: WireBatch["app"];
  device: WireBatch["device"];
  jetzt?: () => Date;
  /** Wie lange der Lauf HealthKit abfragen darf, bevor er hochlaedt. */
  zeitbudgetMs?: number;
  /** Frist je Upload — im 25-Sekunden-Hintergrundfenster deutlich kuerzer. */
  uploadFristMs?: number;
  /** Samples je Abfrage — der Server nimmt 5000, die App teilt bei 2000. */
  abfrageLimit?: number;
  /** Obergrenze je Lauf, damit ein Erst-Sync ueber Jahre nicht den Speicher sprengt. */
  maxSamplesJeLauf?: number;
  /**
   * Eine veraltete Typenliste (> 24 h) vor dem Lesen auffrischen? Kostet einen
   * Upload — im Hintergrundfenster zu teuer, dort false. Fehlt die Liste
   * ganz, wird sie immer geholt (ohne sie gibt es nichts zu lesen).
   */
  typenAuffrischen?: boolean;
  /** Merkmale (Geburtsdatum …) mitschicken, wenn faellig? Im Hintergrund false. */
  merkmale?: boolean;
  /** Wird ans Protokoll-Ergebnis gehaengt (z.B. "Wecker nach 1.8 s Start"). */
  zusatz?: string;
  /**
   * Typen, die zuerst gelesen werden — die, deren Ereignis die App geweckt
   * hat. Im 25-Sekunden-Fenster entscheidet die Reihenfolge, was es noch
   * zum Server schafft.
   */
  vorrang?: readonly string[];
};

/**
 * Immer vorn, vor dem Rundlauf: zuerst die Nacht — klein (20-40 Samples) und am
 * Morgen das, worauf die Morgennachricht wartet —, dann die Workouts (ihr
 * Verlauf braucht am laengsten und darf nicht als letztes am Budget
 * scheitern). Bis zum 01.10.2026 standen nur die Workouts vorn; ein Workout mit
 * langem Pulsverlauf konnte im 5-s-Fenster beim ersten Entsperren die Nacht
 * verdraengen.
 */
export const IMMER_VORN = ["HKCategoryTypeIdentifierSleepAnalysis", "HKWorkoutTypeIdentifier"] as const;

/**
 * Das Protokoll-Ergebnis eines Laufs bei gesperrtem iPhone. Bis zum 01.10.2026
 * stand dort "nichts Neues": 14 Laeufe pro Nacht, jeder ohne jede Chance,
 * etwas zu lesen — und die App zeigte morgens "Letzter Lauf 05:53" als waere
 * um 05:53 synchronisiert worden.
 */
export const GESPERRT = "gesperrt — iPhone gesperrt, Health-Daten erst nach dem Entsperren lesbar";

export function istGesperrt(e: Pick<WireProtokoll, "ergebnis"> | undefined | null): boolean {
  return !!e && e.ergebnis.startsWith("gesperrt");
}

/**
 * Der letzte Lauf, der HealthKit wirklich lesen konnte — fuer die Anzeige und
 * fuer die Frage "ist der letzte Lauf alt genug fuer einen neuen?". Ein
 * gesperrter Versuch um 05:53 darf den Lauf beim Oeffnen um 05:56 nicht
 * verhindern.
 */
export function letzterLesenderLauf(z: Pick<Zustand, "protokoll">): { eintrag: WireProtokoll | null; danachGesperrt: number } {
  let danachGesperrt = 0;
  for (let i = z.protokoll.length - 1; i >= 0; i--) {
    const e = z.protokoll[i];
    if (!istGesperrt(e)) return { eintrag: e, danachGesperrt };
    danachGesperrt++;
  }
  return { eintrag: null, danachGesperrt };
}

export type LaufErgebnis = {
  zustand: Zustand;
  eintrag: WireProtokoll;
  /** true, wenn HealthKit noch mehr hatte, als in dieses Budget passte. */
  mehrDa: boolean;
};

const TYPEN_FRISCH_MS = 24 * 3600 * 1000;
const MERKMALE_FRISCH_MS = 24 * 3600 * 1000;
/** Ohne neue Samples trotzdem melden, damit der Server "zuletzt gesehen" kennt. */
const LEBENSZEICHEN_MS = 6 * 3600 * 1000;

function protokolliere(z: Zustand, e: WireProtokoll): Zustand {
  return { ...z, protokoll: [...z.protokoll, e].slice(-50) };
}

export async function lauf(o: LaufOptionen): Promise<LaufErgebnis> {
  const jetzt = o.jetzt ?? (() => new Date());
  const start = jetzt();
  const budget = o.zeitbudgetMs ?? 90_000;
  const limit = o.abfrageLimit ?? 2000;
  const maxSamples = o.maxSamplesJeLauf ?? 20_000;
  let z: Zustand = { ...o.zustand, zuletztGesehen: { ...o.zustand.zuletztGesehen }, anker: { ...o.zustand.anker } };

  const ende = (ergebnis: string, samples: number | null, mehrDa = false): LaufErgebnis => {
    const text = o.zusatz ? `${ergebnis} · ${o.zusatz}` : ergebnis;
    const eintrag: WireProtokoll = { at: start.toISOString(), trigger: o.trigger, dauerMs: jetzt().getTime() - start.getTime(), samples, ergebnis: text.slice(0, 200) };
    return { zustand: protokolliere(z, eintrag), eintrag, mehrDa };
  };

  if (!o.kopplung) return ende("nicht gekoppelt", null);
  if (z.tokenUngueltig) return ende("Token abgewiesen — bitte neu koppeln", null);
  if (!o.hk.verfuegbar()) return ende("HealthKit auf diesem Gerät nicht verfügbar", null);
  // Gesperrt: nichts lesen, nichts hochladen, keinen Zeitstempel als Erfolg
  // fortschreiben. Vorher scheiterte hier jede Abfrage einzeln, der Lauf hiess
  // "nichts Neues", und alle sechs Stunden zaehlte ein leerer Upload als
  // "zuletzt bestaetigt". Die Anker bleiben, wo sie sind — der erste Lauf nach
  // dem Entsperren liest alles nach.
  if (o.hk.lesbar && !o.hk.lesbar()) return ende(GESPERRT, null);

  const basis = (samples: WireSample[], deleted: string[], mitProtokoll: boolean): WireBatch => ({
    app: o.app,
    device: o.device,
    trigger: o.trigger,
    samples,
    deleted,
    protokoll: mitProtokoll ? z.protokoll.slice(-20) : [],
  });

  // 1) Typenliste vom Server, wenn sie fehlt oder alt ist. Der leere Batch
  //    ist zugleich das erste Lebenszeichen ("App gesehen").
  const typenAlt = !z.typesAktualisiertAt || start.getTime() - new Date(z.typesAktualisiertAt).getTime() > TYPEN_FRISCH_MS;
  if (z.typesWanted.length === 0 || (typenAlt && (o.typenAuffrischen ?? true))) {
    const r = await o.upload(o.kopplung, basis([], [], true), o.uploadFristMs);
    if (!r.ok) {
      if (r.status === 401) z = { ...z, tokenUngueltig: true };
      return ende(`Server nicht erreichbar: ${r.fehler}`, null);
    }
    z = uebernehmeAntwort(z, r.antwort, jetzt());
    if (z.typesWanted.length === 0) return ende("Server nennt keine Typen", 0);
  }

  // 2) Freigabe fuer alles, was der Server will — iOS zeigt den Dialog nur
  //    fuer Typen, die noch nie gefragt wurden. Ein "nein" ist kein Fehler:
  //    die Abfragen liefern dann leer, und der Athlet sieht auf /verbindungen,
  //    welche Typen nie ankommen.
  const neueTypen = z.typesWanted.filter((t) => !z.freigabeGefragt.includes(t));
  if (neueTypen.length > 0) {
    await o.hk.freigabe(freigabeTypen(z.typesWanted));
    z = { ...z, freigabeGefragt: [...new Set([...z.freigabeGefragt, ...z.typesWanted])] };
  }

  // 3) Abfragen — reihum ab dem Typ, bei dem der letzte Lauf aufgehoert hat,
  //    damit ein knappes Budget nicht immer dieselben ersten Typen bedient.
  const samples: WireSample[] = [];
  const deleted: string[] = [];
  const neueAnker: Record<string, string> = {};
  let mehrDa = false;
  const typen = z.typesWanted.filter((t) => familieAus(t) !== null && familieAus(t) !== "characteristic");
  // ZUERST, unabhaengig vom Rundlauf: die Nacht und die Workouts (IMMER_VORN),
  // dann die Typen, deren Ereignis die App geweckt hat. Bis zum 01.10.2026
  // standen nur die Workouts vorn — und auch das nur, wenn der Rundlauf
  // zufaellig bei 0 begann; sonst kam die Nacht dran, wann sie eben dran war.
  const vorn = [...new Set([...IMMER_VORN, ...(o.vorrang ?? [])])].filter((t) => typen.includes(t));
  const rundlauf = typen.filter((t) => !vorn.includes(t));
  const startIndex = Math.min(z.naechsterTypIndex, Math.max(0, rundlauf.length - 1));
  const reihenfolge = [...vorn, ...rundlauf.map((_, k) => rundlauf[(startIndex + k) % rundlauf.length])];
  let i = 0;
  for (; i < reihenfolge.length; i++) {
    const t = reihenfolge[i];
    if (jetzt().getTime() - start.getTime() > budget || samples.length >= maxSamples) {
      mehrDa = true;
      break;
    }
    let anker: string | null = neueAnker[t] ?? z.anker[t] ?? null;
    // Innerhalb eines Typs weiterlesen, solange die Abfrage voll zurueckkommt
    // (Erst-Sync ueber Jahre) — aber hoechstens bis Budget oder Deckel.
    for (let runde = 0; runde < 10; runde++) {
      const fam = familieAus(t);
      const r: Abfrage =
        fam === "workout" ? await o.hk.workouts(anker, limit)
        : fam === "category" ? await o.hk.category(t, anker, limit)
        : fam === "correlation" ? await o.hk.correlation(t, anker, limit)
        : await o.hk.quantity(t, anker, limit, z.typeUnits[t] ?? null, seitFuer(z, t, start));
      if (r.fehler) break; // Typ ueberspringen, Anker bleibt — naechster Lauf versucht es erneut
      samples.push(...r.samples);
      deleted.push(...r.deleted);
      if (r.anker) {
        anker = r.anker;
        neueAnker[t] = r.anker;
      }
      const voll = r.samples.length + r.deleted.length >= limit;
      if (!voll) break;
      if (jetzt().getTime() - start.getTime() > budget || samples.length >= maxSamples) {
        mehrDa = true;
        break;
      }
    }
    if (mehrDa) break;
  }
  // Der Rundlauf merkt sich, wo er stand; die Vorn-Typen zaehlen nicht mit.
  // Brach der Lauf schon bei ihnen ab, faengt der naechste Rundlauf wieder
  // an derselben Stelle an.
  const naechsterTypIndex =
    i >= reihenfolge.length ? 0 : i < vorn.length ? startIndex : (startIndex + (i - vorn.length)) % Math.max(1, rundlauf.length);

  // 4) Merkmale einmal am Tag — sie aendern sich praktisch nie.
  const merkmalTypen = z.typesWanted.filter((t) => familieAus(t) === "characteristic");
  const merkmaleAlt = !z.merkmaleGesendetAt || start.getTime() - new Date(z.merkmaleGesendetAt).getTime() > MERKMALE_FRISCH_MS;
  let merkmaleDabei = false;
  if (merkmalTypen.length > 0 && merkmaleAlt && (o.merkmale ?? true)) {
    const m = await o.hk.merkmale(merkmalTypen);
    if (m.length > 0) {
      samples.push(...m);
      merkmaleDabei = true;
    }
  }

  // 5) Hochladen — in Stuecken, jedes fuer sich; Anker erst nach dem letzten.
  const lebenszeichenFaellig = !z.letzterErfolgAt || start.getTime() - new Date(z.letzterErfolgAt).getTime() > LEBENSZEICHEN_MS;
  if (samples.length === 0 && deleted.length === 0 && !lebenszeichenFaellig) {
    z = { ...z, naechsterTypIndex };
    return ende("nichts Neues", 0, mehrDa);
  }
  const stuecke = teileSamples(samples.map((s) => kuerzeVerlauf(s)));
  if (stuecke.length === 0) stuecke.push([]);
  let angenommen = 0;
  let abgelehnt = 0;
  let letzte: ServerAntwort | null = null;
  for (let k = 0; k < stuecke.length; k++) {
    const r = await o.upload(o.kopplung, basis(stuecke[k], k === 0 ? deleted : [], k === 0), o.uploadFristMs);
    if (!r.ok) {
      if (r.status === 401) z = { ...z, tokenUngueltig: true };
      // Was schon bestaetigt wurde, ist beim Server — aber der Anker bleibt
      // trotzdem stehen: die naechste Runde liefert dieselben Samples nochmals,
      // und der Server erkennt sie an der UUID. Lieber doppelt als verloren.
      z = { ...z, naechsterTypIndex };
      return ende(`Upload fehlgeschlagen (Stueck ${k + 1}/${stuecke.length}): ${r.fehler}`, samples.length, mehrDa);
    }
    angenommen += r.antwort.accepted;
    abgelehnt += r.antwort.rejected.length;
    letzte = r.antwort;
  }

  // 6) Alles bestaetigt — jetzt erst Anker, Zaehler und Zeitstempel.
  const nowIso = jetzt().toISOString();
  const gesehen = { ...z.zuletztGesehen };
  for (const s of samples) {
    const fam = familieAus(s.type);
    if (fam && (!gesehen[fam] || s.end > gesehen[fam]!)) gesehen[fam] = s.end;
  }
  z = {
    ...z,
    anker: { ...z.anker, ...neueAnker },
    naechsterTypIndex,
    letzterErfolgAt: nowIso,
    gesamtSamples: z.gesamtSamples + angenommen,
    zuletztGesehen: gesehen,
    merkmaleGesendetAt: merkmaleDabei ? nowIso : z.merkmaleGesendetAt,
  };
  if (letzte) z = uebernehmeAntwort(z, letzte, jetzt());

  const teile = [`${angenommen} angenommen`];
  if (abgelehnt > 0) teile.push(`${abgelehnt} abgelehnt`);
  if (deleted.length > 0) teile.push(`${deleted.length} gelöscht`);
  if (mehrDa) teile.push("mehr da");
  return ende(teile.join(", "), samples.length, mehrDa);
}

function uebernehmeAntwort(z: Zustand, a: ServerAntwort, jetzt: Date): Zustand {
  const typesWanted = Array.isArray(a.typesWanted) && a.typesWanted.length > 0 ? a.typesWanted : z.typesWanted;
  return {
    ...z,
    typesWanted,
    typeUnits: a.typeUnits && typeof a.typeUnits === "object" ? a.typeUnits : z.typeUnits,
    typeLookbackDays: a.typeLookbackDays && typeof a.typeLookbackDays === "object" ? a.typeLookbackDays : z.typeLookbackDays,
    typesAktualisiertAt: jetzt.toISOString(),
    consentCycle: !!a.consent?.cycle,
    tokenUngueltig: false,
  };
}
