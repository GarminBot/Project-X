"use server";

import { randomBytes, createHash } from "node:crypto";
import { androidAppLink, syncAppAndroidPairLink, syncAppPairLink, testflightLink } from "./syncAppLink";
import { appleHealthIngestUrl } from "./appleHealthAdresse";
import { publicAppUrl } from "./appUrl";
import { syncAppQrSvg } from "./syncAppQr";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { speichereSchwellenFormular } from "./schwellenFormular";
import { istAdmin, requireExistingUser, requireUser } from "./auth";
import { loeseCoachStyle, loeseReplyLength, loeseTrainingApproach, laengeFuerStil } from "./coachStil";
import { istEssenHinweise } from "./essensvorschlag";
import { merkeTextVorliebe } from "./laengenWunsch";
import { normalisiereVorlieben } from "./textVorlieben";
import { istUhrzeit, normalisiereUhrzeit } from "./tagesbloecke";
import { zeitzoneOderZurich } from "./time";
import { fehlerText } from "./fehlerText";
import { db } from "@/db";
import { linkCodes } from "@/db/schema";
import { LEVELS, SPORTS, istSport, type Level, type Sport } from "./framework";
import { istVorbereitungstyp } from "./mx";
import { baueStreckenprofil } from "./gpx";
import { deriveNutritionTargets, refreshDailyNutritionTarget } from "./nutritionStore";
import { deferPlanRegeneration, verwerfeVeralteteSaat } from "./plan";
import { mitPlanProtokoll } from "./planProtokoll";
import { nurRegelnUndMakroplan } from "./skeleton";
import { sportwechselGrund } from "./sportwechsel";
import { planeNachStreckeNeu, stosseStreckensucheAn } from "./streckenSucheAblauf";
import { verschiebeQuelle } from "./sourcePriority";
import { vergissZyklusEinwilligung } from "./llm/zyklusSchutz";
import { trenneVerbindung } from "./verbindungTrennen";
import { todayIsoZurich, zurichDayKey } from "./time";
import { fundamentNachLevelwechsel } from "./fundament";
import { FUNDAMENT_PAUSE_WOCHEN } from "./fundamentGrenzen";
import { speichereKoerperdaten } from "./koerperdaten";
import { rennserieFehler } from "./rennserie";
import {
  addMemoryEntry,
  clearPins,
  addRace,
  deleteMemoryEntry,
  loescheMesswerte,
  deleteRace,
  setRaceCancelled,
  getRaces,
  getRennserien,
  setRaceCourse,
  merkeSyncSpur,
  type ConnectionProvider,
  type ProfilSchreibErgebnis,
  getAthleteProfile,
  getConnectionOhneToken,
  getPlannedWorkoutById,
  getPlannedWorkouts,
  getSourceOrder,
  replacePlannedWorkouts,
  resetCoachKnowledge,
  setGarminAutoPush,
  setStravaBeschreibungAn,
  setzeZyklusEinwilligung,
  updateAthleteProfile,
  aendereAufnahme,
  upsertConnection,
  vergleichswert,
} from "./repo";
import {
  clearPendingGarminMfa,
  confirmGarminMfaForUser,
  connectGarminForUser,
  getPendingGarminMfa,
  setPendingGarminMfa,
} from "./garminConnect";
import { garminOffiziellBereit } from "./garmin";
import { istOffiziell } from "./garminWeg";
import { entferneRennstrecke, sendeEinheitStrecke, sendeRennstrecke } from "./garminStrecke";
import { pushWorkoutToWatch, removeStaleWatchEntries, removeWorkoutFromWatch } from "./garminWorkouts";
import { mitSyncSperre, sendPostWorkoutFeedback, syncAllProviders, syncGarminJeWeg, syncOuraForUser, syncPolarForUser, syncStravaForUser, syncSuuntoForUser, syncWhoopForUser } from "./sync";
import { extractTrainingHistoryFromPdf } from "./trainingHistory";
import { DOKUMENT_REGEL, ERNAEHRUNG_REGEL, GARMIN_LOGIN_REGEL, SYNC_REGEL, limitZuruecksetzen, pruefeUndZaehle, sperrText } from "./rateLimit";
import { istErlaubterRueckweg } from "./oauthReturn";
import { kanalVerbindbar } from "./messengerKanaele";
import { arztText, vorschlagsText, QUELLE_ARZT, QUELLE_VORSCHLAG } from "./dokumentWerte";
import type { DokumentWerte } from "./trainingHistory";
import type { MorgenKartenSchluessel } from "./morgenCheck";

export async function updateProfile(formData: FormData) {
  const user = await requireUser();

  const sportValue = formData.get("sport")?.toString();
  const levelValue = formData.get("level")?.toString();
  const sport = SPORTS.find((s) => s.id === sportValue)?.id;
  const level = LEVELS.find((l) => l.id === levelValue)?.id;
  if (!sport || !level) {
    throw new Error("Ungültige Sportart oder Level.");
  }

  // ── VORBELEGUNG DER LAENGE DURCH DEN CHARAKTER ────────────────────────────
  //
  // Im Werkzeug ist die Bedingung einfach: der Coach hat die Laenge nicht
  // genannt. Im Formular gibt es die nicht — es schickt bei JEDEM Speichern
  // alle drei Felder mit, auch die unveraenderten. Ohne Vergleich mit dem
  // Bestand wuerde eine bewusst gesetzte Laenge bei jedem Absenden wieder
  // ueberschrieben.
  //
  // Also wird verglichen: nur wenn sich der CHARAKTER aendert und die LAENGE
  // gleich bleibt, hat der Athlet erkennbar nur den Charakter angefasst. Wer
  // beides verstellt, meint beides — dieselbe Regel wie im Werkzeug, nur
  // anders festgestellt.
  //
  // Die Leseabfrage kostet einen Roundtrip pro Profil-Speicherung. Das ist
  // eine seltene Handlung, und ohne sie waere die Vorbelegung entweder gar
  // nicht da oder zerstoerend.
  const alt = await getAthleteProfile(user.sub).catch(() => null);
  const neuerStil = loeseCoachStyle(formData.get("coachStyle")?.toString());
  const gewaehlteLaenge = loeseReplyLength(formData.get("replyLength")?.toString());
  const stilGewechselt = alt != null && alt.coachStyle !== neuerStil;
  const laengeUnberuehrt = alt != null && alt.replyLength === gewaehlteLaenge;
  const laenge = stilGewechselt && laengeUnberuehrt ? laengeFuerStil(neuerStil) : gewaehlteLaenge;

  await updateAthleteProfile(user.sub, {
    sport: sport as Sport,
    level: level as Level,
    // Ton, nicht Training. Ein unbekannter Wert (manipuliertes Formular,
    // altes Feld) faellt still auf den Standard zurueck statt das ganze
    // Speichern zu werfen — anders als bei sport/level, wo eine falsche
    // Angabe eine echte Fehlermeldung verdient.
    coachStyle: neuerStil,
    replyLength: laenge,
    trainingApproach: loeseTrainingApproach(formData.get("trainingApproach")?.toString()),
    goal: formData.get("goal")?.toString().trim() ?? "",
    city: formData.get("city")?.toString().trim() || "Zürich",
    // Ungültige Eingaben werden still auf Europe/Zurich normalisiert
    // (zeitzoneOderZurich) — ein Tippfehler darf nie jede Zeitrechnung der
    // App brechen.
    timezone: zeitzoneOderZurich(formData.get("timezone")?.toString()),
    // Stunden statt km (Nutzerwunsch) — leeres Feld heisst bewusst "offen,
    // der Coach bestimmt das Volumen" und wird als null gespeichert.
    weeklyGoalHours: (() => {
      const raw = formData.get("weeklyGoalHours")?.toString().trim().replace(",", ".") ?? "";
      const h = Number(raw);
      // Leeres Feld = ausdruecklich offen (0), NICHT "nie gefragt" (null):
      // wer das Formular speichert, hat die Frage gesehen.
      return raw && Number.isFinite(h) && h > 0 ? Math.min(h, 60) : 0;
    })(),
    secondarySports: formData
      .getAll("secondarySports")
      .map(String)
      .filter((id) => (istSport(id) || alt?.secondarySports.some((s) => s === id)) && id !== sport),
    constraints: formData.get("constraints")?.toString().trim() ?? "",
    preferences: formData.get("preferences")?.toString().trim() ?? "",
    onboardingCompleted: true,
  });

  // Sportart und Level bestimmen den gesamten Standardrhythmus. Eine daraus
  // gesaete Zeile ist danach falsch — sie wird verworfen und beim naechsten
  // Lesen neu gesaet (nur ohne Plan des Coachs, lib/plan.ts Grenze 4). Zeilen
  // vom Coach bleiben stehen.
  await verwerfeVeralteteSaat(user.sub);

  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/profil");
}

/**
 * EIN Feld des Profils setzen, ohne die anderen anzufassen.
 *
 * ── WARUM DAS NEBEN updateProfile STEHT ────────────────────────────────────
 *
 * updateProfile ist ein FORMULAR-Absenden: es schickt jedes Feld mit, auch
 * die unberuehrten, und schreibt sie alle. Genau das ist der Grund, warum es
 * einen "Uebernehmen"-Knopf brauchte — ohne ihn haette ein Teilformular alle
 * uebrigen Felder geleert.
 *
 * Auf /profil speichert seit dem 04.09.2026 jede Aenderung von selbst. Dafuer
 * darf nur ankommen, was der Athlet gerade angefasst hat. Deshalb hier eine
 * ERLAUBNISLISTE statt eines durchgereichten Objekts: was nicht in dieser
 * Datei steht, laesst sich ueber diesen Weg nicht schreiben — ein
 * manipulierter Aufruf mit { role: "admin" } faellt still weg, statt zu
 * wirken. Ein Client darf nie bestimmen, WELCHE Spalte geschrieben wird.
 */
export type ProfilFeld =
  | "sport"
  | "level"
  | "goal"
  | "city"
  | "timezone"
  | "weeklyGoalHours"
  | "secondarySports"
  | "constraints"
  | "preferences"
  | "methodologyPreference"
  | "coachStyle"
  | "replyLength"
  | "essenHinweise"
  | "textVorlieben"
  | "trainingApproach"
  | "birthDate"
  | "heightCm"
  | "sex"
  | "trainingAgeYears"
  | "wiedereinstiegPauseWochen";

/**
 * Ein Sportwechsel auf /profil plant sofort neu (Fynns Delta vom 14.11.2026: "Kontingent
 * und Wochenstruktur sofort neu ableiten"), mit dem Wechsel als Grund. Bis zum 16.11.2026
 * holte erst die Planpflege den Neuaufbau nach, Stunden spaeter und mit dem Grund
 * "Grundeinstellungen geaendert". Nicht in der Einrichtung — dort ist die Wahl kein
 * Wechsel, und geplant wird mit ihrem Abschluss. Ohne Uhr-Push: eine Aenderung auf /profil
 * ist keine Freigabe dafuer (lib/plan.ts, wendePlanAn).
 *
 * Seit dem 30.11.2026 auch nach einem Tausch von Haupt- und Zweitsportart (lib/sportwahl.ts):
 * die Menge bleibt dieselbe, aber die Hauptsportart traegt die Schluesseleinheiten. Und der
 * Neuaufbau verliert keinen Klick mehr: was waehrend eines Laufs dazukommt, plant der Nachlauf
 * (lib/plan.ts planeNachAnstoss), nach einer kurzen Ruhe auf /profil.
 */
function planeNachSportwechsel(userId: string, r: ProfilSchreibErgebnis): void {
  if (!r.nachEinrichtung || !r.sportartenGeaendert) return;
  const grund = r.sportwechsel ? sportwechselGrund(r.sportwechsel) : "Hauptsportart gewechselt";
  deferPlanRegeneration(userId, grund, false);
}

export async function patchProfil(feld: ProfilFeld, wert: string | string[]): Promise<{ ok: boolean; text?: string }> {
  const user = await requireUser();
  const text = typeof wert === "string" ? wert.trim() : "";

  switch (feld) {
    // ── SPORTART UND LEVEL: die einzigen zwei, die eine falsche Angabe mit
    //    einem Fehler quittieren. Sie bestimmen das gesamte Framework; sie
    //    still auf einen Standard fallen zu lassen waere schlimmer als die
    //    Absage.
    case "sport": {
      const sport = SPORTS.find((s) => s.id === text)?.id;
      if (!sport) return { ok: false, text: "Unbekannte Sportart." };
      // Die Zweitsportarten bleiben bewusst weg: updateAthleteProfile nimmt die neue
      // Hauptsportart aus ihnen und laesst die bisherige an ihre Stelle ruecken
      // (lib/sportwahl.ts, nach der Einrichtung). Bis zum 30.11.2026 stand hier die eigene
      // Liste ohne die neue Hauptsportart — und die bisherige fiel ganz weg.
      const r = await updateAthleteProfile(user.sub, { sport: sport as Sport, onboardingCompleted: true });
      await verwerfeVeralteteSaat(user.sub);
      planeNachSportwechsel(user.sub, r);
      break;
    }
    case "level": {
      const level = LEVELS.find((l) => l.id === text)?.id;
      if (!level) return { ok: false, text: "Unbekanntes Level." };
      // Nach der Einrichtung traegt ein Levelwechsel die Fundamentphase mit (lib/fundament.ts):
      // auf "einsteiger" beginnt sie heute, weg davon endet sie. Waehrend der Einrichtung
      // nicht — dort beginnt die Phase eines Einsteigers mit dem Abschluss.
      const alt = await getAthleteProfile(user.sub).catch(() => null);
      const mit =
        alt?.setupCompletedAt
          ? fundamentNachLevelwechsel({
              eintrag: alt.fundament,
              alt: alt.level as Level,
              neu: level as Level,
              setupAm: zurichDayKey(alt.setupCompletedAt),
              // Zuerich wie jeder Leser der Phase (Planpflege, Kontext, Plan): mit dem Tag
              // der Zone des Athleten "begann" sie oestlich von Zuerich erst morgen.
              heute: todayIsoZurich(),
            })
          : null;
      await updateAthleteProfile(user.sub, { level: level as Level, onboardingCompleted: true, ...(mit ? { fundament: mit } : {}) });
      await verwerfeVeralteteSaat(user.sub);
      break;
    }
    case "wiedereinstiegPauseWochen": {
      // Die Frage der Einrichtung: "Steigst du gerade nach einer langen Pause wieder ein?"
      // Ab 12 Wochen beginnt die Fundamentphase "wiedereinstieg" heute (Entscheid 2).
      // "Nein" nimmt nur einen Eintrag zurueck, den die Einrichtung selbst gesetzt hat.
      const w = Number(text);
      if (!Number.isFinite(w) || w < 0 || w > 520) return { ok: false, text: "Unbekannte Angabe zur Pause." };
      const alt = await getAthleteProfile(user.sub).catch(() => null);
      if (!alt) return { ok: false, text: "Profil nicht lesbar." };
      // Zuerich wie jeder Leser der Phase (Planpflege, Kontext, Plan).
      const heute = todayIsoZurich();
      if (w >= FUNDAMENT_PAUSE_WOCHEN) {
        if (alt.level === "einsteiger") break; // ein Neuling hat keinen Wiedereinstieg
        await updateAthleteProfile(user.sub, {
          fundament: { art: "wiedereinstieg", beginn: heute, quelle: "einrichtung", pauseWochen: Math.round(w) },
        });
      } else if (alt.fundament?.quelle === "einrichtung" && alt.fundament.art === "wiedereinstieg" && !alt.fundament.ende) {
        await updateAthleteProfile(user.sub, { fundament: null });
      }
      break;
    }

    // ── DER CHARAKTER ZIEHT DIE LAENGE MIT ──────────────────────────────
    //
    // Dieselbe Regel wie in updateProfile, nur einfacher festzustellen: hier
    // KOMMT die Laenge gar nicht mit, wenn der Athlet sie nicht angefasst
    // hat. Bleibt sie auf dem Wert, der zum bisherigen Charakter gehoert,
    // war sie nie bewusst gesetzt und folgt dem neuen Charakter.
    case "coachStyle": {
      const neuerStil = loeseCoachStyle(text);
      const alt = await getAthleteProfile(user.sub).catch(() => null);
      const laengeUnberuehrt = alt != null && alt.replyLength === laengeFuerStil(alt.coachStyle);
      await updateAthleteProfile(user.sub, {
        coachStyle: neuerStil,
        ...(laengeUnberuehrt ? { replyLength: laengeFuerStil(neuerStil) } : {}),
      });
      break;
    }
    case "replyLength":
      await updateAthleteProfile(user.sub, { replyLength: loeseReplyLength(text) });
      // Eine Laenge, die er selbst waehlt, gilt: sonst bliebe ein neues Konto bei «kurz» (lib/coachStil.ts stilFuer).
      await aendereAufnahme(user.sub, (alt) => (alt.ab && !alt.vorliebenAm ? { ...alt, vorliebenAm: todayIsoZurich() } : null));
      break;
    // Ablehnen statt auf den Standard fallen: wer "aus" waehlt und still
    // "zaehlt" bekaeme, haette eine Einstellung, die nicht gilt.
    case "essenHinweise":
      if (!istEssenHinweise(text)) return { ok: false, text: "Unbekannte Auswahl." };
      await updateAthleteProfile(user.sub, { essenHinweise: text });
      break;
    case "textVorlieben":
      await updateAthleteProfile(user.sub, { textVorlieben: normalisiereVorlieben(wert) });
      break;
    case "trainingApproach":
      await updateAthleteProfile(user.sub, { trainingApproach: loeseTrainingApproach(text) });
      break;

    case "secondarySports": {
      // Die Hauptsportart nimmt updateAthleteProfile heraus (lib/sportwahl.ts).
      // Eine Sportart ohne eigenes Profil («Rudern», vom Coach eingetragen) steht als Pille da und
      // bleibt, bis er sie abwaehlt; neu tippen kann man hier nur die mit Profil.
      const alt = await getAthleteProfile(user.sub).catch(() => null);
      const gewaehlt = (Array.isArray(wert) ? wert : []).map(String).filter((id) => istSport(id) || alt?.secondarySports.some((s) => s === id));
      const r = await updateAthleteProfile(user.sub, { secondarySports: gewaehlt });
      planeNachSportwechsel(user.sub, r);
      break;
    }

    case "weeklyGoalHours": {
      const roh = text.replace(",", ".");
      const h = Number(roh);
      // Leer heisst ausdruecklich "offen, der Coach bestimmt" (0), nicht "nie
      // gefragt" (null) — wer das Feld leert, hat die Frage gesehen.
      await updateAthleteProfile(user.sub, {
        weeklyGoalHours: roh && Number.isFinite(h) && h > 0 ? Math.min(h, 60) : 0,
      });
      break;
    }

    // ── KOERPERDATEN ────────────────────────────────────────────────────
    //
    // Sie standen bis hierher NUR im Chat und in der Registrierung, obwohl
    // der gerechnete Tagesbedarf (Abschnitt 6.5) ohne sie gar nicht erst
    // entsteht — er faellt dann still auf eine Schaetzung zurueck. Die
    // Grenzen sind dieselben wie in lib/tdee.ts: was ausserhalb liegt, ist
    // ein Tippfehler und wird als "nicht gesetzt" geschrieben, statt eine
    // unmoegliche Zahl in die Rechnung zu tragen.
    // Bis zum 29.09.2026 stand hier nur das Geburtsjahr. Konten von vor der
    // Datumsfrage in der Registrierung hatten damit keinen Weg, ihren
    // Geburtstag nachzutragen — und bekaemen nie einen Geburtstagsgruss
    // (lib/geburtstag.ts). Jetzt das volle Datum, ueber DENSELBEN Schreibweg
    // wie die Einrichtung: er prueft den Kalendertag und setzt das Jahr mit,
    // das die Rechengroesse fuer den Kalorienbedarf bleibt.
    case "birthDate": {
      if (!text) {
        // Geleert heisst geloescht — beides, sonst stuende ein Jahrgang
        // weiter in der Rechnung, den der Athlet eben entfernt hat.
        await updateAthleteProfile(user.sub, { birthDate: null, birthYear: null });
        break;
      }
      const r = await speichereKoerperdaten(user.sub, { birthDate: text });
      if (!r.ok) return { ok: false, text: r.text };
      break;
    }
    case "heightCm": {
      const cm = Number(text.replace(",", "."));
      await updateAthleteProfile(user.sub, {
        heightCm: text && Number.isFinite(cm) && cm >= 100 && cm <= 250 ? Math.round(cm) : null,
      });
      break;
    }
    case "sex":
      // Nie ableiten (RF-16): leer bleibt leer, und die Rechnung nimmt dann
      // das Mittel beider Formeln, statt ein Geschlecht zu unterstellen.
      await updateAthleteProfile(user.sub, { sex: text === "m" || text === "w" ? text : null });
      break;
    case "trainingAgeYears": {
      const j = Number(text.replace(",", "."));
      await updateAthleteProfile(user.sub, {
        trainingAgeYears: text && Number.isFinite(j) && j >= 0 && j <= 60 ? j : null,
      });
      break;
    }

    case "city":
      await updateAthleteProfile(user.sub, { city: text || "Zürich" });
      break;
    case "timezone":
      // Ein Tippfehler darf nie jede Zeitrechnung der App brechen.
      await updateAthleteProfile(user.sub, { timezone: zeitzoneOderZurich(text) });
      break;

    case "goal":
      await updateAthleteProfile(user.sub, { goal: text });
      break;
    case "constraints":
      await updateAthleteProfile(user.sub, { constraints: text });
      break;
    case "preferences":
      await updateAthleteProfile(user.sub, { preferences: text });
      await merkeTextVorliebe(user.sub, text);
      break;

    // Die Anweisungen sind die konkreteste Vorgabe, die der Athlet geben
    // kann — sie aendern, wie geplant wird, also wird neu geplant. Nur bei
    // echter Aenderung: das Feld wird bei jedem Verlassen gespeichert.
    case "methodologyPreference": {
      const alt = await getAthleteProfile(user.sub).catch(() => null);
      if ((alt?.methodologyPreference ?? "") === text) return { ok: true };
      await updateAthleteProfile(user.sub, { methodologyPreference: text });
      await merkeTextVorliebe(user.sub, text);
      deferPlanRegeneration(user.sub, "Anweisungen an den Coach geändert", false);
      break;
    }

    // ── VOLLSTAENDIGKEIT, VOM COMPILER ERZWUNGEN ────────────────────────
    //
    // Ohne diesen Zweig waere ein Feld in der Union ohne eigenen Fall der
    // teuerste denkbare Fehler dieser Seite: die Funktion faellt durch,
    // meldet { ok: true }, die Oberflaeche schreibt "gespeichert" — und
    // geschrieben wurde nichts. Genau die stille Falschaussage, gegen die
    // das automatische Speichern seine Rueckmeldung hat. "never" bricht
    // stattdessen den Typecheck, sobald jemand die Union erweitert.
    default: {
      const unbehandelt: never = feld;
      console.error("patchProfil: unbehandeltes Feld", unbehandelt);
      return { ok: false, text: "nicht gespeichert" };
    }
  }

  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/profil");
  return { ok: true };
}

// Generiert einen kurzlebigen Code, mit dem der Nutzer seinen Telegram- oder
// WhatsApp-Chat mit seinem Account verknüpft (siehe lib/telegram.ts /
// lib/whatsapp.ts für die Gegenseite).
// `zurueck` erlaubt es, den Code auch im Chat anzuzeigen statt nur auf
// /verbindungen — der Athlet soll seine Geraete waehrend des Kennenlernens
// anschliessen koennen, ohne die Seite zu wechseln. Nur seitenrelative Pfade,
// sonst waere das eine offene Weiterleitung (dieselbe Pruefung wie in
// lib/oauthReturn.ts, deshalb dieselbe Funktion).
export async function generateLinkCode(channel: "telegram" | "whatsapp", zurueck?: string) {
  const user = await requireUser();
  // DER EIGENTLICHE RIEGEL. Die Oberflaeche zeigt den Knopf nicht mehr, aber
  // ein abgeschickter Formular-POST kommt auch ohne sichtbaren Knopf an — und
  // ein Code, der hier entsteht, laesst sich im Messenger einloesen.
  // Vor der Freigabe duerfen Admins schon verknuepfen, um zu testen
  // (lib/messengerKanaele.ts). istAdmin nur fuer WhatsApp: Telegram braucht
  // die Rolle nicht, und jeder Aufruf kostet eine Abfrage.
  const admin = channel === "whatsapp" ? await istAdmin() : false;
  if (!kanalVerbindbar(channel, { admin })) {
    const zielAus = istErlaubterRueckweg(zurueck) ? zurueck : "/verbindungen";
    redirect(
      `${zielAus}?error=${encodeURIComponent(
        "WhatsApp ist noch nicht freigeschaltet. Nimm Telegram — der Coach kann dort alles, was er über WhatsApp auch könnte.",
      )}`,
    );
  }
  const code = randomBytes(4).toString("hex").toUpperCase();
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await db.insert(linkCodes).values({ userId: user.sub, channel, code, expiresAt });
  const ziel = istErlaubterRueckweg(zurueck) ? zurueck : "/verbindungen";
  redirect(`${ziel}?linked=${channel}&code=${code}`);
}

// Der eigentliche Ablauf liegt in lib/verbindungTrennen.ts, damit ihn auch das
// Coach-Werkzeug (update_athlete_settings) nutzen kann — hier bleibt nur die
// Sitzungsprüfung und das Neuladen der Seiten.
export async function disconnectProviderAction(provider: ConnectionProvider) {
  const user = await requireUser();
  const { uhrReste } = await trenneVerbindung(user.sub, provider);
  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/verbindungen");
  // Telegram und WhatsApp werden seit dem 15.09.2026 im Coach-Chat getrennt.
  revalidatePath("/coach");
  // Konnten wir bei Garmin nicht mehr alles abraeumen, MUSS der Athlet das
  // erfahren: die App zeigt danach nichts mehr auf der Uhr an, waehrend die
  // Eintraege dort tatsaechlich stehenbleiben — und ohne Token kann sie nie
  // wieder etwas daran aendern. Ohne diesen Hinweis waere das Trennen die
  // naechste stille Falschaussage.
  if (uhrReste > 0) {
    redirect(
      `/verbindungen?error=${encodeURIComponent(
        `Verbindung getrennt. ${uhrReste} bereits übertragene Training${uhrReste === 1 ? "" : "s"} konnte${uhrReste === 1 ? "" : "n"} nicht mehr von der Uhr entfernt werden — bitte in Garmin Connect von Hand löschen.`,
      )}`,
    );
  }
}

// Dünne Wrapper um lib/sync.ts — die eigentliche Sync-Logik liegt dort
// zentral, damit sie auch vom automatischen Dashboard-Sync und vom
// "Alle aktualisieren"-Button (syncAllProvidersAction unten) genutzt werden
// kann, ohne dreimal dieselbe Token-Refresh-/Upsert-Logik zu pflegen.
// Proaktive Rückmeldung (sendPostWorkoutFeedback) läuft nach JEDEM Sync-Pfad,
// nicht nur über syncAllProviders — sonst bekäme ein Athlet, der gezielt nur
// über den einzelnen Button auf /verbindungen synchronisiert, keine
// Rückmeldung zu neuen Aktivitäten. Ein Fehler hier darf den Sync selbst
// nicht als fehlgeschlagen markieren (frische Daten sind wichtiger).
async function afterSync(userId: string): Promise<void> {
  try {
    await sendPostWorkoutFeedback(userId);
  } catch (err) {
    console.error(`afterSync: Post-Workout-Feedback fehlgeschlagen für User ${userId}:`, err);
  }
}

/**
 * Gemeinsamer Ablauf aller "Jetzt synchronisieren"-Buttons.
 *
 * Vorher stand dieser Block sechsmal fast wortgleich da — und genau deshalb
 * fehlte bei vieren die Sync-Spur: nur Polar und Suunto schreiben sie selbst,
 * und der zentrale Dispatcher (syncAllProviders) wird von diesen Buttons gar
 * nicht durchlaufen. Ein Fehlschlag ueber den Einzel-Button hinterliess damit
 * keine Spur, und `last_synced_at` taugt als Beleg nicht (es wird teils VOR
 * einem gesammelten Wurf gesetzt).
 */
async function syncEinzeln(
  provider: ConnectionProvider,
  lauf: (userId: string) => Promise<unknown>,
  eigeneSpur = false,
): Promise<void> {
  const user = await requireUser();
  let syncError: string | null = null;
  // Dieselbe Drossel wie "Alle aktualisieren" — sechs Klicks in zehn Minuten.
  const drossel = await pruefeUndZaehle("sync", user.sub, SYNC_REGEL);
  if (!drossel.erlaubt) syncError = sperrText(drossel.sperreSekunden);
  else try {
    // WARTEN statt ueberspringen: der Athlet hat gerade auf den Knopf
    // gedrueckt. Laeuft zufaellig ein Cron-Sync fuer denselben Anbieter, waere
    // ein stilles Ueberspringen ein sichtbarer Rueckschritt — der Knopf taete
    // dann nichts. Der Mindestabstand gilt hier bewusst NICHT (0): ein
    // ausdruecklicher Klick soll auch nach zwei Minuten wirken.
    // Wieviel ankam, statt nur "hat nicht geworfen" — dieselbe Aenderung wie
    // in syncAllProviders, und aus demselben Grund: sonst sieht ein Anbieter,
    // der seit Tagen nichts liefert, hier gruen aus.
    let gespeichert = 0;
    await mitSyncSperre(user.sub, provider, async () => {
      const n = await lauf(user.sub);
      if (typeof n === "number") gespeichert = n;
    }, { warten: true });
    if (!eigeneSpur) {
      await merkeSyncSpur(
        user.sub,
        provider,
        [{ name: "Abruf", ergebnis: gespeichert > 0 ? `${gespeichert} Datensätze` : "keine neuen Daten" }],
        gespeichert,
      );
    }
  } catch (err) {
    // fehlerText statt err.message: bei einem Datenbankfehler ist message reiner
    // SQL-Rumpf von Drizzle, und die Spur behaelt nur 200 Zeichen. Genau daran
    // ist ein Kalender zwoelf Tage lang unbemerkt ausgefallen — und hier steht
    // ein Mensch davor, der gerade auf den Knopf gedrueckt hat.
    syncError = fehlerText(err) || "Sync fehlgeschlagen.";
    await merkeSyncSpur(user.sub, provider, [{ name: "Abruf", ergebnis: syncError.slice(0, 200), fehler: true }]);
  }
  // Ausserhalb des try: auch bei einem geworfenen Teilfehler koennen bereits
  // Aktivitaeten gespeichert worden sein (Garmin wirft z.B. bei einem reinen
  // Gesundheitsdaten-Teilfehler) — die Rueckmeldung soll das nicht verpassen.
  await afterSync(user.sub);
  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/verbindungen");
  if (syncError) redirect(`/verbindungen?error=${encodeURIComponent(syncError)}`);
}

export async function syncStravaAction() {
  await syncEinzeln("strava", syncStravaForUser);
}

export async function syncWhoopAction() {
  await syncEinzeln("whoop", syncWhoopForUser);
}

export async function syncOuraAction() {
  await syncEinzeln("oura", syncOuraForUser);
}

export async function syncPolarAction() {
  await syncEinzeln("polar", syncPolarForUser, true);
}

export async function syncSuuntoAction() {
  await syncEinzeln("suunto", syncSuuntoForUser, true);
}

export async function syncCorosAction() {
  // Eigene Spur (Trainings, Details, Tagesdaten je einzeln) — wie Polar/Suunto.
  await syncEinzeln("coros", async (u) => (await import("./coros")).syncCorosForUser(u), true);
}

export async function syncGoogleHealthAction() {
  // Eigene Spur (Trainings, Schlaf, Tageswerte, Gewicht, Schritte) — wie COROS.
  await syncEinzeln("google_health", async (u) => (await import("./googleHealth")).syncGoogleHealthForUser(u), true);
}

export async function syncGarminAction() {
  // Offiziell verbunden schreibt der Lauf seine Spur selbst (lib/garminOffiziell.ts).
  const user = await requireUser();
  const offiziell = istOffiziell(await getConnectionOhneToken(user.sub, "garmin"));
  await syncEinzeln("garmin", syncGarminJeWeg, offiziell);
}

export async function syncZwiftAction() {
  await syncEinzeln("zwift", async (u) => (await import("./zwift")).syncZwiftForUser(u));
}

export async function syncMyWhooshAction() {
  await syncEinzeln("mywhoosh", async (u) => (await import("./mywhoosh")).syncMyWhooshForUser(u));
}

// ── Indoor-Plattformen: derselbe Ablauf wie bei Garmin, ohne 2FA ───────────
//
// Zwift und MyWhoosh kennen keinen zweiten Faktor, es entfaellt also der
// gesamte Zwischenzustand (Pending-Cookie, zweite Server Action, zweiter
// Formularzweig). Uebrig bleibt: Passwort entgegennehmen, einmal an den
// Anbieter geben, das zurueckkommende Token speichern.
//
// DAS PASSWORT LEBT NUR IN DIESER FUNKTION. Es darf nicht in eine
// Redirect-Adresse, nicht in eine Fehlermeldung und nicht in ein Log geraten —
// der letzte Punkt ist der wahrscheinlichste Fehler, weil man im Fehlerfall
// gern den ganzen Request protokolliert.
function indoorZiel(formData: FormData, provider: ConnectionProvider) {
  const roh = formData.get("zurueck")?.toString();
  const zurueck = istErlaubterRueckweg(roh) ? roh : null;
  const anhang = zurueck ? `&zurueck=${encodeURIComponent(zurueck)}` : "";
  return {
    bleib: (params: string) => `/verbindungen?${params}${anhang}`,
    fertig: zurueck ? `${zurueck}?connected=${provider}` : `/verbindungen?connected=${provider}`,
  };
}

async function verbindeIndoor(
  formData: FormData,
  provider: "zwift" | "mywhoosh",
  verbinde: (userId: string, email: string, password: string) => Promise<{ ok: true } | { ok: false; error: string }>,
) {
  const user = await requireUser();
  const ziel = indoorZiel(formData, provider);
  const email = formData.get("email")?.toString().trim() ?? "";
  const password = formData.get("password")?.toString() ?? "";
  if (!email || !password) {
    redirect(ziel.bleib("error=Bitte E-Mail und Passwort angeben."));
  }
  const result = await verbinde(user.sub, email, password);
  if (!result.ok) {
    redirect(ziel.bleib(`error=${encodeURIComponent(result.error)}`));
  }
  revalidatePath("/verbindungen");
  redirect(ziel.fertig);
}

export async function connectZwiftAction(formData: FormData) {
  const { connectZwiftForUser } = await import("./zwift");
  await verbindeIndoor(formData, "zwift", connectZwiftForUser);
}

export async function connectMyWhooshAction(formData: FormData) {
  const { connectMyWhooshForUser } = await import("./mywhoosh");
  await verbindeIndoor(formData, "mywhoosh", connectMyWhooshForUser);
}

// Garmin läuft (anders als Strava/Whoop/Oura) nicht über einen OAuth-
// Redirect, sondern über eine unoffizielle Login-Anbindung mit
// Benutzername/Passwort (lib/garminConnect.ts) — das Formular postet direkt
// hierher statt auf eine /authorize-Route. Das Passwort landet nie in
// einer URL/Query, nur im POST-Body, und wird nach dem Login nicht
// gespeichert (nur die von Garmin ausgestellten Session-Tokens, siehe
// DbTokenStorage in lib/garminConnect.ts).
// Speichert nur die Verbindung (analog zu den OAuth-Callback-Routen von
// Strava/Whoop/Oura, die ebenfalls nicht sofort synchronisieren) — der
// eigentliche Datenabruf läuft über den nächsten automatischen Dashboard-
// Sync oder einen manuellen "Jetzt synchronisieren"-Klick. Ein sofortiger
// Sync direkt im Login-Request würde die Server-Action unnötig lange
// laufen lassen (Login + bis zu ~15 Garmin-API-Aufrufe hintereinander).
/**
 * Wohin nach diesem Schritt? `zurueck` kommt als verstecktes Feld aus dem
 * Formular (gesetzt, wenn der Athlet aus dem Chat kam).
 *
 * Zwischenschritte bleiben auf /verbindungen — der 2FA-Code wird ja dort
 * eingegeben —, tragen den Rueckweg aber weiter, damit er den zweistufigen
 * Login ueberlebt. Nur der ERFOLG springt zurueck ins Gespraech.
 */
function garminZiel(formData: FormData): { bleib: (params: string) => string; fertig: string } {
  const roh = formData.get("zurueck")?.toString();
  const zurueck = istErlaubterRueckweg(roh) ? roh : null;
  const anhang = zurueck ? `&zurueck=${encodeURIComponent(zurueck)}` : "";
  return {
    bleib: (params: string) => `/verbindungen?${params}${anhang}`,
    fertig: zurueck ? `${zurueck}?connected=garmin` : "/verbindungen?connected=garmin",
  };
}

const GARMIN_OHNE_PASSWORT = "Garmin verbindest du jetzt direkt bei Garmin, ohne dein Passwort bei Sniixx. Tippe auf «Weiter zu Garmin».";

export async function connectGarminAction(formData: FormData) {
  const user = await requireUser();
  const ziel = garminZiel(formData);
  // Mit offiziellem Zugang beginnt keine Verbindung mehr mit einem Passwort. Das
  // Formular gibt es dann nicht; hier landet nur, wer die Seite noch offen hatte.
  if (garminOffiziellBereit()) redirect(ziel.bleib(`fokus=garmin&error=${encodeURIComponent(GARMIN_OHNE_PASSWORT)}`));
  const email = formData.get("garminEmail")?.toString().trim() ?? "";
  const password = formData.get("garminPassword")?.toString() ?? "";
  if (!email || !password) {
    redirect(ziel.bleib("error=Bitte Benutzername und Passwort angeben."));
  }

  // Zaehlt jeden Anlauf, nicht nur Fehlversuche — der Schutz gilt Garmins
  // Anti-Bot, und der zaehlt auch so (lib/rateLimit.ts GARMIN_LOGIN_REGEL).
  const drossel = await pruefeUndZaehle("garmin-login", user.sub, GARMIN_LOGIN_REGEL);
  if (!drossel.erlaubt) {
    const min = Math.max(1, Math.ceil(drossel.sperreSekunden / 60));
    redirect(
      ziel.bleib(
        `error=${encodeURIComponent(`Mehrere Garmin-Anmeldungen kurz hintereinander — Garmin sperrt Konten nach Fehlversuchen. Prüf dein Passwort auf connect.garmin.com und versuch es in ${min} Minuten nochmal.`)}`,
      ),
    );
  }

  const result = await connectGarminForUser(user.sub, email, password);
  if (!result.ok) {
    if ("mfaRequired" in result) {
      await setPendingGarminMfa(user.sub, email, result.pending);
      redirect(ziel.bleib("garminMfa=1"));
    }
    redirect(ziel.bleib(`error=${encodeURIComponent(result.error)}`));
  }

  await clearPendingGarminMfa();
  await limitZuruecksetzen("garmin-login", user.sub);
  revalidatePath("/verbindungen");
  redirect(ziel.fertig);
}

// Zweiter Schritt bei aktivierter 2FA: der auf /verbindungen?garminMfa=1
// eingegebene Code. Der Zwischenzustand aus Schritt 1 (verschlüsselte
// Garmin-Session-Cookies) liegt nicht hier, sondern im garmin_mfa_pending-
// Cookie (siehe garminConnect.ts) — jede Server Action ist ein eigener,
// kurzlebiger Aufruf ohne gemeinsamen Speicher mit dem vorherigen (siehe
// lib/garminAuth.ts für die Begründung).
export async function confirmGarminMfaAction(formData: FormData) {
  const user = await requireUser();
  const ziel = garminZiel(formData);
  const code = formData.get("garminMfaCode")?.toString().trim() ?? "";
  const pending = await getPendingGarminMfa(user.sub);
  if (!pending) {
    redirect(ziel.bleib("error=Sitzung abgelaufen — bitte Login erneut starten."));
  }
  if (!code) {
    redirect(ziel.bleib("garminMfa=1&error=Bitte den Code eingeben."));
  }

  const result = await confirmGarminMfaForUser(user.sub, pending.email, pending, code);
  if (!result.ok) {
    // Cookie bleibt bestehen (falscher Code, neuer Versuch möglich) — Garmin
    // limitiert selbst nach zu vielen Fehlversuchen (GarminRateLimitError).
    redirect(ziel.bleib(`garminMfa=1&error=${encodeURIComponent(result.error)}`));
  }

  await clearPendingGarminMfa();
  revalidatePath("/verbindungen");
  redirect(ziel.fertig);
}

export async function cancelGarminMfaAction() {
  await requireUser();
  await clearPendingGarminMfa();
  redirect("/verbindungen");
}

// "Alle Aktivitäten aktualisieren"-Button im Dashboard: synchronisiert ALLE
// verbundenen Quellen auf einmal (force: true umgeht die 5-Minuten-
// Ruhephase, die den automatischen Sync beim Seitenaufruf drosselt — ein
// expliziter Klick soll immer wirklich neu abrufen).
export async function syncAllProvidersAction() {
  const user = await requireUser();
  // Sechs Klicks in zehn Minuten (SYNC_REGEL): die einzige Bremse davor waren
  // die Anbieter — und Garmins Anti-Bot sperrt das KONTO, Stravas Kontingent
  // gehoert allen. Ein gedrosselter Klick tut nichts und sagt es.
  const drossel = await pruefeUndZaehle("sync", user.sub, SYNC_REGEL);
  if (!drossel.erlaubt) {
    redirect(`/?syncError=${encodeURIComponent(sperrText(drossel.sperreSekunden))}`);
  }
  const result = await syncAllProviders(user.sub, { force: true });
  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/coach");
  if (result.errors.length > 0) {
    redirect(`/?syncError=${encodeURIComponent(result.errors.join(" | "))}`);
  }
}

// Apple Health hat keine Web-OAuth-API (HealthKit ist rein auf dem Gerät) —
// stattdessen erzeugt der Nutzer hier ein persönliches Zugriffstoken für eine
// iOS-Kurzbefehle-Automatisierung, die Gesundheitsdaten an unseren Ingest-
// Endpunkt schickt (app/api/connections/apple-health/ingest). Nur der
// SHA-256-Hash des Tokens wird gespeichert (in externalId, wie bei anderen
// Providern) — das Klartext-Token wird nur einmal bei der Erzeugung gezeigt,
// wie ein API-Key.
export async function connectAppleHealthAction(
  _prevState: { token: string; ingestUrl: string; pairLink: string; qrSvg: string; testflightUrl: string | null } | null,
): Promise<{ token: string; ingestUrl: string; pairLink: string; qrSvg: string; testflightUrl: string | null }> {
  const user = await requireUser();
  const token = randomBytes(24).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await upsertConnection(user.sub, "apple_health", { externalId: tokenHash });
  // KEIN revalidatePath (11.09.2026). Es hat die Seite neu aufgebaut, und
  // dabei wanderte die Zeile von "weitere Geraete" zu "verbunden" — eine
  // ANDERE Stelle im Baum, also baut React diese Komponente neu auf und der
  // Zustand aus useActionState geht verloren. Ergebnis: der Kopplungs-Code,
  // der eine Zeile weiter unten gerade erzeugt wurde, verschwand im selben
  // Moment. Gespeichert ist nur sein Hash, er liess sich also nie wieder
  // zeigen — der Athlet hatte einen Schluessel, den er nie gesehen hat.
  //
  // Ohne den Aufruf bleibt die Komponente stehen und zeigt QR-Code und
  // Anleitung. Dass die Seite die neue Zeile noch nicht kennt, schadet nicht:
  // sie gehoert in diesem Moment ohnehin nach unten (lib/verbindungsLage.ts),
  // und beim naechsten Aufbau steht sie dort mit "Einrichtung laeuft".

  // Dieselbe Basis wie ueberall sonst (lib/appUrl.ts): APP_URL, sonst Vercels
  // eigene Adresse, sonst localhost — und immer eine gueltige absolute Adresse.
  const base = publicAppUrl();
  // Die Adressen kommen aus lib/appleHealthAdresse.ts — dieselbe Funktion, aus
  // der die schreibgeschuetzte Ansicht ("Adresse anzeigen") ihre Vorlage baut.
  // So kann die Ansicht nie etwas anderes zeigen, als hier erzeugt wird.
  const ingestUrl = appleHealthIngestUrl(base);
  const pairLink = syncAppPairLink(token, base);
  return {
    token,
    ingestUrl,
    // Die iOS-Sync-App (AUFTRAG-IOS-SYNC-APP.md, 2.2): derselbe Token, aber
    // als Kopplungs-Link fuer die App — als QR-Code fuer den Laptop und als
    // Knopf fuer das iPhone. Der Server-Endpunkt dahinter ist ../sync.
    pairLink,
    qrSvg: await syncAppQrSvg(pairLink),
    testflightUrl: testflightLink(),
  };
}

// Android (Health Connect) — dieselbe Sync-App, dieselbe Kopplung, aber ein
// EIGENES Token unter health_connect: der Server nimmt Android-Batches nur
// mit diesem an (app/api/connections/health-connect/sync). Gespeichert wird
// wie bei Apple Health nur der Hash; der Code laesst sich nicht erneut zeigen.
export async function connectHealthConnectAction(
  _prevState: { pairLink: string; qrSvg: string; installUrl: string | null } | null,
): Promise<{ pairLink: string; qrSvg: string; installUrl: string | null }> {
  const user = await requireUser();
  const token = randomBytes(24).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await upsertConnection(user.sub, "health_connect", { externalId: tokenHash });
  // Kein revalidatePath — aus demselben Grund wie bei Apple Health oben: der
  // Neuaufbau verschoebe die Zeile, und der eben gezeigte Code ginge verloren.
  const pairLink = syncAppAndroidPairLink(token, publicAppUrl());
  return { pairLink, qrSvg: await syncAppQrSvg(pairLink), installUrl: androidAppLink() };
}

// Kennenlernphase (KONZEPT.md/CLAUDE.md: Coach generiert erst Inhalte, wenn
// er den Athleten kennt). Wird einmalig über /kennenlernen aufgerufen und
// danach jederzeit über /profil, um Wissen nachzutragen — mehrere PDFs und
// Freitext sind möglich, jeder Eintrag landet als eigener, einzeln löschbarer
// Gedächtnis-Eintrag (siehe repo.ts addMemoryEntry) statt in einem
// wachsenden Textblob. Ein zusätzliches, optionales Phasenplan-PDF wird in
// einen konkreten, datierten Trainingsplan übersetzt (lib/phasePlan.ts) und
// hat danach Vorrang vor dem generierten Standardplan (siehe lib/plan.ts).
// Ein einzelnes fehlgeschlagenes Dokument bricht die anderen nicht ab —
// Fehler werden gesammelt und per Redirect sichtbar gemacht (?error=…),
// statt Angaben stillschweigend zu verwerfen.

/**
 * Was aus einem Dokument an Zahlen kam, ins Gedaechtnis bringen.
 *
 * An EINER Stelle, weil es drei Upload-Wege gibt (Wissens-Formular,
 * Phasenplan, Chat-Anhang) — und ein vierter, der es vergisst, faellt
 * niemandem auf.
 */
async function merkeDokumentWerte(userId: string, werte: DokumentWerte | undefined, dateiname: string) {
  const arzt = arztText(werte, dateiname);
  // Zuerst die Einschraenkung: sie ist bindend, und wenn eine der beiden
  // Schreiboperationen scheitert, soll es die unwichtigere sein.
  if (arzt) await addMemoryEntry(userId, arzt, QUELLE_ARZT);
  const vorschlag = vorschlagsText(werte, dateiname);
  if (vorschlag) await addMemoryEntry(userId, vorschlag, QUELLE_VORSCHLAG);
}

/** Wie bei Telegram (lib/telegram.ts MAX_DOKUMENT_BYTES): mehr liest niemand sinnvoll. */
const MAX_DOKUMENT_BYTES = 10 * 1024 * 1024;
/**
 * Deckel je Anfrage. Vorher liessen sich beliebig viele PDFs auf einmal
 * schicken, jedes ein voller Modellaufruf (bis 20'000 Tokens plus OCR), ohne
 * Drossel — der teuerste Weg zum Modell, den ein Konto hatte (Skeptiker-Runde
 * 05.09.2026). Der 20-MB-Rumpf (next.config.ts) begrenzt nur die Summe.
 */
const MAX_DOKUMENTE_JE_ANFRAGE = 5;

export async function submitAthleteKnowledgeAction(formData: FormData) {
  const user = await requireUser();
  const returnTo = formData.get("returnTo")?.toString() || "/profil";
  const errors: string[] = [];

  const pastedText = formData.get("trainingHistoryText")?.toString().trim() ?? "";
  if (pastedText) {
    await addMemoryEntry(user.sub, pastedText, "manual");
    await merkeTextVorliebe(user.sub, pastedText);
    // Nennt der Text eine feste Wochenstruktur ("Mo und Fr Ruhetag", "Di-Do
    // keine Doppeleinheit"), gehoert sie ins Skelett — VOR der Neuplanung
    // unten, damit die sie schon sieht. Ohne das war es bei Noe am 26.10.
    // nur ein Gedaechtnis-Eintrag (lib/wochenstrukturText.ts). Wirft nie.
    const { uebernimmWochenstruktur } = await import("./wochenstrukturText");
    await uebernimmWochenstruktur(user.sub, pastedText, {
      lese: async () => (await getAthleteProfile(user.sub)).trainingSkeleton ?? null,
      schreibe: async (s) => {
        await updateAthleteProfile(user.sub, { trainingSkeleton: s });
      },
    });
  }

  const alleHistoryFiles = formData.getAll("historyFile").filter((f): f is File => f instanceof File && f.size > 0);
  if (alleHistoryFiles.length > MAX_DOKUMENTE_JE_ANFRAGE) {
    errors.push(`Höchstens ${MAX_DOKUMENTE_JE_ANFRAGE} PDFs auf einmal — die ersten ${MAX_DOKUMENTE_JE_ANFRAGE} wurden gelesen.`);
  }
  const historyFiles = alleHistoryFiles.slice(0, MAX_DOKUMENTE_JE_ANFRAGE);
  let historySuccessCount = 0;
  for (const file of historyFiles) {
    if (file.type !== "application/pdf") {
      errors.push(`${file.name}: nur PDF wird unterstützt.`);
      continue;
    }
    if (file.size > MAX_DOKUMENT_BYTES) {
      errors.push(`${file.name} ist zu gross (max. 10 MB).`);
      continue;
    }
    // Derselbe "dokument"-Zaehler wie Web-Chat und Telegram — VOR dem Lesen
    // der Datei, damit eine gesperrte Anfrage nicht erst 10 MB puffert.
    const dokDrossel = await pruefeUndZaehle("dokument", user.sub, DOKUMENT_REGEL);
    if (!dokDrossel.erlaubt) {
      errors.push(sperrText(dokDrossel.sperreSekunden));
      break;
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await extractTrainingHistoryFromPdf(buffer.toString("base64"), user.sub);
    if (result.ok) {
      await addMemoryEntry(user.sub, `${file.name}:\n${result.summary}`, `pdf:${file.name}`);
      await merkeDokumentWerte(user.sub, result.werte, file.name);
      historySuccessCount++;
    } else {
      errors.push(`${file.name}: ${result.error}`);
    }
  }

  // Phasenplan-PDF wird wie jedes andere Dokument gelesen und als
  // Gedächtnis-Eintrag abgelegt (source "phaseplan:<datei>" markiert die
  // Herkunft) — die eigentliche Planerstellung passiert danach EINMALIG
  // unten, aus ALLEM was der Coach weiss (nicht isoliert nur aus diesem
  // einen PDF), siehe lib/plan.ts regeneratePlanFromFullContext.
  const phasePlanFile = formData.get("phasePlanFile");
  let hasPhasePlan = false;
  if (phasePlanFile instanceof File && phasePlanFile.size > 0) {
    if (phasePlanFile.type !== "application/pdf") {
      errors.push(`${phasePlanFile.name}: nur PDF wird unterstützt.`);
    } else {
      // Dieselbe Groesse und derselbe Zaehler wie bei den Gedaechtnis-PDFs oben.
      const zuGross = phasePlanFile.size > MAX_DOKUMENT_BYTES;
      const dokDrossel = zuGross ? { erlaubt: false, sperreSekunden: 0 } : await pruefeUndZaehle("dokument", user.sub, DOKUMENT_REGEL);
      const buffer = dokDrossel.erlaubt ? Buffer.from(await phasePlanFile.arrayBuffer()) : null;
      const extraction = buffer
        ? await extractTrainingHistoryFromPdf(buffer.toString("base64"), user.sub)
        : { ok: false as const, error: zuGross ? "zu gross (max. 10 MB)." : sperrText(dokDrossel.sperreSekunden) };
      if (extraction.ok) {
        await addMemoryEntry(user.sub, `${phasePlanFile.name}:\n${extraction.summary}`, `phaseplan:${phasePlanFile.name}`);
        await merkeDokumentWerte(user.sub, extraction.werte, phasePlanFile.name);
        hasPhasePlan = true;
      } else {
        errors.push(`${phasePlanFile.name}: ${extraction.error}`);
      }
    }
  }

  const methodologyPreference = formData.get("methodologyPreference")?.toString().trim();

  // ── HAT SICH DER TEXT AUCH GEAENDERT? ────────────────────────────────────
  //
  // Das Anweisungsfeld ist ein Formularfeld: es wird bei JEDEM Speichern
  // mitgeschickt, gefuellt oder nicht. Die Pruefung weiter unten fragt aber
  // nur, ob es GEFUELLT ist — wer auf /profil irgendetwas anderes speicherte,
  // loeste damit einen vollen Neuaufbau aus, obwohl der Text unveraendert
  // blieb.
  //
  // Die anderen drei Ausloeser dort (eingefuegter Text, PDF, Phasenplan) sind
  // pro Absenden wirklich neu. Nur dieser eine nicht.
  const vorher = await getAthleteProfile(user.sub).catch(() => null);
  const anweisungenGeaendert =
    methodologyPreference !== undefined &&
    vergleichswert(methodologyPreference) !== vergleichswert(vorher?.methodologyPreference);

  await updateAthleteProfile(user.sub, {
    ...(methodologyPreference !== undefined ? { methodologyPreference } : {}),
    coachIntroCompleted: true,
  });

  // Neu planen, sobald sich irgendetwas am Wissen über den Athleten
  // geändert hat — nicht nur bei einem expliziten Phasenplan-Upload. Ein
  // leeres "Los geht's" ohne Angaben löst keine (unnötige) Anfrage aus.
  //
  // Läuft über after() im HINTERGRUND (siehe lib/plan.ts
  // deferPlanRegeneration) — zusammen mit ggf. mehreren PDF-Extraktionen
  // oben hätte ein synchron abgewarteter Regenerierungs-Aufruf reales
  // Risiko für ein FUNCTION_INVOCATION_TIMEOUT. Ergebnis ist danach auf
  // /plan sichtbar, nicht mehr in dieser Fehlermeldung.
  const hasNewKnowledge = Boolean(pastedText) || historySuccessCount > 0 || hasPhasePlan || anweisungenGeaendert;
  if (hasNewKnowledge) {
    deferPlanRegeneration(user.sub, "vom Coach aktualisiert");
  }

  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/profil");
  revalidatePath("/kennenlernen");
  revalidatePath("/coach");

  if (errors.length > 0) {
    redirect(`${returnTo}?error=${encodeURIComponent(errors.join(" | "))}`);
  } else if (returnTo === "/profil") {
    redirect(`${returnTo}?saved=1`);
  }
}

export async function deleteMemoryEntryAction(id: string) {
  const user = await requireUser();
  await deleteMemoryEntry(user.sub, id);
  revalidatePath("/profil");
  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/coach");
}

/** Eine ganze Messreihe (components/profil/Messreihen.tsx). Einen einzelnen Wert loescht der Coach mit log_health_metric. */
export async function deleteMessreiheAction(groesse: string) {
  const user = await requireUser();
  await loescheMesswerte(user.sub, groesse);
  revalidatePath("/profil");
  revalidatePath("/coach");
}

// Setzt den Athleten auf den generierten Standardplan zurück, indem der
// individuelle Phasenplan (planned_workouts) geleert wird.
export async function clearCustomPlanAction() {
  const user = await requireUser();
  // Uhr-Einträge der bisherigen Zeilen entfernen, BEVOR sie gelöscht werden
  // (danach wären garminWorkoutId/garminScheduleId weg) — best effort, siehe
  // lib/plan.ts regeneratePlanFromFullContext für dasselbe Muster.
  const oldWorkouts = await getPlannedWorkouts(user.sub);
  try {
    await removeStaleWatchEntries(user.sub, oldWorkouts);
  } catch (err) {
    console.error(`clearCustomPlanAction: removeStaleWatchEntries fehlgeschlagen für User ${user.sub}:`, err);
  }
  // Vereinbarungen VOR dem Leeren aufheben: replacePlannedWorkouts verschont
  // gepinnte Tage seit dem Pin-Schutz ausdruecklich — ohne dieses clearPins
  // bliebe ausgerechnet beim "Zurueck zum Standard-Plan" ein Rest der
  // individuellen Absprachen stehen und der Knopf haielte sein Versprechen
  // nicht.
  await clearPins(user.sub);
  // Ab heute leeren; die vergangenen Tage bleiben als Aufzeichnung stehen
  // (Soll-Ist-Vergleich, siehe lib/plan.ts getPlanAdherence).
  await mitPlanProtokoll(user.sub, { quelle: "einstellung", grund: "Auf /plan zum Standardplan zurückgesetzt" }, () =>
    replacePlannedWorkouts(user.sub, [], todayIsoZurich()),
  );
  // Auch die vom Coach zuletzt bestimmte Phase zurücksetzen — sonst bliebe
  // nach der Rückkehr zum Standardplan ein veralteter AI-Phasen-Titel stehen,
  // der nicht mehr zum jetzt wieder generischen Plan passt (siehe
  // lib/plan.ts resolveCurrentPhase: null lässt die Rotation greifen).
  await updateAthleteProfile(user.sub, { planPhaseLabel: null, planPhaseFocus: null, planPhaseWoche: null, planMacroOutlook: null });
  revalidatePath("/");
  revalidatePath("/plan");
}

// Manueller "Plan jetzt mit dem Coach abgleichen"-Button auf /plan — löst
// dieselbe Neuplanung aus wie ein Chat-Tool-Aufruf oder eine /profil-
// Änderung, aber direkt von der Seite aus, ohne Umweg über den Chat. Läuft
// ebenfalls über deferPlanRegeneration (Hintergrund), Ergebnis erscheint
// nach kurzer Zeit oben auf /plan (Erfolg mit Zeitstempel oder Fehler).
// forcePush=true: ein bewusster Klick auf diesen Button ist genauso eine
// explizite Freigabe wie ein Chat-Tool-Aufruf (siehe lib/planTool.ts).
export async function regeneratePlanNowAction() {
  const user = await requireUser();
  deferPlanRegeneration(user.sub, "manuell auf /plan angestossen", true);
  revalidatePath("/plan");
}

// Wettkämpfe von der /plan-Seite aus pflegen. Bis hierher gab es dafür
// ÜBERHAUPT KEINEN Weg: addRace war toter Code, kein Formular, kein Werkzeug —
// und damit lief die gesamte Tapering-/A-B-C-Logik aus dem Framework
// dauerhaft ins Leere. Der Coach kann dasselbe jetzt auch im Gespräch
// (lib/raceTool.ts), aber ein Termin ist ein Fakt, den man auch einfach
// eintragen können muss.
export async function addRaceAction(formData: FormData) {
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim();
  // Nicht blind casten: ein manipulierter POST oder eine DB-Korrektur mit
  // einem anderen Wert liefert sonst undefined als CSS-Klasse auf /plan, und
  // computeTaper faellt stillschweigend in den A-Zweig (voller Taper fuer
  // einen Trainingswettkampf). Das Chat-Werkzeug validiert laengst per enum.
  const rawPriority = String(formData.get("priority") ?? "B");
  const priority = (["A", "B", "C"] as const).find((p) => p === rawPriority) ?? "B";
  const note = String(formData.get("note") ?? "").trim();
  // Abschnitt 18: ein Trainingslager ist derselbe Art von Kalendermarker wie
  // ein Wettkampf, hat aber die umgekehrte Wirkung — Volumen hoch statt Taper.
  const istLager = String(formData.get("kind") ?? "") === "trainingslager";
  const endDate = String(formData.get("endDate") ?? "").trim();
  if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    redirect("/plan?raceError=" + encodeURIComponent("Name und Datum werden gebraucht."));
  }
  // R-85: eine MX-Rennserie ist ein Kalendermarker wie das Lager — erstes bis letztes
  // Rennen. Dieselbe Pruefung wie das Werkzeug (lib/rennserie.ts rennserieFehler).
  if (String(formData.get("kind") ?? "") === "rennserie") {
    const [profil, bestehende] = await Promise.all([getAthleteProfile(user.sub), getRennserien(user.sub)]);
    const fehler = rennserieFehler({ sport: profil.sport, von: date, bis: endDate, bestehende });
    if (fehler) redirect("/plan?raceError=" + encodeURIComponent(fehler));
    await addRace(user.sub, { name, date, priority: "C", sport: "mx", note: note || undefined, kind: "rennserie", endDate, vorbereitung: null });
    deferPlanRegeneration(user.sub, `Rennserie "${name}" eingetragen`, true);
    revalidatePath("/plan");
    return;
  }
  if (istLager && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    redirect("/plan?raceError=" + encodeURIComponent("Fuer ein Trainingslager brauche ich auch das Enddatum."));
  }
  if (istLager && endDate < date) {
    redirect("/plan?raceError=" + encodeURIComponent("Das Enddatum liegt vor dem Startdatum."));
  }
  const profile = await getAthleteProfile(user.sub);
  // 16.3: geprueft statt gecastet, und fuer Einsteiger gar nicht erst
  // uebernommen — das Feld erscheint dort nicht im Formular, ein manipulierter
  // POST soll die Schranke aber auch nicht umgehen koennen.
  const rawVorbereitung = String(formData.get("vorbereitung") ?? "");
  const vorbereitung =
    profile.level !== "einsteiger" && !istLager && istVorbereitungstyp(rawVorbereitung) ? rawVorbereitung : null;
  // Die Sportart des Wettkampfs steht nur bei Hybrid-Athleten im Formular.
  // Ohne Auswahl (oder bei einem unbekannten Wert) gilt die Hauptsportart.
  const rawSport = String(formData.get("sport") ?? "");
  const sport = istSport(rawSport) && [profile.sport, ...profile.secondarySports].includes(rawSport) ? rawSport : profile.sport;
  const neueId = await addRace(user.sub, {
    name,
    date,
    // "C" loest keinen Taper aus (computeTaper) — richtig fuer ein Lager, dort
    // steuert kind die Wirkung.
    priority: istLager ? "C" : priority,
    sport,
    note: note || undefined,
    kind: istLager ? "trainingslager" : "wettkampf",
    endDate: istLager ? endDate : null,
    vorbereitung,
  });
  // Ein neuer Wettkampf verschiebt Blockstruktur und Tapering — der Plan muss
  // sich daran ausrichten, sonst steht der Termin nur dekorativ im Kalender.
  deferPlanRegeneration(user.sub, `${istLager ? "Trainingslager" : "Wettkampf"} "${name}" eingetragen`, true);
  // Die Strecke gleich suchen (Entscheid b, AUFTRAG-STRECKE-UND-HOEHENMETER.md).
  // Ob es angebracht ist (A/B, Strecken-Sportart, kein Lager), entscheidet die
  // Route selbst — hier wird nur angestossen.
  if (!istLager) stosseStreckensucheAn(user.sub, neueId);
  revalidatePath("/plan");
}

export async function deleteRaceAction(raceId: string) {
  const user = await requireUser();
  // Der Rueckgabewert entscheidet, ob ueberhaupt etwas geloescht wurde. Ohne
  // ihn loeste ein Klick auf eine bereits entfernte Zeile — Doppelklick,
  // zweiter Tab, veraltete Seite — einen vollen Neuaufbau aus, obwohl sich
  // nichts geaendert hat. Der Werkzeug-Zwilling macht es richtig
  // (lib/raceTool.ts: `const ok = await deleteRace(...); if (!ok) return ...`).
  // Eine Rennserie (R-85) loescht derselbe Knopf — der Grund im Protokoll sagt, was es war.
  const serie = (await getRennserien(user.sub)).some((s) => s.id === raceId);
  const ok = await deleteRace(user.sub, raceId);
  if (ok) deferPlanRegeneration(user.sub, serie ? "Rennserie entfernt" : "Wettkampf entfernt", true);
  revalidatePath("/plan");
}

/**
 * Einen Termin absagen oder die Absage zuruecknehmen.
 *
 * ABSAGEN STATT LOESCHEN ist der Normalfall, wenn ein Spiel ausfaellt: der
 * Termin bleibt sichtbar und gekennzeichnet, faellt aber sofort aus Taper,
 * Makrozyklus und Planung. "Entfernen" daneben bleibt fuer den anderen Fall —
 * der Termin haette gar nicht dastehen sollen.
 *
 * Kommt er aus einem Wettkampfkalender, waere Loeschen ohnehin wirkungslos:
 * der naechste Abgleich legte ihn Minuten spaeter wieder an.
 */
export async function setRaceCancelledAction(raceId: string, abgesagt: boolean, formData?: FormData) {
  const user = await requireUser();
  const grund = typeof formData?.get("grund") === "string" ? String(formData.get("grund")) : null;
  // Wie bei deleteRaceAction: nur bei einer echten Aenderung neu planen. Ein
  // Doppelklick oder eine veraltete Seite soll keinen Neuaufbau ausloesen.
  const ok = await setRaceCancelled(user.sub, raceId, abgesagt, grund);
  if (ok) deferPlanRegeneration(user.sub, abgesagt ? "Wettkampf abgesagt" : "Absage zurückgenommen", true);
  revalidatePath("/plan");
}

/**
 * Streckenprofil zu einem Wettkampf hinterlegen (13.5 Fueling entlang der
 * Strecke, 7.3 Pacing je Abschnitt).
 *
 * Die GPX-Datei wird im BROWSER gelesen (components/CourseUpload.tsx) und nur
 * die ausgeduennte Punktfolge geschickt — eine Marathon-Aufzeichnung ist rund
 * 3.5 MB und liegt damit an Vercels nicht konfigurierbarer Grenze fuer
 * Anfragekoerper. Das Profil selbst wird trotzdem HIER gebaut, nicht im
 * Browser: die Zahlen, auf die der Coach spaeter steuert, entstehen
 * serverseitig.
 */
export async function uploadRaceCourseAction(
  raceId: string,
  dateiname: string,
  punkte: { lat: number; lon: number; ele: number | null }[],
): Promise<{ ok: boolean; text: string }> {
  const user = await requireUser();

  const rennen = (await getRaces(user.sub)).find((r) => r.id === raceId);
  if (!rennen) return { ok: false, text: "Wettkampf nicht gefunden." };

  if (!Array.isArray(punkte) || punkte.length < 2) {
    return { ok: false, text: "Die Datei enthält keine verwertbare Strecke." };
  }
  if (punkte.length > 60_000) {
    return { ok: false, text: "Zu viele Streckenpunkte — bitte eine vereinfachte Streckendatei nehmen." };
  }
  // Nicht dem Browser glauben: Koordinaten werden hier erneut geprueft.
  const sauber = punkte.filter(
    (p) =>
      typeof p?.lat === "number" &&
      typeof p?.lon === "number" &&
      Number.isFinite(p.lat) &&
      Number.isFinite(p.lon) &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lon) <= 180 &&
      (p.ele === null || (typeof p.ele === "number" && Number.isFinite(p.ele))),
  );
  if (sauber.length < 2) return { ok: false, text: "Die Streckenpunkte sind unbrauchbar." };

  const profil = baueStreckenprofil(sauber, {
    dateiname: dateiname.slice(0, 120),
    quelle: "trkpt",
  });
  if (!profil) return { ok: false, text: "Aus der Datei liess sich kein Streckenprofil ableiten." };

  await setRaceCourse(user.sub, raceId, profil);
  revalidatePath("/plan");
  // Phase 3: liegt das Rennen im 16-Wochen-Fenster, plant der Coach auf die
  // Strecke neu (lib/streckenSucheAblauf.ts).
  const neuGeplant = await planeNachStreckeNeu(user.sub, raceId);

  const hm = profil.hatHoehen ? `, ${profil.hmAuf} Hm auf / ${profil.hmAb} Hm ab` : " (ohne Hoehendaten)";
  return {
    ok: true,
    text:
      `Strecke hinterlegt: ${(profil.distanzM / 1000).toFixed(2)} km${hm}.` +
      (profil.hinweise.length ? ` ${profil.hinweise.join(" ")}` : "") +
      (neuGeplant ? " Der Plan wird im Hintergrund darauf ausgerichtet." : ""),
  };
}

/** Nimmt die Strecke vom Wettkampf und aus Garmin Connect. Gibt einen Hinweis zurueck, wenn sie dort liegen blieb. */
export async function deleteRaceCourseAction(raceId: string): Promise<string> {
  const user = await requireUser();
  const { hinweis } = await entferneRennstrecke(user.sub, raceId);
  revalidatePath("/plan");
  return hinweis;
}

// «Strecke auf die Uhr» (lib/garminStrecke.ts). Die Antwort steht unter dem
// Knopf (components/StreckeAufUhr.tsx); an der Seite aendert sich nichts.
export async function sendeRennstreckeAction(raceId: string): Promise<{ ok: boolean; text: string }> {
  const user = await requireUser();
  return sendeRennstrecke(user.sub, raceId);
}

export async function sendeEinheitStreckeAction(activityId: string): Promise<{ ok: boolean; text: string }> {
  const user = await requireUser();
  return sendeEinheitStrecke(user.sub, activityId);
}

// Manueller Einzel-Push/-Entfernen einer Tageseinheit auf /plan (siehe
// lib/garminWorkouts.ts) — das Ergebnis (Erfolg oder Fehler) wird direkt auf
// der Zeile selbst sichtbar (watchStatus/watchPushError), kein Redirect mit
// Query-Fehler nötig, dasselbe Muster wie plan_last_regeneration_error.
export async function pushWorkoutToWatchAction(workoutId: string) {
  const user = await requireUser();
  const workout = await getPlannedWorkoutById(user.sub, workoutId);
  // Nur noch watchEligible prüfen: die Schrittfolge muss NICHT mehr vorliegen,
  // sie wird beim Push erzeugt, falls sie fehlt (lib/watchStepGen.ts).
  if (workout?.watchEligible) {
    await pushWorkoutToWatch(user.sub, {
      id: workout.id,
      title: workout.title,
      detail: workout.detail,
      date: workout.date,
      watchEligible: workout.watchEligible,
      watchPlan: workout.watchPlan,
      garminWorkoutId: workout.garminWorkoutId,
      garminScheduleId: workout.garminScheduleId,
      startTime: workout.startTime,
      durationMin: workout.durationMin,
      arbeitMin: workout.arbeitMin,
      sessionTyp: workout.sessionTyp,
    });
  }
  revalidatePath("/plan");
}

export async function removeWorkoutFromWatchAction(workoutId: string) {
  const user = await requireUser();
  const workout = await getPlannedWorkoutById(user.sub, workoutId);
  if (workout) {
    await removeWorkoutFromWatch(user.sub, {
      id: workout.id,
      garminWorkoutId: workout.garminWorkoutId,
      garminScheduleId: workout.garminScheduleId,
    });
  }
  revalidatePath("/plan");
}

// Garmin-Verbindungseinstellung (/verbindungen): watch-eligible Einheiten
// nach jeder Plan-Regenerierung automatisch pushen, oder erst nach manueller
// Freigabe auf /plan (siehe repo.ts getGarminAutoPush, lib/plan.ts
// regeneratePlanFromFullContext). Default aus, da dies das echte Garmin-
// Konto über die unoffizielle Anbindung mutiert (siehe lib/garminConnect.ts).
export async function updateGarminAutoPushAction(formData: FormData) {
  const user = await requireUser();
  const enabled = formData.get("garminAutoPush") === "on";
  await setGarminAutoPush(user.sub, enabled);
  revalidatePath("/verbindungen");
}

/** Der Schalter "nach dem Training in die Strava-Beschreibung" (lib/stravaBeschreibung.ts). */
export async function updateStravaBeschreibungAction(formData: FormData) {
  const user = await requireUser();
  await setStravaBeschreibungAn(user.sub, formData.get("stravaBeschreibungAn") === "on");
  revalidatePath("/verbindungen");
}

/**
 * Verschiebt eine Datenquelle in der Wunsch-Reihenfolge an die Position ihres
 * sichtbaren Nachbarn.
 *
 * Bewusst hoch/runter statt Ziehen-und-Ablegen: das funktioniert ohne
 * JavaScript, auf dem Handy zuverlässig und ist als Server Action in wenigen
 * Zeilen korrekt — die Reihenfolge ist eine Einstellung, die man einmal setzt,
 * kein Werkzeug für den täglichen Gebrauch.
 *
 * Das Formular schickt den SICHTBAREN Nachbarn mit; die eigentliche
 * Verschiebung macht `verschiebeQuelle` (lib/sourcePriority.ts) — dort steht
 * auch, warum "einen Platz weiter" der falsche Schritt wäre und warum
 * ausgeschnitten statt getauscht wird. Hier bleibt nur die Zuständigkeit
 * dieser Datei: laden, speichern, Seiten neu bauen.
 *
 * Gespeichert wird IMMER die vollständige, aufgelöste Liste. Damit steht auch
 * für Quellen, die der Athlet nie angefasst hat, ein expliziter Rang in der
 * Datenbank, statt dass sie beim nächsten Lesen erneut hinten angehängt werden.
 */
export async function moveSourcePriorityAction(formData: FormData) {
  const user = await requireUser();
  const quelle = String(formData.get("quelle") ?? "");
  const nachbar = String(formData.get("nachbar") ?? "");
  const richtung = formData.get("richtung") === "runter" ? "runter" : "hoch";

  const neu = verschiebeQuelle(await getSourceOrder(user.sub), quelle, nachbar, richtung);
  if (!neu) return; // nichts zu tun oder Eingabe passt nicht zusammen
  await updateAthleteProfile(user.sub, { sourcePriority: neu });

  // Die Reihenfolge wirkt auf jede Seite, die Trainings- oder
  // Gesundheitsdaten zeigt — nicht nur auf /verbindungen.
  revalidatePath("/verbindungen");
  revalidatePath("/");
  revalidatePath("/analytics");
}

/** Zurück auf die Werkseinstellung (Geräte zuerst, Portale zuletzt). */
export async function resetSourcePriorityAction() {
  const user = await requireUser();
  await updateAthleteProfile(user.sub, { sourcePriority: null });
  revalidatePath("/verbindungen");
  revalidatePath("/");
  revalidatePath("/analytics");
}

// Bestätigung liegt beim Client (components/ResetCoachButton.tsx, window.confirm)
// — die Aktion selbst löscht sofort, ohne Rückfrage.
export async function resetCoachKnowledgeAction() {
  const user = await requireUser();
  // Uhr-Einträge zuerst entfernen: resetCoachKnowledge löscht die
  // planned_workouts-Zeilen und damit die Garmin-IDs, mit denen sich die
  // Termine überhaupt noch löschen liessen. Ohne diesen Schritt blieben die
  // Trainings auf der Uhr des Athleten stehen, obwohl der Plan in der App
  // weg ist — best effort, ein Garmin-Fehler darf den Reset nicht blockieren.
  try {
    await removeStaleWatchEntries(user.sub, await getPlannedWorkouts(user.sub));
  } catch (err) {
    console.error(`resetCoachKnowledgeAction: Uhr-Aufräumen fehlgeschlagen für ${user.sub}:`, err);
  }
  await resetCoachKnowledge(user.sub);
  revalidatePath("/");
  revalidatePath("/plan");
  revalidatePath("/profil");
  revalidatePath("/coach");
  // Die Einrichtung uebernimmt ab Schritt 3 (resetCoachKnowledge setzt
  // setup_schritt auf "koerper"); /kennenlernen leitet ohnehin nur noch dorthin.
  redirect("/einrichten");
}

export async function updateMorningBriefingAction(formData: FormData) {
  const user = await requireUser();
  const enabled = formData.get("morningBriefingEnabled") === "on";
  // Leeres Feld bleibt leer und bedeutet "keine Untergrenze" — das Briefing
  // geht dann, sobald die Uhr das Aufstehen erkennt (Nacht abgeschlossen +
  // ~20 Min wach, siehe lib/engines/wake.ts). Früher wurde hier stillschweigend
  // auf "07:00" zurückgefallen, wodurch sich diese Option gar nicht einstellen
  // liess. Der eigene "Uhrzeit löschen"-Button existiert, weil sich ein
  // natives <input type="time"> je nach Browser/Handy kaum leeren lässt.
  const time =
    formData.get("clearMorningTime") != null ? "" : (formData.get("morningBriefingTime")?.toString().trim() ?? "");
  // «spätestens um» schickt nur die Seite mit, die das Feld zeigt (/coach); ohne das Feld bleibt es, wie es ist.
  const spaetestens = formData.get("morningBriefingLatest")?.toString().trim();
  await updateAthleteProfile(user.sub, {
    morningBriefingEnabled: enabled,
    morningBriefingTime: time,
    ...(spaetestens != null && (spaetestens === "" || istUhrzeit(spaetestens)) ? { morningBriefingLatest: spaetestens ? normalisiereUhrzeit(spaetestens) : null } : {}),
  });
  revalidatePath("/profil");
  revalidatePath("/verbindungen");
  // Der Schalter steht seit dem 15.09.2026 im Coach-Chat.
  revalidatePath("/coach");
}

/**
 * Einwilligung in Zyklusdaten erteilen oder widerrufen.
 *
 * ── WARUM DAS EIN EIGENES FORMULAR IST ─────────────────────────────────────
 *
 * Art. 9 DSGVO verlangt eine AUSDRUECKLICHE Einwilligung fuer besondere
 * Kategorien — sie darf nicht in einer allgemeinen Zustimmung mitlaufen und
 * nicht als Nebenwirkung einer anderen Einstellung entstehen. Ein eigener
 * Schalter mit eigenem Text ist die einfachste Form, die das erfuellt.
 *
 * Der Widerruf LOESCHT die Daten (setzeZyklusEinwilligung, dort die Reihenfolge
 * beachten) — eine zurueckgezogene Einwilligung, nach der die Daten liegen
 * bleiben, ist keine.
 */
export async function updateZyklusEinwilligungAction(formData: FormData) {
  const user = await requireUser();
  const erteilt = formData.get("cycleConsent") === "on";
  await setzeZyklusEinwilligung(user.sub, erteilt);
  // Sofort wirksam statt erst nach 60 Sekunden — beim ERTEILEN, damit der
  // naechste Aufruf schon gepinnt laeuft, und beim WIDERRUF, damit die
  // Drosselung nicht laenger als noetig anliegt.
  vergissZyklusEinwilligung(user.sub);
  revalidatePath("/profil");
}

export async function savePerformanceSettingsAction(formData: FormData) {
  const user = await requireUser();
  // Lesen, pruefen und unter der Sperre schreiben steht in
  // lib/schwellenFormular.ts — dort laesst es sich gegen die Datenbank
  // pruefen. Hier bleibt, wer angemeldet ist.
  await speichereSchwellenFormular(user.sub, formData);
  revalidatePath("/analytics");
}

// Meldet die App bei Strava für Push-Benachrichtigungen an (siehe
// lib/stravaWebhook.ts) — danach meldet Strava jede neue Aktivität von sich
// aus, statt dass die App nachfragen muss.
export type StravaPushState = { ok: boolean; message: string } | null;

/**
 * DIESE ZWEI AKTIONEN GELTEN FUER DIE GANZE ANWENDUNG, nicht fuer ein Konto.
 *
 * Eine Strava-Anmeldung gibt es pro App genau einmal; `ensureStravaSubscription`
 * loescht dabei eine bestehende Anmeldung auf eine andere Adresse. Bisher
 * genuegte dafuer `requireUser()` — jeder Athlet mit Strava-Verbindung konnte
 * die Sofort-Benachrichtigung fuer ALLE anderen abschalten oder umhaengen.
 * Das ist keine Einstellung, das ist Betrieb.
 */
const NUR_ADMIN: StravaPushState = {
  ok: false,
  message: "Das richtet der Betreiber der App einmal für alle ein.",
};

export async function enableStravaPushAction(_prev: StravaPushState, _formData: FormData): Promise<StravaPushState> {
  if (!(await istAdmin())) return NUR_ADMIN;
  try {
    const { ensureStravaSubscription } = await import("./stravaWebhook");
    const { id, callbackUrl, recreated } = await ensureStravaSubscription();
    return {
      ok: true,
      message: recreated
        ? `Aktiv (Nr. ${id}). Eine ältere Anmeldung auf eine andere Adresse wurde ersetzt. Rückruf-Adresse: ${callbackUrl}`
        : `Aktiv (Nr. ${id}). Strava meldet neue Aktivitäten jetzt sofort an ${callbackUrl}`,
    };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Unbekannter Fehler." };
  }
}

export async function checkStravaPushAction(_prev: StravaPushState, _formData: FormData): Promise<StravaPushState> {
  if (!(await istAdmin())) return NUR_ADMIN;
  try {
    const { listStravaSubscriptions, stravaCallbackUrl } = await import("./stravaWebhook");
    const subs = await listStravaSubscriptions();
    const expected = stravaCallbackUrl();
    const match = subs.find((s) => s.callback_url === expected);
    if (match) return { ok: true, message: `Aktiv (Nr. ${match.id}) für ${expected}` };
    if (subs.length > 0) {
      return {
        ok: false,
        message: `Es besteht eine Anmeldung, aber auf eine andere Adresse (${subs.map((s) => s.callback_url).join(", ")}). Erwartet: ${expected}. Klick auf "Aktivieren" ersetzt sie.`,
      };
    }
    return { ok: false, message: "Noch keine Anmeldung vorhanden — auf 'Aktivieren' klicken." };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : "Unbekannter Fehler." };
  }
}

// Lässt den Coach die Ernährungs-Tagesziele aus dem echten Athletenkontext
// ableiten (siehe lib/nutritionStore.ts) — bewusst per Klick und nicht
// automatisch beim Seitenaufruf, damit /ernaehrung nicht bei jedem Öffnen
// einen Modellaufruf auslöst.
export async function deriveNutritionTargetsAction() {
  const user = await requireUser();
  // Jeder Klick ist ein Modellaufruf (bei unplausibler Antwort zwei), und
  // anders als der Tages-Refresh gibt es hier keinen Frische-Kurzschluss.
  // Fuenf in zehn Minuten reichen fuer jedes Nachjustieren.
  const drossel = await pruefeUndZaehle("ernaehrung", user.sub, ERNAEHRUNG_REGEL);
  if (!drossel.erlaubt) {
    console.warn(`Naehrwert-Ziele fuer ${user.sub}: gedrosselt (${drossel.sperreSekunden}s).`);
    revalidatePath("/ernaehrung");
    return;
  }
  await deriveNutritionTargets(user.sub);
  revalidatePath("/ernaehrung");
}

// Nur den Tagesbedarf nachziehen — wird von /ernaehrung automatisch
// ausgelöst, sobald sich das Training des Tages geändert hat. Bewusst eine
// eigene, billigere Aktion als die Erstberechnung.
export async function refreshDailyNutritionTargetAction() {
  const user = await requireUser();
  // Ruht der Sync, zeigt /ernaehrung den Stand bis zu seinem Ende
  // (lib/sichtgrenze.ts) und zieht keinen Tagesbedarf nach: der kaeme aus dem
  // Training von heute und kostete ein Modell, waehrend der Coach pausiert.
  const { ladeSicht } = await import("./sichtgrenze");
  if ((await ladeSicht(user.sub)).bis) return;
  // Der Frische-Kurzschluss in lib/nutritionStore.ts verhindert den Aufruf im
  // Normalfall — die Drossel faengt den Rest (ein Skript, das die Seite laedt).
  const drossel = await pruefeUndZaehle("ernaehrung", user.sub, ERNAEHRUNG_REGEL);
  if (!drossel.erlaubt) {
    revalidatePath("/ernaehrung");
    return;
  }
  await refreshDailyNutritionTarget(user.sub);
  revalidatePath("/ernaehrung");
}

/**
 * R-35: das Wochenskelett aufheben.
 *
 * Eigene Aktion statt eines Felds im grossen Profil-Formular: das Formular
 * schreibt viele Felder auf einmal, und ein versehentlich mitgesendetes
 * "leeres Skelett" wuerde die Vereinbarung stillschweigend loeschen. Aufheben
 * muss eine bewusste Handlung sein — dieselbe Ueberlegung wie beim eigenen
 * "Uhrzeit loeschen"-Knopf.
 *
 * GEAENDERT wird bewusst nur im Chat (update_athlete_settings): eine Struktur
 * wird ausgehandelt, nicht in ein Formular getippt.
 */
export async function clearTrainingSkeleton() {
  const user = await requireUser();
  // Feste Regeln und Makroplan bleiben (lib/skeleton.ts nurRegelnUndMakroplan).
  await updateAthleteProfile(user.sub, { trainingSkeleton: nurRegelnUndMakroplan((await getAthleteProfile(user.sub)).trainingSkeleton) });
  // Das Skelett geht in den Standardrhythmus ein (R-35) — die alte Saat traegt
  // also noch die aufgehobene Struktur.
  await verwerfeVeralteteSaat(user.sub);
  // Der Plan folgt dem Skelett — hebt man es auf, muss er neu entstehen,
  // sonst bleibt die alte Struktur stehen und niemand versteht warum.
  deferPlanRegeneration(user.sub, "Wochenskelett aufgehoben", true);
  revalidatePath("/profil");
  revalidatePath("/plan");
}

// ── KONTO-SELBSTVERWALTUNG ──────────────────────────────────────────────────
//
// Bis hierher konnte der Athlet sein Passwort nicht wechseln, keine Sitzung
// widerrufen und sein Konto nicht selbst loeschen — bei einem Cookie mit 30
// Tagen Laufzeit und Gesundheitsdaten dahinter.

export type KontoState = { ok: boolean; text: string } | null;

export async function wechslePasswortAction(_prev: KontoState, formData: FormData): Promise<KontoState> {
  // requireExistingUser, NICHT requireUser — siehe die Begründung an
  // alleGeraeteAbmeldenAction darunter. Hier ist die Lücke kleiner (es
  // braucht zusätzlich das alte Passwort), aber ein widerrufenes Cookie hat
  // in der Kontoverwaltung nichts verloren.
  const user = await requireExistingUser();
  const alt = formData.get("altesPasswort")?.toString() ?? "";
  const neu = formData.get("neuesPasswort")?.toString() ?? "";
  const { wechslePasswort } = await import("./passwordReset");
  const r = await wechslePasswort(user.sub, alt, neu);
  if (!r.ok) return { ok: false, text: r.fehler };
  // Kein frisches Cookie noetig: gemessen (scripts/phase2-widerruf.mjs) meldet
  // ein Wechsel ueber die eigene Sitzung die ANDEREN Geraete ab und laesst
  // dieses angemeldet. Der frueher noetige Neuausstellung entfaellt damit.
  return { ok: true, text: "Passwort geändert. Alle anderen Geräte wurden abgemeldet." };
}

/**
 * Alle anderen Geräte abmelden.
 *
 * ── WARUM requireExistingUser UND NICHT requireUser ───────────────────────
 * Diese Funktion war von genau der Partei aushebelbar, gegen die sie gebaut
 * ist. requireUser prüft nur die Signatur des Cookies, nie die
 * Widerrufs-Version. Mit einem abgeflossenen Cookie (ver=3, in der Datenbank
 * nach einem Widerruf ver=4) lief das so:
 *
 *   1. Der Halter des alten Cookies ruft diese Aktion auf — requireUser
 *      lässt ihn durch.
 *   2. meldeAlleGeraeteAb setzt die Version auf 5.
 *   3. neuesCookie liest die NEUE Version frisch aus der Datenbank und gibt
 *      sie IHM als frisches, gültiges Cookie.
 *
 * Ergebnis: der Angreifer ist drin, und der rechtmässige Athlet, der gerade
 * eben widerrufen hatte, ist draussen. Aus "Angreifer raus" wurde "Angreifer
 * drin, Besitzer raus". Dasselbe nach einem Passwortwechsel — das neue
 * Passwort wird auf diesem Weg gar nicht gebraucht.
 *
 * Für den rechtmässigen Aufrufer ändert sich nichts: er trägt per Definition
 * die passende Version, kommt durch, und neuesCookie läuft unverändert.
 */
export async function alleGeraeteAbmeldenAction(_prev: KontoState, _formData: FormData): Promise<KontoState> {
  const user = await requireExistingUser();
  const { meldeAlleGeraeteAb } = await import("./passwordReset");
  await meldeAlleGeraeteAb(user.sub);
  // Kein frisches Cookie noetig: signOut mit scope "others" laesst das eigene
  // Geraet angemeldet, und ein eigenes Sitzungs-Cookie gibt es nicht mehr.
  return { ok: true, text: "Alle anderen Geräte sind abgemeldet. Dieses hier bleibt angemeldet." };
}

/**
 * Loescht das eigene Konto samt allem, was daran haengt.
 *
 * Verlangt das Passwort UND die getippte E-Mail-Adresse: das ist der einzige
 * unwiderrufliche Knopf, den ein Athlet selbst hat. Die Kaskade im Schema
 * raeumt 19 Fremdschluessel ab (Trainings, Gesundheitsdaten, Gedaechtnis,
 * Chat, Verbindungen samt Tokens) — nachgewiesen beim Loeschen eines echten
 * Kontos.
 *
 * WAS NICHT MITGEHT und deshalb im Text steht: Trainings, die bereits auf der
 * Garmin-Uhr liegen, die erteilten App-Freigaben bei Strava/Garmin und der
 * Telegram-Chatverlauf. Das liegt ausserhalb dieser Datenbank.
 */
export async function loescheEigenesKontoAction(_prev: KontoState, formData: FormData): Promise<KontoState> {
  const user = await requireUser();
  const passwort = formData.get("passwort")?.toString() ?? "";
  const bestaetigung = formData.get("bestaetigung")?.toString().trim().toLowerCase() ?? "";
  if (bestaetigung !== user.email.toLowerCase()) {
    return { ok: false, text: "Zum Bestätigen bitte die eigene E-Mail-Adresse eintippen." };
  }
  // Geprueft wird gegen Supabase — dort liegen die Zugangsdaten.
  // public.users.password_hash traegt nur noch einen Platzhalter. Ein Konto
  // ohne Passwort (nur Google) beweist sich ueber eine frische Anmeldung
  // (lib/kontoLoeschen.ts) — bis zum 24.09.2026 konnte es sich gar nicht
  // selbst loeschen.
  const { anmeldeArt, passwortStimmt } = await import("./supabase/konto");
  const { pruefeLoeschFreigabe } = await import("./kontoLoeschen");
  const art = await anmeldeArt(user.sub);
  const mitPasswort = art?.mitPasswort ?? true;
  const freigabe = pruefeLoeschFreigabe({
    mitPasswort,
    passwortStimmt: mitPasswort ? await passwortStimmt(user.email, passwort) : null,
    letzteAnmeldung: art?.letzteAnmeldung ?? null,
    jetzt: new Date(),
  });
  if (!freigabe.ok) return { ok: false, text: freigabe.text };
  // BEIDE Seiten. Bliebe die auth.users-Zeile stehen, koennte sich die
  // Person weiterhin anmelden — mit gueltigem Token, am Proxy vorbei, nur
  // ohne Daten. Ein geloeschtes Konto, das sich noch anmelden kann, ist
  // schlimmer als gar keine Loeschung, weil es wie erledigt aussieht.
  const { loescheKontoUeberall } = await import("./supabase/konto");
  await loescheKontoUeberall(user.sub);
  redirect("/api/auth/logout");
}

/**
 * Setzt ein neues Passwort ueber einen Reset-Link.
 *
 * OHNE Anmeldung — der Zugang ist das Token. Deshalb auch die Drossel: das
 * Token ist zwar 32 zufaellige Bytes und damit nicht ratbar, aber ein
 * ungebremster Endpunkt lädt zum Probieren ein, und Raten kostet uns bcrypt.
 */
export async function setzeNeuesPasswortAction(formData: FormData) {
  const token = formData.get("token")?.toString() ?? "";
  const passwort = formData.get("passwort")?.toString() ?? "";
  const { loeseResetEin } = await import("./passwordReset");
  const r = await loeseResetEin(token, passwort);
  if (!r.ok) {
    redirect(`/passwort-neu?token=${encodeURIComponent(token)}&fehler=${encodeURIComponent(r.fehler)}`);
  }
  redirect("/passwort-neu?ok=1");
}

/**
 * Intervals.icu verbinden — der einzige Anbieter, bei dem der ATHLET den
 * Zugang selbst erzeugt: ein API-Schluessel aus seinen Intervals-Einstellungen.
 * Kein OAuth-Antrag, keine Freigabe durch den Anbieter, nichts, was der
 * Betreiber vorher einrichten muss.
 *
 * Der Schluessel wird GEPRUEFT, bevor er gespeichert wird. Sonst entstuende
 * eine Verbindung, die auf /verbindungen wie eine funktionierende aussieht und
 * bei jedem Push scheitert — dieselbe Ueberlegung wie „kein Konto ohne
 * zugestellte Mail".
 */
export async function connectIntervalsAction(formData: FormData) {
  const user = await requireUser();
  const ziel = indoorZiel(formData, "intervals");
  const key = formData.get("apiKey")?.toString().trim() ?? "";
  if (!key) redirect(ziel.bleib("error=Bitte den API-Schlüssel eintragen."));

  const { pruefeIntervalsSchluessel } = await import("./intervals");
  const { encrypt } = await import("./vault");
  let athlet;
  try {
    athlet = await pruefeIntervalsSchluessel(key);
  } catch (err) {
    const text = err instanceof Error ? err.message : "Intervals.icu hat nicht geantwortet.";
    redirect(ziel.bleib(`error=${encodeURIComponent(text)}`));
  }
  await upsertConnection(user.sub, "intervals", {
    accessTokenEnc: encrypt(key),
    externalId: athlet.id,
    // Was der Athlet in Intervals eingestellt hat — beim Verbinden gelesen,
    // damit /verbindungen sagen kann, ob ueberhaupt ein Geraet beliefert wird.
    // Ohne das saehe ein Athlet, bei dem "Upload planned workouts" nicht
    // angehakt ist, eine gruene Verbindung und auf der Uhr nie etwas.
    meta: { name: athlet.name, weitergabe: athlet.weitergabe, geprueftAm: new Date().toISOString() },
  });
  revalidatePath("/verbindungen");
  redirect(ziel.fertig);
}

/**
 * Das Empfinden nach dem Training aus dem Web-Chat (components/coach/RpeSkala.tsx).
 *
 * Dieselbe Skala wie die Knoepfe in Telegram (lib/telegramTasten.ts): ein
 * Tipp schreibt die Zahl direkt an die Einheit, ohne Modell. Entscheid vom
 * 25.09.2026: die Skala in beiden Kanaelen gleich.
 *
 * Ueber userId gefiltert (updateActivityFeedback): eine fremde oder geloeschte
 * Einheit laesst sich nicht bewerten, und der Athlet erfaehrt es.
 */
export async function bewerteEinheitAction(activityId: string, wert: number): Promise<{ ok: boolean; text: string; rueckfrage?: string }> {
  const user = await requireUser();
  const { istRpe, rpeBestaetigung } = await import("./rpeSkala");
  if (!istRpe(wert)) return { ok: false, text: "Bitte eine Zahl von 1 bis 10." };
  if (typeof activityId !== "string" || !/^[0-9a-f-]{36}$/i.test(activityId)) {
    return { ok: false, text: "Diese Einheit gibt es nicht." };
  }
  const { bewerteEinheit } = await import("./rpeAblauf");
  const { ok, rueckfrage } = await bewerteEinheit(user.sub, activityId, wert, "knopf");
  if (!ok) return { ok: false, text: "Diese Einheit gibt es nicht mehr." };
  // Das Empfinden fliesst in Belastung und Ueberlastungspruefung ein.
  revalidatePath("/");
  revalidatePath("/analytics");
  return { ok: true, text: rpeBestaetigung(wert), ...(rueckfrage ? { rueckfrage } : {}) };
}

/**
 * Ein Item der Morgen-Karte aus dem Web-Chat (components/coach/MorgenKarte.tsx).
 *
 * Dieselbe Karte wie in Telegram (26.09.2026), dieselbe Regel, welcher Morgen
 * noch offen ist (morgenKarteOffen), und derselbe Schreibweg wie das Werkzeug
 * des Coachs (lib/morgenKarteSpeichern.ts) — ohne Modell.
 */
export async function setzeMorgenItemAction(
  datum: string,
  schluessel: string,
  wert: number,
  /** Er antwortet damit auf die Rueckfrage zu dieser Zahl (R-130). */
  antwort = false,
): Promise<{ ok: true; nachfrage: MorgenKartenSchluessel[] } | { ok: false; text: string }> {
  const user = await requireUser();
  const { MORGEN_KARTE, morgenKarteOffen } = await import("./morgenCheck");
  const karte = MORGEN_KARTE.find((k) => k.schluessel === schluessel);
  if (!karte || typeof datum !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) return { ok: false, text: "Unbekannte Frage." };
  const { todayIsoIn } = await import("./time");
  const profil = await getAthleteProfile(user.sub);
  if (!morgenKarteOffen(datum, todayIsoIn(profil.timezone))) return { ok: false, text: "Dieser Morgen ist vorbei." };
  const { speichereMorgenItem } = await import("./morgenKarteSpeichern");
  const r = await speichereMorgenItem(user.sub, datum, karte.schluessel, wert, antwort === true);
  if (!r.ok) return { ok: false, text: r.fehler };
  // Die Items fliessen in Bereitschaft und Ueberlastungspruefung ein.
  revalidatePath("/");
  revalidatePath("/analytics");
  return { ok: true, nachfrage: r.stand.nachfrage ?? [] };
}
