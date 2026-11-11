/**
 * Gemeinsame Termine — Verabredungen mit einem Trainingspartner und Laeufe
 * eines Runclubs — und ihre Aufloesung auf einen Kalendertag.
 *
 * REIN wie lib/tagesbloecke.ts: kein Import aus der Datenbank, kein Netz,
 * keine Zeitzone. Die Zeilen kommen aus db/schema.ts (partner_verabredungen,
 * runclub_laeufe), die Aufloesung liefert fuer ein Datum die Termine, die an
 * diesem Tag gelten. Genau diese Liste sehen die Plansicht (ladePlanSicht),
 * die Planung (fehlenderFixTermin) und der Coach-Kontext — EINE Aufloesung,
 * nicht drei (AUFTRAG-TRAININGSPARTNER.md, 3.1: aufgeloest, nicht kopiert).
 *
 * DREI ZEILENARTEN, wie bei tagesbloecke:
 *   Regel      weekdays gesetzt (ISO 1 = Mo … 7 = So), kein Datum
 *   einmalig   datum gesetzt, keine regelId
 *   Ausnahme   datum UND regelId — dieser eine Tag weicht ab (Status, Zeit)
 *
 * Wochentage NIE als JavaScript-Zaehlung (0 = So): die Verwechslung verschiebt
 * eine Regel um einen Tag, und das faellt erst auf, wenn jemand am falschen
 * Tag am Treffpunkt steht.
 */

import { WOCHENTAGE, wochentagIso } from "./tagesbloecke";
import { falte } from "./falte";

/** Die Struktur, die beide teilen — die Intensitaet bleibt die eigene. */
export type GemeinsamTyp = "locker" | "hart" | "lang" | "kraft";
export const GEMEINSAM_TYPEN: readonly GemeinsamTyp[] = ["locker", "hart", "lang", "kraft"] as const;

export const GEMEINSAM_TYP_LABEL: Record<GemeinsamTyp, string> = {
  locker: "locker",
  hart: "hart (Intervalle)",
  lang: "lang",
  kraft: "Kraft",
};

export function istGemeinsamTyp(v: unknown): v is GemeinsamTyp {
  return typeof v === "string" && (GEMEINSAM_TYPEN as readonly string[]).includes(v);
}

/**
 * Abschnitt 1 des Auftrags, als Tabelle: was zu zweit funktioniert und warum.
 * Steht hier, weil Seite und Coach-Kontext dieselbe Erklaerung zeigen sollen.
 */
export const GEMEINSAM_TYP_ERKLAERUNG: Record<GemeinsamTyp, string> = {
  locker: "Tempo ist verhandelbar — langsamer ist für den Schnelleren kein Verlust.",
  hart: "Gleiche Struktur (z.B. 6×3 Min hart, 2 Min Trab): zusammen einlaufen, zusammen starten, jeder sein Tempo, an der Pause wieder treffen.",
  lang: "Gut bei ähnlicher Zieldauer — sonst bricht einer ab oder der andere hängt an.",
  kraft: "Nur, wenn beide Kraft machen — sonst gibt es keine gemeinsame Aktivität.",
};

/** Was aus einer Verabredung kurzfristig wurde (E5 Fall B). Nur diese drei, kein Freitext. */
export type VerabredungStatus = "gehalten" | "kleiner" | "abgesagt";
export const VERABREDUNG_STATUS: readonly VerabredungStatus[] = ["gehalten", "kleiner", "abgesagt"] as const;

export function istVerabredungStatus(v: unknown): v is VerabredungStatus {
  return typeof v === "string" && (VERABREDUNG_STATUS as readonly string[]).includes(v);
}

export const STATUS_LABEL: Record<"offen" | VerabredungStatus, string> = {
  offen: "offen",
  gehalten: "gehalten",
  kleiner: "kleiner vorgeschlagen",
  abgesagt: "abgesagt",
};

/** Eine Zeile aus partner_verabredungen — nur die Felder, die die Aufloesung braucht. */
export type VerabredungZeile = {
  id: string;
  partnerschaftId: string;
  datum: string | null;
  weekdays: number[] | null;
  regelId: string | null;
  startTime: string | null;
  dauerMin: number | null;
  typ: string;
  status: string | null;
  statusVon?: string | null;
  /** Zeitstempel der Zeile — daraus wird `geaendertAm` des aufgeloesten Termins. */
  createdAt?: Date | null;
  updatedAt?: Date | null;
};

/** Eine Zeile aus runclub_laeufe. */
export type RunclubLaufZeile = {
  id: string;
  runclubId: string;
  titel: string;
  beschreibung?: string | null;
  datum: string | null;
  weekdays: number[] | null;
  regelId: string | null;
  entfaellt: boolean;
  startTime: string | null;
  dauerMin: number | null;
  typ: string;
  treffpunkt?: string | null;
  distanzKm?: number | null;
};

/**
 * Ein gemeinsamer Termin an EINEM Tag — das Ergebnis der Aufloesung.
 *
 * `mit` ist der Vorname des Partners bzw. der Name des Clubs: das Einzige,
 * was ueber die andere Seite in Plan und Kontext erscheint (E1: nur das
 * Ergebnis, nie der Plan des anderen).
 */
export type GemeinsamerTermin = {
  art: "partner" | "runclub";
  /** Die Zeile, die diesen Tag traegt: die Ausnahme, sonst die Regel bzw. der Einzeltermin. */
  id: string;
  /** Bei wiederkehrenden Terminen die Regel — fuer "an diesem Tag abgesagt". */
  regelId: string | null;
  /** partnerschaftId bzw. runclubId. */
  quelleId: string;
  datum: string;
  startTime: string | null;
  dauerMin: number | null;
  typ: GemeinsamTyp;
  status: "offen" | VerabredungStatus;
  /** Wer den Status gesetzt hat (userId) — nur bei Verabredungen. */
  statusVon: string | null;
  wiederkehrend: boolean;
  /** Vorname des Partners bzw. Clubname. */
  mit: string;
  /** Lauf-Titel beim Runclub, sonst leer. */
  titel: string;
  treffpunkt: string | null;
  /** Runclub: der Athlet hat sich fuer diesen Tag abgemeldet (eigene Absage). */
  eigeneAbsage: boolean;
  /**
   * Steht dieser Termin im PLAN des Athleten — oder ist er nur Information?
   *
   * Eine Verabredung ist immer eingetragen (sie ist die Abmachung selbst). Ein
   * Clublauf ist es erst, wenn der Athlet sich dafuer eingetragen hat (ganze
   * Regel oder dieser Tag); vorher ist er Information fuer Laeufer und Coach
   * — sichtbar, aber nicht erzwungen und nicht im Eigen-Check.
   */
  eingetragen: boolean;
  /**
   * Wann dieser Termin zuletzt entstand oder sich aenderte (Regel, Einzeltermin
   * oder Ausnahme dieses Tages — der juengere Stempel). Daran erkennt die
   * Planpflege (planRefreshNeed), dass der Plan die Verabredung noch nicht
   * kennt: auch im Konto des Partners, der sie nicht selbst angelegt hat.
   * Clublaeufe tragen keinen (null) — dort plant die eigene Eintragung neu.
   */
  geaendertAm?: Date | null;
};

/** Der juengere von zwei Zeilen-Stempeln (updatedAt vor createdAt). */
function stempel(...zeilen: (VerabredungZeile | undefined)[]): Date | null {
  let j: Date | null = null;
  for (const z of zeilen) {
    const t = z ? (z.updatedAt ?? z.createdAt ?? null) : null;
    if (t && (!j || t.getTime() > j.getTime())) j = t;
  }
  return j;
}

function typOderLocker(v: unknown): GemeinsamTyp {
  return istGemeinsamTyp(v) ? v : "locker";
}

function statusOderOffen(v: unknown): "offen" | VerabredungStatus {
  return istVerabredungStatus(v) ? v : "offen";
}

/**
 * Verabredungen, die an EINEM Tag gelten.
 *
 * `namen`: partnerschaftId -> Vorname des Partners. Fehlt der Name (Konto
 * weg), steht "Partner" — der Termin verschwindet nicht, nur weil der Name
 * nicht auffindbar ist.
 */
export function loeseVerabredungen(
  zeilen: VerabredungZeile[],
  datum: string,
  namen: ReadonlyMap<string, string>,
): GemeinsamerTermin[] {
  const wd = wochentagIso(datum);
  const ausnahmen = new Map<string, VerabredungZeile>();
  for (const z of zeilen) if (z.regelId && z.datum === datum) ausnahmen.set(z.regelId, z);

  const heraus: GemeinsamerTermin[] = [];
  for (const z of zeilen) {
    if (z.regelId) continue; // Ausnahmen werden ueber ihre Regel aufgeloest
    const mit = namen.get(z.partnerschaftId) ?? "Partner";
    if (z.datum) {
      if (z.datum !== datum) continue;
      heraus.push({
        art: "partner",
        id: z.id,
        regelId: null,
        quelleId: z.partnerschaftId,
        datum,
        startTime: z.startTime,
        dauerMin: z.dauerMin,
        typ: typOderLocker(z.typ),
        status: statusOderOffen(z.status),
        statusVon: z.statusVon ?? null,
        wiederkehrend: false,
        mit,
        titel: "",
        treffpunkt: null,
        eigeneAbsage: false,
        eingetragen: true,
        geaendertAm: stempel(z),
      });
      continue;
    }
    if (!z.weekdays || !z.weekdays.includes(wd)) continue;
    const a = ausnahmen.get(z.id);
    heraus.push({
      art: "partner",
      id: a?.id ?? z.id,
      regelId: z.id,
      quelleId: z.partnerschaftId,
      datum,
      startTime: a?.startTime ?? z.startTime,
      dauerMin: a?.dauerMin ?? z.dauerMin,
      typ: typOderLocker(a?.typ ?? z.typ),
      status: statusOderOffen(a?.status),
      statusVon: a?.statusVon ?? null,
      wiederkehrend: true,
      mit,
      titel: "",
      treffpunkt: null,
      eigeneAbsage: false,
      eingetragen: true,
      // Eine "gehalten"-Ausnahme aendert nichts am Termin — ihr Stempel zaehlt
      // nicht, sonst loeste sie in beiden Konten einen Neuaufbau aus.
      geaendertAm: stempel(z, a && a.status !== "gehalten" ? a : undefined),
    });
  }
  return heraus.sort(sortiereTermine);
}

/**
 * Laeufe eines Runclubs an EINEM Tag — als INFORMATION fuer den Athleten, der
 * Mitglied ist, und als fester Termin, sobald er sich eingetragen hat.
 *
 * `teilnahmen` traegt Schluessel in zwei Formen: "laufId" (die ganze Regel
 * bzw. der Einzellauf) und "laufId|datum" (ein Tag einer Regel). Nur daran
 * haengt `eingetragen`. Eine Club-Ausnahme (entfaellt) nimmt den Tag ganz
 * weg; eine eigene Absage ("laufId|datum" in `absagen`) laesst einen
 * eingetragenen Tag als "abgesagt" stehen, damit sichtbar bleibt, dass an dem
 * Tag ein Clublauf waere.
 *
 * Wer NICHT Mitglied ist, uebergibt gar keine Laeufe — die Mitgliedschaft
 * entscheidet der Aufrufer (lib/runclubRepo.ts), nicht diese Funktion.
 */
export function loeseRunclubLaeufe(
  laeufe: RunclubLaufZeile[],
  datum: string,
  opts: {
    teilnahmen: ReadonlySet<string>;
    absagen: ReadonlySet<string>;
    clubNamen: ReadonlyMap<string, string>;
  },
): GemeinsamerTermin[] {
  const wd = wochentagIso(datum);
  const ausnahmen = new Map<string, RunclubLaufZeile>();
  for (const l of laeufe) if (l.regelId && l.datum === datum) ausnahmen.set(l.regelId, l);

  const heraus: GemeinsamerTermin[] = [];
  for (const l of laeufe) {
    if (l.regelId) continue;
    const mit = opts.clubNamen.get(l.runclubId) ?? "Runclub";
    const eingetragen = opts.teilnahmen.has(l.id) || opts.teilnahmen.has(`${l.id}|${datum}`);
    // Abmelden kann sich nur, wer eingetragen ist — sonst gibt es nichts abzusagen.
    const eigeneAbsage = eingetragen && opts.absagen.has(`${l.id}|${datum}`);
    if (l.datum) {
      if (l.datum !== datum || l.entfaellt) continue;
      heraus.push({
        art: "runclub",
        id: l.id,
        regelId: null,
        quelleId: l.runclubId,
        datum,
        startTime: l.startTime,
        dauerMin: l.dauerMin,
        typ: typOderLocker(l.typ),
        status: eigeneAbsage ? "abgesagt" : "offen",
        statusVon: null,
        wiederkehrend: false,
        mit,
        titel: l.titel,
        treffpunkt: l.treffpunkt ?? null,
        eigeneAbsage,
        eingetragen,
      });
      continue;
    }
    if (!l.weekdays || !l.weekdays.includes(wd)) continue;
    const a = ausnahmen.get(l.id);
    if (a?.entfaellt) continue;
    heraus.push({
      art: "runclub",
      id: a?.id ?? l.id,
      regelId: l.id,
      quelleId: l.runclubId,
      datum,
      startTime: a?.startTime ?? l.startTime,
      dauerMin: a?.dauerMin ?? l.dauerMin,
      typ: typOderLocker(a?.typ ?? l.typ),
      status: eigeneAbsage ? "abgesagt" : "offen",
      statusVon: null,
      wiederkehrend: true,
      mit,
      titel: a?.titel || l.titel,
      treffpunkt: a?.treffpunkt ?? l.treffpunkt ?? null,
      eigeneAbsage,
      eingetragen,
    });
  }
  return heraus.sort(sortiereTermine);
}

function sortiereTermine(a: GemeinsamerTermin, b: GemeinsamerTermin): number {
  if (a.datum !== b.datum) return a.datum < b.datum ? -1 : 1;
  return (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99");
}

export function verschiebeTag(iso: string, tage: number): string {
  const [j, m, t] = iso.split("-").map(Number);
  return new Date(Date.UTC(j, m - 1, t + tage)).toISOString().slice(0, 10);
}

/**
 * Lag der Termin schon im Planfenster, als er sich aenderte? Nur dann hat die
 * Aenderung einen Neuaufbau verlangt (planeBeideNeu stoesst genau dann an).
 * Was spaeter ins Fenster hereinrollt, plant der rollende Tag ein — ein
 * Neuaufbau deswegen waere doppelt bezahlt (Review 23.09.2026).
 * `tagDerAenderung` ist der Kalendertag der Aenderung (Zuerich), vom Aufrufer.
 */
export function galtImPlanfenster(datum: string, tagDerAenderung: string, tage: number): boolean {
  return datum >= tagDerAenderung && datum <= verschiebeTag(tagDerAenderung, tage - 1);
}

/**
 * Traegt diese Planzeile SICHER den Termin? Strenger als decktTerminAb, das
 * fuer die Planung grosszuegig sein muss (lieber keine zweite Einheit). Fuer
 * die Anzeige "✓ In deinem Plan" reichte dort "Max" in "Maximalkraft" oder
 * eine Schwelle, die zufaellig um dieselbe Uhrzeit beginnt (Review).
 * Hier: der Name als ganzes Wort, oder dieselbe Startzeit UND ein Hinweis auf
 * "gemeinsam" bzw. den Club.
 */
export function traegtTerminSicher(zeile: { title: string; detail?: string | null; startTime?: string | null }, t: GemeinsamerTermin): boolean {
  const text = `${zeile.title} ${zeile.detail ?? ""}`;
  const wort = (w: string) => w.length >= 2 && new RegExp(`(^|[^\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu").test(text);
  if (wort(t.mit)) return true;
  const gleicheZeit = Boolean(t.startTime && zeile.startTime && zeile.startTime === t.startTime);
  return gleicheZeit && /gemeinsam|club|lauftreff/i.test(text);
}

/**
 * Faellt eine Verabredung (Einzeltermin oder Regel) in die naechsten `tage`
 * Tage ab `heute`? Genau dann muss ein Plan neu gerechnet werden — eine
 * Verabredung in fuenf Wochen aendert am heutigen Plan nichts, sie kommt mit
 * dem rollenden Tag dran, wenn der Plan so weit reicht.
 */
export function betrifftPlanfenster(
  v: { datum?: string | null; weekdays?: number[] | null },
  heute: string,
  tage: number,
): boolean {
  const bis = verschiebeTag(heute, tage - 1);
  if (v.datum) return v.datum >= heute && v.datum <= bis;
  const wd = v.weekdays ?? [];
  if (wd.length === 0) return false;
  for (let d = heute, i = 0; d <= bis && i < tage; d = verschiebeTag(d, 1), i++) {
    if (wd.includes(wochentagIso(d))) return true;
  }
  return false;
}

/**
 * Alle Termine in einem Zeitraum (beide Grenzen inklusive). `loeseTag` ist die
 * Aufloesung fuer einen Tag — so laeuft dieselbe Schleife fuer Verabredungen
 * und Clublaeufe. Deckel 60 Tage wie bei den Tagesbloecken.
 */
export function termineImZeitraum(
  loeseTag: (datum: string) => GemeinsamerTermin[],
  vonIso: string,
  bisIso: string,
): GemeinsamerTermin[] {
  const heraus: GemeinsamerTermin[] = [];
  for (let d = vonIso, i = 0; d <= bisIso && i < 60; d = verschiebeTag(d, 1), i++) {
    heraus.push(...loeseTag(d));
  }
  return heraus;
}

/**
 * Ein Termin, der fuer den Athleten ANSTEHT: eingetragen und nicht abgesagt.
 * Nur solche werden beim Planen erzwungen und im Eigen-Check geprueft — ein
 * Clublauf, der nur Information ist, nicht.
 */
export function istAktiv(t: GemeinsamerTermin): boolean {
  return t.status !== "abgesagt" && t.eingetragen;
}

/**
 * Die Tage mit einem ANSTEHENDEN gemeinsamen Termin — fuer den Wochenvertrag
 * (lib/planPruefKontext.ts terminTage): dort ersetzt das Kraft-Netz nichts und legt
 * nichts daneben. Eine Fassung fuer /plan, Chat, Neuaufbau, Nachtlauf und Netz.
 */
export const aktiveTerminTage = (termine: readonly GemeinsamerTermin[]): string[] => [
  ...new Set(termine.filter(istAktiv).map((t) => t.datum)),
];

/** Session-Typ (lib/gating.ts) fuer die eigene Einheit an einem gemeinsamen Termin. */
export function sessionTypFuer(typ: GemeinsamTyp): "z1z2" | "hit" | "kraft" {
  return typ === "hart" ? "hit" : typ === "kraft" ? "kraft" : "z1z2";
}

/** "Gemeinsame Einheit mit Anna" / "Runclub Zürich: Dienstagslauf" */
export function terminTitel(t: GemeinsamerTermin): string {
  if (t.art === "runclub") return `${t.mit}: ${t.titel}`;
  return `Gemeinsame Einheit mit ${t.mit}`;
}

/** "18:30, 60 Min, locker" — die Kennzahlen, ohne Prosa. */
export function terminKennzahlen(t: GemeinsamerTermin): string {
  return [t.startTime, t.dauerMin ? `${t.dauerMin} Min` : null, GEMEINSAM_TYP_LABEL[t.typ]].filter(Boolean).join(", ");
}

/**
 * Was die Planung aus einem Termin macht, wenn der Tag ihn noch nicht traegt.
 *
 * Verabredung: die EIGENE Einheit des Athleten an diesem Termin — Session-Typ
 * nach der geteilten Struktur, Intensitaet die eigene. Clublauf: ein fremder,
 * fester Termin wie ein Vereinstraining (sessionTyp "fix": der Club plant ihn,
 * er wird nie gegatet und nie auf die Uhr gepusht).
 */
export function fixTerminAus(t: GemeinsamerTermin): {
  titel: string;
  detail: string;
  startTime: string | null;
  dauerMin: number;
  sessionTyp: "z1z2" | "hit" | "kraft" | "fix";
} {
  const zeit = t.startTime ? ` um ${t.startTime}` : "";
  if (t.art === "runclub") {
    return {
      titel: `${t.mit}: ${t.titel}`,
      detail: `Clublauf${zeit}${t.treffpunkt ? `, Treffpunkt ${t.treffpunkt}` : ""} — ${GEMEINSAM_TYP_LABEL[t.typ]}, gemeinsam in der Gruppe, eigene Intensität.`,
      startTime: t.startTime,
      dauerMin: t.dauerMin ?? 60,
      sessionTyp: "fix",
    };
  }
  return {
    titel: `Gemeinsame Einheit mit ${t.mit} (${GEMEINSAM_TYP_LABEL[t.typ]})`,
    detail: `Verabredung mit ${t.mit}${zeit}: gleiche Struktur, eigene Intensität — ${GEMEINSAM_TYP_ERKLAERUNG[t.typ]}`,
    startTime: t.startTime,
    dauerMin: t.dauerMin ?? 60,
    sessionTyp: sessionTypFuer(t.typ),
  };
}

/**
 * Traegt eine vorhandene Planzeile diesen Termin schon?
 *
 * Grosszuegig wie decktFixenTerminAb: das Modell schreibt "Lockerer Lauf mit
 * Anna", "Dauerlauf (gemeinsam mit Anna)" oder "Anna 18:30". Alle meinen
 * denselben Termin, und ein zweiter Eintrag daneben waere ein Duplikat im Plan.
 * Beim Clublauf zaehlt der Clubname oder der Lauf-Titel; eine gleiche Startzeit
 * zaehlt in beiden Faellen.
 */
export function decktTerminAb(
  zeile: { title: string; detail?: string | null; startTime?: string | null },
  t: GemeinsamerTermin,
): boolean {
  // Gefaltet (ß → ss) wie die gespeicherten Titel — siehe lib/falte.ts.
  const text = falte(`${zeile.title} ${zeile.detail ?? ""}`);
  if (t.startTime && zeile.startTime && zeile.startTime === t.startTime) return true;
  if (t.art === "runclub") {
    const club = falte(t.mit);
    if (club.length >= 4 && text.includes(club)) return true;
    const kernRoh = t.titel.trim().split(/[\s,;(–\-—]/)[0];
    const kern = kernRoh ? falte(kernRoh) : undefined;
    return Boolean(kern && kern.length >= 4 && text.includes(kern));
  }
  const name = falte(t.mit);
  return name.length >= 2 && text.includes(name);
}

/** "Mi 23.09." — dieselbe Schreibweise auf /freunde, /runclubs und im Kontext. */
export function tagLabel(iso: string): string {
  const [, m, t] = iso.split("-");
  return `${WOCHENTAGE[wochentagIso(iso) - 1]} ${t}.${m}.`;
}

/** Eine Zeile je Termin — fuer den Coach-Kontext und den Werkzeug-Text. */
export function terminZeile(t: GemeinsamerTermin): string {
  const status = t.status === "offen" ? "" : ` [${STATUS_LABEL[t.status]}]`;
  const info = t.eingetragen ? "" : " [nur Info — nicht eingetragen]";
  return `- ${tagLabel(t.datum)}${t.startTime ? ` ${t.startTime}` : ""}: ${terminTitel(t)} — ${terminKennzahlen(t)}${t.wiederkehrend ? " (wiederkehrend)" : ""}${status}${info}`;
}

/**
 * Der Block fuer den Coach-Kontext — Punkt 7 des Auftrags: eine Zeile, die
 * dem Coach sagt, dass Mittwoch 18:30 eine gemeinsame Einheit ist, damit er
 * "6x3 Min hart nach eigenem Gefuehl" gibt statt "6x1000 in 4:00".
 *
 * Lesen ja, schreiben nein (E9): der Coach bekommt keine Werkzeuge dafuer.
 * Eine Verabredung ist eine soziale Handlung des Athleten.
 */
export function renderGemeinsameTermine(
  termine: GemeinsamerTermin[],
  opts: { heute: string; tage: number },
): string {
  const bis = verschiebeTag(opts.heute, opts.tage);
  const imFenster = termine.filter((t) => t.datum >= opts.heute && t.datum <= bis);
  if (imFenster.length === 0) return "";
  return [
    "## Gemeinsame Einheiten (Trainingspartner und Runclubs — aufgeloest aus ihren Tabellen, nicht Teil des Skeletts)",
    "REGEL: gleicher Termin, gleiche STRUKTUR, EIGENE Intensitaet. Gib fuer diese Tage die Einheit so vor, dass sie zu zweit funktioniert:",
    '"6x3 Min hart, 2 Min Trab" ist eine gemeinsame Einheit (zusammen starten, jeder sein Tempo, an der Pause treffen) — "6x1000 in 4:00" ist keine.',
    "Locker heisst: Tempo verhandelbar. Lang: nur bei aehnlicher Zieldauer. Schwelle/Tempo zu zweit ist heikel (Zone-3-Falle). Ruhetag und Wettkampf werden nie geteilt.",
    "PLANEN: Eine eingetragene gemeinsame Einheit ist ein FESTER Termin wie ein Vereinstraining. Zu ihrer Uhrzeit IST sie eine Einheit des Athleten: Dauer und Struktur wie vereinbart, die Intensitaet nach seinen eigenen Zonen, und der Titel nennt den Partner (z.B. \"Locker mit Anna\"). Ein DOPPELTAG ist erlaubt: eine zweite Einheit am selben Tag (slot am/pm, die Doppeltag-Regeln gelten) bleibt stehen, wenn sie zur Woche passt — etwa Kraft am Morgen und die gemeinsame Einheit am Abend. Verschieb nur, was sich mit ihr beisst (eine harte Einheit, die nicht an denselben Tag passt; 48 h Abstand nach Hartem), und deute die gemeinsame Einheit nie in etwas anderes um. [kleiner] heisst kuerzer und leichter als vereinbart; [abgesagt] heisst, der Termin findet nicht statt.",
    "Du kannst Verabredungen weder anlegen noch absagen — das tut der Athlet selbst auf /freunde. Passt ein Termin nicht zu seinem Zustand, frag IHN und nenn die drei Wege: halten / halten, aber kleiner / absagen. Die App schickt von sich aus nichts an den Partner.",
    ...(imFenster.some((t) => t.art === "runclub" && !t.eingetragen)
      ? [
          "CLUBLAEUFE mit [nur Info] stehen NICHT im Plan: der Athlet ist Mitglied des Clubs, hat sich fuer diesen Lauf aber nicht eingetragen. Passt der Lauf zu seinem Plan, schlag ihn vor. Will er hin, traegt er sich auf /runclubs ein ODER du planst den Lauf auf seinen Wunsch mit edit_planned_workouts als feste Einheit (Titel mit dem Clubnamen) — beides ergibt EINE Zeile, nie zwei.",
        ]
      : []),
    ...imFenster.map(terminZeile),
  ].join("\n");
}

/**
 * Was an einem Tag mit gemeinsamem Termin im Plan stehen MUSS — eine Zeile fuer
 * den Planungsauftrag (Neuaufbau und rollender Tag).
 *
 * Warum neben dem Kontext-Block noch einmal: im echten Neuaufbau (lokal,
 * 23.09.2026, 77 000 Eingabe-Tokens) machte das Modell aus "locker, 60 Min,
 * kleiner" eine "Kraft und Rumpf (gemeinsam, locker)" mit 60 Min — die Regel
 * stand mitten im langen Kontext. Am Ende des Auftrags, mit Soll-Typ und
 * Dauer, ist sie nicht zu uebersehen. Die Intensitaet bleibt beim Coach.
 */
export function terminAuftragZeile(t: GemeinsamerTermin): string {
  const soll = sessionTypFuer(t.typ);
  const dauer = t.dauerMin
    ? t.status === "kleiner"
      ? `KUERZER und leichter als die vereinbarten ${t.dauerMin} Min (Status: kleiner)`
      : `${t.dauerMin} Min`
    : t.status === "kleiner"
      ? "kuerzer und leichter als ueblich (Status: kleiner)"
      : "Dauer nach Plan";
  const art = t.typ === "lang" ? "lang, aehnliche Zieldauer" : GEMEINSAM_TYP_LABEL[t.typ];
  return (
    `- ${t.datum}${t.startTime ? ` um ${t.startTime}` : ""}: ${terminTitel(t)} — sessionTyp "${soll}" (${art}), ${dauer}` +
    `${t.startTime ? `, startTime "${t.startTime}"` : ""}, der Titel nennt "${t.mit}".`
  );
}

/**
 * Der Block am ENDE des Planungskontexts: alle aktiven gemeinsamen Termine im
 * Fenster, je eine Zeile nach terminAuftragZeile. Leer, wenn keiner ansteht.
 */
export function gemeinsameTermineAuftrag(termine: GemeinsamerTermin[], vonIso: string, bisIso: string): string {
  const feste = termine.filter((t) => istAktiv(t) && t.datum >= vonIso && t.datum <= bisIso);
  if (feste.length === 0) return "";
  return `

## Feste gemeinsame Termine — so muessen diese Tage aussehen
Mit einem Trainingspartner oder Club vereinbart. Zu ihrer Uhrzeit IST diese gemeinsame Einheit eine Einheit
des Athleten: Struktur (sessionTyp) und Dauer wie unten, Uhrzeit wie vereinbart, die Intensitaet nach seinen
eigenen Zonen. Ein Doppeltag ist erlaubt: eine zweite Einheit am selben Tag (slot am/pm, Doppeltag-Regeln)
bleibt, wenn sie zur Woche passt — etwa Kraft am Morgen. Verschieb nur, was sich mit der gemeinsamen Einheit
beisst, und deute sie nie in etwas anderes um.
${feste.map(terminAuftragZeile).join("\n")}`;
}

/**
 * Gemeinsame Einheiten im BISHERIGEN Plan, die es nicht mehr gibt — die
 * Verabredung wurde abgesagt oder geloescht, oder die Freundschaft beendet.
 *
 * Warum (24.09.2026, echter Neuaufbau lokal): das Modell uebernahm "Locker mit
 * Zweiter" fuer einen Tag, dessen Verabredung laengst geloescht war — aus dem
 * bisherigen Plan im Kontext. "Abgesagt" hiesse dann nicht abgesagt.
 *
 * Eine Zeile gilt als gemeinsame Einheit, wenn ihr Titel einen (aktuellen
 * oder frueheren) Partner als ganzes Wort nennt oder "gemeinsam" sagt. Sie
 * ist verwaist, wenn an dem Tag kein AKTIVER Termin sie traegt.
 */
export function verwaisteGemeinsameEinheiten(
  zeilen: { date: string; title: string; detail?: string | null; startTime?: string | null }[],
  termine: GemeinsamerTermin[],
  namen: string[],
): { date: string; title: string }[] {
  const wortTreffer = (text: string, w: string) =>
    w.trim().length >= 2 &&
    new RegExp(`(^|[^\\p{L}])${w.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "iu").test(text);
  const heraus: { date: string; title: string }[] = [];
  for (const z of zeilen) {
    const gemeinsamWirkend = /gemeinsam/i.test(z.title) || namen.some((n) => wortTreffer(z.title, n));
    if (!gemeinsamWirkend) continue;
    const getragen = termine.some((t) => t.datum === z.date && istAktiv(t) && decktTerminAb(z, t));
    if (!getragen) heraus.push({ date: z.date, title: z.title });
  }
  return heraus;
}

/** Der Block dazu fuer das Ende des Planungskontexts — leer, wenn nichts verwaist ist. */
export function verwaisteEinheitenAuftrag(verwaist: { date: string; title: string }[]): string {
  if (verwaist.length === 0) return "";
  return `

## Nicht mehr vereinbart — NICHT uebernehmen
Diese Tage tragen im bisherigen Plan eine gemeinsame Einheit, die es nicht mehr gibt (abgesagt, geloescht oder
Freundschaft beendet). Abgesagt heisst abgesagt: plane diese Tage neu, ohne "mit …" im Titel und ohne "gemeinsam".
${verwaist.map((v) => `- ${v.date}: "${v.title}"`).join("\n")}`;
}

/** "jeden Mi", "jeden Di, Do" — fuer die Anzeige einer Regel. */
export function regelText(weekdays: number[]): string {
  const s = [...new Set(weekdays)].sort((a, b) => a - b);
  return `jeden ${s.map((t) => WOCHENTAGE[t - 1]).join(", ")}`;
}
