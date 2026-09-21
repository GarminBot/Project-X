"use server";

// Server Actions fuer /admin/runclubs — nur der Betreiber (requireAdmin, mit
// zweitem Faktor). Bilder gehen NICHT hierueber, sondern ueber
// /api/admin/runclubs/[id]/bilder (FormData mit Datei, im Browser vorher
// verkleinert) — eine Server Action wuerde die Bilddaten als Argument
// serialisieren, eine Route liest sie als Strom.

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "./auth";
import { istSport } from "./framework";
import { istGemeinsamTyp } from "./partnerTermine";
import {
  addRunclubLauf,
  aktualisiereRunclub,
  legeRunclubAn,
  loescheRunclub,
  loescheRunclubBild,
  loescheRunclubLauf,
  setzeLaufAusnahme,
} from "./runclubRepo";
import { istUhrzeit, normalisiereUhrzeit, parseWochentage } from "./tagesbloecke";

const SEITE = "/admin/runclubs";

function mitFehler(text: string, id?: string): never {
  redirect(`${SEITE}${id ? `/${id}` : ""}?fehler=${encodeURIComponent(text)}`);
}

function text(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

function clubWerte(formData: FormData) {
  const sportRoh = text(formData, "sport");
  return {
    name: text(formData, "name").slice(0, 120),
    beschreibung: text(formData, "beschreibung").slice(0, 4000),
    ort: text(formData, "ort").slice(0, 120),
    treffpunkt: text(formData, "treffpunkt").slice(0, 200),
    link: text(formData, "link").slice(0, 300) || null,
    instagram: text(formData, "instagram").slice(0, 120).replace(/^@/, ""),
    kontakt: text(formData, "kontakt").slice(0, 200),
    ansprechperson: text(formData, "ansprechperson").slice(0, 120),
    niveau: text(formData, "niveau").slice(0, 300),
    kosten: text(formData, "kosten").slice(0, 120),
    sport: istSport(sportRoh) ? sportRoh : "laufsport",
    // Ein verstecktes "0" vor dem Kaestchen "1": get() liefert nur das erste
    // — getAll() sieht beide. Ohne Feld (Anlegen) gilt aktiv.
    aktiv: formData.getAll("aktiv").length === 0 ? true : formData.getAll("aktiv").map(String).includes("1"),
  };
}

export async function legeRunclubAnAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const w = clubWerte(formData);
  if (!w.name) mitFehler("Der Club braucht einen Namen.");
  // Der regelmaessige Lauf gleich mit — die meisten Clubs haben genau einen,
  // und ohne ihn ist das Profil nur ein Name. Weitere Laeufe und
  // Einzeltermine kommen jederzeit auf der Club-Seite dazu.
  const wd = parseWochentage(formData.getAll("lauf_wd").map(String));
  const startRoh = text(formData, "lauf_startTime");
  if (wd && startRoh && !istUhrzeit(startRoh)) mitFehler("Die Uhrzeit des Laufs ist nicht lesbar (z.B. 18:30).");
  const id = await legeRunclubAn(w);
  if (wd) {
    const dauerRoh = Number(text(formData, "lauf_dauerMin").replace(",", "."));
    const typRoh = text(formData, "lauf_typ");
    await addRunclubLauf(id, {
      titel: text(formData, "lauf_titel").slice(0, 120) || "Clublauf",
      weekdays: wd,
      startTime: startRoh ? normalisiereUhrzeit(startRoh) : null,
      dauerMin: Number.isFinite(dauerRoh) && dauerRoh > 0 ? Math.min(600, Math.round(dauerRoh)) : null,
      typ: istGemeinsamTyp(typRoh) ? typRoh : "locker",
    });
  }
  revalidatePath(SEITE);
  revalidatePath("/runclubs");
  redirect(`${SEITE}/${id}?angelegt=1`);
}

export async function aktualisiereRunclubAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = text(formData, "runclubId");
  const w = clubWerte(formData);
  if (!id) redirect(SEITE);
  if (!w.name) mitFehler("Der Club braucht einen Namen.", id);
  await aktualisiereRunclub(id, w);
  revalidatePath(`${SEITE}/${id}`);
  revalidatePath("/runclubs");
  revalidatePath(`/runclubs/${id}`);
  redirect(`${SEITE}/${id}?gespeichert=1`);
}

export async function loescheRunclubAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = text(formData, "runclubId");
  const bestaetigung = text(formData, "bestaetigung");
  if (!id) redirect(SEITE);
  if (bestaetigung !== "LOESCHEN") mitFehler("Zum Löschen LOESCHEN in das Feld tippen.", id);
  await loescheRunclub(id);
  revalidatePath(SEITE);
  revalidatePath("/runclubs");
  redirect(`${SEITE}?geloescht=1`);
}

export async function loescheRunclubBildAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = text(formData, "runclubId");
  const bildId = text(formData, "bildId");
  if (bildId) await loescheRunclubBild(bildId);
  revalidatePath(`${SEITE}/${id}`);
  revalidatePath(`/runclubs/${id}`);
  redirect(`${SEITE}/${id}`);
}

export async function addRunclubLaufAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = text(formData, "runclubId");
  if (!id) redirect(SEITE);
  const titel = text(formData, "titel").slice(0, 120);
  if (!titel) mitFehler("Der Lauf braucht einen Titel.", id);
  const typRoh = text(formData, "typ");
  const startRoh = text(formData, "startTime");
  if (startRoh && !istUhrzeit(startRoh)) mitFehler("Die Uhrzeit ist nicht lesbar (z.B. 18:30).", id);
  const dauerRoh = Number(text(formData, "dauerMin").replace(",", "."));
  const distanzRoh = Number(text(formData, "distanzKm").replace(",", "."));
  const basis = {
    titel,
    beschreibung: text(formData, "beschreibung").slice(0, 2000),
    startTime: startRoh ? normalisiereUhrzeit(startRoh) : null,
    dauerMin: Number.isFinite(dauerRoh) && dauerRoh > 0 ? Math.min(600, Math.round(dauerRoh)) : null,
    typ: istGemeinsamTyp(typRoh) ? typRoh : ("locker" as const),
    treffpunkt: text(formData, "treffpunkt").slice(0, 200) || null,
    distanzKm: Number.isFinite(distanzRoh) && distanzRoh > 0 ? Math.round(distanzRoh * 10) / 10 : null,
  };
  if (text(formData, "rhythmus") === "regel") {
    const weekdays = parseWochentage(formData.getAll("wd").map(String));
    if (!weekdays) mitFehler("Für einen wiederkehrenden Lauf braucht es mindestens einen Wochentag.", id);
    await addRunclubLauf(id, { ...basis, weekdays });
  } else {
    const datum = text(formData, "datum");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(datum)) mitFehler("Wähl ein Datum für den Lauf.", id);
    await addRunclubLauf(id, { ...basis, datum });
  }
  revalidatePath(`${SEITE}/${id}`);
  revalidatePath(`/runclubs/${id}`);
  revalidatePath("/plan");
  redirect(`${SEITE}/${id}?lauf=1`);
}

export async function loescheRunclubLaufAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = text(formData, "runclubId");
  const laufId = text(formData, "laufId");
  if (laufId) await loescheRunclubLauf(laufId);
  revalidatePath(`${SEITE}/${id}`);
  revalidatePath(`/runclubs/${id}`);
  revalidatePath("/plan");
  redirect(`${SEITE}/${id}`);
}

/** Ein Tag einer Regel faellt aus (oder die Ausnahme wird wieder aufgehoben). */
export async function setzeLaufAusnahmeAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = text(formData, "runclubId");
  const regelId = text(formData, "regelId");
  const datum = text(formData, "datum");
  if (!regelId || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) mitFehler("Regel und Datum fehlen.", id);
  const aufheben = text(formData, "aufheben") === "1";
  if (aufheben) {
    // Die Ausnahme-Zeile ist eine Lauf-Zeile mit regelId + datum — loeschen
    // heisst: der Tag folgt wieder der Regel.
    const ausnahmeId = text(formData, "ausnahmeId");
    if (ausnahmeId) await loescheRunclubLauf(ausnahmeId);
  } else {
    await setzeLaufAusnahme(regelId, datum, { entfaellt: true });
  }
  revalidatePath(`${SEITE}/${id}`);
  revalidatePath(`/runclubs/${id}`);
  revalidatePath("/plan");
  redirect(`${SEITE}/${id}`);
}
