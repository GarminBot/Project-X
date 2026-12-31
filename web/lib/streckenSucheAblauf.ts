// Streckensuche: anstossen, reservieren, suchen, speichern, melden
// (AUFTRAG-STRECKE-UND-HOEHENMETER.md, Phase 2). Der Kern ohne Datenbank ist
// lib/streckenSuche.ts.
//
// ── WIE SIE AUSGELOEST WIRD (Entscheid b vom 23.09.2026) ────────────────────
// Nach jedem Anlegen eines Wettkampfs (Chat-Werkzeug, Formular auf /plan,
// Einrichtung, Kalender-Abgleich) — und als Sicherheitsnetz im Athleten-Takt,
// fuer alles, was dabei durchfiel (auch den Bestand vor diesem Bau). Was im
// Hintergrund nachgeholt wird, laeuft nur tagsueber (nachholenErlaubt). Die
// Suche selbst laeuft ueber eine eigene interne Route mit eigenem
// Zeitbudget: sie dauert 10–30 s, und weder der Chat noch die Formular-
// Aktion noch der Takt sollen darauf warten.
//
// ── WER WAS ERFAEHRT ───────────────────────────────────────────────────────
// Ein automatischer Lauf meldet sein Ergebnis per Telegram, sonst nur im Chat
// — bewusst ohne Mail (Vorschlag 2, bestaetigt). Ein Lauf auf Zuruf meldet
// nichts: dort antwortet der Coach im selben Gespraech.

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import type { WettkampfEckdaten } from "@/db/schema";
import { internerAuthHeader } from "./internalAuth";
import { beansprucheStreckensuche, getAthleteProfile, getRaces, setRaceCourse, setRaceEckdaten } from "./repo";
import { imGespraech } from "./planProtokoll";
import { imAnforderungsfenster } from "./streckenAnforderung";
import { streckensucheAngebracht, sucheStrecke, type SuchAbhaengigkeiten, type SuchErgebnis, type SuchRennen } from "./streckenSuche";
import { nachholenErlaubt } from "./streckenSucheFristen";
import { currentTimeIn, todayIsoIn, zeitzoneOderZurich } from "./time";

/** Die Such-Abhaengigkeiten des Kerns plus der Anstoss der Neuplanung (nur fuer Tests). */
export type AblaufAbhaengigkeiten = SuchAbhaengigkeiten & {
  anstoss?: (userId: string, grund: string) => void | Promise<void>;
};

export type StreckenAntwort = {
  ok: boolean;
  ergebnis: SuchErgebnis["ergebnis"] | "laeuft_schon" | "nicht_gefunden" | "schon_da" | "nicht_angebracht";
  text: string;
};

const zahl = (n: number) => n.toLocaleString("de-CH", { maximumFractionDigits: 1 });

function eckdatenText(e: WettkampfEckdaten | null | undefined): string {
  if (!e) return "";
  return [
    e.distanzKm != null ? `${zahl(e.distanzKm)} km` : null,
    e.hmAuf != null ? `${zahl(e.hmAuf)} Hm auf` : null,
    e.hmAb != null ? `${zahl(e.hmAb)} Hm ab` : null,
    e.hoechsterPunktM != null ? `höchster Punkt ${zahl(e.hoechsterPunktM)} m` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

/** Was der Athlet (oder der Coach im Gespraech) liest. Erste Person, wie ueberall. */
export function streckenText(name: string, e: SuchErgebnis): string {
  const eck = eckdatenText(e.eckdaten);
  switch (e.ergebnis) {
    case "gespeichert": {
      const p = e.profil!;
      const datei = `${zahl(Math.round(p.distanzM / 100) / 10)} km${p.hatHoehen && p.hmAuf != null ? `, ${zahl(p.hmAuf)} Hm auf` : " (ohne Höhendaten)"}`;
      const weniger =
        e.eckdaten?.hmAuf != null && p.hmAuf != null && p.hmAuf < e.eckdaten.hmAuf
          ? " Aus der Datei gerechnet sind es etwas weniger Höhenmeter als offiziell — sie zählt kleine Wellen bewusst nicht mit."
          : "";
      return (
        `Ich habe die Strecke für «${name}» gefunden und hinterlegt: ${datei}${eck ? ` (offiziell ${eck})` : ""}. ` +
        `${e.hinweis}${weniger} Damit plane ich Verpflegung und Tempo je Abschnitt.`
      );
    }
    case "nur_eckdaten":
      return (
        `Für «${name}» habe ich keine Streckendatei gefunden, die ich prüfen kann — nur die Eckdaten des Veranstalters${eck ? `: ${eck}` : ""}. ` +
        "Die habe ich hinterlegt. Hast du die GPX-Datei, lade sie unter «Plan» hoch oder schick sie mir."
      );
    case "unpassend":
      return (
        `Für «${name}» habe ich eine Streckendatei gefunden, aber sie passt nicht: ${e.hinweis} Die habe ich nicht übernommen.` +
        `${eck ? ` Die Eckdaten (${eck}) habe ich hinterlegt.` : ""} Schick mir die richtige Datei oder den Link dazu.`
      );
    case "ungeprueft":
      return `Für «${name}» habe ich eine Streckendatei gefunden, kann sie aber nicht prüfen: ${e.hinweis} Sag mir Distanz und Höhenmeter, dann übernehme ich sie.`;
    case "nichts":
      return `Für «${name}» habe ich keine offizielle Streckenseite gefunden (${e.hinweis}) Schick mir den Link zur Strecke oder die GPX-Datei.`;
    case "fehler":
      return `Die Streckensuche für «${name}» hat technisch nicht geklappt (${e.hinweis}) Ich versuche es später nochmals.`;
  }
}

/**
 * Suchen und das Ergebnis ablegen — fuer EIN Rennen.
 *
 * @param opts.zuruf Der Athlet hat ausdruecklich gefragt (manage_races
 *                   'strecke_suchen'): dann auch fuer C-Rennen und ein zweites
 *                   Mal, und ohne Meldung — der Coach antwortet selbst.
 * @param opts.url   Die Seite, die der Athlet genannt hat.
 */
export async function sucheUndSpeichere(
  userId: string,
  raceId: string,
  opts: { zuruf?: boolean; url?: string | null } = {},
  d: AblaufAbhaengigkeiten = {},
): Promise<StreckenAntwort> {
  const rennen = (await getRaces(userId)).find((r) => r.id === raceId);
  if (!rennen) return { ok: false, ergebnis: "nicht_gefunden", text: "Kein Wettkampf mit dieser id gefunden." };
  // Eine hinterlegte Strecke hat der Athlet selbst ausgesucht (Upload,
  // Telegram) oder eine fruehere Suche geprueft — sie wird nicht ersetzt.
  if (rennen.course) {
    return {
      ok: false,
      ergebnis: "schon_da",
      text: `Für «${rennen.name}» ist schon eine Strecke hinterlegt. Soll eine andere her, zuerst mit clear_course entfernen.`,
    };
  }
  if (!opts.zuruf) {
    const profil = await getAthleteProfile(userId);
    const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
    if (!streckensucheAngebracht(rennen as SuchRennen, heute)) return { ok: false, ergebnis: "nicht_angebracht", text: "" };
  }
  if (!(await beansprucheStreckensuche(userId, raceId, Boolean(opts.zuruf)))) {
    return { ok: false, ergebnis: "laeuft_schon", text: `Die Suche nach der Strecke für «${rennen.name}» läuft bereits.` };
  }

  let e: SuchErgebnis;
  try {
    e = await sucheStrecke(userId, rennen as SuchRennen, { url: opts.url ?? null }, d);
  } catch (err) {
    console.error(`[strecke] Suche fuer ${raceId} abgebrochen:`, err);
    e = { ergebnis: "fehler", hinweis: err instanceof Error ? err.message.slice(0, 200) : "unbekannter Fehler", eckdaten: null, profil: null, protokoll: [] };
  }
  console.log(`[strecke] ${userId}/${raceId} «${rennen.name}»: ${e.ergebnis} — ${e.protokoll.join(" | ")}`);

  // Frisch lesen: waehrend der 10–30 s kann der Athlet selbst eine Datei
  // hochgeladen haben. Die gewinnt.
  const jetzt = (await getRaces(userId, { mitAbgesagten: true })).find((r) => r.id === raceId);
  const dateiNeu = Boolean(e.profil && !jetzt?.course);
  if (dateiNeu) await setRaceCourse(userId, raceId, e.profil!);
  // Neue belegte Zahlen ersetzen die alten; ohne neue bleiben die alten
  // stehen (auch die, die der Athlet genannt hat).
  const { suche: _alterStand, ...bisher } = jetzt?.eckdaten ?? {};
  void _alterStand;
  const eckdaten: WettkampfEckdaten = {
    ...(e.eckdaten ?? bisher),
    suche: { am: new Date().toISOString(), ergebnis: e.ergebnis, hinweis: e.hinweis },
  };
  await setRaceEckdaten(userId, raceId, eckdaten);
  try {
    revalidatePath("/plan");
  } catch {
    // Ausserhalb einer Anfrage (Skript, Test) gibt es nichts aufzufrischen.
  }

  // Phase 3: eine neue Datei oder geaenderte Zahlen aendern, was die Strecke
  // verlangt — im Fenster plant der Coach darauf neu.
  const neuGeplant =
    dateiNeu || eckdatenGeaendert(bisher, eckdaten)
      ? await imGespraech(() =>
          planeNachStreckeNeu(userId, raceId, { grund: dateiNeu ? "Streckenprofil hinterlegt" : "Eckdaten der Strecke hinterlegt", anstoss: d.anstoss }),
        )
      : false;

  const text = streckenText(rennen.name, e) + (neuGeplant ? " Den Trainingsplan richte ich im Hintergrund darauf aus." : "");
  if (!opts.zuruf && e.ergebnis !== "fehler") {
    // Erst hier geladen, nicht oben importiert: athletenMeldung zieht ueber
    // telegram → chatbot die Werkzeugliste (coachTools) nach, und diese Datei
    // wird von raceTool und calendar/sync importiert. Statisch geschlossen
    // war das ein Kreis — wer settingsTool, planTool oder raceTool als erstes
    // lud, bekam "Cannot access 'SETTINGS_TOOL' before initialization"
    // (tests/werkzeugImportKreis.test.mjs). Dasselbe Muster wie in
    // quellenAusfall.ts und uhr/pushAufgegeben.ts.
    const { meldeAthleten } = await import("./athletenMeldung");
    // Einmal je Rennen und Ergebnis — ein zweiter Lauf mit demselben Ausgang
    // (etwa nach clear_course) meldet nicht dasselbe noch einmal.
    await meldeAthleten(userId, { kind: "strecke", dedupKey: `${raceId}:${e.ergebnis}`, text }).catch((err) =>
      console.error(`[strecke] Meldung fuer ${raceId} fehlgeschlagen:`, err),
    );
  }
  return { ok: e.ergebnis === "gespeichert" || e.ergebnis === "nur_eckdaten", ergebnis: e.ergebnis, text };
}

/** Haben sich die ZAHLEN geaendert? Suchvermerk, Stand und Seite zaehlen nicht. */
export function eckdatenGeaendert(alt: WettkampfEckdaten | null | undefined, neu: WettkampfEckdaten | null | undefined): boolean {
  const felder = ["distanzKm", "hmAuf", "hmAb", "hoechsterPunktM"] as const;
  return felder.some((f) => (alt?.[f] ?? null) !== (neu?.[f] ?? null));
}

/**
 * Phase 3 (AUFTRAG-STRECKE-UND-HOEHENMETER.md): Kommt fuer ein Rennen im
 * Anforderungsfenster (A/B, Strecken-Sportart, hoechstens 16 Wochen) eine
 * Strecke oder neue Eckdaten dazu, plant der Coach neu. Sonst wirkte eine
 * gefundene Strecke erst beim naechsten regulaeren Lauf — bei einem Rennen
 * in drei Wochen zu spaet.
 *
 * NUR BEI EINER ECHTEN AENDERUNG: ein voller Neuaufbau kostet 0.12 bis 0.19
 * USD (tests/ausloeserOhneAenderung.test.mjs). Ob sich etwas geaendert hat,
 * entscheidet der Aufrufer — nur er kennt den alten Stand. Hier wird nur
 * geprueft, ob das Rennen im Fenster liegt.
 *
 * @param d.anstoss Nur fuer Tests. Sonst deferPlanRegeneration — erst hier
 *                  geladen, denn lib/plan.ts importiert ueber den Kalender
 *                  diese Datei (derselbe Grund wie bei athletenMeldung oben).
 * @returns ob angestossen wurde (fuer den Satz an den Athleten).
 */
export async function planeNachStreckeNeu(
  userId: string,
  raceId: string,
  d: { grund?: string; anstoss?: (userId: string, grund: string) => void | Promise<void> } = {},
): Promise<boolean> {
  const [profil, rennen] = await Promise.all([getAthleteProfile(userId), getRaces(userId)]);
  const r = rennen.find((x) => x.id === raceId);
  if (!r) return false;
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  if (!imAnforderungsfenster(r, heute, profil.sport)) return false;
  const grund = d.grund ?? "Streckenprofil hinterlegt";
  try {
    if (d.anstoss) await d.anstoss(userId, grund);
    else (await import("./plan")).deferPlanRegeneration(userId, grund, true);
  } catch (err) {
    // Der Anstoss darf das Speichern der Strecke nie mitreissen — die
    // Planpflege holt es beim naechsten regulaeren Lauf nach.
    console.error(`[strecke] Neuplanung fuer ${raceId} nicht angestossen:`, err);
    return false;
  }
  return true;
}

/** Dieselbe Adresse wie dispatchInternal in lib/plan.ts. */
function appUrl(): string {
  return process.env.APP_URL ?? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
}

/**
 * Die Suche fuer ein Rennen anstossen, ohne auf sie zu warten.
 *
 * Ueber die interne Route statt direkt im after(): die Suche braucht bis zu
 * zweieinhalb Minuten, und das Zeitbudget der ausloesenden Anfrage (Formular,
 * Takt) ist dafuer nicht gebaut. Ob sie ueberhaupt laeuft, entscheidet die
 * Route selbst — mit der Reservierung, also auch bei doppeltem Anstoss nur
 * einmal.
 */
export function stosseStreckensucheAn(userId: string, raceId: string): void {
  try {
    after(async () => {
      await fetch(`${appUrl()}/api/internal/strecke-suchen`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...internerAuthHeader() },
        body: JSON.stringify({ userId, raceId }),
        cache: "no-store",
        // Die Route arbeitet weiter, auch wenn hier niemand mehr zuhoert.
        signal: AbortSignal.timeout(10_000),
      }).catch((err) => console.warn(`[strecke] Anstoss fuer ${raceId} (erwarteter Abbruch nach 10 s?):`, err instanceof Error ? err.message : err));
    });
  } catch (err) {
    // Ausserhalb einer Anfrage gibt es kein after() — dann faengt der
    // Athleten-Takt das Rennen spaeter auf.
    console.warn(`[strecke] Kein Anstoss fuer ${raceId} moeglich:`, err instanceof Error ? err.message : err);
  }
}

/**
 * Das Sicherheitsnetz im Athleten-Takt (und nach dem Kalender-Abgleich):
 * jedes Rennen, das eine Suche braucht und keine hatte, bekommt eine —
 * hoechstens zwei je Takt, und nur tagsueber (nachholenErlaubt). Deckt auch
 * den Bestand vor diesem Bau ab (fuenf Rennen am 23.09.).
 *
 * @param opts.stunde Die Stunde in der Ortszeit des Athleten — nur fuer
 *                    Tests; sonst die aktuelle.
 */
export async function stosseOffeneStreckensuchenAn(userId: string, opts: { stunde?: number } = {}): Promise<number> {
  const profil = await getAthleteProfile(userId);
  const zone = zeitzoneOderZurich(profil.timezone);
  if (!nachholenErlaubt(opts.stunde ?? currentTimeIn(zone).hour)) return 0;
  const heute = todayIsoIn(zone);
  const offen = (await getRaces(userId)).filter((r) => streckensucheAngebracht(r as SuchRennen, heute)).slice(0, 2);
  for (const r of offen) stosseStreckensucheAn(userId, r.id);
  return offen.length;
}
