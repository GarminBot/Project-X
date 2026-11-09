// Die Bilder der Marketing-Zentrale: Vorlagen, Bibliothek, signierte Adressen.
//
// ── NUR ECHTES MATERIAL ────────────────────────────────────────────────────
//
// Ein Bild entsteht aus einer festen Vorlage (Signalrot, Schibsted Grotesk)
// mit Text und — wenn gewuenscht — einem Bild aus der Bibliothek:
//   - Screenshots der App aus dem Demo-Konto (site/public/bilder, 28 Stueck,
//     hell und dunkel) — erfundene Daten, nie ein echter Athlet
//   - Fotos von Unsplash (site/public/fotos, Ort im Manifest) — in der
//     Schweiz aufgenommen, ausser einigen Kacheln der Sportarten
// Ein Bildgenerator ist bewusst NICHT dabei: keine KI-Menschen, keine
// erfundenen Ergebnisse, und damit auch keine Kennzeichnungspflicht nach
// Art. 50 AI Act.
//
// ── SIGNIERTE ADRESSEN ─────────────────────────────────────────────────────
//
// Instagram und Meta holen die Bilder selbst, ohne Anmeldung. Der Endpunkt
// (app/api/marketing/bild) ist deshalb oeffentlich — rendert aber nur, was
// diese Datei signiert hat. Ohne gueltige Signatur gibt es kein Bild, und
// niemand kann ueber unsere Adresse beliebige Texte im Sniixx-Design erzeugen.

import { createHmac, timingSafeEqual } from "node:crypto";
import { fotoStandText, keinFotoFreiText, type Gehalten } from "./fotoSperre";

export const VORLAGEN = ["titel", "zahl", "liste", "zitat", "screenshot", "foto"] as const;
export type Vorlage = (typeof VORLAGEN)[number];

export const VORLAGEN_TEXT: Record<Vorlage, string> = {
  titel: "Grosser Titel auf Papier, Unterzeile darunter, rote Kante links. Für Aussagen und Fragen.",
  zahl: "Eine grosse Zahl oder ein kurzes Wort (Titel) mit Erklärung (Text). Zahl in Tinte, nie rot.",
  liste: "Titel und bis zu 5 Punkte (Text, Punkte mit Zeilenumbruch getrennt). Für Tipps und Schritte.",
  zitat: "Satz auf dunklem Grund (Russ), helles Anführungszeichen. Für einen Gedanken, nie ein erfundenes Kundenzitat.",
  screenshot: "Titel oben, darunter ein echter App-Screenshot (bild = Screenshot-Name). Für Funktionen.",
  foto: "Schweizer Foto über die ganze Fläche mit dunklem Schleier, Titel und Text in Weiss (bild = Foto-Name).",
};

/** Die Screenshots der App (site/public/bilder/<name>-hell.webp bzw. -dunkel.webp). */
export const SCREENSHOTS = {
  "analyse-heute": "Analyse: Form und Erholung heute",
  "analyse-last": "Analyse: Trainingslast über Wochen",
  "chat-planaenderung": "Chat: der Coach ändert den Plan",
  "chat-zahl": "Chat: eine Zahl mit Quelle",
  "coach-chat": "Chat mit dem Coach",
  "dashboard-handy": "Dashboard auf dem Handy",
  "dashboard-zahlen": "Dashboard mit Kennzahlen",
  "einrichten-zeit": "Einrichtung: Zeit und feste Termine",
  "ernaehrung-heute": "Ernährung: Bedarf und Mahlzeiten heute",
  "kalender-freigaben": "Kalender: was der Coach sehen darf",
  "plan-saison": "Plan: die Saison bis zum Wettkampf",
  "plan-woche": "Plan: die Woche Tag für Tag",
  "profil-zyklus": "Profil: Zyklus (nur mit Einwilligung)",
  verbindungen: "Verbindungen: Uhr, Strava, Kalender",
} as const;

/**
 * Die Fotos der Website (site/public/fotos/<name>-<breite>.webp) — Bildtext und Ort stehen im
 * Manifest der Website. In der Schweiz aufgenommen, ausser einigen Sportarten-Fotos (seit dem
 * 20.10.2026): bei denen steht das Land hier dabei, damit keine Rolle einen Schweizer Ort behauptet.
 */
export const FOTOS = {
  hero: "Läufer auf einer Hängebrücke, Berner Oberland",
  schluss: "Tremola am Gotthardpass mit zwei Radfahrern",
  problem: "Jemand rennt am Bahnsteig in Zürich",
  "sport-laufsport": "Läuferin am Zugersee zwischen zwei gestutzten Bäumen",
  "sport-radsport": "Rennvelofahrer im roten Trikot vor einem verschneiten Gipfel (Grossglockner, Österreich)",
  "sport-mountainbike": "Mountainbiker auf dem Trail vom Jochpass zum Engstlensee",
  "sport-triathlon": "Schwimmstart eines Triathlons (Erlangen, Deutschland)",
  "sport-hyrox": "Ausfallschritte mit dem Sandsack im Wettkampf (Brisbane, Australien)",
  "sport-fitness": "Klimmzug von hinten, schwarzweiss (Albuquerque, USA)",
  "sport-fussball": "Zwei Fussballer im Sprint",
  "sport-langlauf": "Langläufer von oben neben der Loipe, schwarzweiss (Mount Van Hoevenberg, USA)",
  zuerich: "Radfahrer am Bürkliplatz, Zürich",
  funktionen: "Läufer am Thunersee bei Spiez",
  geraete: "Hand mit Sportuhr an einer Felskante",
  wissenschaft: "Hochspringer über der Latte in Beringen",
  ueber: "Hügel bei Hirzel im Morgennebel",
  panorama: "Mountainbiker am Balmeregghorn über dem Wolkenmeer",
} as const;

/** Breite, in der jedes Foto vorliegt (site/lib/fotos.ts: alle haben 800 oder mehr, die meisten 1400). */
const FOTO_BREITE: Record<string, number> = {
  "sport-laufsport": 1200,
  "sport-radsport": 800,
  "sport-mountainbike": 800,
  "sport-triathlon": 800,
  "sport-hyrox": 800,
  "sport-fitness": 800,
  "sport-fussball": 800,
  "sport-langlauf": 800,
  problem: 1400,
  zuerich: 1400,
  "hero-hoch": 900,
};

export function istScreenshot(name: unknown): name is keyof typeof SCREENSHOTS {
  return typeof name === "string" && name.replace(/-(hell|dunkel)$/, "") in SCREENSHOTS;
}
export function istFoto(name: unknown): name is keyof typeof FOTOS {
  return typeof name === "string" && name in FOTOS;
}

/** Die oeffentliche Adresse eines Bibliotheksbilds auf der Website. */
export function bibliothekUrl(vorlage: FolienArt, name: string, website = "https://sniixx.com"): string | null {
  if (vorlage === "screenshot" && istScreenshot(name)) {
    const variante = /-(hell|dunkel)$/.test(name) ? name : `${name}-hell`;
    return `${website}/bilder/${variante}.webp`;
  }
  if (vorlage === "foto" && istFoto(name)) return `${website}/fotos/${name}-${FOTO_BREITE[name] ?? 1400}.webp`;
  return null;
}

/**
 * "eigen": eine Folie, die eine Claude-Code-Routine selbst gestaltet und
 * hochgeladen hat (marketing_bilder, lib/marketing/arbeiter.ts). bild ist
 * dann die Bild-ID; titel und text muessen den Text tragen, der IM Bild
 * steht — nur diesen kann Marke & Recht lesen. Deshalb geht eine Aktion mit
 * eigener Folie nie ohne dein Ja hinaus (schlageVor).
 */
export const EIGEN = "eigen";
export type FolienArt = Vorlage | typeof EIGEN;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function istBildId(v: unknown): v is string {
  return typeof v === "string" && UUID.test(v);
}

export type Folie = { vorlage: FolienArt; titel: string; text?: string; bild?: string };
export type Format = "hoch" | "quadrat";

export const FORMATE: Record<Format, { breite: number; hoehe: number }> = {
  hoch: { breite: 1080, hoehe: 1350 },
  quadrat: { breite: 1080, hoehe: 1080 },
};

function schluessel(): string {
  const basis = process.env.MARKETING_BILD_SCHLUESSEL || process.env.ENCRYPTION_KEY;
  if (!basis) throw new Error("Weder MARKETING_BILD_SCHLUESSEL noch ENCRYPTION_KEY gesetzt — Bilder lassen sich nicht signieren");
  return createHmac("sha256", basis).update("sniixx-marketing-bild").digest("hex");
}

function kanon(f: Folie, format: Format): string {
  return JSON.stringify([f.vorlage, f.titel, f.text ?? "", f.bild ?? "", format]);
}

export function signiere(f: Folie, format: Format): string {
  return createHmac("sha256", schluessel()).update(kanon(f, format)).digest("base64url").slice(0, 32);
}

export function signaturGueltig(f: Folie, format: Format, sig: string | null | undefined): boolean {
  if (!sig) return false;
  const soll = Buffer.from(signiere(f, format));
  const ist = Buffer.from(sig);
  return soll.length === ist.length && timingSafeEqual(soll, ist);
}

/**
 * Die Adresse des gerenderten Bilds — oeffentlich, aber nur mit Signatur gueltig.
 *
 * jpeg: Instagram nimmt fuer image_url NUR JPEG an („JPEG is the only image
 * format supported“, developers.facebook.com/docs/instagram-platform/
 * content-publishing, geprueft 10.10.2026). next/og liefert PNG — bis zum
 * 10.10. haette deshalb jeder Instagram-Beitrag beim Veroeffentlichen
 * versagt. Die Kodierung steht ausserhalb der Signatur: derselbe Inhalt,
 * nur anders verpackt.
 */
export function bildUrl(appUrl: string, f: Folie, format: Format, opts: { jpeg?: boolean } = {}): string {
  const q = new URLSearchParams({ v: f.vorlage, t: f.titel, f: format });
  if (f.text) q.set("x", f.text);
  if (f.bild) q.set("b", f.bild);
  q.set("s", signiere(f, format));
  if (opts.jpeg) q.set("a", "jpg");
  return `${appUrl.replace(/\/+$/, "")}/api/marketing/bild?${q.toString()}`;
}

export function folieAusAdresse(q: URLSearchParams): { folie: Folie; format: Format } | null {
  const v = q.get("v");
  if (!v || !((VORLAGEN as readonly string[]).includes(v) || v === EIGEN)) return null;
  if (v === EIGEN && !istBildId(q.get("b"))) return null;
  const titel = (q.get("t") ?? "").slice(0, 80);
  if (!titel) return null;
  const format: Format = q.get("f") === "quadrat" ? "quadrat" : "hoch";
  const folie: Folie = { vorlage: v as FolienArt, titel, ...(q.get("x") ? { text: (q.get("x") ?? "").slice(0, 300) } : {}), ...(q.get("b") ? { bild: (q.get("b") ?? "").slice(0, 120) } : {}) };
  return { folie, format };
}

/**
 * Wer den Text einer eigenen Folie prueft — EIN Satz fuer den Start-Hinweis
 * der Routinen (arbeiter.ts) und die Vorlagenliste (vorlagenText). Der Code
 * liest nur titel/text; das Bild sieht Marke & Recht nur als Routine (die
 * zweite Meinung der App bekommt keine Bilder) — und immer der Inhaber.
 */
export const EIGENE_FOLIE_PRUEFUNG = "der Code prüft nur diese Felder; Marke & Recht (als Routine) und der Inhaber vergleichen sie Wort für Wort mit dem Bild.";

/**
 * Fuer die Rollen: was es gibt. Eigene Folien nur fuer Rollen, die ueber
 * Claude Code laufen — nur sie koennen hochladen. Diesen Rollen nennt die
 * Liste die fertigen Vorlagen nur noch als abgelehnt: der Inhaber hat am
 * 11.10.2026 genau diesen Stil zurueckgewiesen (kleine Schrift auf leerer
 * Flaeche, Screenshot mit Rand) und den Vollbild-Stil gewaehlt, und eine
 * Vorlage der App laeuft an render.mjs vorbei. Die Rollen mit Motor „app“
 * sehen die Liste unveraendert — sie koennen keine eigene Folie bauen.
 */
export function vorlagenText(mitEigenen = false, gehalten: Gehalten = new Map()): string {
  return [
    "## Bildvorlagen (Signalrot)",
    ...(mitEigenen
      ? [
          `- ${EIGEN}: deine selbst gestaltete Folie im Vollbild-Stil (hochgeladen, bild = Bild-ID) — für dich die einzige Vorlage. titel und text tragen GENAU den Text, der im Bild steht — ${EIGENE_FOLIE_PRUEFUNG} Instagram: Format hoch (1080×1350), Meta-Anzeige: quadrat (1080×1080).`,
          `- ${VORLAGEN.join(", ")}: die fertigen Vorlagen der App — ABGELEHNT, nicht verwenden. Der Inhaber hat diesen Stil am 11.10.2026 zurückgewiesen (kleine Schrift auf leerer Fläche, Screenshot mit Rand); gestalte jede Folie selbst (ANWEISUNG.md, „Design“).`,
        ]
      : VORLAGEN.map((v) => `- ${v}: ${VORLAGEN_TEXT[v]}`)),
    "",
    "## Screenshots (bild = Name, mit -dunkel für die dunkle Ansicht)",
    // Wer eigene Folien baut, bindet die Bilder selbst ein und braucht die
    // genaue Adresse — die Fotos liegen nicht alle in derselben Breite.
    ...Object.entries(SCREENSHOTS).map(([k, t]) => `- ${k}: ${t}${mitEigenen ? ` — ${bibliothekUrl("screenshot", k)}` : ""}`),
    "",
    "## Fotos der Website (bild = Name; steht kein Land in Klammern, ist es in der Schweiz aufgenommen)",
    "Jedes Foto steht nur in EINEM Beitrag, auf EINER Folie (Fynn, 09.11.2026) — ein schon verwendetes sperrt der Code.",
    ...Object.entries(FOTOS).map(([k, t]) => `- ${k}: ${t} — ${fotoStandText(k, gehalten)}${mitEigenen ? ` — ${bibliothekUrl("foto", k)}` : ""}`),
    keinFotoFreiText(gehalten),
  ].join("\n");
}
