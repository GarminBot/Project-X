/**
 * Der Text der oeffentlichen Startseite, gelesen aus content/landing.md.
 *
 * WARUM EINE DATEI UND KEIN TSX: Damit der Betreiber die Seite aendern kann,
 * ohne Code anzufassen — eine .md-Datei laesst sich direkt auf GitHub im
 * Browser bearbeiten, der Commit loest den Deploy aus. Kein Baukasten, keine
 * zweite Rechnung, kein zweites System, und die Seite sieht weiterhin aus wie
 * die App, weil sie deren Bausteine benutzt.
 *
 * AUFBAU DER DATEI: ein Kopf zwischen zwei Zeilen aus drei Strichen
 * (die strukturellen Teile — Titel, Untertitel, Knopfbeschriftung), danach
 * gewoehnliches Markdown. Der Kopf ist noetig, weil ein Knopf kein Fliesstext
 * ist: er soll als Knopf aussehen, nicht als Link mitten im Absatz.
 *
 * Gelesen wird im Modul-Scope, also einmal je Prozess statt bei jeder
 * Anfrage — dasselbe Muster wie lib/frameworkDoc.ts. Fehlt die Datei, wirft
 * das hier LAUT: eine leere oeffentliche Startseite ist schlimmer als ein
 * sichtbarer Fehler, weil niemand sie bemerkt. Der Pfad ist bewusst statisch,
 * damit Next.js die Datei beim Bauen mitverfolgt (zusaetzlich in
 * next.config.ts ueber outputFileTracingIncludes abgesichert — ohne das laege
 * sie auf Vercel nicht neben dem Code).
 */

import { readFileSync } from "node:fs";
import path from "node:path";

// Jede oeffentliche Inhaltsseite ist eine Datei unter content/. Die Liste ist
// bewusst ausdruecklich statt "irgendein Name aus der URL": ein Pfadname aus
// der Adresse darf nie entscheiden, welche Datei gelesen wird.
const DATEIEN = {
  landing: path.join(process.cwd(), "content", "landing.md"),
  datenschutz: path.join(process.cwd(), "content", "datenschutz.md"),
  // Impressum und AGB (08.09.2026): Stripe verlangt fuer die TWINT-Freischaltung
  // eine erreichbare Seite mit Name, Rechtsform, Adresse und Vertragsbedingungen —
  // beide Texte liegen wie die Datenschutzerklaerung als Markdown im Repo.
  impressum: path.join(process.cwd(), "content", "impressum.md"),
  agb: path.join(process.cwd(), "content", "agb.md"),
} as const;
export type InhaltsSeite = keyof typeof DATEIEN;

export type LandingKopf = {
  /** Die grosse Zeile ganz oben. */
  titel: string;
  /** Ein bis zwei Saetze darunter. */
  untertitel: string;
  /** Beschriftung des Hauptknopfes. */
  knopf: string;
  /** Ziel des Hauptknopfes — dieselben Regeln wie fuer Links im Text. */
  knopfZiel: string;
  /** Beschriftung des zweiten, leiseren Knopfes. Leer = kein zweiter Knopf. */
  knopf2: string;
  knopf2Ziel: string;
  /** Fuer den Browser-Reiter und die Vorschaukarte. Leer = Untertitel. */
  beschreibung: string;
};

const LEERER_KOPF: LandingKopf = {
  titel: "",
  untertitel: "",
  knopf: "",
  knopfZiel: "",
  knopf2: "",
  knopf2Ziel: "",
  beschreibung: "",
};

const FELDER: Record<string, keyof LandingKopf> = {
  titel: "titel",
  untertitel: "untertitel",
  knopf: "knopf",
  knopf_ziel: "knopfZiel",
  knopf2: "knopf2",
  knopf2_ziel: "knopf2Ziel",
  beschreibung: "beschreibung",
};

/**
 * Trennt den Kopf vom Fliesstext.
 *
 * Der Kopf zaehlt nur, wenn die Datei mit einer Strichzeile BEGINNT. Sonst
 * waere jede Trennlinie mitten im Text ein Kopfanfang, und der halbe Artikel
 * verschwaende in Feldern, die es nicht gibt. Ohne Kopf ist der ganze Inhalt
 * Fliesstext — die Seite zeigt dann keine Knoepfe, statt zu scheitern.
 *
 * Unbekannte Feldnamen werden uebergangen (ein Tippfehler soll die Seite
 * nicht leeren), fehlende Felder bleiben leer.
 */
export function trenneKopf(roh: string): { kopf: LandingKopf; text: string } {
  const normiert = roh.replace(/\r\n?/g, "\n");
  const treffer = /^---\n([\s\S]*?)\n---\n?/.exec(normiert);
  if (!treffer) return { kopf: { ...LEERER_KOPF }, text: normiert.trim() };

  const kopf = { ...LEERER_KOPF };
  for (const zeile of treffer[1].split("\n")) {
    const feld = /^\s*([a-z0-9_]+)\s*:\s*(.*)$/i.exec(zeile);
    if (!feld) continue;
    const schluessel = FELDER[feld[1].trim().toLowerCase()];
    if (!schluessel) continue;
    // Anfuehrungszeichen sind erlaubt, aber nicht noetig — beides soll gehen,
    // ohne dass jemand die Regel kennen muss.
    kopf[schluessel] = feld[2].trim().replace(/^["'](.*)["']$/, "$1");
  }
  return { kopf, text: normiert.slice(treffer[0].length).trim() };
}

// Modul-Zustand mit Absicht: die Datei aendert sich nur durch einen Deploy,
// also ist sie fuer die Lebensdauer eines Prozesses unveraenderlich. Auf
// Vercel hat jede Invocation ihren eigenen Speicher — dieser Zwischenspeicher
// spart deshalb nichts ueber Anfragen HINWEG, sondern nur die wiederholte
// Lesearbeit innerhalb derselben Invocation (die Seite ruft landingSeite()
// zweimal: einmal fuer generateMetadata, einmal fuers Rendern). Er traegt
// keinen Athletenbezug und kann zwischen Nutzern nichts verwechseln.
const zwischenspeicher = new Map<InhaltsSeite, { kopf: LandingKopf; text: string }>();

/** Kopf und Fliesstext einer Inhaltsseite. Wirft, wenn die Datei fehlt. */
export function inhaltsSeite(name: InhaltsSeite): { kopf: LandingKopf; text: string } {
  let s = zwischenspeicher.get(name);
  if (!s) {
    s = trenneKopf(readFileSync(DATEIEN[name], "utf8"));
    zwischenspeicher.set(name, s);
  }
  return s;
}

/** Kopf und Fliesstext der Startseite. */
export function landingSeite(): { kopf: LandingKopf; text: string } {
  return inhaltsSeite("landing");
}
