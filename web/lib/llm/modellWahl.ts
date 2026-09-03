// Welches Modell fuer welchen Athleten — Laden, Speichern, Aufloesen.
//
// AUFLOESUNGSREIHENFOLGE, in dieser Reihenfolge:
//   1. Wert des Athleten (user_model_settings)
//   2. Globale Vorgabe (engine_settings, Zeile "modelle")
//   3. Die im Code hinterlegte Wahl (lib/modelRouting.ts)
//
// Jede Stufe kann JEDES Feld einzeln setzen: wer global das Chat-Modell
// umstellt, aendert damit nicht den Morgengruss. Und ein Athlet, fuer den
// nichts hinterlegt ist, verhaelt sich EXAKT wie bisher — das ist die
// Randbedingung des Auftrags ("bestehendes Verhalten fuer Claude-Modelle muss
// byte-identisch bleiben") und der Grund, warum die Vorgaben hier `null` sind
// und nicht etwa ein Modellname.

import { db } from "@/db";
import { engineSettings, userModelSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { istBekannt, istWaehlbar, kannBilder, modellLabel } from "./modelle";
import { route, type TaskTyp, type Routing } from "../modelRouting";
import { gesamtbudgetUeberschritten, istOhneLimit, NEUTRALE_BUDGETLAGE, type BudgetLage } from "../budget";

/** Wofuer ein eigenes Modell gewaehlt werden kann. */
export type ModellFeld = "chat" | "bild" | "plan" | "proaktiv" | "intern";

/**
 * Wofuer auf /admin ein eigenes Modell gewaehlt werden kann.
 *
 * "plan" ist seit dem 27.08.2026 WIEDER dabei (GLM-Umbau, Phase 1). Es war
 * am 18.08. bewusst entfernt worden, mit dem Argument, die Plan-Architektur
 * (Batch nur bei Anthropic, Pro nur wegen des kleinen Roll-Outputs bezahlbar)
 * lasse einer Athletenwahl nichts zu entscheiden. Dieses Argument traegt
 * nicht mehr: mit GLM als Vorgabe gibt es keinen Batch-Zwang (der Direktweg
 * laeuft in Sekunden), und die Wahl entscheidet etwas Echtes — GLM (direkt,
 * schnell, guenstig) gegen Sonnet (ueber die Batch-API, teurer, das alte
 * Verhalten). `batch` ergibt sich in route() aus dem GEWAEHLTEN Modell, die
 * Architektur-Kopplung ist also im Code abgebildet statt durch das Fehlen
 * des Feldes erzwungen.
 *
 * Die Geschichte davor als Warnung: die Spalte plan_model wurde zeitweise
 * gelesen, aber nirgends angezeigt und beim Speichern genullt — eine
 * Einstellung, die wirkte, in der Oberflaeche nicht vorkam und lautlos
 * verschwand. Genau deshalb haengt das Feld jetzt wieder an ALLEN Stellen
 * (Typ, Laden, Speichern, Uebersicht, /admin-Karte), nicht nur an einer.
 */
export const MODELL_FELDER: ModellFeld[] = ["chat", "bild", "plan", "proaktiv", "intern"];

export type ModellWahl = Partial<Record<ModellFeld, string | null>>;

/**
 * Die aufgeloeste Wahl MIT der Angabe, welche Stufe je Feld gewonnen hat.
 *
 * Ohne diese Angabe war "welches Modell gilt" beantwortbar, "warum" nicht —
 * und genau das ist die Frage, die man sich stellt, wenn eine Einstellung
 * scheinbar nicht wirkt.
 */
export type AufgeloesteWahl = {
  wahl: ModellWahl;
  herkunft: Partial<Record<ModellFeld, "user_override" | "global_default">>;
};

/**
 * Welche Aufgaben ein Feld bedient.
 *
 * Nicht ueberall 1:1 — "proaktiv" speist ZWEI Aufgaben mit
 * unterschiedlicher Code-Vorgabe (Morgengruss auf dem starken Modell, die
 * kurzen Nachrichten auf dem guenstigen). Wer nur eine davon anzeigt, zeigt
 * dem Betreiber die halbe Wahrheit.
 */
export const FELD_AUFGABEN: Record<ModellFeld, TaskTyp[]> = {
  chat: ["chat"],
  bild: ["vision"],
  // Seit Phase 2 des GLM-Umbaus steuert das Feld BEIDE Plan-Aufgaben —
  // Neuaufbau und rollender Tag sind dieselbe fachliche Entscheidung, zwei
  // getrennte Felder waeren zwei Stellen, an denen sie auseinanderlaeuft.
  plan: ["plan", "plan-roll"],
  proaktiv: ["proaktiv", "proaktiv-kurz"],
  intern: ["profile_update"],
};

export const FELD_TEXTE: Record<ModellFeld, { label: string; hilfe: string }> = {
  chat: {
    label: "Chat",
    hilfe: "Normale Nachrichten im Web-Chat und ueber Telegram/WhatsApp.",
  },
  bild: {
    label: "Bilder",
    hilfe: "Essensfoto und Foto im Chat. Nur Modelle, die Bilder verstehen (GLM ja, DeepSeek nein).",
  },
  plan: {
    label: "Trainingsplan",
    hilfe:
      "Der vollstaendige 14-Tage-Neuaufbau UND der taegliche rollende Plantag. GLM laeuft direkt und ist in Sekunden fertig; ein Anthropic-Modell laeuft beim Neuaufbau ueber die Batch-Warteschlange (guenstiger als sein Direktpreis, dafuer Minuten) — der rollende Tag laeuft immer direkt.",
  },
  intern: {
    label: "Interne Ableitungen",
    hilfe:
      "Uhr-Schrittfolge, Naehrwertziele und die Auswertung hochgeladener Dokumente (PDF). Bei Schrittfolge und Zielen wird ein Fehlgriff maschinell erkannt und mit dem starken Modell wiederholt.",
  },
  proaktiv: {
    label: "Ungefragte Nachrichten",
    hilfe: "Morgengruss, Gesundheitsalarm, Rueckmeldung nach dem Training, Naehrstoff-Hinweis.",
  },
};

/** Zeile in engine_settings, in der die globalen Vorgaben liegen. */
export const MODELL_SETTINGS_ID = "modelle";

// ── Zwischenspeicher ────────────────────────────────────────────────────────
//
// Dieselbe Bauart wie lib/engines/settings.ts: kurze Frist, und bei jedem
// Datenbankfehler die Vorgaben statt eines Absturzes. Ein Modellaufruf darf
// nie daran scheitern, dass eine Einstellung nicht gelesen werden konnte.
//
// 60 Sekunden sind bewusst kurz: der Betreiber stellt im Admin um und will die
// Wirkung sehen, ohne auf ein Deployment zu warten. Und `leereWahlCache()`
// nach jedem Schreiben macht es fuer die eigene Instanz sofort sichtbar.
const CACHE_MS = 60_000;
let globalCache: { at: number; wahl: ModellWahl } | null = null;
// Dieselbe Frist und derselbe Grund wie beim globalCache darueber: ein
// Modellaufruf soll nicht auf eine Datenbankrunde warten, und leereWahlCache()
// nach jedem Schreiben macht eine Aenderung fuer die eigene Instanz sofort
// sichtbar.
const athletCache = new Map<string, { at: number; wahl: ModellWahl }>();

export function leereWahlCache(): void {
  globalCache = null;
  athletCache.clear();
}

/** Nur bekannte Modelle durchlassen — siehe Kommentar an `istBekannt`. */
function saeubere(roh: unknown): ModellWahl {
  const raus: ModellWahl = {};
  if (!roh || typeof roh !== "object") return raus;
  for (const feld of MODELL_FELDER) {
    const wert = (roh as Record<string, unknown>)[feld];
    if (typeof wert === "string" && istBekannt(wert)) raus[feld] = wert;
  }
  return raus;
}

/** Globale Vorgaben. Leer heisst: die Wahl aus dem Code gilt. */
export async function ladeGlobaleWahl(): Promise<ModellWahl> {
  if (globalCache && Date.now() - globalCache.at < CACHE_MS) return globalCache.wahl;
  let wahl: ModellWahl = {};
  try {
    const [row] = await db.select().from(engineSettings).where(eq(engineSettings.id, MODELL_SETTINGS_ID)).limit(1);
    wahl = saeubere(row?.settings);
  } catch {
    // Tabelle noch nicht migriert oder Datenbank kurz weg.
  }
  globalCache = { at: Date.now(), wahl };
  return wahl;
}

/** Werte eines Athleten, ohne globale Vorgaben. */
export async function ladeAthletenWahl(userId: string): Promise<ModellWahl> {
  const treffer = athletCache.get(userId);
  if (treffer && Date.now() - treffer.at < CACHE_MS) return treffer.wahl;
  let wahl: ModellWahl = {};
  try {
    const [row] = await db.select().from(userModelSettings).where(eq(userModelSettings.userId, userId)).limit(1);
    if (row) {
      wahl = saeubere({
        chat: row.chatModel,
        bild: row.bildModel,
        plan: row.planModel,
        proaktiv: row.proaktivModel,
        intern: row.internModel,
      });
    }
  } catch {
    // Wie oben: nie deswegen scheitern.
  }
  athletCache.set(userId, { at: Date.now(), wahl });
  return wahl;
}

/**
 * Die fertige Wahl fuer einen Athleten: sein Wert, sonst die globale Vorgabe.
 *
 * Was hier NICHT passiert: die Wahl wird nicht auf Zulaessigkeit geprueft. Das
 * macht lib/modelRouting.ts, weil erst dort bekannt ist, ob der AUFRUFER ein
 * fremdes Modell ueberhaupt ausfuehren kann und ob Bilder im Spiel sind.
 */
export async function ladeWahl(userId?: string): Promise<ModellWahl> {
  return (await loeseWahlAuf(userId)).wahl;
}

/**
 * Dieselbe Aufloesung, aber sie sagt auch, WOHER jeder Wert kommt.
 *
 * Reihenfolge (die hoehere Stufe gewinnt): Athlet vor global vor Code. Eine
 * Kohortenstufe gibt es hier nicht — das Projekt kennt weder Tarife noch
 * Nutzergruppen.
 */
export async function loeseWahlAuf(userId?: string): Promise<AufgeloesteWahl> {
  const global = await ladeGlobaleWahl();
  const herkunft: AufgeloesteWahl["herkunft"] = {};
  for (const feld of MODELL_FELDER) if (global[feld]) herkunft[feld] = "global_default";
  if (!userId) return { wahl: global, herkunft };
  const athlet = await ladeAthletenWahl(userId);
  for (const feld of MODELL_FELDER) if (athlet[feld]) herkunft[feld] = "user_override";
  return { wahl: { ...global, ...athlet }, herkunft };
}

/**
 * Speichern. Ein leerer String loescht den Wert (zurueck auf die Vorgabe).
 *
 * Die Bild-Sperre steht hier ein ZWEITES Mal, obwohl `modellErlaubt` sie beim
 * Aufruf ohnehin durchsetzt. Das ist Absicht: eine Einstellung, die sich
 * speichern laesst und dann stillschweigend ignoriert wird, ist genau die
 * Sorte irrefuehrende Oberflaeche, die dieses Projekt schon mehrfach Stunden
 * gekostet hat. Was nicht wirken kann, soll gar nicht erst gespeichert werden.
 */
export function pruefeWahl(wahl: ModellWahl): { ok: true } | { ok: false; fehler: string } {
  for (const feld of MODELL_FELDER) {
    const wert = wahl[feld];
    if (wert === null || wert === undefined) continue;
    if (!istBekannt(wert)) return { ok: false, fehler: `Unbekanntes Modell "${wert}"` };
    if (!istWaehlbar(wert)) {
      return { ok: false, fehler: `${modellLabel(wert)} ist nur fuer die Transkription vorgesehen und laesst sich nicht als ${feld}-Modell waehlen.` };
    }
    if (feld === "bild" && !kannBilder(wert)) {
      return { ok: false, fehler: `${modellLabel(wert)} versteht keine Bilder und kann deshalb nicht als Bild-Modell dienen.` };
    }
  }
  return { ok: true };
}

export async function speichereAthletenWahl(userId: string, wahl: ModellWahl, updatedBy: string): Promise<void> {
  const werte = {
    chatModel: wahl.chat ?? null,
    bildModel: wahl.bild ?? null,
    planModel: wahl.plan ?? null,
    proaktivModel: wahl.proaktiv ?? null,
    internModel: wahl.intern ?? null,
  };
  await db
    .insert(userModelSettings)
    .values({ userId, ...werte, updatedBy, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: userModelSettings.userId,
      set: { ...werte, updatedBy, updatedAt: new Date() },
    });
  leereWahlCache();
}

export async function speichereGlobaleWahl(wahl: ModellWahl, updatedBy: string): Promise<void> {
  const rein: Record<string, string> = {};
  for (const feld of MODELL_FELDER) {
    const wert = wahl[feld];
    if (typeof wert === "string" && wert) rein[feld] = wert;
  }
  await db
    .insert(engineSettings)
    .values({ id: MODELL_SETTINGS_ID, settings: rein as never, updatedBy, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: engineSettings.id,
      set: { settings: rein as never, updatedBy, updatedAt: new Date() },
    });
  leereWahlCache();
}

/**
 * Notausgang: alle Athleten UND die globale Vorgabe zurueck auf den Code.
 *
 * Der Auftrag nennt das "Kill-Switch". Er loescht bewusst BEIDE Ebenen — ein
 * Notausgang, der die globale Vorgabe stehen laesst, waere keiner: sie greift
 * fuer jeden Athleten ohne eigenen Wert und damit fuer die Mehrheit.
 */
export async function setzeAlleZurueck(): Promise<{ athleten: number }> {
  const geloescht = await db.delete(userModelSettings).returning({ userId: userModelSettings.userId });
  await db.delete(engineSettings).where(eq(engineSettings.id, MODELL_SETTINGS_ID));
  leereWahlCache();
  return { athleten: geloescht.length };
}

/** Alle hinterlegten Athleten-Werte — fuer die Uebersicht auf /admin. */
export async function alleAthletenWahlen(): Promise<Map<string, ModellWahl>> {
  const raus = new Map<string, ModellWahl>();
  try {
    for (const row of await db.select().from(userModelSettings)) {
      // Alle FUENF Felder — intern fehlte hier lange (die Uebersicht zeigte
      // einen intern-Override schlicht nicht an), plan kam mit Phase 1 dazu.
      raus.set(
        row.userId,
        saeubere({ chat: row.chatModel, bild: row.bildModel, plan: row.planModel, proaktiv: row.proaktivModel, intern: row.internModel }),
      );
    }
  } catch {
    /* leere Uebersicht statt Absturz */
  }
  return raus;
}

/**
 * Routing MIT der Modellwahl des Athleten — der Weg, den Aufrufer nehmen.
 *
 * WARUM NICHT `route()` SELBST ASYNCHRON: route() ist eine reine Funktion und
 * wird an sechs Stellen aufgerufen, teils in engen Schleifen. Sie asynchron zu
 * machen hiesse, jede dieser Stellen anzufassen und in jeder eine
 * Datenbankabfrage zu haben. Die Trennung hier laesst route() pruefbar bleiben
 * (die Tests dazu brauchen keine Datenbank) und legt das Laden an die eine
 * Stelle, an der es hingehoert.
 *
 * `fremdErlaubt` muss der Aufrufer setzen — siehe modellErlaubt(). Ohne diese
 * Zusage bekommt er garantiert ein Anthropic-Modell.
 */
export async function routeFuerAthlet(
  userId: string | undefined,
  aufgabe: TaskTyp,
  budget?: BudgetLage,
  opts: { fremdErlaubt?: boolean } = {},
): Promise<Routing> {
  const { wahl, herkunft } = await loeseWahlAuf(userId);
  // ── GESAMTGRENZE DER INSTALLATION ────────────────────────────────────────
  //
  // Liegt die Installation als Ganzes ueber der Grenze, wird derselbe Hebel
  // gezogen wie bei einem einzelnen Athleten am Limit: kein Sonnet, kurze
  // Antworten. Bewusst KEINE eigene Sonderbehandlung — der Weg ist erprobt,
  // und zwei Mechanismen, die dasselbe tun, laufen frueher oder spaeter
  // auseinander.
  //
  // Und bewusst KEIN harter Stopp: der traefe genau die Athleten, die nichts
  // dafuer koennen. Wer wirklich abschalten will, sperrt die Registrierung und
  // setzt COACH_GESAMT_BUDGET_USD.
  // Befreite Konten (athlete_profiles.ohne_budgetlimit) sind auch hiervon
  // ausgenommen. Das ist eine bewusste Betreiber-Entscheidung mit einer
  // Konsequenz, die dazugehoert: die Gesamtgrenze schuetzt dann nur noch die
  // NICHT befreiten Konten. Bei vier Konten, von denen drei befreit sind, ist
  // sie faktisch aufgehoben — der Schutz gegen ein Weglaufen bleibt allein die
  // athletenbezogene Notbremse, und die ist fuer diese drei ebenfalls aus.
  const gedeckelt =
    (await gesamtbudgetUeberschritten()) && !(userId ? await istOhneLimit(userId) : false)
      ? { ...(budget ?? NEUTRALE_BUDGETLAGE), sonnetGesperrt: true, kurzfassen: true }
      : budget;
  return route(aufgabe, gedeckelt, { ...opts, wahl, wahlHerkunft: herkunft });
}
