"use server";

// Server-Aktionen der Einrichtung (/einrichten).
//
// Die meisten Angaben (Sportart, Level, Ziel, Stunden, Charakter, ...) gehen
// NICHT ueber diese Datei, sondern ueber denselben Weg wie auf /profil:
// patchProfil in lib/actions.ts mit seiner Erlaubnisliste. Hier steht nur,
// was die Einrichtung als ABLAUF braucht (Fortschritt merken, Abschluss) und
// was auf /profil keinen Einzelfeld-Weg hat: Koerperdaten, ein Wettkampf, das
// Wochenraster. Alle drei schreiben ueber die bestehenden Funktionen in
// lib/repo.ts und lib/skeleton.ts — keine zweite Wahrheit.

import { revalidatePath } from "next/cache";
import { requireUser } from "./auth";
import { DOKUMENT_REGEL, EINRICHTUNG_REGEL, MAX_NACHRICHT_ZEICHEN, pruefeUndZaehle, sperrText } from "./rateLimit";
import {
  addMemoryEntry,
  addRace,
  aendereAufnahme,
  aendereLeistungsschwellen,
  deleteMemoryEntry,
  deleteRace,
  getAthleteProfile,
  getRaces,
  MEMO_SOURCE,
  updateAthleteProfile,
} from "./repo";
import { extractTrainingHistoryFromDokument, type DokumentTeil } from "./trainingHistory";
import { arztText, vorschlagsText, QUELLE_ARZT, QUELLE_VORSCHLAG } from "./dokumentWerte";
import { deferPlanRegeneration } from "./plan";
import { stosseStreckensucheAn } from "./streckenSucheAblauf";
import { verarbeiteGesundheit, zerlegeFreitext, type GesundheitErgebnis } from "./einrichtenGesundheit";
import { uebernimmWochenstruktur } from "./wochenstrukturText";
import { sendeWillkommen, type WillkommenErgebnis } from "./einrichtenAbschluss";
import { mergeSkelett } from "./skeleton";
import { istSport, SPORTS } from "./framework";
import { fehltFuerPlan, mitAntworten, torText, type AufnahmeAntworten } from "./aufnahme";
import { leseGroessen, leseZeitWahl, uebungenAusText, uebungenWeg, uebungsRegeln, zeitRegel, ZEIT_REGEL, type ZeitWahl } from "./aufnahmeFormular";
import { istReplyLength } from "./coachStil";
import { istEssenHinweise } from "./essensvorschlag";
import { normalisiereRegeln } from "./festeRegeln";
import { mitGeraet } from "./messbar";
import { todayIsoIn, todayIsoZurich, zeitzoneOderZurich } from "./time";
import { speichereKoerperdaten, type KoerperEingabe } from "./koerperdaten";
import {
  istSchrittId,
  naechsterSchritt,
  neuerStand,
  pruefeWettkampfEingabe,
  schrittErledigt,
  skelettPatchAusRaster,
  TAGE,
  type RasterTag,
  type SchrittId,
  type WettkampfEingabe,
} from "./einrichten";
import { erfahrungsStand } from "./einrichtenWeiter";

/**
 * Merkt, dass ein Schritt abgeschlossen ist, und sagt, welcher als Naechstes
 * kommt. Nur Fortschritt, nie Rueckschritt (siehe neuerStand).
 */
export async function merkeSchritt(id: string): Promise<{ ok: boolean; naechster: SchrittId; text?: string }> {
  const user = await requireUser();
  if (!istSchrittId(id)) return { ok: false, naechster: naechsterSchritt(null), text: "Unbekannter Schritt." };

  const profil = await getAthleteProfile(user.sub);
  // Nach dem Abschluss gibt es hier nichts mehr zu merken — die Seite leitet
  // ohnehin aufs Dashboard. Ein spaeter Aufruf (offener Tab) darf den Stand
  // nicht anfassen.
  if (profil.coachIntroCompleted) return { ok: true, naechster: naechsterSchritt(id) };

  const stand = neuerStand(profil.setupSchritt, id);
  if (stand !== profil.setupSchritt) {
    await updateAthleteProfile(user.sub, { setupSchritt: stand });
  }
  return { ok: true, naechster: naechsterSchritt(id) };
}

/** Schritt 2 — Koerperdaten. Leere Felder werden weggelassen, nicht als 0 gespeichert. */
export async function speichereKoerper(e: KoerperEingabe): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  const r = await speichereKoerperdaten(user.sub, {
    birthDate: e.birthDate || null,
    weightKg: e.weightKg ?? null,
    heightCm: e.heightCm ?? null,
    sex: e.sex ?? null,
    keinGeschlecht: e.keinGeschlecht === true,
  });
  return r.ok ? { ok: true } : { ok: false, text: r.text };
}

/** Schritt 5 — ein Wettkampf mit Datum und Prioritaet. */
export async function speichereWettkampf(
  e: WettkampfEingabe & { sport?: string },
): Promise<{ ok: true; id: string } | { ok: false; text: string }> {
  const user = await requireUser();
  const profil = await getAthleteProfile(user.sub);
  const heute = todayIsoIn(zeitzoneOderZurich(profil.timezone));
  const p = pruefeWettkampfEingabe(e, heute);
  if (!p.ok) return p;

  // Sportart nur, wenn sie zum Athleten gehoert — wie beim Formular auf
  // /plan: der Wettkampf einer Zweitsportart ist erlaubt, eine fremde nicht.
  const erlaubt = [profil.sport, ...profil.secondarySports];
  const sport = istSport(e.sport) && erlaubt.includes(e.sport) ? e.sport : profil.sport;

  // Doppelte vermeiden: derselbe Name am selben Tag ist derselbe Wettkampf.
  const vorhanden = await getRaces(user.sub);
  const doppelt = vorhanden.find((r) => r.date === p.wert.date && r.name.trim().toLowerCase() === p.wert.name.toLowerCase());
  if (doppelt) return { ok: true, id: doppelt.id };

  const id = await addRace(user.sub, { ...p.wert, sport, kind: "wettkampf" });
  // Die Strecke gleich suchen (Entscheid b, AUFTRAG-STRECKE-UND-HOEHENMETER.md);
  // ob es angebracht ist, entscheidet die Route.
  stosseStreckensucheAn(user.sub, id);
  return { ok: true, id };
}

export async function loescheWettkampf(id: string): Promise<{ ok: boolean }> {
  const user = await requireUser();
  const ok = await deleteRace(user.sub, id);
  return { ok };
}

/**
 * Schritt 6 — das Wochenraster (Ruhetage und feste Termine) ins Skelett.
 * Merge, nicht Ersatz: was der Coach spaeter im Gespraech als Rolle setzt,
 * ueberlebt ein erneutes Speichern des Rasters.
 */
export async function speichereSkelett(raster: RasterTag[], zeiten?: ZeitWahl): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  if (!Array.isArray(raster) || raster.length > TAGE.length) return { ok: false, text: "Ungültiges Raster." };
  const sauber: RasterTag[] = raster
    .filter((r) => r && TAGE.includes(r.tag) && ["frei", "ruhe", "fix"].includes(r.art))
    .map((r) => ({ tag: r.tag, art: r.art, ...(typeof r.hinweis === "string" && r.hinweis.trim() ? { hinweis: r.hinweis.trim().slice(0, 120) } : {}) }));

  const profil = await getAthleteProfile(user.sub);
  const { patch, entfernen, wortlaut } = skelettPatchAusRaster(sauber, profil.trainingSkeleton);
  // Die Tageszeit als feste Regel (lib/aufnahmeFormular.ts). Fehlt sie im Aufruf, bleibt die alte.
  const wahl = leseZeitWahl(zeiten);
  const zeit = wahl ? zeitRegel(wahl, sauber) : null;
  const alteZeit = (profil.trainingSkeleton?.festeRegeln ?? []).some((r) => r.id === ZEIT_REGEL);
  if (patch.length === 0 && entfernen.length === 0 && !zeit && !(wahl && alteZeit)) return { ok: true };

  const neu = mergeSkelett(profil.trainingSkeleton, patch, entfernen, {
    quelle: "profil",
    wortlaut,
    ...(zeit ? { festeRegeln: normalisiereRegeln([{ ...zeit, am: todayIsoIn(profil.timezone) }]) } : {}),
    ...(wahl && !zeit ? { festeRegelnAufheben: [ZEIT_REGEL] } : {}),
  });
  await updateAthleteProfile(user.sub, { trainingSkeleton: neu });
  return { ok: true };
}

// ── DIE PFLICHTFELDER (lib/aufnahme.ts) ──────────────────────────────────────

/**
 * Antworten auf die Pflichtfragen: Rolle der Zweitsportart, Trainer, Beschwerden ja oder nein, Umfang,
 * bestaetigte Vorlieben. Nur ja, nein und Zahlen (mitAntworten); was genau war, steht im Freitext von
 * Schritt 8 und geht dessen Weg. Hier wird nichts ins Protokoll geschrieben.
 */
export async function speichereAufnahme(antworten: AufnahmeAntworten): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  // Auch eine Sportart ohne eigenes Profil: der Coach kann «Rudern» schon eingetragen haben.
  const sportarten = [...SPORTS.map((s) => s.id), ...(await getAthleteProfile(user.sub)).secondarySports];
  let lesbar = false;
  await aendereAufnahme(user.sub, (alt) => {
    const neu = mitAntworten(alt, antworten ?? {}, sportarten, todayIsoZurich());
    lesbar = neu != null;
    return neu;
  });
  return lesbar ? { ok: true } : { ok: false, text: "Das konnte ich nicht lesen. Bitte nochmal." };
}

/** Was sein Geraet in dieser Sportart zeigt (lib/messbar.ts). Eine leere Wahl nimmt die Angabe zurueck. */
export async function speichereGeraet(sport: "rad" | "lauf", groessen: string[]): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  if (sport !== "rad" && sport !== "lauf") return { ok: false, text: "Unbekannte Sportart." };
  const misst = leseGroessen(sport, groessen);
  await aendereLeistungsschwellen(user.sub, (alt) => {
    const andere = (alt?.geraete ?? []).filter((g) => !(g.sport === sport && !g.name && !g.ort));
    return { ...alt, geraete: misst.length > 0 ? mitGeraet(andere, { sport, misst, seit: todayIsoZurich() }) : andere };
  });
  return { ok: true };
}

/** Uebungen, die er nicht macht, als feste Regeln: die Planung laesst sie weg, der Code prueft es. */
export async function speichereUebungen(text: string): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  const neu = uebungenAusText(text);
  const profil = await getAthleteProfile(user.sub);
  const weg = uebungenWeg(profil.trainingSkeleton?.festeRegeln, neu);
  if (neu.length === 0 && weg.length === 0) return { ok: true };
  const am = todayIsoIn(profil.timezone);
  await updateAthleteProfile(user.sub, {
    trainingSkeleton: mergeSkelett(profil.trainingSkeleton, [], [], {
      quelle: "profil",
      festeRegeln: normalisiereRegeln(uebungsRegeln(neu).map((r) => ({ ...r, am }))),
      festeRegelnAufheben: weg,
    }),
  });
  return { ok: true };
}

/** Laenge, Essen und Trinkmengen in einem Zug; damit sind die Vorlieben bestaetigt. */
export async function speichereVorlieben(e: { laenge: string; essen: string; ohneTrinkmengen: boolean }): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  if (!istReplyLength(e.laenge) || !istEssenHinweise(e.essen)) return { ok: false, text: "Unbekannte Auswahl." };
  const profil = await getAthleteProfile(user.sub);
  const andere = (profil.textVorlieben ?? []).filter((v) => v !== "trinkmengen");
  await updateAthleteProfile(user.sub, {
    replyLength: e.laenge,
    essenHinweise: e.essen,
    textVorlieben: e.ohneTrinkmengen === true ? [...andere, "trinkmengen"] : andere,
  });
  return speichereAufnahme({ vorliebenBestaetigt: true });
}

// ── SCHRITT 8: GESUNDHEIT UND SONSTIGES ──────────────────────────────────────

/**
 * Speichert den Freitext zuerst roh, zerlegt ihn dann in Eintraege
 * (lib/einrichtenGesundheit.ts). Laeuft inline — der Athlet sieht "Ich lese
 * das gerade"; scheitert die Zerlegung, bleibt der rohe Eintrag und es geht
 * trotzdem weiter.
 */
export async function speichereGesundheit(text: string): Promise<({ ok: true } & GesundheitErgebnis) | { ok: false; text: string }> {
  const user = await requireUser();
  // Bis zum 15.09.2026 ging der Freitext ohne Laengendeckel und ohne Zaehler
  // ans Modell — der einzige Modellweg ohne beides. Dieselbe Grenze wie eine
  // Chat-Nachricht; wer mehr schreibt, bekommt es gesagt statt still gekuerzt.
  if (text.length > MAX_NACHRICHT_ZEICHEN) {
    return { ok: false, text: `Das ist zu lang (max. ${MAX_NACHRICHT_ZEICHEN} Zeichen). Kürz es etwas — den Rest kannst du dem Coach später erzählen.` };
  }
  const drossel = await pruefeUndZaehle("einrichtung", user.sub, EINRICHTUNG_REGEL);
  if (!drossel.erlaubt) return { ok: false, text: sperrText(drossel.sperreSekunden) };
  try {
    // Feste Wochenstruktur aus demselben Text ins Skelett — parallel zur
    // Zerlegung, damit der Schritt nicht laenger dauert. Ohne das blieb
    // "Di-Do keine Doppeleinheiten, morgens nie" ein Satz im Gedaechtnis, den
    // die erste Planung uebersehen konnte (lib/wochenstrukturText.ts).
    const [r] = await Promise.all([
      verarbeiteGesundheit(text, {
        speichere: (content, source) => addMemoryEntry(user.sub, content, source),
        loesche: (id) => deleteMemoryEntry(user.sub, id),
        zerlege: (t) => zerlegeFreitext(user.sub, t),
        profil: async () => {
          const p = await getAthleteProfile(user.sub);
          return { methodologyPreference: p.methodologyPreference, constraints: p.constraints };
        },
        patchProfil: async (patch) => {
          await updateAthleteProfile(user.sub, patch);
        },
      }),
      uebernimmWochenstruktur(user.sub, text, {
        lese: async () => (await getAthleteProfile(user.sub)).trainingSkeleton ?? null,
        schreibe: async (s) => {
          await updateAthleteProfile(user.sub, { trainingSkeleton: s });
        },
      }),
    ]);
    revalidatePath("/profil");
    return { ok: true, ...r };
  } catch (err) {
    console.error(`speichereGesundheit(${user.sub}):`, err);
    return { ok: false, text: "Speichern fehlgeschlagen. Bitte nochmal." };
  }
}

/** Einen Gedaechtnis-Eintrag entfernen — Schritt 8 und die Zusammenfassung. */
export async function loescheEintrag(id: string): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  try {
    await deleteMemoryEntry(user.sub, id);
    revalidatePath("/profil");
    return { ok: true };
  } catch (err) {
    console.error(`loescheEintrag(${user.sub}):`, err);
    return { ok: false, text: "Löschen fehlgeschlagen." };
  }
}

// ── SCHRITT 9: BESTEHENDER PLAN ──────────────────────────────────────────────

/** 4 MB — dieselbe Grenze wie die Anhaenge im Chat (app/api/coach/route.ts). */
const MAX_DOKUMENT_BYTES = 4 * 1024 * 1024;

const FREMDPLAN_MEMO = (quelle: string) =>
  `Trainiert nach einem mitgebrachten Plan (${quelle}) — Uebergang SANFT gestalten: zunaechst unveraendert weiterfuehren, Anpassungen nur schrittweise und begruendet.`;

/**
 * Nimmt einen mitgebrachten Plan als PDF oder Foto entgegen — derselbe Weg
 * wie im Chat: auswerten, als Gedaechtnis-Eintrag "pdf:<name>" ablegen, dazu
 * aerztliche Einschraenkungen und Testwerte wie dort. Die Fremdplan-Regel in
 * lib/phasePlan.ts greift dann bei der Planerstellung.
 *
 * Laeuft INLINE (die Seite traegt maxDuration 300): ein Plan, den der Athlet
 * gerade hochgeladen hat, ist der Inhalt seines Schritts — ein stiller
 * Hintergrundlauf, dessen Ausgang niemand sieht, waere hier der schlimmste
 * Fall (siehe die Begruendung in lib/trainingHistory.ts, notwendig: true).
 */
export async function ladePlanHoch(e: {
  name: string;
  mediaType: string;
  base64: string;
}): Promise<{ ok: true; zeichen: number; id: string | null; hinweis: string | null } | { ok: false; text: string }> {
  const user = await requireUser();
  const name = (e.name || "Plan").trim().slice(0, 120);
  if ((e.base64.length * 3) / 4 > MAX_DOKUMENT_BYTES) return { ok: false, text: `${name} ist zu gross (max. 4 MB).` };
  // Derselbe Zaehler wie die drei anderen PDF-Wege (Web-Anhang, Telegram,
  // /profil): die Auswertung ist der teuerste Einzelaufruf nach dem Plan
  // (seit dem 20.12.2026 alle Seiten als Bilder an Mistral, bis 100'000
  // Tokens; davor OCR-Plugin plus Extraktion) — und dieser vierte Weg
  // lief bis zum 15.09.2026 ohne ihn.
  const drossel = await pruefeUndZaehle("dokument", user.sub, DOKUMENT_REGEL);
  if (!drossel.erlaubt) return { ok: false, text: sperrText(drossel.sperreSekunden) };
  let teil: DokumentTeil;
  if (e.mediaType === "application/pdf") teil = { art: "dokument", mediaType: "application/pdf", base64: e.base64 };
  else if (e.mediaType === "image/jpeg" || e.mediaType === "image/png" || e.mediaType === "image/webp")
    teil = { art: "bild", mediaType: e.mediaType, base64: e.base64 };
  else return { ok: false, text: `${name}: nur PDF oder Foto (JPEG, PNG, WebP).` };

  const result = await extractTrainingHistoryFromDokument(teil, user.sub);
  if (!result.ok) return { ok: false, text: `${name}: ${result.error}` };

  const id = await addMemoryEntry(user.sub, `${name}:\n${result.summary}`, `pdf:${name}`);
  const arzt = arztText(result.werte, name);
  if (arzt) await addMemoryEntry(user.sub, arzt, QUELLE_ARZT);
  const vorschlag = vorschlagsText(result.werte, name);
  if (vorschlag) await addMemoryEntry(user.sub, vorschlag, QUELLE_VORSCHLAG);
  // Das Memo, das im Chat manage_memory schrieb: der Plan wird weitergefuehrt,
  // nicht ersetzt. MEMO_SOURCE ersetzt eine Beinahe-Dublette statt zu stapeln.
  await addMemoryEntry(user.sub, FREMDPLAN_MEMO(name), MEMO_SOURCE);
  revalidatePath("/profil");
  return {
    ok: true,
    zeichen: result.summary.length,
    id,
    hinweis:
      [
        vorschlag ? "Testwerte habe ich mir notiert — der Coach übernimmt sie erst nach Rücksprache." : "",
        arzt ? "Die ärztliche Einschränkung gilt ab sofort." : "",
      ]
        .filter(Boolean)
        .join(" ") || null,
  };
}

/** Ein abgetippter oder eingefuegter Plan — ohne Modell, direkt ins Gedaechtnis. */
export async function speicherePlanText(text: string): Promise<{ ok: true; id: string | null } | { ok: false; text: string }> {
  const user = await requireUser();
  const t = text.trim();
  if (!t) return { ok: false, text: "Der Text ist leer." };
  try {
    const id = await addMemoryEntry(user.sub, `Mitgebrachter Plan (Text):\n${t.slice(0, 12_000)}`, "plan:text");
    await addMemoryEntry(user.sub, FREMDPLAN_MEMO("Text"), MEMO_SOURCE);
    revalidatePath("/profil");
    return { ok: true, id };
  } catch (err) {
    console.error(`speicherePlanText(${user.sub}):`, err);
    return { ok: false, text: "Speichern fehlgeschlagen. Bitte nochmal." };
  }
}

// ── SCHRITT 10: ABSCHLUSS ────────────────────────────────────────────────────

/**
 * "Los geht's": setzt coachIntroCompleted UND setup_completed_at in EINEM
 * Update, stoesst die Planung an und schreibt die Willkommensnachricht.
 *
 * Ein zweiter Aufruf (Doppelklick, zweiter Tab) ist harmlos: das Flag ist
 * dann schon gesetzt, die Nachricht ist ueber sent_notifications genau einmal
 * reserviert.
 */
export async function schliesseEinrichtungAb(): Promise<{ ok: boolean; text?: string; willkommen?: WillkommenErgebnis }> {
  const user = await requireUser();
  try {
    const profil = await getAthleteProfile(user.sub);
    if (!profil.coachIntroCompleted) {
      // Ohne Sportarten mit Rolle und ohne Zeit gibt es keinen Plan (lib/aufnahme.ts): lieber hier
      // sagen, was fehlt, als ein leeres /plan zeigen.
      if (fehltFuerPlan(profil).length > 0) return { ok: false, text: torText(profil) };
      await updateAthleteProfile(user.sub, {
        // Ab hier gelten die Pflichtfelder. Wer die Einrichtung vor ihnen abgeschlossen hat, hat die Marke nicht.
        aufnahme: { ...(profil.aufnahme ?? {}), ab: new Date().toISOString() },
        coachIntroCompleted: true,
        setupCompletedAt: new Date(),
        setupSchritt: "abschluss",
      });
      // Der bestehende Weg — deferPlanRegeneration prueft das Flag frisch und
      // sieht es jetzt gesetzt. Die Auto-Push-Einstellung der Uhr bleibt
      // massgeblich (kein forcePush): das hier ist kein ausdruecklicher
      // "jetzt auf die Uhr"-Moment.
      deferPlanRegeneration(user.sub, "Einrichtung abgeschlossen");
      // Das Ereignis, auf das die Werbung optimiert (lib/marketing/herkunftRepo.ts
      // sagt warum) — nur mit Einwilligung, wirft nie.
      const { vormerkeRueckmeldung } = await import("./marketing/herkunftRepo");
      await vormerkeRueckmeldung(user.sub, "einrichtung", null, new Date());
    }
    // Inline, mit eigener Frist: der Athlet landet auf dem Dashboard und
    // liest die Nachricht dort sofort — ein Hintergrundlauf haette sie erst
    // beim naechsten Neuladen gezeigt.
    const willkommen = await sendeWillkommen(user.sub, (user.name ?? "").trim().split(/\s+/)[0] ?? "");
    revalidatePath("/");
    revalidatePath("/plan");
    revalidatePath("/coach");
    revalidatePath("/profil");
    return { ok: true, willkommen };
  } catch (err) {
    console.error(`schliesseEinrichtungAb(${user.sub}):`, err);
    return { ok: false, text: "Der Abschluss hat nicht geklappt. Bitte nochmal." };
  }
}

/**
 * Schritt 4: der gespeicherte Stand, frisch aus der Datenbank. Die Seite gibt
 * ihn schon mit; diese Nachfrage beim Mount faengt den Fall, dass der Browser
 * die Seite aus seinem Verlauf wiederherstellt (Zurueck), mit den Angaben vom
 * ersten Besuch — dann stuende "Weiter" gesperrt vor einem gespeicherten Level.
 */
export async function leseErfahrungsStand(): Promise<ReturnType<typeof erfahrungsStand>> {
  const user = await requireUser();
  const p = await getAthleteProfile(user.sub);
  return erfahrungsStand({
    erledigt: schrittErledigt(p.setupSchritt, "erfahrung"),
    level: p.level,
    trainingAgeYears: p.trainingAgeYears,
    fundament: p.fundament,
  });
}
