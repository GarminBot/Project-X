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
};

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
  const text = `${zeile.title} ${zeile.detail ?? ""}`.toLowerCase();
  if (t.startTime && zeile.startTime && zeile.startTime === t.startTime) return true;
  if (t.art === "runclub") {
    const club = t.mit.toLowerCase();
    if (club.length >= 4 && text.includes(club)) return true;
    const kern = t.titel.trim().split(/[\s,;(–\-—]/)[0]?.toLowerCase();
    return Boolean(kern && kern.length >= 4 && text.includes(kern));
  }
  const name = t.mit.toLowerCase();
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
    "Du kannst Verabredungen weder anlegen noch absagen — das tut der Athlet selbst auf /freunde. Passt ein Termin nicht zu seinem Zustand, frag IHN und nenn die drei Wege: halten / halten, aber kleiner / absagen. Die App schickt von sich aus nichts an den Partner.",
    ...(imFenster.some((t) => t.art === "runclub" && !t.eingetragen)
      ? [
          "CLUBLAEUFE mit [nur Info] stehen NICHT im Plan: der Athlet ist Mitglied des Clubs, hat sich fuer diesen Lauf aber nicht eingetragen. Passt der Lauf zu seinem Plan, schlag ihn vor. Will er hin, traegt er sich auf /runclubs ein ODER du planst den Lauf auf seinen Wunsch mit edit_planned_workouts als feste Einheit (Titel mit dem Clubnamen) — beides ergibt EINE Zeile, nie zwei.",
        ]
      : []),
    ...imFenster.map(terminZeile),
  ].join("\n");
}

/** "jeden Mi", "jeden Di, Do" — fuer die Anzeige einer Regel. */
export function regelText(weekdays: number[]): string {
  const s = [...new Set(weekdays)].sort((a, b) => a - b);
  return `jeden ${s.map((t) => WOCHENTAGE[t - 1]).join(", ")}`;
}
