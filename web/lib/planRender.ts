// Phase 3 aus AUFTRAG-DATENBANK-ALS-ZENTRUM.md: EIN Renderer, zwei
// Ausgabeformen.
//
// Der Plan-Block fuer das Modell (lib/coach.ts) und die Plan-Anzeige der Seite
// (app/plan/page.tsx) entstehen aus derselben Sicht — aber solange jeder
// selbst entscheidet, WELCHE Felder er zeigt, koennen sie trotzdem
// auseinanderlaufen. Genau das war der Fall: der Kontext nannte Dauer und
// Session-Typ jeder Einheit, die Seite zeigte beides nicht. Auf "wie lang ist
// der Longrun am Freitag?" sagte der Coach "90 Min", waehrend auf der Seite
// nur "Longrun Zone 1-2" stand.
//
// Die Fakten pro Tag entstehen deshalb hier, an einer Stelle. Wie sie
// dargestellt werden — Textzeile oder Abzeichen — bleibt Sache des jeweiligen
// Renderers; WAS dargestellt wird, nicht mehr.
//
// Der Gleichheits-Test (tests/planGleichheit.test.mjs) haelt das fest: er
// vergleicht die Fakten beider Seiten und scheitert, sobald eine mehr oder
// weniger behauptet als die andere.

import type { SessionTyp } from "./gating";
import { GEMEINSAM_TYP_LABEL, STATUS_LABEL, type GemeinsamTyp } from "./partnerTermine";
import { slotLabel } from "@/db/schema";
import { todayIsoZurich } from "./time";
import type { Aufbau } from "./uhr/aufbau";
import { uhrAbweichung } from "./uhr/zuruecklesen";

/**
 * "heute" oder "geplant" — ABGELEITET aus dem Datum, nie gespeichert.
 *
 * Bis Phase 8 stand das als Spalte in planned_workouts. Sie wurde bei jedem
 * Schreiben gesetzt und beim Lesen NIE benutzt: die Aufloesung rechnete den
 * Wert ohnehin neu, denn eine gespeicherte Angabe ist am Tag darauf falsch.
 * Eine Spalte, die nur altern kann, ist keine Wahrheit.
 */
export function planStatus(date: string, today = todayIsoZurich()): "heute" | "geplant" {
  return date === today ? "heute" : "geplant";
}

/**
 * Umgangssprachliche Bezeichnung eines Session-Typs.
 *
 * "z1z2" ist eine interne Kennung — auf der Seite gehoert etwas hin, das der
 * Athlet lesen kann. Im Kontext bleibt die Kennung bewusst stehen: dort liest
 * ein Modell mit, fuer das "z1z2" praeziser ist als "Grundlage" (die
 * Gate-Matrix in lib/gating.ts spricht dieselbe Sprache).
 */
export const SESSION_TYP_LABEL: Record<SessionTyp, string> = {
  z1z2: "Grundlage",
  schwelle: "Schwelle",
  hit: "Intervalle",
  kraft: "Kraft",
  wettkampf: "Wettkampf",
  ruhe: "Ruhetag",
  fix: "Fixtermin",
};

export type PlanTagFakten = {
  /** Geplante Dauer in Minuten. 0 = Ruhetag, null = nicht angegeben. */
  dauerMin: number | null;
  /** Interne Kennung — fuer den Kontext. */
  typ: string | null;
  /** Lesbare Bezeichnung — fuer die Seite. */
  typLabel: string | null;
};

/**
 * Die Kennzahlen einer Plan-Einheit, wie sie BEIDE Ausgaben zeigen muessen.
 *
 * Eine Dauer von 0 ist eine Aussage ("Ruhetag"), kein fehlender Wert — sie
 * wird deshalb nicht wie null behandelt, sondern gar nicht erst als Dauer
 * ausgegeben. Das war schon einmal eine Fehlerquelle: `p.durationMin ? ... `
 * verschluckt die 0 stillschweigend.
 */
export function planTagFakten(p: {
  durationMin?: number | null;
  sessionTyp?: string | null;
}): PlanTagFakten {
  const dauer = p.durationMin ?? null;
  const typ = p.sessionTyp ?? null;
  return {
    dauerMin: dauer,
    typ,
    typLabel: typ && typ in SESSION_TYP_LABEL ? SESSION_TYP_LABEL[typ as SessionTyp] : typ,
  };
}

/** Kennzahlen als Textzeile — die Form, die im Coach-Kontext steht. */
export function kennzahlenText(p: { durationMin?: number | null; sessionTyp?: string | null }): string {
  const f = planTagFakten(p);
  const teile = [f.dauerMin ? `${f.dauerMin} Min` : null, f.typ].filter(Boolean);
  return teile.length > 0 ? ` [${teile.join(", ")}]` : "";
}

/** Eine Plan-Zeile, wie sie im Coach-Kontext steht. */
export type PlanZeileEingabe = {
  date: string;
  day: string;
  title: string;
  detail?: string;
  slot?: string | null;
  durationMin?: number | null;
  sessionTyp?: string | null;
  watchStatus?: string | null;
  watchPushError?: string | null;
  wettkaempfe?: { name: string; priority: string; kind: string | null }[];
  /** Gemeinsame Termine am selben Tag — aufgeloest aus ihren Tabellen (lib/partnerTermine.ts), nie dupliziert. */
  gemeinsam?: GemeinsamZeile[];
};

/** Was eine Plan-Zeile ueber einen gemeinsamen Termin sagt — beide Ausgaben zeigen genau das. */
export type GemeinsamZeile = {
  art: "partner" | "runclub";
  mit: string;
  titel: string;
  startTime: string | null;
  dauerMin: number | null;
  typ: GemeinsamTyp;
  status: "offen" | "gehalten" | "kleiner" | "abgesagt";
  /** Clublauf: nur Information (false) oder eingetragen (true). Verabredungen: immer true. */
  eingetragen?: boolean;
};

/**
 * Gemeinsamer Termin am selben Tag — Verabredung oder Clublauf.
 *
 * Steht in der Zeile, damit der Coach beim Planen dieses Tages weiss, dass die
 * Einheit zu zweit stattfindet (gleiche Struktur, eigene Intensitaet), und
 * damit die Seite dasselbe sagt wie der Kontext.
 */
export function gemeinsamText(p: PlanZeileEingabe): string {
  const l = p.gemeinsam ?? [];
  if (l.length === 0) return "";
  const teile = l.map((g) => {
    const kenn = [g.startTime ? `um ${g.startTime}` : null, GEMEINSAM_TYP_LABEL[g.typ], g.dauerMin ? `${g.dauerMin} Min` : null]
      .filter(Boolean)
      .join(", ");
    const status = g.status === "offen" ? "" : ` — ${STATUS_LABEL[g.status]}`;
    const info = g.art === "runclub" && g.eingetragen === false ? " — nur Info, nicht eingetragen" : "";
    return g.art === "runclub" ? `CLUBLAUF ${g.mit}: ${g.titel} (${kenn})${status}${info}` : `GEMEINSAM mit ${g.mit} (${kenn})${status}`;
  });
  return ` ★ ${teile.join("; ")}`;
}

/** Uhr-Status, soweit er etwas aussagt. "none" ist der Normalfall und schweigt. */
export function uhrText(p: PlanZeileEingabe): string {
  const anders = uhrAbweichung(p);
  if (anders) return ` [auf der Uhr mit ANDEREN Werten als im Plan: ${anders}]`;
  if (p.watchStatus === "pushed") return " [auf der Uhr]";
  if (p.watchStatus === "pending_approval") return " [bereit fuer die Uhr, noch nicht gepusht]";
  if (p.watchStatus === "push_failed") {
    return ` [Uhr-Push fehlgeschlagen${p.watchPushError ? `: ${p.watchPushError.slice(0, 80)}` : ""}]`;
  }
  return "";
}

/** Wettkampf am selben Tag — aufgeloest aus `races`, nie dupliziert. */
export function wettkampfText(p: PlanZeileEingabe): string {
  const l = p.wettkaempfe ?? [];
  if (l.length === 0) return "";
  // Ein Pflichttermin von Dritten (lib/pflichttermin.ts) ist kein Wettkampf: eigene Zeile, nie verschieben.
  const pflicht = l.filter((r) => r.kind === "pflichttermin");
  const rennen = l.filter((r) => r.kind !== "pflichttermin");
  const namen = rennen
    .map((r) => `${r.name}${r.kind === "trainingslager" ? " (Trainingslager)" : ` (Prio ${r.priority})`}`)
    .join(", ");
  return (
    (namen ? ` ⚑ WETTKAMPF an diesem Tag: ${namen}` : "") +
    (pflicht.length ? ` ⚑ PFLICHTTERMIN an diesem Tag (nicht verschiebbar): ${pflicht.map((r) => r.name).join(", ")}` : "")
  );
}

/**
 * EINE Plan-Zeile — der Renderer fuer den Coach-Kontext UND fuer den frischen
 * Stand nach einer Aenderung (lib/planEditTool.ts).
 *
 * Bis Phase 4 gab es davon DREI Fassungen: eine im Kontext, eine fuer die
 * zweite Woche (ohne Kennzahlen, Uhr und Wettkampf), und eine im
 * Werkzeug-Ergebnis. Die dritte baute ihre Kennzahlen selbst und wich damit
 * genau dort ab, wo es am meisten weh tut: im Text, der dem Modell den
 * NEUEN Stand mitteilt.
 *
 * `kurz` laesst das detail weg — fuer die Vorschau-Woche, wo eine grobe
 * Vorschau genuegt.
 */
export function planZeileText(p: PlanZeileEingabe, kurz: boolean): string {
  // slotLabel aus dem Schema, NICHT nachgebaut: die Beschriftung des
  // Tagesabschnitts gehoert an eine Stelle, sonst steht in der einen Ausgabe
  // "Vormittag" und in der anderen "morgens".
  const zeit = slotLabel(p.slot ?? undefined) ? `${slotLabel(p.slot ?? undefined)} ` : "";
  const kopf = `- ${p.date} (${p.day}) ${zeit}: ${p.title}${kennzahlenText(p)}`;
  const zeile = kurz
    ? `${kopf}${uhrText(p)}${wettkampfText(p)}${gemeinsamText(p)}`
    : `${kopf} [${planStatus(p.date)}]${uhrText(p)} — ${p.detail ?? ""}${wettkampfText(p)}${gemeinsamText(p)}`;
  // Ohne Tagesabschnitt entstuende "(Mo) :" — bei einer Einheit pro Tag bleibt
  // die Zeile damit Zeichen fuer Zeichen die bisherige.
  return zeile.replace(") :", "):");
}

// ── Für den Athleten im Messenger ───────────────────────────────────────────
//
// Die Kurzbefehle in Telegram (/heute, /morgen, /woche — lib/engines/
// quickReply.ts) zeigen denselben Plan wie /plan und der Coach-Kontext. Die
// Zeile oben ist fuer das Modell geschrieben: "z1z2", "[geplant]",
// "⚑ WETTKAMPF". Ein Athlet liest dieselben Fakten in Worten — Dauer und Art
// ueber planTagFakten, der Tagesabschnitt ueber slotLabel, Wettkampf und
// gemeinsame Termine aus der Aufloesung. WAS dasteht, entscheidet damit
// weiterhin diese Datei; tests/telegramBefehle.test.mjs prueft die Fakten wie
// tests/planGleichheit.test.mjs die von Seite und Kontext.

/** Eine Einheit aus der Plansicht — mit dem, was nur der Athlet braucht. */
export type PlanNachrichtEingabe = PlanZeileEingabe & {
  startTime?: string | null;
  /** Rueckmeldung zur Einheit ("erledigt", "ausgefallen", "teilweise"). */
  outcome?: string | null;
  /** Der Aufbau zum Lesen (lib/uhr/aufbau.ts) — derselbe wie auf /plan. */
  aufbau?: Aufbau | null;
};

/** "2026-09-26" und "Sa" → "Sa 26.09." */
export function tagKurzText(p: { date: string; day: string }): string {
  const [, m, d] = p.date.split("-");
  return `${p.day} ${d}.${m}.`;
}

/** "55 Min, Grundlage" — die Art faellt weg, wenn der Titel sie schon nennt ("Ruhetag"). */
function kennzahlenWorte(p: PlanNachrichtEingabe): string {
  const f = planTagFakten(p);
  const teile: string[] = [];
  if (f.dauerMin) teile.push(`${f.dauerMin} Min`);
  if (f.typLabel && !p.title.toLowerCase().includes(f.typLabel.toLowerCase())) teile.push(f.typLabel);
  return teile.join(", ");
}

/** Wettkampf und gemeinsame Termine des Tages, je ein Satz. */
function tagesTermineWorte(p: PlanNachrichtEingabe): string[] {
  const rennen = (p.wettkaempfe ?? [])
    // Abgesagtes gibt die Aufloesung nur /plan mit; hier gilt: abgesagt heisst abgesagt.
    .filter((r) => !(r as { abgesagt?: boolean }).abgesagt)
    .map((r) =>
      r.kind === "trainingslager" ? `Trainingslager: ${r.name}` : r.kind === "pflichttermin" ? `Pflichttermin: ${r.name}` : `Wettkampf: ${r.name} (Prio ${r.priority})`,
    );
  const gemeinsam = (p.gemeinsam ?? []).map((g) => {
    const kenn = [g.startTime ? `um ${g.startTime}` : null, g.dauerMin ? `${g.dauerMin} Min` : null, GEMEINSAM_TYP_LABEL[g.typ]]
      .filter(Boolean)
      .join(", ");
    const status = g.status === "offen" || g.status === "gehalten" ? "" : ` — ${STATUS_LABEL[g.status]}`;
    if (g.art === "runclub") {
      return `Clublauf ${g.mit}: ${g.titel}${kenn ? ` (${kenn})` : ""}${status}${g.eingetragen === false ? " — nur zur Info" : ""}`;
    }
    return `Mit ${g.mit}${kenn ? ` (${kenn})` : ""}${status}`;
  });
  return [...rennen, ...gemeinsam];
}

/** Der Aufbau als Zeilen — Block fuer Block wie auf /plan (components/plan/EinheitAufbau.tsx). */
function aufbauWorte(a: Aufbau): string[] {
  const z: string[] = [];
  if (a.kurz) z.push(a.kurz);
  for (const b of a.bloecke) {
    if (b.teil) z.push(`**${b.teil}**`);
    // Eine einzelne Uebung steht in EINER Zeile mit dem Buchstaben, wie auf der Seite.
    const einzeln = b.zeilen.length === 1 && b.titel === b.zeilen[0].name;
    if (einzeln) {
      const u = b.zeilen[0];
      const vorgabe = [b.runden, u.vorgabe].filter(Boolean).join(" · ");
      z.push(`${b.buchstabe}  ${u.name}${vorgabe ? ` — ${vorgabe}` : ""}`);
      if (u.hinweis) z.push(`     ${u.hinweis}`);
    } else {
      const kopf = [b.runden, b.vorgabe].filter(Boolean).join(" · ");
      z.push(`${b.buchstabe}  ${b.titel}${kopf ? ` — ${kopf}` : ""}`);
      if (b.text) z.push(`     ${b.text}`);
      for (const u of b.zeilen) {
        z.push(`     · ${u.name}${u.vorgabe ? `: ${u.vorgabe}` : ""}${u.hinweis ? ` (${u.hinweis})` : ""}`);
      }
    }
    if (b.pause) z.push(`     ${b.pause}`);
  }
  return z;
}

/**
 * Derselbe Aufbau als reiner Text, fuer die Beschreibung des Trainings auf der Uhr
 * (lib/uhr/garminGemeinsam.ts). Ist er laenger als `max`, fallen zuerst die
 * Hinweise weg — sie stehen am einzelnen Schritt —, dann ganze Zeilen am Ende.
 */
export function ablaufText(a: Aufbau, max: number): string {
  const text = (x: Aufbau) => aufbauWorte(x).join("\n").replaceAll("**", "");
  const voll = text(a);
  if (voll.length <= max) return voll;
  const knapp = text({ ...a, bloecke: a.bloecke.map((b) => ({ ...b, text: null, zeilen: b.zeilen.map((z) => ({ ...z, hinweis: null })) })) });
  if (knapp.length <= max) return knapp;
  const schnitt = knapp.slice(0, max - 4);
  return `${schnitt.slice(0, schnitt.lastIndexOf("\n"))}\n...`;
}

/**
 * Eine Einheit in ihren Teilen — fuer eine Anzeige mit eigenem Layout, das
 * Widget der Sync-App (lib/widgetDaten.ts). Dieselben Fakten wie die kurze
 * Zeile von einheitNachricht, nur nicht zu einer Zeile zusammengesetzt:
 * WAS dasteht, entscheidet weiterhin diese Datei, WIE es aussieht das Widget.
 */
export type EinheitTeile = {
  /** "morgens um 06:30", "um 18:00", "" — Tagesabschnitt und Startzeit. */
  zeit: string;
  titel: string;
  /** "55 Min, Grundlage" — "" ohne Angaben. */
  kennzahlen: string;
  /** Rueckmeldung des Athleten ("erledigt", "ausgefallen", "teilweise") oder null. */
  ausgang: string | null;
  /** Wettkampf und gemeinsame Termine des Tages, je ein Satz. */
  termine: string[];
};

export function einheitTeile(p: PlanNachrichtEingabe): EinheitTeile {
  const abschnitt = slotLabel(p.slot ?? undefined);
  return {
    zeit: [abschnitt, p.startTime ? `um ${p.startTime}` : null].filter(Boolean).join(" "),
    titel: p.title,
    kennzahlen: kennzahlenWorte(p),
    ausgang: p.outcome || null,
    termine: tagesTermineWorte(p),
  };
}

/**
 * Eine Einheit, wie der Athlet sie im Messenger liest.
 *
 * `kurz` (fuer /woche): eine Zeile ohne Datum — Tagesabschnitt, Titel,
 * Kennzahlen. Sonst (fuer /heute, /morgen): Kopfzeile, Kennzahlen, dann der
 * Aufbau wie auf /plan — und nur wenn es keinen gibt, der Text des Coachs.
 * Wettkampf und gemeinsame Termine stehen in beiden Formen, wie im Kontext.
 */
export function einheitNachricht(p: PlanNachrichtEingabe, kurz: boolean): string {
  const { zeit, kennzahlen: kenn, termine } = einheitTeile(p);
  const ausgang = p.outcome ? ` (${p.outcome})` : "";
  if (kurz) {
    return `${zeit ? `${zeit}: ` : ""}${p.title}${kenn ? ` · ${kenn}` : ""}${ausgang}${termine.length > 0 ? ` — ${termine.join("; ")}` : ""}`;
  }
  const zeilen = [`**${zeit ? `${zeit[0].toUpperCase()}${zeit.slice(1)}: ` : ""}${p.title}**${ausgang}`];
  const unter = [kenn, p.watchStatus !== "pushed" ? null : uhrAbweichung(p) ? "andere Werte auf der Uhr" : "auf der Uhr"].filter(Boolean).join(" · ");
  if (unter) zeilen.push(unter);
  zeilen.push(...termine);
  // Ist der Aufbau nur der Rahmen (Motocross), sagt der Text, was zu tun ist.
  if (p.aufbau && p.aufbau.bloecke.length > 0 && !(p.aufbau.nurRahmen && p.detail?.trim())) zeilen.push(...aufbauWorte(p.aufbau));
  else if (p.detail?.trim()) zeilen.push(p.detail.trim());
  return zeilen.join("\n");
}

/**
 * Die Ueberschrift des frischen Plan-Stands nach einer Aenderung.
 *
 * Sie steht WORTGLEICH in der System-Prompt-Regel (lib/coach.ts) und im
 * Werkzeug-Ergebnis (lib/planEditTool.ts) — deshalb als Konstante und nicht
 * zweimal getippt. Vorher las sich die Regel wie eine Bitte um Vertrauen
 * ("Hat ein Werkzeug einen STAND JETZT-Abschnitt zurueckgegeben, gilt DER").
 * Jetzt ist es eine Reihenfolge-Aussage: der spaetere Block gilt, weil er
 * spaeter kommt.
 *
 * Hier und nicht in planEditTool.ts, weil lib/coach.ts sie braucht und der
 * Weg dorthin ueber planEditTool -> plan -> coach ein Import-Zyklus waere.
 */
export const FRISCHER_STAND_KOPF =
  "AKTUELLER STAND DIESER TAGE (ueberschreibt den Trainingsplan-Block weiter oben):";
