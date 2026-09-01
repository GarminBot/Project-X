import Link from "next/link";
import { einheitenAmTag } from "@/lib/planner";
import { slotLabel } from "@/db/schema";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { dispatchProactiveCheck } from "@/lib/proactive";
import { raceStatus, sportLabel, taperAnkerRennen } from "@/lib/framework";
import { requireExistingUser } from "@/lib/auth";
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
import { syncAllProvidersAction } from "@/lib/actions";
import { currentHourZurich, lastDaysZurich, shiftIsoDate, todayIsoZurich } from "@/lib/time";
import { getWeather } from "@/lib/weather";
import { mergeDuplicateActivities } from "@/lib/analyticsShaping";
import { resolveSourceOrder, waehlbareQuellen } from "@/lib/sourcePriority";
import { LAST_ZEILEN } from "@/lib/trainingLoad";
import SubmitButton from "@/components/SubmitButton";
import ActivitiesPanel from "@/components/ActivitiesPanel";
import GarminPanel from "@/components/GarminPanel";
import TagesAchse from "@/components/dashboard/TagesAchse";
import { BelegZeile, Hinweis, Skala, type BelegZelle } from "@/components/dashboard/Bausteine";
import { baueAchse, bestimmeUrteil, type Tageslage } from "@/lib/tagesachse";
import { baueProtokoll } from "@/lib/protokoll";
import Protokoll from "@/components/dashboard/Protokoll";
import { getCalendarEvents, getCoachMessages } from "@/lib/repo";
import { zonenTeile } from "@/lib/time";
import type { GarminSnapshot } from "@/lib/garminMetrics";
import { schritteHeute, vo2maxAusMetrics } from "@/lib/geraeteWerte";

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ activitySource?: string; healthSource?: string; syncError?: string }>;
}) {
  const user = await requireExistingUser();
  const { activitySource, healthSource, syncError } = await searchParams;

  const [profile, activitySources, healthSources, races, connections] = await Promise.all([
    getAthleteProfile(user.sub),
    getActivitySources(user.sub),
    getHealthMetricSources(user.sub),
    getRaces(user.sub),
    getConnections(user.sub),
  ]);

  // Fuer JEDES Konto ohne abgeschlossenes Kennenlernen — nicht mehr nur nach
  // dem Profil-Formular: das Onboarding laeuft komplett im Chat, der Coach
  // fragt Sportart/Level/Ziel selbst und traegt sie per Werkzeug ein.
  if (!profile.coachIntroCompleted) {
    redirect("/coach");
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
  after(async () => {
    try {
      await syncAllProviders(user.sub);
    } catch (err) {
      console.error("Auto-Sync beim Dashboard-Laden fehlgeschlagen:", err);
    }
  });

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
    getActivities(user.sub, LAST_ZEILEN),
    // Ohne Umschalter (healthSource undefined) fällt jedes einzelne FELD auf
    // die nächste Quelle der Reihenfolge zurück; mit Umschalter gilt strikt
    // die gewählte Quelle. Beides ist gewollt: die automatische Anzeige soll
    // möglichst vollständig sein, die manuelle Wahl soll wirklich zwingen.
    getHealthMetrics(user.sub, 7, healthSource, profile.sourcePriority),
    // Garmins eigene Werte — lagen seit dem Sync in der Datenbank, waren aber
    // auf keiner Seite sichtbar, nur im Coach-Kontext.
    getLatestGarminSnapshot(user.sub),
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
  const readiness = computeReadiness(
    healthDays.map((h) => ({ date: h.date, sleepHours: h.sleepHours, restingHr: h.restingHr, restingHrMethod: h.restingHrMethod, hrv: h.hrv, bodyBattery: h.bodyBattery })),
    activities.map((a) => ({ date: a.date, durationMin: a.durationMin })),
  );
  const { plan, isCustom: hasCustomPlan, source: customPlanSource, currentPhase: phase } = await ladePlanSicht(user.sub, profile);
  // Anzeige-Phase: in der Deloadwoche gilt dieselbe Regel wie im Prompt,
  // sonst stuende "Deloadwoche" direkt ueber "70-80 % Volumen".
  const anzeigePhase = phasenAnzeige(profile, phase);

  const todayIso = todayIsoZurich();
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
  const weekKm = weekActivities.reduce((s, a) => s + a.distanceKm, 0);
  // Wochenumfang in STUNDEN — auf Nutzerwunsch die Leitgrösse statt km
  // (km passt nicht über Sportarten hinweg: 2 h Rad sind mehr km als 2 h
  // Lauf, sagen aber übers Pensum dasselbe).
  const weekHours = weekActivities.reduce((s, a) => s + a.durationMin, 0) / 60;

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

  // "Manuell" gehoert NICHT in den Umschalter: von Hand nachgetragene
  // Einheiten und Werte zaehlen ohnehin IMMER mit, unabhaengig von der
  // gewaehlten Geraetequelle (lib/repo.ts getActivities/getHealthMetrics
  // fuehren sie zusaetzlich bzw. feldweise zusammen). Als waehlbare Option
  // suggeriert es eine Trennung, die es nicht gibt.
  //
  // Dasselbe gilt seit den Indoor-Plattformen fuer ZUSATZ_QUELLEN (Zwift,
  // MyWhoosh): sie decken nur Rollentrainer-Fahrten ab. Waehlbar zu sein
  // hiesse hier "alles andere ausblenden" — genau das, was sie nicht tun
  // sollen. Deshalb der gemeinsame Filter statt zweimal `!== "Manuell"`.
  const waehlbareAktivitaetsQuellen = waehlbareQuellen(activitySources);
  const waehlbareGesundheitsQuellen = waehlbareQuellen(healthSources);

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
  const termineHeute = await getCalendarEvents(user.sub, todayIso, todayIso).catch(() => []);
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
  const heuteSollIst = comparePlanToActual(
    todayAll.map((w) => ({ date: todayIso, day: w.day, title: w.title, slot: w.slot, outcome: null })),
    activities
      .filter((a) => a.date === todayIso)
      .map((a) => ({
        date: a.date,
        title: a.title,
        distanceKm: a.distanceKm,
        durationMin: a.durationMin,
        startZeit: a.startedAt ?? null,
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

  const achse = baueAchse({
    aktivitaeten: activities
      .filter((a) => a.date === todayIso)
      .map((a) => ({ title: a.title, startedAt: a.startedAt, durationMin: a.durationMin, type: a.type })),
    geplant: nochOffen.map((w) => ({
      title: w.title,
      detail: w.detail,
      slot: w.slot,
      durationMin: w.durationMin,
      startTime: w.startTime,
    })),
    termine: termineHeute.map((t) => ({
      title: t.title,
      startTime: t.startTime,
      endTime: t.endTime,
      allDay: t.allDay,
      busy: t.busy,
    })),
    jetzt: jetztOrt.hour + jetztOrt.minute / 60,
    // Ortszeit, nicht UTC: sleep_end_at ist ein timestamp, und die rohe
    // UTC-Stunde daraus laege in der Schweiz ein bis zwei Stunden daneben.
    nachtBisStd: today?.sleepEndAt ? zonenTeile(today.sleepEndAt, profile.timezone).minuten / 60 : null,
  });

  // Mini-Trends: letzte 7 Tage, ältester zuerst — dieselbe Quellenauswahl wie
  // oben (activitySource/healthSource), damit "Umschalten" auch die Grafiken
  // aktualisiert.
  const last7Dates = lastDaysZurich(7).days;
  const kmByDate = new Map<string, number>();
  for (const a of activities) kmByDate.set(a.date, (kmByDate.get(a.date) ?? 0) + a.distanceKm);
  const hrvByDate = new Map(healthDays.map((h) => [h.date, h.hrv]));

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
    offeneZeilen: nochOffen.length,
    keinPlan: keinPlanHeute,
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
  const karte = naechste
    ? {
        von: naechste.von,
        titel: naechste.titel,
        marke:
          todayWorkout?.watchStatus === "pushed"
            ? "Liegt auf der Uhr"
            : todayWorkout?.watchStatus === "push_failed"
              ? "Uhr-Push fehlgeschlagen"
              : todayWorkout?.watchStatus === "pending_approval"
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

  const belege: BelegZelle[] = [
    {
      label: "Ruhepuls",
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
      wert: today?.hrv != null ? String(Math.round(today.hrv)) : null,
      einheit: "ms",
      leerGrund: "Dein Gerät misst keine",
      notiz: zusatz(
        fremdQuelle("hrv") && `von ${fremdQuelle("hrv")}`,
        unterdrueckt("hrv"),
        healthStale && today?.hrv != null && healthStand,
      ),
    },
    {
      label: "Schlaf",
      wert: today?.sleepHours != null ? String(today.sleepHours) : null,
      einheit: "h",
      leerGrund: "Keine Daten von der Uhr",
      notiz: zusatz(
        healthStale ? `Stand ${healthStand}` : "letzte Nacht",
        fremdQuelle("sleepHours") && `von ${fremdQuelle("sleepHours")}`,
        unterdrueckt("sleepHours"),
      ),
    },
    {
      label: bodyBatteryQuelle === "Whoop" ? "Recovery" : "Body Battery",
      wert: today?.bodyBattery != null ? String(today.bodyBattery) : null,
      einheit: "von 100",
      leerGrund: "Keine Daten von der Uhr",
      notiz: zusatz(
        fremdQuelle("bodyBattery") && `von ${fremdQuelle("bodyBattery")}`,
        unterdrueckt("bodyBattery"),
        healthStale && today?.bodyBattery != null && healthStand,
      ),
    },
    {
      label: "Woche",
      wert: weekHours.toFixed(1),
      einheit: "h",
      notiz:
        profile.weeklyGoalHours != null
          ? `von ${profile.weeklyGoalHours} h · ${weekKm.toFixed(1)} km`
          : `Ziel bestimmt der Coach · ${weekKm.toFixed(1)} km`,
    },
  ];
  // Der subjektive Stress ist KEINE Dauerkachel: er kommt vom Athleten selbst
  // (1-10, ueber den Chat), nicht vom Geraet. Ein Strich an dieser Stelle
  // wuerde eine Messung suggerieren, die es gar nicht geben kann.
  if (today?.stressScore != null) {
    belege.push({
      label: "Stress",
      wert: String(today.stressScore),
      einheit: "von 10",
      notiz: zusatz("selbst eingeschätzt", healthStale && healthStand),
    });
  }

  return (
    <div className="space-y-8 sm:space-y-10">
      {/* ══ DER SCREEN ═══════════════════════════════════════════════════
          Zwei Geometrien nebeneinander: links der Tag liegend als Achse,
          rechts derselbe Tag stehend als Protokoll. Sie zeigen dieselben drei
          Arten von Zeit — die Achse beantwortet "wann habe ich Platz", das
          Protokoll "wer hat wann gehandelt".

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
            {tagesgruss}, {profile.name}.
          </p>
          <p className="tnum font-mono text-[12px] text-faint">
            {datumLang(todayIso)} · {String(jetztOrt.hour).padStart(2, "0")}:
            {String(jetztOrt.minute).padStart(2, "0")}
          </p>
        </div>

        <h1 className="font-[family-name:var(--font-display)] text-[32px] font-medium leading-[1.06] tracking-[-0.025em] text-ink sm:text-[42px] lg:text-[48px]">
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

        {/* Zwei Einheiten am selben Tag (8.4) bekommen ihren Tagesabschnitt
            dazu — sonst stuende die zweite nur als Randnotiz da, obwohl die
            Reihenfolge zwischen ihnen der ganze Punkt ist. */}
        {todayAll.length > 1 && (
          <p className="mt-2 text-[15px] text-ink">
            Dazu {slotLabel(todayAll[1].slot)?.toLowerCase() ?? "später"}: {todayAll[1].title}
            {todayAll[1].durationMin ? `, ${todayAll[1].durationMin} Minuten` : ""}
          </p>
        )}

        <p className="mt-3 max-w-[52ch] text-[15px] leading-relaxed text-muted">
          {/* Der Plan-Text endet oft ohne Satzzeichen ("flach halten"). Ohne
              den ergaenzten Punkt lief er in den naechsten Satz hinein. */}
          {todayWorkout?.detail ? `${todayWorkout.detail.replace(/[.;,]?\s*$/, "")}. ` : ""}
          {gemachtHeute.length > 0
            ? `Heute ist bereits aufgezeichnet: ${gemachtHeute.map((b) => b.titel).join(", ")}.`
            : latestActivity
              ? // Ohne Aufzeichnung von heute ist die letzte Einheit der
                // naechstbeste Anhaltspunkt. Distanz nur, wenn es eine gibt:
                // "Fussballmatch (0 km)" las sich wie ein Abbruch.
                `Zuletzt ${relativerTag(latestActivity.date, todayIso)}: ${latestActivity.title} (${
                  latestActivity.distanceKm > 0
                    ? `${latestActivity.distanceKm} km`
                    : `${latestActivity.durationMin} Min`
                }).`
              : "Noch keine Trainings erfasst."}{" "}
          {hot
            ? `Es wird heiss, bis ${weather.maxTempC}°C: eher auf den Abend legen und über den Tag verteilt trinken.`
            : `Wetter: ${weather.tempC}°C, ${weather.description}${weather.isMock ? " (Demo)" : ""}.`}
        </p>

      </header>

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
                {garminReadiness.level ? `${garminReadiness.level}, ` : ""}von deiner Uhr gemessen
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
            wert={readiness.hasData ? readiness.score : null}
            min={0}
            max={100}
            linksLabel="0"
            rechtsLabel="100"
            hinweis={
              readiness.hasData
                ? getragenVon.length > 0
                  ? `${aufzaehlung(getragenVon)} tragen diesen Wert.`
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
        fenster={urteil.fenster}
        karte={karte}
      />

      {/* ── WORAUS DAS ENTSTEHT ─────────────────────────────────────────── */}
      <BelegZeile titel="Woraus dieses Urteil entsteht" zellen={belege} />

      {/* Sportart und Phase — die Leitplanke, unter der die Zahlen darueber
          zu lesen sind. Und woher der Plan stammt: ein vom Coach erstellter
          Plan ist etwas anderes als der Formel-Rueckfall. */}
      <p className="text-[12.5px] text-faint">
        {sportLabel(profile.sport)}
        {zyklusAnzeige(profile)} · <span className="text-muted">{anzeigePhase.label}</span> —{" "}
        {anzeigePhase.focus}
        {hasCustomPlan ? (
          <>
            {" · "}
            <span className="text-muted">
              Eigener Plan{customPlanSource ? ` aus ${customPlanSource}` : ""}
            </span>
          </>
        ) : null}
      </p>
        </div>

        {/* Der Tag stehend. Auf dem Handy trennt ihn eine Haarlinie vom
            Vorherigen, auf dem Desktop die Spaltenkante. */}
        <div className="min-w-0 border-t border-hairline pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
          <Protokoll eintraege={protokoll} verbunden={connectedDeviceNames} />
        </div>
      </div>

      {/* ── HINWEISE ────────────────────────────────────────────────────── */}
      {(syncError ||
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
          {syncError && (
            <Hinweis art="gefahr">
              <span className="font-medium text-ink">Aktualisierung teilweise fehlgeschlagen:</span> {syncError}
            </Hinweis>
          )}
        </div>
      )}

      {/* ── AKTIONEN ────────────────────────────────────────────────────── */}
      <section aria-label="Aktionen" className="rise rise-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-hairline pt-5">
        <Link
          href="/coach"
          className="rounded-full bg-brand px-4 py-2 text-[13.5px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out active:scale-[0.97]"
        >
          Mit dem Coach sprechen
        </Link>
        <Link href="/plan" className="text-[13.5px] text-muted underline-offset-4 hover:text-ink hover:underline">
          Ganzen Plan ansehen
        </Link>
        {connectedDeviceNames.length > 0 ? (
          <>
            <form action={syncAllProvidersAction}>
              <SubmitButton
                pendingText="Aktualisiert…"
                className="text-[13.5px] text-muted underline-offset-4 transition-transform duration-150 ease-out hover:text-ink hover:underline active:scale-[0.97] disabled:opacity-60"
              >
                Jetzt aktualisieren
              </SubmitButton>
            </form>
            <span className="text-[12.5px] text-faint">Verbunden: {connectedDeviceNames.join(", ")}</span>
          </>
        ) : (
          <Link href="/verbindungen" className="text-[13.5px] text-brand underline-offset-4 hover:underline">
            Noch kein Gerät verbunden
          </Link>
        )}
        {(waehlbareAktivitaetsQuellen.length > 1 || waehlbareGesundheitsQuellen.length > 1) && (
          <span className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] sm:ml-auto">
            {waehlbareAktivitaetsQuellen.length > 1 && (
              <SourceToggle
                label="Aktivitäten"
                param="activitySource"
                current={resolvedActivitySource}
                options={waehlbareAktivitaetsQuellen}
                otherParam="healthSource"
                otherValue={healthSource}
                erzwungen={activitySource != null}
                wirkung="Alle Einheiten bleiben sichtbar — diese Quelle liefert bevorzugt die Messwerte, wenn eine Einheit in mehreren steht."
              />
            )}
            {waehlbareGesundheitsQuellen.length > 1 && (
              <SourceToggle
                label="Erholung"
                param="healthSource"
                current={resolvedHealthSource}
                options={waehlbareGesundheitsQuellen}
                otherParam="activitySource"
                otherValue={activitySource}
                erzwungen={healthSource != null}
                wirkung="Diese Quelle gilt strikt — fehlende Werte werden dann nicht mehr von einem anderen Gerät ergänzt."
              />
            )}
          </span>
        )}
      </section>

      {/* ── WAS DIE UHR SELBST RECHNET ──────────────────────────────────── */}
      <GarminPanel
        snapshot={garmin}
        heute={todayIso}
        stand={garminRow?.fetchedAt ?? null}
        ohneReadiness={garminReadiness != null}
        kompakt
        alternativ={{ vo2max: vo2maxAusMetrics(healthDays), schritte: schritteHeute(null, todayIso, healthDays) }}
      />

      {/* ── VERLAUF ─────────────────────────────────────────────────────── */}
      <div className="grid gap-8 border-t border-hairline pt-6 md:grid-cols-2">
        <MiniBars title="HRV-Trend" unit="ms" dates={last7Dates} valueByDate={hrvByDate} />
        <MiniBars title="Kilometer je Tag" unit="km" dates={last7Dates} valueByDate={kmByDate} />
      </div>

      {/* ActivitiesPanel liefert ZWEI Geschwister (Belastungsbalken und Liste)
          und erwartet dafuer ein dreispaltiges Raster — ohne das lagen beide
          untereinander in voller Breite. */}
      <div className="grid gap-8 border-t border-hairline pt-6 md:grid-cols-3">
        <ActivitiesPanel activities={activities} last7Dates={last7Dates} performanceSettings={profile.performanceSettings} />
      </div>
      {activities.length === 0 && (
        <p className="text-[13.5px] text-muted">
          Noch keine Trainings.{" "}
          <Link href="/verbindungen" className="text-brand underline underline-offset-2">
            Strava oder Garmin verbinden
          </Link>
          , damit deine Einheiten automatisch hier landen.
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

/** "Ruhepuls, HRV und Schlaf" — mit "und" vor dem letzten Glied. */
function aufzaehlung(werte: string[]): string {
  if (werte.length === 0) return "";
  if (werte.length === 1) return werte[0];
  return `${werte.slice(0, -1).join(", ")} und ${werte[werte.length - 1]}`;
}

const DEVICE_LABEL: Record<string, string> = {
  strava: "Strava",
  garmin: "Garmin",
  whoop: "Whoop",
  oura: "Oura",
  polar: "Polar",
  suunto: "Suunto",
  wahoo: "Wahoo",
  zwift: "Zwift",
  mywhoosh: "MyWhoosh",
  apple_health: "Apple Health",
};

function SourceToggle({
  label,
  param,
  current,
  options,
  otherParam,
  otherValue,
  erzwungen,
  wirkung,
}: {
  label: string;
  param: "activitySource" | "healthSource";
  current?: string;
  options: string[];
  otherParam?: "activitySource" | "healthSource";
  otherValue?: string;
  /**
   * Was ein Klick auf eine Quelle bewirkt — je Umschalter verschieden.
   *
   * Bei den AKTIVITAETEN fuehrt die gewaehlte Quelle beim Zusammenfuehren:
   * angezeigt werden alle Einheiten, die Messwerte kommen bevorzugt von dort.
   * Bei den ERHOLUNGSDATEN gilt sie strikt. Ohne diesen Hinweis verspricht
   * derselbe Knopf zwei verschiedene Dinge.
   */
  wirkung: string;
  /**
   * true, sobald der Athlet selbst geklickt hat.
   *
   * Ohne Klick ist KEINE Quelle erzwungen — dann führt zwar eine (die
   * höchstpriorisierte mit Daten), aber einzelne fehlende Werte kommen vom
   * nächsten Gerät. Vorher hob der Schalter in beiden Fällen dieselbe Quelle
   * hervor: Der Athlet sah "Erholungsdaten: Garmin" markiert, während die HRV
   * daneben von Polar stammte — und ein Klick auf die ohnehin markierte
   * Quelle liess Werte VERSCHWINDEN (aus Rückfall wird Zwang), was wie ein
   * Fehler wirkt. Deshalb ist "Automatisch" ein eigener, sichtbarer Zustand.
   */
  erzwungen: boolean;

}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-muted">{label}:</span>
      {!erzwungen && (
        <span className="rounded-full bg-brand/15 px-2.5 py-1 font-medium text-brand" title={`Reihenfolge gilt, fehlende Werte kommen vom nächsten Gerät${current ? ` — führend: ${current}` : ""}`}>
          Automatisch
        </span>
      )}
      {options.map((opt) => {
        const active = erzwungen && current === opt;
        const params = new URLSearchParams();
        params.set(param, opt);
        if (otherParam && otherValue) params.set(otherParam, otherValue);
        return (
          <Link
            key={opt}
            href={`?${params.toString()}`}
            title={wirkung}
            className={`rounded-full px-2.5 py-1 font-medium ${
              active ? "bg-brand text-brand-foreground" : "bg-surface-2 text-muted"
            }`}
          >
            {opt}
          </Link>
        );
      })}
    </div>
  );
}
function weekdayShort(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString("de-CH", { weekday: "short" }).slice(0, 2);
}

function MiniBars({
  title,
  unit,
  dates,
  valueByDate,
}: {
  title: string;
  unit: string;
  dates: string[];
  valueByDate: Map<string, number | null | undefined>;
}) {
  // Ein Tag OHNE Messung ist nicht dasselbe wie ein Tag mit dem Wert 0.
  // Vorher wurde beides als Null-Balken gezeichnet — ein ausgefallener Sync
  // sah damit optisch aus wie ein HRV-Einbruch. Jetzt: null = Luecke (grauer
  // Strich), 0 = echte Null.
  const values = dates.map((d) => valueByDate.get(d) ?? null);
  const gemessen = values.filter((v): v is number => v != null);
  const max = Math.max(...gemessen, 1);
  const min = Math.min(...gemessen.filter((v) => v > 0), 0);
  const span = max - min || 1;
  const latest = values[values.length - 1];
  const luecken = values.length - gemessen.length;

  // Keine Karte mehr: eine Ueberschrift, die Balken, die Messkante darunter.
  // Der Rahmen trug nichts bei ausser einer zweiten Gruppierung neben der,
  // die das Raster ohnehin schon macht.
  return (
    <div>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <span className="text-[11px] font-medium uppercase tracking-[0.11em] text-faint">{title}</span>
        <span className="tnum font-mono text-[12px] text-muted">
          {latest != null ? `${unit === "km" ? latest.toFixed(1) : Math.round(latest)} ${unit}` : "—"}
        </span>
      </div>
      <div className="flex h-16 items-end gap-1">
        {dates.map((d, i) => {
          const v = values[i];
          return (
            <div key={d} title={v == null ? `${d}: keine Messung` : `${d}: ${v} ${unit}`} className="flex h-full flex-1 items-end">
              <div
                className={`w-full rounded-[2px] ${
                  v == null ? "bg-hairline" : i === dates.length - 1 ? "bg-brand" : "bg-brand/30"
                }`}
                style={{ height: v == null || v === 0 ? "2px" : `${15 + 85 * ((v - min) / span)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex gap-1 border-t border-rule pt-1">
        {dates.map((d) => (
          <span key={d} className="tnum flex-1 text-center font-mono text-[10px] text-faint">
            {weekdayShort(d)}
          </span>
        ))}
      </div>
      {luecken > 0 && (
        <p className="mt-1.5 text-[11px] text-faint">
          {luecken === 1 ? "1 Tag ohne Messung" : `${luecken} Tage ohne Messung`} — nicht als Null gerechnet.
        </p>
      )}
    </div>
  );
}


// "am 2026-07-26" liest sich wie ein Datenbankauszug. Ein Coach sagt
// "gestern".
function relativerTag(datum: string, heute: string): string {
  if (datum === heute) return "heute";
  if (datum === shiftIsoDate(heute, -1)) return "gestern";
  if (datum === shiftIsoDate(heute, -2)) return "vorgestern";
  const [j, m, t] = datum.split("-");
  return `am ${t}.${m}.${j}`;
}
