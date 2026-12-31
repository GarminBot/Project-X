// Die Nachfass-Runde der beiden Chat-Schleifen (lib/chatbot.ts und
// app/api/coach/route.ts): was in die Runde geht, und was danach beim
// Athleten ankommt.
//
// ── WARUM ES DIESE DATEI GIBT ──────────────────────────────────────────────
// Erkennt der Code nach einer Antwort, dass ein Werkzeug fehlt (Plan:
// lib/engines/planAbsicht.ts, Essen: lib/engines/essAbsicht.ts), fasst er
// EINMAL nach. Bis zum 29.10.2026 endete jeder Nachsatz mit "Ist wirklich
// nichts einzutragen, antworte normal weiter" — und die Antwort dieser
// Runde ersetzte die vorige ganz. War das Nachfassen ein Fehlalarm, schrieb
// das Modell eine neue Antwort auf den Hinweis statt auf den Athleten:
// Sabrina meldete, sie habe ihre Einheiten nachgeholt; der Coach trug den
// Lauf ein und bestaetigte es, das Nachfassen hielt die Bestaetigung fuer
// eine erfasste Mahlzeit, und sie las "Ich habe von dir gerade keine
// Mahlzeit notiert".
//
// Jetzt antwortet das Modell in dem Fall nur mit UNVERAENDERT, und der Code
// schickt die vorige Antwort. Ein Fehlalarm kostet damit einen kurzen
// Aufruf, aber nie mehr die Antwort.
//
// Dritter Anlass seit dem 30.10.2026: das WOCHENSKELETT. Am 29.10. schrieb der
// Coach Fynn "Di und Do sind aus dem Wochenskelett raus", und beide standen
// weiter drin — der Aufruf hatte nur den Mittwoch getragen. Die Behauptung
// ist pruefbar (lib/engines/skelettBehauptung.ts), also wird sie geprueft.
//
// Vierter Anlass seit dem 31.10.2026: was der Coach sonst als GESPEICHERT
// ausgibt — Gedaechtnis ("gemerkt"), eine angekuendigte Nachricht ("ich melde
// mich um 21:15"), ein RPE ("Erfasst — 90 Min, RPE 3") und ein Werkzeug, das
// abgelehnt hat ("Erledigt — 1:15 ist hinterlegt"). Erkannt in
// lib/engines/speicherBehauptung.ts, geprueft gegen den gespeicherten Stand
// (pruefeSpeicherBehauptung unten).
//
// Seit dem 23.12.2026 auch ein VERDORBENER Text (R-154, lib/ausgabeFilter.ts):
// fremde Schriftzeichen oder ein hingeschriebener Werkzeug-Aufruf. Dann gibt es
// kein UNVERAENDERT — die vorige Antwort geht auf keinen Fall hinaus. Ebenso eine
// Behauptung ueber den Athleten, die nicht stimmt (lib/aussagenPruefung.ts): "du hast
// 3/10 gemeldet" ohne eine Zahl von ihm (R-146), "12 Tage in Folge" bei vier (R-153).
//
// Seit dem 27.12.2026 auch, was ER sagt und nirgends wirkt (lib/engines/geraetFehlt.ts): «ich habe
// aktuell kein Rad», und im Plan steht es weiter. Im Gedaechtnis allein haelt das die Planung nicht auf.
//
// Und ein ANGENOMMENES ANGEBOT, fuer das nichts lief (R-139, lib/engines/gespraechsFaden.ts):
// "Soll ich sie auf die Uhr senden?" — "Ja" — "Mach ich." ohne Werkzeug.
//
// Und ein Messwert, den es angeblich nicht gibt (24.12.2026, lib/engines/nachsehen.ts): "die
// Kadenz liefert mir deine Uhr nicht mit", ohne dass er nachgesehen haette.

import { phasenNachfassHinweis, phasenWiderspruch, type FundamentStand, type PhasenWiderspruch } from "./phasenBehauptung";
import { behauptetSportpause, beschwerdeGrund, beschwerdeNachfassHinweis, beschwerdeWiderspruch, nenntDiagnose, type BeschwerdeWiderspruch } from "./beschwerdeBehauptung";
import type { Beschwerde } from "@/db/schema";
import type { Wiedereinstieg } from "../wiedereinstieg";
import type { TrainingSkeleton } from "@/db/schema";
import { neuErzeugenHinweis, type NeuBefund } from "../ausgabeFilter";
import { aussagenHinweis, type Falschaussage } from "./aussagen";
import { ESS_BEHAUPTUNG_NACHFASSEN, ESS_NACHFASSEN, type EssNachfassGrund } from "./essAbsicht";
import { klar, mehrereZustandsfragenHinweis } from "./fragen";
import { NACHRICHT_KOMMT } from "../neuaufbauText";
import { frageLuecke, type RadFrage } from "../radFrage";
import { geraetFehlt, geraetLuecke, type GeraetStand } from "./geraetFehlt";
import { angebotNachfassHinweis, type Angebot } from "./gespraechsFaden";
import { nachsehenHinweis, type NichtNachgesehen } from "./nachsehen";
import { PLAN_BEHAUPTUNG_NACHFASSEN, PLAN_NACHFASSEN, type PlanNachfassGrund } from "./planAbsicht";
import { skelettNachfassHinweis, skelettWiderspruch, type SkelettWiderspruch } from "./skelettBehauptung";
import {
  GEDAECHTNIS_VORLAUF_MS,
  SCHREIBENDE_WERKZEUGE,
  ablehnungWiderspruch,
  angekuendigteNachrichten,
  behauptetFestgehalten,
  behauptetGemerkt,
  behauptetesRpe,
  nachrichtGedeckt,
  offeneListe,
  rpeWiderspruch,
  speicherGrund,
  speicherNachfassHinweis,
  vonSichAusText,
  type EinheitMitRpe,
  type Morgengruss,
  type OffeneNachricht,
  type SpeicherWiderspruch,
  wochenregelGesetzt,
  zugesagteWochenzahl,
  type Ankuendigung,
  type WerkzeugErgebnis,
} from "./speicherBehauptung";

/**
 * Offen beim Plan: true/"vereinbart" (der Athlet hat eine Aenderung
 * angekuendigt), "behauptet" (nur die Antwort klingt nach einer vollzogenen
 * Aenderung, lib/engines/planAbsicht.ts TEIL 2), false/null (nichts offen).
 * Ein Boolean bleibt erlaubt — so riefen es die Schleifen bis zum 30.10.
 */
type PlanOffen = boolean | PlanNachfassGrund | null;

/** Das Zeichen, mit dem das Modell sagt: es bleibt bei der vorigen Antwort. */
export const UNVERAENDERT = "[unveraendert]";
// Auch mit Markdown-Escape ("\[unveraendert\]") und mit Umlaut.
const ZEICHEN = /\\?\[\s*unver(?:ae|ä)ndert\s*\\?\]/i;
const ZEICHEN_ALLE = new RegExp(ZEICHEN.source, "gi");
// Ohne Klammern zaehlt es nur, wenn sonst nichts dasteht ("Unverändert.").
const NUR_DAS_WORT = /^[\s\W]*unver(?:ae|ä)ndert[\s\W]*$/i;

/**
 * Was er schreibt, liest der Athlet als erste Antwort: die davor hat er nie gesehen. Am 28.12.2026 kam
 * zweimal «Ich muss mich korrigieren» an, zu einem Satz, den nur dieser Hinweis kannte.
 */
const NIE_GESEHEN =
  "Deine vorige Antwort hat der Athlet noch nicht bekommen, und diesen Hinweis sieht er nie: schreib die neue, als waere sie die erste, " +
  "ohne Korrektur, ohne Entschuldigung und ohne ein Wort ueber die vorige oder ueber diesen Hinweis.";

/** Der Schluss jedes Nachsatzes — einmal, auch wenn Plan und Essen zusammen offen sind. */
export const NACHFASS_SCHLUSS =
  `Ist nach diesem Hinweis nichts einzutragen UND stimmt deine vorige Antwort so, antworte NUR mit ${UNVERAENDERT} ` +
  `— dann geht sie unveraendert an den Athleten. Behauptet sie etwas, das nicht passiert ist, schreib sie neu. ${NIE_GESEHEN}`;

type NachfassAnlass = {
  planOffen: PlanOffen;
  essGrund: EssNachfassGrund | null;
  /** Er hat ein Angebot angenommen, und in diesem Zug lief dafuer kein Werkzeug (angebotUnerledigt). */
  angebot?: Angebot | null;
  /** Die Antwort erklaert einen Messwert fuer nicht vorhanden, nachgesehen hat er nicht (nichtNachgesehen). */
  nachsehen?: NichtNachgesehen | null;
  /** Die Antwort behauptet einen Wiedereinstieg oder eine Fundamentphase, die gerechnet nicht laeuft (pruefePhasenBehauptung). */
  phase?: PhasenWiderspruch | null;
  /** Die Antwort widerspricht dem gespeicherten Wochenskelett (pruefeSkelettBehauptung). */
  skelett?: SkelettWiderspruch | null;
  /** Die Antwort gibt etwas als gespeichert aus, das nicht gespeichert ist (pruefeSpeicherBehauptung). */
  speicher?: SpeicherWiderspruch | null;
  /** Die Antwort erklaert eine Sportart ohne Eintrag fuer pausiert oder nennt eine Diagnose (pruefeBeschwerdeBehauptung). */
  beschwerde?: BeschwerdeWiderspruch | null;
  /** Die Antwort stellt mehrere Fragen, deren Antwort eingetragen wird (mehrereZustandsfragen, R-140). */
  fragen?: readonly string[] | null;
  /** Die Antwort ist verdorben und muss neu geschrieben werden (neuErzeugen in lib/ausgabeFilter.ts). */
  ausgabe?: NeuBefund | null;
  /** Die Antwort behauptet etwas ueber den Athleten, das nicht stimmt (pruefeAussagen). */
  aussagen?: readonly Falschaussage[] | null;
};

/** Der ganze Nachsatz fuer die Runde. */
export function nachfassNotiz(p: NachfassAnlass): string {
  return [
    p.angebot ? angebotNachfassHinweis(p.angebot) : "",
    p.nachsehen ? nachsehenHinweis(p.nachsehen) : "",
    // Das angenommene Angebot sagt schon, was zu tun ist: zweimal dasselbe verlangt niemand.
    p.planOffen === "behauptet" ? PLAN_BEHAUPTUNG_NACHFASSEN : p.planOffen && !p.angebot ? PLAN_NACHFASSEN : "",
    p.essGrund === "erzaehlt" ? ESS_NACHFASSEN : p.essGrund === "behauptet" ? ESS_BEHAUPTUNG_NACHFASSEN : "",
    p.skelett ? skelettNachfassHinweis(p.skelett) : "",
    p.speicher ? speicherNachfassHinweis(p.speicher) : "",
    p.phase ? phasenNachfassHinweis(p.phase) : "",
    p.beschwerde ? beschwerdeNachfassHinweis(p.beschwerde) : "",
    p.aussagen ? aussagenHinweis(p.aussagen) : "",
    p.fragen ? mehrereZustandsfragenHinweis(p.fragen) : "",
    p.ausgabe ? neuErzeugenHinweis(p.ausgabe) : "",
    p.ausgabe || p.aussagen || p.fragen ? NIE_GESEHEN : NACHFASS_SCHLUSS,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Fuer die Diagnose-Spur (coach_last_turn): warum nachgefasst wurde. */
export function nachfassGrund(p: NachfassAnlass): string {
  return [
    p.angebot ? "angebot" : "",
    p.nachsehen ? "nachsehen" : "",
    p.planOffen === "behauptet" ? "plan-behauptet" : p.planOffen ? "plan" : "",
    p.essGrund ? `essen-${p.essGrund}` : "",
    p.skelett ? "skelett" : "",
    p.speicher ? speicherGrund(p.speicher) : "",
    p.phase ? "phase" : "",
    p.beschwerde ? beschwerdeGrund(p.beschwerde) : "",
    p.fragen ? "fragen" : "",
    p.ausgabe ? `ausgabe-${p.ausgabe.grund}` : "",
    ...new Set((p.aussagen ?? []).map((a) => `aussage-${a.art}`)),
  ]
    .filter(Boolean)
    .join("+");
}

/**
 * Widerspricht die Antwort dem gespeicherten Wochenskelett?
 *
 * `ladeSkelett` liest den Stand NACH den Werkzeugen dieses Zuges und wird nur
 * gerufen, wenn die Antwort das Skelett ueberhaupt nennt — sonst kostet die
 * Pruefung nichts. Ist der Stand nicht lesbar, wird nichts behauptet.
 */
export async function pruefeSkelettBehauptung(
  antwortText: string,
  ladeSkelett: () => Promise<TrainingSkeleton | null>,
): Promise<SkelettWiderspruch | null> {
  if (!/skelett/i.test(antwortText)) return null;
  const stand = await ladeSkelett().catch(() => undefined);
  return stand === undefined ? null : skelettWiderspruch(antwortText, stand);
}

/**
 * Behauptet die Antwort einen laufenden Wiedereinstieg, den es gerechnet nicht gibt?
 *
 * Sechster Anlass (11.11.2026, Audit Erich): der Coach begruendete den Plan mit
 * einem "Wiedereinstieg" aus dem Gedaechtnis, bei einem Athleten ohne Pause seit
 * Mai. `ladeStand` rechnet den Zustand aus den Trainingstagen und wird nur
 * gerufen, wenn die Antwort das Wort ueberhaupt nennt. Ist er nicht lesbar, wird
 * nichts behauptet.
 *
 * Seit der Fundamentphase (11.11.2026) bringt der Stand auch sie mit (`fundament`):
 * eine laufende der Art "wiedereinstieg" macht "du bist im Wiedereinstieg" wahr, und
 * die Behauptung einer Fundament- oder Vorsichtsphase, die nicht laeuft, ist ein
 * Anlass. Ohne `fundament` wird dazu nichts behauptet.
 */
export type PhasenStand = Pick<Wiedereinstieg, "lage" | "text" | "datenKurz"> & { fundament?: FundamentStand | null };

export async function pruefePhasenBehauptung(
  antwortText: string,
  ladeStand: () => Promise<PhasenStand> | PhasenStand,
): Promise<PhasenWiderspruch | null> {
  if (!/wiedereinst|fundamentphase|vorsichtsphase/i.test(antwortText)) return null;
  try {
    const stand = await ladeStand();
    return phasenWiderspruch(antwortText, stand, stand.fundament ?? null);
  } catch {
    return null;
  }
}

/**
 * Siebter Anlass (15.11.2026): die Antwort erklaert eine Sportart wegen Schmerz fuer
 * pausiert, ohne dass eine gemeldete Beschwerde das sperrt — oder sie nennt eine
 * Diagnose (lib/engines/beschwerdeBehauptung.ts). Am 12.–14.11. schrieb der Coach
 * einem Athleten an drei Tagen "Laufen bleibt gestrichen"; im Plan standen die
 * Laeufe weiter, weil nur eine Gedaechtnis-Notiz existierte.
 *
 * `ladeStand` liest die Beschwerden NACH den Werkzeugen dieses Zuges und wird nur
 * gerufen, wenn die Antwort eine Sportpause behauptet. Die Diagnose braucht keinen
 * Stand. Ist der Stand nicht lesbar, wird ueber die Pause nichts behauptet.
 */
export async function pruefeBeschwerdeBehauptung(
  antwortText: string,
  athletenText: string,
  ladeStand: () => Promise<{ liste: Beschwerde[]; heute: string }>,
): Promise<BeschwerdeWiderspruch | null> {
  const pause = behauptetSportpause(antwortText, athletenText);
  const diagnose = nenntDiagnose(antwortText, athletenText);
  if (!pause && !diagnose) return null;
  if (!pause) return beschwerdeWiderspruch(antwortText, athletenText, [], "");
  const stand = await ladeStand().catch(() => null);
  if (!stand) return diagnose ? { diagnose: { zitat: diagnose } } : null;
  return beschwerdeWiderspruch(antwortText, athletenText, stand.liste, stand.heute);
}

/**
 * Woher pruefeSpeicherBehauptung den Stand liest: in den Chat-Schleifen aus
 * der Datenbank (lib/speicherStand.ts), im Test aus einer Attrappe.
 */
export type SpeicherStand = {
  /** Wie viele Gedaechtnis-Eintraege seit diesem Zeitpunkt entstanden sind. */
  gedaechtnisSeit(seit: Date): Promise<number>;
  /** Offene geplante Nachrichten (nicht gesendet, nicht zurueckgenommen). */
  offeneNachrichten(): Promise<OffeneNachricht[]>;
  profil(): Promise<{ zone: string; morgengruss: Morgengruss }>;
  /** Die Einheiten dieser Tage samt RPE. */
  einheiten(tage: string[]): Promise<EinheitMitRpe[]>;
  /** Sein Tag, seine festen Regeln und der Plan. */
  planUndRegeln(): Promise<GeraetStand>;
};

export type SpeicherZug = {
  /** Die Nachricht des Athleten, die diesen Zug ausgeloest hat. */
  athletenText: string;
  /** Jeder Werkzeug-Aufruf dieses Zuges mit seinem Ergebnis. */
  werkzeuge: readonly WerkzeugErgebnis[];
  /** Wann der Zug begann (turnLog.at). */
  beginn: Date;
  jetzt?: Date;
  /** Der Coach hat gefragt, ob wieder ein Rad da ist (lib/radFrage.ts letzteRadFrage). */
  radFrage?: RadFrage | null;
  /** Als er schrieb, wurde sein Plan gerade neu gemacht (lib/plan.ts neuaufbauLaeuft). */
  planWirdNeu?: boolean;
};

/** «Ich schreibe dir, was sich im Plan aendert», ohne Uhrzeit: das meint die Nachricht nach dem Neuaufbau. */
const giltDemPlan = (a: Ankuendigung): boolean => a.minuten == null && /\bplan|\baender|\bgeaendert|\bumgeplant/.test(klar(a.satz));

/**
 * Gibt die Antwort etwas als gespeichert aus, das nicht gespeichert ist?
 *
 * Gelesen wird nur, was eine Behauptung betrifft: ohne "gemerkt" keine
 * Gedaechtnis-Abfrage, ohne Ankuendigung keine geplanten Nachrichten. Ist ein
 * Stand nicht lesbar, wird ueber ihn nichts behauptet — wie beim Skelett.
 */
export async function pruefeSpeicherBehauptung(
  antwortText: string,
  zug: SpeicherZug,
  stand: SpeicherStand,
): Promise<SpeicherWiderspruch | null> {
  const jetzt = zug.jetzt ?? new Date();
  const w: SpeicherWiderspruch = {};

  const abgelehnt = ablehnungWiderspruch(antwortText, zug.werkzeuge);
  if (abgelehnt.length > 0) w.abgelehnt = abgelehnt;

  const gemerkt = behauptetGemerkt(antwortText);
  // Hat dieser Zug eine Beschwerde gespeichert (manage_injury ohne Ablehnung), ist
  // "gemerkt" gedeckt: dort steht sie. Sonst legte die Nachfass-Runde die Notiz im
  // Gedaechtnis an, die die Struktur ersetzt hat (Pruefer, 15.11.2026).
  const beschwerdeGespeichert = zug.werkzeuge.some((x) => x.name === "manage_injury" && !/NICHT gespeichert/.test(x.text ?? ""));
  if (gemerkt && !beschwerdeGespeichert) {
    const neu = await stand.gedaechtnisSeit(new Date(zug.beginn.getTime() - GEDAECHTNIS_VORLAUF_MS)).catch(() => null);
    if (neu === 0) w.gedaechtnis = { satz: gemerkt };
  }

  // Ob ueberhaupt etwas angekuendigt oder ein RPE behauptet ist, haengt nicht
  // an der Zone — erst dann lohnt das Profil.
  const vorab = "Europe/Zurich";
  const rpeBehauptet = behauptetesRpe(antwortText, jetzt, vorab).length > 0;
  if (angekuendigteNachrichten(antwortText, jetzt, vorab).length > 0 || rpeBehauptet) {
    const profil = await stand.profil().catch(() => null);
    if (profil) {
      const ankuendigungen = angekuendigteNachrichten(antwortText, jetzt, profil.zone);
      if (ankuendigungen.length > 0) {
        const offen = await stand.offeneNachrichten().catch(() => null);
        // Hat dieser Zug oder der davor einen Neuaufbau angestossen, kommt die Nachricht dazu von selbst (lib/neuaufbauText.ts).
        const zumPlan = zug.planWirdNeu || zug.werkzeuge.some((x) => x.text?.includes(NACHRICHT_KOMMT));
        const ungedeckt = offen ? ankuendigungen.find((a) => !(zumPlan && giltDemPlan(a)) && !nachrichtGedeckt(a, offen, profil.morgengruss, jetzt, profil.zone)) : undefined;
        if (offen && ungedeckt) {
          w.nachricht = {
            satz: ungedeckt.satz,
            offen: offeneListe(offen, jetzt, profil.zone),
            vonSichAus: vonSichAusText(profil.morgengruss),
          };
        }
      }
      const rpe = behauptetesRpe(antwortText, jetzt, profil.zone);
      if (rpe.length > 0) {
        const einheiten = await stand.einheiten([...new Set(rpe.flatMap((r) => r.tage))]).catch(() => null);
        const r = einheiten ? rpeWiderspruch(rpe, einheiten, zug.athletenText) : null;
        if (r) w.rpe = r;
      }
    }
  }

  // Festgehalten, ohne dass in diesem Zug ein Werkzeug schrieb. Nur, wenn
  // keine genauere Pruefung den Satz kennt: die lesen den Stand und wissen
  // mehr ("RPE 3 ist notiert" kann stimmen, wenn der Knopf es eintrug).
  if (!gemerkt && !rpeBehauptet && !w.abgelehnt && !zug.werkzeuge.some((x) => SCHREIBENDE_WERKZEUGE.includes(x.name))) {
    const satz = behauptetFestgehalten(antwortText);
    if (satz) w.festgehalten = { satz };
  }

  // Eine zugesagte Zahl pro Woche ohne Wochenregel in diesem Zug (Fynn, 05.11.2026).
  const wochenzahl = zugesagteWochenzahl(antwortText);
  if (wochenzahl && !wochenregelGesetzt(zug.werkzeuge)) w.wochenzahl = { satz: wochenzahl };

  // Ihm fehlt ein Geraet, und der Plan weiss nichts davon. Hier zaehlt, was ER geschrieben hat.
  const fehlt = geraetFehlt(zug.athletenText);
  if (fehlt && !fehlt.kurz) {
    const luecke = await stand
      .planUndRegeln()
      .then((s) => geraetLuecke(fehlt, s))
      .catch(() => null);
    if (luecke) w.geraet = luecke;
  }
  // Auf die Frage am letzten Tag einer Sperre sagt er in eigenen Worten «noch nicht», und verlaengert hat sie niemand.
  const { radFrage } = zug;
  if (radFrage && !w.geraet) {
    const luecke = await stand
      .planUndRegeln()
      .then((s) => frageLuecke(zug.athletenText, radFrage, s))
      .catch(() => null);
    if (luecke) w.geraet = luecke;
  }

  return Object.keys(w).length > 0 ? w : null;
}

const hatZeichen = (text: string): boolean => ZEICHEN.test(text) || NUR_DAS_WORT.test(text);

/** Das Zeichen heraus — es erreicht den Athleten nie, auf keinem Weg. */
export function ohneUnveraendert(text: string): string {
  if (NUR_DAS_WORT.test(text)) return "";
  return ZEICHEN.test(text) ? text.replace(ZEICHEN_ALLE, "").trim() : text;
}

/**
 * Was nach der Nachfass-Runde beim Athleten ankommt.
 *
 * Lief seit dem Hinweis KEIN Werkzeug, gilt bei UNVERAENDERT (oder einer
 * leeren Antwort) die Antwort VOR dem Nachfassen. Lief eines (log_meal,
 * edit_planned_workouts), ist die alte Antwort veraltet — im Ess-Fall stuende
 * dort die selbst hochgerechnete Tagessumme, die der Hinweis gerade verbietet.
 * Dann wird nur das Zeichen entfernt; bleibt nichts, schreibt der
 * Abschluss-Aufruf der Schleife die Antwort.
 */
export function antwortNachNachfassen(
  vorher: string,
  nachher: string,
  werkzeugeSeitHinweis = 0,
): { text: string; unveraendert: boolean } {
  if (werkzeugeSeitHinweis > 0) return { text: ohneUnveraendert(nachher), unveraendert: false };
  const zeichen = hatZeichen(nachher);
  if ((zeichen || !nachher.trim()) && vorher.trim()) return { text: vorher, unveraendert: true };
  return { text: zeichen ? ohneUnveraendert(nachher) : nachher, unveraendert: zeichen };
}
