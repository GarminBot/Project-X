// Sagt die Antwort etwas zu, das nirgends gespeichert ist (R-144, 24.12.2026)?
//
// ── WARUM ES DAS GIBT ──────────────────────────────────────────────────────
//
// «Ab jetzt plane ich deine lockeren Läufe nur noch nach Puls», «kein Test vor dem 10.», «der
// Donnerstag bleibt so»: gesagt war es schnell, gespeichert wurde nichts. Die naechste
// Neuplanung wusste davon nichts, und der Athlet musste es zum zweiten Mal sagen.
//
// Eine Zusage gilt erst als Datensatz: eine feste Regel, ein Eintrag im Gedaechtnis, eine geplante
// Nachricht, eine festgehaltene Einheit. Steht keiner da, bekommt das Modell EINE Runde, um ihn
// anzulegen; tut es das nicht, faellt der Satz weg (lib/aussagenPruefung.ts).
//
// Und was ohne seine Antwort geschehen soll («sonst stelle ich morgen auf einen Lauf um»),
// geschieht nie: kein Ablauf wartet auf ein Schweigen. Daraus wird eine Frage, ein Ja loest sie aus.
//
// Rein, ohne Datenbank.

import { kurzZitat, normalisiere, saetzeMitStelle, type Falschaussage } from "./aussagen";
import { istAblehnung, type WerkzeugErgebnis } from "./speicherBehauptung";

export type Zusage = { art: "dauer" | "test" | "bleibt" | "sonst"; satz: string };

/** Von jetzt an, nicht nur heute. «Ab morgen» und «ab naechster Woche» beschreiben meist nur den Plan. */
const DAUER = /\b(?:ab (?:jetzt|sofort)|von (?:jetzt|nun) an|kuenftig\w*|zukuenftig\w*|in zukunft|dauerhaft|nie (?:mehr|wieder))\b/;
/** Woerter auf -e neben «ich», die nichts zusagen. */
const KEIN_TUN = "(?!(?:habe|hatte|haette|sehe|hoere|verstehe|glaube|denke|finde|freue|hoffe|vermute|empfehle|rate|brauche|keine|eine|deine|seine|meine|diese|jede|alle|heute|gerne|ohne|waere)\\b)";
const KURZFORM = "(?:mach|leg|setz|bau|schreib|stell|geb|nenn|lass|achte?|meld|frag|halt|nehm|schick|streich|sprech|pass|schau|sag|plan)";
const ICH_TUE = new RegExp(`\\bich (?:${KURZFORM}|${KEIN_TUN}[a-z]{3,}e)\\b|\\b(?:${KURZFORM}|${KEIN_TUN}[a-z]{3,}e) ich\\b`);
/** Ohne «ich»: «Lockere Läufe laufen ab jetzt nur nach Puls», «künftig keine Tempovorgaben mehr». */
const THEMA = /\b(?:(?:long|dauer|intervall|berg|test)?l(?:auf|aeufe\w*)|longruns?|rides?|einheit(?:en)?|kraft\w*|rad\w*|velo\w*|puls\w*|tempo\w*|pace\w*|watt\w*|intervalle?|plan(?:ung)?|ruhetage?|vorgaben?|tests?|feldtests?|block\w*|\w*reize?|uebung(?:en)?|meldung(?:en)?|\w+-meldungen|nachricht(?:en)?|erinnerung(?:en)?)\b/;
const ZUSTAND = /\b(?:steht|stehen|laeuft|laufen|kommt|kommen|bekommt|bekommen|bekommst du|kriegst du|bleibt|bleiben|haengt|haengen|gibt es|gibt s|gibts|sind es|steuern wir|planen wir|machen wir|lassen wir|fliegt|fliegen|nur noch)\b|\b(?:ist|sind) (?:\w+ )?(?:raus|gestrichen)\b|\bkeine?n? [^.!?]{0,60}\bmehr\b/;
/** «Das gilt ab jetzt für jede Woche»: das Thema steht im Satz davor. */
const GILT = /\b(?:gilt|gelten)\b|\bin jede[rmn]\b|\bjede (?:woche|einheit|krafteinheit)\b/;

/** Eine Frage, ein Angebot, eine Bedingung: noch keine Zusage. */
const NUR_ANGEBOT = /\b(?:wenn|falls|sobald|sofern|solange|(?:sag|schreib|schick|meld|gib) (?:mir|dich|einfach|bescheid)|koennt?e\w*|wuerd?e\w*|kann ich|ich kann|koennen wir|moechtest|willst|magst|soll ich|sollen wir|wollen wir|vorschlag|schlage? (?:ich )?(?:dir )?vor|waere)\b/;
/** Was so klingt und keine ist: wer er ist, woher Daten kommen, was der Plan heute zeigt. */
const KEINE_ZUSAGE = /\bdein(?:e)? (?:neuer? )?(?:trainings)?coach\b|\b(?:daten|apple health|strava|gedaechtnis)\b|\b(?:steht|stehen|ist|sind) (?:ab (?:sofort|jetzt) )?(?:so )?im plan\b|\b(?:zaehlt|zaehlen|fliesst|fliessen|sehe ich|kommen? [^.!?]{0,30} (?:automatisch|an))\b/;

const ZEIT = "(?:(?:dem|den|der|zum|zur|ende|anfang|mitte|naechste\\w*|kommende\\w*) ){0,2}(?:\\d{1,2}\\.|januar|februar|maerz|april|mai|juni|juli|august|september|oktober|november|dezember|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|woche|monat|neujahr|jahreswechsel|weihnachten|ferien|jahr)";
const TEST_WORT = "(?:leistungs|feld|ftp|schwellen|stufen|rampen|laktat|zonen)?[- ]?tests?";
const TEST_AUS = new RegExp(`\\bkeine?n? (?:\\w+ ){0,2}${TEST_WORT}\\b[^.!?]{0,40}\\b(?:vor|bis|ehe) ${ZEIT}|\\b${TEST_WORT} (?:kommt |gibt es |machen wir |folgt )?(?:erst|fruehestens) (?:ab|nach|im|am|in) ${ZEIT}`);
const TAG_ODER_EINHEIT = /\b(?:montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|morgen|heute|(?:long|dauer|berg)?lauf|longrun|einheit|kraft\w*|ride|ausfahrt|intervalle?|training|termin)\b/;
/** Er will es so lassen: «lass den Donnerstag», «so passt es», «kein Kürzen». */
const BEHALTEN_WUNSCH =
  /\b(?:lass\w*|belass\w*|behalt\w*|bleib\w*|so (?:passt|ist) es|passt so|trotzdem|wie geplant)\b|\bnicht (?:\w+ ){0,3}(?:aendern|anfassen|verschieben|streichen|kuerzen|umstellen|rausnehmen)\b|\bkeine? (?:kuerz\w*|aenderung\w*)\b/;
const BLEIBT_SO = /\b(?:bleibt|bleiben|lasse? ich|lassen wir)\b[^.!?]{0,60}\b(?:so|stehen|drin|unveraendert|wie (?:geplant|er ist|sie ist|es ist))\b|\bruehre? ich nicht an\b/;
/** Was er am Plan taete, wenn keine Antwort kommt. «Sonst lasse ich es so» tut nichts und stimmt. */
const SONST = /(?<!\bwie )\b(?:sonst|andernfalls|ansonsten)\b[^.!?]{0,60}\b(?:stell|leg|nehm|tausch|streich|verschieb|kuerz|ersetz|setz|zieh|bau|kipp|pass|plan|trag|dreh|raeum|werf)e? ich\b/;

/** Die Zusagen einer Antwort. `athletenText`: worauf sie antwortet, "" in einer Nachricht von sich aus. */
export function zusagenIm(text: string, athletenText: string): Zusage[] {
  const out: Zusage[] = [];
  const willBehalten = BEHALTEN_WUNSCH.test(normalisiere(athletenText));
  for (const { satz } of saetzeMitStelle(text)) {
    const s = normalisiere(satz).replace(/\*+/g, "").replace(/['’]/g, " ");
    const roh = satz.trim();
    if (/\?[\s»"“”)*_]*$/.test(s) || s.trimStart().startsWith("[[")) continue;
    if (SONST.test(s)) {
      out.push({ art: "sonst", satz: roh });
      continue;
    }
    if (NUR_ANGEBOT.test(s) || KEINE_ZUSAGE.test(s)) continue;
    // Je Satzteil: «ab jetzt weniger Ballaststoffe» sagt nichts ueber die Kraft im Teil davor.
    // Ein kurzer Kopf vor dem Doppelpunkt gehoert dazu: «zukünftig bis 13 Uhr: keine Meldungen mehr».
    const dauer = s.split(/\s[—–-]\s|;\s|(?<=[^.!?]{40}):\s/).some((t) => DAUER.test(t) && (ICH_TUE.test(t) || GILT.test(t) || (THEMA.test(t) && ZUSTAND.test(t))));
    if (TEST_AUS.test(s)) out.push({ art: "test", satz: roh });
    else if (dauer) out.push({ art: "dauer", satz: roh });
    else if (willBehalten && BLEIBT_SO.test(s) && TAG_ODER_EINHEIT.test(s)) out.push({ art: "bleibt", satz: roh });
  }
  return out;
}

/** Werkzeuge, deren Eintrag ueber heute hinaus gilt. Ein einzelner Tag im Plan ist keine Dauerregel. */
const DAUERHAFT = new Set([
  "update_athlete_settings", "update_performance_settings", "manage_memory", "schedule_message", "manage_injury", "manage_nutrition_targets",
  "manage_meal_plan", "manage_calendar", "manage_day_blocks", "manage_races",
]);
/** So meldet edit_planned_workouts, dass es die Woche dauerhaft geaendert hat (jedeWoche). */
const DAUERHAFT_IM_PLAN = /jede woche|wochenskelett|wochenstruktur|dauerhaft/i;

export type ZusageStand = {
  /** Was schon gespeichert ist, eine Zeile je Eintrag: feste Regeln, Wochenstruktur, Gedaechtnis, geplante Nachrichten. */
  notizen: readonly string[];
  /** Ist ein Leistungstest schon gesperrt, durch eine feste Regel oder eine Beschwerde? */
  testGesperrt: boolean;
  /** Der Plan ab heute. */
  einheiten: readonly { date: string; title: string; pinned: boolean }[];
};

const gelang = (werkzeuge: readonly WerkzeugErgebnis[], passt: (e: WerkzeugErgebnis) => boolean): boolean => werkzeuge.some((e) => passt(e) && !istAblehnung(e.text));

const FUELLWORT = new Set("jetzt sofort kuenftig dauerhaft einheit einheiten training woche wochen immer nicht keine keinen einen deine deinen damit heute morgen statt jeder jeden gilt mehr plan nehme lasse steht bleibt habe".split(" "));
const inhaltswoerter = (t: string): Set<string> =>
  new Set(normalisiere(t).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !FUELLWORT.has(w)).map((w) => w.slice(0, 6)));

/** Steht dasselbe schon irgendwo? Zwei gemeinsame Inhaltswoerter in EINEM Eintrag. */
function schonNotiert(satz: string, notizen: readonly string[]): boolean {
  const meine = inhaltswoerter(satz);
  return notizen.some((n) => [...inhaltswoerter(n)].filter((w) => meine.has(w)).length >= 2);
}

const HINWEIS: Record<Zusage["art"], string> = {
  dauer: "Das gilt ueber heute hinaus und ist nirgends gespeichert, die naechste Neuplanung weiss also nichts davon. Speichere es JETZT: eine Regel fuer Einheiten mit update_athlete_settings (festeRegeln), eine feste Wochenstruktur mit wochenstruktur, einen Zeitpunkt mit schedule_message, alles andere mit manage_memory. Geht es nicht, sag es nicht zu.",
  test: "Diese Testsperre ist nirgends gespeichert. Speichere sie JETZT mit update_athlete_settings, festeRegeln: {art:'ohne', begriffe:['test'], bis:'JJJJ-MM-TT'}. Geht es nicht, sag es nicht zu.",
  bleibt: "Festgehalten ist die Einheit nicht, die naechste Neuplanung darf sie aendern. Halte sie JETZT fest mit edit_planned_workouts, action 'pin'. Geht es nicht, sag es nicht zu.",
  sonst: "Das geschieht nicht: antwortet er nicht, aendert niemand den Plan. Ist schon klar, was gilt, aendere es JETZT mit edit_planned_workouts. Sonst mach eine Frage daraus («Soll ich …?»), ein Ja loest es aus.",
};
const SONST_VON_SICH_AUS = "Das geschieht nicht: antwortet er nicht, aendert niemand den Plan. Mach eine Frage daraus («Soll ich …?»), ein Ja loest es aus.";
const ERSATZ = "Fest eingetragen habe ich das noch nicht. Sag es mir bitte noch einmal in einem Satz, dann trage ich es ein.";
const ERSATZ_SONST = "Von selbst ändere ich daran nichts. Sag mir kurz, ob ich es umstellen soll.";

/** Der Satz bis vor «sonst»: «Sag mir, ob sich daran etwas geändert hat.» */
function vorSonst(satz: string): string | undefined {
  const vor = satz.slice(0, satz.search(/(?<![a-zäöüß])(?:sonst|andernfalls|ansonsten)(?![a-zäöüß])/i)).replace(/[\s,;:—–-]+$/, "");
  return vor.split(/\s+/).length >= 3 ? `${vor}.` : undefined;
}

const TEST_NENNT = new RegExp(`\\b${TEST_WORT}\\b|\\btest(?:woche|tag)\\b`);
/** Der letzte Test, ein Ergebnis, die Sperre selbst: das darf er nennen. */
const TEST_ERLAUBT = /\b(?:kein\w*|nicht|ohne|erst|fruehestens|letzte\w*|vergangen\w*|damals|war|waren|hast|hattest|gemacht|ergebnis\w*|gel|material|schuh\w*|blut\w*|corona\w*)\b|\b(?:aus|nach|seit) (?:dem|deinem)\b/;

/**
 * «Kein Test vor dem 10.» ist abgemacht, und eine Nachricht bringt trotzdem einen ins Spiel (F-13).
 * Fragt er selbst danach, darf der Coach antworten.
 */
export async function pruefeTestErwaehnung(text: string, athletenText: string, ladeSperre: () => Promise<string | null>): Promise<Falschaussage[] | null> {
  if (/test/i.test(athletenText)) return null;
  const saetze = saetzeMitStelle(text).filter(({ satz }) => {
    const s = normalisiere(satz).replace(/\*+/g, "");
    return TEST_NENNT.test(s) && !TEST_ERLAUBT.test(s);
  });
  const sperre = saetze.length > 0 ? await ladeSperre() : null;
  if (!sperre) return null;
  return saetze.map(({ satz }) => ({
    art: "zusage" as const,
    satz: satz.trim(),
    hinweis: `«${kurzZitat(satz)}» bringt einen Leistungstest ins Spiel, aber es ist ${sperre}. Lass ihn weg.`,
    ersatz: "Vor dem abgemachten Datum gibt es keinen Leistungstest, dabei bleibt es.",
  }));
}

/**
 * Welche Zusagen dieser Antwort stehen nirgends? `werkzeuge`: was in diesem Zug lief; null in einer
 * Nachricht von sich aus — dort faellt die Zusage weg, statt gespeichert zu werden.
 */
export async function pruefeZusagen(text: string, athletenText: string, werkzeuge: readonly WerkzeugErgebnis[] | null, ladeStand: () => Promise<ZusageStand>): Promise<Falschaussage[] | null> {
  const offen = zusagenIm(text, athletenText).filter((z) => {
    if (!werkzeuge || z.art === "sonst") return true;
    if (z.art === "bleibt") return !gelang(werkzeuge, (e) => e.name === "edit_planned_workouts" || e.name === "update_training_plan");
    return !gelang(werkzeuge, (e) => (z.art === "test" ? e.name === "update_athlete_settings" : DAUERHAFT.has(e.name) || (e.name === "edit_planned_workouts" && DAUERHAFT_IM_PLAN.test(e.text))));
  });
  if (offen.length === 0) return null;
  const stand = offen.some((z) => z.art !== "sonst") ? await ladeStand() : null;
  const falsch = offen.filter((z) => {
    if (z.art === "sonst" || !stand) return true;
    if (z.art === "test") return !stand.testGesperrt;
    // Alles, was kommt, steht schon fest: dann ist «bleibt so» gedeckt.
    if (z.art === "bleibt") return !stand.einheiten.some((e) => e.pinned && normalisiere(z.satz).includes(normalisiere(e.title).split(/[^a-z]+/).find((w) => w.length >= 4) ?? "\u0000"));
    return !schonNotiert(z.satz, stand.notizen);
  });
  if (falsch.length === 0) return null;
  return falsch.map((z) => ({
    art: "zusage" as const,
    satz: z.satz,
    hinweis: `Du sagst zu: «${kurzZitat(z.satz)}». ${werkzeuge ? HINWEIS[z.art] : z.art === "sonst" ? SONST_VON_SICH_AUS : "Das ist nirgends gespeichert, und in dieser Nachricht laesst es sich nicht speichern: lass die Zusage weg."}`,
    ersatz: z.art === "sonst" ? ERSATZ_SONST : ERSATZ,
    ...(z.art === "sonst" ? { rest: vorSonst(z.satz) } : {}),
  }));
}
