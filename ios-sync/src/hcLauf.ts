// Ein Sync-Lauf auf ANDROID — die Reihenfolge, das Fenster, die Stub-Regel.
//
// Wie lauf.ts kennt diese Datei weder Health Connect noch das Dateisystem
// noch fetch: alles kommt als Adapter herein (hc, upload). Pruefbar mit
// node:test (tests/hcLauf.test.mjs); hc.ts liefert den echten Adapter.
//
// DIE REGELN, an denen alles haengt:
//   1. Gespeichert wird auf dem Telefon nur, WAS schon geschickt ist
//      (Kennung → letzte Aenderung in Health Connect) — keine
//      Gesundheitsdaten. Fortgeschrieben wird das erst, wenn der Server den
//      Upload bestaetigt hat; ein abgebrochener Lauf verliert nichts.
//   2. Jeder Lauf liest ein Fenster (normal acht Tage, beim ersten Lauf so
//      weit, wie Health Connect zurueckreicht). Was darin schon geschickt
//      und unveraendert ist, geht nur als Kennung (Stub) — die Pulskurven
//      einer Woche bei jedem Lauf neu zu lesen, kostete Dutzende Abfragen.
//   3. `vollstaendig` meldet je Art, ob sie GANZ gelesen ist. Nur dann loescht
//      der Server im Fenster, was fehlt. Eine Art ohne Freigabe oder mit
//      Lesefehler ist unvollstaendig — sonst loeschte ein entzogenes Recht
//      die Trainings der Woche.
//   4. Reicht die Zeit nicht fuer alle neuen Einheiten, geht eine GEAENDERTE
//      als Stub (sie bleibt beim Server stehen und kommt naechstes Mal ganz),
//      eine NEUE gar nicht. Und das Fenster wird erst schmal, wenn der erste
//      Lauf alles abgeliefert hat.

import type { Kopplung } from "./kopplung";
import type { WireProtokoll } from "./wire";
import {
  HC_FORMAT,
  lokalesDatum,
  tagesBeginn,
  teileHcBatch,
  verschiebeDatum,
  type HcMessart,
  type HcServerAntwort,
  type HcWireBatch,
  type HcWireEinheit,
  type HcWireMessung,
  type HcWireNacht,
  type HcWireTag,
} from "./hcWire";

/** Erster Lauf ohne Freigabe fuer die Vergangenheit: Health Connect gibt 30 Tage vor der ersten Freigabe her. */
export const ERST_FENSTER_TAGE = 30;
/** Erster Lauf MIT der Freigabe fuer die Vergangenheit: 90 Tage — die Trainingslast braucht 42 zum Einschwingen. */
export const ERST_FENSTER_TAGE_HISTORIE = 90;
/** Normales Fenster, falls der Server keines nennt (lib/healthConnect/verarbeite.ts HC_FENSTER_TAGE). */
export const FENSTER_TAGE_VORGABE = 8;
/** Vercels Grenze liegt bei ~4.5 MB; wie die iOS-App teilen wir bei 2 MB. */
export const MAX_BYTES = 2_000_000;
const PROTOKOLL_MAX = 50;

/** Was die App lesen darf — je Art, wie Health Connect es freigibt. */
export type HcFreigabe =
  | "einheiten"
  | "naechte"
  | "puls"
  | "distanz"
  | "aktivKcal"
  | "hoehe"
  | "leistung"
  | "ruhepuls"
  | "hrv"
  | "gewicht"
  | "koerperfett"
  | "vo2max"
  | "spo2"
  | "atemfrequenz"
  | "schritte"
  | "historie"
  | "hintergrund";

export const MESSART_FREIGABE: Readonly<Record<HcMessart, HcFreigabe>> = {
  ruhepuls: "ruhepuls",
  hrv_rmssd: "hrv",
  gewicht: "gewicht",
  koerperfett: "koerperfett",
  vo2max: "vo2max",
  spo2: "spo2",
  atemfrequenz: "atemfrequenz",
};

/** Eine Einheit, wie der Adapter sie liefert: dazu, wann Health Connect sie zuletzt geaendert hat. */
export type HcRohEinheit = HcWireEinheit & { geaendert: string };

export type HcStatus = "ok" | "fehlt" | "update" | "nein";

export type HcAdapter = {
  status(): Promise<HcStatus>;
  freigaben(): Promise<Set<HcFreigabe>>;
  einheiten(von: Date, bis: Date): Promise<HcRohEinheit[]>;
  /** Kennzahlen und Verlauf einer Einheit — nur, was freigegeben ist. */
  details(e: HcRohEinheit, freigaben: Set<HcFreigabe>): Promise<Partial<HcWireEinheit>>;
  naechte(von: Date, bis: Date): Promise<HcWireNacht[]>;
  /** Messungen der Arten; SpO2 und Atmung als ein Wert je Nacht (siehe hc.ts). */
  messungen(von: Date, bis: Date, arten: HcMessart[], naechte: HcWireNacht[]): Promise<HcWireMessung[]>;
  /** Entdoppelte Tageszaehler je lokalem Tag. */
  tage(vonDatum: string, bisDatum: string, mitKcal: boolean): Promise<HcWireTag[]>;
};

export type HcZustand = {
  /** Kennung → letzte Aenderung in Health Connect, fuer jede GANZ geschickte Einheit. */
  gesendet: Record<string, string>;
  /** Der erste Lauf hat alles im ersten Fenster abgeliefert — ab dann das schmale Fenster. */
  erstLaufFertig: boolean;
  fensterTage: number;
  letzterErfolgAt: string | null;
  /** Wie viele Eintraege insgesamt angekommen sind (Anzeige). */
  gesamt: number;
  protokoll: WireProtokoll[];
  tokenUngueltig: boolean;
  /** Was beim letzten Lauf freigegeben war (Anzeige, Hinweise). */
  freigaben: HcFreigabe[];
  hintergrundLaeufe: number;
  letzterHintergrundAt: string | null;
};

export function leererHcZustand(): HcZustand {
  return {
    gesendet: {},
    erstLaufFertig: false,
    fensterTage: FENSTER_TAGE_VORGABE,
    letzterErfolgAt: null,
    gesamt: 0,
    protokoll: [],
    tokenUngueltig: false,
    freigaben: [],
    hintergrundLaeufe: 0,
    letzterHintergrundAt: null,
  };
}

/**
 * Nach einer NEUEN Kopplung: die Sperre nach einem 401 faellt, und die Liste
 * des Geschickten auch — ein neuer Code kann ein anderes Konto sein, und das
 * hat von alledem nichts.
 */
export function nachNeuerHcKopplung(z: HcZustand): HcZustand {
  return { ...z, tokenUngueltig: false, gesendet: {}, erstLaufFertig: false };
}

export type HcUploadErgebnis = { ok: true; antwort: HcServerAntwort } | { ok: false; fehler: string; status?: number };

export type HcLaufOptionen = {
  trigger: string;
  kopplung: Kopplung | null;
  zustand: HcZustand;
  hc: HcAdapter;
  upload: (k: Kopplung, b: HcWireBatch, fristMs: number) => Promise<HcUploadErgebnis>;
  app: HcWireBatch["app"];
  device: HcWireBatch["device"];
  /** Zeit fuer das Lesen der Einheiten-Details; danach gehen die uebrigen als Stub oder spaeter. */
  zeitbudgetMs: number;
  uploadFristMs: number;
  maxBytes?: number;
  jetzt?: () => Date;
};

export type HcLaufErgebnis = { zustand: HcZustand; eintrag: WireProtokoll; mehr: boolean };

function protokolliere(z: HcZustand, e: WireProtokoll): HcZustand {
  return { ...z, protokoll: [...z.protokoll, e].slice(-PROTOKOLL_MAX) };
}

function fehlerText(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 120);
}

const STATUS_TEXT: Record<Exclude<HcStatus, "ok">, string> = {
  fehlt: "Health Connect fehlt — im Play Store installieren",
  update: "Health Connect braucht ein Update — im Play Store aktualisieren",
  nein: "Health Connect gibt es auf diesem Gerät nicht",
};

export async function hcLauf(o: HcLaufOptionen): Promise<HcLaufErgebnis> {
  const jetzt = o.jetzt ?? (() => new Date());
  const t0 = jetzt().getTime();
  let z = o.zustand;
  const ende = (ergebnis: string, mehr = false, anzahl: number | null = null): HcLaufErgebnis => {
    const eintrag: WireProtokoll = { at: jetzt().toISOString(), trigger: o.trigger, dauerMs: jetzt().getTime() - t0, samples: anzahl, ergebnis };
    return { zustand: protokolliere(z, eintrag), eintrag, mehr };
  };

  const kopplung = o.kopplung;
  if (!kopplung) return ende("nicht gekoppelt");
  if (z.tokenUngueltig) return ende("Token abgewiesen — in Sniixx unter Verbindungen neu koppeln");

  let status: HcStatus;
  try {
    status = await o.hc.status();
  } catch (e) {
    return ende(`Health Connect nicht erreichbar: ${fehlerText(e)}`);
  }
  if (status !== "ok") return ende(STATUS_TEXT[status]);

  let freigaben: Set<HcFreigabe>;
  try {
    freigaben = await o.hc.freigaben();
  } catch (e) {
    return ende(`Freigaben nicht lesbar: ${fehlerText(e)}`);
  }
  z = { ...z, freigaben: [...freigaben].sort() };
  const hatDaten = ["einheiten", "naechte", "ruhepuls", "hrv", "gewicht", "schritte"].some((f) => freigaben.has(f as HcFreigabe));
  if (!hatDaten) return ende("keine Freigabe — in der App „Alle freigeben“ antippen");

  // ── Fenster ────────────────────────────────────────────────────────────
  const tz = o.device.tzOffsetMin;
  const heute = lokalesDatum(jetzt(), tz);
  const tage = z.erstLaufFertig ? Math.max(1, z.fensterTage) : freigaben.has("historie") ? ERST_FENSTER_TAGE_HISTORIE : ERST_FENSTER_TAGE;
  const vonDatum = verschiebeDatum(heute, -(tage - 1));
  const von = tagesBeginn(vonDatum, tz);
  const bis = jetzt();

  const vollstaendig = { einheiten: false, naechte: false, messungen: false, tage: false };
  const fehler: string[] = [];

  // ── Einheiten ─────────────────────────────────────────────────────────
  const einheiten: HcWireEinheit[] = [];
  /** Kennung → Aenderung der Einheiten, die in DIESEM Lauf ganz gehen. */
  const ganz = new Map<string, string>();
  let aufgeschoben = 0;
  if (freigaben.has("einheiten")) {
    try {
      const roh = await o.hc.einheiten(von, bis);
      for (const e of roh) {
        const bisher = z.gesendet[e.id];
        const { geaendert, ...wire } = e;
        if (bisher === geaendert) {
          einheiten.push({ id: e.id, stub: true, herkunft: e.herkunft, geraet: e.geraet, start: e.start, ende: e.ende, startOffsetMin: e.startOffsetMin });
          continue;
        }
        if (jetzt().getTime() - t0 > o.zeitbudgetMs) {
          aufgeschoben++;
          // Geaendert, aber keine Zeit mehr: als Stub halten, damit der
          // Server sie nicht loescht; die neue Fassung kommt beim naechsten Lauf.
          if (bisher !== undefined) einheiten.push({ id: e.id, stub: true, herkunft: e.herkunft, geraet: e.geraet, start: e.start, ende: e.ende, startOffsetMin: e.startOffsetMin });
          continue;
        }
        try {
          const details = await o.hc.details(e, freigaben);
          einheiten.push({ ...wire, ...details });
        } catch (err) {
          // Ohne Details geht sie trotzdem — Dauer, Typ und Herkunft stehen
          // im Datensatz selbst; Puls und Distanz fehlen dann eben.
          fehler.push(`Details ${e.id.slice(0, 8)}: ${fehlerText(err)}`);
          einheiten.push(wire);
        }
        ganz.set(e.id, geaendert);
      }
      vollstaendig.einheiten = true;
    } catch (err) {
      fehler.push(`Trainings: ${fehlerText(err)}`);
    }
  }

  // ── Naechte ───────────────────────────────────────────────────────────
  // Einen Tag frueher anfangen: die Nacht zum ersten Tag des Fensters
  // beginnt am Abend davor.
  let naechte: HcWireNacht[] = [];
  if (freigaben.has("naechte")) {
    try {
      naechte = await o.hc.naechte(new Date(von.getTime() - 86_400_000), bis);
      vollstaendig.naechte = true;
    } catch (err) {
      fehler.push(`Schlaf: ${fehlerText(err)}`);
    }
  }

  // ── Messungen ─────────────────────────────────────────────────────────
  let messungen: HcWireMessung[] = [];
  const arten = (Object.keys(MESSART_FREIGABE) as HcMessart[]).filter((a) => freigaben.has(MESSART_FREIGABE[a]));
  if (arten.length > 0) {
    try {
      messungen = await o.hc.messungen(new Date(von.getTime() - 86_400_000), bis, arten, naechte);
      vollstaendig.messungen = true;
    } catch (err) {
      fehler.push(`Messwerte: ${fehlerText(err)}`);
    }
  }

  // ── Tageszaehler ──────────────────────────────────────────────────────
  let tageZaehler: HcWireTag[] = [];
  if (freigaben.has("schritte")) {
    try {
      tageZaehler = await o.hc.tage(vonDatum, heute, freigaben.has("aktivKcal"));
      vollstaendig.tage = true;
    } catch (err) {
      fehler.push(`Schritte: ${fehlerText(err)}`);
    }
  }

  // ── Senden ────────────────────────────────────────────────────────────
  const batch: HcWireBatch = {
    format: HC_FORMAT,
    app: o.app,
    device: o.device,
    trigger: o.trigger,
    fenster: { von: vonDatum, bis: heute },
    vollstaendig,
    einheiten,
    naechte,
    messungen,
    tage: tageZaehler,
    protokoll: z.protokoll.slice(-10),
  };
  const stuecke = teileHcBatch(batch, o.maxBytes ?? MAX_BYTES);
  let gesendet = { ...z.gesendet };
  let letzteAntwort: HcServerAntwort | null = null;
  for (const stueck of stuecke) {
    const r = await o.upload(kopplung, stueck, o.uploadFristMs);
    if (!r.ok) {
      if (r.status === 401) {
        z = { ...z, tokenUngueltig: true };
        return ende("Token abgewiesen — in Sniixx unter Verbindungen neu koppeln");
      }
      // Was schon bestaetigt ist, bleibt bestaetigt; der Rest kommt erneut.
      z = { ...z, gesendet };
      return ende(`Upload fehlgeschlagen: ${r.fehler}`, true);
    }
    for (const e of stueck.einheiten) {
      if (e.stub) continue;
      const g = ganz.get(e.id);
      if (g !== undefined) gesendet[e.id] = g;
    }
    // Was der Server als unveraendert gemeldet bekam, aber nicht hat: beim
    // naechsten Lauf ganz schicken.
    for (const id of r.antwort.einheiten.fehlend) delete gesendet[id];
    letzteAntwort = r.antwort;
  }

  // Kennungen ausserhalb des Fensters vergessen — sie kommen nie wieder,
  // und die Liste soll nicht ueber Jahre wachsen.
  const imFenster = new Set(einheiten.map((e) => e.id));
  if (vollstaendig.einheiten) gesendet = Object.fromEntries(Object.entries(gesendet).filter(([id]) => imFenster.has(id)));

  const anzahl = einheiten.filter((e) => !e.stub).length + naechte.length + messungen.length + tageZaehler.length;
  // Schmal wird das Fenster erst, wenn das erste ALLES abgeliefert hat: jede
  // freigegebene Art ganz gelesen, keine Einheit aufgeschoben. Sonst fielen
  // die aelteren Tage des ersten Fensters fuer immer heraus.
  const allesDa =
    aufgeschoben === 0 &&
    (!freigaben.has("einheiten") || vollstaendig.einheiten) &&
    (!freigaben.has("naechte") || vollstaendig.naechte) &&
    (arten.length === 0 || vollstaendig.messungen) &&
    (!freigaben.has("schritte") || vollstaendig.tage);
  z = {
    ...z,
    gesendet,
    erstLaufFertig: z.erstLaufFertig || allesDa,
    fensterTage: letzteAntwort?.fensterTage && letzteAntwort.fensterTage > 0 ? letzteAntwort.fensterTage : z.fensterTage,
    letzterErfolgAt: jetzt().toISOString(),
    gesamt: z.gesamt + anzahl,
  };
  const neu = einheiten.filter((e) => !e.stub).length;
  const teile = [
    neu > 0 ? `${neu} ${neu === 1 ? "Training" : "Trainings"}` : null,
    naechte.length > 0 ? `${naechte.length} ${naechte.length === 1 ? "Nacht" : "Nächte"}` : null,
    messungen.length > 0 ? `${messungen.length} Messwerte` : null,
    tageZaehler.length > 0 ? `${tageZaehler.length} Tage` : null,
  ].filter(Boolean);
  const text = [
    teile.length > 0 ? `ok — ${teile.join(", ")}` : "ok — nichts Neues",
    aufgeschoben > 0 ? `${aufgeschoben} beim nächsten Lauf` : null,
    fehler.length > 0 ? `nicht lesbar: ${fehler.join("; ")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return ende(text.slice(0, 200), aufgeschoben > 0, anzahl);
}
