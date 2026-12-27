"use server";

// Server Actions fuer /freunde und /runclubs — jede prueft die Sitzung selbst
// (requireExistingUser), wie ueberall: der Proxy ist nur die Vorabsicht.
//
// Fehler landen als ?fehler=… in der Adresse der Seite, von der die Aktion
// kam, nie als weisse Fehlerseite. Die userId kommt aus der Sitzung, nie aus
// dem Formular.

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { istAdmin, requireExistingUser } from "./auth";
import { PARTNER_EINLADUNG_COOKIE, normalisierePartnerCode } from "./partnerEinladungCookie";
import { erneuerePartnerLink, meldeGeloeschteVerabredung, meldeNeueVerabredung, nimmEinladungAn, setzeStatus } from "./partner";
import { deferPlanRegeneration, deferUmplanung, FREMD_ANSTOSS_MINDESTABSTAND_MS, PLAN_TAGE } from "./plan";
import { todayIsoZurich } from "./time";
import {
  addVerabredung,
  beendePartnerschaft,
  deleteVerabredung,
  deleteVerfuegbarkeit,
  ersetzeVerfuegbarkeit,
  ladePartnerschaft,
  ladeVerabredungen,
  type NeueVerabredung,
} from "./partnerRepo";
import { darfRunclubsSehen } from "./runclubSichtbarkeit";
import { betrifftPlanfenster, istGemeinsamTyp, istVerabredungStatus, regelText, tagLabel } from "./partnerTermine";
import { istUhrzeit, normalisiereUhrzeit, parseWochentage, stundeAusUhr } from "./tagesbloecke";
import { laufTermin, setzeAbsage, setzeTeilnahme, tritteBei, verlasse } from "./runclubRepo";

/** Nur eigene Pfade als Rueckziel — sonst wird das Formular zum offenen Umleiter. */
function zurueckZiel(formData: FormData, vorgabe: string): string {
  const roh = String(formData.get("zurueck") ?? "");
  return /^\/[a-z0-9/_-]*$/i.test(roh) ? roh : vorgabe;
}

function mitFehler(ziel: string, text: string): never {
  redirect(`${ziel}?fehler=${encodeURIComponent(text)}`);
}

async function loescheEinladungsCookie(): Promise<void> {
  (await cookies()).delete(PARTNER_EINLADUNG_COOKIE);
}

// ── NACH EINER VERABREDUNG: BEIDE PLAENE NEU RECHNEN ────────────────────────
//
// Bis zum 23.09.2026 stand hier nichts. Eine Verabredung an einem Tag, an dem
// der Vergleich "nur mit Umplanung" sagte, landete in der Tabelle — und der
// Plan blieb, wie er war: die Schwelle stand weiter an dem Mittwoch, die
// gemeinsame Einheit lag bloss als Overlay daneben.
//
// Jetzt wie beim Wettkampf (deferPlanRegeneration), und fuer BEIDE Konten:
// die Seite verspricht "er steht bei beiden im Plan". Das hebt 3.1/8 des
// Auftragsdokuments auf ("keine Neuplanung im fremden Konto") — auf
// ausdruecklichen Wunsch des Betreibers, der Nachtrag steht dort. Die dort
// genannte Sorge (scheitert es beim anderen, merkt es niemand) faengt die
// Planpflege auf: planRefreshNeed erkennt eine Verabredung, die juenger ist
// als der Plan, und holt den Neuaufbau nach.
//
// Nur wenn der Termin in die naechsten PLAN_TAGE Tage faellt: eine
// Verabredung in fuenf Wochen aendert am heutigen Plan nichts, und ein
// Neuaufbau schreibt bis zu zwei Wochen um — dafuer zahlt niemand gern.
// Dahinter plant die Wochenplanung am Sonntagabend sie ein (lib/wochenplanung.ts,
// mit dem Termin im Auftrag).

/** "am Mi 30.09." oder "jeden Mi" — fuer Protokoll und Planquelle. */
function wannText(v: { datum?: string | null; weekdays?: number[] | null }): string {
  return v.datum ? `am ${tagLabel(v.datum)}` : regelText(v.weekdays ?? []);
}

function planeBeideNeu(
  userId: string,
  partnerschaft: { partnerId: string; partnerName: string },
  v: { datum?: string | null; weekdays?: number[] | null },
  grund: string,
  /** Die Verabredung ist weg und mit ihr die Spur, an der die Umplanung der Woche sie faende. */
  geloescht = false,
): boolean {
  if (!betrifftPlanfenster(v, todayIsoZurich(), PLAN_TAGE)) return false;
  // Ein Termin an EINEM Tag: es reicht, seine Woche umzuplanen.
  if (v.datum && !geloescht) {
    deferUmplanung(userId, `${grund} (mit ${partnerschaft.partnerName})`, true);
    deferUmplanung(partnerschaft.partnerId, `${grund} (vom Trainingspartner)`, false, FREMD_ANSTOSS_MINDESTABSTAND_MS);
    return true;
  }
  deferPlanRegeneration(userId, `${grund} (mit ${partnerschaft.partnerName})`, true);
  // Im Konto des Partners: KEIN erzwungener Uhr-Push (dort gelten seine eigene
  // Auto-Push-Einstellung und sein Kalender), und hoechstens alle 30 Minuten
  // ein Anstoss von aussen — den Rest holt seine Planpflege nach (Review
  // 23.09.2026: sonst Neuaufbauten und Uhr-Pushes auf fremde Kosten im
  // 90-s-Takt).
  deferPlanRegeneration(partnerschaft.partnerId, `${grund} (vom Trainingspartner)`, false, false, FREMD_ANSTOSS_MINDESTABSTAND_MS);
  return true;
}

// ── EINLADUNG ───────────────────────────────────────────────────────────────

export async function erneuerePartnerLinkAction(): Promise<void> {
  const user = await requireExistingUser();
  await erneuerePartnerLink(user.sub);
  revalidatePath("/freunde");
  redirect("/freunde?link=neu");
}

export async function nimmEinladungAnAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const code = normalisierePartnerCode(String(formData.get("code") ?? ""));
  await loescheEinladungsCookie();
  if (!code) redirect("/freunde");
  const r = await nimmEinladungAn(user.sub, code);
  if (!r.ok) mitFehler(`/freunde/einladung/${encodeURIComponent(code)}`, r.fehler);
  revalidatePath("/freunde");
  redirect(`/freunde/${r.partnerschaftId}?neu=1`);
}

export async function lehneEinladungAbAction(): Promise<void> {
  await requireExistingUser();
  await loescheEinladungsCookie();
  redirect("/freunde");
}

export async function entfernePartnerAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const id = String(formData.get("partnerschaftId") ?? "");
  if (id) {
    // Die kuenftigen Verabredungen verfallen mit der Freundschaft — und seit
    // die Plaene um sie herum gebaut werden, stehen sie als Einheit in beiden
    // Plaenen ("Locker mit Robin"). Ohne Neuplanung blieben sie verwaist
    // stehen, und die Planpflege saehe nichts mehr, woran sie es erkennt
    // (Review 23.09.2026). Keine Nachricht an den anderen (E6).
    const partnerschaft = await ladePartnerschaft(user.sub, id);
    const heute = todayIsoZurich();
    const kuenftige = partnerschaft
      ? (await ladeVerabredungen([id])).filter((z) => !z.regelId && (z.datum ? z.datum >= heute : true))
      : [];
    const beendet = await beendePartnerschaft(user.sub, id);
    if (beendet && partnerschaft && kuenftige.some((z) => betrifftPlanfenster(z, heute, PLAN_TAGE))) {
      planeBeideNeu(user.sub, partnerschaft, kuenftige.find((z) => betrifftPlanfenster(z, heute, PLAN_TAGE))!, "Trainingspartner entfernt", true);
    }
  }
  revalidatePath("/freunde");
  redirect("/freunde?entfernt=1");
}

// ── VERFUEGBARKEIT ──────────────────────────────────────────────────────────

/**
 * "Wann könntest du?" — EINE Angabe je Bereich (alle Freunde oder ein
 * Freund): Wochentage plus optionales Zeitfenster. Ersetzt, was dort stand.
 * Ohne Wochentag wird die Angabe des Bereichs geloescht.
 */
export async function setzeVerfuegbarkeitAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const ziel = zurueckZiel(formData, "/freunde");
  const weekdays = parseWochentage(formData.getAll("wd").map(String)) ?? [];
  const von = String(formData.get("von") ?? "").trim();
  const bis = String(formData.get("bis") ?? "").trim();
  let startTime: string | null = null;
  let endTime: string | null = null;
  if (von || bis) {
    if (!istUhrzeit(von) || !istUhrzeit(bis)) mitFehler(ziel, "Zeitfenster: von und bis als Uhrzeit (z.B. 17:30 bis 20:00) — oder beides leer lassen.");
    startTime = normalisiereUhrzeit(von);
    endTime = normalisiereUhrzeit(bis);
    if (stundeAusUhr(endTime) - stundeAusUhr(startTime) < 0.5) mitFehler(ziel, "Das Zeitfenster muss mindestens 30 Minuten lang sein.");
  }
  const partnerschaftId = String(formData.get("partnerschaftId") ?? "").trim() || null;
  if (partnerschaftId && !(await ladePartnerschaft(user.sub, partnerschaftId))) mitFehler(ziel, "Diese Freundschaft gibt es nicht.");
  await ersetzeVerfuegbarkeit(user.sub, partnerschaftId, weekdays.length > 0 ? { weekdays, startTime, endTime } : null);
  revalidatePath("/freunde");
  revalidatePath(ziel);
  redirect(`${ziel}?verfuegbarkeit=${weekdays.length > 0 ? "gesetzt" : "geloescht"}`);
}

export async function deleteVerfuegbarkeitAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const ziel = zurueckZiel(formData, "/freunde");
  const id = String(formData.get("id") ?? "");
  if (id) await deleteVerfuegbarkeit(user.sub, id);
  revalidatePath(ziel);
  redirect(ziel);
}

// ── VERABREDUNG ─────────────────────────────────────────────────────────────

export async function addVerabredungAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const partnerschaftId = String(formData.get("partnerschaftId") ?? "");
  const ziel = `/freunde/${partnerschaftId}`;
  const partnerschaft = await ladePartnerschaft(user.sub, partnerschaftId);
  if (!partnerschaft) redirect("/freunde");

  const typRoh = String(formData.get("typ") ?? "locker");
  const typ = istGemeinsamTyp(typRoh) ? typRoh : "locker";
  const startRoh = String(formData.get("startTime") ?? "").trim();
  const startTime = startRoh ? (istUhrzeit(startRoh) ? normalisiereUhrzeit(startRoh) : null) : null;
  if (startRoh && !startTime) mitFehler(ziel, "Die Uhrzeit ist nicht lesbar (z.B. 18:30).");
  const dauerRoh = Number(String(formData.get("dauerMin") ?? "").replace(",", "."));
  const dauerMin = Number.isFinite(dauerRoh) && dauerRoh > 0 ? Math.min(600, Math.round(dauerRoh)) : null;

  const wiederkehrend = String(formData.get("rhythmus") ?? "einmal") === "regel";
  let neu: NeueVerabredung;
  if (wiederkehrend) {
    const weekdays = parseWochentage(formData.getAll("wd").map(String));
    if (!weekdays) mitFehler(ziel, "Für eine wiederkehrende Verabredung braucht es mindestens einen Wochentag.");
    neu = { weekdays, startTime, dauerMin, typ };
  } else {
    const datum = String(formData.get("datum") ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) mitFehler(ziel, "Wähl ein Datum.");
    if (datum < todayIsoZurich()) mitFehler(ziel, "Das Datum liegt in der Vergangenheit.");
    neu = { datum, startTime, dauerMin, typ };
  }
  const id = await addVerabredung(user.sub, partnerschaftId, neu);
  if (!id) mitFehler(ziel, "Die Verabredung konnte nicht angelegt werden.");
  const geplant = planeBeideNeu(user.sub, partnerschaft, neu, `Verabredung ${wannText(neu)} eingetragen`);
  await meldeNeueVerabredung(user.sub, partnerschaftId, neu, geplant);
  revalidatePath(ziel);
  revalidatePath("/freunde");
  revalidatePath("/plan");
  // Der angelegte Tag geht mit in die Bestaetigung: wer "Mi 07.10." liest,
  // obwohl er den 30.09. wollte, merkt es sofort — nicht erst im Plan.
  redirect(`${ziel}?angelegt=${geplant ? "plan" : "1"}&am=${encodeURIComponent(neu.datum ?? wannText(neu))}`);
}

export async function deleteVerabredungAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const ziel = zurueckZiel(formData, "/freunde");
  const id = String(formData.get("id") ?? "");
  const weg = id ? await deleteVerabredung(user.sub, id) : null;
  if (weg) {
    const partnerschaft = await ladePartnerschaft(user.sub, weg.partnerschaftId);
    if (partnerschaft) {
      const geplant = planeBeideNeu(user.sub, partnerschaft, weg, `Verabredung ${wannText(weg)} gelöscht`, true);
      // Fuer den Freund wirkt das Loeschen wie eine Absage — er erfaehrt es,
      // wie bei "abgesagt", statt dass sich sein Plan still aendert.
      if (!weg.datum || weg.datum >= todayIsoZurich()) await meldeGeloeschteVerabredung(user.sub, weg.partnerschaftId, weg, geplant);
    }
  }
  revalidatePath(ziel);
  revalidatePath("/plan");
  redirect(ziel);
}

export async function setzeStatusAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const ziel = zurueckZiel(formData, "/freunde");
  const partnerschaftId = String(formData.get("partnerschaftId") ?? "");
  const verabredungId = String(formData.get("verabredungId") ?? "");
  const datum = String(formData.get("datum") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!istVerabredungStatus(status) || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) mitFehler(ziel, "Status oder Datum fehlen.");
  const ok = await setzeStatus(user.sub, partnerschaftId, verabredungId, datum, status);
  if (!ok) mitFehler(ziel, "Der Status konnte nicht gesetzt werden.");
  // "gehalten" aendert an der Einheit nichts — kleiner und abgesagt schon.
  if (status !== "gehalten") {
    const partnerschaft = await ladePartnerschaft(user.sub, partnerschaftId);
    if (partnerschaft) planeBeideNeu(user.sub, partnerschaft, { datum }, `Verabredung am ${tagLabel(datum)}: ${status}`);
  }
  revalidatePath(ziel);
  revalidatePath("/plan");
  redirect(`${ziel}?status=${status}`);
}

// ── RUNCLUBS (Athlet) ───────────────────────────────────────────────────────

export async function tritteRunclubBeiAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  if (!darfRunclubsSehen(await istAdmin())) redirect("/freunde");
  const id = String(formData.get("runclubId") ?? "");
  const ziel = zurueckZiel(formData, `/runclubs/${id}`);
  if (!id || !(await tritteBei(user.sub, id))) mitFehler(ziel, "Dieser Club nimmt gerade niemanden auf.");
  revalidatePath(ziel);
  revalidatePath("/plan");
  redirect(`${ziel}?beigetreten=1`);
}

export async function verlasseRunclubAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const id = String(formData.get("runclubId") ?? "");
  const ziel = zurueckZiel(formData, `/runclubs/${id}`);
  if (id) await verlasse(user.sub, id);
  revalidatePath(ziel);
  revalidatePath("/plan");
  redirect(ziel);
}

/**
 * "Fuer diesen Lauf trage ich mich ein" — ohne Datum die ganze Regel bzw. der
 * Einzellauf, mit Datum ein einzelner Tag einer Regel. Nur so kommt ein
 * Clublauf in den Plan; der Beitritt allein tut es nicht.
 */
export async function setzeTeilnahmeAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const laufId = String(formData.get("laufId") ?? "");
  const dabei = String(formData.get("dabei") ?? "") === "1";
  const datum = String(formData.get("datum") ?? "").trim();
  const ziel = zurueckZiel(formData, "/runclubs");
  if (datum && !/^\d{4}-\d{2}-\d{2}$/.test(datum)) mitFehler(ziel, "Das Datum ist nicht lesbar.");
  if (laufId && !(await setzeTeilnahme(user.sub, laufId, dabei, datum))) {
    mitFehler(ziel, "Eintragen geht nur als Mitglied des Clubs.");
  }
  // Eingetragen heisst: der Lauf ist ab jetzt ein fester Termin im Plan — also
  // den eigenen Plan darauf neu rechnen (nur das eigene Konto; ein Club hat
  // keinen Plan).
  const termin = datum ? { datum } : laufId ? await laufTermin(laufId) : null;
  if (termin && betrifftPlanfenster(termin, todayIsoZurich(), PLAN_TAGE)) {
    deferPlanRegeneration(user.sub, `Clublauf ${dabei ? "eingetragen" : "ausgetragen"}`, true);
  }
  revalidatePath(ziel);
  revalidatePath("/plan");
  redirect(ziel);
}

export async function setzeAbsageAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const laufId = String(formData.get("laufId") ?? "");
  const datum = String(formData.get("datum") ?? "");
  const abgesagt = String(formData.get("abgesagt") ?? "") === "1";
  const ziel = zurueckZiel(formData, "/runclubs");
  if (laufId && /^\d{4}-\d{2}-\d{2}$/.test(datum) && (await setzeAbsage(user.sub, laufId, datum, abgesagt))) {
    if (betrifftPlanfenster({ datum }, todayIsoZurich(), PLAN_TAGE)) {
      deferPlanRegeneration(user.sub, `Clublauf am ${tagLabel(datum)} ${abgesagt ? "abgesagt" : "wieder dabei"}`, true);
    }
  }
  revalidatePath(ziel);
  revalidatePath("/plan");
  redirect(ziel);
}
