// Direktes, SYNCHRONES Werkzeug, um EINZELNE Tage im Trainingsplan
// (planned_workouts — der "Tresor", den /plan nur anzeigt) zu verschieben,
// zu löschen oder neu zu setzen — ohne einen zweiten, separaten Claude-
// Aufruf und ohne Hintergrund-Wartezeit. Für gezielte, schmale Änderungen
// ("verschieb den Longrun auf morgen", "streich das Training am Montag")
// ist das die richtige, verlässliche Wahl: eine normale, sofortige
// Datenbank-Schreiboperation innerhalb DERSELBEN Tool-Use-Runde, die
// bereits läuft — kein zweiter Sonnet-Aufruf, kein after()/Hintergrund-
// Dispatch, keine 30-60 Sekunden Wartezeit, kein Risiko eines Vercel-
// Timeouts mitten in einer separaten Neuplanung (siehe lib/plan.ts
// deferPlanRegeneration für die ausführliche Vorgeschichte — genau diese
// Kette aus Hintergrund-Dispatch + zweitem Claude-Aufruf blieb auch nach
// einem ersten Reparaturversuch in Produktion unzuverlässig).
//
// update_training_plan (lib/planTool.ts, volle Neuerstellung über einen
// zweiten Claude-Aufruf) bleibt daneben bestehen für GROSSE, ganzheitliche
// Umplanungen (z.B. eine mehrwöchige Verletzung, ein komplett neues
// Trainingskonzept) — dort lohnt sich eine echte Neuableitung aus dem
// vollen Kontext, das leistet dieses Tool bewusst NICHT.
//
// Direkt vom Nutzer eingefordert: "es gibt eine interne bank, mit allen
// daten und trainingsplänen... der ai coach kann diesen tresor sehen,
// bearbeiten und sachen löschen und hinzufügen, die /plan seite ist
// eigentlich nur eine anzeige vom tresor" — genau das bildet dieses Tool
// jetzt wörtlich ab: planned_workouts IST der Tresor, /plan liest ihn nur
// (lib/plan.ts getActivePlan), und dieses Tool schreibt direkt hinein.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import type { SkelettEintrag, TrainingSkeleton, WatchSport, WatchStep, Wochentag } from "@/db/schema";
import { mergeSkelett, mitAusfall, pruefeVereinbarungen, wettkampfDaten } from "./skeleton";
import type { Level } from "./framework";
import { merkeWatchWaisen, removeWorkoutFromWatch } from "./garminWorkouts";
import { dispatchWatchSync } from "./plan";
import { coachRuhtFuer } from "./probezeit";
import { fehlenderFixTermin } from "./planNormalize";
import { ladeGemeinsameTermine } from "./partnerRepo";
import { startzeitAusSpalte, startzeitText } from "./planStartzeit";
import { FRISCHER_STAND_KOPF, planZeileText } from "./planRender";
import { listeAusEingabe } from "./werkzeugListe";
import { ladeKrankheitsLage } from "./krankheitLaden";
import { bausteinVerstoss, normalisiereBeschwerden, sperreAus, sperrVerstoss, type Sperre } from "./beschwerden";
import { krankheitsVerstoss } from "./krankheitSperre";
import { abmachungenImWeg, genanntText, quelleDerOperation, quelleDerVerschiebung, wiederholungsEintraege } from "./planAenderung";
import { mitPlanProtokoll, vermerkeKonflikt } from "./planProtokoll";
import {
  deletePlannedWorkoutByDate,
  getAthleteProfile,
  getCoachMessages,
  getGarminAutoPush,
  getPlannedWorkoutByDate,
  getPlannedWorkoutsByDate,
  getRaces,
  getRennserien,
  getWriteTargetCalendar,
  markPlannedWorkoutOutcome,
  updateAthleteProfile,
  setPlannedWorkout,
  pinPlannedWorkoutsForDate,
  schuetzePlannedWorkout,
  unpinPlannedWorkoutsForDate,
  verschiebePlannedWorkout,
} from "./repo";
import { rennserieBefunde } from "./rennserie";
import { fahrtagTrotzAbsage } from "./verfuegbarkeit";
import { shiftIsoDate, todayIsoZurich, weekdayShortZurich } from "./time";
import { slotLabel } from "@/db/schema";
import { SESSION_TYPEN, istSessionTyp, sessionTypAusText, type SessionTyp } from "./gating";
import { arbeitMinFuer, reizArtDesTyps } from "./reiz";
import { WATCH_ELIGIBLE_SCHEMA, WATCH_SPORT_SCHEMA } from "./watchStepSchema";
import type { RegelStand } from "./festeRegelnNetz";
import { zitatBelegt, type RegelZeile } from "./festeRegelnPruefung";

/**
 * So viele Tage voraus gilt ein im Gespraech gesetzter Tag als abgemacht, wenn das Modell nichts
 * anderes sagt (Entscheid Fynn, 22.12.2026). Bis dahin pinnte `set` nur mit vereinbart=true, das
 * Modell liess es oft weg, und der naechste Neuaufbau baute das eben Besprochene wieder um.
 *
 * Mit Grenze, weil das Gegenteil auch schon da war: als JEDER Aufruf pinnte, waren an einem echten
 * Konto 17 von 20 Zeilen eingefroren (repo.ts setPlannedWorkout). Zwei Wochen sind das, worueber
 * man im Chat redet; dahinter plant die Wochenplanung.
 */
export const ABGEMACHT_TAGE = 14;

export const PLAN_EDIT_TOOL: Anthropic.Tool = {
  name: "edit_planned_workouts",
  description:
    "Standard-Werkzeug fuer JEDE Plan-Aenderung, sofort wirksam. Beliebig viele Tage in einem Aufruf. " +
    "WANN WELCHE AKTION: 'move' fuer Uhrzeit, Tagesabschnitt oder anderen Tag — also \"leg das Training auf den Abend\", " +
    "\"mach 16 Uhr\", \"schieb den Longrun auf Sonntag\": die Einheit bleibt mit Titel, Dauer und Uhr-Tauglichkeit erhalten. " +
    "'set' NUR, wenn an dem Tag inhaltlich etwas anderes stehen soll (andere Einheit, anderer Umfang) — es ueberschreibt alles " +
    "und braucht deshalb title und detail; bei 'set' watchEligible+watchSport mitgeben, sonst faellt die Einheit von der Uhr. " +
    "FESTE REGELN des Athleten (Wochenskelett) und bei Motocross 'keine Kraft am Fahrtag, auch nicht nach dem Fahren' prueft der Code: eine Einheit, die sie bricht, wird NICHT gesetzt. " +
    "Der Code prueft jede Aenderung VOR dem Speichern an der ganzen Woche. Bricht sie eine Grenze, ist NICHTS gespeichert: nenn ihm den Konflikt mit den Werten aus dem Ergebnis und hoechstens zwei Varianten, und warte auf seine Wahl. " +
    "'mark' nur fuer vergangene Tage (erledigt/ausgefallen/teilweise mit Grund) — sonst zaehlt jede Bewegung an dem Tag als erledigt. 'set'/'clear'/'move' sind fuer die Vergangenheit gesperrt. " +
    "REGELN (Referenzdokument): harte Einheiten nie an aufeinanderfolgenden Tagen; nach einer harten Einheit 48h bis zur naechsten harten; " +
    "zwei Einheiten am selben Tag nur mit slot am/pm und mind. 6h Abstand, Prioritaets-Einheit zuerst, nie fuer Einsteiger; " +
    "ein verschobener Longrun verdraengt keine Schluesseleinheit, sondern tauscht mit einer lockeren; " +
    "Wochenvolumen hoechstens +10% gegenueber der Vorwoche. Bist du unsicher, hol den Abschnitt mit consult_framework.",
  input_schema: {
    type: "object",
    properties: {
      operations: {
        type: "array",
        description: "Eine oder mehrere Operationen.",
        items: {
          type: "object",
          properties: {
            action: {
              type: "string",
              enum: ["set", "clear", "mark", "move", "pin", "unpin"],
              description:
                "pin = eine bestehende Einheit so festhalten, wie sie dasteht ('lass den Donnerstag so', 'der Lauf bleibt') — nur damit uebersteht sie jede Neuplanung, dein Satz allein tut es nicht; move = bestehende Einheit auf andere Zeit/Tagesabschnitt/Datum legen (nichts geht verloren), set = Tag inhaltlich neu belegen, clear = Tag leeren, mark = vergangenen Tag bewerten, unpin = eine fruehere Vereinbarung wieder freigeben.",
            },
            date: { type: "string", description: "YYYY-MM-DD. Bei move: wo die Einheit JETZT steht." },
            toDate: {
              type: "string",
              description: "Nur bei move: neues Datum (YYYY-MM-DD). Weglassen, wenn die Einheit am selben Tag bleibt.",
            },
            toSlot: {
              type: "string",
              enum: ["am", "ganztags", "pm"],
              description:
                "Nur bei move: neuer Tagesabschnitt. \"leg es auf den Abend\" ohne feste Uhrzeit = toSlot 'pm'. 'ganztags' nimmt eine Festlegung wieder zurueck.",
            },
            slot: {
              type: "string",
              enum: ["am", "pm"],
              description:
                "Welche Einheit gemeint ist, wenn an dem Tag ZWEI stehen (8.4). Bei einer Einheit weglassen. Fuer 'setz die Einheit auf den Abend' NICHT dieses Feld nehmen, sondern move mit toSlot. Doppeltag-Regeln: 6-8 h Abstand, die haertere zuerst, Ausdauer morgens und Kraft abends. Nicht fuer Einsteiger.",
            },
            vereinbart: {
              type: "boolean",
              description:
                "Gegen Neuplanung geschuetzt ist, was ihr im Gespraech abmacht: set, move und clear gelten ohne Angabe als vereinbart (set bis 14 Tage voraus, spaetere Tage nur mit true, wenn er GENAU DIESEN Tag so wollte). false NUR bei einem Umbau, den du ohne seinen Wunsch und ohne seine Zustimmung machst — dann darf die naechste Planung den Tag aendern.",
            },
            fixFaelltAus: {
              type: "boolean",
              description:
                "Nur bei set und clear: true, wenn ein FESTER Termin aus dem Wochenskelett (Vereinstraining, Match, fix) an GENAU DIESEM Datum ausfaellt — der Trainer hat abgesagt, das Spiel wurde verschoben. Der Ausfall wird gespeichert; ohne ihn traegt jede Neuplanung den Termin wieder ein. Das Skelett selbst bleibt unveraendert. Mit slot nur die eine Tageshaelfte.",
            },
            aufWunsch: {
              type: "string",
              description:
                "Bei set, move und clear, und NUR nachdem das Werkzeug die Aenderung abgelehnt hat und der Athlet sie danach ausdruecklich trotzdem will: seine Worte dazu, woertlich aus dem Chat kopiert. Der Code vergleicht sie mit seinen Nachrichten. Nie selbst formulieren, nie vorsorglich mitgeben. Eine Sperre wegen Krankheit oder Beschwerde hebt auch sein Wunsch nicht auf.",
            },
            jedeWoche: {
              type: "boolean",
              description:
                "PFLICHT bei jeder Wiederholung: sagt der Athlet \"jeden Mittwoch\", \"immer freitags frei\", \"woechentlich\" oder \"ab jetzt jede Woche\", setze true. Der Wochentag wird dann als DAUERHAFTE Struktur gespeichert und gilt in JEDER kuenftigen Woche — nicht nur an diesem einen Datum. Ohne dieses Flag ist die Aenderung nach dem aktuellen Planungsfenster wieder weg.",
            },
            title: { type: "string", description: "Kurztitel, nur bei set." },
            detail: {
              type: "string",
              description:
                "Nur bei set: die Ausfuehrung DIESER Einheit (Aufbau, Umfang, Intensitaet, Technik). Keine Begruendung, kein Bezug auf andere Tage oder Einheiten ('vor der Schwelle morgen', 'nach dem Longrun'), kein Tagesabschnitt — solche Saetze werden falsch, sobald sich ein anderer Tag bewegt, und der Code streicht sie.",
            },
            durationMin: { type: "integer", description: "Dauer in Minuten, nur bei set. Ruhetag = 0." },
            arbeitMin: {
              type: "integer",
              description:
                "PFLICHT bei set mit sessionTyp hit oder schwelle: die ECHTE Arbeitszeit im Zielband in Minuten, ohne Pausen, Ein- und Auslaufen (5x6 Min Schwelle = 30, 3x13x30/15 s = 20). Ein Schwellenreiz zaehlt erst ab 15, ein VO2max-Reiz ab 12 Minuten. Bei anderen Typen weglassen.",
            },
            startTime: {
              type: "string",
              description:
                "Startzeit als \"HH:MM\" in Ortszeit — bei set und bei move. Nennt der Athlet eine Zeit (\"mach 16 Uhr\", \"ich laufe um 18:30\"), traeg sie ein. Ohne genannte Zeit weglassen: dann steht die Einheit unter ihrem Tagesabschnitt, und die App behauptet keine Genauigkeit, die es nicht gibt. Bei move loescht \"\" eine frueher gesetzte Zeit wieder.",
            },
            outcome: {
              type: "string",
              enum: ["erledigt", "ausgefallen", "teilweise", "offen"],
              description: "Nur bei mark. offen = zuruecknehmen.",
            },
            outcomeNote: { type: "string", description: "Nur bei mark: kurz, warum." },
            watchEligible: WATCH_ELIGIBLE_SCHEMA,
            watchSport: WATCH_SPORT_SCHEMA,
            sessionTyp: {
              type: "string",
              enum: SESSION_TYPEN,
              description:
                "Nur bei set. Steuert, wie stark die Einheit bei schlechten Erholungswerten zurueckgenommen wird. Ohne Angabe aus dem Titel geraten.",
            },
          },
          required: ["action", "date"],
          additionalProperties: false,
        },
      },
    },
    required: ["operations"],
  },
};

type Operation = {
  action?: "set" | "clear" | "mark" | "move" | "pin" | "unpin";
  date?: string;
  toDate?: string;
  toSlot?: "am" | "ganztags" | "pm";
  slot?: "am" | "pm";
  vereinbart?: boolean;
  title?: string;
  detail?: string;
  durationMin?: number;
  arbeitMin?: number;
  startTime?: string;
  outcome?: "erledigt" | "ausgefallen" | "teilweise" | "offen";
  outcomeNote?: string;
  watchEligible?: boolean;
  watchSport?: WatchSport;
  watchSteps?: WatchStep[];
  sessionTyp?: SessionTyp;
  /** Wiederholung: den Wochentag zusaetzlich als dauerhafte Struktur speichern. */
  jedeWoche?: boolean;
  /** Ein fester Skelett-Termin faellt an diesem Datum aus (siehe SkelettAusfall). */
  fixFaelltAus?: boolean;
  /** Trotz fester Regel: die Worte des Athleten, woertlich (lib/festeRegelnPruefung.ts zitatBelegt). */
  aufWunsch?: string;
};
export type PlanEditToolInput = { operations?: Operation[] };

// Nicht nur das Format prüfen, sondern ob der Tag wirklich existiert:
// "2026-02-31" passt auf das Muster, ist aber kein Datum.
function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export async function executePlanEditTool(userId: string, input: PlanEditToolInput, athletenText?: string): Promise<string> {
  const operations = listeAusEingabe<Operation>(input.operations);
  if (operations.length === 0) return "Keine Operationen angegeben — nichts unternommen.";
  // Ein Vorgang im Protokoll (lib/planProtokoll.ts), auch wenn er mehrere Tage aendert. Der Grund
  // sind seine Worte, nicht eine Zusammenfassung des Modells.
  const vomCoach = operations.every((op) => quelleDerOperation(op) === "coach");
  const worte = athletenText?.replace(/\s+/g, " ").trim();
  return mitPlanProtokoll(
    userId,
    vomCoach
      ? { quelle: "coach", grund: "Vorschlag des Coachs in einer Nachricht" }
      : { quelle: "athlet", grund: worte ? `Im Chat: «${worte.length > 200 ? `${worte.slice(0, 200)}…` : worte}»` : "Im Chat besprochen" },
    () => fuehreAus(userId, operations, athletenText),
  );
}

async function fuehreAus(userId: string, operations: Operation[], athletenText?: string): Promise<string> {

  const results: string[] = [];
  // Wird nach der Schleife ausgewertet: mindestens eine uhr-taugliche
  // Einheit im 7-Tage-Fenster gesetzt -> Auto-Push anstossen (falls aktiv).
  let uhrPushFaellig = false;
  // Getrennt davon: hat sich der PLANINHALT geaendert? Der Kalender spiegelt
  // jeden Tag, nicht nur uhr-taugliche — ein geloeschter Tag muss dort ebenso
  // verschwinden wie eine neue Einheit erscheinen muss.
  let planGeaendert = false;
  /** Was ohne Angabe als abgemacht gilt: geschuetzt erst nach den Pruefungen (siehe unten bei set). */
  const schutzZuletzt: { id: string; title: string }[] = [];
  // Eine Rueckmeldung ('mark') aendert den Planinhalt nicht, ist aber
  // gespeichert. Griff weder sie noch eine Aenderung, sagt das Ergebnis
  // "Nichts geändert" — sonst begann es auch dann mit "Direkt im
  // Trainingsplan geändert", wenn jede Operation scheiterte, und das Nachfassen
  // (lib/engines/speicherBehauptung.ts) sah die Ablehnung nie.
  let markiert = false;

  // ── DAS WISSENSCHAFTSDOKUMENT GILT AUCH FUER EINZELNE TAGE ────────────────
  //
  // Die Neuplanung bekommt das Dokument im Volltext (lib/phasePlan.ts), der
  // Chat nur den Gate-Abschnitt. Seit dieses Werkzeug der Standardweg fuer
  // Plan-Aenderungen ist (Session 25), lief eine Einzeltag-Aenderung also
  // ohne jede Struktur-Pruefung durch — der Coach konnte einen fixen Termin
  // ueberschreiben, ohne es zu merken. Geprueft wird deshalb hier, in Code,
  // mit derselben Funktion, die auch die Neuplanung benutzt (R-35).
  //
  // Lazy geladen: die allermeisten Aufrufe brauchen es nicht, und ein
  // zusaetzlicher DB-Treffer pro Chat-Nachricht waere Verschwendung.
  // getAthleteProfile normalisiert das Skelett bereits (repo.ts) — hier also
  // kein zweiter Normalisierungslauf, sonst gaebe es zwei Wahrheiten.
  let skelettGeladen = false;
  let skelett: TrainingSkeleton | null = null;
  const holeSkelett = async (): Promise<TrainingSkeleton | null> => {
    if (!skelettGeladen) {
      skelettGeladen = true;
      skelett = await getAthleteProfile(userId)
        .then((p) => p.trainingSkeleton ?? null)
        .catch(() => null);
    }
    return skelett;
  };

  // ── EIN FESTER TERMIN FAELLT AUS ──────────────────────────────────────────
  //
  // "Der Trainer hat das Training morgen abgesagt": ohne gespeicherten Ausfall
  // war das nur eine Planzeile, und die naechste Neuplanung haengte das
  // Vereinstraining aus dem Skelett wieder an (24.09.2026). Jetzt steht der
  // Ausfall im Skelett — Normalisierung, Einzeltag-Pruefung, Abgleich und
  // Kontext lesen ihn. gesetztAm bleibt: keine neue Vereinbarung, kein Neuaufbau.
  const vermerkeAusfall = async (datum: string, slot: "am" | "pm" | undefined, grund: string): Promise<string | null> => {
    const s = await holeSkelett();
    const tag = weekdayShortZurich(datum) as Wochentag;
    if (!s || !s.eintraege.some((e) => e.rolle === "fix" && e.tag === tag)) {
      return `${datum}: fixFaelltAus ignoriert — an diesem Wochentag steht kein fester Termin im Wochenskelett.`;
    }
    const neu = mitAusfall(s, { datum, tag, ...(slot ? { slot } : {}), ...(grund ? { grund: grund.slice(0, 120) } : {}) });
    await updateAthleteProfile(userId, { trainingSkeleton: neu });
    skelett = neu;
    return `${datum}: fester Termin faellt aus — gespeichert, die Planung traegt ihn an diesem Tag nicht mehr ein.`;
  };

  // ── GEMELDETE BESCHWERDEN (lib/beschwerden.ts) ─────────────────────────────
  //
  // Eine Einheit, die eine gemeldete Beschwerde sperrt, wird hier nicht gesetzt: sonst
  // staende wieder ein Lauf im Plan, waehrend unter "## Beschwerden" die Laufpause
  // steht — genau der Widerspruch, den die Struktur beenden soll. Der Weg zurueck
  // fuehrt ueber den Stand der Beschwerde (manage_injury), nicht ueber eine Planzeile.
  // Lazy geladen wie das Skelett: die meisten Aufrufe setzen nichts Gesperrtes.
  //
  // Seit dem 23.12.2026 gilt dasselbe fuer eine offene Krankheit und fuer eine VERSCHOBENE
  // Einheit: beides warnte nur, nachdem es geschrieben war. Sicherheit steht in der Rangfolge
  // zuoberst (lib/planAenderung.ts) — kein Wunsch hebt sie auf, nur der nachgefuehrte Stand.
  let sperreGeladen = false;
  let sperreStand: { sperre: Sperre; hauptsport: string } | null = null;
  let krankheitStand: Awaited<ReturnType<typeof ladeKrankheitsLage>> | null = null;
  const gesundheitsSperre = async (op: Operation): Promise<string | null> => {
    const heute = todayIsoZurich();
    const date = op.date?.trim();
    const ziel = op.action === "move" ? op.toDate?.trim() || date : date;
    if (!date || !ziel || !isValidIsoDate(date) || !isValidIsoDate(ziel) || ziel < heute) return null;
    let zeile: { date: string; title: string; detail: string; sessionTyp: SessionTyp; durationMin: number | null; watchSport: string | null };
    if (op.action === "set" && op.title?.trim() && op.detail?.trim()) {
      const [title, detail] = [op.title.trim(), op.detail.trim()];
      zeile = { date, title, detail, sessionTyp: istSessionTyp(op.sessionTyp) ? op.sessionTyp : sessionTypAusText(title, detail), durationMin: op.durationMin ?? null, watchSport: op.watchSport ?? null };
    } else if (op.action === "move" && ziel !== date) {
      const q = quelleDerVerschiebung((await getPlannedWorkoutsByDate(userId, date)).map((w) => ({ ...w, detail: w.detail ?? "", watchSport: w.watchPlan?.sport ?? null })), op);
      if (!q) return null;
      zeile = { date: ziel, title: q.title, detail: q.detail, sessionTyp: istSessionTyp(q.sessionTyp) ? q.sessionTyp : sessionTypAusText(q.title, q.detail), durationMin: q.durationMin, watchSport: q.watchSport };
    } else {
      return null;
    }
    const kopf = op.action === "move" ? `Nichts verschoben ("${zeile.title}" vom ${date}): ` : `Nichts geändert für ${date}: `;
    if (!sperreGeladen) {
      sperreGeladen = true;
      [sperreStand, krankheitStand] = await Promise.all([
        getAthleteProfile(userId)
          .then((p) => ({ sperre: sperreAus(normalisiereBeschwerden(p.beschwerden), heute), hauptsport: p.sport as string }))
          .catch(() => null),
        ladeKrankheitsLage(userId, heute).catch(() => null),
      ]);
    }
    const krank = krankheitStand ? krankheitsVerstoss(zeile, krankheitStand, { heute }) : null;
    if (krank) {
      const nachfrage = krankheitStand?.offenSeit && !krankheitStand.heuteEingetragen ? " Fuer heute ist nichts dazu eingetragen: frag, ob es noch da ist." : "";
      return `${kopf}${krank} Geht es ihm besser, trag es ZUERST ein (log_health_metric, symptomfrei).${nachfrage} Auch auf seinen Wunsch geht es nicht an der Pause vorbei — bei Brust-, Atem- oder Herzbeschwerden rätst du ihm, das ärztlich abklären zu lassen.`;
    }
    if (!sperreStand || sperreStand.sperre.leer) return null;
    const opts = { heute, hauptsport: sperreStand.hauptsport };
    const verstoss = sperrVerstoss(zeile, sperreStand.sperre, opts);
    if (verstoss) return `${kopf}${verstoss} Geht es ihm besser, führ ZUERST den Stand nach (manage_injury update oder close) — oder plan etwas, das die Stelle nicht belastet.`;
    const baustein = bausteinVerstoss(zeile, sperreStand.sperre, opts);
    return baustein ? `${kopf}${baustein} Setz sie noch einmal ohne diesen Teil und sag ihm, was du weggelassen hast und warum.` : null;
  };

  // ── DIE FESTEN REGELN (lib/festeRegeln.ts) ─────────────────────────────────
  //
  // Eine Einheit, die eine Regel des Athleten bricht, wird NICHT geschrieben — bei Motocross
  // auch keine Kraft am Fahrtag. Ein Hinweis im Ergebnis genuegte nicht: am 22.12.2026 stand die
  // Kraft nach dem Fahren im Plan, obwohl die Abmachung im Kontext stand. Der Weg vorbei ist
  // sein ausdruecklicher Wunsch, woertlich zitiert und vom Code in seinen Nachrichten gefunden.
  let regelStand: RegelStand | null | undefined;
  const regelSperre = async (op: Operation, neu: RegelZeile, weg: (w: { id: string; date: string; slot: string | null }) => boolean): Promise<string | null> => {
    try {
      const netz = await import("./festeRegelnNetz");
      const heute = todayIsoZurich();
      if (regelStand === undefined) regelStand = await netz.ladeRegelStand(userId, heute);
      if (!regelStand) return null;
      const verstoesse = await netz.regelVerstoesseVon(userId, heute, regelStand, neu, weg);
      if (verstoesse.length === 0) return null;
      if (op.aufWunsch) {
        const seine = (await getCoachMessages(userId, 2, 60).catch(() => [])).filter((m) => m.role === "user").map((m) => m.content);
        if (zitatBelegt(op.aufWunsch, [...seine, athletenText ?? ""])) return null;
        return `${verstoesse[0].text} Das Zitat in aufWunsch steht so nicht in seinen Nachrichten — frag ihn, ob er es trotzdem will.`;
      }
      return `${verstoesse.map((v) => v.text).join(" ")} Will er es ausdruecklich trotzdem, setz es noch einmal mit aufWunsch (seine Worte, woertlich).`;
    } catch (err) {
      // Eine gescheiterte Pruefung haelt keine Aenderung auf: der Planlauf prueft noch einmal.
      console.error(`edit_planned_workouts: Regel-Pruefung fuer ${userId} fehlgeschlagen:`, err);
      return null;
    }
  };

  // Eine Operation, die an einer Regel scheitert, kommt nach den uebrigen noch einmal dran: "Kraft
  // auf Mittwoch, das Motocross vom Mittwoch auf Donnerstag" ist als Ganzes in Ordnung, nur die
  // Reihenfolge im Aufruf war es nicht.
  //
  // ── ZUERST DURCHSPIELEN, DANN SCHREIBEN (lib/planAenderung.ts, 23.12.2026) ──
  //
  // Die ganze betroffene Woche geht durch den Validator, BEVOR etwas gespeichert ist. Bricht sie
  // neu etwas, wird von diesem Aufruf nichts geschrieben: der Coach nennt den Konflikt und
  // hoechstens zwei Varianten. Rueckmeldungen zu vergangenen Tagen ('mark') laufen immer.
  // Was die Gesundheit sperrt, faellt vorher heraus und nennt seinen eigenen Weg (Stand nachfuehren).
  const erlaubt: Operation[] = [];
  for (const op of operations) {
    const gesperrt = await gesundheitsSperre(op);
    if (gesperrt) results.push(gesperrt);
    else erlaubt.push(op);
  }
  const { pruefeAenderung } = await import("./planAenderungNetz");
  const { ablehnung, genannt } = await pruefeAenderung(userId, erlaubt, todayIsoZurich(), athletenText);
  vermerkeKonflikt(genannt.map((b) => b.text));
  const schlange = erlaubt.filter((op) => !ablehnung || op.action === "mark").map((op) => ({ op, nochmal: false }));
  for (let i = 0; i < schlange.length; i++) {
    const { op, nochmal } = schlange[i];
    const date = op.date?.trim();
    if (!date) {
      results.push("Operation ohne Datum übersprungen.");
      continue;
    }
    // Datum prüfen statt blind schreiben: ein Tippfehler oder eine
    // Halluzination wie "2026-13-45" landete sonst als Textwert in der
    // Tabelle und der Tag tauchte in keinem Plan-Fenster je wieder auf —
    // die Änderung wäre stillschweigend verpufft, obwohl das Werkzeug
    // Erfolg gemeldet hat.
    if (!isValidIsoDate(date)) {
      results.push(`"${date}" ist kein gültiges Datum (erwartet YYYY-MM-DD) — übersprungen.`);
      continue;
    }
    // 'mark' ist die EINZIGE Operation für Vergangenes: sie schreibt das Soll
    // nicht um, sondern hält daneben fest, was tatsächlich passiert ist.
    if (op.action === "mark") {
      if (date > todayIsoZurich()) {
        results.push(`${date} liegt in der Zukunft — was dort passiert, steht noch nicht fest.`);
        continue;
      }
      const outcome = op.outcome === "offen" ? null : (op.outcome ?? null);
      if (op.outcome && !outcome && op.outcome !== "offen") {
        results.push(`${date}: unbekanntes outcome "${op.outcome}" — übersprungen.`);
        continue;
      }
      // Ohne Slot gilt die Rueckmeldung fuer alle Einheiten des Tages
      // ("war krank"), mit Slot nur fuer die genannte.
      const ok = await markPlannedWorkoutOutcome(userId, date, outcome, op.outcomeNote?.trim() || null, op.slot);
      if (!ok) {
        results.push(`${date}: für diesen Tag steht keine geplante Einheit im Plan — nichts festgehalten.`);
        continue;
      }
      results.push(
        outcome === null
          ? `${date}: Rückmeldung zurückgenommen, wird wieder aus den Aktivitäten abgeleitet.`
          : `${date}: als "${outcome}" festgehalten${op.outcomeNote ? ` (${op.outcomeNote.trim()})` : ""}.`,
      );
      markiert = true;
      continue;
    }

    // Vergangene Tage sind die Aufzeichnung des Solls (Soll-Ist-Vergleich,
    // siehe lib/plan.ts) und dürfen nicht nachträglich umgeschrieben werden —
    // korrigieren lässt sich dort nur über 'mark' (s.o.).
    if (date < todayIsoZurich()) {
      results.push(
        `${date} liegt in der Vergangenheit — das Soll wird nicht mehr umgeschrieben. Nutze 'mark', um festzuhalten, was wirklich war.`,
      );
      continue;
    }

    // Eine Abmachung (Stufe 2) aendert der Coach nie von sich aus (Stufe 5): er fragt.
    const abgemacht = abmachungenImWeg(await getPlannedWorkoutsByDate(userId, date).then((zs) => zs.map((z) => ({ ...z, detail: z.detail ?? "" }))), op);
    if (abgemacht.length > 0) {
      results.push(
        `Nichts geändert für ${date}: ${abgemacht.map((z) => `"${z.title}"`).join(" und ")} ist mit ihm abgemacht. Von dir aus änderst du das nicht — nenn ihm den Grund mit den Werten und frag ihn.`,
      );
      continue;
    }

    // ── «DIE EINHEIT BLEIBT SO» (R-144, 24.12.2026) ──────────────────────────
    //
    // Dafuer gab es keinen Weg: der Coach sagte zu, und die naechste Neuplanung ueberschrieb den
    // Tag. Festhalten heisst: genau diese Zeile gilt als vereinbart, ihr Inhalt bleibt, wie er ist.
    if (op.action === "pin") {
      const stehende = (await getPlannedWorkoutsByDate(userId, date)).filter((w) => w.sessionTyp !== "ruhe" && (!op.slot || w.slot === op.slot));
      if (stehende.length === 0) {
        results.push(`${date}: dort steht keine Einheit, die du festhalten koenntest — NICHTS festgehalten.`);
        continue;
      }
      for (const w of stehende) await schuetzePlannedWorkout(userId, { id: w.id, title: w.title });
      results.push(`${date}: ${stehende.map((w) => `"${w.title}"`).join(" und ")} festgehalten — bleibt bei jeder Neuplanung, wie es ist. Nur eine Krankheit oder Verletzung geht vor, und das wird ihm gemeldet.`);
      continue;
    }

    if (op.action === "unpin") {
      // Gibt einen frueher vereinbarten Tag wieder fuer die Neuplanung frei.
      // Ohne diesen Weg gab es keinen Rueckweg ausser dem Komplett-Reset — ein
      // Athlet, der einmal "der Samstag bleibt so" gesagt hat, sass danach
      // dauerhaft auf einem Tag fest, den der Coach nicht mehr anpassen durfte.
      const n = await unpinPlannedWorkoutsForDate(userId, date);
      results.push(
        n > 0
          ? `${date}: Vereinbarung aufgehoben — der Tag wird wieder mitgeplant.`
          : `${date}: war gar nicht als vereinbart markiert.`,
      );
      planGeaendert = true;
      continue;
    }

    // ── VERSCHIEBEN STATT NEU ERFINDEN ───────────────────────────────────────
    //
    // "leg das Training auf den Abend", "mach 16 Uhr", "schieb den Longrun auf
    // Sonntag" — bis zum 09.09.2026 gab es dafuer nur 'set', und 'set' ist ein
    // vollstaendiges Ueberschreiben mit Pflichtfeldern title und detail. Der
    // Coach haette die Einheit komplett neu tippen muessen; vergisst er dabei
    // watchSport, faellt sie von der Uhr. An Produktionsdaten belegt: er hat es
    // gelassen und dem Athleten gesagt, das Werkzeug nehme die Startzeit nicht
    // an — dreimal in einem Gespraech.
    //
    // Hier wird die Zeile bewegt, nicht ersetzt: Titel, Beschreibung, Dauer,
    // Session-Typ, Uhr-Plan, Vereinbarung und Garmin-IDs bleiben unangetastet.
    if (op.action === "move") {
      const alle = await getPlannedWorkoutsByDate(userId, date);
      if (alle.length === 0) {
        results.push(`${date}: dort steht keine Einheit — nichts zu verschieben.`);
        continue;
      }
      // Bei einem AM/PM-Paar muss klar sein, welche gemeint ist. Zu raten
      // hiesse, mit gleicher Wahrscheinlichkeit die falsche zu verschieben.
      const quelle = op.slot ? alle.find((w) => w.slot === op.slot) : alle.length === 1 ? alle[0] : null;
      if (!quelle) {
        results.push(
          op.slot
            ? `${date}: dort steht keine ${slotLabel(op.slot)}-Einheit.`
            : `${date}: dort stehen zwei Einheiten (${alle.map((w) => slotLabel(w.slot) || "ganztags").join(", ")}) — sag mit slot, welche gemeint ist.`,
        );
        continue;
      }

      const zielDatum = op.toDate?.trim() || date;
      if (!isValidIsoDate(zielDatum)) {
        results.push(`"${zielDatum}" ist kein gültiges Datum (erwartet YYYY-MM-DD) — übersprungen.`);
        continue;
      }
      if (zielDatum < todayIsoZurich()) {
        results.push(`${zielDatum} liegt in der Vergangenheit — dorthin wird nichts verschoben.`);
        continue;
      }
      const zielSlot = op.toSlot ?? quelle.slot ?? "ganztags";
      const startNeu =
        op.startTime === undefined
          ? undefined
          : op.startTime.trim() === ""
            ? null
            : startzeitAusSpalte(op.startTime) != null
              ? op.startTime
              : undefined;
      if (op.startTime !== undefined && startNeu === undefined) {
        results.push(`${date}: "${op.startTime}" ist keine lesbare Uhrzeit (erwartet HH:MM) — Zeit nicht gesetzt.`);
      }
      if (zielDatum === date && zielSlot === (quelle.slot ?? "ganztags") && startNeu === undefined) {
        results.push(`${date}: nichts zu verschieben — Tag, Tagesabschnitt und Uhrzeit bleiben gleich.`);
        continue;
      }

      // 8.4 gilt auch hier: am Ziel darf nicht ein Ganztags- neben einem
      // AM/PM-Eintrag stehen. Die Quelle selbst ist nie "kollidierend".
      const amZiel = zielDatum === date ? alle : await getPlannedWorkoutsByDate(userId, zielDatum);
      const kollidierend = amZiel.filter(
        (w) =>
          w.id !== quelle.id &&
          (zielSlot === "ganztags" ? true : w.slot === "ganztags" || w.slot === zielSlot),
      );
      // Eine vereinbarte Einheit am Ziel wird nie still ueberschrieben (Audit 10.11.2026,
      // S-1): sie ist eine Aussage des Athleten. Er soll den Tag erst freigeben (unpin)
      // oder einen anderen waehlen.
      const vereinbartAmZiel = kollidierend.find((w) => w.pinned);
      if (vereinbartAmZiel) {
        results.push(
          `${zielDatum}: dort steht eine vereinbarte Einheit ("${vereinbartAmZiel.title}") — nichts verschoben. Gib den Tag zuerst mit unpin frei oder waehle einen anderen.`,
        );
        continue;
      }
      if (zielDatum !== date) {

        const bruch = await regelSperre(
          op,
          { date: zielDatum, title: quelle.title, detail: quelle.detail ?? "", sessionTyp: quelle.sessionTyp, durationMin: quelle.durationMin, arbeitMin: quelle.arbeitMin, watchSport: quelle.watchPlan?.sport ?? null },
          (w) => w.id === quelle.id || kollidierend.some((x) => x.id === w.id),
        );
        if (bruch) {
          if (!nochmal && i < operations.length - 1) schlange.push({ op, nochmal: true });
          else results.push(`Nichts verschoben ("${quelle.title}" vom ${date}): ${bruch}`);
          continue;
        }
      }
      const verdraengt: string[] = [];
      for (const w of kollidierend) {
        await bestEffortRemoveFromWatch(userId, w);
        await deletePlannedWorkoutByDate(userId, zielDatum, w.slot);
        verdraengt.push(w.title);
      }

      // Nur bei einem TAGESWECHSEL ist der Uhr-Termin falsch — Garmin plant auf
      // einen Tag, nicht auf eine Uhrzeit. Innerhalb desselben Tages bleibt er
      // gueltig, und ihn abzuraeumen wuerde eine funktionierende Einheit
      // grundlos von der Uhr nehmen.
      if (zielDatum !== date) await bestEffortRemoveFromWatch(userId, quelle);

      const ok = await verschiebePlannedWorkout(userId, date, quelle.slot ?? "ganztags", {
        date: zielDatum,
        slot: zielSlot,
        startTime: startNeu,
        // Eine verschobene Einheit ist eine Entscheidung des Athleten: ohne Pin wuerde die
        // naechste Neuplanung sie zurueckdrehen (Audit 10.11.2026, K-3). Ungefragte
        // Aenderungen kommen mit vereinbart=false (lib/massnahmeHorizont.ts).
        vereinbart: op.vereinbart !== false,
      });
      if (!ok) {
        results.push(`${date}: "${quelle.title}" liess sich nicht verschieben.`);
        continue;
      }
      planGeaendert = true;
      if (quelle.watchPlan && zielDatum <= shiftIsoDate(todayIsoZurich(), 6)) uhrPushFaellig = true;

      // ── DER GERAEUMTE TAG IST FREI, NICHT LEER (24.10.2026) ────────────────
      //
      // verschiebePlannedWorkout aendert nur das Datum, der Ausgangstag hatte
      // danach keine Zeile mehr. Bis hierher saete das naechste Lesen dort den
      // Standardplan — eine Einheit, die der Athlet gerade weggeschoben hatte.
      // Seit die Saat nicht mehr in einen Plan des Coachs laeuft (lib/plan.ts,
      // Grenze 4), waere der Tag ein Loch: die Abdeckung endete dort, und
      // planRefreshNeed stiesse fuer "schieb es auf morgen" einen vollen
      // Neuaufbau an. Ein Ruhetag sagt, was stimmt. Bewusst nicht vereinbart:
      // die naechste Neuplanung darf den Tag wieder belegen.
      if (zielDatum !== date && date >= todayIsoZurich() && (await getPlannedWorkoutsByDate(userId, date)).length === 0) {
        await setPlannedWorkout(userId, date, {
          day: weekdayShortZurich(date),
          title: "Ruhetag",
          // Nur, was fuer diesen Tag gilt: "auf den 27.11. verschoben" stimmte nach der
          // naechsten Verschiebung nicht mehr (lib/nurAusfuehrung.ts).
          detail: "Kein Training an diesem Tag.",
          watchPlan: null,
          sessionTyp: "ruhe",
          durationMin: 0,
        });
      }

      const wohin = [
        zielDatum !== date ? `auf ${zielDatum}` : null,
        zielSlot !== (quelle.slot ?? "ganztags") ? (slotLabel(zielSlot) ? `auf ${slotLabel(zielSlot)}` : "auf den ganzen Tag") : null,
        startNeu === null ? "ohne feste Uhrzeit" : startNeu ? `auf ${startNeu} Uhr` : null,
      ]
        .filter(Boolean)
        .join(", ");
      results.push(
        `${date}: "${quelle.title}" verschoben ${wohin}. Inhalt, Dauer und Uhr-Tauglichkeit bleiben unverändert${
          zielDatum !== date && quelle.watchPlan ? " — der Uhr-Termin wird auf den neuen Tag nachgezogen" : ""
        }${op.vereinbart === false ? "" : " Der Tag ist damit vereinbart: Neuplanungen lassen ihn stehen."}${
          verdraengt.length > 0 ? ` Am Ziel wurde dafuer geloescht: ${verdraengt.map((t) => `"${t}"`).join(", ")}.` : ""
        }`,
      );
      continue;
    }

    if (op.action === "clear") {
      // Ohne Slot wird der GANZE Tag geleert, mit Slot nur die eine Einheit —
      // sonst liesse sich von einem AM/PM-Paar die Abendeinheit nicht
      // streichen, ohne die Morgeneinheit mitzunehmen.
      const alle = await getPlannedWorkoutsByDate(userId, date);
      const betroffen = op.slot ? alle.filter((w) => w.slot === op.slot) : alle;
      if (betroffen.length === 0) {
        results.push(`${date}: nichts zu löschen, war bereits leer.`);
        continue;
      }
      for (const w of betroffen) await bestEffortRemoveFromWatch(userId, w);
      await deletePlannedWorkoutByDate(userId, date, op.slot);
      planGeaendert = true;

      // ── EIN GELEERTER TAG MUSS GELEERT BLEIBEN ────────────────────────────
      //
      // Ohne das Folgende war "streich das Training morgen" nur so lange
      // wirksam, bis irgendetwas eine Neuplanung ausloeste: die schreibt fuer
      // jeden Tag ab heute eine Zeile, und ein Loch fuellt sie zwangslaeufig
      // wieder. Der Athlet haette denselben Tag immer wieder streichen muessen.
      const rest = await getPlannedWorkoutsByDate(userId, date);
      if (op.fixFaelltAus === true) {
        const vermerk = await vermerkeAusfall(date, op.slot, op.outcomeNote ?? op.detail ?? "");
        if (vermerk) results.push(vermerk);
      }
      // Ein fixer Termin ueberlebt auch ein "streich mir den Tag": das
      // Vereinstraining findet statt, ob wir es planen oder nicht. Ihn als
      // Ruhetag zu begraben waere eine falsche Tatsachenbehauptung im Plan.
      const fixHinweis = await ergaenzeFixenTermin(userId, date, await holeSkelett());
      const restNachFix = fixHinweis ? await getPlannedWorkoutsByDate(userId, date) : rest;
      if (fixHinweis) results.push(fixHinweis);
      if (restNachFix.length === 0) {
        // Nichts mehr da: ein vereinbarter Ruhetag ist eine Aussage, kein Loch.
        // Er steht damit auch sichtbar auf /plan, statt dass der Tag einfach
        // fehlt und niemand weiss, ob geplant oder vergessen.
        await setPlannedWorkout(userId, date, {
          day: weekdayShortZurich(date),
          title: "Ruhetag",
          detail: "Kein Training an diesem Tag.",
          watchPlan: null,
          sessionTyp: "ruhe",
          durationMin: 0,
          // Ausdrueckliche Streichung des Athleten — die Neuplanung darf den
          // Tag nicht wieder befuellen. NICHT bei einer Aenderung, die der Coach von
          // sich aus macht (vereinbart=false): "ein Tag, den du so aenderst, ist nie
          // vereinbart" (lib/proaktivRunde.ts) — sonst ueberlebt ein ungefragter Ruhetag
          // jede Neuplanung (Audit 10.11.2026, S-4).
          vereinbart: op.vereinbart !== false,
        });
      } else if (op.vereinbart !== false) {
        // Nur eine Einheit eines Doppeltags gestrichen: der Rest des Tages ist
        // damit ebenfalls seine Entscheidung und darf nicht umgebaut werden.
        await pinPlannedWorkoutsForDate(userId, date);
      }
      results.push(
        `${date}: ${betroffen.map((w) => `"${w.title}"`).join(" und ")} gelöscht${restNachFix.length === 0 ? " (Tag steht jetzt als vereinbarter Ruhetag)" : ""}.`,
      );
      continue;
    }

    if (op.action === "set") {
      if (!op.title?.trim() || !op.detail?.trim()) {
        results.push(`${date}: 'set' braucht title und detail — übersprungen.`);
        continue;
      }
      // R-84 Punkt 4: eine harte Einheit braucht ihre echte Arbeitszeit — daran haengt,
      // ob sie als Reiz der Woche zaehlt (lib/reiz.ts). Fehlt sie, wird NICHTS
      // geschrieben: das Modell ergaenzt die Zahl im selben Zug, statt dass eine
      // Zeile ohne Dosis stehen bleibt.
      const setTyp = istSessionTyp(op.sessionTyp) ? op.sessionTyp : sessionTypAusText(op.title.trim(), op.detail.trim());
      if (reizArtDesTyps(setTyp) && arbeitMinFuer({ sessionTyp: setTyp, arbeitMin: op.arbeitMin }) == null) {
        results.push(
          `Nichts geändert für ${date}: "${op.title.trim()}" ist eine harte Einheit (${setTyp}) — es fehlt arbeitMin, die echte Arbeitszeit im Zielband ohne Pausen. Setz die Einheit noch einmal mit arbeitMin.`,
        );
        continue;
      }

      const setSlot = op.slot ?? "ganztags";
      const bruch = await regelSperre(
        op,
        { date, title: op.title.trim(), detail: op.detail.trim(), sessionTyp: setTyp, durationMin: op.durationMin ?? null, arbeitMin: op.arbeitMin ?? null, watchSport: op.watchSport ?? null },
        // Dieselbe Tageshaelfte wird ueberschrieben, Ganztag und Paar raeumen einander ab (unten).
        (w) => w.date === date && (setSlot === "ganztags" || w.slot === "ganztags" || w.slot === setSlot),
      );
      if (bruch) {
        if (!nochmal && i < operations.length - 1) schlange.push({ op, nochmal: true });
        else results.push(`Nichts geändert für ${date}: ${bruch}`);
        continue;
      }
      // War an diesem Datum vorher etwas anderes gepusht, ist der Uhr-
      // Eintrag jetzt inhaltlich falsch (anderer Tag-Inhalt) — best effort
      // entfernen, BEVOR die Zeile überschrieben wird (danach wären
      // garminWorkoutId/garminScheduleId nicht mehr auffindbar).
      const slot = op.slot ?? "ganztags";
      const existing = await getPlannedWorkoutByDate(userId, date, slot);
      if (existing) await bestEffortRemoveFromWatch(userId, existing);

      // 8.4: ein Tag hat entweder EINE Einheit ("ganztags") oder ein AM/PM-Paar
      // — gemischt waere die Reihenfolge nicht mehr eindeutig, und genau daran
      // haengt die Regel "die Prioritaets-Einheit zuerst am Tag". Wird also
      // eine AM- oder PM-Einheit gesetzt, verschwindet eine vorhandene
      // Ganztags-Einheit desselben Tages; und umgekehrt raeumt eine
      // Ganztags-Einheit das Paar ab. Der Coach muss diese Regel nicht kennen,
      // sie wird hier durchgesetzt.
      const kollidierend = (await getPlannedWorkoutsByDate(userId, date)).filter((w) =>
        slot === "ganztags" ? w.slot !== "ganztags" : w.slot === "ganztags",
      );
      for (const w of kollidierend) {
        await bestEffortRemoveFromWatch(userId, w);
        await deletePlannedWorkoutByDate(userId, date, w.slot);
      }

      // Uhr-tauglich braucht nur noch die Sportart. Die Schrittfolge darf
      // mitgeliefert werden, MUSS aber nicht — fehlt sie, entsteht sie beim
      // Push aus dem detail-Text (lib/watchStepGen.ts). Das nimmt genau den
      // Brocken aus dem Werkzeug-Aufruf, der ihn früher über die Token-Grenze
      // getrieben und dadurch die ganze Änderung wirkungslos gemacht hat.
      const eligible = op.watchEligible === true && !!op.watchSport;
      const steps = op.watchSteps && op.watchSteps.length > 0 ? op.watchSteps : [];
      planGeaendert = true;
      // Er hat es ausdruecklich so gewollt: ab sofort geschuetzt, und die Pruefungen unten nehmen
      // es als seine Entscheidung. Ohne Angabe gilt es auch als abgemacht — der Schutz kommt dann
      // aber erst NACH den Pruefungen. Sonst hielten sie fuer seine Entscheidung, was das Modell
      // gerade selbst gesetzt hat, und «hoechstens eine Einheit am Mittwoch» bliebe ungemeldet.
      const seinWunsch = op.vereinbart === true || (op.vereinbart == null && op.aufWunsch != null);
      const gilt = seinWunsch || (op.vereinbart == null && date <= shiftIsoDate(todayIsoZurich(), ABGEMACHT_TAGE));
      await setPlannedWorkout(userId, date, {
        // Vorher stand hier bei fehlender Angabe das ganze ISO-Datum als
        // "Wochentag" — auf /plan las sich das als "2026-08-01" in der
        // Spalte, in der Mo/Di/Mi stehen sollte.
        day: weekdayShortZurich(date),
        title: op.title.trim(),
        detail: op.detail.trim(),
        slot,
        // Nur uebernehmen, wenn als "HH:MM" lesbar — ein freier Text in
        // dieser Spalte waere schlimmer als gar keine Uhrzeit.
        startTime: startzeitAusSpalte(op.startTime) != null ? op.startTime : null,
        watchPlan: eligible ? { sport: op.watchSport!, steps } : null,
        // 16.1: der Typ entscheidet, wie stark diese Einheit gegatet wird.
        // Ohne Angabe aus dem Text ableiten statt null zu speichern — sonst
        // faellt die Einheit beim Gating in den vorsichtigsten Zweig.
        sessionTyp: setTyp,
        durationMin: typeof op.durationMin === "number" ? op.durationMin : null,
        arbeitMin: arbeitMinFuer({ sessionTyp: setTyp, arbeitMin: op.arbeitMin }),
        // Im Gespraech abgemacht: geschuetzt, ausser das Modell sagt, es sei sein eigener Umbau.
        // Ungefragte Nachrichten schicken immer false (lib/massnahmeHorizont.ts).
        vereinbart: seinWunsch,
      });
      if (gilt && !seinWunsch) {
        // Gelesen statt aus dem Aufruf: der Titel wird beim Schreiben bereinigt.
        const zeile = (await getPlannedWorkoutsByDate(userId, date)).find((w) => w.slot === slot);
        if (zeile) schutzZuletzt.push({ id: zeile.id, title: zeile.title });
      }
      if (op.watchEligible === true && !eligible) {
        results.push(`${date}: "${op.title.trim()}" gesetzt — aber ohne watchSport, daher nicht auf die Uhr pushbar.`);
      } else {
        results.push(
          `${date}${slotLabel(slot) ? ` ${slotLabel(slot)}` : ""}: "${op.title.trim()}" gesetzt${eligible ? " (bereit für die Uhr)" : ""}.${gilt ? " Damit vereinbart: Neuplanungen lassen den Tag stehen." : ""}`,
        );
      }
      if (eligible && date <= shiftIsoDate(todayIsoZurich(), 6)) uhrPushFaellig = true;

      // Hat dieses 'set' einen FIXEN Termin verdraengt? Ein Vereinstraining
      // oder Match ist keine Trainingsentscheidung des Coachs, sondern ein
      // Termin, den der Athlet gar nicht verschieben kann. Ohne diese Pruefung
      // konnte "setz mir Dienstag eine Schwelleneinheit" das Fussballtraining
      // spurlos ersetzen — genau der gemeldete Fall, nur eine Ebene tiefer.
      // AUSSER der Termin faellt an diesem Datum ausdruecklich aus.
      if (op.fixFaelltAus === true) {
        const vermerk = await vermerkeAusfall(date, op.slot, op.detail ?? "");
        if (vermerk) results.push(vermerk);
      }
      const hinweis = await ergaenzeFixenTermin(userId, date, await holeSkelett());
      if (hinweis) results.push(hinweis);
      continue;
    }

    results.push(`${date}: unbekannte Aktion "${op.action}" — übersprungen.`);
  }

  // ── WIEDERHOLUNGEN WERDEN DAUERHAFTE STRUKTUR, NICHT EINZELTAGE ──────────
  //
  // DER GEMELDETE FEHLER: sagt der Athlet "jeden Mittwoch Social Ride" oder
  // "freitags immer frei", schrieb der Coach das bisher als einzelne Tage in
  // planned_workouts — mit `vereinbart`, also gepinnt. An Produktionsdaten
  // belegt: ein Konto hatte "Social Ride" am 19.08. UND 26.08. gepinnt und
  // Ruhetage an Fr 21.08. und So 23.08. — in der Woche darauf war der Freitag
  // plotzlich Krafttraining. Sobald das Planungsfenster weiterrueckt, ist die
  // Absprache weg, und der Athlet muss sie erneut aussprechen.
  //
  // Das Skelett (R-35) ist der richtige Ort dafuer, und es existiert laengst —
  // nur lag es hinter einem ANDEREN Werkzeug (update_athlete_settings). Zwei
  // Werkzeuge fuer eine Absicht heisst in der Praxis: eines davon wird
  // vergessen. Deshalb schreibt `jedeWoche` hier mit, in derselben Handlung.
  //
  // Abschnitt 4 des Anforderungsdokuments verlangt genau das: "Wiederkehrende
  // Muster werden wie das Trainingsskelett (R-35) als bestaetigte Struktur
  // gespeichert und respektiert."
  const eintraege: SkelettEintrag[] = ablehnung ? [] : wiederholungsEintraege(operations.filter((o) => o.date && isValidIsoDate(o.date)));
  if (eintraege.length > 0) {
    try {
      const vorher = await holeSkelett();
      const neu = mergeSkelett(vorher, eintraege, [], { quelle: "chat" });
      await updateAthleteProfile(userId, { trainingSkeleton: neu });
      // Gemeldet wird, was im Skelett STEHT, nicht was gewuenscht war: eine
      // Haelfte neben einem Ganztags-Tag wird zum Paar (mergeSkelett), und
      // ohne diesen Abgleich meldete das Werkzeug auch dann "gespeichert",
      // wenn die Normalisierung den Eintrag verwarf.
      const tage = new Set(eintraege.map((x) => x.tag));
      const liste = (neu?.eintraege ?? [])
        .filter((x) => tage.has(x.tag))
        .map((x) => `${x.tag}${x.slot ? " " + x.slot : ""} = ${x.rolle}`)
        .join(", ");
      results.push(`Als feste Wochenstruktur gespeichert (${liste}) — gilt ab jetzt in JEDER Woche, nicht nur an diesem Datum.`);
    } catch (err) {
      // Der Einzeltag ist bereits geschrieben — eine gescheiterte Struktur
      // darf das nicht mitreissen. Aber EHRLICH sagen, dass die Wiederholung
      // nicht sitzt: sonst glaubt der Athlet, sie gelte dauerhaft.
      console.error(`edit_planned_workouts: Wochenstruktur fuer ${userId} nicht gespeichert:`, err);
      results.push("Der einzelne Tag ist geändert, die WÖCHENTLICHE Wiederholung konnte ich aber nicht speichern — sag es mir bitte nochmal.");
    }
  }

  // ── HINTER DER EIGENEN AENDERUNG AUFRAEUMEN ───────────────────────────────
  //
  // Oben wird geprueft, was NEU gesetzt wird. Die andere Richtung: er faehrt am Dienstag, und dort
  // stand schon Kraft. Was nicht vereinbart ist, faellt hier weg, ohne dass das Modell daran
  // denken muss; Vereinbartes meldet das ACHTUNG im Ergebnis.
  if (planGeaendert) {
    const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
    try {
      const heute = todayIsoZurich();
      if ((await getAthleteProfile(userId)).sport === "mx") {
        const { streicheKraftAmFahrtagImPlan } = await import("./wochenvertragNetz");
        results.push(...(await streicheKraftAmFahrtagImPlan(userId, heute, daten)));
      }
      const { setzeRegelnImPlanDurch } = await import("./festeRegelnNetz");
      results.push(...(await setzeRegelnImPlanDurch(userId, heute, daten)));
    } catch (err) {
      console.error(`edit_planned_workouts: Aufraeumen nach festen Regeln fuer ${userId} fehlgeschlagen:`, err);
    }
  }

  // DER GEMELDETE FEHLER: "Aktivitäten automatisch auf die Uhr laden ist
  // aktiv, aber ich muss immer noch manuell hochladen." Auto-Push feuerte
  // bisher NUR nach einer vollen Plan-Regenerierung — dieses Werkzeug ist
  // aber seit Session 25 der Standardweg für Planänderungen und liess jede
  // Einheit auf "Bereit für die Uhr" stehen. Jetzt: eigener Anstoss in einer
  // eigenen Invocation (Session-31-Muster), nur fürs genaue 7-Tage-Fenster.
  //
  // DERSELBE Anstoss deckt den Kalender mit ab: die Zielroute spiegelt in
  // einem Durchgang auf die Uhr UND in den Schreibkalender. Deshalb reicht
  // hier EINE Bedingung mit zwei Gruenden — sonst haette ein Athlet ohne
  // Garmin, aber mit Kalender, nie eine Spiegelung bekommen.
  if (uhrPushFaellig || planGeaendert) {
    try {
      // Ruht der Coach (Probezeit vorbei, Abo pausiert), spiegelt Sniixx nichts
      // von selbst (16.11.2026): die Aenderung kam dann aus einer KI-App, und
      // deren Abo umfasst nur die Verbindung (Fynn: „sonst nichts“). Der Weg
      // auf die Uhr ruft fuer die Schritte ein Modell. Auf die Uhr kommt die
      // Einheit dann nur ausdruecklich — derselbe Grund wie im proaktiven Lauf.
      const coachRuht = await coachRuhtFuer(userId);
      const autoPush = uhrPushFaellig && (await getGarminAutoPush(userId));
      const uhr = !coachRuht && autoPush;
      const kalender = !coachRuht && planGeaendert && !!(await getWriteTargetCalendar(userId));
      // Intervals.icu, Wahoo, COROS: dort IST das Verbinden die Freigabe
      // (lib/uhr/zieleLauf.ts). Ohne diesen Anstoss holte erst der naechste
      // Hintergrundlauf die Aenderung nach. Dynamisch geladen: was ein
      // Werkzeug laedt, darf coachTools nicht statisch erreichen. Und eine
      // gescheiterte Abfrage hier darf den Anstoss fuer Uhr und Kalender
      // nicht mitreissen.
      const fern =
        !coachRuht &&
        planGeaendert &&
        (await import("./uhr/zieleLauf").then((m) => m.hatOffeneFernZiele(userId)).catch(() => false));
      if (uhr || kalender || fern) {
        await dispatchWatchSync(userId);
        if (uhr && kalender) results.push("Geht jetzt im Hintergrund auf die Uhr und in deinen Kalender.");
        else if (uhr) results.push("Auto-Push aktiv: die Einheiten gehen jetzt im Hintergrund auf die Uhr.");
        else results.push("Dein Kalender wird im Hintergrund nachgezogen.");
      } else if (coachRuht && autoPush) {
        results.push("Der Sniixx-Coach pausiert: auf die Uhr kommt die Einheit nur auf ausdrücklichen Wunsch (push_workout_to_watch).");
      }
    } catch (err) {
      console.error(`edit_planned_workouts: Spiegelungs-Anstoss fehlgeschlagen für ${userId}:`, err);
    }
  }

  revalidatePath("/");
  revalidatePath("/plan");

  // ── DER NEUE STAND GEHÖRT INS ERGEBNIS ───────────────────────────────────
  //
  // Der Athletenkontext wird EINMAL vor dem Modellaufruf gebaut und danach nie
  // wieder — auch nicht, nachdem dieses Werkzeug den Plan geändert hat. Der
  // "## Trainingsplan"-Block im Prompt zeigt in der Abschluss-Runde also noch
  // den Stand VOR der Änderung, und er trägt die Überschrift "der einzige
  // gültige". Ohne Gegengewicht antwortet das Modell aus dem veralteten Block
  // und nennt Einheiten, die es gerade selbst verschoben hat.
  //
  // Den ganzen Kontext neu zu bauen wäre der teure Weg (zusätzliche Abfragen,
  // und der gecachte Prefix wäre hin). Es genügt, den geänderten Ausschnitt
  // mitzugeben: er steht im Prompt NACH dem alten Block und ist damit die
  // jüngere, spezifischere Quelle.
  const neuerStand = await planAusschnitt(userId, operations);
  const verstoesse = await vereinbarungenVerletzt(userId, operations);
  const regeln = planGeaendert ? await festeRegelnVerletzt(userId, operations) : "";
  const krank = await krankheitsWarnung(userId, operations);
  const wochen = planGeaendert ? await wochenvertragVerletzt(userId, operations) : "";
  const sportarten = planGeaendert ? await sportartenVerletzt(userId, operations) : "";
  const langerLauf = planGeaendert ? await langerLaufVerletzt(userId, operations) : "";
  const fahrtage = planGeaendert ? await rennserieVerletzt(userId, operations) : "";
  const abgesagt = planGeaendert ? await abgesagterFahrtagVerletzt(userId, operations) : "";
  const abstand = planGeaendert ? await abstandVerletzt(userId, operations) : "";
  const kraftAbstand = planGeaendert ? await kraftAbstandVerletzt(userId, operations) : "";
  const umfang = planGeaendert ? await umfangVerletzt(userId, operations) : "";
  const testZiel = planGeaendert ? await testZielVerletzt(userId, operations) : "";
  const zielwert = planGeaendert ? await zielwertVerletzt(userId, operations) : "";
  const trotzdem = planGeaendert
    ? genanntText(genannt, {
        abmachung: !!verstoesse, kraft: !!wochen, sport: !!sportarten, langerLauf: !!langerLauf, rennserie: !!fahrtage,
        abstand: !!abstand, kraftAbstand: !!kraftAbstand, umfang: !!umfang, test: !!testZiel, zielwert: !!zielwert,
      })
    : "";
  for (const s of schutzZuletzt) {
    await schuetzePlannedWorkout(userId, s).catch((err) =>
      console.error(`edit_planned_workouts: "${s.title}" fuer ${userId} nicht geschuetzt:`, err),
    );
  }
  return (
    (planGeaendert || markiert
      ? `Direkt im Trainingsplan geändert, ab sofort sichtbar unter «Plan»: ${results.join(" ")}`
      : ablehnung
        ? [ablehnung, ...results].join("\n")
        : `Nichts geändert — keine Operation hat gegriffen: ${results.join(" ")}`) +
    (markiert && ablehnung ? `\n\n${ablehnung}` : "") +
    (trotzdem ? `\n\n${trotzdem}` : "") +
    (verstoesse ? `\n\nACHTUNG, gegen eine feste Vereinbarung aus dem Wochenskelett:\n${verstoesse}\nKorrigier das in dieser Antwort, oder sag ihm ausdruecklich, dass es gegen die Abmachung geht und warum.` : "") +
    (regeln ? `\n\nACHTUNG, gegen eine feste Regel des Athleten:\n${regeln}\nKorrigier das in DIESER Antwort (move oder set). Hat er es ausdruecklich so gewollt, sag es ihm.` : "") +
    (krank ? `\n\n${krank}` : "") +
    (wochen
      ? `\n\nACHTUNG, nach dieser Aenderung fehlt einer Woche die Kraft:\n${wochen}\nLege die Krafteinheit in DIESER Antwort auf einen Tag dieser Woche (set), oder sag ihm ausdruecklich, dass die Woche keine Kraft enthaelt und warum. Will er in einer Woche bewusst keine, halte das mit update_athlete_settings fest (wochenregeln: typ kraft, min 0, bis zum Sonntag dieser Woche) — sonst traegt die Planpflege eine Erhaltungseinheit ein.`
      : "") +
    (sportarten
      ? `\n\nACHTUNG, nach dieser Aenderung fehlt einer Woche eine VEREINBARTE Sportart:\n${sportarten}\nPlane sie in DIESER Antwort ein (set), oder sag ihm ausdruecklich, warum die Woche ohne sie bleibt. Will er die Abmachung aendern, geht das ueber update_athlete_settings (wochenregeln, typ sport).`
      : "") +
    (langerLauf
      ? `\n\nHINWEIS, nach dieser Aenderung fehlt einer Woche der lange Lauf:\n${langerLauf}\nPlane ihn in DIESER Antwort ein (set), oder sag ihm, warum die Woche ohne ihn bleibt.`
      : "") +
    (abgesagt
      ? `\n\nACHTUNG, an diesem Tag hat der Athlet den Fahrtag abgesagt:\n${abgesagt}\nLeg den Reiz in DIESER Antwort um, ausser er sagt jetzt ausdruecklich, dass es doch klappt — dann halte das mit update_athlete_settings (fahrtagVerfuegbarkeit) fest.`
      : "") +
    (fahrtage
      ? `\n\nACHTUNG, gegen die MX-Regeln fuer Fahrtage (R-85):\n${fahrtage}\nKorrigier das in DIESER Antwort, oder sag ihm ausdruecklich, warum es so bleibt.`
      : "") +
    (abstand
      ? `\n\nACHTUNG, zwei harte Tage liegen jetzt zu dicht beieinander:\n${abstand}\nAbstand geht vor Anzahl: korrigier das in DIESER Antwort (die harte Einheit locker machen oder auf einen Tag mit Abstand legen), oder sag ihm ausdruecklich, dass er es so wollte und was es kostet.`
      : "") +
    (kraftAbstand
      ? `\n\nACHTUNG, die Kraft liegt jetzt falsch:\n${kraftAbstand}\nKorrigier das in DIESER Antwort (am Fahrtag keine Kraft: auf einen Tag ohne Motorrad verschieben; sonst die Kraft nach der harten Einheit oder 48 h davor, oder leicht), oder sag ihm ausdruecklich, dass er es so wollte.`
      : "") +
    (umfang
      ? `\n\nACHTUNG, der Wochenumfang passt jetzt nicht zu dem, was der Athlet zuletzt trainiert hat:\n${umfang}\nKorrigier das in DIESER Antwort, oder sag ihm ausdruecklich, dass er es so wollte und was es kostet.`
      : "") +
    (testZiel
      ? `\n\nACHTUNG, ein Leistungstest nennt jetzt einen Zielwert:\n${testZiel}\nEin Test hat keine Vorgabe und keinen Bezug auf den letzten Wert, sonst deckelt sie das Ergebnis. Schreib den Test in DIESER Antwort ohne (set): nur Protokoll, Pacing-Hinweis (gleichmaessig maximal, nicht zu schnell starten) und was gewertet wird.`
      : "") +
    (zielwert
      ? `\n\nACHTUNG, eine Watt- oder Pace-Vorgabe passt nicht zum letzten Test:\n${zielwert}\nSchreib die Einheit in DIESER Antwort mit Werten aus «## Zielbänder» neu (set). Passt keines, nenn keine Zahl und sag «Test fällig, Zonen prüfen».`
      : "") +
    (neuerStand ? `\n\n${FRISCHER_STAND_KOPF}\n${neuerStand}` : "")
  );
}

/**
 * R-85 (16.4.11 Punkt 2 und 5), nur MX: bricht der neue Stand die Frische-Hierarchie
 * (Fahrtag direkt nach einer harten Off-Bike-Einheit) oder die Bike-Pause nach einer
 * Serie? Geprueft werden die beruehrten Tage samt Vor- und Folgetag — eine harte
 * Rad-Einheit vor einem bestehenden Fahrtag fiele sonst erst auf /plan auf. Dieselben
 * Befunde wie /plan und Neuaufbau (lib/rennserie.ts rennserieBefunde).
 */
async function rennserieVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const beruehrt = new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)));
  if (beruehrt.size === 0) return "";
  try {
    const profil = await getAthleteProfile(userId);
    if (profil.sport !== "mx") return "";
    const tage = [...new Set([...beruehrt].flatMap((d) => [shiftIsoDate(d, -1), d, shiftIsoDate(d, 1)]))].sort();
    const [zeilen, serien] = await Promise.all([
      Promise.all(tage.map((d) => getPlannedWorkoutsByDate(userId, d))).then((x) => x.flat()),
      getRennserien(userId),
    ]);
    return rennserieBefunde(
      zeilen.map((w) => ({ date: w.date, title: w.title, detail: w.detail ?? "", sessionTyp: w.sessionTyp })),
      { sport: profil.sport, serien, ab: todayIsoZurich() },
    )
      .filter((b) => beruehrt.has(b.datum) || (b.vortag != null && beruehrt.has(b.vortag)))
      .map((b) => `- ${b.text}`)
      .join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: R-85-Pruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Steht nach der Aenderung ein Fahrtag an einem Tag, den der Athlet abgesagt hat
 * (lib/verfuegbarkeit.ts)? Dieselbe Rechnung wie /plan und der Neuaufbau. Verboten wird nichts:
 * der Coach erfaehrt es in DIESER Antwort.
 */
async function abgesagterFahrtagVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const profil = await getAthleteProfile(userId);
    if (profil.sport !== "mx" || !profil.verfuegbarkeit?.length) return "";
    const zeilen = (await Promise.all(daten.map((d) => getPlannedWorkoutsByDate(userId, d)))).flat();
    return fahrtagTrotzAbsage(
      zeilen.map((w) => ({ date: w.date, title: w.title, outcome: w.outcome })),
      profil.verfuegbarkeit,
      todayIsoZurich(),
    )
      .map((b) => `- ${b.text}`)
      .join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Verfuegbarkeits-Pruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Liegt nach der Aenderung ein harter Tag zu dicht an einem anderen (lib/harteTage.ts)?
 *
 * Dieselbe Rechnung wie /plan und der Neuaufbau, mit Wettkampf, Fahrtag und dem
 * festen Termin einer intensiven Nebensportart. Verboten wird nichts: sagt der
 * Athlet ausdruecklich, er wolle es so, bleibt es stehen — aber der Coach erfaehrt
 * es in DIESER Antwort und nicht erst auf /plan.
 */
async function abstandVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const { abstandVerstoesseAn } = await import("./wochenvertragNetz");
    return (await abstandVerstoesseAn(userId, todayIsoZurich(), daten)).map((t) => `- ${t}`).join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Abstands-Pruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Traegt eine beruehrte Woche nach der Aenderung mehr als den realen Schnitt plus Rampe
 * (lib/wochenumfang.ts)? Verboten wird nichts — der Coach erfaehrt es in DIESER Antwort.
 */
async function umfangVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const { umfangVerstoesseAn } = await import("./wochenvertragNetz");
    return (await umfangVerstoesseAn(userId, todayIsoZurich(), daten)).map((t) => `- ${t}`).join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Wochenumfang fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Nennt ein Leistungstest an einem beruehrten Tag einen Zielwert oder den letzten Wert
 * (lib/testOhneZiel.ts)? Verboten wird nichts — der Coach erfaehrt es in DIESER Antwort,
 * und was stehen bleibt, bereinigt der Planlauf.
 */
async function testZielVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const { testZielwerteAn } = await import("./wochenvertragNetz");
    return (await testZielwerteAn(userId, todayIsoZurich(), daten)).map((t) => `- ${t}`).join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Test-Pruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Liegt eine Watt- oder Pace-Vorgabe an einem beruehrten Tag ausserhalb ihres gerechneten
 * Bands (lib/zielBaender.ts)? Verboten wird nichts — der Coach erfaehrt es in DIESER Antwort.
 */
async function zielwertVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const { zielwertVerstoesseAn } = await import("./wochenvertragNetz");
    return (await zielwertVerstoesseAn(userId, todayIsoZurich(), daten)).map((t) => `- ${t}`).join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Zielwert-Pruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Steht nach der Aenderung noch etwas gegen eine feste Regel des Athleten (lib/festeRegeln.ts)?
 * Was der Code selbst richten konnte, ist hier schon gerichtet — uebrig bleibt Vereinbartes und
 * was eine Trainingsentscheidung ist.
 */
async function festeRegelnVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const { regelVerstoesseAn } = await import("./festeRegelnNetz");
    return (await regelVerstoesseAn(userId, todayIsoZurich(), daten)).map((t) => `- ${t}`).join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Regel-Nachpruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Liegt nach der Aenderung schwere Beinkraft zu dicht vor einer harten Einheit, am
 * Folgetag einer anderen oder zu oft in der Woche (lib/kraftAbstand.ts)? Wie beim Abstand:
 * verboten wird nichts, der Coach erfaehrt es in DIESER Antwort.
 */
async function kraftAbstandVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const { kraftAbstandVerstoesseAn } = await import("./wochenvertragNetz");
    return (await kraftAbstandVerstoesseAn(userId, todayIsoZurich(), daten)).map((t) => `- ${t}`).join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Kraft-Abstand fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/** Fehlt einer beruehrten Woche der lange Lauf (lib/langerLauf.ts)? Leer sonst. Verboten wird nichts. */
async function langerLaufVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const { langerLaufLueckenInWochen } = await import("./wochenvertragNetz");
    return (await langerLaufLueckenInWochen(userId, todayIsoZurich(), daten)).map((t) => `- ${t}`).join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Pruefung des langen Laufs fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/** Fehlt einer beruehrten Woche eine vereinbarte Sportart (Wochenregel "sport")? Leer sonst. */
async function sportartenVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const { sportLueckenInWochen } = await import("./wochenvertragNetz");
    return (await sportLueckenInWochen(userId, todayIsoZurich(), daten)).map((t) => `- ${t}`).join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Sportarten-Pruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Fehlt nach der Aenderung einer beruehrten, ausgeplanten Woche die Kraft?
 *
 * Das Werkzeug pruefte bisher nur die Vereinbarungen des Skeletts: ein 'clear'
 * oder 'set' auf dem einzigen Krafttag einer Woche blieb unbemerkt, und die
 * Antwort sagte "erledigt" (Audit 10.11.2026, S-3). Dieselbe Bilanz wie /plan
 * und das naechtliche Netz (lib/wochenvertragNetz.ts) — der Coach, der den Tag gerade
 * geaendert hat, ist der einzige, der es in DIESER Antwort noch richten kann.
 * Verboten wird nichts. Dynamisch geladen: das Netz laedt dieses Werkzeug selbst.
 */
async function wochenvertragVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [
    ...new Set(
      operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)),
    ),
  ].sort();
  if (daten.length === 0) return "";
  try {
    const { kraftLueckenInWochen } = await import("./wochenvertragNetz");
    return (await kraftLueckenInWochen(userId, todayIsoZurich(), daten)).map((t) => `- ${t}`).join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Wochenvertrag-Pruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Steht an einem beruehrten Tag Training, obwohl Krankheitszeichen eine Pause
 * verlangen (R-07)?
 *
 * Die Sperre im Kontext bietet dann einen Ruhetag an — aber am 26.09.2026 trug
 * der Coach 20 Minuten nach "nicht trainieren, bis du symptomfrei bist" auf
 * Wunsch Rad fuer den naechsten Tag ein, zwei Tage spaeter einen Longrun.
 * Verboten wird hier nichts, der Athlet entscheidet. Das Werkzeug sagt es nur
 * so deutlich, dass die Antwort es nicht uebergehen kann. Dieselbe Rechnung wie
 * Kontext und Sperre (lib/krankheit.ts).
 */
async function krankheitsWarnung(userId: string, operations: Operation[]): Promise<string> {
  const daten = [
    ...new Set(
      operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)),
    ),
  ].sort();
  if (daten.length === 0) return "";
  try {
    const heute = todayIsoZurich();
    const lage = await ladeKrankheitsLage(userId, heute);
    if (lage.lage === "keine") return "";
    // Unterhalb: bis zum Tag vor der Freigabe. Oberhalb: heute und morgen — was
    // spaeter ist, weiss niemand, und solange es offen ist, warnt jeder Tag neu.
    const bis = lage.lage === "unterhalb" && lage.freiAb ? shiftIsoDate(lage.freiAb, -1) : shiftIsoDate(heute, 1);
    const betroffen = daten.filter((d) => d >= heute && d <= bis);
    if (betroffen.length === 0) return "";
    const zeilen = (await Promise.all(betroffen.map((d) => getPlannedWorkoutsByDate(userId, d)))).flat();
    const training = zeilen.filter((w) => {
      const typ = istSessionTyp(w.sessionTyp) ? w.sessionTyp : sessionTypAusText(w.title, w.detail);
      if (typ === "ruhe") return false;
      return lage.lage === "unterhalb" || typ === "hit" || typ === "schwelle";
    });
    if (training.length === 0) return "";
    const liste = training.map((w) => `${w.date} "${w.title}"`).join(", ");
    const nachfrage =
      lage.offenSeit && !lage.heuteEingetragen
        ? " Fuer heute ist nichts dazu eingetragen: frag, ob es noch da ist, und trag die Antwort mit log_health_metric ein (symptome oder symptomfrei)."
        : "";
    if (lage.lage === "unterhalb") {
      return (
        `ACHTUNG, Krankheitszeichen unterhalb des Halses (${lage.symptome.join(", ")}): Trainingspause bis 48 h symptomfrei, ` +
        `fruehestens am ${lage.freiAb} wieder locker. Trotzdem steht Training an: ${liste}. Lass das nur stehen, wenn er es ausdruecklich so will, ` +
        `und sag ihm in dieser Antwort klar, dass du davon abraetst — bei Brust-, Atem- oder Herzbeschwerden mit dem Rat, das aerztlich abklaeren zu lassen.${nachfrage}`
      );
    }
    return (
      `ACHTUNG, Erkaeltungszeichen oberhalb des Halses (${lage.symptome.join(", ")}): leicht ja, Intensitaet nein. ` +
      `Trotzdem steht eine harte Einheit an: ${liste}. Stuf sie herab oder sag ihm ausdruecklich, warum nicht.${nachfrage}`
    );
  } catch (err) {
    console.error(`edit_planned_workouts: Krankheits-Pruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}

/**
 * Bricht der neue Stand der beruehrten Tage eine feste Vereinbarung (Doppeltag,
 * "hoechstens eine Einheit", "nie vormittags")?
 *
 * Im Ergebnis des Werkzeugs, nicht erst auf /plan: der Coach, der den Tag
 * gerade gesetzt hat, ist der einzige, der es in DIESER Antwort noch richten
 * kann. Gezaehlt wird, was in der Datenbank steht — dieselbe Pruefung wie auf
 * /plan und nach jeder Planung (pruefeVereinbarungen). Leer ohne Skelett.
 */
async function vereinbarungenVerletzt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [
    ...new Set(
      operations.flatMap((o) => [o.date, o.toDate]).filter((d): d is string => !!d && isValidIsoDate(d)),
    ),
  ].sort();
  if (daten.length === 0) return "";
  try {
    const profil = await getAthleteProfile(userId);
    if (!profil.trainingSkeleton) return "";
    const zeilen = (await Promise.all(daten.map((d) => getPlannedWorkoutsByDate(userId, d)))).flat();
    // Ein Wettkampftag verlangt weder Paar noch Anker — wie auf /plan und im Neuaufbau. Bis zum
    // 16.11.2026 fehlte das hier: das Werkzeug meldete am Renntag ein fehlendes Paar, das /plan
    // nicht kannte.
    const races = await getRaces(userId).catch(() => []);
    return pruefeVereinbarungen(profil.trainingSkeleton, zeilen, (profil.level ?? "amateur") as Level, { ohnePaar: wettkampfDaten(races) })
      .map((v) => `- ${v.text}`)
      .join("\n");
  } catch (err) {
    console.error(`edit_planned_workouts: Vereinbarungs-Pruefung fuer ${userId} fehlgeschlagen:`, err);
    return "";
  }
}


/**
 * Wie die berührten Tage nach der Änderung aussehen — frisch aus der Datenbank.
 *
 * Nur die betroffenen Tage, nicht der ganze Plan: das Modell soll sehen, was
 * sein Aufruf bewirkt hat, und der Rest steht unverändert im Kontext.
 */
async function planAusschnitt(userId: string, operations: Operation[]): Promise<string> {
  const daten = [...new Set(operations.map((o) => o.date).filter((d): d is string => !!d && isValidIsoDate(d)))].sort();
  if (daten.length === 0) return "";
  try {
    const zeilen: string[] = [];
    for (const datum of daten) {
      // Gezielt pro Tag statt den ganzen Plan: es geht nur um die berührten
      // Tage, und die Abfrage sortiert die Slots bereits richtig.
      const amTag = await getPlannedWorkoutsByDate(userId, datum);
      if (amTag.length === 0) {
        zeilen.push(`- ${datum}: nichts geplant`);
        continue;
      }
      for (const w of amTag) {
        // DERSELBE RENDERER wie im Coach-Kontext (lib/planRender.ts). Hier
        // stand eine eigene Fassung, die ihre Kennzahlen selbst baute und
        // weder Uhr-Status noch Wettkampf kannte — ausgerechnet in dem Text,
        // der dem Modell den NEUEN Stand mitteilt. Zwei Renderer, und der
        // wichtigere war der schlechtere.
        zeilen.push(planZeileText(w, false));
      }
    }
    return zeilen.join("\n");
  } catch (err) {
    // Ein Fehler hier darf die Änderung nicht entwerten — sie ist längst
    // geschrieben. Dann eben ohne den Ausschnitt.
    console.error(`edit_planned_workouts: Ausschnitt für ${userId} nicht ladbar:`, err);
    return "";
  }
}

/**
 * Ist an diesem Tag ein FIXER Termin des Wochenskeletts abhanden gekommen?
 *
 * Ein fixer Termin (Vereinstraining, Match, Schichtdienst) ist keine
 * Trainingsentscheidung, sondern eine Tatsache, die der Athlet nicht
 * verschieben kann. Die Neuplanung setzt das ueber normalisierePlan durch —
 * der Einzeltag-Weg tat es bis hierher gar nicht.
 *
 * BEWUSST NUR IN EINEN FREIEN SLOT: einen belegten Tag umzubauen hiesse,
 * Zeilen samt Garmin-IDs zwischen Slots zu verschieben. Genau daran sind in
 * diesem Projekt schon Uhr-Doppel entstanden. Ist kein Slot frei, wird
 * BERICHTET statt mutiert — mit dem konkreten Weg, wie es zu beheben ist.
 */
/**
 * Fehlt an diesem Tag ein fester Termin aus dem Wochenskelett (R-35), trag ihn
 * nach — oder melde, dass kein Slot mehr frei ist.
 *
 * Exportiert seit dem 18.08.2026: bis zum 12.11. brauchte der rollende Plantag
 * dieselbe Pruefung, weil er einen Tag direkt aus dem Modell schrieb, ohne durch
 * normalisierePlan zu laufen. Heute ruft sie das Edit-Werkzeug; ein Neuaufbau
 * laeuft immer durch die Normalisierung.
 */
export async function ergaenzeFixenTermin(
  userId: string,
  date: string,
  skelett: TrainingSkeleton | null,
): Promise<string | null> {
  // Zweite Quelle neben dem Skelett: gemeinsame Termine dieses Tages
  // (Verabredung, Clublauf) — aufgeloest, nicht kopiert.
  const termine = await ladeGemeinsameTermine(userId, date, date).catch((err) => {
    console.error(`ergaenzeFixenTermin ${userId}: gemeinsame Termine nicht ladbar:`, err);
    return [];
  });
  if (!skelett && termine.length === 0) return null;
  const rows = await getPlannedWorkoutsByDate(userId, date);
  const fehlt = fehlenderFixTermin(rows, skelett, weekdayShortZurich(date), termine, date);
  if (!fehlt) return null;

  const belegt = new Set(rows.map((w) => w.slot ?? "ganztags"));
  // Ganztags blockiert beide Haelften — dann gibt es keinen freien Slot. Ein
  // Termin am Vormittag will den Morgen, alles andere den Abend.
  const wunsch = fehlt.startTime && Number(fehlt.startTime.slice(0, 2)) < 12 ? "am" : "pm";
  const andere = wunsch === "am" ? "pm" : "am";
  const frei = belegt.has("ganztags") ? null : !belegt.has(wunsch) ? wunsch : !belegt.has(andere) ? andere : null;
  if (!frei) {
    return (
      `${date}: Achtung — "${fehlt.titel}" ist ein fester Termin an diesem Tag und steht jetzt nicht mehr im Plan. ` +
      `Wenn er weiterhin stattfindet, setz die Einheiten mit slot "am" und "pm" nebeneinander.`
    );
  }

  await setPlannedWorkout(userId, date, {
    day: weekdayShortZurich(date),
    title: fehlt.titel,
    detail: fehlt.detail,
    slot: frei,
    // Die Uhrzeit steht beim gemeinsamen Termin in der Zeile selbst, beim
    // Skelett im Hinweis ("Fussballtraining 19:30-21:00"). Sie hier zu lesen
    // ist verlaesslicher, als sie spaeter aus dem Fliesstext zurueckzugewinnen.
    startTime: fehlt.startTime ?? startzeitText({ title: fehlt.titel, detail: fehlt.detail, slot: frei, day: weekdayShortZurich(date) }),
    watchPlan: null,
    // Fixe Termine werden im Gating nie herabgestuft (16.1) und nie auf die
    // Uhr gepusht — der Verein bzw. Club plant sie, nicht wir. Die eigene
    // Einheit an einer Verabredung traegt ihre Struktur (z1z2/hit/kraft).
    sessionTyp: fehlt.sessionTyp,
    durationMin: fehlt.dauerMin,
    // BEWUSST NICHT vereinbart: das ergaenzt eine Regel, nicht der Athlet. Ein
    // Pin hier wuerde den Tag bei jedem Aufruf einfrieren.
    vereinbart: false,
  });
  return fehlt.quelle === "termin"
    ? `${date}: "${fehlt.titel}" als gemeinsamer Termin ergänzt (${slotLabel(frei)}) — er steht auf /freunde.`
    : `${date}: "${fehlt.titel}" als fester Termin ergänzt (${slotLabel(frei)}) — er stand in deinem Wochenplan.`;
}

/** Exportiert fuer das Kraft-Netz (lib/wochenvertragNetz.ts), das eine lockere Einheit ersetzen kann. */
export async function bestEffortRemoveFromWatch(
  userId: string,
  workout: { id: string; garminWorkoutId: string | null; garminScheduleId: string | null },
): Promise<void> {
  if (!workout.garminWorkoutId && !workout.garminScheduleId) return;
  try {
    const result = await removeWorkoutFromWatch(userId, {
      id: workout.id,
      garminWorkoutId: workout.garminWorkoutId,
      garminScheduleId: workout.garminScheduleId,
    });
    // WICHTIG: removeWorkoutFromWatch WIRFT bei Misserfolg nicht, es gibt
    // {ok:false} zurueck. Das Ergebnis wurde hier nie geprueft — und direkt
    // danach loescht der Aufrufer die Zeile samt ihrer IDs. Ein
    // fehlgeschlagenes Entfernen hinterliess damit ein Workout auf der Uhr,
    // dessen ID niemand mehr kannte: unloeschbar, und die naechste Planung
    // legte ihr Training daneben. Genau die gemeldeten Doppel.
    if (!result.ok) await merkeWatchWaisen(userId, [workout]);
  } catch (err) {
    console.error(`executePlanEditTool: Watch-Entfernung fehlgeschlagen für Workout ${workout.id} (User ${userId}):`, err);
    await merkeWatchWaisen(userId, [workout]).catch(() => {});
  }
}

