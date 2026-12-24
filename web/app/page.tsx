import Link from "next/link";
import { hatDatenquelle } from "@/lib/datenquelle";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import { zielOhneEinrichtung } from "@/lib/mcp/einstieg";
import { einheitenAmTag } from "@/lib/planner";
import { slotLabel } from "@/db/schema";
import { redirect } from "next/navigation";
import { einwilligungsAdresse } from "@/lib/einwilligung";
import { cookies } from "next/headers";
import { after } from "next/server";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { nextRace, raceStatus, sportLabel, taperAnkerRennen } from "@/lib/framework";
import { requireExistingUser } from "@/lib/auth";
import { PARTNER_EINLADUNG_COOKIE } from "@/lib/partnerEinladungCookie";
import { MCP_AUFTRAG_COOKIE } from "@/lib/mcp/auftragCookie";
import { zyklusAnzeige, ladePlanSicht, phasenAnzeige, comparePlanToActual, REST_TITLE } from "@/lib/plan";
import { urteileUeberlastung } from "@/lib/overload";
import { lagerLage } from "@/lib/zyklus";
import { computeReadiness } from "@/lib/readiness";
import {
  getActivities,
  getActivitySources,
  getAthleteProfile,
  getConnections,
  getHealthMetricSources,
  getHealthMetrics,
  getLatestGarminSnapshot,
  getPrimaryActivitySource,
  getPrimaryHealthSource,
  getRaces,
} from "@/lib/repo";
import { RHR_DEVICE, RHR_ESTIMATED, RHR_MANUAL, RHR_POLAR_NIGHTLY } from "@/lib/restingHrMethod";
import { syncAllProviders } from "@/lib/sync";
import { erinnerungsBalken, hinweisAnzeigen, probezeitFuer, probezeitLage, probezeitText } from "@/lib/probezeit";
import { ladeSicht } from "@/lib/sichtgrenze";
import { ABO_AKTIVIEREN_PFAD } from "@/lib/chatMarker";
import { currentHourZurich, shiftIsoDate, todayIsoZurich } from "@/lib/time";
import { dauerText } from "@/lib/zeitformat";
import { getWeather } from "@/lib/weather";
import { mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { resolveSourceOrder } from "@/lib/sourcePriority";
import { LAST_ZEILEN, activityLoad, computeAcwr, computeLoadSeries } from "@/lib/trainingLoad";
import { acwrTragfaehigAus } from "@/lib/injuryKriterien";
import ActivitiesPanel from "@/components/ActivitiesPanel";
import { statusText } from "@/lib/garminStatus";
import { streckenMoeglich } from "@/lib/garminWeg";
import { bestimmeTrainingsstatus } from "@/lib/trainingsstatus";
import TagesAchse from "@/components/dashboard/TagesAchse";
import { BelegZeile, Hinweis, Skala, type BelegZelle } from "@/components/dashboard/Bausteine";
import { waehleBelege } from "@/lib/belegAuswahl";
import { baueAchse, bestimmeUrteil, zaehltAlsOffen, type Tageslage } from "@/lib/tagesachse";
import { wettkampfZuKalendertermin } from "@/lib/engines/wettkampf";
import { baueProtokoll } from "@/lib/protokoll";
import Protokoll from "@/components/dashboard/Protokoll";
import LiveUhr from "@/components/LiveUhr";
import LiveAktualisierung from "@/components/LiveAktualisierung";
import { getCalendarEvents, getCoachMessages, getTagesbloeckeAufgeloest } from "@/lib/repo";
import { zonenTeile } from "@/lib/time";
import { mitFertigerNacht } from "@/lib/nachtLage";
import { garminVo2maxRaenge, vo2maxLaufHinweis, type GarminSnapshot } from "@/lib/garminMetrics";
import { disziplinNamen, disziplinReihenfolge, kilometerJeSportart, laufRadFolge } from "@/lib/sportreihe";
import { schritteHeute, vo2maxAusMetrics } from "@/lib/geraeteWerte";
import { nameFuerStil } from "@/lib/coachStil";
import { tempoMitLabel } from "@/lib/analyticsShaping";
import { baueTrainingsbogen } from "@/lib/trainingsbogen";
import { baueWochenvergleich } from "@/lib/wochenvergleich";
import TrainingsBogen from "@/components/dashboard/TrainingsBogen";
import WochenvergleichZeile from "@/components/dashboard/Wochenvergleich";
import { vorname } from "@/lib/vorname";
import GarminNennung from "@/components/GarminNennung";
import {
  GARMIN,
  KEINE_QUELLEN,
  OHNE_MODELL,
  ausGarminDaten,
  garminDerEinheit,
  mitGarminDaten,
  quelleDerEinheit,
  quellenAusNamen,
  quellenDerEinheiten,
  quellenDerTage,
  vereineQuellen,
  vonGarminGemessen,
} from "@/lib/garminNennung";

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ activitySource?: string; healthSource?: string; syncError?: string }>;
}) {
  const user = await requireExistingUser();
  const { activitySource, healthSource, syncError } = await searchParams;

  const [profile, activitySources, healthSources, alleRaces, connections] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivitySources(user.sub),
    getHealthMetricSources(user.sub),
    getRaces(user.sub, { mitAbgesagten: true }),
    getConnections(user.sub),
  ]);

  // Alles, was PLANT und ZEIGT, arbeitet mit den aktiven Terminen. Nur die
  // Kalender-Zuordnung unten braucht auch die abgesagten, damit ein Termin
  // des Vereins nicht als anonyme Belegung stehenbleibt.
  const races = alleRaces.filter((r) => !r.cancelledAt);
  // Eine Uhr, ein Ring, eine Plattform oder die Sync-App — nicht Telegram oder ein Kalender.
  const quelleVerbunden = hatDatenquelle(connections);

  // Fuer JEDES Konto ohne abgeschlossene Einrichtung: sie laeuft als eigener
  // Ablauf auf /einrichten (AUFTRAG-ONBOARDING.md) — vorher im Chat, davor
  // im Profil-Formular. Das Flag bleibt dasselbe.
  // Die Einwilligung (lib/einwilligung.ts) kommt VOR allem anderen, auch vor
  // der Einrichtung: ohne sie arbeitet Sniixx nicht mit Gesundheitsdaten.
  const einwilligung = einwilligungsAdresse(profile, "/");
  if (einwilligung) redirect(einwilligung);
  // Eine KI-App (Claude, ChatGPT) wartet auf die Zustimmung, und die Anmeldung
  // ist jetzt durch: zurueck auf /ki/verbinden — VOR der Einrichtung, die der
  // MCP nicht braucht (lib/mcp/auftragCookie.ts).
  if ((await cookies()).get(MCP_AUFTRAG_COOKIE)?.value) {
    redirect("/api/mcp/weiter");
  }
  if (!profile.coachIntroCompleted) {
    redirect(await zielOhneEinrichtung(user.sub, profile));
  }
  // Eine per Link gemerkte Trainingspartner-Einladung (lib/partnerEinladungCookie.ts):
  // wer sich dafuer registriert hat, soll nach der Einrichtung dort landen —
  // ueber die Route, die das Cookie wieder loescht, sonst liefe das hier bei
  // jedem Aufruf erneut.
  if ((await cookies()).get(PARTNER_EINLADUNG_COOKIE)?.value) {
    redirect("/api/freunde/einladung/weiter");
  }

  // Automatischer Sync beim Öffnen des Dashboards (max. alle 4 Minuten,
  // siehe lib/sync.ts) — damit Aktivitäten/Gesundheitsdaten nicht erst nach
  // einem manuellen Klick auf /verbindungen aktuell sind.
  //
  // NICHT MEHR BLOCKIEREND: Der Sync stand vorher vor dem Rendern. Bei
  // verbundenem Garmin sind das mehrere Sekunden Netzwerk (unter Umständen
  // ein kompletter Sitzungsaufbau), die der Athlet als weisse Seite erlebt —
  // und bei einem hängenden Anbieter als Timeout. Die Seite zeigt jetzt
  // sofort den letzten bekannten Stand; der frische kommt beim nächsten
  // Aufruf oder über den Hintergrund-Cron.
  //
  // NICHT BEI JEDEM RENDERN: die Seite laedt sich alle fuenf Minuten selbst
  // neu (LiveAktualisierung), und die 4-Minuten-Drossel in lib/sync.ts haette
  // jeden dieser Aufrufe durchgelassen — ein offener Tab haette die Anfragen
  // an Garmins inoffizielle Schnittstelle verdoppelt. Gesynct wird nur, wenn
  // der juengste Stand aelter als acht Minuten ist; beim ersten Oeffnen nach
  // einer Pause also sofort, im Dauerbetrieb nicht oefter als der Cron.
  const juengsterSync = Math.max(0, ...connections.map((c) => c.lastSyncedAt?.getTime() ?? 0));
  if (Date.now() - juengsterSync > 8 * 60_000) {
    after(async () => {
      try {
        await syncAllProviders(user.sub);
      } catch (err) {
        console.error("Auto-Sync beim Dashboard-Laden fehlgeschlagen:", err);
      }
    });
  }

  // Sicherheitsnetz für die proaktiven Nachrichten: hängt nicht allein am
  // externen Cron (siehe lib/proactive.ts). Kostet nichts, wenn heute schon
  // gesendet wurde.
  dispatchProactiveCheck(user.sub);

  // Ohne explizite Wahl über den Umschalter: die Quelle mit der höchsten
  // Priorität (direkt vom Gerät > Drittanbieter, siehe lib/repo.ts
  // SOURCE_PRIORITY) — das Dashboard zeigt IMMER genau eine Quelle, nie mehr
  // "alle kombiniert", das hätte sonst z.B. dieselbe Einheit doppelt gezeigt,
  // wenn Garmin sie automatisch zu Strava hochlädt.
  const [resolvedActivitySource, resolvedHealthSource] = await Promise.all([
    activitySource ?? getPrimaryActivitySource(user.sub, profile.sourcePriority),
    healthSource ?? getPrimaryHealthSource(user.sub, profile.sourcePriority),
  ]);

  // Ohne Coach zeigt die App den Stand bis zum Ende des Syncs (lib/sichtgrenze.ts):
  // was danach ankommt, geht nur an eine KI-App. Die Grenze gilt in den
  // Abfragen selbst, vor ihrem limit.
  const sicht = await ladeSicht(user.sub);
  const [rohAktivitaeten, healthDays, garminRow] = await Promise.all([
    // ── ALLE QUELLEN LADEN, DUPLIKATE ZUSAMMENFUEHREN ────────────────────
    //
    // Hier stand `getActivities(user.sub, 30, resolvedActivitySource)` — also
    // gefiltert auf EINE Quelle. Der Coach-Kontext laedt dagegen alle Quellen
    // und fuehrt Duplikate zusammen. Zwei Verfahren fuer dasselbe Problem, und
    // an echten Daten laufen sie auseinander: bei einem Konto zeigte das
    // Dashboard 176 km Wochenumfang, waehrend der Coach im selben Moment 264
    // nannte — sechs Garmin-Einheiten gegen sieben bei Strava, eine Fahrt
    // existierte nur dort.
    //
    // Der Quellenfilter war die Loesung von damals fuer ein echtes Problem
    // (dieselbe Einheit doppelt, wenn Garmin zu Strava hochlaedt).
    // mergeDuplicateActivities loest dasselbe besser: es entfernt die
    // Duplikate UND behaelt, was nur in einer Quelle steht.
    //
    // Die Tiefe steigt von 30 auf LAST_ZEILEN, weil aus der ungefilterten
    // Liste nach dem Zusammenfuehren weniger Einheiten uebrig bleiben — mit 30
    // Rohzeilen waere die Wochensumme bei einem Athleten mit zwei Quellen
    // knapp geworden.
    getActivities(user.sub, LAST_ZEILEN, undefined, { bis: sicht.bis }),
    // Ohne Umschalter (healthSource undefined) fällt jedes einzelne FELD auf
    // die nächste Quelle der Reihenfolge zurück; mit Umschalter gilt strikt
    // die gewählte Quelle. Beides ist gewollt: die automatische Anzeige soll
    // möglichst vollständig sein, die manuelle Wahl soll wirklich zwingen.
    getHealthMetrics(user.sub, 7, healthSource, profile.sourcePriority, { bis: sicht.bis }),
    // Garmins eigene Werte — lagen seit dem Sync in der Datenbank, waren aber
    // auf keiner Seite sichtbar, nur im Coach-Kontext.
    getLatestGarminSnapshot(user.sub, { bis: sicht.bis }),
  ]);
  // Duplikate zusammenfuehren — dasselbe Verfahren wie im Coach-Kontext.
  //
  // Die GEWAEHLTE Quelle fuehrt: der Umschalter entscheidet damit nicht mehr,
  // WELCHE Einheiten sichtbar sind (das waren vorher zu wenige), sondern
  // welche Quelle die Messwerte einer Einheit liefert, die in mehreren steht.
  // Das ist naeher an dem, was er soll — "zeig mir die Werte meiner Uhr, nicht
  // die von Strava".
  const activities = mergeDuplicateActivities(
    rohAktivitaeten,
    resolvedActivitySource
      ? [resolvedActivitySource, ...resolveSourceOrder(profile.sourcePriority).filter((q) => q !== resolvedActivitySource)]
      : profile.sourcePriority ?? undefined,
  );
  const garmin = (garminRow?.payload ?? null) as GarminSnapshot | null;

  const weather = await getWeather(profile.city);
  // D4a: Restlaufzeit 3 Tage vor dem Ende (Bestand: 7), D3a: Sperre nach dem letzten Probetag — beides nur mit
  // COACH_PROBEZEIT_AKTIV (lib/probezeit.ts); ohne den Schalter bleibt der
  // Hinweis weg, sonst laesen die Bestandskonten heute schon "abgelaufen".
  //
  // DERSELBE ANKER WIE DIE SPERREN. Bis zum 08.09.2026 rechnete das Dashboard
  // die Lage nur aus setup_completed_at und Zeitzone — ohne Abo, ohne
  // Freischaltung. Der Zustand "abo" konnte hier nie entstehen, obwohl die
  // Zeile unten dafuer gebaut ist: ein ZAHLENDER Kunde haette nach dem
  // Scharfschalten in Rot "Probezeit abgelaufen — der Coach pausiert" gelesen,
  // waehrend der Coach normal antwortet; die vier freigeschalteten Konten
  // ebenso. probezeitFuer() liest, was auch darfChatten() und darfProaktiv()
  // lesen (lib/repo.ts leseProbezeitAnker) — eine Aufloesung, nicht zwei.
  const probezeit =
    (await probezeitFuer(user.sub)) ??
    probezeitLage({
      setupCompletedAt: profile.setupCompletedAt,
      // Ohne Schalter (nur dann kommt diese Zeile zum Zug) zeigt das
      // Dashboard keinen Hinweis; die Einrichtung genuegt hier fuer die Regel.
      registriertAm: null,
      timezone: profile.timezone,
      bonusTage: profile.probezeitBonusTage,
    });
  // Die laufende Probezeit zaehlt ab Tag 5 der Balken ueber jeder Seite herunter
  // (app/layout.tsx, erinnerungsBalken) — derselbe Countdown hier noch einmal waere
  // doppelt. Abo, Pause, Freischaltung und das Ende bleiben ein Hinweis hier.
  const probezeitHinweis = hinweisAnzeigen(probezeit) && !erinnerungsBalken(probezeit);
  // Ein Abo oder die Probezeit fuer KI-Apps haelt den Sync am Leben (lib/mcp/zugang.ts):
  // dann steht im Hinweis nicht "der Sync ruht", sondern wohin die neuen Daten
  // gehen. ladeSicht hat es oben schon gefragt, nur fuer genau diesen Fall.
  const syncFuerKiApps = sicht.kiApp;
  // Ohne fertige Nacht keine Bereitschaft von heute (R-143, lib/nachtLage.ts). Die Kacheln zeigen
  // weiterhin, was die Uhr geliefert hat.
  const readiness = computeReadiness(
    mitFertigerNacht(healthDays, todayIsoZurich()).tage.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    activities.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );
  const { plan, tage: planTage, isCustom: hasCustomPlan, source: customPlanSource, currentPhase: phase } = await ladePlanSicht(user.sub, profile);
  // Anzeige-Phase: in der Deloadwoche gilt dieselbe Regel wie im Prompt,
  // sonst stuende "Deloadwoche" direkt ueber "70-80 % Volumen".
  const anzeigePhase = phasenAnzeige(profile, phase);

  const todayIso = todayIsoZurich();
  // Welche Daten zuerst kommen — dieselbe Regel wie auf /analytics und im
  // Coach (lib/sportreihe.ts): VO2max, Tempo-Kachel und Farben der Woche.
  const reihenfolge = disziplinReihenfolge(profile.sport, { zweitsportarten: profile.secondarySports, einheiten: activities, heute: todayIso });
  // Nach dem Datum suchen, nicht die erste Zeile nehmen: fehlt die heutige
  // Einheit im individuellen Plan (Ruhetag, den der Coach gar nicht erst
  // eingetragen hat), rutschte hier die Einheit von MORGEN unter die
  // Ueberschrift "Heute" - der Athlet sah also ein Training, das erst am
  // naechsten Tag ansteht.
  // ALLE Einheiten des Tages (8.4). Bei einer ist todayWorkout genau wie
  // vorher — die Kachel sieht fuer den Normalfall unveraendert aus.
  const todayAll = einheitenAmTag(plan, todayIso);
  const todayWorkout = todayAll[0];
  // Zurich statt UTC: der Server läuft auf UTC, "vor 7 Tagen" per
  // new Date()+toISOString() sprang deshalb zwischen Mitternacht und 02 Uhr
  // Sommerzeit auf den falschen Tag — die Wochen-Kilometer stimmten dann nicht
  // mit dem überein, was der Athlet auf /analytics sieht.
  const sevenDaysAgoIso = shiftIsoDate(todayIso, -6);
  const weekActivities = activities.filter((a) => a.date >= sevenDaysAgoIso);
  // Wochenumfang in STUNDEN — auf Nutzerwunsch die Leitgrösse statt km
  // (km passt nicht über Sportarten hinweg: 2 h Rad sind mehr km als 2 h
  // Lauf, sagen aber übers Pensum dasselbe). Kilometer stehen deshalb je Sportart
  // daneben, nie als eine Summe (R-128, 23.12.2026).
  const weekHours = weekActivities.reduce((s, a) => s + a.durationMin, 0) / 60;
  const weekKm = kilometerJeSportart(weekActivities, reihenfolge, disziplinNamen(profile.sport, profile.secondarySports));

  // taperAnkerRennen statt nextRace: ein Testrennen drei Tage vor dem Marathon
  // verdeckte sonst den A-Taper, und das Dashboard haette "kein Taper"
  // angezeigt, waehrend der Coach im Taper steuert.
  const upcoming = taperAnkerRennen(races, profile.level, todayIso);
  const upcomingTaper = upcoming ? raceStatus(upcoming, profile.level, todayIso) : undefined;
  const today = healthDays[0];
  // UHR ZUERST: Garmins EIGENE Training Readiness gilt, wenn sie fuer HEUTE
  // vorliegt — sie ist gemessen, unsere ist gerechnet. Bewusst an das Datum
  // gebunden: der Schnappschuss haelt pro Tag einen Stand, und ohne getragene
  // Uhr ist der neueste Stand aelter als heute. Einen zwei Tage alten Score
  // unter "Readiness" zu zeigen waere derselbe Fehler wie eine ungepruefte
  // Schlaf-Kachel.
  const garminReadiness =
    garmin && garmin.date === todayIso && garmin.readinessScore != null
      ? { score: garmin.readinessScore, level: garmin.readinessLevel, recoveryTimeHours: garmin.recoveryTimeHours }
      : null;
  // WARUM hier keine gemessene Readiness steht — und zwar unterschieden,
  // statt in einen Satz gepresst:
  //
  //   "veraltet"  Es GIBT einen Garmin-Stand, er ist nur nicht von heute.
  //               Das ist der Regelfall beim ersten Seitenaufruf des Tages,
  //               weil der Sync ueber after() erst nach dem Rendern laeuft.
  //               Frueher stand hier "dein Geraet liefert keinen" — eine
  //               Aussage ueber die Hardware, die nur die Aktualitaet gemessen
  //               hat und fuer eine Uhr MIT Readiness schlicht falsch war.
  //   "nie"       Es gibt einen Stand von heute, aber nie einen Score.
  //   "keine"     Gar kein Garmin.
  //
  // Die Geraetenamen sind bewusst NICHT mehr im Text: der Endpunkt
  // (/device-service/deviceregistration/devices) liefert ALLE je registrierten
  // Geraete, auch laengst verkaufte — "X liefert keinen" waere damit eine
  // Behauptung ueber ein Geraet, das gar nicht mehr im Spiel ist.
  const readinessQuelle: "veraltet" | "nie" | "keine" =
    garmin == null ? "keine" : garmin.date !== todayIso ? "veraltet" : "nie";
  const garminStand = garmin ? relativerTag(garmin.date, todayIso) : null;
  // Uhrzeit des letzten Garmin-Abrufs: die Schritte sind ein ZWISCHENSTAND
  // des laufenden Tages, und ohne die Uhrzeit daneben laese sich "80
  // Schritte" wie ein abgeschlossener Tag.
  const garminAbruf = garminRow?.fetchedAt
    ? new Intl.DateTimeFormat("de-CH", { hour: "2-digit", minute: "2-digit", timeZone: profile.timezone ?? "Europe/Zurich" }).format(
        new Date(garminRow.fetchedAt),
      )
    : null;
  // Gesundheitsdaten sind der NEUESTE vorhandene Tag, nicht zwingend heute.
  // Faellt der Sync aus, stand ein zwei Tage alter Schlafwert kommentarlos
  // unter "letzte Nacht".
  const healthStale = today != null && today.date !== todayIso;
  const healthStand = today ? relativerTag(today.date, todayIso) : null;
  // Polars Wert ist ausdrücklich dabei: er ist laut Polars eigener
  // Spezifikation der Durchschnittspuls über vier Stunden ab 30 Minuten nach
  // dem Einschlafen — ein echter Messwert, aber KEIN Ruhepuls im selben Sinn
  // (siehe lib/restingHrMethod.ts). Ohne Vermerk sähe er auf der Kachel exakt
  // aus wie Garmins Wert. Die Baseline trennt beide schon lange; hier fehlte
  // nur noch die Beschriftung.
  const rhrHerkunft =
    today?.restingHr == null
      ? null
      : today.restingHrMethod === RHR_DEVICE
        ? "vom Gerät"
        : today.restingHrMethod === RHR_ESTIMATED
          ? "geschätzt"
          : today.restingHrMethod === RHR_POLAR_NIGHTLY
            ? "Nachtmittel"
            : today.restingHrMethod === RHR_MANUAL
              ? "selbst eingetragen"
              : null;
  // EHRLICHE BESCHRIFTUNG: seit die Gesundheitsdaten pro FELD auf die nächste
  // Quelle zurückfallen (lib/repo.ts getHealthMetrics), kann ein einzelner
  // Wert von einem anderen Gerät stammen als die Zeile darüber. Ein
  // Polar-HRV-Wert darf dann nicht aussehen wie ein Garmin-Wert — genau
  // deshalb trägt jede Zeile ihre Feld-Herkunft mit.
  const fremdQuelle = (feld: "sleepHours" | "restingHr" | "hrv" | "bodyBattery"): string | null => {
    const h = today?.herkunft?.[feld];
    return h?.abweichend && !h.unterdrueckt ? h.quelle : null;
  };
  // Ein unterdrückter Wert ist NICHT dasselbe wie ein fehlender: die Messung
  // liegt vor, sie stammt nur aus einem anderen Verfahren als die Reihe und
  // wird deshalb nicht mitgerechnet (lib/healthMerge.ts). Ohne diesen Zusatz
  // stünde auf der Kachel ein Strich, obwohl das zweite Gerät gemessen hat.
  const unterdrueckt = (feld: "sleepHours" | "restingHr" | "hrv" | "bodyBattery"): string | null => {
    const h = today?.herkunft?.[feld];
    return h?.unterdrueckt && h.wert != null ? `${h.wert} von ${h.quelle} — andere Messung` : null;
  };
  const zusatz = (...teile: (string | null | false)[]) => teile.filter(Boolean).join(" · ");
  // Body Battery (Garmin) und Recovery (WHOOP) liegen in derselben Spalte —
  // das Label muss der Quelle des WERTES folgen, nicht der Zeile.
  const bodyBatteryQuelle = today?.herkunft?.bodyBattery?.quelle ?? resolvedHealthSource;
  const latestActivity = activities[0];
  // AUSSCHLUSSLISTE UMGEDREHT: vorher galt alles ausser Telegram und WhatsApp
  // als "Geraet". Damit stand unter "Verbunden" auch "ics" — ein Kalender ist
  // aber keine Messquelle, und der rohe Anbietername ist ohnehin kein Wort,
  // das jemand lesen will. Jetzt zaehlt nur, was DEVICE_LABEL kennt.
  const connectedDeviceNames = connections
    .map((c) => DEVICE_LABEL[c.provider])
    .filter((n): n is string => Boolean(n));

  const hot = weather.maxTempC >= 27;

  // Der Quellen-Umschalter ist vom Dashboard verschwunden (auf Wunsch: "das
  // braucht es dort nicht"). Die Parameter ?activitySource/?healthSource
  // wirken weiterhin, wer sie setzt — etwa ueber /analytics — bekommt die
  // gewaehlte Quelle. Die Listen selbst werden hier nur noch fuer die
  // Prioritaets-Aufloesung oben gebraucht.
  void activitySources;
  void healthSources;

  // "Guten Morgen" stand hier fest im Code — auch um 17 Uhr. Ein Coach, der
  // die Tageszeit nicht kennt, wirkt wie ein Automat.
  const stunde = currentHourZurich();
  const tagesgruss = stunde < 11 ? "Guten Morgen" : stunde < 18 ? "Hallo" : "Guten Abend";

  // ── DIE TAGESACHSE ────────────────────────────────────────────────────
  //
  // Der Tag als eine Messung: belegt, ruhig, geplant. Die Termine kommen aus
  // den freigegebenen Kalendern — ohne Freigabe ist die Liste leer, und die
  // Achse zeigt dann eben nur Training und Stille. Kein Kalender heisst keine
  // Behauptung ueber fremde Zeit.
  // Dazu die EIGENEN Zeitangaben des Athleten (tagesbloecke): was er dem
  // Coach ueber seinen Tag gesagt hat — "Arbeit bis 17", "Termin um 18:30".
  // Dieselbe Aufloesung wie im Coach-Kontext und in der Planung.
  const [termineHeute, eigeneHeute] = await Promise.all([
    getCalendarEvents(user.sub, todayIso, todayIso).catch(() => []),
    getTagesbloeckeAufgeloest(user.sub, todayIso, todayIso).catch(() => []),
  ]);
  const jetztOrt = zonenTeile(new Date(), profile.timezone);
  // Ruhetag heisst AUSDRUECKLICH Ruhe, nicht "Dauer fehlt". Vorher galt jede
  // Einheit ohne durationMin als Ruhetag (null bedeutet laut PlanDay "nicht
  // angegeben"), und die Schlagzeile sagte "Ruhetag", obwohl etwas geplant
  // war. Und geprueft wird ueber ALLE Slots: bei einem AM/PM-Paar entschied
  // vorher allein der erste.
  // Dieselbe Regel wie comparePlanToActual (REST_TITLE aus lib/plan.ts) —
  // zwei Schreibweisen derselben Sache liefen sonst auseinander: bei
  // "Regeneration ohne Belastung" haette das Dashboard "kein Ruhetag" gesagt
  // und der Rueckblick "Ruhetag, trotzdem trainiert".
  //
  // Und KEIN Plan ist kein Ruhetag: fehlt die Zeile ganz (Saat noch nicht
  // gelaufen, Plan ausgelaufen), behauptete die Schlagzeile Ruhe, obwohl
  // niemand etwas entschieden hat.
  const keinPlanHeute = todayAll.length === 0;
  const ruhetagHeute =
    !keinPlanHeute && todayAll.every((w) => w.durationMin === 0 || REST_TITLE.test(w.title));

  // Soll-Ist fuer HEUTE, ueber dieselbe Zuordnung wie der Rueckblick auf
  // /plan (comparePlanToActual). Fuer heute heisst "ausgefallen" nur "steht
  // noch aus" — der Tag laeuft ja noch; die Auswertung dieser Bedeutung
  // passiert hier, die Zuordnung bleibt die eine bestehende.
  // MIT Sportart (lib/sportFamilie.ts): eine Radfahrt am Morgen erfuellt das
  // Krafttraining am Abend nicht mehr — vorher stand deshalb "Alles gemacht
  // heute", waehrend das Krafttraining noch ausstand.
  const heuteSollIst = comparePlanToActual(
    todayAll.map((w) => ({
      date: todayIso,
      day: w.day,
      title: w.title,
      slot: w.slot,
      outcome: null,
      watchSport: w.watchSport ?? null,
      sessionTyp: w.sessionTyp ?? null,
    })),
    activities
      .filter((a) => a.date === todayIso)
      .map((a) => ({
        date: a.date,
        title: a.title,
        distanceKm: a.distanceKm,
        durationMin: a.durationMin,
        startZeit: a.startedAt ?? null,
        type: a.type,
      })),
  );
  // "teilweise" ist ausdruecklich die Aussage "wir wissen nicht, welche der
  // beiden Einheiten gemacht wurde" (siehe comparePlanToActual). Sie als
  // erledigt zu zaehlen wuerde eine offene Einheit von der Achse nehmen UND
  // "Alles gemacht" behaupten.
  const alleErledigt = heuteSollIst.length > 0 && heuteSollIst.every((t) => t.outcome === "gemacht");
  const trotzdemTrainiert = heuteSollIst.some((t) => t.outcome === "trotzdem trainiert");

  // Was bereits absolviert ist, gehoert NICHT zusaetzlich als geplanter Block
  // auf die Achse: der Longrun stand sonst zweimal an derselben Stelle, einmal
  // als Plan und einmal als Aufzeichnung. Gezeigt wird, was passiert ist.
  // comparePlanToActual liefert in derselben Reihenfolge wie todayAll.
  const nochOffen = todayAll.filter((_, i) => heuteSollIst[i]?.outcome !== "gemacht");
  // Eine ausdruecklich als ausgefallen markierte Einheit bleibt auf der Achse
  // stehen, wird dort aber nicht nach vorn geschoben: was ausfaellt, steht
  // nicht mehr an.
  //
  // Die MARKIERUNG des Athleten (planned_workouts.outcome, ueber 'mark'), NICHT
  // das abgeleitete Urteil aus comparePlanToActual: das sagt "ausgefallen",
  // sobald keine Aufzeichnung vorliegt — fuer einen laufenden Tag also immer,
  // und die Verschiebung waere damit wirkungslos.
  const ausgefallenIds = new Set(
    todayAll.filter((w) => w.outcome === "ausgefallen").map((w) => w.id),
  );

  // Ein Kalendertermin, der ein Wettkampf aus dem Programm IST (Herkunft oder
  // Tag+Name, lib/engines/wettkampf.ts): die Achse zeigt ihn wie den
  // Wettkampf, nicht als fremde Belegung neben der Fix-Einheit des Plans.
  // Vorher lagen "belegt 20:00-22:00" und "Fussballspiel 20:00" uebereinander.
  // MIT den abgesagten: ein Kalendertermin, dessen Wettkampf abgesagt wurde,
  // soll als abgesagt gekennzeichnet werden — nicht als anonyme Belegung
  // stehenbleiben. Alles andere auf dieser Seite nutzt die gefilterte Liste.
  const wettkampfZuTermin = (t: { calendarId: string; externalId: string; title: string | null }) =>
    wettkampfZuKalendertermin(alleRaces, t, todayIso);

  const quellenNacht = !healthStale && today ? quellenDerTage([today], ["sleepEndAt", "sleepHours"]) : KEINE_QUELLEN;

  // Jeder Block traegt fertige Detailzeilen fuer die Karte beim Antippen —
  // formuliert HIER, wo die Quelle bekannt ist. Die Achse rechnet nichts nach.
  const achse = baueAchse({
    aktivitaeten: activities
      .filter((a) => a.date === todayIso)
      .map((a) => ({
        title: a.title,
        startedAt: a.startedAt,
        durationMin: a.durationMin,
        type: a.type,
        id: a.id,
        nennung: garminDerEinheit(a).length > 0 ? quelleDerEinheit(a) : null,
        zeilen: [
          a.distanceKm > 0 ? `${a.distanceKm.toFixed(1)} km` : null,
          `${a.durationMin} Min`,
          a.distanceKm > 0 && a.durationMin > 0 ? tempoMitLabel(a.durationMin / a.distanceKm, a.type) || null : null,
          a.avgHr ? `Ø Puls ${a.avgHr} bpm` : null,
          // Eine Garmin-Einheit nennt ihr Geraet schon im Kopf der Karte (nennung).
          garminDerEinheit(a).length > 0 ? null : `Quelle: ${a.source}`,
          a.coachNote ? `${nameFuerStil(profile.coachStyle)}: ${kurz(a.coachNote, 160)}` : null,
        ].filter((z): z is string => Boolean(z)),
        link: { href: `/coach?prefill=${encodeURIComponent(`Wie war mein ${a.title} heute?`)}`, text: "Den Coach dazu fragen" },
      })),
    geplant: nochOffen.map((w) => ({
      title: w.title,
      detail: w.detail,
      slot: w.slot,
      durationMin: w.durationMin,
      startTime: w.startTime,
      ausgefallen: ausgefallenIds.has(w.id),
      id: w.id,
      zeilen: [
        w.durationMin ? `${w.durationMin} Min geplant` : null,
        w.startTime ? `Start ${w.startTime} Uhr` : slotLabel(w.slot) ? `${slotLabel(w.slot)}, Uhrzeit offen` : null,
        w.watchStatus === "pushed"
          ? "Liegt auf der Uhr"
          : w.watchStatus === "pending_approval"
            ? "Bereit für die Uhr"
            : w.watchStatus === "push_failed"
              ? "Uhr-Push fehlgeschlagen"
              : null,
      ].filter((z): z is string => Boolean(z)),
      link: { href: "/plan", text: "Im Trainingsplan" },
    })),
    // Feste Einheiten (Vereinstraining, Match) mit Uhrzeit — AUCH die schon
    // absolvierten: ein Kalendertermin, den so eine Einheit abdeckt, ist
    // dieselbe Verabredung und bekommt keinen zweiten Block.
    festeEinheiten: todayAll
      .filter((w) => w.sessionTyp === "fix")
      .map((w) => ({ startTime: w.startTime, durationMin: w.durationMin })),
    termine: [
      ...termineHeute.map((t) => {
        const w = wettkampfZuTermin(t);
        return {
          title: t.title,
          startTime: t.startTime,
          endTime: t.endTime,
          allDay: t.allDay,
          busy: t.busy,
          quelle: "kalender" as const,
          id: t.id,
          wettkampf: w ? { name: w.name, prio: w.priority, abgesagt: Boolean(w.cancelledAt) } : null,
          zeilen: [
            w ? (w.cancelledAt ? `Wettkampf abgesagt${w.cancelNote ? ` — ${w.cancelNote}` : ""}` : `Wettkampf im Programm, Prio ${w.priority}`) : null,
            t.kalenderName ? `Kalender: ${t.kalenderName}` : null,
            t.location ? `Ort: ${t.location}` : null,
          ].filter((z): z is string => Boolean(z)),
          link: w ? { href: "/plan", text: "Im Trainingsplan" } : null,
        };
      }),
      ...eigeneHeute.map((b) => ({
        title: b.title,
        startTime: b.startTime,
        endTime: b.endTime,
        allDay: b.allDay,
        busy: true,
        quelle: "eigen" as const,
        id: b.id,
        loeschbar: true,
        regelId: b.regelId,
        datum: todayIso,
        zeilen: [
          b.wiederkehrend ? (b.ausnahme ? "Ausnahme von einer wöchentlichen Regel" : "Gilt jede Woche") : "Nur heute",
          b.note ? b.note : null,
        ].filter((z): z is string => Boolean(z)),
        link: {
          href: `/coach?prefill=${encodeURIComponent(`Ändere meinen Eintrag "${b.title}" heute: `)}`,
          text: "Über den Coach ändern",
        },
      })),
    ],
    jetzt: jetztOrt.hour + jetztOrt.minute / 60,
    // Ortszeit, nicht UTC: sleep_end_at ist ein timestamp, und die rohe
    // UTC-Stunde daraus laege in der Schweiz ein bis zwei Stunden daneben.
    // Und NUR aus dem heutigen Gesundheitstag: `today` ist der neueste
    // vorhandene, und ein Nachtende von gestern als Block auf der heutigen
    // Achse behauptete eine Nacht, die so nicht stattgefunden hat.
    nachtBisStd: !healthStale && today?.sleepEndAt ? zonenTeile(today.sleepEndAt, profile.timezone).minuten / 60 : null,
    nachtDauerStd: !healthStale ? (today?.sleepHours ?? null) : null,
    nachtNennung: vonGarminGemessen(quellenNacht),
  });

  // ── DER TRAININGSBOGEN UND DIE LETZTEN SIEBEN TAGE ──────────────────────
  //
  // Dieselbe zusammengefuehrte Aktivitaetsliste wie ueberall, dieselbe
  // Lastrechnung wie /analytics und Coach-Kontext (activityLoad in
  // lib/trainingsbogen.ts). Der naechste A- oder B-Wettkampf gibt dem Bogen
  // sein Ende und die Baender; ein C-Rennen steuert keinen Taper.
  const bogen = baueTrainingsbogen({
    einheiten: activities.map((a) => ({
      date: a.date,
      type: a.type,
      durationMin: a.durationMin,
      avgHr: a.avgHr ?? null,
      rpe: a.rpe ?? null,
      title: a.title,
    })),
    settings: profile.performanceSettings,
    heute: todayIso,
    plan: planTage.map((t) => ({ date: t.date, title: t.title, durationMin: t.durationMin ?? null, sessionTyp: t.sessionTyp ?? null, arbeitMin: t.arbeitMin ?? null })),
    // Der NAECHSTE Wettkampf, nicht der Taper-Anker: der Bogen zeigt, was als
    // Naechstes kommt (auch ein Fussballmatch der Prioritaet C) — auf der
    // Achse als Linie, dahinter als Satz mit Prioritaet.
    rennen: (() => {
      const n = nextRace(races, todayIso);
      return n ? { name: n.name, date: n.date, priority: n.priority } : null;
    })(),
  });
  const vergleich = baueWochenvergleich(
    activities.map((a) => ({
      date: a.date,
      durationMin: a.durationMin,
      distanceKm: a.distanceKm,
      avgHr: a.avgHr ?? null,
      type: a.type,
      title: a.title,
    })),
    todayIso,
    { reihenfolge, namen: disziplinNamen(profile.sport, profile.secondarySports) },
  );

  // ── DIE TAGESLAGE ────────────────────────────────────────────────────────
  //
  // Alles, was die Schlagzeile ausser der Achse braucht. Bewusst FERTIGE
  // Urteile aus den bestehenden Modulen — hier wird nichts nachgerechnet.


  // Wettkampf heute — die Liste haengt bereits an der Plansicht.
  // kind pruefen: getRaces liefert auch Trainingslager, und raceTool setzt
  // fuer sie die Prioritaet "C". Am ersten Lagertag stand sonst "Wettkampf
  // heute (Prio C)" statt "Trainingslager, Tag 1".
  const rennenHeute = races.find((r) => r.date === todayIso && r.kind !== "trainingslager") ?? null;

  // Ueberlastung: dieselbe Rechnung wie im Coach-Kontext und im plan-review,
  // aber mit den Daten, die hier ohnehin geladen sind (urteileUeberlastung
  // statt loadOverloadVerdict — sonst zwei zusaetzliche Abfragen auf der
  // meistbesuchten Seite).
  const ueberlastung = urteileUeberlastung({
    activities: activities.map((a) => ({
      date: a.date,
      type: a.type,
      durationMin: a.durationMin,
      avgHr: a.avgHr ?? null,
      rpe: a.rpe ?? null,
      rpeSource: a.rpeSource ?? null,
      garminDetail: { maxHr: a.garminDetail?.maxHr },
      title: a.title,
    })),
    healthDays,
    performanceSettings: profile.performanceSettings,
    today: todayIso,
    sex: profile.sex,
  });

  const lager = lagerLage(
    races.map((r) => ({ name: r.name, date: r.date, endDate: r.endDate ?? null, kind: r.kind ?? "wettkampf" })),
    todayIso,
  );

  const tageslage: Tageslage = {
    ruhetag: ruhetagHeute,
    erledigt: alleErledigt,
    erledigtTitel: heuteSollIst.find((t) => t.actual)?.planned ?? null,
    trotzdemTrainiert,
    wettkampf: rennenHeute ? { name: rennenHeute.name, prio: rennenHeute.priority } : null,
    ueberlastung: {
      level: ueberlastung.level,
      nfor: ueberlastung.nfor ?? false,
      massnahme: ueberlastung.action ?? null,
    },
    taper:
      upcoming && upcomingTaper && upcomingTaper.taper.phase !== "keiner"
        ? { rennen: upcoming.name, tageBis: upcomingTaper.days }
        : null,
    lager: lager.aktiv ? { tag: lager.tagImLager, von: lager.tageGesamt } : null,
    // Ruhetag-Zeilen sind nicht offen (zaehltAlsOffen) — sonst verdeckten sie die
    // Ruhetag-Schlagzeile. Die Achse bekommt weiter nochOffen.
    offeneZeilen: todayAll.filter((_, i) => zaehltAlsOffen(heuteSollIst[i]?.outcome)).length,
    keinPlan: keinPlanHeute,
    // Ein ganztaegig eingetragener eigener Block hat keinen Platz auf der
    // Achse — die Schlagzeile muss ihn trotzdem kennen, sonst bietet sie ein
    // Fenster an, das der Athlet ausdruecklich nicht hat.
    ganztagsBelegt: eigeneHeute.find((b) => b.allDay)?.title ?? null,
    // Ein neues Konto ohne alles: dort ist eine Aussage ueber freie Zeit eine
    // Aussage ohne jede Messung.
    ohneDaten: activities.length === 0 && healthDays.length === 0 && connections.length === 0,
  };

  // ── DAS URTEIL ─────────────────────────────────────────────────────────
  //
  // Das groesste Element der Seite ist die Antwort auf die eine Frage, mit der
  // jemand das Dashboard oeffnet: was mache ich heute. Nicht eine Kennzahl,
  // nicht eine Begruessung — die Entscheidung. Alles darunter belegt sie.
  const gemachtHeute = achse.bloecke.filter((b) => b.art === "gemacht");

  // Die Schlagzeile ist das FENSTER, nicht der Trainingstitel: die Frage, mit
  // der jemand das Dashboard oeffnet, lautet "wann habe ich heute Platz". Der
  // Titel steht daneben in der Rufkarte auf der Achse.
  const urteil = bestimmeUrteil(achse, tageslage);

  // Die naechste offene Einheit traegt die Rufkarte. Ob sie auf der Uhr liegt,
  // ist die eine Angabe, die der Athlet dort wirklich braucht.
  const naechste = achse.bloecke.filter((b) => b.art === "geplant").sort((a, b) => a.von - b.von)[0] ?? null;
  // Der Uhr-Status der EIGENEN Einheit: bei zwei Einheiten am Tag stand hier
  // der Status der ersten — die Karte sagte "Liegt auf der Uhr" ueber das
  // Krafttraining, waehrend nur die Radfahrt gepusht war.
  const naechsteZeile = naechste ? (nochOffen.find((w) => w.id === naechste.id) ?? null) : null;
  const karte = naechste
    ? {
        von: naechste.von,
        titel: naechste.titel,
        marke:
          naechsteZeile?.watchStatus === "pushed"
            ? "Liegt auf der Uhr"
            : naechsteZeile?.watchStatus === "push_failed"
              ? "Uhr-Push fehlgeschlagen"
              : naechsteZeile?.watchStatus === "pending_approval"
                ? "Bereit für die Uhr"
                : null,
        zeile:
          naechste.bis > naechste.von
            ? `${Math.round((naechste.bis - naechste.von) * 60)} Minuten${naechste.detail ? ` — ${naechste.detail}` : ""}`
            : naechste.detail,
      }
    : null;

  // Das stehende Protokoll: derselbe Tag, plus das, was der Coach heute
  // gesagt hat. Nur HEUTE — ein Verlauf ueber mehrere Tage waere kein
  // Tagesprotokoll mehr, und den ganzen Faden gibt es im Chat.
  const nachrichtenHeute = (await getCoachMessages(user.sub, 1, 60).catch(() => []))
    .filter((m) => m.content.trim().length > 0)
    .map((m) => {
      const t = zonenTeile(m.createdAt, profile.timezone);
      return { rolle: m.role, text: m.content.trim(), std: t.hour + t.minute / 60, iso: t.iso };
    })
    .filter((m) => m.iso === todayIso);
  const protokoll = baueProtokoll(achse, nachrichtenHeute);

  // Signale, aus denen die Tagesform entstanden ist — nur die, die es
  // wirklich gibt. "Ruhepuls, HRV und Schlaf tragen das" waere sonst eine
  // Behauptung ueber Messungen, die fehlen.
  const getragenVon = [
    today?.restingHr != null && "Ruhepuls",
    today?.hrv != null && "HRV",
    today?.sleepHours != null && "Schlaf",
    today?.bodyBattery != null && (bodyBatteryQuelle === "Whoop" ? "Recovery" : "Body Battery"),
  ].filter(Boolean) as string[];

  // Load Ratio wie auf /analytics: die letzten 7 Tage gegen die letzten 28.
  // Dieselbe Lastrechnung (activityLoad) und dieselbe zusammengefuehrte
  // Liste wie der Trainingsbogen — keine zweite Wahrheit neben /analytics.
  const dailyLoadByDate = new Map<string, number>();
  for (const a of activities) {
    dailyLoadByDate.set(
      a.date,
      (dailyLoadByDate.get(a.date) ?? 0) +
        activityLoad(
          { date: a.date, type: a.type, durationMin: a.durationMin, avgHr: a.avgHr ?? null, rpe: a.rpe ?? null, title: a.title },
          profile.performanceSettings,
        ),
    );
  }
  const acwr = computeAcwr(dailyLoadByDate, todayIso);
  // Bei tiefer Grundlast oder unter sechs Wochen Daten traegt die Ratio nicht (lib/injuryKriterien.ts): dann
  // ohne Farbe und ohne Urteil, wie auf /analytics und im Chat (Pruefer-Befund 16.11.2026).
  const fitnessHeute = computeLoadSeries(dailyLoadByDate, todayIso, todayIso, "voll").at(-1)?.ctl;
  const acwrOk = acwrTragfaehigAus(dailyLoadByDate, fitnessHeute, todayIso);
  const acwrLage = !acwrOk ? undefined : acwr > 1.3 ? "schlecht" : acwr < 0.8 ? "warn" : "gut";
  const acwrWort = !acwrOk ? "noch nicht aussagekräftig" : acwr > 1.3 ? "zu viel auf einmal" : acwr < 0.8 ? "unter der Norm" : "im sicheren Bereich";

  // Misst das Geraet dieses Feld UEBERHAUPT? "Heute kein Wert" und "kann das
  // Geraet nicht" sehen auf der Kachel gleich aus, sind aber zwei verschiedene
  // Aussagen: das eine ist eine Stoerung (Uhr nicht getragen, Sync haengt) und
  // muss sichtbar bleiben, das andere eine Eigenschaft der Hardware, die nach
  // dem ersten Mal niemand mehr lesen muss.
  //
  // Die Bedingung "es gibt ueberhaupt Gesundheitsdaten" ist wichtig: bei einem
  // frischen Konto ohne jede Messung wuerde sonst die halbe Zeile verschwinden,
  // statt zu sagen, dass noch nichts da ist.
  const hatGesundheitsdaten = healthDays.some(
    (h) => h.sleepHours != null || h.restingHr != null || h.hrv != null || h.bodyBattery != null,
  );
  const misstNicht = (feld: "hrv"): boolean => hatGesundheitsdaten && healthDays.every((h) => h[feld] == null);

  // RANGFOLGE UND ANZEIGE SIND GETRENNT (lib/belegAuswahl.ts): die Liste steht
  // in der Reihenfolge, in der sie gelesen wird, `rang` sagt, was als erstes
  // weicht, wenn das Budget nicht reicht.
  const vo2Rang = garminVo2maxRaenge(garmin, laufRadFolge(reihenfolge)[0]);
  const belege: BelegZelle[] = [
    {
      label: "Ruhepuls",
      rang: 1,
      wert: today?.restingHr != null ? String(today.restingHr) : null,
      einheit: "bpm",
      leerGrund: "Keine Daten von der Uhr",
      notiz: zusatz(
        rhrHerkunft,
        fremdQuelle("restingHr") && `von ${fremdQuelle("restingHr")}`,
        unterdrueckt("restingHr"),
        healthStale && healthStand,
      ),
    },
    {
      label: "HRV",
      rang: 2,
      // Liefert die Uhr gar keine HRV, faellt die Zelle weg und macht Platz
      // fuer eine Zahl, die es gibt. Sobald ein Geraet HRV misst, steht sie
      // wieder da — und zwar VOR allem, was nachgerueckt war.
      entbehrlich: misstNicht("hrv"),
      wert: today?.hrv != null ? String(Math.round(today.hrv)) : null,
      einheit: "ms",
      leerGrund: "Keine Daten von der Uhr",
      notiz: zusatz(
        fremdQuelle("hrv") && `von ${fremdQuelle("hrv")}`,
        unterdrueckt("hrv"),
        healthStale && today?.hrv != null && healthStand,
      ),
    },
    {
      label: "Schlaf",
      rang: 3,
      wert: today?.sleepHours != null ? String(today.sleepHours) : null,
      einheit: "h",
      leerGrund: "Keine Daten von der Uhr",
      notiz: zusatz(
        healthStale ? `Stand ${healthStand}` : "letzte Nacht",
        fremdQuelle("sleepHours") && `von ${fremdQuelle("sleepHours")}`,
        unterdrueckt("sleepHours"),
      ),
    },
    // Stress steht NEBEN den anderen Erholungssignalen, weicht aber als erster
    // (Rang 9): er ist das vierte Signal aus Abschnitt 5.2, aber das
    // schwaechste — und wenn er vom Athleten selbst kommt, ist er keine
    // Messung. Gemessen (Garmin, 0-100) hat Vorrang vor selbst eingeschaetzt
    // (1-10); liegen beide vor, steht der zweite als Zusatz daneben, statt
    // eine zweite Zelle mit derselben Ueberschrift und einer anderen Skala zu
    // erzeugen.
    ...(() => {
      const gemessen = garmin?.date === todayIso && garmin.averageStress != null ? garmin.averageStress : null;
      const selbst = today?.stressScore ?? null;
      if (gemessen == null && selbst == null) return [];
      return [
        gemessen != null
          ? {
              label: "Stress",
              rang: 9,
              wert: String(gemessen),
              einheit: "von 100",
              notiz: zusatz(
                "laut Garmin",
                garminAbruf ? `Stand ${garminAbruf}` : null,
                selbst != null ? `selbst eingeschätzt ${selbst} von 10` : null,
              ),
            }
          : {
              label: "Stress",
              rang: 9,
              wert: String(selbst),
              einheit: "von 10",
              notiz: zusatz("selbst eingeschätzt", healthStale && healthStand),
            },
      ];
    })(),
    // Load Ratio statt Body Battery (05.09.2026): die Belastung der Woche
    // gegen den Monat, mit derselben Einordnung und denselben Schwellen wie
    // auf /analytics (0.8 bis 1.3 gilt als sicher, Gabbett 2016). Body
    // Battery traegt die Tagesform weiterhin (getragenVon), steht hier nur
    // nicht mehr als Zelle.
    {
      label: "Load Ratio",
      rang: 4,
      info: ERKLAERUNG.loadRatio({ schwellen: profile.performanceSettings, radZuerst: laufRadFolge(reihenfolge)[0] === "ride" }),
      // Ohne tragfaehige Grundlast keine Zahl (acwrOk): mit einer einzigen Einheit
      // stand hier «4.00» neben «noch nicht aussagekräftig».
      wert: acwr > 0 ? (acwrOk ? acwr.toFixed(2) : "—") : null,
      leerGrund: "Noch keine Trainingslast",
      ton: acwr > 0 ? acwrLage : undefined,
      notiz: acwr > 0 ? `letzte 7 gegen 28 Tage · ${acwrWort}` : "sobald Einheiten aufgezeichnet sind",
    },
    // VO2max gehoert zu den Zahlen, nicht in eine eigene Karte darunter — dort
    // sah sie aus wie ein Fremdkoerper. Je Sportart eine Zelle, sobald die
    // Uhr eine liefert; ein zweites Geraet (Apple Health) kommt mit seiner
    // Quelle dazu, nie unter dem Garmin-Etikett. Den Rang bestimmt
    // garminVo2maxRaenge: die vorhandene Zahl, bei beiden die der
    // Hauptsportart, steht vorn — sonst fiel die Rad-VO2max als erste aus der
    // Zeile.
    // Die Zeile liest sich in der Folge des Rangs: wessen VO2max vorn steht
    // (bei beiden die der Hauptsportart), steht auch links — vorher stand
    // "VO2max Laufen" immer zuerst, auch bei einer Radfahrerin.
    ...(() => {
      const lauf: BelegZelle[] =
        garmin?.vo2maxRunning != null
          ? [
              {
                label: "VO2max Laufen",
                rang: vo2Rang.lauf,
                wert: String(garmin.vo2maxRunning),
                einheit: "ml/kg/min",
                // "gleich wie Rad · letzter Lauf 23.08." — derselbe Hinweis wie auf
                // /analytics und im Coach-Kontext (vo2maxLaufHinweis).
                notiz: zusatz("laut Garmin", vo2maxLaufHinweis(garmin), garmin.date !== todayIso && garminStand ? `Stand ${garminStand}` : null),
              },
            ]
          : [];
      const rad: BelegZelle[] =
        garmin?.vo2maxCycling != null
          ? [
              {
                label: "VO2max Rad",
                rang: vo2Rang.rad,
                wert: String(garmin.vo2maxCycling),
                einheit: "ml/kg/min",
                notiz: zusatz("laut Garmin", garmin.date !== todayIso && garminStand ? `Stand ${garminStand}` : null),
              },
            ]
          : [];
      return vo2Rang.rad < vo2Rang.lauf ? [...rad, ...lauf] : [...lauf, ...rad];
    })(),
    ...(() => {
      const alt = vo2maxAusMetrics(healthDays);
      return alt && alt.quelle !== "Garmin"
        ? [
            {
              label: "VO2max",
              rang: 11,
              wert: String(alt.wert),
              einheit: "ml/kg/min",
              notiz: zusatz(`laut ${alt.quelle}`, alt.datum !== todayIso ? `Stand ${relativerTag(alt.datum, todayIso)}` : null),
            },
          ]
        : [];
    })(),
    // Der Trainingsstatus kommt aus UNSERER Trainingslast
    // (lib/trainingsstatus.ts), damit er bei jedem Geraet dasteht — Garmins
    // eigenes Urteil gibt es nur bei Garmin, es steht als Zusatz in der
    // Notiz. Neben der VO2max, als Wort statt Zahl: als eigene Karte unter
    // den letzten sieben Tagen war er ein Rest des alten Layouts.
    (() => {
      const st = bestimmeTrainingsstatus({
        serie: bogen?.vergangen ?? [],
        heute: todayIso,
        ersteAktivitaet: activities.length ? activities[activities.length - 1].date : null,
        letzteAktivitaet: activities[0]?.date ?? null,
        ueberlastung: ueberlastung.level,
        taper: Boolean(upcoming && upcomingTaper && upcomingTaper.taper.phase !== "keiner"),
      });
      const garminUrteil = garmin?.trainingStatus ? `Garmin: ${statusText(garmin.trainingStatus).text}` : null;
      return st.key === "zu-wenig-daten"
        ? { label: "Trainingsstatus", rang: 5, wert: null, leerGrund: st.grund, notiz: garminUrteil }
        : {
            label: "Trainingsstatus",
            rang: 5,
            info: ERKLAERUNG.trainingsstatus(),
            wert: st.text,
            art: "wort" as const,
            ton: st.ton === "neutral" ? undefined : st.ton,
            notiz: zusatz(st.kurz, garminUrteil),
          };
    })(),
    // Schritte des Tages, von welcher Quelle auch immer (lib/geraeteWerte.ts:
    // Garmin nur mit heutigem Stand, sonst die Uhr-Zeile in health_metrics,
    // etwa Apple Health). Ein Zwischenstand — deshalb die Abruf-Uhrzeit bzw.
    // der Hinweis auf den letzten Upload.
    ...(() => {
      const st = schritteHeute(garmin, todayIso, healthDays);
      return st
        ? [
            {
              label: "Schritte heute",
              rang: 8,
              wert: st.wert.toLocaleString("de-CH"),
              notiz:
                st.quelle === "Garmin"
                  ? zusatz("laut Garmin", garminAbruf ? `Stand ${garminAbruf}` : "Zwischenstand")
                  : `laut ${st.quelle} · Stand des letzten Uploads`,
            },
          ]
        : [];
    })(),
    {
      label: "Woche",
      rang: 6,
      info: ERKLAERUNG.wocheDashboard(),
      wert: dauerText(Math.round(weekHours * 60)),
      art: "wort" as const,
      // 0 heisst "bewusst offen, der Coach bestimmt" (lib/settingsTool.ts), nicht
      // "null Stunden": bis zum 14.11.2026 stand dann die Wochenzeit "von 0 Min" da.
      notiz:
        profile.weeklyGoalHours != null && profile.weeklyGoalHours > 0
          ? `von ${dauerText(profile.weeklyGoalHours * 60)}${weekKm ? ` · ${weekKm}` : ""}`
          : `Ziel bestimmt der Coach${weekKm ? ` · ${weekKm}` : ""}`,
    },
  ];
  // EINE Reihe: was ueber dem Budget liegt, weicht nach Rang (siehe
  // lib/belegAuswahl.ts). Vorher stand die neunte Zelle allein in einer
  // zweiten Reihe.
  const belegAuswahl = waehleBelege(belege);

  // ── DIE QUELLE DER WERTE ────────────────────────────────────────────────
  //
  // Jeder Block, der Werte von Garmin-Geraeten zeigt oder aus ihnen rechnet,
  // nennt Garmin in seinem Kopf, und die Seite einmal unter der Schlagzeile
  // (lib/garminNennung.ts). Je Block nur, was DORT einfliesst: schlaeft jemand
  // mit einem Ring und laeuft mit der Uhr, steht Garmin nicht bei der Nacht.
  const quellenSeit = (von: string) => quellenDerEinheiten(activities.filter((a) => a.date >= von));
  const quellenAchse = vereineQuellen(
    achse.nachtBis != null ? quellenNacht : KEINE_QUELLEN,
    quellenDerEinheiten(activities.filter((a) => gemachtHeute.some((b) => b.id === a.id))),
  );
  const quellenForm = today ? quellenDerTage([today], ["restingHr", "hrv", "sleepHours", "bodyBattery"]) : KEINE_QUELLEN;
  const nennungForm = ausGarminDaten(quellenForm);
  const quellenBelege = vereineQuellen(
    today ? quellenDerTage([today], ["restingHr", "hrv", "sleepHours"]) : KEINE_QUELLEN,
    // Load Ratio: sieben gegen 28 Tage.
    quellenSeit(shiftIsoDate(todayIso, -27)),
    // Stress, VO2max, Schritte und Garmins Trainingsstatus sagen es in ihrer
    // Notiz selbst — gezaehlt wird nur, was die Auswahl wirklich zeigt.
    quellenAusNamen(belegAuswahl.map((z) => (z.notiz?.includes(GARMIN) ? GARMIN : null))),
  );
  const quellenBogen = bogen ? quellenSeit(bogen.von) : KEINE_QUELLEN;
  const nennungSeite = ausGarminDaten(
    vereineQuellen(quellenAchse, garminReadiness ? quellenAusNamen([GARMIN]) : quellenForm, quellenBelege, quellenBogen, quellenDerEinheiten(activities.slice(0, 3))),
  );

  const coachName = nameFuerStil(profile.coachStyle);
  const jetztText = `${String(jetztOrt.hour).padStart(2, "0")}:${String(jetztOrt.minute).padStart(2, "0")}`;

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* Die Uhr tickt im Browser (LiveUhr), die Rechnung dahinter kommt alle
          fuenf Minuten frisch vom Server — solange der Tab sichtbar ist. */}
      <LiveAktualisierung />

      {/* ══ DER SCREEN ═══════════════════════════════════════════════════
          Zwei Geometrien nebeneinander: links der Tag liegend als Achse,
          rechts derselbe Tag stehend als Protokoll. Sie zeigen dieselben drei
          Arten von Zeit — die Achse beantwortet "wann habe ich Platz", das
          Protokoll "wer hat wann gehandelt".

          Das Protokoll ist GENAU SO HOCH wie die linke Spalte (Urteil,
          Bereitschaft, Achse) — es fuellt seine Rasterzelle absolut, und nur
          die linke Spalte traegt die Zeilenhoehe. Darunter, ueber die volle
          Breite, die Zahlen.

          Unter lg stehen sie untereinander. Die Achse wird dort selbst zur
          senkrechten Schiene, weshalb das Protokoll auf dem Handy nur noch
          das Gespraech zeigt: derselbe Tag zweimal untereinander waere eine
          Wiederholung, keine zweite Sicht. */}
      {/* Seit die Seite fensterbreit ist, waechst die linke Spalte auf einem
          grossen Monitor ins Uferlose. Die rechte darf deshalb ab 1536px
          mitwachsen, und ab 1920px begrenzt sich das Ganze — mehr als rund
          2000px Textbreite liest niemand. */}
      <div className="mx-auto grid w-full max-w-[112rem] gap-8 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-9 xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0 space-y-7">
      {/* ── KOPF UND URTEIL ─────────────────────────────────────────────── */}
      <header className="rise rise-1">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-[15px] text-muted">
            {tagesgruss} {vorname(profile.name) || profile.name}.
          </p>
          <p className="tnum text-[12px] text-faint">
            {datumLang(todayIso)} · <LiveUhr initial={jetztText} zeitzone={profile.timezone} />
          </p>
        </div>

        <h1 className="font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[42px] lg:text-[48px]">
          <span
            className={
              urteil.ton === "brand"
                ? "text-brand [text-decoration-color:color-mix(in_srgb,var(--brand)_45%,transparent)] [text-decoration-line:underline] [text-decoration-style:dotted] [text-decoration-thickness:2px] [text-underline-offset:7px]"
                : "text-ink"
            }
          >
            {urteil.kopf}
          </span>
          {urteil.rest ? <> {urteil.rest}</> : null}
        </h1>
        <GarminNennung text={nennungSeite} className="mt-2" />

        {/* Zwei Einheiten am selben Tag (8.4) bekommen ihren Tagesabschnitt
            dazu — sonst stuende die zweite nur als Randnotiz da, obwohl die
            Reihenfolge zwischen ihnen der ganze Punkt ist. */}
        {/* Nennt die Schlagzeile die zweite Einheit schon ("heute Abend noch
            Fussballtraining, 19:30"), stuende sie hier ein zweites Mal. */}
        {todayAll.length > 1 && !urteil.rest.includes(todayAll[1].title) && (
          <p className="mt-2 text-[15px] text-ink">
            Dazu {slotLabel(todayAll[1].slot)?.toLowerCase() ?? "später"}: {todayAll[1].title}
            {todayAll[1].durationMin ? `, ${todayAll[1].durationMin} Minuten` : ""}
          </p>
        )}

        <p className="mt-3 max-w-[52ch] text-[15px] leading-relaxed text-muted">
          {/* Der Plan-Text endet oft ohne Satzzeichen ("flach halten"). Ohne
              den ergaenzten Punkt lief er in den naechsten Satz hinein. */}
          {/* Ist die Einheit schon gemacht, ist ihre Beschreibung kein
              Auftrag mehr, sondern das, was geplant WAR — sonst liest sich
              "45 Min locker, HF unter 155" nach dem Lauf wie eine Anweisung. */}
          {todayWorkout?.detail
            ? `${heuteSollIst[0]?.outcome === "gemacht" ? "Geplant war: " : ""}${todayWorkout.detail.replace(/[.;,]?\s*$/, "")}. `
            : ""}
          {gemachtHeute.length > 0
            ? `Aufgezeichnet: ${gemachtHeute.map((b) => `${b.titel} (${Math.round((b.bis - b.von) * 60)} Min${b.nennung ? `, ${b.nennung}` : ""})`).join(", ")}.`
            : latestActivity
              ? // Ohne Aufzeichnung von heute ist die letzte Einheit der
                // naechstbeste Anhaltspunkt. Distanz nur, wenn es eine gibt:
                // "Fussballmatch (0 km)" las sich wie ein Abbruch.
                `Zuletzt ${relativerTag(latestActivity.date, todayIso)}: ${latestActivity.title} (${
                  latestActivity.distanceKm > 0
                    ? `${latestActivity.distanceKm} km`
                    : `${latestActivity.durationMin} Min`
                }${garminDerEinheit(latestActivity).length > 0 ? `, ${quelleDerEinheit(latestActivity)}` : ""}).`
              : "Noch keine Trainings erfasst."}{" "}
          {/* "Eher auf den Abend legen" gilt nur, solange es etwas zu legen
              gibt — nach dem Lauf, oder wenn abends das Vereinstraining
              feststeht, bleibt vom Hitze-Hinweis nur das Trinken. */}
          {hot
            ? urteil.fenster
              ? `Es wird heiss, bis ${weather.maxTempC}°C: eher auf den Abend legen und über den Tag verteilt trinken.`
              : `Es wird heiss, bis ${weather.maxTempC}°C: über den Tag verteilt trinken.`
            : `Wetter: ${weather.tempC}°C, ${weather.description}${weather.isMock ? " (Demo)" : ""}.`}
        </p>

      </header>

      {/* ── NOCH KEINE QUELLE ──────────────────────────────────────────────
          Ohne verbundene Uhr steht die Handlung oben, nicht erst unter «Letzte
          Aktivitäten» (Chlauslauf-Audit, 01.12.2026). Ein Hinweis, keine
          Sperre: wer ohne Uhr trainiert, liest eine Zeile und scrollt weiter.
          Sie verschwindet, sobald eine Datenquelle verbunden ist
          (lib/datenquelle.ts — Telegram, Kalender, Intervals und Strava zaehlen nicht). */}
      {!quelleVerbunden ? (
        <section aria-label="Uhr verbinden" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl border border-hairline bg-surface px-4 py-3">
          <p className="text-[13.5px] text-ink">
            <span className="font-semibold">Verbinde deine Uhr</span>
            <span className="text-muted"> — dann landen deine Einheiten und deine Erholung von selbst hier, und dein Coach plant damit.</span>
          </p>
          {/* knopf (48 px), nicht knopf-klein (36 px): die Hauptaktion am Handy braucht mindestens 44 px Tippflaeche. */}
          <Link href="/verbindungen" className="knopf shrink-0">
            Uhr verbinden
          </Link>
        </section>
      ) : null}

      {/* ── TAGESFORM ───────────────────────────────────────────────────── */}
      {/* Die Ueberschrift ist der Titel der Skala selbst — eine zusaetzliche
          sr-only-Zeile haette Vorlesern "Tagesform" zweimal hintereinander
          gesagt. */}
      <section aria-label="Tagesform" className="rise rise-1">
        {garminReadiness ? (
          <Skala
            titel="Bereitschaft"
            wert={garminReadiness.score}
            min={0}
            max={100}
            linksLabel="0"
            rechtsLabel="100"
            hinweis={
              <>
                {garminReadiness.level ? `${garminReadiness.level}, ` : ""}
                <GarminNennung inline text="gemessen von Garmin" />
                {garminReadiness.recoveryTimeHours != null
                  ? ` · noch ${Math.round(garminReadiness.recoveryTimeHours)} h Erholung empfohlen`
                  : ""}
                {readiness.hasData ? ` · unsere Rechnung: ${readiness.score}` : ""}
              </>
            }
          />
        ) : (
          <Skala
            titel="Bereitschaft"
            info={readiness.hasData ? ERKLAERUNG.tagesform({ signale: readiness.signale }) : null}
            wert={readiness.hasData ? readiness.score : null}
            min={0}
            max={100}
            linksLabel="0"
            rechtsLabel="100"
            hinweis={
              readiness.hasData
                ? getragenVon.length > 0
                  ? (
                      <>
                        {aufzaehlung(getragenVon)} tragen diesen Wert
                        {nennungForm ? (
                          <>
                            , <GarminNennung inline text={nennungForm} />
                          </>
                        ) : null}
                        .
                      </>
                    )
                  : readiness.label
                : readinessQuelle === "veraltet"
                  ? `Deine Uhr hat heute noch keinen Wert geliefert — letzter Stand ${garminStand}.`
                  : readinessQuelle === "nie"
                    ? "Deine Uhr misst selbst keine Readiness."
                    : "Noch kein Gerät verbunden."
            }
          />
        )}
        {!garminReadiness && readiness.hasData && readiness.signale < 3 && (
          <p className="mt-1 text-[12.5px] text-faint">
            Gerechnet aus {readiness.signale} von 4 Signalen — das ist eine Tendenz, keine Messung.
          </p>
        )}
      </section>

      {/* ── DER TAG ─────────────────────────────────────────────────────── */}
      <TagesAchse
        von={achse.von}
        bis={achse.bis}
        jetzt={achse.jetzt}
        bloecke={achse.bloecke}
        stille={achse.stille}
        nachtBis={achse.nachtBis}
        nachtDauerStd={achse.nachtDauerStd}
        fenster={urteil.fenster}
        karte={karte}
        zeitzone={profile.timezone}
        nennung={vonGarminGemessen(quellenAchse)}
      />
        </div>

        {/* Der Tag stehend. Auf dem Handy trennt ihn eine Haarlinie vom
            Vorherigen, auf dem Desktop die Spaltenkante. Die Zelle ist
            relativ und traegt selbst keine Hoehe — das Protokoll fuellt sie
            absolut aus, so hoch wie die linke Spalte. */}
        <div className="relative min-w-0 border-t border-hairline pt-6 lg:min-h-[28rem] lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <Protokoll
            eintraege={protokoll}
            verbunden={connectedDeviceNames}
            coachName={coachName}
            zeitzone={profile.timezone}
            stand={new Date().toISOString()}
            nennung={nennungSeite || connections.some((c) => c.provider === "garmin") ? mitGarminDaten(OHNE_MODELL) : null}
          />
        </div>
      </div>

      {/* ── WORAUS DAS ENTSTEHT ─────────────────────────────────────────── */}
      {/* Die Zahlen ueber die volle Breite, unter beiden Spalten. */}
      <div className="mx-auto w-full max-w-[112rem] space-y-3">
        <BelegZeile titel="Woraus dieses Urteil entsteht" zellen={belegAuswahl} nennung={ausGarminDaten(quellenBelege)} />

        {/* Die Leitplanke, unter der die Zahlen darueber zu lesen sind —
            jedes Glied sagt, was es ist: Sportart, Zyklus, Phase, Herkunft
            des Plans. Als Tabelle mit Beschriftung links, nicht als ein
            Fliesstext: der Phasen-Fokus des Coachs ist ein ganzer Absatz, und
            in 12 px neben drei anderen Angaben war er nicht mehr lesbar. */}
        <dl className="grid gap-x-6 gap-y-2 border-t border-hairline pt-4 text-[13.5px] leading-relaxed sm:grid-cols-[auto_minmax(0,1fr)]">
          <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint sm:pt-[3px]">Sportart</dt>
          <dd className="text-ink">
            {sportLabel(profile.sport)}
            {zyklusAnzeige(profile) ? (
              <span className="text-muted">
                {" · "}
                {zyklusAnzeige(profile).replace(/^\s*·\s*/, "").replace("Zyklus-Woche ", "Zyklus-Woche ").replace("/4", " von 4")}
              </span>
            ) : null}
          </dd>
          <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint sm:pt-[3px]">Phase</dt>
          <dd>
            <span className="font-medium text-ink">{anzeigePhase.label}</span>
            {anzeigePhase.focus ? <p className="mt-0.5 max-w-[80ch] text-muted">{anzeigePhase.focus}</p> : null}
          </dd>
          <dt className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint sm:pt-[3px]">Plan</dt>
          <dd className="text-muted">
            {hasCustomPlan
              ? `Von ${coachName} erstellt${customPlanSource ? ` (${customPlanSource})` : ""}.`
              : "Standardplan — noch nicht vom Coach angepasst."}
          </dd>
        </dl>
      </div>

      {/* ── HINWEISE ────────────────────────────────────────────────────── */}
      {(syncError ||
        probezeitHinweis ||
        (upcoming && upcomingTaper && upcomingTaper.taper.phase !== "keiner") ||
        !profile.onboardingCompleted) && (
        <div className="rise rise-4 space-y-3">
          {upcoming && upcomingTaper && upcomingTaper.taper.phase !== "keiner" && (
            <Hinweis art="warnung">
              <span className="font-medium text-ink">Taper, {upcoming.name}:</span> {upcomingTaper.taper.note}
            </Hinweis>
          )}
          {!profile.onboardingCompleted && (
            <Hinweis>
              <span className="font-medium text-ink">Fast fertig:</span> Trag auf deinem{" "}
              <Link href="/profil" className="text-brand underline underline-offset-2">
                Profil
              </Link>{" "}
              dein Ziel ein und bestätige Sportart und Level, damit der Coach genauer planen kann.
            </Hinweis>
          )}
          {probezeitHinweis && (
            // Eine Pause hat der Athlet selbst gewaehlt — ein Hinweis, keine Warnung.
            <Hinweis art={probezeit.status === "abgelaufen" ? "gefahr" : probezeit.status === "pausiert" ? "info" : "warnung"}>
              <span className="font-medium text-ink">{probezeit.status === "abo" || probezeit.status === "pausiert" ? "Abo:" : "Probezeit:"}</span>{" "}
              {probezeitText(probezeit, { syncFuerKiApps })}{" "}
              <Link
                href={probezeit.status === "pausiert" ? ABO_AKTIVIEREN_PFAD : "/abo"}
                className="text-ink underline decoration-dotted underline-offset-4"
              >
                {probezeit.status === "pausiert" ? "Wieder aktivieren" : probezeit.status === "abo" ? "Abo verwalten" : "Zum Abo"}
              </Link>
            </Hinweis>
          )}
          {syncError && (
            <Hinweis art="gefahr">
              <span className="font-medium text-ink">Aktualisierung teilweise fehlgeschlagen:</span> {syncError}
            </Hinweis>
          )}
        </div>
      )}

      {/* Die Aktionszeile (Coach sprechen, Plan ansehen, Jetzt aktualisieren,
          Quellen-Umschalter) ist weg — auf Wunsch: "das braucht es dort
          nicht". Der Coach hat sein Feld rechts, der Plan sein Menue, der
          Sync laeuft von selbst, und die Quellen wechselt man auf /analytics. */}

      {/* ── DER BOGEN ───────────────────────────────────────────────────────
          Gemessene Fitness der letzten Wochen, Prognose aus dem Plan bis zum
          naechsten Rennen. Ersetzt HRV-Trend und Kilometer je Tag — beides
          steht in der Tiefe auf /analytics. */}
      {bogen && (
        <div className="mx-auto w-full max-w-[112rem]">
          <TrainingsBogen bogen={bogen} nennung={ausGarminDaten(quellenBogen)} />
        </div>
      )}

      {/* ── LETZTE 7 TAGE UND LETZTE AKTIVITAETEN ───────────────────────── */}
      <div className="mx-auto grid w-full max-w-[112rem] gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
        {/* 14 Tage: die Balken und der Umriss der Woche davor. */}
        <WochenvergleichZeile vergleich={vergleich} nennung={ausGarminDaten(quellenSeit(shiftIsoDate(todayIso, -13)))} />
        <div className="border-t border-hairline pt-4">
          <ActivitiesPanel
            activities={activities}
            last7Dates={[]}
            performanceSettings={profile.performanceSettings}
            nurListe
            streckeAufUhr={streckenMoeglich(connections.find((c) => c.provider === "garmin"))}
          />
        </div>
      </div>

      {activities.length === 0 && quelleVerbunden && (
        <p className="text-[13.5px] text-muted">
          Noch keine Trainings. Sie erscheinen hier, sobald{" "}
          <Link href="/verbindungen" className="text-brand underline underline-offset-2">
            deine verbundene Quelle
          </Link>{" "}
          die erste Einheit liefert.
        </p>
      )}

      {/* Strava-Einheiten stehen getrennt und nur dort (lib/stravaGrenze.ts). */}
      {connections.some((c) => c.provider === "strava") && (
        <p className="mx-auto w-full max-w-[112rem] text-[13px] text-muted">
          Was von Strava kommt, siehst du{" "}
          <Link href="/analytics#strava-titel" className="text-brand underline underline-offset-2">
            in der Analyse
          </Link>
          .
        </p>
      )}
    </div>
  );
}

/** "Mittwoch, 27. August" — ausgeschrieben, damit der Tag lesbar ist. */
function datumLang(iso: string): string {
  const [j, m, t] = iso.split("-").map(Number);
  const tage = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  const monate = [
    "Januar", "Februar", "März", "April", "Mai", "Juni",
    "Juli", "August", "September", "Oktober", "November", "Dezember",
  ];
  const wt = tage[new Date(Date.UTC(j, m - 1, t)).getUTCDay()];
  return `${wt}, ${t}. ${monate[m - 1]}`;
}

/** Auf eine Laenge kuerzen, am Wortende — fuer die Detailkarte. */
function kurz(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const schnitt = t.slice(0, max);
  const wort = schnitt.lastIndexOf(" ");
  return `${(wort > max * 0.6 ? schnitt.slice(0, wort) : schnitt).trimEnd()}…`;
}

/** "Ruhepuls, HRV und Schlaf" — mit "und" vor dem letzten Glied. */
function aufzaehlung(werte: string[]): string {
  if (werte.length === 0) return "";
  if (werte.length === 1) return werte[0];
  return `${werte.slice(0, -1).join(", ")} und ${werte[werte.length - 1]}`;
}

const DEVICE_LABEL: Record<string, string> = {
  strava: "Strava",
  garmin: "Garmin",
  whoop: "WHOOP",
  oura: "Oura",
  polar: "Polar",
  suunto: "Suunto",
  wahoo: "Wahoo",
  coros: "COROS",
  zwift: "Zwift",
  mywhoosh: "MyWhoosh",
  apple_health: "Apple Health",
  health_connect: "Health Connect",
  google_health: "Google Health",
};

/** "heute", "gestern", "vorgestern" — sonst das Datum. */
function relativerTag(datum: string, heute: string): string {
  if (datum === heute) return "heute";
  if (datum === shiftIsoDate(heute, -1)) return "gestern";
  if (datum === shiftIsoDate(heute, -2)) return "vorgestern";
  const [j, m, t] = datum.split("-");
  return `am ${t}.${m}.${j}`;
}
