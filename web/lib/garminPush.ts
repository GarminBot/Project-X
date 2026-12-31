// Garmins Pushes annehmen und verarbeiten.
//
// ── ERST ABLEGEN, DANN ANTWORTEN, DANN RECHNEN ─────────────────────────────
// Garmin erwartet die Antwort sofort und schickt nur bei einem Fehler nochmal.
// Der Empfaenger legt deshalb nur ab (nimmPushAn). Verarbeitet wird danach, und
// was dabei liegenbleibt, holt der regelmaessige Lauf nach. Ein Ausfall bei uns
// kostet so keine Einheit.
//
// ── ANDERS ALS BEI STRAVA, WHOOP UND WAHOO ─────────────────────────────────
// Dort ist der Rumpf nur der Ausloeser, und wir holen die Daten selbst. Garmins
// Zugang fuer uns erlaubt keinen Abruf: was im Push steht, SIND die Daten. Umso
// wichtiger ist die Echtheit (app/api/webhooks/garmin). Abmeldung und Freigaben
// lassen sich nachfragen, und das passiert auch.

import type { GarminActivityDetail } from "@/db/schema";
import { frischesToken, ZugangBeendetError } from "./anbieterZugang";
import { GarminApiFehler, holeGarminNutzerId, holeGarminRechte } from "./garmin";
import {
  alsMerkerBehalten,
  ausEingangLoeschen,
  istBearbeitet,
  istGeloescht,
  legeInEingang,
  leereEingang,
  leseDatei,
  leseGarminEinheit,
  leseGarminEinheitenAm,
  leseSchlafStatus,
  merkeMeldung,
  merkeZyklus,
  naechsteIn,
  nimmNaechste,
  schliesseOhneDetail,
  sichereDatei,
  speichereVerlauf,
  vertageEingang,
  type EingangsZeile,
  type GarminZeile,
} from "./garminEingang";
import { GarminDateiFehler, ladeAufzeichnung, leseFit, teileDatei, werteAus, type FitTeil } from "./garminFit";
import { leseFremddatei } from "./garminFremddatei";
import {
  aktivitaetAus,
  aktivitaetsId,
  bodyBatteryAus,
  eckwerteAus,
  externeId,
  fitnessTeil,
  geraetAus,
  hrvAus,
  istObj,
  istSammelEintrag,
  istWechselzone,
  koerperAus,
  legeTageZusammen,
  nachtTeil,
  ruhepulsAus,
  sammelIdVon,
  schlafAus,
  tagesTeil,
  typAus,
  waageTeil,
  zahl,
  zyklusAus,
  type Eintrag,
  type GesundheitsZeile,
  type SchnappschussTeil,
} from "./garminPushDaten";
import { ergaenzeSchnappschuss } from "./garminSchnappschuss";
import {
  aktiveKalorienAus,
  essenAus,
  jeTag,
  tagAusAtemvariation,
  tagAusAtmung,
  tagAusBlutdruck,
  tagAusErkannt,
  tagAusHaut,
  tagAusHrv,
  tagAusMomentaufnahme,
  tagAusSauerstoff,
  tagAusSchlaf,
  tagAusStress,
  tagAusTageswerten,
  tagAusViertelstunden,
  trinkenAus,
  type TagesStueck,
} from "./garminTagDaten";
import { istOffiziell, type GarminRecht } from "./garminWeg";
import {
  aendereLeistungsschwellen,
  getAthleteProfile,
  getConnectionOhneToken,
  getGarminOffizielleNutzer,
  hatZyklusEinwilligung,
  loescheTagesbilanz,
  setActivityGarminDetail,
  setzeGarminMeta,
  upsertActivities,
  upsertDailyNutrition,
  upsertHealthMetrics,
} from "./repo";
import { dayRangeZurich } from "./time";
import { classifySport } from "./trainingLoad";
import { uebernommenesWetter } from "./wetterPlausibel";

/** Der Zyklus. Liegt ohne die eigene Einwilligung nirgends, auch nicht im Eingang. */
const ZYKLUS = "mct";

/**
 * Was wir verarbeiten. Alles andere wird bestaetigt und nicht gespeichert.
 *
 * Mit Absicht nicht dabei: activityDetails. Es ist derselbe Verlauf wie in der
 * Aufzeichnung, als Text aber bei einer langen Einheit groesser, als eine
 * Anfrage an uns sein darf. Garmin bekaeme einen Fehler und schickte sie wieder.
 */
export const GENUTZTE_ARTEN = new Set([
  // Einheiten
  "activities",
  "manuallyUpdatedActivities",
  "activityFiles",
  "moveIQActivities",
  // Gesundheit
  "sleeps",
  "dailies",
  "hrv",
  "stressDetails",
  "userMetrics",
  "bodyComps",
  "epochs",
  "pulseox",
  "allDayRespiration",
  "healthSnapshot",
  "skinTemp",
  "breathingVariations",
  "bloodPressures",
  "hydration",
  "nutrition",
  ZYKLUS,
  // Konto
  "deregistrations",
  "userPermissionsChange",
]);

// ── ANNEHMEN ────────────────────────────────────────────────────────────────

/**
 * Zerlegt einen Push und legt ihn je Konto und Art ab. Ein Push kann mehrere
 * Garmin-Nutzer und mehrere Arten enthalten.
 *
 * @returns die Konten, fuer die jetzt etwas wartet. Wirft nur, wenn die Ablage
 *          scheitert — dann soll Garmin es nochmal schicken.
 */
export async function nimmPushAn(rumpf: unknown): Promise<string[]> {
  if (!istObj(rumpf)) return [];
  const jeNutzer = new Map<string, { art: string; eintraege: Eintrag[] }[]>();
  for (const [art, liste] of Object.entries(rumpf)) {
    if (!GENUTZTE_ARTEN.has(art) || !Array.isArray(liste)) continue;
    const gruppen = new Map<string, Eintrag[]>();
    for (const e of liste) {
      if (!istObj(e) || typeof e.userId !== "string" || !e.userId) continue;
      gruppen.set(e.userId, [...(gruppen.get(e.userId) ?? []), e]);
    }
    for (const [nutzer, eintraege] of gruppen) jeNutzer.set(nutzer, [...(jeNutzer.get(nutzer) ?? []), { art, eintraege }]);
  }

  const zeilen: Parameters<typeof legeInEingang>[0] = [];
  const konten = new Set<string>();
  for (const [nutzer, teile] of jeNutzer) {
    // Dieselbe Uhr kann an zwei Konten haengen; unbekannt heisst getrennt.
    for (const userId of await getGarminOffizielleNutzer(nutzer)) {
      for (const { art, eintraege } of teile) {
        if (art === ZYKLUS && !(await hatZyklusEinwilligung(userId))) continue;
        konten.add(userId);
        // Aufzeichnungen einzeln: jede ist ein eigener Abruf, und eine
        // unlesbare soll die anderen nicht aufhalten.
        if (art === "activityFiles") {
          for (const e of eintraege) zeilen.push({ userId, art, inhalt: [e], kennung: typeof e.summaryId === "string" ? e.summaryId : null });
        } else if (art === "manuallyUpdatedActivities") {
          // Einzeln, mit Kennung: die Zeile bleibt danach als Merker stehen (istBearbeitet).
          for (const e of eintraege) zeilen.push({ userId, art, inhalt: [e], kennung: aktivitaetsId(e) });
        } else {
          zeilen.push({ userId, art, inhalt: eintraege });
        }
      }
    }
  }
  await legeInEingang(zeilen);
  return [...konten];
}

// ── VERARBEITEN ─────────────────────────────────────────────────────────────

/** Noch nicht moeglich, aber nichts ist kaputt: spaeter nochmal. */
class Spaeter extends Error {
  readonly pauseMs?: number;
  readonly zaehlt: boolean;
  constructor(message: string, opts: { pauseMs?: number; zaehlt?: boolean } = {}) {
    super(message);
    this.pauseMs = opts.pauseMs;
    this.zaehlt = opts.zaehlt !== false;
  }
}

const WARTE_HOECHSTENS_MS = 10_000;

export type EingangErgebnis = {
  /** Gespeicherte Datensaetze. */
  gespeichert: number;
  /** Eine Einheit ist mit ihrer Aufzeichnung fertig — jetzt darf der Coach darueber schreiben. */
  einheitFertig: boolean;
};

/**
 * Alles Faellige dieses Kontos der Reihe nach. Bis `fristMs` wird die naechste
 * Zeile noch begonnen; der Rest bleibt fuer den naechsten Lauf.
 *
 * `warten`: auf eine Zeile, die in wenigen Sekunden faellig wird, wird gewartet
 * statt aufgehoert — sonst kaeme die Rueckmeldung zum Training erst mit dem
 * naechsten Takt.
 */
export async function verarbeiteEingang(p: { userId: string; fristMs?: number; warten?: boolean }): Promise<EingangErgebnis> {
  const erg: EingangErgebnis = { gespeichert: 0, einheitFertig: false };
  if (!istOffiziell(await getConnectionOhneToken(p.userId, "garmin"))) {
    // Getrennt: was noch wartet, wuerde Daten anlegen, die der Athlet gerade
    // geloescht hat.
    await leereEingang(p.userId);
    return erg;
  }
  const bis = Date.now() + (p.fristMs ?? 15_000);
  while (Date.now() < bis) {
    const zeile = await nimmNaechste(p.userId);
    if (!zeile) {
      const inMs = p.warten ? await naechsteIn(p.userId) : null;
      if (inMs == null || inMs > WARTE_HOECHSTENS_MS || Date.now() + inMs >= bis) break;
      await new Promise((r) => setTimeout(r, inMs + 50));
      continue;
    }
    try {
      const r = await verarbeite(zeile);
      if (zeile.art === "manuallyUpdatedActivities" && zeile.kennung) await alsMerkerBehalten(zeile.id);
      else await ausEingangLoeschen(zeile.id);
      erg.gespeichert += r.gespeichert;
      erg.einheitFertig ||= r.einheitFertig;
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err);
      if (err instanceof Spaeter) {
        await vertageEingang(zeile.id, zeile.versuche, text, { pauseMs: err.pauseMs, zaehlt: err.zaehlt });
        // Eine Pause gilt fuer alle Dateien, nicht nur fuer diese.
        if (!err.zaehlt) break;
      } else {
        console.error(`Garmin-Eingang ${zeile.art} fuer ${p.userId} (Versuch ${zeile.versuche + 1}):`, text);
        await vertageEingang(zeile.id, zeile.versuche, text);
      }
    }
  }
  // Die Lieferung wird HIER vermerkt, nicht im Takt: fast immer verarbeitet der
  // Webhook den Push sofort, und der Takt faende danach nichts mehr. Ohne den
  // Vermerk stuende auf /verbindungen "noch nie Daten geliefert".
  if (erg.gespeichert > 0) {
    const at = new Date().toISOString();
    await setzeGarminMeta(p.userId, { letzteLieferung: { at, anzahl: erg.gespeichert } }).catch((err) =>
      console.warn(`Garmin-Lieferung fuer ${p.userId} nicht vermerkt:`, err),
    );
  }
  return erg;
}

async function verarbeite(zeile: EingangsZeile): Promise<EingangErgebnis> {
  const eintraege = (Array.isArray(zeile.inhalt) ? zeile.inhalt : []).filter(istObj);
  const nur = (gespeichert: number): EingangErgebnis => ({ gespeichert, einheitFertig: false });
  switch (zeile.art) {
    case "activities":
    case "manuallyUpdatedActivities":
      return nur(await speichereAktivitaeten(zeile.userId, eintraege, zeile.art === "manuallyUpdatedActivities"));
    case "activityFiles":
      return verarbeiteAufzeichnung(zeile, eintraege[0]);
    case "moveIQActivities":
      return nur(await speichereStuecke(zeile.userId, eintraege.map(tagAusErkannt)));
    case "sleeps":
      return nur(await speichereSchlaf(zeile.userId, eintraege));
    case "hrv":
      await speichereStuecke(zeile.userId, eintraege.flatMap(tagAusHrv));
      return nur(await speichereGesundheit(zeile.userId, eintraege.map(hrvAus)));
    case "stressDetails":
      await speichereGesundheit(zeile.userId, eintraege.map(bodyBatteryAus));
      return nur(await speichereStuecke(zeile.userId, eintraege.map(tagAusStress)));
    case "dailies":
      return nur(await speichereTage(zeile.userId, eintraege));
    case "userMetrics":
      return nur(await speichereFitness(zeile.userId, eintraege));
    case "bodyComps":
      return nur(await speichereKoerper(zeile.userId, eintraege));
    case "epochs":
      return nur(await speichereStuecke(zeile.userId, tagAusViertelstunden(eintraege)));
    case "pulseox":
      return nur(await speichereStuecke(zeile.userId, eintraege.flatMap(tagAusSauerstoff)));
    case "allDayRespiration":
      return nur(await speichereStuecke(zeile.userId, eintraege.flatMap(tagAusAtmung)));
    case "healthSnapshot":
      return nur(await speichereStuecke(zeile.userId, eintraege.map(tagAusMomentaufnahme)));
    case "skinTemp":
      return nur(await speichereStuecke(zeile.userId, eintraege.map(tagAusHaut)));
    case "breathingVariations":
      return nur(await speichereStuecke(zeile.userId, eintraege.map(tagAusAtemvariation)));
    case "bloodPressures":
      return nur(await speichereBlutdruck(zeile.userId, eintraege));
    case "hydration":
      return nur(await speichereTrinken(zeile.userId, eintraege));
    case "nutrition":
      return nur(await speichereEssen(zeile.userId, eintraege));
    case ZYKLUS:
      return nur(await speichereZyklus(zeile.userId, eintraege));
    case "deregistrations":
      return nur(await pruefeAbmeldung(zeile.userId));
    case "userPermissionsChange":
      return nur(await pruefeFreigaben(zeile.userId));
    default:
      return nur(0);
  }
}

// ── Aktivitaeten ────────────────────────────────────────────────────────────

async function speichereAktivitaeten(userId: string, eintraege: Eintrag[], bearbeitung: boolean): Promise<number> {
  const zeilen = new Map<string, NonNullable<ReturnType<typeof aktivitaetAus>>>();
  const eckwerte = new Map<string, NonNullable<ReturnType<typeof eckwerteAus>>>();
  const ohneDatei: string[] = [];
  for (const e of eintraege) {
    // Ein Triathlon: seine Teile kommen einzeln und sind die Einheiten. Das
    // Ganze dazu waere dieselbe Last ein zweites Mal.
    if (istSammelEintrag(e) || istWechselzone(typAus(e.activityType))) continue;
    const z = aktivitaetAus(e);
    if (!z) {
      console.warn(`Garmin: Aktivitaet ohne Kennung oder Startzeit fuer ${userId} uebergangen (${bearbeitung ? "bearbeitet" : "neu"}).`);
      continue;
    }
    // Hat der Athlet sie in Garmin Connect bearbeitet, gilt seine Fassung. Die
    // urspruengliche kann danach noch einmal kommen: Garmin wiederholt, was wir
    // beim ersten Mal nicht annehmen konnten.
    if (!bearbeitung && (await istBearbeitet(userId, z.externalId.replace(/^garmin-/, "")))) continue;
    // Umgekehrt, wenn er aus der Zeit des Passwort-Logins schon als EINE Einheit dasteht:
    // dann bleibt es bei der, und die Teile kaemen doppelt dazu.
    const sammel = sammelIdVon(e);
    if (sammel && (await leseGarminEinheit(userId, externeId(sammel)))) continue;
    zeilen.set(z.externalId, z);
    const werte = eckwerteAus(e);
    if (werte) eckwerte.set(z.externalId, werte);
    if (e.manual === true) ohneDatei.push(z.externalId);
  }
  if (zeilen.size === 0) return 0;
  await upsertActivities(userId, [...zeilen.values()]);
  for (const [id, werte] of eckwerte) await merkeMeldung(userId, id, werte);
  // Von Hand erfasst: es gibt keine Aufzeichnung, auf die jemand warten muss.
  for (const id of ohneDatei) await schliesseOhneDetail(userId, id);
  return zeilen.size;
}

/** So lange nach dem Start darf eine Einheit noch eine Rueckmeldung ausloesen. */
const FRISCH_MS = 2 * 24 * 60 * 60 * 1000;

async function verarbeiteAufzeichnung(zeile: EingangsZeile, e: Eintrag | undefined): Promise<EingangErgebnis> {
  const { userId } = zeile;
  const nichts: EingangErgebnis = { gespeichert: 0, einheitFertig: false };
  const id = e ? aktivitaetsId(e) : null;
  if (!e || !id) return nichts;
  const externalId = externeId(id);
  if (await istGeloescht(userId, externalId)) return nichts;

  const startSek = zahl(e.startTimeInSeconds);
  const mehrteilig = typAus(e.activityType).includes("multi");
  const direkt = await leseGarminEinheit(userId, externalId);
  // Aus der Zeit des Passwort-Logins steht ein Triathlon als eine Einheit da: eine
  // Datei mit drei Sportarten hat dafuer kein Tempo und keine Zonen, die etwas bedeuten.
  if (direkt && (mehrteilig || direkt.type.toLowerCase().includes("multi"))) {
    await schliesseOhneDetail(userId, externalId);
    return nichts;
  }
  const ziele = direkt ? [direkt] : mehrteilig && startSek != null ? await leseGarminEinheitenAm(userId, tageUm(startSek)) : [];
  // Die Meldung zur Einheit selbst kommt manchmal nach der Datei. Vor dem Laden
  // pruefen: Garmin gibt sie nur ein einziges Mal heraus.
  if (ziele.length === 0) throw nochKeineEinheit(zeile, externalId);

  // FIT schreibt die Uhr; TCX und GPX kommen, wenn er die Einheit von Hand hochlaedt.
  const format = String(e.fileType ?? "").trim().toUpperCase();
  const bytes = ["FIT", "TCX", "GPX"].includes(format) ? await holeBytes(zeile, e) : null;
  const nachrichten = !bytes ? null : format === "FIT" ? await leseFit(bytes) : leseFremddatei(bytes, format);
  if (!nachrichten) {
    if (bytes) console.warn(`Garmin: Aufzeichnung ${externalId} (${format}) ist nicht lesbar.`);
    await schliesseOhneDetail(userId, externalId);
    return nichts;
  }

  const teile = teileDatei(nachrichten);
  const paare = direkt ? [{ ziel: direkt, teil: teile.find((t) => startSek != null && Math.abs(t.startMs / 1000 - startSek) < 90) ?? teile[0] }] : ordneZu(ziele, teile);
  if (!direkt && paare.length === 0) throw nochKeineEinheit(zeile, externalId);

  const settings = (await getAthleteProfile(userId)).performanceSettings;
  let gespeichert = 0;
  for (const { ziel, teil } of paare) {
    if (!teil) continue;
    const a = await werteAus(teil.nachrichten, { type: ziel.type, settings, startZeit: ziel.startedAt });
    // Was schon da war und die Datei nicht traegt, bleibt stehen: das Geraet aus
    // der Meldung, oder das Wetter aus der Zeit des Passwort-Logins. Das Wetter in
    // °C: damals wurde Fahrenheit abgelegt, und erkennbar ist das nur an der
    // Startzeit, die hier gleich ueberschrieben wird (23.12.2026,
    // lib/wetterPlausibel.ts).
    const altesDetail: GarminActivityDetail = istObj(ziel.garminDetail)
      ? { ...ziel.garminDetail, wetter: uebernommenesWetter({ date: ziel.startedAt?.slice(0, 10), garminDetail: ziel.garminDetail as GarminActivityDetail }) }
      : {};
    delete altesDetail.versuche;
    delete altesDetail.nurZusammenfassung;
    if (!altesDetail.wetter) delete altesDetail.wetter;
    const geraet = geraetAus(e);
    const da = await setActivityGarminDetail(userId, ziel.externalId, { ...(geraet ? { geraet } : {}), ...altesDetail, ...a.detail }, {
      erledigt: true,
      avgHr: a.avgHr,
      watt: a.watt,
      selbst: a.selbst,
      route: a.route,
    });
    if (!da) continue;
    gespeichert += 1;
    if (a.verlauf) await speichereVerlauf(userId, ziel.externalId, a.verlauf);
    await uebernehmeUhrSchwellen(userId, ziel, a.schwellen);
  }
  return { gespeichert, einheitFertig: gespeichert > 0 && startSek != null && Date.now() - startSek * 1000 < FRISCH_MS };
}

/** Meist fehlen nur Sekunden: Garmin schickt Einheit und Datei kurz nacheinander. */
function nochKeineEinheit(zeile: EingangsZeile, externalId: string): Spaeter {
  return new Spaeter(`Zur Aufzeichnung ${externalId} fehlt noch die Einheit.`, zeile.versuche < 2 ? { pauseMs: 4_000 * (zeile.versuche + 1) } : {});
}

/** Der Kalendertag in jeder Zeitzone der Welt: der Tag davor, derselbe, der danach. */
function tageUm(sek: number): string[] {
  return [-1, 0, 1].map((d) => new Date((sek + d * 86_400) * 1000).toISOString().slice(0, 10));
}

/**
 * Die Teile einer Triathlon-Datei den Einheiten zuordnen — ueber Startzeit und
 * Sportart. Die Einheiten tragen Ortszeit, die Datei Weltzeit; der Versatz ist
 * fuer alle derselbe, und genommen wird der, bei dem die meisten passen.
 */
export function ordneZu(ziele: GarminZeile[], teile: FitTeil[]): { ziel: GarminZeile; teil: FitTeil }[] {
  const ort = (z: GarminZeile) => (z.startedAt ? Date.parse(`${z.startedAt.replace(" ", "T").slice(0, 19)}Z`) : NaN);
  const sport = (t: FitTeil) => classifySport(String(t.nachrichten.sessionMesgs?.[0]?.sport ?? ""));
  let beste: { ziel: GarminZeile; teil: FitTeil }[] = [];
  for (const z0 of ziele) {
    for (const t0 of teile) {
      const versatz = Math.round((ort(z0) - t0.startMs) / 900_000) * 900_000;
      if (!Number.isFinite(versatz) || Math.abs(versatz) > 14 * 3_600_000) continue;
      const paare = ziele.flatMap((ziel) => {
        const teil = teile.find((t) => Math.abs(ort(ziel) - versatz - t.startMs) < 90_000 && sport(t) === classifySport(ziel.type));
        return teil ? [{ ziel, teil }] : [];
      });
      if (paare.length > beste.length) beste = paare;
    }
  }
  return beste;
}

async function holeBytes(zeile: EingangsZeile, e: Eintrag): Promise<Uint8Array | null> {
  const schonDa = zeile.datei ?? (await leseDatei(zeile.id));
  if (schonDa) return schonDa;
  if (typeof e.callbackURL !== "string") return null;
  const konten = typeof e.userId === "string" ? await getGarminOffizielleNutzer(e.userId) : [zeile.userId];
  const token = await frischesToken(zeile.userId, "garmin");
  try {
    const bytes = await ladeAufzeichnung(e.callbackURL, token);
    if (zeile.kennung) {
      const sichere = () => sichereDatei([...new Set([zeile.userId, ...konten])], zeile.kennung!, bytes);
      try {
        await sichere();
      } catch (err) {
        // Ein zweites Mal gibt Garmin die Datei nicht heraus. Ein kurzer
        // Datenbankaussetzer darf sie deshalb nicht kosten.
        console.warn("Garmin: Aufzeichnung nicht gesichert, zweiter Versuch:", err instanceof Error ? err.message : err);
        await new Promise((r) => setTimeout(r, 1_000));
        await sichere().catch((e2) => console.error("Garmin: Aufzeichnung bleibt ungesichert, wird direkt gelesen:", e2 instanceof Error ? e2.message : e2));
      }
    }
    return bytes;
  } catch (err) {
    if (!(err instanceof GarminDateiFehler) || err.art === "fehler") throw err;
    if (err.art === "pause") throw new Spaeter(err.message, { pauseMs: 90_000, zaehlt: false });
    // Weg — ausser das andere Konto an derselben Uhr laedt sie gerade.
    const geteilt = await leseDatei(zeile.id);
    if (geteilt) return geteilt;
    if (konten.length > 1 && zeile.versuche < 2) throw new Spaeter(err.message, { pauseMs: 30_000 });
    console.warn(`Garmin: Aufzeichnung ${zeile.kennung ?? "?"} nicht mehr abrufbar: ${err.message}`);
    return null;
  }
}

/** Schwellenpuls und FTP, wie sie die Uhr kennt — nur die juengsten zaehlen. */
async function uebernehmeUhrSchwellen(userId: string, ziel: GarminZeile, s: { lthrLauf: number | null; ftpRad: number | null }): Promise<void> {
  const tag = ziel.startedAt?.slice(0, 10);
  if (!tag || (s.lthrLauf == null && s.ftpRad == null)) return;
  const neu = await ergaenzeSchnappschuss(userId, tag, {
    ...(s.lthrLauf != null ? { lactateThresholdHr: s.lthrLauf } : {}),
    ...(s.ftpRad != null ? { ftpWatts: s.ftpRad } : {}),
  });
  if (!neu?.length) return;
  const { uebernehmeSchwellenwerte } = await import("./garminMetrics");
  await uebernehmeSchwellenwerte(
    userId,
    {
      ftpWatts: neu.includes("ftpWatts") ? s.ftpRad : null,
      lactateThresholdHr: neu.includes("lactateThresholdHr") ? s.lthrLauf : null,
      lactateThresholdPace: null,
    },
    aendereLeistungsschwellen,
  );
}

// ── Gesundheit ──────────────────────────────────────────────────────────────

async function speichereGesundheit(userId: string, roh: (GesundheitsZeile | null)[]): Promise<number> {
  const zeilen = legeTageZusammen(roh.filter((z): z is GesundheitsZeile => z != null));
  if (zeilen.length === 0) return 0;
  const verworfen = await upsertHealthMetrics(userId, "Garmin", zeilen);
  if (verworfen.length > 0) console.warn(`Garmin: ${verworfen.length} unplausible Werte fuer ${userId} verworfen.`);
  return zeilen.length;
}

async function speichereSchlaf(userId: string, eintraege: Eintrag[]): Promise<number> {
  const zeilen = legeTageZusammen(eintraege.map(schlafAus).filter((z): z is GesundheitsZeile => z != null));
  const bekannt = await leseSchlafStatus(userId, zeilen.map((z) => z.date));
  // Eine fertig gewertete Nacht weicht keiner unfertigen: die kommt von einem
  // zweiten Geraet oder aus dem nachgelieferten Verlauf.
  const gueltig = zeilen.filter((z) => !(/FINAL/i.test(bekannt.get(z.date) ?? "") && !/FINAL/i.test(z.sleepStatus ?? "")));
  const n = await speichereGesundheit(userId, gueltig);
  for (const z of gueltig) {
    const t = nachtTeil(z);
    if (t) await ergaenzeSchnappschuss(userId, t.date, t.teil);
  }
  // Ein Nickerchen gilt immer, die Zeiten und Urteile der Nacht nur mit ihr.
  const naechte = new Set(gueltig.map((z) => z.date));
  const stuecke = eintraege.map(tagAusSchlaf).map((s) => {
    if (!s || naechte.has(s.date)) return s;
    return s.tag?.nickerchen ? { date: s.date, tag: { nickerchen: s.tag.nickerchen } } : null;
  });
  return Math.max(n, await speichereStuecke(userId, stuecke));
}

/** Was in keiner Spalte steht, je Tag in den Schnappschuss (lib/garminTag.ts). */
async function speichereStuecke(userId: string, stuecke: (TagesStueck | null)[]): Promise<number> {
  const tage = jeTag(stuecke);
  for (const { date, ...teil } of tage) await ergaenzeSchnappschuss(userId, date, teil);
  return tage.length;
}

async function speichereTage(userId: string, eintraege: Eintrag[]): Promise<number> {
  // Derselbe Tag kommt mehrmals und waechst. Wie weit er reicht, steht dabei —
  // darauf ist mehr Verlass als auf die Reihenfolge des Eintreffens: eine
  // wiederholte Lieferung vom Mittag kann nach der vom Abend kommen.
  const reichtBis = (e: Eintrag) => zahl(e.durationInSeconds) ?? 0;
  const nachLaenge = [...eintraege].sort((a, b) => reichtBis(a) - reichtBis(b));
  const tage = new Map<string, { teil: SchnappschussTeil; e: Eintrag }>();
  const ohneTeil: Eintrag[] = [];
  for (const e of nachLaenge) {
    const t = tagesTeil(e);
    const s = tagAusTageswerten(e);
    const date = t?.date ?? s?.date;
    if (date) tage.set(date, { teil: { ...t?.teil, ...(s?.tag ? { tag: s.tag } : {}), ...(s?.verlauf ? { verlauf: s.verlauf } : {}) }, e });
    else ohneTeil.push(e);
  }
  const gueltig: Eintrag[] = [];
  for (const [date, { teil, e }] of tage) {
    if ((await ergaenzeSchnappschuss(userId, date, teil, { reichtBisSek: reichtBis(e) })) != null) gueltig.push(e);
  }
  await speichereGesundheit(userId, [...ohneTeil, ...gueltig].flatMap((e) => [ruhepulsAus(e), aktiveKalorienAus(e)]));
  return gueltig.length;
}

async function speichereFitness(userId: string, eintraege: Eintrag[]): Promise<number> {
  let n = 0;
  for (const e of eintraege) {
    const t = fitnessTeil(e);
    if (!t) continue;
    await ergaenzeSchnappschuss(userId, t.date, t.teil);
    n += 1;
  }
  return n;
}

async function speichereKoerper(userId: string, eintraege: Eintrag[]): Promise<number> {
  // Mehrere Messungen am Tag: die spaeteste gilt, egal in welcher Reihenfolge sie stehen.
  const sortiert = [...eintraege].sort((a, b) => (zahl(a.measurementTimeInSeconds) ?? 0) - (zahl(b.measurementTimeInSeconds) ?? 0));
  const zeilen = legeTageZusammen(sortiert.map(koerperAus).filter((z): z is GesundheitsZeile => z != null));
  const teile = new Map<string, SchnappschussTeil>();
  for (const z of zeilen) if (z.weightKg != null) teile.set(z.date, { weightKg: z.weightKg });
  for (const w of sortiert.map(waageTeil)) if (w) teile.set(w.date, { ...teile.get(w.date), ...w.teil });
  for (const [date, teil] of teile) await ergaenzeSchnappschuss(userId, date, teil);
  return speichereGesundheit(userId, zeilen);
}

/** Jede Messung in den Schnappschuss, die letzte des Tages dorthin, wo auch Apple Health sie ablegt. */
async function speichereBlutdruck(userId: string, eintraege: Eintrag[]): Promise<number> {
  const tage = jeTag(eintraege.map(tagAusBlutdruck));
  await speichereGesundheit(
    userId,
    tage.map((t) => {
      const letzte = t.tag?.blutdruck?.at(-1);
      return letzte ? { date: t.date, tagesDetail: { blutdruck: { sys: letzte.sys, dia: letzte.dia } } } : null;
    }),
  );
  return speichereStuecke(userId, tage);
}

async function speichereTrinken(userId: string, eintraege: Eintrag[]): Promise<number> {
  const tage = new Map(eintraege.flatMap((e) => trinkenAus(e) ?? []).map((t) => [t.date, t.ml]));
  for (const [date, hydrationMl] of tage) await ergaenzeSchnappschuss(userId, date, { hydrationMl });
  return tage.size;
}

/**
 * Das Ernaehrungsprotokoll aus Garmin Connect: die Tagessumme wie bei jeder
 * anderen Ernaehrungs-App (lib/mahlzeitenBilanz.ts), die Mahlzeiten mit Uhrzeit
 * in den Schnappschuss. Loescht er seine Eintraege, geht auch die Summe.
 */
async function speichereEssen(userId: string, eintraege: Eintrag[]): Promise<number> {
  const tage = new Map(eintraege.flatMap((e) => essenAus(e) ?? []).map((t) => [t.date, t.essen]));
  for (const [date, essen] of tage) {
    const { start, end } = dayRangeZurich(date);
    if (essen) await upsertDailyNutrition(userId, "Garmin", start, end, { calories: essen.kcal, carbs: essen.kh, protein: essen.eiweiss, fat: essen.fett });
    else await loescheTagesbilanz(userId, "Garmin", start, end);
    await ergaenzeSchnappschuss(userId, date, { tag: { essen: essen ?? undefined } });
  }
  return tage.size;
}

async function speichereZyklus(userId: string, eintraege: Eintrag[]): Promise<number> {
  // Nochmals fragen: zwischen Ablegen und Verarbeiten kann sie widerrufen haben.
  if (!(await hatZyklusEinwilligung(userId))) return 0;
  const meldungen = eintraege.flatMap((e) => zyklusAus(e) ?? []).sort((a, b) => a.stand.localeCompare(b.stand));
  for (const z of meldungen) await merkeZyklus(userId, z);
  return meldungen.length;
}

// ── Abmeldung und Freigaben ─────────────────────────────────────────────────

/**
 * Garmin meldet, der Athlet habe sniixx dort getrennt.
 *
 * Geglaubt wird es erst, wenn auch unser Token abgewiesen wird, und geloescht
 * wird NICHTS: die Meldung kommt auch, wenn Garmin selbst einen Zugang beendet,
 * und dann waeren Jahre an Einheiten weg. Stattdessen gilt die Verbindung als
 * beendet, der Athlet erfaehrt es, und er entscheidet: neu verbinden, oder bei
 * uns trennen — das loescht die Daten wie bei jeder Quelle.
 */
async function pruefeAbmeldung(userId: string): Promise<number> {
  try {
    await holeGarminNutzerId(await frischesToken(userId, "garmin"));
    // Noch angemeldet: er hat inzwischen neu verbunden, oder die Meldung gehoert
    // zu einer frueheren Verbindung.
    return 0;
  } catch (err) {
    const beendet = err instanceof ZugangBeendetError || (err instanceof GarminApiFehler && [401, 403].includes(err.status));
    if (!beendet) throw err;
  }
  await setzeGarminMeta(userId, { garminBeendetAm: new Date().toISOString() });
  return 0;
}

async function pruefeFreigaben(userId: string): Promise<number> {
  const rechte: GarminRecht[] = await holeGarminRechte(await frischesToken(userId, "garmin"));
  const { setzeGarminRechte } = await import("./garminOffiziell");
  await setzeGarminRechte(userId, rechte);
  return 0;
}
