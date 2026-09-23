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
import { erneuerePartnerLink, nimmEinladungAn, setzeStatus } from "./partner";
import {
  addVerabredung,
  beendePartnerschaft,
  deleteVerabredung,
  deleteVerfuegbarkeit,
  ersetzeVerfuegbarkeit,
  ladePartnerschaft,
} from "./partnerRepo";
import { darfRunclubsSehen } from "./runclubSichtbarkeit";
import { istGemeinsamTyp, istVerabredungStatus } from "./partnerTermine";
import { istUhrzeit, normalisiereUhrzeit, parseWochentage, stundeAusUhr } from "./tagesbloecke";
import { setzeAbsage, setzeTeilnahme, tritteBei, verlasse } from "./runclubRepo";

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
  if (id) await beendePartnerschaft(user.sub, id);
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
  if (!(await ladePartnerschaft(user.sub, partnerschaftId))) redirect("/freunde");

  const typRoh = String(formData.get("typ") ?? "locker");
  const typ = istGemeinsamTyp(typRoh) ? typRoh : "locker";
  const startRoh = String(formData.get("startTime") ?? "").trim();
  const startTime = startRoh ? (istUhrzeit(startRoh) ? normalisiereUhrzeit(startRoh) : null) : null;
  if (startRoh && !startTime) mitFehler(ziel, "Die Uhrzeit ist nicht lesbar (z.B. 18:30).");
  const dauerRoh = Number(String(formData.get("dauerMin") ?? "").replace(",", "."));
  const dauerMin = Number.isFinite(dauerRoh) && dauerRoh > 0 ? Math.min(600, Math.round(dauerRoh)) : null;

  const wiederkehrend = String(formData.get("rhythmus") ?? "einmal") === "regel";
  let id: string | null;
  if (wiederkehrend) {
    const weekdays = parseWochentage(formData.getAll("wd").map(String));
    if (!weekdays) mitFehler(ziel, "Für eine wiederkehrende Verabredung braucht es mindestens einen Wochentag.");
    id = await addVerabredung(user.sub, partnerschaftId, { weekdays, startTime, dauerMin, typ });
  } else {
    const datum = String(formData.get("datum") ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) mitFehler(ziel, "Wähl ein Datum.");
    id = await addVerabredung(user.sub, partnerschaftId, { datum, startTime, dauerMin, typ });
  }
  if (!id) mitFehler(ziel, "Die Verabredung konnte nicht angelegt werden.");
  revalidatePath(ziel);
  revalidatePath("/freunde");
  revalidatePath("/plan");
  redirect(`${ziel}?angelegt=1`);
}

export async function deleteVerabredungAction(formData: FormData): Promise<void> {
  const user = await requireExistingUser();
  const ziel = zurueckZiel(formData, "/freunde");
  const id = String(formData.get("id") ?? "");
  if (id) await deleteVerabredung(user.sub, id);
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
  if (laufId && /^\d{4}-\d{2}-\d{2}$/.test(datum)) await setzeAbsage(user.sub, laufId, datum, abgesagt);
  revalidatePath(ziel);
  revalidatePath("/plan");
  redirect(ziel);
}
