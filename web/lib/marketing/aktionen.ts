// Der Aktionskatalog — alles, was eine Rolle nach aussen TUN kann.
//
// ── WAS NICHT HIER STEHT, GIBT ES NICHT ────────────────────────────────────
//
// Eine Rolle kann nur einen Eintrag dieses Katalogs vorschlagen, mit genau
// dem Schema, das hier steht. Ein „Gratis-Monat fuer alle“ hat keinen Typ —
// also kann ihn niemand ausloesen, egal was ein Modell schreibt.
//
// ── DIE STUFE BESTIMMT DER CODE ────────────────────────────────────────────
//
//   1–3  Die Rolle darf es selbst, wenn du sie mindestens auf diese Stufe
//        gestellt hast (lib/marketing/einstellungen.ts).
//   4    Immer dein Ja — neue Kampagnen mit Geld, Budget ueber dem Tempo,
//        Nachrichten an Menschen, Vorschlaege fuer die App.
//
// Rein: keine Datenbank, kein Netz. Ausgefuehrt wird in
// lib/marketing/ausfuehrung.ts.

import { z } from "zod";
import { ANSICHT_AUSWAHL, ARTIKEL_APP_ANSICHT_NAMEN, ARTIKEL_FOTO_NAMEN, FOTO_AUSWAHL } from "./artikelBilder";
import { artikelTextFehler, PROBEZEIT_SATZ } from "./artikelText";
import type { RolleId } from "./rollen";

// Wie lib/marketing/bilder.ts istBildId — hier nachgebaut, damit der Katalog
// (rein, ohne node:crypto) im Browser und im Test ohne Schluessel laedt.
const BILD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const OHNE_BILD_ID = "Eine eigene Folie (vorlage eigen) braucht bild = die Bild-ID aus dem Hochladen.";
// Jedes Foto nur einmal (Fynn, 09.11.2026, lib/marketing/fotoSperre.ts): in eine
// eigene Folie sieht der Code nicht hinein — sie nennt ihre Fotos selbst.
const OHNE_FOTOS = "Eine eigene Folie (vorlage eigen) nennt ihre Fotos: fotos = die Namen, die render.mjs unter «Fotos:» ausgibt, [] ohne Foto. Jedes Foto steht nur in einem Beitrag.";
const fotosFeld = z
  .array(z.string().trim().min(1).max(80))
  .max(4)
  .optional()
  .describe("Nur bei vorlage eigen, dort Pflicht: die Fotos im Bild, wie render.mjs sie unter «Fotos:» nennt ([] ohne Foto). Ein Foto, das schon in einem Beitrag stand, sperrt der Code.");

/** Bild-IDs der eigenen Folien einer Nutzlast — fuer die Pruefung in schlageVor. */
export function eigeneBilder(typ: string, nutzlast: Record<string, unknown>): { id: string; format: "hoch" | "quadrat" }[] {
  if (typ === "instagram.beitrag") {
    const folien = Array.isArray(nutzlast.folien) ? (nutzlast.folien as { vorlage?: unknown; bild?: unknown }[]) : [];
    return folien.filter((f) => f.vorlage === "eigen" && typeof f.bild === "string").map((f) => ({ id: f.bild as string, format: "hoch" as const }));
  }
  if (typ === "meta.anzeige") {
    const b = nutzlast.bild as { vorlage?: unknown; bild?: unknown } | undefined;
    return b?.vorlage === "eigen" && typeof b.bild === "string" ? [{ id: b.bild, format: "quadrat" }] : [];
  }
  return [];
}

/**
 * Die fertigen Vorlagen der App (titel, zahl, liste, zitat, screenshot, foto),
 * die ein Vorschlag benutzt. Am 11.10.2026 vom Inhaber abgelehnt (leer, klein,
 * „wenn schon dennschon auf die ganze Seite“) — eine Rolle ueber das Abo darf
 * nur eigene Folien im Vollbild-Stil vorschlagen (lib/marketing/werkzeuge.ts).
 */
export function appVorlagen(typ: string, nutzlast: Record<string, unknown>): string[] {
  if (typ === "instagram.beitrag") {
    const folien = Array.isArray(nutzlast.folien) ? (nutzlast.folien as { vorlage?: unknown }[]) : [];
    return folien.map((f) => f.vorlage).filter((v): v is string => typeof v === "string" && v !== "eigen");
  }
  if (typ === "meta.anzeige") {
    const b = nutzlast.bild as { vorlage?: unknown } | undefined;
    return typeof b?.vorlage === "string" && b.vorlage !== "eigen" ? [b.vorlage] : [];
  }
  return [];
}

export type StufeNoetig = 1 | 2 | 3 | 4;

export type Kontext = {
  /** Aktuelles Tagesbudget der Kampagne in Rappen (fuer die Tempo-Regel), falls bekannt. */
  tagesbudgetAltRappen?: number;
  /** Was der CMO dem Kanal fuer den Monat zugeteilt hat, in Rappen. */
  kanalbudgetRappen?: number;
  maxAenderung: number;
};

type Eintrag<S extends z.ZodTypeAny> = {
  typ: string;
  rollen: readonly RolleId[];
  beschreibung: string;
  schema: S;
  stufe: (n: z.infer<S>, k: Kontext) => StufeNoetig;
  /** Geht es an die Oeffentlichkeit (oder an einen Menschen)? Dann prueft Marke & Recht zuerst. */
  oeffentlich: boolean;
  /** Die Texte, die Marke & Recht prueft — mit ihrer Art fuer die Laengengrenzen. */
  texte: (n: z.infer<S>) => { text: string; art: TextArt }[];
  titel: (n: z.infer<S>) => string;
  /** Braucht diese Aktion Werbegeld? Dann nur mit freigegebener Werbung und innerhalb des Budgets. */
  kostetGeld: boolean;
  /** Verbindung, ohne die sie nicht ausgefuehrt werden kann. null = keine (Aufgabe fuer dich). */
  plattform: "google" | "meta" | "instagram" | "github" | null;
};

export type TextArt = "google-titel" | "google-beschreibung" | "instagram" | "meta-text" | "meta-titel" | "artikel" | "nachricht" | "allgemein";

/** Ein Katalogeintrag, wie ihn der Rest des Codes sieht: die Nutzlast ist erst nach dem Schema bekannt. */
export type KatalogEintrag = Omit<Eintrag<z.ZodTypeAny>, "stufe" | "texte" | "titel"> & {
  stufe: (n: never, k: Kontext) => StufeNoetig;
  texte: (n: never) => { text: string; art: TextArt }[];
  titel: (n: never) => string;
};

/** Typisiert jeden Eintrag gegen SEIN Schema und legt ihn dann in die gemeinsame Liste. */
function def<S extends z.ZodTypeAny>(e: Eintrag<S>): KatalogEintrag {
  return e as unknown as KatalogEintrag;
}

const kurz = (s: string, n = 60) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const id = z.string().trim().min(1).max(80);
const sniixxUrl = z
  .string()
  .trim()
  .max(500)
  .refine((u) => /^https:\/\/(?:[a-z0-9-]+\.)*sniixx\.com(\/|$)/.test(u), "nur Adressen auf sniixx.com");

function tempoStufe(neuRappen: number, k: Kontext): StufeNoetig {
  if (k.tagesbudgetAltRappen === undefined || k.tagesbudgetAltRappen <= 0) return 4;
  const aenderung = Math.abs(neuRappen - k.tagesbudgetAltRappen) / k.tagesbudgetAltRappen;
  if (aenderung > k.maxAenderung + 1e-9) return 4;
  if (k.kanalbudgetRappen !== undefined && neuRappen * 30 > k.kanalbudgetRappen) return 4;
  return 2;
}

// ── Inhalte ────────────────────────────────────────────────────────────────

const instagramBeitrag = def({
  typ: "instagram.beitrag",
  rollen: ["social"] as const,
  beschreibung:
    "Einen Instagram-Beitrag (Bild oder Karussell bis 10 Folien) zu einem Zeitpunkt veröffentlichen. Die Folien sind Bilder aus den Vorlagen des Designers (bild_vorlagen_lesen).",
  schema: z.object({
    folien: z
      .array(
        z.object({
          vorlage: z.enum(["titel", "zahl", "liste", "zitat", "screenshot", "foto", "eigen"]),
          titel: z.string().trim().min(1).max(60),
          text: z.string().trim().max(240).default(""),
          bild: z.string().trim().max(120).optional(),
          fotos: fotosFeld,
        })
          .refine((f) => f.vorlage !== "eigen" || BILD_ID.test(f.bild ?? ""), { message: OHNE_BILD_ID })
          .refine((f) => f.vorlage !== "eigen" || Array.isArray(f.fotos), { message: OHNE_FOTOS }),
      )
      .min(1)
      .max(10),
    beschriftung: z.string().trim().min(10).max(2200),
    geplantFuer: z.string().datetime({ offset: true }),
  }),
  stufe: () => 3 as StufeNoetig,
  oeffentlich: true,
  texte: (n: { folien: { titel: string; text: string }[]; beschriftung: string }) => [
    { text: n.beschriftung, art: "instagram" as const },
    ...n.folien.map((f) => ({ text: `${f.titel}\n${f.text}`, art: "allgemein" as const })),
  ],
  titel: (n: { folien: unknown[]; beschriftung: string; geplantFuer: string }) =>
    `Instagram: ${n.folien.length > 1 ? `Karussell (${n.folien.length} Folien)` : "Beitrag"} am ${n.geplantFuer.slice(0, 16).replace("T", " ")} — „${kurz(n.beschriftung.split("\n")[0], 50)}“`,
  kostetGeld: false,
  plattform: "instagram" as const,
});

/**
 * Ein Text des Artikels, wie ihn die Website nimmt (lib/marketing/artikelText.ts):
 * kein unbekannter Platzhalter — der braeche den ganzen Build von sniixx.com —,
 * kein Preis, die Probezeit nur als Platzhalter. Abgelehnt beim Vorschlag,
 * mit dem Satz, den das Modell schreiben soll, statt spaeter still umgeschrieben.
 */
const artikelText = (s: z.ZodString) =>
  s.superRefine((t, ctx) => {
    for (const message of artikelTextFehler(t)) ctx.addIssue({ code: "custom", message });
  });

const artikel = def({
  typ: "website.artikel",
  rollen: ["seo"] as const,
  beschreibung:
    "Einen Wissensartikel auf sniixx.com/wissen veröffentlichen (oder einen bestehenden ersetzen). Markdown, Schweizer Schreibweise. Fachlich aus den internen Trainingsgrundlagen, aber nie mit Dokument, Regel- oder Abschnittsnummer und nie im Wortlaut — der Code sperrt beides. Jeder Artikel hat ein Kopffoto (bild) und darf nach dem ersten Absatz eine App-Ansicht zeigen (appBild).",
  schema: z.object({
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "nur Kleinbuchstaben, Ziffern und Bindestriche")
      .max(80),
    titel: artikelText(z.string().trim().min(10).max(60)),
    beschreibung: artikelText(z.string().trim().min(50).max(155)),
    suchbegriff: z.string().trim().min(2).max(80),
    markdown: artikelText(z.string().trim().min(2500).max(20_000)).describe(
      `Der Artikel in Markdown. Die Probezeit nur so: „${PROBEZEIT_SATZ}“ — nie als Zahl, die Website setzt sie aus dem Code ein. Kein Preis, keine anderen {{…}}.`,
    ),
    // Bis zum 13.10.2026 stand hier "regeln" (R-Nummern, mindestens eine) —
    // sie landeten im Kopf der Datei und unter dem Artikel. Die Grundlagen
    // sind seither intern; ein mitgeschicktes Feld wirft zod still weg.
    // Seit 13.10.2026 Pflicht: die ersten zwei Artikel standen live ohne Bild.
    // Feste Liste (lib/marketing/artikelBilder.ts) — ein erfundener Name kommt
    // nicht durch das Schema, statt auf der Website still durch ein Foto nach
    // dem Thema ersetzt zu werden.
    bild: z
      .enum(ARTIKEL_FOTO_NAMEN)
      .describe(`Das Kopffoto, randlos mit Titel darauf — das Motiv, das zum Thema passt. Breitbilder zuerst, Hochformat nur, wenn das Thema die Sportart ist: ${FOTO_AUSWAHL}`),
    appBild: z
      .enum(ARTIKEL_APP_ANSICHT_NAMEN)
      .optional()
      .describe(`Freiwillig: eine App-Ansicht aus dem Demo-Konto nach dem ersten Absatz, wenn sie zeigt, wovon der Artikel spricht: ${ANSICHT_AUSWAHL}`),
  }),
  stufe: () => 3 as StufeNoetig,
  oeffentlich: true,
  texte: (n: { titel: string; beschreibung: string; markdown: string }) => [
    { text: n.titel, art: "allgemein" as const },
    { text: n.beschreibung, art: "allgemein" as const },
    { text: n.markdown, art: "artikel" as const },
  ],
  titel: (n: { titel: string; slug: string; bild: string }) => `Artikel „${kurz(n.titel, 50)}“ auf sniixx.com/wissen/${n.slug} (Foto ${n.bild})`,
  kostetGeld: false,
  plattform: "github" as const,
});

// ── Aufgaben fuer dich (nie von selbst) ─────────────────────────────────────

const nachricht = def({
  typ: "aufgabe.nachricht",
  rollen: ["community"] as const,
  beschreibung:
    "Einen Entwurf für eine persönliche Nachricht an einen Club, Verein, Veranstalter oder Creator. Du sendest NIE selbst — der Inhaber verschickt sie, wenn er will.",
  schema: z.object({
    an: z.string().trim().min(2).max(120),
    kanal: z.enum(["E-Mail", "Instagram-Nachricht", "Telegram", "persönlich", "anderes"]),
    betreff: z.string().trim().max(120).default(""),
    text: z.string().trim().min(40).max(1200),
    warum: z.string().trim().min(10).max(400),
  }),
  stufe: () => 4 as StufeNoetig,
  oeffentlich: true,
  texte: (n: { betreff: string; text: string }) => [{ text: `${n.betreff}\n${n.text}`, art: "nachricht" as const }],
  titel: (n: { an: string; kanal: string }) => `Nachricht an ${kurz(n.an, 40)} (${n.kanal}) — du sendest`,
  kostetGeld: false,
  plattform: null,
});

const produkt = def({
  typ: "aufgabe.produkt",
  rollen: ["lebenszyklus", "cmo", "community", "seo"] as const,
  beschreibung:
    "Ein Vorschlag für die App oder die Website (Mail, Hinweis, Text, Ablauf) — umgesetzt wird er vom Inhaber, nicht von dir.",
  schema: z.object({
    was: z.string().trim().min(10).max(200),
    warum: z.string().trim().min(20).max(800),
    entwurf: z.string().trim().max(3000).default(""),
  }),
  stufe: () => 4 as StufeNoetig,
  oeffentlich: false,
  texte: () => [],
  titel: (n: { was: string }) => `Vorschlag für die App: ${kurz(n.was, 70)}`,
  kostetGeld: false,
  plattform: null,
});

const tiktok = def({
  typ: "aufgabe.tiktok",
  rollen: ["social"] as const,
  beschreibung: "Ein TikTok-Video vorbereiten (Drehbuch, Text, Hashtags). Hochgeladen wird es von Hand, bis TikTok unsere App geprüft hat.",
  schema: z.object({
    drehbuch: z.string().trim().min(40).max(2000),
    beschriftung: z.string().trim().min(10).max(2200),
  }),
  stufe: () => 4 as StufeNoetig,
  oeffentlich: true,
  texte: (n: { beschriftung: string }) => [{ text: n.beschriftung, art: "instagram" as const }],
  titel: (n: { beschriftung: string }) => `TikTok von Hand: „${kurz(n.beschriftung.split("\n")[0], 60)}“`,
  kostetGeld: false,
  plattform: null,
});

// ── Budget ─────────────────────────────────────────────────────────────────

const budgetVerteilen = def({
  typ: "budget.verteilen",
  rollen: ["cmo"] as const,
  beschreibung:
    "Das Monatsbudget der Werbung auf die Kanäle verteilen (Franken pro Monat). Die Summe darf das Werbebudget aus den Leitplanken nicht übersteigen — das prüft der Code.",
  schema: z.object({
    google: z.number().min(0).max(100_000),
    meta: z.number().min(0).max(100_000),
  }),
  stufe: () => 2 as StufeNoetig,
  oeffentlich: false,
  texte: () => [],
  titel: (n: { google: number; meta: number }) => `Werbebudget verteilen: Google ${n.google.toFixed(0)} CHF, Meta ${n.meta.toFixed(0)} CHF pro Monat`,
  kostetGeld: true,
  plattform: null,
});

// ── Google Ads ─────────────────────────────────────────────────────────────

const googleKampagne = def({
  typ: "google.kampagne",
  rollen: ["google"] as const,
  beschreibung:
    "Eine neue Suchkampagne anlegen: Budget, Suchbegriffe (Wortgruppe oder genau), Ausschlüsse und eine responsive Suchanzeige. Region Schweiz, Sprache Deutsch.",
  schema: z.object({
    name: z.string().trim().min(3).max(80),
    tagesbudgetChf: z.number().min(1).max(200),
    /** Hoechstgebot je Klick — aus der Rechnung: was ein Klick bei unserem Kundenwert kosten darf. */
    maxCpcChf: z.number().min(0.1).max(5).default(0.9),
    suchbegriffe: z
      .array(z.object({ text: z.string().trim().min(2).max(80), art: z.enum(["wortgruppe", "genau"]) }))
      .min(3)
      .max(40),
    ausschluesse: z.array(z.string().trim().min(2).max(80)).max(100).default([]),
    titel: z.array(z.string().trim().min(3).max(30)).min(3).max(15),
    beschreibungen: z.array(z.string().trim().min(10).max(90)).min(2).max(4),
    url: sniixxUrl,
  }),
  stufe: () => 4 as StufeNoetig,
  oeffentlich: true,
  texte: (n: { titel: string[]; beschreibungen: string[] }) => [
    ...n.titel.map((t) => ({ text: t, art: "google-titel" as const })),
    ...n.beschreibungen.map((t) => ({ text: t, art: "google-beschreibung" as const })),
  ],
  titel: (n: { name: string; tagesbudgetChf: number; suchbegriffe: unknown[] }) =>
    `Google: neue Suchkampagne „${kurz(n.name, 40)}“, ${n.tagesbudgetChf.toFixed(2)} CHF/Tag, ${n.suchbegriffe.length} Suchbegriffe`,
  kostetGeld: true,
  plattform: "google" as const,
});

const googleBudget = def({
  typ: "google.budget",
  rollen: ["google"] as const,
  beschreibung: "Das Tagesbudget einer Google-Kampagne ändern (höchstens ±20 % pro Tag ohne deine Freigabe).",
  schema: z.object({ kampagneId: id, tagesbudgetChf: z.number().min(0).max(200) }),
  stufe: (n: { tagesbudgetChf: number }, k: Kontext) => tempoStufe(Math.round(n.tagesbudgetChf * 100), k),
  oeffentlich: false,
  texte: () => [],
  titel: (n: { kampagneId: string; tagesbudgetChf: number }) => `Google: Tagesbudget von Kampagne ${n.kampagneId} auf ${n.tagesbudgetChf.toFixed(2)} CHF`,
  kostetGeld: true,
  plattform: "google" as const,
});

const googleStatus = def({
  typ: "google.status",
  rollen: ["google"] as const,
  beschreibung: "Eine Google-Kampagne pausieren oder wieder einschalten.",
  schema: z.object({ kampagneId: id, status: z.enum(["pausieren", "einschalten"]) }),
  stufe: (n: { status: string }) => (n.status === "pausieren" ? 2 : 3) as StufeNoetig,
  oeffentlich: false,
  texte: () => [],
  titel: (n: { kampagneId: string; status: string }) => `Google: Kampagne ${n.kampagneId} ${n.status}`,
  kostetGeld: true,
  plattform: "google" as const,
});

const googleAusschluss = def({
  typ: "google.ausschluss",
  rollen: ["google"] as const,
  beschreibung: "Ausschluss-Suchbegriffe zu einer Kampagne hinzufügen (spart Geld, kann nichts veröffentlichen).",
  schema: z.object({ kampagneId: id, begriffe: z.array(z.string().trim().min(2).max(80)).min(1).max(50) }),
  stufe: () => 2 as StufeNoetig,
  oeffentlich: false,
  texte: () => [],
  titel: (n: { kampagneId: string; begriffe: string[] }) => `Google: ${n.begriffe.length} Ausschlüsse für Kampagne ${n.kampagneId} („${kurz(n.begriffe.slice(0, 3).join("“, „"), 50)}“)`,
  kostetGeld: false,
  plattform: "google" as const,
});

const googleSuchbegriffe = def({
  typ: "google.suchbegriffe",
  rollen: ["google"] as const,
  beschreibung: "Suchbegriffe zu einer bestehenden Anzeigengruppe hinzufügen.",
  schema: z.object({
    anzeigengruppeId: id,
    begriffe: z.array(z.object({ text: z.string().trim().min(2).max(80), art: z.enum(["wortgruppe", "genau"]) })).min(1).max(20),
  }),
  stufe: () => 3 as StufeNoetig,
  oeffentlich: false,
  texte: () => [],
  titel: (n: { anzeigengruppeId: string; begriffe: { text: string }[] }) => `Google: ${n.begriffe.length} Suchbegriffe für Anzeigengruppe ${n.anzeigengruppeId}`,
  kostetGeld: true,
  plattform: "google" as const,
});

const googleAnzeige = def({
  typ: "google.anzeige",
  rollen: ["google"] as const,
  beschreibung: "Eine neue responsive Suchanzeige in einer bestehenden Anzeigengruppe (bis 15 Titel à 30 Zeichen, bis 4 Beschreibungen à 90).",
  schema: z.object({
    anzeigengruppeId: id,
    titel: z.array(z.string().trim().min(3).max(30)).min(3).max(15),
    beschreibungen: z.array(z.string().trim().min(10).max(90)).min(2).max(4),
    url: sniixxUrl,
  }),
  stufe: () => 3 as StufeNoetig,
  oeffentlich: true,
  texte: (n: { titel: string[]; beschreibungen: string[] }) => [
    ...n.titel.map((t) => ({ text: t, art: "google-titel" as const })),
    ...n.beschreibungen.map((t) => ({ text: t, art: "google-beschreibung" as const })),
  ],
  titel: (n: { anzeigengruppeId: string; titel: string[] }) => `Google: neue Anzeige in ${n.anzeigengruppeId} — „${kurz(n.titel[0], 30)}“ …`,
  kostetGeld: true,
  plattform: "google" as const,
});

// ── Meta ───────────────────────────────────────────────────────────────────

const metaKampagne = def({
  typ: "meta.kampagne",
  rollen: ["meta"] as const,
  beschreibung:
    "Eine neue Meta-Kampagne (Facebook/Instagram) mit einer Anzeigengruppe anlegen: optimiert auf „Einrichtung abgeschlossen“, Deutschschweiz, breite Zielgruppe, Tagesbudget. Anzeigen kommen danach mit meta.anzeige.",
  schema: z.object({
    name: z.string().trim().min(3).max(80),
    tagesbudgetChf: z.number().min(1).max(200),
    alterVon: z.number().int().min(18).max(65).default(18),
    alterBis: z.number().int().min(18).max(65).default(55),
  }),
  stufe: () => 4 as StufeNoetig,
  oeffentlich: false,
  texte: () => [],
  titel: (n: { name: string; tagesbudgetChf: number }) => `Meta: neue Kampagne „${kurz(n.name, 40)}“, ${n.tagesbudgetChf.toFixed(2)} CHF/Tag`,
  kostetGeld: true,
  plattform: "meta" as const,
});

const metaBudget = def({
  typ: "meta.budget",
  rollen: ["meta"] as const,
  beschreibung: "Das Tagesbudget einer Meta-Anzeigengruppe ändern (höchstens ±20 % pro Tag ohne deine Freigabe).",
  schema: z.object({ anzeigengruppeId: id, tagesbudgetChf: z.number().min(0).max(200) }),
  stufe: (n: { tagesbudgetChf: number }, k: Kontext) => tempoStufe(Math.round(n.tagesbudgetChf * 100), k),
  oeffentlich: false,
  texte: () => [],
  titel: (n: { anzeigengruppeId: string; tagesbudgetChf: number }) => `Meta: Tagesbudget von ${n.anzeigengruppeId} auf ${n.tagesbudgetChf.toFixed(2)} CHF`,
  kostetGeld: true,
  plattform: "meta" as const,
});

const metaStatus = def({
  typ: "meta.status",
  rollen: ["meta"] as const,
  beschreibung: "Eine Meta-Kampagne, Anzeigengruppe oder Anzeige pausieren oder wieder einschalten.",
  schema: z.object({ objektId: id, status: z.enum(["pausieren", "einschalten"]) }),
  stufe: (n: { status: string }) => (n.status === "pausieren" ? 2 : 3) as StufeNoetig,
  oeffentlich: false,
  texte: () => [],
  titel: (n: { objektId: string; status: string }) => `Meta: ${n.objektId} ${n.status}`,
  kostetGeld: true,
  plattform: "meta" as const,
});

const metaAnzeige = def({
  typ: "meta.anzeige",
  rollen: ["meta"] as const,
  beschreibung:
    "Eine neue Anzeige in einer bestehenden Meta-Anzeigengruppe: Bild aus einer Vorlage des Designers, Haupttext, Titel, Link auf sniixx.com.",
  schema: z.object({
    anzeigengruppeId: id,
    name: z.string().trim().min(3).max(80),
    bild: z.object({
      vorlage: z.enum(["titel", "zahl", "liste", "zitat", "screenshot", "foto", "eigen"]),
      titel: z.string().trim().min(1).max(40),
      text: z.string().trim().max(90).default(""),
      bild: z.string().trim().max(120).optional(),
      fotos: fotosFeld,
    })
      .refine((f) => f.vorlage !== "eigen" || BILD_ID.test(f.bild ?? ""), { message: OHNE_BILD_ID })
      .refine((f) => f.vorlage !== "eigen" || Array.isArray(f.fotos), { message: OHNE_FOTOS }),
    haupttext: z.string().trim().min(10).max(500),
    titel: z.string().trim().min(3).max(40),
    url: sniixxUrl,
  }),
  stufe: () => 3 as StufeNoetig,
  oeffentlich: true,
  texte: (n: { haupttext: string; titel: string; bild: { titel: string; text: string } }) => [
    { text: n.haupttext, art: "meta-text" as const },
    { text: n.titel, art: "meta-titel" as const },
    { text: `${n.bild.titel}\n${n.bild.text}`, art: "allgemein" as const },
  ],
  titel: (n: { name: string; titel: string }) => `Meta: neue Anzeige „${kurz(n.name, 40)}“ — „${kurz(n.titel, 30)}“`,
  kostetGeld: true,
  plattform: "meta" as const,
});

export const KATALOG: KatalogEintrag[] = [
  instagramBeitrag,
  artikel,
  nachricht,
  produkt,
  tiktok,
  budgetVerteilen,
  googleKampagne,
  googleBudget,
  googleStatus,
  googleAusschluss,
  googleSuchbegriffe,
  googleAnzeige,
  metaKampagne,
  metaBudget,
  metaStatus,
  metaAnzeige,
];

export const AKTIONS_TYPEN = KATALOG.map((k) => k.typ);

export function eintragVon(typ: string): KatalogEintrag | null {
  return KATALOG.find((k) => k.typ === typ) ?? null;
}

/** Welche Aktionen eine Rolle vorschlagen kann — fuer die Werkzeugbeschreibung. */
export function aktionenFuer(rolle: RolleId): KatalogEintrag[] {
  return KATALOG.filter((k) => (k.rollen as readonly RolleId[]).includes(rolle));
}

export type Pruefbare = {
  eintrag: KatalogEintrag;
  nutzlast: Record<string, unknown>;
  stufe: StufeNoetig;
  titel: string;
  texte: { text: string; art: TextArt }[];
};

/**
 * Prueft einen Vorschlag gegen den Katalog: gibt es den Typ, darf die Rolle
 * ihn, passt die Nutzlast zum Schema? Liefert die gesaeuberte Nutzlast und
 * die noetige Stufe — oder einen Fehlertext fuer die Rolle.
 */
export function lesePruefbar(rolle: RolleId, typ: string, roh: unknown, k: Kontext): { ok: true; p: Pruefbare } | { ok: false; fehler: string } {
  const e = eintragVon(typ);
  if (!e) return { ok: false, fehler: `Unbekannte Aktion „${typ}“. Möglich sind: ${aktionenFuer(rolle).map((x) => x.typ).join(", ") || "keine"}.` };
  if (!(e.rollen as readonly RolleId[]).includes(rolle)) return { ok: false, fehler: `Die Aktion ${typ} gehört nicht zu deiner Rolle.` };
  const r = e.schema.safeParse(roh);
  if (!r.success) {
    return { ok: false, fehler: `Die Angaben passen nicht: ${r.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(ganz)"}: ${i.message}`).join("; ")}` };
  }
  const n = r.data as never;
  return {
    ok: true,
    p: {
      eintrag: e,
      nutzlast: r.data as Record<string, unknown>,
      stufe: (e.stufe as (n: never, k: Kontext) => StufeNoetig)(n, k),
      titel: (e.titel as (n: never) => string)(n),
      texte: (e.texte as (n: never) => { text: string; art: TextArt }[])(n),
    },
  };
}

/**
 * Die Texte, die Marke & Recht an einer GESPEICHERTEN Aktion prueft —
 * dieselben, die lesePruefbar beim Vorschlag lieferte (die Nutzlast in der
 * Zeile ist schon die gesaeuberte des Schemas). Fuer die Routine von Marke &
 * Recht (Werkzeug pruefungen_lesen), die erst Stunden spaeter urteilt.
 */
export function texteVon(typ: string, nutzlast: unknown): { text: string; art: TextArt }[] {
  const e = eintragVon(typ);
  if (!e || !nutzlast || typeof nutzlast !== "object") return [];
  try {
    return (e.texte as (n: never) => { text: string; art: TextArt }[])(nutzlast as never);
  } catch {
    return [];
  }
}

/** Darf die Rolle es ohne dich? Nur bis Stufe 3, und nur wenn du sie mindestens so hoch gestellt hast. */
export function darfSelbst(noetig: StufeNoetig, autonomie: number): boolean {
  return noetig <= 3 && autonomie >= noetig;
}
