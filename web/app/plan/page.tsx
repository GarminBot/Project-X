/**
 * Die Trainingsplan-Seite in der Klartext-Sprache des Dashboards.
 *
 * REIHENFOLGE: erst die Saison als Zeitstrahl (wo stehe ich im Jahr), dann
 * der Plan als Wochenband (was passiert in den naechsten zwei Wochen), dann
 * der Rueckblick, dann die Verwaltung (Termine, feste Struktur). Rechts, was
 * den Plan steuert: Stand, Abgleich, Rahmen, Hinweise.
 *
 * EINE EINHEIT ZEIGT SICH IM BAND, nicht in einer zweiten Liste darunter —
 * ein Klick auf den Block klappt sie mit Beschreibung und Uhr-Bedienung auf.
 * Die frueher darunter stehende Tagesliste war derselbe Plan ein zweites Mal.
 *
 * DIE DATEN KOMMEN VON EINER STELLE: ladePlanSicht (lib/plan.ts) — dieselbe
 * Aufloesung, die auch der Coach sieht. Die Seite rechnet nichts nach, sie
 * ordnet nur (lib/planKlartext.ts, ohne Datenbank testbar).
 */

import { zielOhneEinrichtung } from "@/lib/mcp/einstieg";
import { hatSpur } from "@/lib/route";
import { zielZustaende } from "@/lib/uhr/zielZustand";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import Link from "next/link";
import { slotLabel, type SkelettRolle } from "@/db/schema";
import { redirect } from "next/navigation";
import { einwilligungsAdresse } from "@/lib/einwilligung";
import { istSport, raceStatus, sportLabel, taperFensterTage } from "@/lib/framework";
import { sportBeispiele } from "@/lib/sportBeispiele";
import { requireExistingUser } from "@/lib/auth";
import {
  addRaceAction,
  clearCustomPlanAction,
  clearTrainingSkeleton,
  deleteRaceAction,
  regeneratePlanNowAction,
  setRaceCancelledAction,
} from "@/lib/actions";
import {
  zyklusAnzeige,
  ladePlanSicht,
  getPlanAdherence,
  getHeuteErledigt,
  planRefreshNeed,
  planVersuchLage,
  phasenAnzeige,
  PLAN_RUECKBLICK_TAGE,
} from "@/lib/plan";
import { BATCH_GEDULD_MS, laufenderBatch } from "@/lib/planBatch";
import { zuletztGeplantAm } from "@/lib/planFenster";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { getActivities, getAthleteProfile, getConnections, getPastPlannedWorkouts, getRaces, getRennserien } from "@/lib/repo";
import { BIKE_PAUSE_MIN_TAGE, rennserieLage, renntageDerSerie, wirksameRennserien } from "@/lib/rennserie";
import { ladeKrankheitsLage } from "@/lib/krankheitLaden";
import { ladeBestaetigteWochen } from "@/lib/planProtokoll";
import { krankheitsHinweis } from "@/lib/krankheitSperre";
import { aktiveTerminTage } from "@/lib/partnerTermine";
import { saisonLage } from "@/lib/saison";
import { mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { berechneTrainingsRealitaet } from "@/lib/trainingsRealitaet";
import { athletenZeile, befundeZeile, planUnvollstaendig, pruefePlan } from "@/lib/planSanity";
import { ohneDokumentVerweise } from "@/lib/internesWissen";
import { baueWochenKontext } from "@/lib/planPruefKontext";
import { beitragKurz, wochenbeitrag, zielName } from "@/lib/wochenbeitrag";
import { ausschlussLabel, normalisiereSkelett, wochenregelLabel } from "@/lib/skeleton";
import { regelText } from "@/lib/festeRegeln";
import { makroInhalt } from "@/lib/makroplan";
import SubmitButton from "@/components/SubmitButton";
import { CourseUpload } from "@/components/CourseUpload";
import { vorbereitungsLage, type Vorbereitungstyp } from "@/lib/mx";
import { shiftIsoDate, todayIsoZurich, wochenMontag } from "@/lib/time";
import { rpeWort } from "@/lib/rpeSkala";
import { LAST_ZEILEN } from "@/lib/trainingLoad";
import { Abschnitt, Kennzahlen, type Kennzahl } from "@/components/analytics/klartext/Rahmen";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { SichtHinweis } from "@/components/SichtHinweis";
import { ladeSicht } from "@/lib/sichtgrenze";
import { fundamentHinweise } from "@/lib/fundament";
import { istOffiziell, streckenMoeglich } from "@/lib/garminWeg";
import { beschwerdenHinweise } from "@/lib/beschwerden";
import { torOffen, torText } from "@/lib/aufnahme";
import { waechterGemeldet } from "@/lib/fundamentWaechterStand";
import Rueckblick, { type RueckblickZeile } from "@/components/plan/Rueckblick";
import { tempoMitLabel } from "@/lib/analyticsShaping";
import GarminNennung from "@/components/GarminNennung";
import { EIGENE_ANGABEN, ausGarminDaten, garminDerEinheit, quelleDerEinheit, quellenDerEinheiten, vereineQuellen, vonGarminGemessen } from "@/lib/garminNennung";
import { nameFuerStil } from "@/lib/coachStil";
import Wochenband from "@/components/plan/Wochenband";
import { mitVideoWahl, schluesselIm } from "@/lib/uebungVideoWahl";
import { ladeVideoLageSicher } from "@/lib/uebungVideoRepo";
import Saisonstrahl from "@/components/plan/Saisonstrahl";
import SaisonLeiste from "@/components/plan/SaisonLeiste";
import {
  baueSaisonLeiste,
  baueSaisonstrahl,
  baueWochenband,
  kurzDatum,
  planSchlagzeile,
  rueckblickBilanz,
  tageText,
  tagMitDatum,
  WOCHENTAG_KURZ,
  WOCHENTAG_LANG,
  wochentagIndex,
  type StrahlEingabe,
} from "@/lib/planKlartext";
import { mitKurzenDaten } from "@/lib/zeitformat";

/** 16.3: Kurzlabel fuer einen hinterlegten, aber noch nicht aktiven Block. */
const VORBEREITUNG_LABEL: Record<Vorbereitungstyp, string> = {
  hoehe: "Höhenlager",
  hitze_kurz: "Hitzeakklimatisierung (kurzfristig)",
  hitze_lang: "Hitzeakklimatisierung (langfristig)",
};

const ROLLE_LABEL: Record<SkelettRolle, string> = {
  schluessel: "Schlüsseleinheit",
  grundlage: "Grundlage",
  athletik: "Athletik / Kraft",
  ruhe: "Ruhetag",
  fix: "Fixtermin",
};

const PRIO_TEXT: Record<string, string> = { A: "A — Saisonhöhepunkt", B: "B — wichtig", C: "C — Trainingswettkampf" };
const WOCHENTAG_INDEX: Record<string, number> = { Mo: 0, Di: 1, Mi: 2, Do: 3, Fr: 4, Sa: 5, So: 6 };

/** Wieviele Einheiten der Rueckblick auflistet — mehr wird eine Tapete. */
const RUECKBLICK_ZEILEN = 7;

export const metadata = { title: "Trainingsplan" };

const eingabe =
  "feld";
const knopfPrimaer =
  "knopf";
const knopfLeise = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink hover:decoration-ink";

// Ohne searchParams war der raceError, auf den lib/actions.ts bei ungültiger
// Eingabe umleitet, unsichtbar — der Athlet sah eine scheinbar wirkungslose
// Seite. Dieselbe Klasse Fehler wie schon einmal auf /kennenlernen.
export default async function PlanPage({ searchParams }: { searchParams: Promise<{ raceError?: string }> }) {
  const { raceError } = await searchParams;
  const user = await requireExistingUser();
  // MIT den abgesagten: diese Seite ist die eine Stelle, an der ein
  // abgesagter Termin sichtbar bleiben SOLL — durchgestrichen und
  // gekennzeichnet, statt spurlos zu verschwinden. Alles, was PLANT, bekommt
  // gleich darunter nur die aktiven.
  const [profile, alleRaces, rennserien] = await Promise.all([
    getAthleteProfile(user.sub),
    getRaces(user.sub, { mitAbgesagten: true }),
    // R-85: die Marker der MX-Rennserien — getRaces liefert sie bewusst nicht.
    getRennserien(user.sub),
  ]);
  // Beispiele der eigenen Sportart (lib/sportBeispiele.ts) — vorher stand fuer alle ein Strassenmarathon.
  const beispiele = sportBeispiele(profile.sport);
  const races = alleRaces.filter((r) => !r.cancelledAt);

  // Fuer JEDES Konto ohne abgeschlossene Einrichtung: sie laeuft auf
  // /einrichten (AUFTRAG-ONBOARDING.md); ohne Sportart, Level und Ziel gibt
  // es hier keinen Plan zu zeigen.
  // Die Einwilligung (lib/einwilligung.ts) kommt VOR allem anderen, auch vor
  // der Einrichtung: ohne sie arbeitet Sniixx nicht mit Gesundheitsdaten.
  const einwilligung = einwilligungsAdresse(profile, "/plan");
  if (einwilligung) redirect(einwilligung);
  if (!profile.coachIntroCompleted) {
    redirect(await zielOhneEinrichtung(user.sub, profile));
  }

  const today = todayIsoZurich();
  // R-85: laeuft eine MX-Rennserie, gilt sie statt der Saisonphase — wie im Coach-Kontext.
  const serienLage = rennserieLage(wirksameRennserien(profile.sport, rennserien), today);

  // Dieselbe reine Funktion wie im Coach-Kontext — kein zweiter Rechenweg.
  const saison = serienLage?.art === "aktiv" ? null : saisonLage({
    races: races.map((r) => ({
      id: r.id,
      name: r.name,
      date: r.date,
      endDate: r.endDate ?? null,
      priority: r.priority as "A" | "B" | "C",
      kind: r.kind ?? null,
      sport: (r.sport as typeof profile.sport | undefined) ?? null,
    })),
    sport: profile.sport,
    level: profile.level,
    memberSince: profile.memberSince,
    today,
  });

  // Laeuft gerade eine Plan-Erstellung ueber die Batches API?
  const batch = await laufenderBatch(user.sub);
  const { laeuftSeitMinuten: laeuftGerade, ohneErgebnis: angestossenOhneErgebnis } = planVersuchLage(profile, BATCH_GEDULD_MS);
  // Ein fertiger Batch wird im proaktiven Lauf abgeholt — auch von hier, wo
  // der Athlet auf das Ergebnis wartet und neu laedt.
  if (batch) dispatchProactiveCheck(user.sub);

  const { plan, roughPlan, macroOutlook, isCustom, source, roughIsCustom, currentPhase: phase, customCoverageUntil, tage, gemeinsameTermine } =
    // MIT den abgesagten: sie sollen im Band gekennzeichnet stehen bleiben.
    // Die Auflösung verteilt Wettkaempfe nur auf Tage, sie plant nichts damit —
    // die Absage wirkt ueber getRaces, wo alles Planende sie gar nicht sieht.
    await ladePlanSicht(user.sub, profile, alleRaces);
  const anzeigePhase = phasenAnzeige(profile, phase);

  // LAST_ZEILEN: die Trainingsrealitaet rechnet ueber acht Wochen, und nach dem
  // Zusammenfuehren der Duplikate bleibt bei zwei Quellen gut die Haelfte.
  //
  // Ohne Coach der Stand bis zum Ende des Syncs (lib/sichtgrenze.ts): der Plan
  // steht, aber was danach trainiert wurde, geht nur an eine KI-App.
  const sicht = await ladeSicht(user.sub);
  const einheiten = await getActivities(user.sub, LAST_ZEILEN, undefined, { bis: sicht.bis });
  const [adherence, heuteErledigt] = await Promise.all([
    getPlanAdherence(user.sub, einheiten, today),
    getHeuteErledigt(user.sub, einheiten, today),
  ]);
  const refresh = planRefreshNeed(profile, customCoverageUntil, today);

  // §6: passen die Zahlen im Plan zu dem, was er wirklich trainiert? Zur
  // LESEZEIT gerechnet — die Realitaet aendert sich mit jeder Einheit.
  // Je reale Einheit eine Zeile (Garmin + Strava = eine) — fuer die Trainingsrealitaet und
  // den Stand der laufenden Woche im Kopf des Plans.
  const zusammengefuehrt = mergeDuplicateActivities(einheiten, profile.sourcePriority);
  const realitaet = berechneTrainingsRealitaet(
    zusammengefuehrt.map((a) => ({
      date: a.date,
      type: a.type,
      title: a.title,
      durationMin: a.durationMin,
      distanceKm: a.distanceKm,
      avgHr: a.avgHr,
      avgPaceMinPerKm: a.avgPaceMinPerKm,
    })),
    profile.performanceSettings,
    today,
  );
  const skelett = normalisiereSkelett(profile.trainingSkeleton);
  // Vereinbarte Wochenzahlen, die noch gelten — der Wochenvertrag wendet sie je Woche an
  // (lib/wochenvertrag.ts), hier stehen sie nur sichtbar bei der festen Struktur.
  const wochenzahlen = (skelett?.wochenregeln ?? []).filter((r) => r.bis == null || r.bis >= today);
  // Was nie im Plan stehen soll, und die abgemachten Wochen (22.12.2026): sichtbar, damit der
  // Athlet eine falsch verstandene Regel findet, bevor sie ihm Einheiten wegnimmt.
  const festeRegeln = (skelett?.festeRegeln ?? []).filter((r) => r.bis == null || r.bis >= today);
  const makroWochen = (skelett?.makroplan?.wochen ?? []).filter((w) => w.montag >= wochenMontag(today));
  const hatGeruest = !!skelett && (skelett.eintraege.length > 0 || (skelett.ausschluesse ?? []).length > 0 || wochenzahlen.length > 0);
  // So weit zurueck, wie Planzeilen stehen bleiben (PLAN_RUECKBLICK_TAGE): dieselben
  // Zeilen wie Neuaufbau und Netz. Der Wochenumfang (lib/wochenumfang.ts) zaehlt feste
  // Termine der letzten vier Wochen daraus — mit 21 Tagen haette die Seite einen anderen
  // Schnitt gerechnet als die Planung. Die VO2max-Pflicht (R-83, Check 10) und die
  // Vorwoche fuer Check 4 und 5 sind der juengste Teil davon.
  const vergangen = await getPastPlannedWorkouts(user.sub, shiftIsoDate(today, -PLAN_RUECKBLICK_TAGE), shiftIsoDate(today, -1));
  // EIN Pruef-Kontext fuer Seite, Planung und Chat (lib/planPruefKontext.ts):
  // Soll je Kalenderwoche, Ausnahmen aus Struktur (Zyklus, Taper, Lager,
  // Krankheit) statt aus dem Wortlaut des Phasen-Labels, Masters, Varianten.
  // Dieselben Eingaben wie Neuaufbau und Netz: sonst zeigt die Seite "keine
  // Kraft in dieser Woche", waehrend das Netz wegen einer Krankheit bewusst nichts
  // eintraegt, oder nennt als Platz den Tag einer Verabredung.
  const [krankheit, bestaetigteWochen] = await Promise.all([
    ladeKrankheitsLage(user.sub, today, { bis: sicht.bis }).catch(() => null),
    ladeBestaetigteWochen(user.sub, today).catch(() => []),
  ]);
  const pruef = baueWochenKontext({
    profile,
    races,
    heute: today,
    vergangen,
    aktivitaeten: einheiten,
    krankheit,
    terminTage: aktiveTerminTage(gemeinsameTermine),
    rennserien,
    bestaetigteWochen,
  });
  // Die Fundamentphase (lib/fundament.ts): nur, was die Planpflege gespeichert hat —
  // die Steuerung aus dem gemeinsamen Pruef-Kontext, der vermerkte Entscheid, der
  // gemeldete Waechter. Keine eigene Lage auf der Seite.
  const fundamentZeilen = fundamentHinweise({
    steuerung: pruef.fundament,
    eintrag: profile.fundament,
    waechterGemeldet: await waechterGemeldet(user.sub),
    heute: today,
    sport: profile.sport,
  });
  const fundamentDringend = fundamentZeilen.filter((h) => h.dringend);
  const fundamentInfo = fundamentZeilen.filter((h) => !h.dringend);
  // Gemeldete Beschwerden (lib/beschwerden.ts): warum aus dem Lauf eine Radfahrt wurde
  // und wann es weitergeht — in den Worten des Athleten, offen wie die Fundamentphase.
  // Eine offene Krankheit und der Wiedereinstieg danach (lib/krankheitSperre.ts) stehen zuoberst.
  const krankheitZeile = krankheit ? krankheitsHinweis(krankheit, today) : null;
  const beschwerdeZeilen = [...(krankheitZeile ? [krankheitZeile] : []), ...beschwerdenHinweise(profile.beschwerden, today)];
  const befunde = pruefePlan(
    [...plan, ...roughPlan].map((p) => ({
      date: p.date,
      title: p.title,
      detail: p.detail,
      durationMin: p.durationMin,
      arbeitMin: p.arbeitMin,
      sessionTyp: p.sessionTyp,
      watchSport: p.watchSport,
      pinned: p.pinned,
      slot: p.slot,
      startTime: p.startTime,
    })),
    realitaet,
    pruef.kontext,
  );
  const warnungen = befunde.filter((b) => b.stufe === "warnung" || b.stufe === "fehler");
  if (warnungen.length > 0) console.log(`Plan-Sanity ${user.sub}: ${befundeZeile(warnungen)}`);
  const unvollstaendig = planUnvollstaendig(befunde);
  // Eine fehlende Krafteinheit ist kein "Wert, der nicht zu deinen bisherigen Trainings
  // passt": sie steht OFFEN und in eigenen Worten (Audit 10.11.2026, K-2). Bis hierher war
  // sie ein Hinweis auf einer eingeklappten Seite unter einem Satz ueber Tempo und Puls —
  // bei Fynn fehlte sie in drei von fuenf Wochen, und niemand sah es.
  // Dasselbe gilt fuer eine VEREINBARTE Wochenzahl, die der Plan nicht haelt ("zwei harte
  // Einheiten pro Woche"): eine Abmachung, die fehlt, steht offen (Sichtpruefung 11.11.2026 —
  // sie stand eingeklappt und als Auftrag ans Modell auf der Seite).
  const wochenBefunde = befunde.filter(
    (b) => b.woche != null && b.stufe === "warnung" && (b.art === "kraft" || b.wochenregel === "qualitaet" || b.wochenregel === "vo2max" || b.wochenregel === "sport" || b.wochenregel === "langerLauf"),
  );
  // R-85 (MX): ein Fahrtag direkt nach einer harten Einheit ist ein Sturzrisiko, Motos in der
  // Bike-Pause brechen die Pause nach der Serie. Beides steht offen und in eigenen Worten,
  // nicht eingeklappt als "Wert, der nicht zu deinen bisherigen Trainings passt". Je Art EIN
  // Hinweis, weitere Tage als Zahl — wie die Wochenzahlen darunter.
  const fahrGruppen = [befunde.filter((b) => b.rennserie === "frische"), befunde.filter((b) => b.rennserie === "bikepause")].filter((g) => g.length > 0);
  const uebrigeBefunde = befunde.filter((b) => !wochenBefunde.includes(b) && b.rennserie == null);
  // Auf die Seite kommt nur, was fuer den Athleten geschrieben ist (athletenZeile,
  // lib/planSanity.ts). Die uebrigen Befunde sind Pruefhinweise an den Coach und bleiben
  // in seinem Kontext: bis zum 14.11.2026 stand hier "Vereinbar sie mit dem Athleten
  // (update_athlete_settings: anker, streichreihenfolge)" unter den weiteren Hinweisen.
  const sichtbareBefunde = uebrigeBefunde.flatMap((b) => {
    const text = athletenZeile(b);
    return text ? [{ stufe: b.stufe, text }] : [];
  });
  // Je Art EIN Hinweis: die naechste Woche im Wortlaut, weitere Wochen als Zahl. Drei Planwochen
  // ergaeben sonst bis zu sechs Kaesten untereinander.
  // Der VO2max-Block (R-83) ist eine eigene Abmachung: eine eigene Gruppe, sonst stuende
  // er als "weitere Woche" hinter der Qualitaetszahl.
  const wochenGruppen = [
    wochenBefunde.filter((b) => b.art === "kraft"),
    wochenBefunde.filter((b) => b.art !== "kraft" && b.wochenregel !== "vo2max" && b.wochenregel !== "sport" && b.wochenregel !== "langerLauf"),
    wochenBefunde.filter((b) => b.wochenregel === "vo2max"),
    // Der lange Lauf (lib/langerLauf.ts) ist eine eigene Abmachung, ein eigener Hinweis.
    wochenBefunde.filter((b) => b.wochenregel === "langerLauf"),
    // Je vereinbarte Sportart ("Rad 1x pro Woche") ein eigener Hinweis — sonst stuende das Rad
    // als "weitere Woche" hinter der Qualitaetszahl.
    ...[...new Set(wochenBefunde.filter((b) => b.wochenregel === "sport").map((b) => b.sport ?? ""))].map((sp) =>
      wochenBefunde.filter((b) => b.wochenregel === "sport" && (b.sport ?? "") === sp),
    ),
  ]
    .map((g) => [...g].sort((a, b) => (a.woche ?? "").localeCompare(b.woche ?? "")))
    .filter((g) => g.length > 0);

  // Uhr: Garmin verbunden, Auto-Push aus, Einheiten warten — dann sagt die
  // Seite, dass es dafuer eine Einstellung gibt.
  // Eine Zeile aus der Zeit des Passwort-Logins zaehlt nicht: dorthin geht nichts mehr.
  const garmin = (await getConnections(user.sub)).find((c) => c.provider === "garmin" && istOffiziell(c));
  const autoPushOn = Boolean((garmin?.meta as { autoPushWorkouts?: boolean } | null)?.autoPushWorkouts);
  const pendingWatchCount = tage.filter((p) => p.watchStatus === "pending_approval").length;
  const showAutoPushHint = Boolean(garmin) && !autoPushOn && pendingWatchCount > 0;

  // ── Die Bausteine der Seite (reine Funktionen) ───────────────────────────
  // Auf welchen weiteren Geraeten die Einheiten liegen (Intervals.icu und
  // spaeter Wahoo/Apple). Eine Abfrage; ohne verbundenes Ziel ist die Karte
  // leer und an der Anzeige aendert sich nichts.
  const zielStand = await zielZustaende(
    user.sub,
    tage.map((t) => t.id).filter((id): id is string => Boolean(id)),
  );
  // Was jede Woche zum Ziel beitraegt (lib/wochenbeitrag.ts, R-134) — dieselbe Rechnung wie in der
  // ersten Morgennachricht der Woche.
  const zielwort = zielName({ goal: profile.goal, sport: profile.sport, heute: today, rennen: races });
  // Die Uebungsvideos waehlen die Athleten gemeinsam (lib/uebungVideoWahl.ts):
  // ein unpassendes ist fuer alle weg, ein gewaehltes sehen alle. Zwei kleine
  // Abfragen fuer das ganze Band; scheitern sie, gilt die Liste.
  const bandRoh = baueWochenband({
    tage,
    heute: today,
    budgetStunden: profile.weeklyGoalHours,
    rueckblick: adherence,
    heuteErledigt,
    zielStand,
    // Der Stand der laufenden Woche: trainiert gegen geplant (Kopf der Woche).
    aufzeichnungen: zusammengefuehrt,
    vergangen: vergangen.map((v) => ({ date: v.date, title: v.title, durationMin: v.durationMin ?? null, sessionTyp: v.sessionTyp ?? null, watchSport: v.watchPlan?.sport ?? null })),
    beitrag: (montag) => {
      const sonntag = shiftIsoDate(montag, 6);
      const soll = pruef.soll(montag, sonntag);
      const b = wochenbeitrag({
        montag,
        sonntag,
        zeilen: [...vergangen.map((v) => ({ ...v, watchSport: v.watchPlan?.sport ?? null })), ...tage],
        ausnahmen: soll.ausnahmen,
        sport: profile.sport,
        zweitsportarten: profile.secondarySports,
        rennen: races,
        langAbMin: soll.langerLauf?.abMin ?? null,
        fundament: pruef.fundament.laeuft,
      });
      return b ? beitragKurz(b, zielwort) : null;
    },
  });
  const band = mitVideoWahl(bandRoh, await ladeVideoLageSicher(schluesselIm(bandRoh)), Boolean(process.env.YOUTUBE_API_KEY));
  const schlagzeile = planSchlagzeile(band, today, anzeigePhase.label);
  const bilanz = rueckblickBilanz(adherence);

  // EIN Rechenweg fuer Strahl UND Liste: Taper und Vorbereitungsblock werden
  // je Termin einmal bestimmt (lib/framework.ts, lib/mx.ts) und danach nur
  // noch angezeigt. Vorher rechnete die Liste sie beim Rendern selbst.
  const taperTage = taperFensterTage(profile.level);
  const termine = alleRaces.map((r) => {
    const abgesagt = Boolean(r.cancelledAt);
    // Ein abgesagter Termin bekommt KEINEN Taper und keine Vorbereitungslage:
    // beide beschreiben eine Hinfuehrung auf etwas, das nicht stattfindet.
    // Ein Wochenrennen einer MX-Serie auch nicht (R-85): die Woche davor folgt der
    // Rennschablone — dieselbe Regel wie taperAnkerRennen.
    const serienRennen = Boolean(r.rennserie);
    const { days, taper } = raceStatus(r, profile.level, today);
    const v = vorbereitungsLage({ typ: r.vorbereitung, daysUntilRace: days, level: profile.level });
    const vorbereitungText = v
      ? v.text
      : r.vorbereitung
        ? `${VORBEREITUNG_LABEL[r.vorbereitung]} hinterlegt — greift näher am Wettkampf.`
        : null;
    const taperNote = !abgesagt && !serienRennen && taper.phase !== "keiner" ? taper.note : null;
    // Fuer die KARTE immer eine Aussage: "Kein A-Wettkampf im Taper-Fenster"
    // beantwortet die Frage nicht, die ein Klick auf den Saisonhoehepunkt
    // stellt — wissen will man, WANN der Taper beginnt. Die Liste unten zeigt
    // weiterhin nur den laufenden Taper, sonst stuende bei sieben Vereins-
    // terminen siebenmal dieselbe Nicht-Aussage.
    const taperText = abgesagt
      ? null
      : serienRennen
        ? `Teil der Rennserie «${r.rennserie}» — kein eigener Taper, die Woche davor folgt dem Rennserien-Rhythmus.`
        : (taperNote ??
          (r.kind === "trainingslager"
            ? null
            : r.priority === "A" && days > taperTage
              ? `Der Taper beginnt am ${kurzDatum(shiftIsoDate(r.date, -taperTage))}, ${taperTage} Tage vorher — dann −20–30 % Volumen bei gleicher Intensität.`
              : r.priority === "B" && days > 5
                ? `Mini-Taper ab ${kurzDatum(shiftIsoDate(r.date, -5))} — Volumen −20–30 %, Frequenz und Intensität bleiben.`
                : taper.note));
    const strahl: StrahlEingabe = {
      id: r.id,
      name: r.name,
      date: r.date,
      endDate: r.endDate ?? null,
      priority: r.priority,
      kind: r.kind ?? null,
      sport: r.sport ? sportLabel(r.sport) : null,
      notiz: r.note ?? null,
      taperPhase: abgesagt || serienRennen ? "keiner" : taper.phase,
      taperNote: taperText,
      vorbereitungText: abgesagt ? null : vorbereitungText,
      hatStrecke: Boolean(r.course),
      abgesagt,
      absageGrund: r.cancelNote ?? null,
    };
    return { r, days, taperNote, vorbereitungText: abgesagt ? null : vorbereitungText, strahl, abgesagt };
  });
  const strahl = baueSaisonstrahl(
    termine.map((t) => t.strahl),
    today,
    taperTage,
  );
  const kuenftige = termine.filter((t) => t.r.date >= today || (t.r.endDate && t.r.endDate >= today));
  // Die Saison in einer Zeile ueber dem Plan, klappt auf (Vorschlag B).
  const leiste = baueSaisonLeiste({ saison, strahl, heute: today });
  const vergangene = termine.filter((t) => !kuenftige.includes(t));
  // R-85: die Marker der MX-Rennserien, mit Stand und Zahl der eingetragenen Rennen.
  // Wirksam nur bei Hauptsportart MX (lib/rennserie.ts wirksameRennserien).
  const serienZeilen = rennserien.map((s) => {
    const lage = rennserieLage([s], today);
    const pauseBis = shiftIsoDate(s.bis, BIKE_PAUSE_MIN_TAGE);
    const phase: RennserieZeilePhase =
      today < s.von ? "kommend" : lage?.art === "aktiv" ? "aktiv" : today <= pauseBis ? "pause" : lage?.art === "uebergang" ? "uebergang" : "vorbei";
    const stand =
      phase === "kommend"
        ? `beginnt ${tageText(Math.round((Date.parse(`${s.von}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000))}`
        : lage?.art === "aktiv"
          ? `läuft, Woche ${lage.woche} von ${lage.wochen}`
          : phase === "pause"
            ? `vorbei, Bike-Pause bis ${kurzDatum(pauseBis)}`
            : "vorbei";
    return { id: s.id ?? "", name: s.name, von: s.von, bis: s.bis, rennen: renntageDerSerie(s, races).length, stand, phase, wirksam: profile.sport === "mx" };
  });

  // Das Tor der Aufnahme (lib/aufnahme.ts): solange fuer den ersten Plan etwas fehlt, steht hier, was.
  const wartet = !torOffen(profile);
  const standZeile = (() => {
    if (wartet) return { art: "fehler" as const, text: `${torText(profile)} Sag es dem Coach im Chat, dann baut er ihn.` };
    if (batch)
      return {
        art: "laeuft" as const,
        text: `Der Coach erstellt gerade deinen Plan (seit ${batch.minuten} Min). Der Plan unten gilt, bis der neue da ist — Seite später neu laden.`,
      };
    if (profile.planLastRegenerationError)
      return {
        art: "fehler" as const,
        // Ohne den Grund: der ist technisch und kann Modell oder Anbieter nennen (R-137). Er steht auf /admin/technik.
        text: `Der letzte Versuch, deinen Plan zu erneuern, hat ${formatRelativeTime(profile.planLastAttemptAt ?? profile.planLastRegeneratedAt)} nicht geklappt. Der Plan unten gilt weiter.`,
      };
    if (laeuftGerade)
      return { art: "laeuft" as const, text: `Der Coach arbeitet gerade am Plan (angestossen vor ${laeuftGerade} Min). Bis dahin gilt der Plan unten.` };
    if (angestossenOhneErgebnis)
      return {
        art: "warnung" as const,
        text: `Eine Neuplanung wurde ${formatRelativeTime(profile.planLastAttemptAt)} angestossen und ist nicht zurückgekommen. Gezielte Änderungen macht der Coach im Chat direkt.`,
      };
    const zuletzt = zuletztGeplantAm(profile);
    if (zuletzt) return { art: "ok" as const, text: `Zuletzt vom Coach aktualisiert ${formatRelativeTime(zuletzt)}.` };
    return { art: "ok" as const, text: "Noch nie vom Coach neu erstellt — es gilt der Standardplan." };
  })();

// Was den Plan in Frage stellt, steht sichtbar; der Rest klappt auf.
  const dringend =
    standZeile.art === "fehler" ||
    unvollstaendig ||
    wochenBefunde.length > 0 ||
    fundamentDringend.length > 0 ||
    fahrGruppen.length > 0 ||
    beschwerdeZeilen.length > 0;
  const weitereHinweise =
    fundamentInfo.length +
    (standZeile.art !== "ok" && standZeile.art !== "fehler" ? 1 : 0) +
    (refresh.needed && isCustom ? 1 : 0) +
    (sichtbareBefunde.length > 0 && !unvollstaendig ? 1 : 0) +
    (showAutoPushHint ? 1 : 0);

  const saisonZellen: Kennzahl[] | null = saison
    ? [
        { label: "Phase", info: ERKLAERUNG.saisonPhase({ einsteiger: profile.level === "einsteiger" }), wert: saison.label, art: "wort", notiz: saison.naechstePhaseAb ? `nächste Phase ab ${kurzDatum(saison.naechstePhaseAb)}` : null },
        {
          label: saison.anker.kind === "trainingslager" ? "Trainingslager" : "Zielwettkampf",
          wert: saison.tageZumRenntag >= 0 ? String(saison.tageZumRenntag) : String(Math.abs(saison.tageZumRenntag)),
          einheit: saison.tageZumRenntag >= 0 ? "Tage" : "Tage her",
          notiz: saison.anker.name,
        },
        {
          label: "Aufbau",
          info: ERKLAERUNG.aufbauWochen({ einsteiger: profile.level === "einsteiger", mx: profile.sport === "mx" || saison.anker.sport === "mx" }),
          wert: saison.aufbauWochen > 0 ? String(saison.aufbauWochen) : null,
          einheit: saison.aufbauWochen === 1 ? "Woche" : "Wochen",
          leerGrund: "Entlastung läuft",
          notiz: saison.entlastungAb ? `Entlastung ab ${kurzDatum(saison.entlastungAb)}` : null,
        },
      ]
    : null;

  // Nur Einheiten, nicht jeder Ruhetag — sonst besteht die Liste aus Zeilen,
  // die nichts erzaehlen. Die Bilanz darueber zaehlt weiterhin alles.
  // Die Detailzeilen entstehen HIER, wo die Quelle bekannt ist — dieselbe
  // Aufteilung wie beim Dashboard: die Karte rechnet nichts nach.
  // Zugeordnet wird ueber das Datum: bei einer Einheit am Tag (dem Normalfall)
  // ist das eindeutig, bei zweien stehen beide in der Karte, statt eine
  // Zuordnung zu behaupten, die die Bilanz nicht kennt.
  const rueckblickZeilen: RueckblickZeile[] = [...adherence]
    .reverse()
    .filter((a) => a.outcome !== "ruhetag")
    .slice(0, RUECKBLICK_ZEILEN)
    .map((a) => ({
      date: a.date,
      datumLabel: tagMitDatum(a.date),
      // ZUSAETZLICH, nicht statt: der Handy-Zweig des Rueckblicks nutzt
      // dieselbe schmale Datumsspalte wie die Plan-Agenda darueber ("Do 03").
      // datumLabel bleibt, wie es ist — daran haengt die Laptop-Ansicht.
      datumKurz: `${WOCHENTAG_KURZ[wochentagIndex(a.date)]} ${a.date.slice(8)}`,
      planned: a.planned,
      actual: a.actual,
      note: a.note ?? null,
      outcome: a.outcome,
      einheiten: einheiten
        .filter((x) => x.date === a.date)
        .map((x) => ({
          titel: x.title,
          nennung: garminDerEinheit(x).length > 0 ? quelleDerEinheit(x) : null,
          zeilen: [
            x.distanceKm > 0 ? `${x.distanceKm.toFixed(1)} km` : null,
            x.durationMin > 0 ? `${x.durationMin} Min` : null,
            x.distanceKm > 0 && x.durationMin > 0 ? tempoMitLabel(x.durationMin / x.distanceKm, x.type) || null : null,
            x.avgHr ? `Ø Puls ${x.avgHr} bpm` : null,
            x.rpe ? `Anstrengung ${x.rpe}/10 (${rpeWort(x.rpe)})` : null,
            x.feeling ? `Empfinden: ${x.feeling}` : null,
            garminDerEinheit(x).length > 0 ? null : `Quelle: ${x.source}`,
          ].filter((z): z is string => Boolean(z)),
          note: x.coachNote ?? null,
          coachName: nameFuerStil(profile.coachStyle),
          // hatSpur() statt eines blossen Vorhandenseins: der Vermerk
          // "geprueft, keine Spur" (leereRoute) ist eine gueltige Route ohne
          // Punkte und ergaebe einen leeren Rahmen.
          route: hatSpur(x.route) ? x.route : null,
          aktivitaetId: x.id,
          link: { href: `/coach?prefill=${encodeURIComponent(`Wie war mein ${x.title} am ${kurzDatum(a.date)}?`)}`, text: "Den Coach dazu fragen" },
        })),
    }));

  // ── DIE SAISON ─────────────────────────────────────────────────────────
  // Steht seit Vorschlag B (25.11.2026) in der Leiste ueber dem Plan und klappt
  // dort auf. Nur ohne kommenden Termin (keine Leiste) als eigener Abschnitt
  // unter dem Plan. Der Zeitstrahl ist die Uebersicht ueber die kommenden
  // Wettkaempfe; weggeklappt bleibt der Ausblick auf die Folgewochen, den man
  // selten braucht.
  const saisonInhalt = (
    <>
      {saisonZellen ? <Kennzahlen klein zellen={saisonZellen} /> : null}

      {/* DER ZEITSTRAHL STEHT GLEICH DA, sobald die Saison offen ist: er
          IST die Uebersicht ueber die kommenden Wettkaempfe, also genau
          das, wofuer man sie aufklappt. Noch einmal weggeklappt bleibt nur
          der Ausblick auf die Folgewochen, den man selten braucht. */}
      {alleRaces.length > 0 ? (
        <div className={saisonZellen ? "mt-4" : ""}>
          <Saisonstrahl strahl={strahl} />
        </div>
      ) : null}

      {!saison && macroOutlook.length > 1 ? (
        <details className="group mt-4">
          <summary className="cursor-pointer list-none text-[12.5px] text-muted [&::-webkit-details-marker]:hidden hover:text-ink">
            <span className="mr-1.5 inline-block w-3 text-faint transition-transform duration-150 group-open:rotate-90">›</span>
            Ausblick auf die nächsten Wochen
          </summary>
          <div className="mt-3">
            <Kennzahlen
              klein
              zellen={macroOutlook.slice(1, 4).map((w) => ({
                label: `In ${w.weekOffset} ${w.weekOffset === 1 ? "Woche" : "Wochen"}`,
                wert: w.label,
                art: "wort" as const,
                notiz: w.focus,
              }))}
            />
          </div>
        </details>
      ) : null}
    </>
  );
  const nennungPlan = ausGarminDaten(vereineQuellen(EIGENE_ANGABEN, quellenDerEinheiten(zusammengefuehrt.filter((a) => a.date >= shiftIsoDate(today, -27)))));
  const fokusSatz = `${anzeigePhase.focus.replace(/[.;,]?\s*$/, "")}.${profile.goal ? ` Dein Ziel: ${profile.goal.replace(/[.;,]?\s*$/, "")}.` : ""}`;

  return (
    <div className="mx-auto w-full max-w-[112rem]">
      <div>
        {/* ── DER PLAN OHNE SCROLLEN ─────────────────────────────────────
            Vorschlag B vom 25.11.2026: der Plan begann unter dem Rand, weil
            Schlagzeile, Fokus-Satz und die ganze Saison davor standen. Jetzt:
            Kennzeile, die Saison als Leiste (klappt auf), gleich der Plan. */}
        <div className="flex min-w-0 flex-col gap-9">
          {/* ── KOPF ─────────────────────────────────────────────────────── */}
          <header className="rise rise-1">
            <p className="mb-2 text-[12.5px] text-muted">
              {sportLabel(profile.sport)}
              {zyklusAnzeige(profile)} ·{" "}
              {isCustom
                ? `vom Coach geplant${customCoverageUntil ? ` bis ${kurzDatum(customCoverageUntil)}` : ""}${source && !/coach/i.test(source) ? ` · aus ${source}` : ""}`
                : wartet && plan.length === 0
                  ? `noch kein Plan. ${torText(profile)}`
                  : "Standardplan, noch nicht vom Coach angepasst"}
              {/* Der Coach plant aus den Aufzeichnungen der letzten vier Wochen; der Standardplan kennt sie nicht. */}
              {isCustom && nennungPlan ? (
                <>
                  {" · "}
                  <GarminNennung inline text={nennungPlan} />
                </>
              ) : null}
            </p>
            {/* Nur fuer Vorleser: die Leiste sagt dasselbe kuerzer, und der
                Plan soll ohne Scrollen beginnen. */}
            <h1 className="sr-only">
              {schlagzeile.kopf} {schlagzeile.rest}
            </h1>
            {/* Ohne Leiste steht der Fokus hier, sonst in ihr. */}
            {leiste ? null : <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted">{fokusSatz}</p>}
            {sicht.bis && (
              <div className="mt-3">
                <SichtHinweis sicht={sicht} />
              </div>
            )}
            {leiste ? (
              <div className="mt-3">
                <SaisonLeiste leiste={leiste}>
                  <p className="mb-4 max-w-[60ch] text-[13.5px] leading-relaxed text-muted">{fokusSatz}</p>
                  {saisonInhalt}
                </SaisonLeiste>
              </div>
            ) : null}
          </header>

          {/* ── DER PLAN ─────────────────────────────────────────────────── */}
          {/* -mt-4: unter der Leiste genuegen 20 px; Titel und Linie hat der
              Plan nicht mehr, "Diese Woche" ist seine Ueberschrift. */}
          <div className="rise rise-2 -mt-4">
            <Abschnitt
              id="wochen"
              titel="Dein Plan"
              kopfNurVorleser
              meta={band.planEnde ? `geplant bis ${tagMitDatum(band.planEnde)}` : "noch nichts geplant"}
            >
              {/* Eine leere Vorschau-Woche hat seit dem 24.10.2026 keinen
                  Platzhalter mehr (lib/plan.ts, getExtendedPlan) — dann darf
                  der Satz auch keinen behaupten. */}
              {isCustom && !roughIsCustom ? (
                <p className="mb-3 text-[13px] text-muted">
                  {roughPlan.length > 0
                    ? "Für die Vorschau-Woche hat der Coach noch nichts geplant — dort steht der Standard-Rhythmus als Platzhalter. Er plant sie am Sonntagabend, mit „Mit dem Coach abgleichen“ geht es sofort."
                    : "Die Vorschau-Woche ist noch nicht geplant. Der Coach plant sie am Sonntagabend, mit „Mit dem Coach abgleichen“ geht es sofort."}
                </p>
              ) : null}
              {isCustom && roughIsCustom && customCoverageUntil && tage.some((w) => w.date > customCoverageUntil) ? (
                <p className="mb-3 text-[13px] text-muted">
                  Der Plan reicht bis {tagMitDatum(customCoverageUntil)} Was danach steht, sind einzelne vereinbarte Termine — die Tage dazwischen sind noch nicht geplant.
                </p>
              ) : null}
              <Wochenband band={band} garminVerbunden={Boolean(garmin)} />
              <Legende />
              {/* Der Satz zum Band stand frueher unter dem Titel "Dein Plan". */}
              <div className="mt-4 hidden md:block">
                <p className="mb-2 text-[12px] text-muted">
                  Ein Block je Einheit — so hoch, wie sie lang ist, so kräftig, wie sie hart ist. Ein Klick zeigt sie ganz.
                </p>
                <LegendeFelder feld="inline-block h-2.5 w-4 rounded-[2px]" />
              </div>

              {/* Stand und Abgleich stehen hier, nicht in einer eigenen Spalte:
                  sie gehoeren zu diesem Plan, nicht neben die ganze Seite. */}
              <div className="mt-6 border-t border-hairline pt-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <form action={regeneratePlanNowAction}>
                    <SubmitButton pendingText="Wird angestossen…" className={knopfPrimaer}>
                      Mit dem Coach abgleichen
                    </SubmitButton>
                  </form>
                  {isCustom ? (
                    <form action={clearCustomPlanAction}>
                      <button type="submit" className={knopfLeise}>
                        Zurück zum Standardplan
                      </button>
                    </form>
                  ) : null}
                  {/* Unter sm eine EIGENE Zeile unter den Knoepfen. Als flex-1
                      neben ihnen bekam die Erklaerung bei 414-430 px genau die
                      9 px, die die zwei Knoepfe uebrig liessen — ein Wort pro
                      Zeile, und die Seite rollte seitlich. Ab sm wie zuvor. */}
                  <p className="w-full min-w-0 text-[12px] leading-snug text-faint sm:w-auto sm:flex-1">
                    Baut den Plan aus allem neu, was der Coach über dich weiss — Profil, Gedächtnis, Trainings, Nächte, Wettkämpfe. Läuft im Hintergrund, meist unter einer Minute.
                  </p>
                </div>
                {/* ── DRINGENDES STEHT DA, DER REST KLAPPT AUF ──────────────
                    Vier Hinweiskaesten untereinander waren auf dem Handy mehr
                    Text als der Plan darueber. Sichtbar bleibt, was den Plan
                    in Frage stellt: ein fehlgeschlagener Aufbau und ein fest
                    Vereinbartes, das fehlt. "Wird demnächst erneuert" und
                    "wartet auf deine Freigabe" sind Zustandsmeldungen — sie
                    aendern nichts an dem, was unten steht. */}
                {dringend || weitereHinweise > 0 ? (
                  <div className="mt-3 space-y-3">
                    {standZeile.art === "fehler" ? (
                      <Hinweis art="gefahr">{standZeile.text}</Hinweis>
                    ) : null}
                    {unvollstaendig ? <Befunde befunde={sichtbareBefunde} unvollstaendig /> : null}
                    {beschwerdeZeilen.map((text, i) => (
                      <Hinweis key={`beschwerde-${i}`} art="warnung">
                        {text}
                      </Hinweis>
                    ))}
                    {fundamentDringend.map((h, i) => (
                      <Hinweis key={`fundament-${i}`} art={h.art}>
                        {h.text}
                      </Hinweis>
                    ))}
                    {wochenGruppen.map((g, i) => (
                      <Hinweis key={i} art="warnung">
                        {g[0].athletenText ?? ohneDokumentVerweise(g[0].text, { nackteAbschnitte: true })}
                        {g.length > 1 ? ` Dasselbe gilt für ${g.length === 2 ? "eine weitere Woche" : `${g.length - 1} weitere Wochen`}.` : null}
                        {g[0].art === "kraft"
                          ? " Sag dem Coach im Chat, an welchem Tag sie passt — sonst trägt die nächste Planpflege nach Möglichkeit eine Erhaltungseinheit ein."
                          : null}
                      </Hinweis>
                    ))}
                    {fahrGruppen.map((g, i) => (
                      <Hinweis key={`fahrt-${i}`} art="warnung">
                        {g[0].athletenText ?? ohneDokumentVerweise(g[0].text, { nackteAbschnitte: true })}
                        {g.length > 1 ? ` Dasselbe gilt für ${g.length === 2 ? "einen weiteren Tag" : `${g.length - 1} weitere Tage`}.` : null}
                      </Hinweis>
                    ))}

                    {weitereHinweise > 0 ? (
                      <details className="group">
                        <summary className="cursor-pointer list-none text-[12.5px] text-muted [&::-webkit-details-marker]:hidden hover:text-ink">
                          <span className="mr-1.5 inline-block w-3 text-faint transition-transform duration-150 group-open:rotate-90">›</span>
                          {weitereHinweise === 1 ? "Ein weiterer Hinweis" : `${weitereHinweise} weitere Hinweise`}
                        </summary>
                        <div className="mt-3 space-y-3">
                          {fundamentInfo.map((h, i) => (
                            <Hinweis key={`fundament-info-${i}`} art={h.art}>
                              {h.text}
                            </Hinweis>
                          ))}
                          {standZeile.art !== "ok" && standZeile.art !== "fehler" ? (
                            <Hinweis art={standZeile.art === "warnung" ? "warnung" : "info"}>{standZeile.text}</Hinweis>
                          ) : null}
                          {refresh.needed && isCustom ? (
                            <Hinweis art="warnung">Der Plan wird demnächst automatisch erneuert ({mitKurzenDaten(refresh.reason)}). Du kannst das oben auch sofort anstossen.</Hinweis>
                          ) : null}
                          {sichtbareBefunde.length > 0 && !unvollstaendig ? <Befunde befunde={sichtbareBefunde} unvollstaendig={false} /> : null}
                          {showAutoPushHint ? (
                            <Hinweis art="info">
                              {pendingWatchCount === 1 ? "Eine Einheit wartet" : `${pendingWatchCount} Einheiten warten`} auf deine Freigabe für die Uhr. Einzeln im Plan pushen — oder unter{" "}
                              <Link href="/verbindungen" className="text-ink underline underline-offset-2">
                                Verbindungen
                              </Link>{" "}
                              einschalten, dass neue Einheiten automatisch auf die Garmin gehen.
                            </Hinweis>
                          ) : null}
                        </div>
                      </details>
                    ) : null}
                  </div>
                ) : (
                  <p className="mt-3 text-[12.5px] text-muted">{standZeile.text}</p>
                )}
              </div>
            </Abschnitt>
          </div>

          {/* ── DIE SAISON OHNE LEISTE ──────────────────────────────────────
              Kein kommender Termin, aber eine Saison oder vergangene Termine:
              dann steht sie als Abschnitt unter dem Plan. */}
          {!leiste && (alleRaces.length > 0 || saison) ? (
            <div className="rise rise-3">
              <Abschnitt
                id="saison"
                titel="Die Saison"
                meta={alleRaces.length ? `${kuenftige.length} ${kuenftige.length === 1 ? "Termin" : "Termine"} vor dir` : undefined}
              >
                {saisonInhalt}
              </Abschnitt>
            </div>
          ) : null}

          {/* ── RUECKBLICK ───────────────────────────────────────────────── */}
          {adherence.length > 0 ? (
            <div className="rise rise-4">
              <Abschnitt
                id="rueckblick"
                titel="Geplant gegen gemacht"
                meta={`Bilanz über ${adherence.length} Tage`}
                nennung={vonGarminGemessen(quellenDerEinheiten(zusammengefuehrt.filter((x) => adherence.some((a) => a.date === x.date))))}
                satz="Dieselbe Zuordnung, die der Coach im Gespräch sieht — ein Ruhetag mit Training zählt als „trotzdem trainiert“, nicht als gemacht."
              >
                <Kennzahlen
                  klein
                  zellen={[
                    {
                      label: "Trefferquote",
                      info: ERKLAERUNG.trefferquote(),
                      wert: bilanz.quote != null ? String(bilanz.quote) : null,
                      einheit: "%",
                      leerGrund: "keine Einheit geplant",
                      notiz: bilanz.geplant ? `${bilanz.gemacht} von ${bilanz.geplant} Einheiten gemacht` : null,
                      ton: bilanz.quote == null ? null : bilanz.quote >= 80 ? "gut" : bilanz.quote >= 50 ? "warn" : "schlecht",
                    },
                    { label: "Ausgefallen", wert: String(bilanz.ausgefallen), einheit: bilanz.ausgefallen === 1 ? "Einheit" : "Einheiten" },
                    { label: "Teilweise", wert: String(bilanz.teilweise), einheit: bilanz.teilweise === 1 ? "Einheit" : "Einheiten" },
                    {
                      label: "Ruhetage",
                      wert: String(bilanz.ruhetage),
                      notiz: bilanz.trotzdem > 0 ? `davon ${bilanz.trotzdem} trotzdem trainiert` : null,
                      ton: bilanz.trotzdem > 0 ? "warn" : null,
                    },
                  ]}
                />
                {rueckblickZeilen.length > 0 ? (
                  <>
                    <p className="mb-1 mt-5 text-[11.5px] text-faint">
                      Die letzten {rueckblickZeilen.length} {rueckblickZeilen.length === 1 ? "Einheit" : "Einheiten"}
                      {rueckblickZeilen.some((z) => z.einheiten.length > 0) ? " · antippen zeigt die Aufzeichnung und was der Coach dazu gesagt hat" : ""}
                    </p>
                    <Rueckblick zeilen={rueckblickZeilen} />
                  </>
                ) : null}
              </Abschnitt>
            </div>
          ) : null}

          {/* ── TERMINE ──────────────────────────────────────────────────── */}
          <Abschnitt
            id="termine"
            titel="Wettkämpfe und Trainingslager"
            meta={alleRaces.length + rennserien.length ? `${alleRaces.length + rennserien.length} insgesamt` : undefined}
            satz={
              // Eine eingetragene Rennserie (R-85) zaehlt mit: ihre Zeile sagt selbst, was fehlt.
              alleRaces.length + rennserien.length === 0
                ? "Ohne Wettkampf gibt es kein Tapering und keinen Formaufbau — trag ihn hier ein oder sag es dem Coach im Chat."
                : undefined
            }
          >
            {serienZeilen.length > 0 ? (
              <ol className="divide-y divide-hairline border-t border-hairline">
                {serienZeilen.map((s) => (
                  <RennserieZeile key={s.id} s={s} />
                ))}
              </ol>
            ) : null}
            {kuenftige.length > 0 ? (
              <ol className="divide-y divide-hairline border-t border-hairline">
                {kuenftige.map((t) => (
                  <Termin key={t.r.id} t={t} aufUhr={streckenMoeglich(garmin)} />
                ))}
              </ol>
            ) : null}

            <details className="group mt-5" open={races.length === 0 || Boolean(raceError)}>
              <summary className="cursor-pointer list-none text-[13px] font-medium text-ink [&::-webkit-details-marker]:hidden">
                <span className="mr-1.5 inline-block w-3 text-faint transition-transform duration-150 group-open:rotate-90">›</span>
                Termin eintragen
              </summary>
              {raceError ? (
                <div className="mt-3">
                  <Hinweis art="gefahr">{raceError}</Hinweis>
                </div>
              ) : null}
              <form action={addRaceAction} className="mt-3 grid gap-3 sm:grid-cols-6">
                <label className="sm:col-span-3">
                  <span className="mb-1 block text-[11.5px] text-muted">Name</span>
                  <input name="name" required placeholder={beispiele.wettkampf} className={eingabe} />
                </label>
                <label className="sm:col-span-2">
                  <span className="mb-1 block text-[11.5px] text-muted">Datum</span>
                  <input name="date" type="date" required className={eingabe} />
                </label>
                <label className="sm:col-span-1">
                  <span className="mb-1 block text-[11.5px] text-muted">Priorität</span>
                  <select name="priority" defaultValue="B" className={eingabe} aria-label="Priorität">
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                  </select>
                </label>
                <label className="sm:col-span-3">
                  <span className="mb-1 block text-[11.5px] text-muted">Distanz, Zielzeit oder Notiz</span>
                  <input name="note" placeholder={beispiele.wettkampfNotiz} className={eingabe} />
                </label>
                <label className="sm:col-span-2">
                  <span className="mb-1 block text-[11.5px] text-muted">Art</span>
                  <select name="kind" defaultValue="wettkampf" className={eingabe} aria-label="Art des Termins">
                    <option value="wettkampf">Wettkampf</option>
                    <option value="trainingslager">Trainingslager</option>
                    {/* R-85: nur bei Motocross — Datum = erstes, Ende = letztes Rennen der Serie. */}
                    {profile.sport === "mx" ? <option value="rennserie">Rennserie (erstes bis letztes Rennen)</option> : null}
                  </select>
                </label>
                <label className="sm:col-span-1">
                  <span className="mb-1 block text-[11.5px] text-muted">{profile.sport === "mx" ? "Ende (Lager, Serie)" : "Ende (Lager)"}</span>
                  <input
                    name="endDate"
                    type="date"
                    className={eingabe}
                    aria-label={profile.sport === "mx" ? "Enddatum (Trainingslager oder letztes Rennen der Serie)" : "Enddatum (nur beim Trainingslager)"}
                  />
                </label>
                {profile.level !== "einsteiger" ? (
                  <label className="sm:col-span-3">
                    <span className="mb-1 block text-[11.5px] text-muted">Höhen- oder Hitzeblock (nur A-Wettkampf)</span>
                    <select name="vorbereitung" defaultValue="" className={eingabe} aria-label="Vorbereitungsblock (Höhe oder Hitze)">
                      <option value="">Keiner</option>
                      <option value="hoehe">Höhenlager (1600–2500 m, Woche −7 bis −4)</option>
                      <option value="hitze_kurz">Hitze kurzfristig (7–14 Tage vorher)</option>
                      <option value="hitze_lang">Hitze langfristig (4–6 Wochen vorher)</option>
                    </select>
                  </label>
                ) : null}
                {profile.secondarySports.length > 0 ? (
                  <label className="sm:col-span-3">
                    <span className="mb-1 block text-[11.5px] text-muted">Sportart</span>
                    <select name="sport" defaultValue={profile.sport} className={eingabe} aria-label="Sportart des Wettkampfs">
                      {[profile.sport, ...profile.secondarySports.filter(istSport)].map((s) => (
                        <option key={s} value={s}>
                          {sportLabel(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <div className="sm:col-span-6">
                  <SubmitButton pendingText="Wird eingetragen…" className={knopfPrimaer}>
                    Eintragen
                  </SubmitButton>
                </div>
              </form>
            </details>

            {vergangene.length > 0 ? (
              <details className="group mt-4">
                <summary className="cursor-pointer list-none text-[12.5px] text-muted [&::-webkit-details-marker]:hidden">
                  <span className="mr-1.5 inline-block w-3 text-faint transition-transform duration-150 group-open:rotate-90">›</span>
                  {vergangene.length} vergangene {vergangene.length === 1 ? "Termin" : "Termine"}
                </summary>
                <ol className="mt-2 divide-y divide-hairline border-t border-hairline">
                  {[...vergangene].reverse().map((t) => (
                    <li key={t.r.id} className="flex items-baseline justify-between gap-3 py-2 text-[13px] text-muted">
                      <span>
                        {t.r.name} <span className="text-faint">· {t.r.kind === "trainingslager" ? "Lager" : t.r.kind === "pflichttermin" ? "Pflichttermin" : `Prio ${t.r.priority}`}</span>
                      </span>
                      <span className="tnum text-[11px] text-faint">{kurzDatum(t.r.date)}</span>
                    </li>
                  ))}
                </ol>
              </details>
            ) : null}
          </Abschnitt>

          {/* ── FESTE STRUKTUR ───────────────────────────────────────────── */}
          {skelett && (hatGeruest || festeRegeln.length > 0 || makroWochen.length > 0) ? (
            <Abschnitt
              id="struktur"
              titel="Deine feste Struktur"
              meta="gilt jede Woche"
              satz="Im Chat vereinbart — der Coach legt die Inhalte jede Woche in dieses Gerüst hinein, statt die Struktur neu zu erfinden."
            >
              <ol className="grid gap-x-8 sm:grid-cols-2">
                {[...skelett.eintraege]
                  .sort((a, b) => WOCHENTAG_INDEX[a.tag] - WOCHENTAG_INDEX[b.tag] || (a.slot === "am" ? -1 : 1))
                  .map((e, i) => (
                    <li key={`${e.tag}-${e.slot ?? "g"}-${i}`} className="flex items-baseline justify-between gap-3 border-b border-hairline py-2 text-[13.5px]">
                      <span className="text-ink">
                        {WOCHENTAG_LANG[WOCHENTAG_INDEX[e.tag]]}
                        {e.slot ? ` ${slotLabel(e.slot)}` : ""}
                      </span>
                      <span className="text-right text-muted">
                        {ROLLE_LABEL[e.rolle]}
                        {(e as { hinweis?: string }).hinweis ? ` — ${(e as { hinweis?: string }).hinweis}` : ""}
                        {e.anker ? " · Anker" : ""}
                        {/* "freiwillig" nur, wenn der Hinweis es nicht schon sagt ("Matchli (freiwillig)"). */}
                        {e.freiwillig && !/freiwillig/i.test((e as { hinweis?: string }).hinweis ?? "") ? " · freiwillig" : ""}
                      </span>
                    </li>
                  ))}
                {/* R-61: die Streichreihenfolge ist Teil der Vereinbarung — sie
                    gehoert sichtbar zur Struktur, sonst bleibt sie eine
                    Tagesentscheidung des Coachs. */}
                {(skelett.streichreihenfolge ?? []).length > 0 ? (
                  <li className="flex items-baseline justify-between gap-3 border-b border-hairline py-2 text-[13.5px] sm:col-span-2">
                    <span className="text-ink">Bei knapper Woche fällt zuerst</span>
                    <span className="text-right text-muted">
                      {(skelett.streichreihenfolge ?? [])
                        .map((r) => `${WOCHENTAG_LANG[WOCHENTAG_INDEX[r.tag]]}${r.slot ? ` ${slotLabel(r.slot)}` : ""}`)
                        .join(", dann ")}
                    </span>
                  </li>
                ) : null}
                {(skelett.ausschluesse ?? []).map((a, i) => (
                  <li key={`aus-${i}`} className="flex items-baseline justify-between gap-3 border-b border-hairline py-2 text-[13.5px]">
                    <span className="text-ink">{WOCHENTAG_LANG[WOCHENTAG_INDEX[a.tag]]}</span>
                    <span className="text-right text-muted">{ausschlussLabel(a)}</span>
                  </li>
                ))}
                {/* Vereinbarte Zahlen je Kalenderwoche ("zwei harte Einheiten pro Woche",
                    "diese Woche keine Kraft"): sie gehoeren sichtbar zur Struktur — sonst
                    erfaehrt der Athlet von einer falsch gespeicherten Zahl nur ueber den Coach. */}
                {wochenzahlen.map((r, i) => (
                  <li key={`woche-${i}`} className="flex items-baseline justify-between gap-3 border-b border-hairline py-2 text-[13.5px]">
                    <span className="text-ink">
                      {r.typ === "block"
                        ? `${r.ab ? `Vom ${kurzDatum(r.ab)} ` : ""}bis ${kurzDatum(r.bis ?? "")}`
                        : r.bis
                          ? `Jede Woche bis ${kurzDatum(r.bis)}`
                          : "Jede Woche"}
                    </span>
                    <span className="text-right text-muted">
                      {wochenregelLabel(r)}
                      {r.grund ? ` — ${r.grund}` : ""}
                    </span>
                  </li>
                ))}
                {festeRegeln.map((r) => (
                  <li key={`regel-${r.id}`} className="flex items-baseline justify-between gap-3 border-b border-hairline py-2 text-[13.5px] sm:col-span-2">
                    <span className="shrink-0 text-ink">Feste Regel</span>
                    <span className="text-right text-muted">
                      {regelText(r).replace(/\d{4}-\d{2}-\d{2}/g, kurzDatum)}
                      {r.von === "trainer" ? " — Plan deines Trainers" : ""}
                    </span>
                  </li>
                ))}
                {makroWochen.map((w) => (
                  <li key={`makro-${w.montag}`} className="flex items-baseline justify-between gap-3 border-b border-hairline py-2 text-[13.5px]">
                    <span className="shrink-0 text-ink">Woche ab {kurzDatum(w.montag)}</span>
                    <span className="text-right text-muted">
                      {makroInhalt(w, skelett.makroplan?.abweichungen)}
                      {w.von === "trainer" ? " — Plan deines Trainers" : ""}
                    </span>
                  </li>
                ))}
              </ol>
              {/* Der Knopf stand bis hierher auf /profil — also nicht dort, wo
                  die Struktur steht. Geaendert wird sie weiterhin im Chat
                  ("Do ist ab jetzt frei"); aufheben ist die eine Handlung, die
                  kein Aushandeln braucht. */}
              {/* Feste Regeln und abgemachte Wochen bleiben dabei stehen (nurRegelnUndMakroplan). */}
              {hatGeruest ? (
                <form action={clearTrainingSkeleton} className="mt-3">
                  <SubmitButton
                    className="text-[12.5px] text-muted underline decoration-hairline underline-offset-2 hover:text-ink disabled:opacity-60"
                    pendingText="Wird aufgehoben…"
                  >
                    Struktur aufheben
                  </SubmitButton>
                </form>
              ) : null}
              {festeRegeln.length > 0 || makroWochen.length > 0 ? (
                <p className="mt-2 text-[12.5px] text-muted">Feste Regeln und abgemachte Wochen änderst du im Chat, zum Beispiel «Die Regel mit Kraft und Motocross gilt nicht mehr».</p>
              ) : null}
            </Abschnitt>
          ) : null}
        </div>

        {/* ── RECHTS: WAS DEN PLAN STEUERT ──────────────────────────────── */}
      </div>
    </div>
  );
}

/**
 * Was die Sanity-Pruefung am Plan gefunden hat.
 *
 * Als eigene Komponente, weil sie an zwei Stellen steht: fehlt etwas fest
 * Vereinbartes, gehoert der Befund nach vorn — alles andere in die Liste der
 * weiteren Hinweise. Zweimal derselbe Block waere zweimal derselbe Text, der
 * beim naechsten Mal nur an einer Stelle nachgezogen wird.
 */
function Befunde({ befunde, unvollstaendig }: { befunde: { stufe: string; text: string }[]; unvollstaendig: boolean }) {
  return (
    <details open={unvollstaendig}>
      <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <Hinweis art={unvollstaendig ? "gefahr" : "warnung"}>
          {unvollstaendig
            ? "Im Plan fehlt etwas fest Vereinbartes."
            : befunde.length === 1
              ? "Ein Wert im Plan passt nicht zu deinen bisherigen Trainings."
              : `${befunde.length} Werte im Plan passen nicht zu deinen bisherigen Trainings.`}{" "}
          <span className="text-faint">Aufklappen</span>
        </Hinweis>
      </summary>
      <ul className="mt-2 space-y-1.5 pl-3 text-[12.5px] leading-snug text-muted">
        {befunde.map((b, i) => (
          <li key={i} className={b.stufe === "fehler" ? "text-rose-600 dark:text-rose-400" : ""}>
            {/* Der Text kommt fertig aus athletenZeile (lib/planSanity.ts): in den
                Worten des Athleten, ohne Regel- und Abschnittsnummern. Was nur den
                Coach angeht, ist dort schon ausgeschieden. */}
            {b.text}
          </li>
        ))}
      </ul>
      <p className="mt-2 pl-3 text-[12px] text-faint">
        {unvollstaendig
          ? "Sag dem Coach im Chat Bescheid — der Termin ist vereinbart und gehört wieder in den Plan."
          : "Muss kein Fehler sein — frag den Coach, er passt die Einheit an oder erklärt, warum sie so gedacht ist."}
      </p>
    </details>
  );
}

/**
 * Was die Farben und Muster im Band bedeuten.
 *
 * AUF DEM HANDY AUFGEKLAPPT STATT AUSGEBREITET: acht Eintraege quer sind dort
 * vier Zeilen, und sie erklaeren ein Band, das man gerade gar nicht sieht —
 * die Agenda traegt die Haerte als schmalen Streifen. Wer wissen will, was
 * die Farbe heisst, tippt einmal; sonst steht dort nichts.
 */
function Legende() {
  const feld = "inline-block h-2.5 w-4 rounded-[2px]";
  return (
    <details className="group mt-4 md:hidden">
      <summary className="cursor-pointer list-none text-[12px] text-faint [&::-webkit-details-marker]:hidden hover:text-muted">
        <span className="mr-1.5 inline-block w-3 transition-transform duration-150 group-open:rotate-90">›</span>
        Was die Balken bedeuten
      </summary>
      <div className="mt-2">
        <p className="mb-2 text-[11.5px] leading-snug text-muted">
          Eine Karte je Tag. Die Balken rechts zeigen den Aufbau der Einheit — je höher, desto härter. Ein Tippen zeigt sie ganz.
        </p>
        <LegendeFelder feld={feld} />
      </div>
    </details>
  );
}

function LegendeFelder({ feld }: { feld: string }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11.5px] text-muted">
      {/* Das Grau steht nur im Profil der Tageskarte (lib/intensitaetsProfil.ts). */}
      <span className="flex items-center gap-1.5">
        <span className={`${feld} bg-tick`} />
        Ein-, Auslaufen, Pausen
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${feld} bg-brand/25`} />
        Grundlage
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${feld} bg-rose-400`} />
        Schwelle
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${feld} bg-brand-fill`} />
        Intervalle
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${feld} bg-brand/12 bg-[repeating-linear-gradient(45deg,color-mix(in_oklab,var(--brand)_45%,transparent)_0_1.5px,transparent_1.5px_6px)] ring-1 ring-inset ring-brand/35`} />
        Kraft
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${feld} bg-surface-2 bg-[repeating-linear-gradient(0deg,color-mix(in_oklab,var(--tick)_60%,transparent)_0_1px,transparent_1px_5px)] ring-1 ring-inset ring-hairline`} />
        Fixtermin
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${feld} bg-amber-500`} />
        Wettkampf
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${feld} border border-dashed border-brand/70`} />
        Dauer offen
      </span>
      <span className="flex items-center gap-1.5">
        <span className={`${feld} bg-[repeating-linear-gradient(-45deg,var(--rule)_0_1px,transparent_1px_6px)]`} />
        noch nicht geplant
      </span>
    </p>
  );
}


/** Ein Termin im Kalender — mit allem, was man daran aendern kann. */
function Termin({
  t,
  aufUhr,
}: {
  t: {
    r: Awaited<ReturnType<typeof getRaces>>[number];
    days: number;
    taperNote: string | null;
    vorbereitungText: string | null;
  };
  aufUhr: boolean;
}) {
  const { r, days } = t;
  const lager = r.kind === "trainingslager";
  const abgesagt = Boolean(r.cancelledAt);
  return (
    <li
      id={`termin-${r.id}`}
      className="grid scroll-mt-6 grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 py-3.5 sm:grid-cols-[2.75rem_minmax(0,1fr)_auto] sm:gap-x-4"
    >
      <span
        aria-label={abgesagt ? "Abgesagt" : lager ? "Trainingslager" : `Priorität ${r.priority}`}
        className={[
          "font-[family-name:var(--font-display)] mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-semibold",
          abgesagt
            ? "border border-hairline text-faint"
            : lager
            ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
            : r.priority === "A"
              ? "bg-brand-fill text-[color:var(--brand-foreground)]"
              : r.priority === "B"
                ? "border-2 border-brand text-brand"
                : "border border-hairline text-muted",
        ].join(" ")}
      >
        {abgesagt ? "\u00d7" : lager ? "L" : r.priority}
      </span>
      <div className="min-w-0">
        <p
          className={[
            "text-[15px] font-medium leading-snug",
            abgesagt ? "text-muted line-through decoration-hairline" : "text-ink",
          ].join(" ")}
        >
          {r.name}
        </p>
        <p className="tnum mt-0.5 text-[12.5px] text-muted">
          {WOCHENTAG_LANG[wochentagIndex(r.date)]}, {kurzDatum(r.date)}
          {lager && r.endDate ? ` bis ${kurzDatum(r.endDate)}` : ""} · {tageText(days)}
          {!lager ? ` · ${PRIO_TEXT[r.priority] ?? r.priority}` : ""}
          {r.sport ? ` · ${sportLabel(r.sport)}` : ""}
          {r.note ? ` · ${r.note}` : ""}
        </p>
        {abgesagt ? (
          <p className="mt-1 text-[12.5px] text-rose-600 dark:text-rose-400">
            Abgesagt{r.cancelNote ? ` \u2014 \u201E${r.cancelNote}\u201C` : ""}
            <span className="text-faint"> · zählt nicht mehr für Tapering und Planung</span>
          </p>
        ) : null}
        {t.taperNote ? <p className="mt-1 text-[12.5px] text-amber-700 dark:text-amber-400">{t.taperNote}</p> : null}
        {t.vorbereitungText ? <p className="mt-1 text-[12.5px] text-sky-700 dark:text-sky-400">{t.vorbereitungText}</p> : null}
        {!lager && (r.priority !== "C" || r.course || r.eckdaten) ? (
          <div className="mt-1.5">
            <CourseUpload raceId={r.id} profil={r.course} eckdaten={r.eckdaten} aufUhr={aufUhr} />
          </div>
        ) : null}
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 sm:col-start-3 sm:self-start">
        {/* Absagen ist der haeufigere Fall und steht deshalb zuerst: ein Spiel
            faellt aus, der Termin soll aber sichtbar bleiben. Entfernen ist
            fuer den anderen Fall — er haette gar nicht dastehen sollen. */}
        <form action={setRaceCancelledAction.bind(null, r.id, !abgesagt)}>
          <button type="submit" className="text-[12px] text-faint underline decoration-hairline underline-offset-[3px] hover:text-ink">
            {abgesagt ? "Findet doch statt" : "Absagen"}
          </button>
        </form>
        <form action={deleteRaceAction.bind(null, r.id)}>
          <button type="submit" className="text-[12px] text-faint underline decoration-hairline underline-offset-[3px] hover:text-rose-600">
            Entfernen
          </button>
        </form>
      </div>
    </li>
  );
}

type RennserieZeilePhase = "kommend" | "aktiv" | "pause" | "uebergang" | "vorbei";

/**
 * Eine MX-Rennserie (R-85): ein Kalendermarker vom ersten bis zum letzten Rennen, wie
 * das Lager. Die einzelnen Rennen stehen darunter als eigene Termine. Absagen gibt es
 * nicht — faellt die Serie aus, wird sie entfernt; ein einzelnes Rennen sagt man ab.
 */
function RennserieZeile({
  s,
}: {
  s: { id: string; name: string; von: string; bis: string; rennen: number; stand: string; phase: RennserieZeilePhase; wirksam: boolean };
}) {
  const laeuftOderKommt = s.phase === "kommend" || s.phase === "aktiv";
  return (
    <li className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 py-3.5 sm:grid-cols-[2.75rem_minmax(0,1fr)_auto] sm:gap-x-4">
      <span
        aria-label="Rennserie"
        className="font-[family-name:var(--font-display)] mt-0.5 inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-[13px] font-semibold text-ink"
      >
        S
      </span>
      <div className="min-w-0">
        <p className={["text-[15px] font-medium leading-snug", s.phase === "vorbei" ? "text-muted" : "text-ink"].join(" ")}>{s.name}</p>
        <p className="tnum mt-0.5 text-[12.5px] text-muted">
          Rennserie · {kurzDatum(s.von)} bis {kurzDatum(s.bis)} · {s.stand} · {s.rennen === 1 ? "1 Rennen" : `${s.rennen} Rennen`} eingetragen
        </p>
        {!s.wirksam ? (
          <p className="mt-1 text-[12.5px] text-muted">Gilt nur, solange Motocross deine Hauptsportart ist.</p>
        ) : laeuftOderKommt ? (
          <p className="mt-1 text-[12.5px] text-muted">
            Vom ersten bis zum letzten Rennen plant der Coach im Rennserien-Rhythmus statt im 3:1-Aufbau: das Rennen ist der Höhepunkt der Woche,
            davor Fahrtage, Rad und Erholung.
            {s.rennen === 0 ? " Trag die einzelnen Rennen als Wettkämpfe ein — der Wochenrhythmus hängt an ihren Daten." : ""}
          </p>
        ) : s.phase === "pause" || s.phase === "uebergang" ? (
          <p className="mt-1 text-[12.5px] text-muted">Nach dem letzten Rennen mindestens zwei Wochen ohne Motos, danach Fitness ohne Bike.</p>
        ) : null}
      </div>
      <div className="col-start-2 flex flex-wrap items-center gap-x-4 gap-y-1 sm:col-start-3 sm:self-start">
        <form action={deleteRaceAction.bind(null, s.id)}>
          <button type="submit" className="text-[12px] text-faint underline decoration-hairline underline-offset-[3px] hover:text-rose-600">
            Entfernen
          </button>
        </form>
      </div>
    </li>
  );
}

function formatRelativeTime(date: Date | null): string {
  if (!date) return "nie";
  const minutes = Math.floor((Date.now() - new Date(date).getTime()) / 60_000);
  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `vor ${minutes} Min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std`;
  const days = Math.floor(hours / 24);
  return `vor ${days} Tag${days > 1 ? "en" : ""}`;
}
