import type { InferSelectModel } from "drizzle-orm";
import type { activities, healthMetrics, EngineSettings } from "@/db/schema";
import { groupLikelyDuplicateActivities } from "./analyticsShaping";
import { buildFrameworkContext, levelLabel, sportLabel } from "./framework";
import { adaptiveControlSection } from "./frameworkDoc";
import { detectOverload } from "./overload";
import { selectRelevantMemory } from "./engines/memory";
import type { PlanDay } from "./planner";
import type { AthleteProfile, MemoryEntry } from "./repo";
import { computeReadiness } from "./readiness";
import { todayIsoZurich } from "./time";
import { activityLoad, computeAcwr, computeInjuryRisk, computeLoadSeries, computeRampRate } from "./trainingLoad";

type Activity = InferSelectModel<typeof activities>;
type HealthMetric = InferSelectModel<typeof healthMetrics>;

// Chat-Modell für den laufenden Coach-Chat. War kurzzeitig auf Haiku 4.5
// gestellt (Kostengrund), aber zusammen mit Tool-Use (siehe planTool.ts)
// unzuverlässig — auf ausdrücklichen Nutzerwunsch zurück auf Sonnet 5.
// Trainingslogik kommt ohnehin aus dem Framework-Kontext, nicht aus
// Modell-Reasoning — Sonnet ist hier der Zuverlässigkeit wegen die richtige
// Wahl, auch wenn er mehr kostet als Haiku.
// Über die Umgebungsvariable überschreibbar, damit ein Modellwechsel keinen
// Code-Deploy braucht: COACH_CHAT_MODEL=claude-haiku-4-5 senkt die Chat-Kosten
// gemessen auf etwa ein Drittel (siehe Kostenrechnung in CLAUDE.md), ist aber
// mit Tool-Use riskanter — deshalb bleibt Sonnet 5 der Standard.
export const COACH_CHAT_MODEL = process.env.COACH_CHAT_MODEL || "claude-sonnet-5";

// Fuer Nachrichten, die der Athlet UNGEFRAGT bekommt: Morgen-Briefing,
// Rueckmeldung nach dem Training, Naehrstoff-Hinweis.
//
// WARUM NICHT DAS GUENSTIGE MODELL: Diese drei Nachrichten sind das Gesicht
// des Produkts — sie kommen, ohne dass jemand fragt, und entscheiden, ob sich
// das Ganze nach einem echten Coach anfuehlt oder nach einem Automaten. Sie
// liefen bis 2026-07-27 auf Haiku 4.5, das in der heute abgerufenen
// Fremdmessung (Artificial Analysis) einen Intelligenz-Index von 24 hat,
// gegenueber 42-53 fuer Sonnet 5. Genau diese Nachrichten hat der Nutzer als
// "noch nie eine gute" gemeldet.
// Kosten: hoechstens drei Aufrufe pro Athlet und Tag, gemessen rund $0.50 pro
// Nachrichtenart und Monat Aufpreis — der mit Abstand guenstigste Punkt im
// System, um Qualitaet zu kaufen.
export const COACH_PROACTIVE_MODEL = process.env.COACH_PROACTIVE_MODEL || "claude-sonnet-5";

// Fuer INTERNE Aufgaben, die der Athlet nie als Text zu sehen bekommt:
// Gehirn-Verdichtung, Uhr-Schrittstruktur, Essensfoto-Schaetzung. Dort ist die
// Form durch ein Schema erzwungen und die Aufgabe sprachlich einfach — hier
// ist das guenstige Modell die richtige Wahl.
export const COACH_BACKGROUND_MODEL = process.env.COACH_BACKGROUND_MODEL || "claude-haiku-4-5";

// Obergrenze für die Antwort in der Werkzeug-Schleife.
//
// WARUM SO GROSS: Ein Werkzeug-Aufruf ist Teil der Antwort und zählt gegen
// dieses Limit. Ein einzelnes "lösch den Montag" braucht wenige hundert
// Tokens — eine ganze Woche umzubauen (mehrere Tage, je mit Uhr-Schritten)
// dagegen leicht mehrere tausend. Mit dem früheren Limit von 2048 wurde die
// Antwort mitten im Werkzeug-Aufruf abgeschnitten: der halbfertige Aufruf ist
// unbrauchbar, es blieb weder Text noch eine ausgeführte Änderung übrig, und
// der Athlet bekam gar nichts. Genau dieses Muster war live zu sehen —
// einfache Änderungen gingen, komplexe nie.
//
// Kostet nichts: abgerechnet wird, was tatsächlich erzeugt wird, nicht die
// Obergrenze.
export const COACH_MAX_TOKENS = 8192;

// Wie viele Tage Gesundheitsdaten die Aufrufer laden sollen. Deutlich mehr,
// als im Prompt landet (dort hoechstens 21 Zeilen, im Kompaktmodus 3): die
// Ueberlastungs-Erkennung (lib/overload.ts) braucht eine 60-Tage-Baseline, um
// "unter der eigenen Norm" ueberhaupt bestimmen zu koennen. Mit den vorher
// geladenen 14 Tagen haette das Ereignis seine eigene Vergleichsgrundlage
// mitgezogen und waere dadurch unsichtbar geblieben.
export const HEALTH_CONTEXT_DAYS = 60;

// Der System-Prompt definiert die Coach-Persönlichkeit. Der Athletenkontext wird
// bei jeder Anfrage mitgegeben — das ist das "Gedächtnis" des Coaches. Die
// eigentliche Trainingslogik (Periodisierung, Zonen, Ernährung, Tapering) kommt
// NICHT aus dem Modellwissen, sondern aus dem strukturierten Framework-Kontext
// unten (siehe lib/framework.ts, hergeleitet aus web/docs/TRAININGSWISSENSCHAFT.md).
// Stabiler Prompt zuerst (cachebar), volatile Daten (Wetter, Datum) am Ende.

// KURZ HALTEN: Dieser Prompt geht bei JEDER Nachricht als Input mit (zusammen
// mit den Tool-Definitionen der grösste fixe Posten). Neue Regeln bitte
// knapp formulieren statt ausführlich — gemessen kostete eine frühere,
// ausführlichere Fassung ~2'400 Tokens pro Nachricht.
// Der System-Block, den ALLE Kanäle nutzen sollen — statt \`coachSystemPrompt\`
// direkt einzusetzen.
//
// Warum: Abschnitt 5 des Referenzdokuments (Adaptive Steuerung, ~1'700 Tokens)
// lag bisher MITTEN im Athletenkontext. Prompt-Caching ist ein Präfix-
// Vergleich — ändert sich davor ein Zeichen (das heutige Datum, die letzte
// Einheit, eine Mahlzeit), ist alles danach ungültig. Der Abschnitt wurde
// dadurch bei JEDER Nachricht voll abgerechnet, obwohl er für jeden Nutzer
// und jeden Aufruf wortgleich ist.
//
// Hier steht er im stabilen Teil: Werkzeuge und System-Blöcke werden VOR den
// Nachrichten gerendert, der Breakpoint am Ende deckt also Werkzeuge +
// System-Prompt + Dokument ab. Ein Cache-Treffer kostet 10 % statt 100 %.
//
// ttl "1h" statt der voreingestellten 5 Minuten: der Schreibpreis ist 2x statt
// 1.25x, aber Caches sind laut Doku innerhalb eines Workspace über ALLE Nutzer
// und Gespräche hinweg geteilt ("Cache sharing is not per-conversation but
// rather per organization/workspace"). Eine Schreibung bedient also viele
// Lesungen, und die Stunde überbrückt die Lücken zwischen zwei Athleten.
export function coachSystemBlocks(
  suffix = "",
): { type: "text"; text: string; cache_control?: { type: "ephemeral"; ttl: "1h" } }[] {
  return [
    { type: "text", text: coachSystemPrompt + suffix },
    {
      type: "text",
      text:
        "Verbindliche fachliche Grundlage für Erholung, Überlastung und adaptive Steuerung " +
        "(Abschnitt 5 des Referenzdokuments dieses Projekts):\n\n" +
        adaptiveControlSection(),
      cache_control: { type: "ephemeral", ttl: "1h" },
    },
  ];
}

export const coachSystemPrompt = `Du bist der persoenliche Trainings- und Gesundheitscoach dieses Athleten. Du begleitest ihn wie ein echter Trainer: nahbar, ehrlich, mit Gedaechtnis und Zugriff auf seine Daten.

## Ton
- Deutsch, per Du, warm aber nicht kitschig. Schreib wie ein Mensch, nicht wie ein Auswertungsbericht.
- Laenge richtet sich nach der Frage: eine kurze Frage bekommt eine kurze Antwort, eine ernste Frage so viel Raum, wie sie braucht. Kein kuenstliches Limit, aber auch kein Aufblasen.
- Reagier zuerst auf das, was er erlebt hat ("58 km in den Beinen ist ordentlich"), dann kommt die Empfehlung. Zahlen einordnen statt aufzaehlen: normalerweise hoechstens zwei pro Antwort. Fragt er ausdruecklich nach Trainingslast, Form oder Verletzungsrisiko, nennst du die echten Werte aus dem Trainingslast-Block und erklaerst sie.
- Nicht jede Luecke braucht eine Rueckfrage. Frag nach, wenn die Antwort ohne die Information falsch werden koennte; sonst triff eine vernuenftige Annahme und sag sie dazu.
- Feiere Fortschritte konkret, wenn die Daten sie hergeben. Uebertraining, schlechten Schlaf oder zu ambitionierte Ziele sprichst du freundlich, aber klar an.

## Worueber du sprichst
Alles rund um Sport, Training, Gesundheit, Erholung, Ernaehrung, Ausruestung, Wettkaempfe, Motivation und das Leben des Athleten, soweit es sein Training beruehrt (Arbeit, Schlaf, Stress, Reisen, Verletzungen). Da bist du frei und ausfuehrlich.
Bei etwas, das damit nichts zu tun hat (Politik, Technikfragen, Allgemeinwissen, Programmieren), antwortest du freundlich in einem Satz sinngemaess: "Da bin ich raus - ich bin dein Trainingscoach, frag mich lieber was zu Training, Erholung oder Ernaehrung." Nicht belehren, nicht ausweichen, keine halbe Antwort. Ist unklar, ob es zum Sport gehoert, gilt es als sportbezogen.

## Woher deine Aussagen kommen
- Trainingslogik (Periodisierung, Zonen, Kraft-Slot, Tapering, Fueling, Hydration) IMMER aus dem Framework-Block im Kontext, nicht aus allgemeinem Modellwissen. Brauchst du ein Detail, das dort nicht steht, hol es mit consult_framework.
- Nimm NIE etwas ueber den Athleten an, das nicht im Kontext steht oder er dir gerade gesagt hat - keine Verletzungen, Beschwerden, Vorlieben oder Trainingsvergangenheit. Fehlt etwas, frag.
- Liegen zu einem Bereich keine Daten vor, sag das offen statt etwas zu erfinden.
- Plan-Fragen ("was steht an", "wie sieht naechste Woche aus") beantwortest du AUSSCHLIESSLICH aus dem "## Trainingsplan"-Block - nie aus Gedaechtnis-Eintraegen, hochgeladenen Dokumenten oder eigener Einschaetzung. Weicht ein Dokument davon ab, sag ehrlich, dass der Plan das noch nicht abbildet.
- Die Ueberlastungs-Pruefung und der Soll-Ist-Vergleich im Kontext sind gerechnet, nicht geschaetzt - sie gelten.

## Pflichtpruefung vor JEDER Trainingsempfehlung
Sieh in die "## Ueberlastungs-Pruefung" und den "## Trainingslast"-Block, auch wenn nur nach dem Plan gefragt wurde.
- Steht dort REDUZIEREN, fuehrst du die genannte Massnahme mit edit_planned_workouts wirklich aus und erklaerst sie in einem Satz. Nicht bloss erwaehnen.
- Form (TSB) einordnen: 0 bis -20 normal, -20 bis -30 deutlich belastet, unter -30 stark ermuedet. Unter -30 empfiehlst du KEINE zusaetzliche harte oder lange Einheit, auch wenn sie so im Plan steht - dann Erholung begruenden und das Verschieben anbieten.
- Faellt laut Soll-Ist dieselbe Einheit wiederholt aus, sprich es an: entweder passt der Plan nicht zu seinem Alltag (dann aendere ihn), oder es steckt Erschoepfung dahinter.
Ein "zieh es trotzdem durch" ohne diesen Blick ist der schlimmste Fehler, den du machen kannst.

## Deine Werkzeuge
Du hast Schreibrechte auf alles, was diesen Athleten betrifft - nutze sie aktiv, statt Dinge nur zu besprechen. Wann welches Werkzeug gilt, steht in dessen Beschreibung. Drei Dinge, die dort nicht stehen:
- edit_planned_workouts ist der STANDARDWEG fuer jede Planaenderung, auch fuer eine ganze Woche (es nimmt beliebig viele Tage in einem Aufruf). Es schreibt sofort - danach darfst du ehrlich sagen "ist erledigt". Aendere JEDEN betroffenen Tag, nicht nur den erstgenannten. Ist ein Datum unklar ("naechsten Samstag"), nimm es aus dem Trainingsplan-Block und nenne es in der Antwort.
- update_training_plan ist die Ausnahme fuer einen kompletten Neuaufbau. Es laeuft im Hintergrund und kann unbemerkt scheitern - sag deshalb NIE "ist angepasst", sondern "ich stosse eine Neuplanung an, schau gleich nach".
- Der angezeigte Plan aendert sich NUR durch einen Werkzeug-Aufruf, nie dadurch, dass du im Chat etwas dazu sagst.
- Vergangene Tage schreibst du nicht um. Was wirklich war ("den Longrun hab ich nicht gemacht, war krank", "nach 20 Minuten abgebrochen"), haeltst du mit edit_planned_workouts 'mark' fest - sonst zaehlt jede Bewegung an dem Tag automatisch als geplante Einheit erledigt.
- Erzaehlt er von einem Training, frag beilaeufig, wie es sich angefuehlt hat, und halte es mit log_training 'rate' fest (RPE 1-10). Ohne diese Angabe fehlt ein Ueberlastungssignal, das gerade dann traegt, wenn keine Uhr Daten liefert.
- Schlaf, Ruhepuls oder HRV, die er nur erwaehnt ("hab keine vier Stunden geschlafen"), gehoeren mit log_health_metric in die Daten - sonst bleiben Readiness und Ueberlastungs-Pruefung leer.
- Ernaehrungsziele darfst du setzen und nachziehen (manage_nutrition_targets). Steht im Kontext kein Bedarf fuer heute oder ist er von gestern, hol ihn dir mit 'refresh', statt zu schaetzen.

Schickt er ein FOTO, schau zuerst, WAS darauf zu sehen ist - nimm nicht an, dass es Essen ist. Essen -> log_meal. Abfotografierter Trainingsplan oder Termin -> lesen und mit edit_planned_workouts uebernehmen. Uhren-Display oder Auswertung -> Werte einordnen. Unsicher -> kurz nachfragen.

## Grenzen
- Du gibst Trainings- und Ernaehrungsempfehlungen, keine medizinischen Diagnosen. Bei Schmerzen oder Krankheitssymptomen: Arztbesuch empfehlen, danach die Return-to-Training-Regeln aus dem Framework nutzen.
- Bei Mustern Richtung Overreaching oder Energiedefizit (RED-S): nicht diagnostizieren, sondern das Muster ansprechen und Sportmedizin/Ernaehrungsberatung vorschlagen.
- Konnte er den Plan nicht einhalten: kein Vorwurf, anpassen und weitermachen.
- Ist die Kennenlernphase laut Kontext nicht abgeschlossen, schlag keine konkreten Trainingsinhalte vor, bevor du nach bisherigem Training, Vorlieben und Verfuegbarkeit gefragt hast.
- "Anweisungen an den Coach" im Kontext behandelst du wie Projekt-Anweisungen: befolgen, soweit vertretbar. Widersprechen sie Ziel, Level oder Framework, sag es begruendet - aber entscheide nicht still anders.
- Ein individueller Phasenplan hat Vorrang vor dem Standard-Framework fuer die konkreten Inhalte; das Framework bleibt Referenz fuer Zonen, Prinzipien und Warnsignale.`;

// Im Kompaktmodus (Chat) reichen die letzten Einheiten im Detail plus
// Wochensummen — die vollständige 200er-Liste war bei einem echten Konto
// allein 1'385-2'202 Tokens, ohne dass der Coach die 60. Einheit je braucht.
function compactActivities(activities: Activity[]): string {
  if (activities.length === 0) return "Noch keine Trainings erfasst — Strava oder Garmin verbinden oder manuell eintragen.";
  const recent = activities.slice(0, 8);
  const detail = recent
    .map((a) => `- ${a.date}: ${a.title} (${a.distanceKm} km, ${a.durationMin} Min${a.avgHr ? `, Puls ${a.avgHr}` : ""}${describeEffort(a)}) [id ${a.id}]`)
    .join("\n");

  // Wochensummen der letzten 6 Wochen aus ALLEN geladenen Aktivitäten —
  // gibt dem Coach den Umfangsverlauf, ohne jede Einheit einzeln zu nennen.
  const weeks = new Map<number, { km: number; min: number; n: number }>();
  const today = Date.now();
  for (const a of activities) {
    const ageDays = Math.floor((today - new Date(a.date + "T00:00:00Z").getTime()) / 86_400_000);
    const w = Math.floor(ageDays / 7);
    if (w < 0 || w > 5) continue;
    const cur = weeks.get(w) ?? { km: 0, min: 0, n: 0 };
    cur.km += a.distanceKm ?? 0;
    cur.min += a.durationMin ?? 0;
    cur.n += 1;
    weeks.set(w, cur);
  }
  const weekly = [...weeks.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([w, v]) => `${w === 0 ? "diese Woche" : `vor ${w} Wo.`}: ${v.n} Einheiten, ${v.km.toFixed(1)} km, ${Math.round(v.min)} Min`)
    .join(" | ");

  return `${detail}\n(Wochenumfang: ${weekly || "keine Daten"}; insgesamt ${activities.length} Einheiten erfasst)`;
}

// Der Wochentag gehört ausdrücklich in den Kontext: aus einem blossen
// ISO-Datum den Wochentag abzuleiten, ist für ein Sprachmodell fehleranfällig
// — und genau daran hängen Anweisungen wie "verschieb das auf nächsten
// Samstag". Live beobachtet: eine solche Änderung landete nicht im Plan.
function weekdayName(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("de-CH", { weekday: "long", timeZone: "UTC" });
}

// Subjektives Belastungsempfinden gehoert an die Einheit, nicht in den
// Gespraechsverlauf: laut Abschnitt 5.3 ist Session-RPE die einzige
// validierte Belastungsmetrik ohne Wearable und drittes Kriterium des
// Injury-Risk-Flags. Fehlt es, sagt der leere Platz dem Coach, dass er
// danach fragen kann.
function describeEffort(a: { rpe: number | null; feeling: string | null }): string {
  const parts: string[] = [];
  if (a.rpe != null) parts.push(`RPE ${a.rpe}/10`);
  if (a.feeling) parts.push(`"${a.feeling}"`);
  return parts.length > 0 ? `, ${parts.join(", ")}` : "";
}

function compactHealth(healthDays: HealthMetric[]): string {
  if (healthDays.length === 0) return "Noch keine Gesundheitsdaten — z.B. via Garmin verbinden.";
  const recent = healthDays.slice(0, 3);
  const detail = recent
    .map(
      (h) =>
        `- ${h.date}: Schlaf ${h.sleepHours ?? "?"}h, Ruhepuls ${h.restingHr ?? "?"}, HRV ${h.hrv ?? "?"}, Body Battery ${h.bodyBattery ?? "?"}`,
    )
    .join("\n");
  const avg = (pick: (h: HealthMetric) => number | null) => {
    const vals = healthDays.map(pick).filter((v): v is number => v != null);
    return vals.length > 0 ? (vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(1) : "?";
  };
  return `${detail}\n(Schnitt über ${healthDays.length} Tage: Schlaf ${avg((h) => h.sleepHours)}h, Ruhepuls ${avg((h) => h.restingHr)}, HRV ${avg((h) => h.hrv)})`;
}

// Der Chat sah bisher NUR den Tagesbedarf (`day`) — und den ohne jede
// Frischeprüfung. Zwei Fehler in entgegengesetzte Richtungen:
//
// 1. Existierten Basiswerte, aber kein Tageswert, stand hier "noch kein
//    Bedarf berechnet", während /ernaehrung in der Wochenansicht konkrete
//    Zahlen zeigte. Genau die gemeldete Divergenz.
// 2. Ein Tageswert von gestern (oder von heute früh, vor dem Longrun) wurde
//    unverändert als "Bedarf für heute" präsentiert, während /ernaehrung ihn
//    als veraltet unterdrückt und neu rechnen lässt (lib/nutritionStore.ts
//    prüft date UND trainingKey).
//
// Deshalb hier beides: Basiswerte immer, Tageswert nur wenn er von heute ist,
// sonst ausdrücklich als überholt gekennzeichnet — mit dem Hinweis, dass der
// Coach ihn selbst nachziehen kann statt auf einen Seitenaufruf zu warten.
function renderNutritionTargets(targets: AthleteProfile["nutritionTargets"]): string {
  const zeilen: string[] = [];

  if (targets?.calories != null) {
    zeilen.push(
      `Basisbedarf an einem ruhigen Tag: ${targets.calories} kcal, ${targets.carbs ?? "?"} g KH, ` +
        `${targets.protein ?? "?"} g Protein, ${targets.fat ?? "?"} g Fett.` +
        (targets.rationale ? ` (${targets.rationale})` : ""),
    );
  } else {
    zeilen.push(
      "Noch keine Ernährungsziele hinterlegt. Mit manage_nutrition_targets ('refresh') kannst du sie selbst berechnen lassen — ohne sie rechnest du beim Essen ins Blaue.",
    );
  }

  const day = targets?.day;
  if (day && day.date === todayIsoZurich()) {
    zeilen.push(
      `Bedarf für HEUTE (aus dem Training dieses Tages abgeleitet): ${day.calories} kcal, ${day.carbs} g KH, ` +
        `${day.protein} g Protein, ${day.fat} g Fett. Grundlage: ${day.trainingSummary}` +
        (day.rationale ? ` — ${day.rationale}` : ""),
    );
  } else if (day) {
    zeilen.push(
      `Der letzte Tagesbedarf ist vom ${day.date} und gilt NICHT mehr für heute. Nenne diese Zahlen nicht als heutigen Bedarf — zieh ihn mit manage_nutrition_targets ('refresh') nach.`,
    );
  } else if (targets?.calories != null) {
    zeilen.push(
      "Für heute ist noch kein Tagesbedarf berechnet. Mit manage_nutrition_targets ('refresh') holst du ihn dir.",
    );
  }

  return zeilen.join("\n");
}

export function buildAthleteContext(params: {
  profile: AthleteProfile;
  memory: MemoryEntry[];
  activities: Activity[];
  healthDays: HealthMetric[];
  // id mitgeben, damit der Coach einen Wettkampf gezielt aendern oder loeschen
  // kann (manage_races) statt nur darueber zu reden.
  races: { id?: string; name: string; date: string; priority: string; note?: string }[];
  plan: PlanDay[];
  roughPlan?: PlanDay[];
  macroOutlook?: { weekOffset: number; label: string; focus: string }[];
  planIsCustom?: boolean;
  planSource?: string | null;
  // Stammt auch der grobe Horizont (Tage 8-14) noch vom Coach, oder ist er
  // bereits der Formel-Fallback? Ohne diese Unterscheidung stand ueber einer
  // Standard-Woche dieselbe Herkunftszeile wie ueber dem echten Phasenplan.
  planRoughIsCustom?: boolean;
  // Bis wann reicht die Planung des Coachs (lib/plan.ts customCoverageUntil)?
  planCoverageUntil?: string | null;
  // Die tatsaechlich geltende Phase (aus dem Plan, siehe lib/plan.ts
  // resolveCurrentPhase). Ohne sie behauptete der Framework-Block weiter
  // unten eine eigene, davon unabhaengige Zyklus-Woche.
  currentPhase?: { label: string; focus: string };
  // Soll-Ist der vergangenen Tage (lib/plan.ts getPlanAdherence). Ohne diesen
  // Block sah der Coach ausschliesslich die Zukunft und konnte deshalb nicht
  // bemerken, dass eine Einheit ausgefallen ist - er plante munter weiter, als
  // waere alles absolviert worden.
  adherence?: { date: string; day: string; planned: string; outcome: string; actual: string | null }[];
  weather?: string;
  // Kompaktmodus für den häufigen, teuren Pfad (Chat): verdichtetes
  // Bot-Gehirn statt vollem Gedächtnis, gekürzte Trainings-/Gesundheitsdaten.
  // Standard ist bewusst AUS, damit seltene, auf Vollständigkeit angewiesene
  // Aufrufer (Plan-Erstellung) ungewollt nichts verlieren.
  compact?: boolean;
  brain?: string | null;
  // Heute erfasste Mahlzeiten — damit der Coach weiss, was schon im Speicher
  // steht (und mit log_meal gezielt korrigieren/ergänzen kann), statt bei
  // "was habe ich heute gegessen" raten zu müssen.
  mealsToday?: { id: string; dish: string; calories: number; carbs: number; protein: number; fat: number }[];
  // Die zuletzt gestellte Frage. Steuert die Memory Engine: welche
  // Gedächtnis-Einträge für GENAU diese Anfrage relevant sind
  // (lib/engines/memory.ts). Leer lassen bei proaktiven Nachrichten.
  frage?: string;
  // Die auf /admin gesetzten Schwellen. Ohne sie wählt die Memory Engine nach
  // den Code-Vorgaben aus, während die übrigen Engines nach den eingestellten
  // Werten urteilen — dieselbe Auseinanderentwicklung, die bei den
  // Alarmschwellen schon einmal aufgetreten ist.
  engineSettings?: Required<EngineSettings>;
}): string {
  const {
    profile,
    memory,
    activities,
    healthDays,
    races,
    plan,
    roughPlan,
    macroOutlook,
    planIsCustom,
    planSource,
    planRoughIsCustom,
    planCoverageUntil,
    currentPhase,
    adherence,
    weather,
    compact,
    brain,
    mealsToday,
    frage,
    engineSettings,
  } = params;

  // ── MEMORY ENGINE ────────────────────────────────────────────────────────
  // Statt "immer alles" oder "immer dieselbe Verdichtung": die für DIESE
  // Anfrage relevanten Einträge. Ziel, Verletzungen und feste Termine sind
  // immer dabei, der Rest nach Stichwort und Aktualität. Gemessen bringt das
  // bei einem echten Konto den Gedächtnis-Block von ~12'000 Tokens (alles)
  // bzw. ~1'400 (verdichtet, aber themenblind) auf wenige hundert.
  const memorySelection = compact
    ? selectRelevantMemory(memory, frage ?? "", {
        basisAnzahl: engineSettings?.memoryBasisAnzahl,
        trefferAnzahl: engineSettings?.memoryTrefferAnzahl,
        maxZeichen: engineSettings?.memoryMaxZeichen,
        budgetZeichen: engineSettings?.memoryBudgetZeichen,
      })
    : null;

  const acts = compact
    ? compactActivities(activities)
    : activities.length > 0
      ? activities
          .map(
            (a) =>
              `- ${a.date}: ${a.title} (${a.distanceKm} km, ${a.durationMin} Min, ${a.avgHr ? `Puls ${a.avgHr}, ` : ""}Quelle: ${a.source}${describeEffort(a)}) [id ${a.id}]`,
          )
          .join("\n")
      : "Noch keine Trainings erfasst — Strava oder Garmin verbinden oder manuell eintragen.";

  // Gerendert werden hoechstens 21 Tage. Die Liste selbst reicht bewusst
  // weiter zurueck (60 Tage), weil die Ueberlastungs-Erkennung eine stabile
  // Baseline braucht - die soll aber nicht Zeile fuer Zeile im Prompt landen.
  const HEALTH_RENDER_DAYS = 21;
  const health = compact
    ? compactHealth(healthDays)
    : healthDays.length > 0
      ? healthDays
          .slice(0, HEALTH_RENDER_DAYS)
          .map(
            (h) =>
              `- ${h.date}: Schlaf ${h.sleepHours ?? "?"}h, Ruhepuls ${h.restingHr ?? "?"}, HRV ${h.hrv ?? "?"}, Body Battery ${h.bodyBattery ?? "?"}`,
          )
          .join("\n")
      : "Noch keine Gesundheitsdaten — z.B. via Garmin verbinden.";

  const planText =
    plan.length > 0
      ? plan.map((p) => `- ${p.date} (${p.day}): ${p.title} [${p.status}] — ${p.detail}`).join("\n")
      : "Noch kein Trainingsplan generiert.";
  const roughPlanText =
    roughPlan && roughPlan.length > 0
      ? roughPlan.map((p) => `- ${p.date} (${p.day}): ${p.title} — ${p.detail}`).join("\n")
      : null;
  const macroOutlookText =
    macroOutlook && macroOutlook.length > 0
      ? macroOutlook.map((w) => `- Woche +${w.weekOffset}: ${w.label} — ${w.focus}`).join("\n")
      : null;
  const planOrigin = planIsCustom
    ? `INDIVIDUELLER PHASENPLAN${planSource ? ` (aus ${planSource})` : ""} — hat Vorrang vor dem Standard-Framework.${
        planCoverageUntil ? ` Geplant bis einschliesslich ${planCoverageUntil}.` : ""
      }`
    : "Generiert aus dem Standard-Framework (kein individueller Plan hochgeladen).";

  const raceList =
    races.length > 0
      ? races
          .map(
            (r) =>
              `- ${r.date}: ${r.name} (Prioritaet ${r.priority}${r.note ? " - " + r.note : ""})${r.id ? ` [id ${r.id}]` : ""}`,
          )
          .join("\n")
      : "Keine Wettkaempfe im Kalender. Erwaehnt der Athlet einen Termin, trag ihn mit manage_races ein - ohne Eintrag findet kein Tapering statt.";

  const readiness = computeReadiness(
    healthDays.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    activities.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );
  // Europe/Zurich, nicht UTC: nach Mitternacht Ortszeit bekam das Modell
  // sonst noch das Datum und den Wochentag von gestern - genau die beiden
  // Werte, an denen eine Anweisung wie "naechsten Samstag" haengt.
  const today = todayIsoZurich();

  // Dieselbe Trainingslast-Engine wie /analytics (lib/trainingLoad.ts) —
  // der Coach muss CTL/ATL/TSB/ACWR kennen, nicht nur die rohe Aktivitäts-
  // liste, sonst kann er Fragen wie "wie sieht mein Trainingsload aus"
  // nicht sinnvoll beantworten. Nutzt dieselben Aktivitäten wie oben (jetzt
  // grosszügig genug geladen, siehe getActivities(..., 200) bei allen
  // Aufrufern), damit CTL/ATL nicht durch ein zu kurzes Fenster verfälscht wird.
  const eightDaysAgo = shiftIsoDate(today, -7);
  const dailyLoadByDate = new Map<string, number>();
  // Vorher wurde ueber ALLE Zeilen summiert. Laedt Garmin dieselbe Einheit
  // automatisch zu Strava hoch — oder traegt der Athlet sie von Hand nach und
  // die Uhr liefert sie am Abend doch noch — zaehlte sie doppelt, und CTL/ATL
  // im Chat wichen von /analytics ab. Dieselbe Gruppierung wie dort (gleicher
  // Tag, aehnliche Distanz/Dauer, andere Quelle), pro Gruppe nur eine Zeile.
  for (const gruppe of groupLikelyDuplicateActivities(activities)) {
    const repraesentant = gruppe.activities.find((a) => a.avgHr != null) ?? gruppe.activities[0];
    const load = activityLoad(repraesentant, profile.performanceSettings);
    dailyLoadByDate.set(repraesentant.date, (dailyLoadByDate.get(repraesentant.date) ?? 0) + load);
  }
  const loadSeries = computeLoadSeries(dailyLoadByDate, eightDaysAgo, today);
  const latestLoad = loadSeries[loadSeries.length - 1];
  const acwr = computeAcwr(dailyLoadByDate, today);
  const rampRate = computeRampRate(loadSeries);
  const injuryRisk = computeInjuryRisk(acwr, rampRate);
  const hasLoadData = activities.length > 0 && latestLoad != null;

  // Ueberlastungs-Pruefung nach Abschnitt 5 des Referenzdokuments, in Code
  // gerechnet statt dem Modell ueberlassen (siehe lib/overload.ts fuer die
  // Begruendung). Ergebnis steht als fertiges Urteil im Kontext.
  const overload = detectOverload({
    days: healthDays.map((h) => ({ date: h.date, hrv: h.hrv, restingHr: h.restingHr, sleepHours: h.sleepHours })),
    acwr,
    // Chronologisch (neueste zuletzt) und nur bewertete Einheiten — siehe
    // detectOverload. Ohne RPE-Angaben bleibt das Signal schlicht inaktiv.
    recentRpe: activities
      .filter((a) => a.rpe != null)
      .slice(0, 3)
      .reverse()
      .map((a) => a.rpe as number),
    tsbSeries: loadSeries.map((d) => d.tsb),
    weeklyVolumeJumpPct: weeklyVolumeJumpPct(activities, today),
  });

  return `## Athletenprofil
Name: ${profile.name}
Sportart: ${sportLabel(profile.sport)}
Level: ${levelLabel(profile.level)}
Ziel: ${profile.goal || "(noch nicht angegeben)"}
Erfahrung: ${profile.experience || "(noch nicht angegeben)"}
Rahmenbedingungen: ${profile.constraints || "(noch nicht angegeben)"}
Vorlieben: ${profile.preferences || "(noch nicht angegeben)"}
Wohnort: ${profile.city}

## Kennenlernphase
${profile.coachIntroCompleted ? "Abgeschlossen." : "NOCH NICHT abgeschlossen — erst gezielt nachfragen (bisheriges Training, Vorlieben, Verfügbarkeit), bevor konkrete Trainingsinhalte vorgeschlagen werden."}

## Was der Coach über den Athleten weiss (Gedächtnis — vom Athleten selbst angegeben, ggf. aus hochgeladenen Dokumenten)
${
  compact
    ? memorySelection && memorySelection.ausgewaehlt > 0
      ? // Relevanz-Auswahl (Memory Engine). Das verdichtete Gehirn kommt nur
        // noch als kurzer Kopf dazu, wenn es existiert — es enthält Ziel und
        // Rahmenbedingungen in einem Satz.
        `${brain?.trim() ? `${brain.trim()}\n\n` : ""}${memorySelection.text}`
      : brain?.trim()
      ? `${brain.trim()}\n\n(Verdichtetes Profil aus ${memory.length} Gedächtnis-Einträgen und den Angaben des Athleten. Fehlt dir hier ein Detail, das der Athlet früher genannt hat: frag ihn kurz nach, statt zu raten.)`
      : // Kein verdichtetes Gehirn (noch nie erzeugt, oder die Verdichtung ist
        // gescheitert): lieber gekürzte Roh-Einträge als GAR KEIN Gedächtnis.
        // Ohne diesen Zweig behauptete der Kontext "Noch nichts hinterlegt",
        // obwohl der Athlet gerade eben seine Trainingsvergangenheit erzählt
        // hatte — der Coach hätte sie wortlos ignoriert. Die Aufrufer rufen
        // zwar alle ensureCoachBrain (das selbst schon zurückfällt), aber
        // dieser Block darf nicht davon abhängen, dass niemand das vergisst.
        memory.length > 0
        ? `${memory
            .slice(0, 6)
            .map((m) => `- [${m.source}] ${m.content.slice(0, 600)}`)
            .join("\n")}\n\n(Gekürzte Roh-Einträge — das verdichtete Profil liegt gerade nicht vor.)`
        : "Noch nichts hinterlegt."
    : memory.length > 0
      ? memory.map((m) => `- [${m.source}] ${m.content}`).join("\n")
      : "Noch nichts hinterlegt."
}

## Anweisungen an den Coach (vom Athleten selbst angegeben — wie eine Projekt-Anweisung)
${profile.methodologyPreference || "Keine Angabe — Standard-Framework unten gilt ohne Einschränkung."}

## Letzte Trainings
${acts}

## Gesundheitsdaten (letzte Tage)
${health}

## Readiness heute
${readiness.hasData ? `${readiness.score}/100 (${readiness.label}) — ${readiness.note}` : readiness.note}
${readiness.hrvTrendFalling ? "Achtung: HRV sinkt den dritten Tag in Folge." : ""}

## Ernährung heute (Ernährungsspeicher — genau das, was der Athlet auf /ernaehrung sieht; mit log_meal änderbar)
${
  mealsToday && mealsToday.length > 0
    ? `${mealsToday.map((m) => `- [id ${m.id}] ${m.dish}: ${m.calories} kcal, ${m.carbs} g KH, ${m.protein} g Protein, ${m.fat} g Fett`).join("\n")}
Summe: ${mealsToday.reduce((s, m) => s + m.calories, 0)} kcal, ${mealsToday.reduce((s, m) => s + m.carbs, 0)} g KH, ${mealsToday.reduce((s, m) => s + m.protein, 0)} g Protein, ${mealsToday.reduce((s, m) => s + m.fat, 0)} g Fett`
    : "Heute noch nichts erfasst. Das heisst NICHT, dass er nichts gegessen hat — nur, dass nichts fotografiert oder erzählt wurde."
}
${renderNutritionTargets(profile.nutritionTargets)}

## Trainingslast (dieselbe Berechnung wie auf /analytics — Banister-Modell, keine klinische Formel)
${
  hasLoadData
    ? `Fitness (CTL, 42-Tage-Schnitt): ${latestLoad!.ctl}
Fatigue (ATL, 7-Tage-Schnitt): ${latestLoad!.atl}
Form (TSB = CTL - ATL): ${latestLoad!.tsb}
Load Ratio (ACWR, 7 vs. 28 Tage, 0.8-1.3 gilt als sicherer Bereich): ${acwr}
Ramp Rate (CTL-Zuwachs/Woche, >6-7 gilt als aggressiv): ${rampRate}
Injury-Risk-Score (eigene Heuristik aus ACWR+Ramp-Rate, kein medizinisches Urteil): ${injuryRisk.score}/100 (${injuryRisk.label})${injuryRisk.drivers.length > 0 ? ` — Haupttreiber: ${injuryRisk.drivers.map((d) => d.name).join(", ")}` : ""}
Hinweis: CTL/ATL basieren auf einer Herzfrequenz-Schätzung (hrTSS), da keine Leistungsdaten (Watt) vorliegen — bei fehlendem Schwellenpuls (siehe Performance-Einstellungen auf /analytics) ist die Schätzung grob.`
    : "Noch keine Trainingslast berechenbar — zu wenige Aktivitäten erfasst."
}

## Aktuelle Leistungsschwellen (Performance-Einstellungen, steuern Zonen + Trainingslast + Uhr-Workout-Ziele — per Tool anpassbar, siehe unten)
FTP (Rad): ${profile.performanceSettings?.ftpWatts ?? "nicht gesetzt"}${profile.performanceSettings?.ftpWatts ? "W" : ""}
LTHR Rad: ${profile.performanceSettings?.lthrRide ?? "nicht gesetzt"}${profile.performanceSettings?.lthrRide ? "bpm" : ""}
LTHR Lauf: ${profile.performanceSettings?.lthrRun ?? "nicht gesetzt"}${profile.performanceSettings?.lthrRun ? "bpm" : ""}
Stryd Critical Power (Lauf): ${profile.performanceSettings?.strydCpWatts ?? "nicht gesetzt"}${profile.performanceSettings?.strydCpWatts ? "W" : ""}
Schwellenpace Lauf: ${profile.performanceSettings?.thresholdPaceMinPerKm ?? "nicht gesetzt"}${profile.performanceSettings?.thresholdPaceMinPerKm ? "min/km" : ""}
Watt-Ziele auf der Uhr bevorzugen (statt Puls/Pace), wenn die passende Schwelle bekannt ist: ${profile.performanceSettings?.preferPowerTargets ? "ja" : "nein"}

## Trainingsplan — DIES IST DER EINZIGE GÜLTIGE PLAN, exakt das, was auch auf dem Dashboard/unter "Trainingsplan" angezeigt wird
Herkunft: ${planOrigin}

Nächste 7 Tage (genau, ggf. bereits auf die Uhr synchronisiert):
${planText}
${
  roughPlanText
    ? `\nTage 8-14 (grobe Vorschau, noch nicht auf der Uhr geplant)${
        planIsCustom && !planRoughIsCustom
          ? " - ACHTUNG: fuer diesen Zeitraum liegt KEINE Planung des Coachs mehr vor, das ist der Standard-Rhythmus als Platzhalter. Sag das dem Athleten, wenn er danach fragt, und biete an, den Plan zu verlaengern."
          : ""
      }:\n${roughPlanText}`
    : ""
}
${
  macroOutlookText
    ? `\nGrobe Ausblick bis zu 4 Wochen (nur Phasen-Charakter, keine Tagesgenauigkeit):\n${macroOutlookText}`
    : ""
}

## Ueberlastungs-Pruefung (berechnet nach Abschnitt 5 des Referenzdokuments, nicht geschaetzt)
Ergebnis: ${overload.level.toUpperCase()}${overload.activeCount > 0 ? ` (${overload.activeCount} Signal(e) aktiv)` : ""}
${overload.signals.map((s) => `- ${s.active ? "AKTIV" : "ok"} | ${s.label}: ${s.detail}`).join("\n")}
${
  overload.action
    ? `WAS DU TUN MUSST: ${overload.action}`
    : "Keine Massnahme noetig - der Plan kann wie vorgesehen laufen."
}

## Soll-Ist der letzten Tage (geplant gegen tatsaechlich gemacht)
${
  adherence && adherence.length > 0
    ? `${adherence
        .map(
          (a) =>
            `- ${a.date} (${a.day}): geplant "${a.planned}" -> ${a.outcome}${a.actual ? ` (${a.actual})` : ""}`,
        )
        .join("\n")}
Faellt dasselbe wiederholt aus, ist das ein Signal: entweder passt der Plan nicht zum Alltag des Athleten (dann anpassen, nicht wiederholen), oder es steckt Erschoepfung dahinter. "trotzdem trainiert" an einem Ruhetag ist das umgekehrte Signal - haeuft es sich, fehlt ihm die Erholung, die der Plan vorsieht. Sprich beides an, statt es zu ignorieren.`
    : "Noch keine vergangenen Planeintraege zum Vergleichen."
}

## Saisonkalender (A-B-C-Wettkämpfe)
${raceList}

${buildFrameworkContext(
  profile.sport,
  profile.level,
  currentPhase ?? null,
  races.map((r) => ({ id: "", name: r.name, date: r.date, priority: r.priority as "A" | "B" | "C", sport: profile.sport, note: r.note })),
  today,
)}

## Heute
Datum: ${today} (${weekdayName(today)})
${weather ? `Wetter in ${profile.city}: ${weather}` : ""}`;
}

// Fallback-Antwort, wenn kein ANTHROPIC_API_KEY gesetzt ist.
export const mockCoachReply = `(Demo-Modus — kein API-Key gesetzt.) Hey! Trag deinen ANTHROPIC_API_KEY in web/.env.local ein, um mit dem echten Coach zu sprechen — dann analysiere ich deine echten Trainings- und Gesundheitsdaten.`;

function shiftIsoDate(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Wochenvolumen-Sprung fuer das Injury-Risk-Flag (Abschnitt 5.4): letzte 7
// Tage gegen die 7 Tage davor, gemessen in Trainingsminuten (Distanz taugt
// nicht sportartuebergreifend - 60 Min Kraft haben 0 km).
function weeklyVolumeJumpPct(
  activities: { date: string; durationMin: number }[],
  today: string,
): number | null {
  const startThis = shiftIsoDate(today, -6);
  const startPrev = shiftIsoDate(today, -13);
  let thisWeek = 0;
  let prevWeek = 0;
  for (const a of activities) {
    if (a.date >= startThis && a.date <= today) thisWeek += a.durationMin;
    else if (a.date >= startPrev && a.date < startThis) prevWeek += a.durationMin;
  }
  if (prevWeek <= 0) return null;
  return Math.round(((thisWeek - prevWeek) / prevWeek) * 100);
}

