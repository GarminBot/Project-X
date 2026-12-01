// Das gemeinsame Wissen der Firma — und die Saat, mit der es beginnt.
//
// Jede Rolle liest es vor jeder Arbeit (lib/marketing/prompt.ts). Deine
// Eintraege („du“) und Vorgaben stehen zuoberst und gelten vor allem anderen.
// Rollen schreiben nur Erkenntnisse, Experimente und Berichte — Marke,
// belegte Aussagen und Vorgaben aendert nur du.
//
// ── DIE SAAT ───────────────────────────────────────────────────────────────
//
// Beim ersten Lauf ist die Tabelle leer. Dann legt saeeWissen() an, was das
// Repo belegt: das Markenbuch (Signalrot, Ton), die Aussagen der Website
// (site/content — jede mit Abschnitt als Quelle), Zielgruppen und Konkurrenz
// als ANNAHMEN markiert, und deine Entscheidungen vom 09.10.2026. Zahlen, die
// sich aendern koennen (Sportarten, Preise), kommen aus dem Code.
//
// ── NACHFUEHREN (bereinigeWissen) ────────────────────────────────────────────
//
// Die Saat greift nur bei leerer Tabelle — in Produktion lagen deshalb am
// 13.10.2026 noch die Eintraege vom 09.10., die das Dokument als Verkaufsargument
// nannten ("Referenzdokument mit 81 nummerierten Regeln", "SEO aus dem
// Referenzdokument", "Regeln, die du nachlesen kannst"), dazu fuenf Notizen der
// Rollen mit Regel- und Abschnittsnummern. Seit die Trainingsgrundlagen intern
// sind (lib/internesWissen.ts), fuehrt jeder Takt nach: eine Notiz wird
// gefiltert und, wenn danach noch etwas darauf zeigt, abgeschaltet (aktiv =
// false, nicht geloescht — du siehst sie weiter).
//
// SAAT-EINTRAEGE FOLGEN DER SAAT IM CODE (Entscheid des Inhabers, 18.10.2026).
// Am 18.10. liefen Polar und WhatsApp laengst, die Website sagte es — und das
// Wissen der Rollen sagte weiter "Vorbereitet: Polar" und "kein WhatsApp in
// der Werbung", weil nur Eintraege mit Grundlagen-Verweis nachgefuehrt wurden.
// Jetzt bekommt jeder AKTIVE Eintrag mit von = "saat" den Text der aktuellen
// Saat, sobald er davon abweicht. Bearbeiten kann der Inhaber sie auf
// /admin/marketing nicht (nur ausblenden und eigene anlegen) — ein Saat-Text
// in der Datenbank ist also nie seiner. Ausgeblendete bleiben aus, eigene
// Eintraege ("du") und Notizen der Rollen fasst dieser Teil nie an.
// Wer einen Saat-Titel umbenennt, traegt den alten in FRUEHERE_TITEL ein —
// sonst bleibt der alte Eintrag mit altem Text stehen.

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketingWissen } from "@/db/schema";
import { SPORTS } from "../framework";
import { nenntGrundlagen, ohneDokumentVerweise } from "../internesWissen";
import { PREISLISTE } from "./preisliste";
import { WOERTLICH_AB } from "./grundlagenSchutz";
import { WORTWAHL_REGEL } from "./wortwahl";
import { namenMitStand } from "../geraeteStand";
import { aufzaehlung } from "../verbindungenKlartext";

export const WISSEN_ARTEN = ["vorgabe", "marke", "aussage", "zielgruppe", "konkurrenz", "erkenntnis", "experiment", "bericht", "auftrag", "kreativ"] as const;
export type WissenArt = (typeof WISSEN_ARTEN)[number];

export const WISSEN_NAMEN: Record<WissenArt, string> = {
  vorgabe: "Deine Vorgaben",
  marke: "Marke",
  aussage: "Belegte Aussagen",
  zielgruppe: "Zielgruppen",
  konkurrenz: "Konkurrenz",
  erkenntnis: "Erkenntnisse",
  experiment: "Experimente",
  bericht: "Berichte",
  auftrag: "Aufträge",
  kreativ: "Kreativ-Vorschläge",
};

type Saat = { art: WissenArt; titel: string; text: string; quelle: string };

export function saatEintraege(): Saat[] {
  const sportarten = SPORTS.map((s) => s.label).join(", ");
  const p = PREISLISTE;
  return [
    // ── Vorgaben (Entscheidungen vom 09.10.2026) ────────────────────────────
    { art: "vorgabe", titel: "Zielgrösse", text: "Gewinn aus Marketing maximieren, nicht den ROAS. Jede Kundengruppe zahlt ihre Werbekosten innert der eingestellten Frist zurück; entscheidend ist der nächste Franken.", quelle: "Entscheid 09.10.2026 (A1)" },
    { art: "vorgabe", titel: "Organisch zuerst", text: "Solange kein Abo gemessen ist: SEO mit eigenem Fachwissen, Instagram, Empfehlungen und Runclubs. Bezahlte Werbung nur als kleines, sauber gemessenes Experiment (Startbudget 100 CHF/Monat, sobald freigegeben).", quelle: "Entscheid 09.10.2026 (A2, A4)" },
    // Bewusst ohne die Woerter, die nenntGrundlagen sucht — sonst schaltete
    // bereinigeWissen genau diese Vorgabe ab.
    { art: "vorgabe", titel: INTERNE_GRUNDLAGEN_TITEL, text: `Die Trainingsgrundlagen von Sniixx sind intern. Nutze sie als Quelle, damit jede Fachaussage stimmt — aber nach aussen nennst du sie nie: weder als Dokument noch mit ihren Nummern oder ihrer Anzahl, und nie im Wortlaut (ab ${WOERTLICH_AB} Wörtern am Stück sperrt der Code). Erkläre in eigenen Worten, als Sportwissenschaft, die Sniixx in Code rechnet.`, quelle: "Entscheid des Inhabers 13.10.2026" },
    { art: "vorgabe", titel: "Region", text: "Werbung und Inhalte für die Deutschschweiz. Keine Kampagnen für Deutschland oder Österreich.", quelle: "Entscheid 09.10.2026 (A7)" },
    { art: "vorgabe", titel: "Keine erfundenen Menschen und Ergebnisse", text: "Keine KI-generierten Personen, keine erfundenen Kundenstimmen, keine erfundenen Vorher-nachher-Ergebnisse. Bilder sind echte App-Screenshots aus dem Demo-Konto oder lizenzierte Fotos der Website (Unsplash) — einen Aufnahmeort nur nennen, wenn er bei dem Foto steht.", quelle: "AUFTRAG-MARKETING-AGENTUR.md Abschnitt 11" },
    { art: "vorgabe", titel: "Keine Kaltakquise", text: "Keine Massen-Nachrichten an Fremde. Jede Nachricht an einen Menschen ist ein Entwurf, den der Inhaber selbst verschickt.", quelle: "AUFTRAG-MARKETING-AGENTUR.md Abschnitt 11" },
    { art: "vorgabe", titel: "Kapazität vor Wachstum", text: "Strava nimmt ohne Review nur eine begrenzte Zahl Athleten; das Modell-Gesamtbudget stoppt bei 100 % den Coach aller Athleten. Kein Wachstum, das die App lahmlegt — die Leitplanken prüfen das.", quelle: "CLAUDE.md, Release-Checkliste" },

    // ── Marke ───────────────────────────────────────────────────────────────
    { art: "marke", titel: "Name", text: "„Sniixx“ bzw. „Sniixx Coach“ für die App, „Sniixx Sync“ für die iOS-App. Nie anders geschrieben.", quelle: "CLAUDE.md, Einwilligung/Marke 24.09.2026" },
    { art: "marke", titel: "Ton", text: WORTWAHL_REGEL + " " + "Du-Form, Schweizer Schreibweise (ss statt ß), direkt, sachkundig, ruhig. Keine Superlative, keine Ausrufezeichen-Ketten, höchstens ein Emoji. Ehrlich, auch wo es weniger glänzt („Im Alltag getestet sind heute Laufen, Rad und Motocross“).", quelle: "site/content, Entscheid M6/M11" },
    { art: "marke", titel: "Farben und Schrift (Signalrot)", text: "Signalrot #D92B20 (Fläche, Knopf), Hellrot #FF5A4F (Rot auf dunklem Grund), Russ #1A0F0E (dunkler Grund), Tinte #1C1414 (Text), Papier #FAF7F6 (heller Grund). Eine Schrift: Schibsted Grotesk (800 Titel, 600 Knöpfe). Rot heisst nie „gut“ — positive Zahlen nicht rot.", quelle: "CLAUDE.md, Design Signalrot 25.09.2026" },
    // Titel und Untertitel der Startseite, wortgleich (tests/marketingSaatWebsite).
    { art: "marke", titel: "Kernsatz", text: "„Dein Coach denkt voraus. Du trainierst.“ Untertitel: Sniixx Coach plant dein Training bis zu zwei Wochen voraus, schickt die Einheiten auf Wunsch auf deine Garmin-Uhr und meldet sich morgens mit der Analyse deiner Nacht. Gesteuert wird alles per Telegram oder WhatsApp.", quelle: "site/content/start/hero.md" },

    // ── Belegte Aussagen (Website) ──────────────────────────────────────────
    { art: "aussage", titel: "Regeln im Code", text: "Hinter Sniixx steckt Sportwissenschaft (Periodisierung, Zonen, Tapering, Erholung, Ernährung), in Code gerechnet; das Sprachmodell formuliert, es erfindet nicht. Die Grundlagen selbst sind intern — keine Zahl, kein Dokument, keine Nummern.", quelle: "site/content/start/unterschiede.md, fakten.md" },
    { art: "aussage", titel: "Eine Zahl, eine Quelle", text: "App und Coach lesen dieselbe Zeile: was du im Chat fragst, stimmt mit dem überein, was die App zeigt.", quelle: "site/content/start/fakten.md" },
    { art: "aussage", titel: "Der Coach ändert den Plan", text: "Sagt man dem Coach, dass ein Match dazugekommen ist, trägt er es ein und passt die Woche an — danach steht es so in der App, nicht als Vorschlag im Chat. Dasselbe für Mahlzeiten, Gesundheitswerte, Termine, Einstellungen.", quelle: "site/content/start/unterschiede.md" },
    { art: "aussage", titel: "Trainingsplan", text: "Bis zu zwei Wochen im Voraus, Tag für Tag, mit Dauer, Typ und Ziel. Auf Wunsch als strukturiertes Training auf die Garmin-Uhr.", quelle: "site/content/start/funktionen.md" },
    { art: "aussage", titel: "Coach-Kanäle", text: "Im Browser, auf Telegram und auf WhatsApp, per Text, Sprachnachricht oder Foto. Er antwortet nicht nur, er handelt: Plan, Wettkämpfe, Mahlzeiten und Erinnerungen trägt er selbst ein.", quelle: "site/content/start/funktionen.md" },
    { art: "aussage", titel: "Morgennachricht", text: "Nach dem Aufwachen, nicht zu einer fixen Uhrzeit: wie die Nacht war, was heute ansteht, worauf zu achten ist.", quelle: "site/content/start/funktionen.md" },
    { art: "aussage", titel: "Ernährung", text: "Ein Foto vom Teller, ein Satz im Chat oder die Tagesbilanz aus Cronometer. Der Bedarf wird aus Grundumsatz und Training gerechnet, nicht geschätzt.", quelle: "site/content/start/funktionen.md" },
    { art: "aussage", titel: "Überlastung", text: "Erholungswerte gegen die eigene Norm, über mehrere Tage. Kippt etwas, wird die harte Einheit zurückgestuft, bevor man sie macht.", quelle: "site/content/start/funktionen.md" },
    // Aus lib/geraeteStand.ts — dieselbe Liste wie App und Website, und der
    // Takt fuehrt den Text nach, sobald sich dort eine Stufe aendert. Bis zum
    // 29.10.2026 stand hier eine Abschrift mit "Beta", "vorbereitet" und
    // "beantragt" (tests/marketingSaatWebsite).
    { art: "aussage", titel: "Geräte", text: `Verbinden lässt sich heute: ${aufzaehlung(namenMitStand("verfuegbar"))} (Apple Health über die Sync-App auf dem iPhone; Kalender: Apple, Google, Outlook und jedes ICS-Abo). Bald: ${aufzaehlung(namenMitStand("bald"))} — diese nur als „bald“ nennen, nie als verfügbar. Nur Geräte aus diesen zwei Listen nennen.`, quelle: "lib/geraeteStand.ts (dieselbe Liste wie App und Website)" },
    { art: "aussage", titel: "Sportarten", text: `${sportarten}. Für jede ist die Trainingslogik real. Mehrere Sportarten zugleich gehen ausdrücklich. Nie schreiben, eine Sportart sei noch nicht getestet oder erprobt (Entscheid des Inhabers, 13.11.2026).`, quelle: "lib/framework.ts SPORTS, site/content/start/sportarten.md" },
    { art: "aussage", titel: "Einrichtung", text: "Zehn Schritte, etwa fünf Minuten; der erste Abgleich holt die letzten Wochen.", quelle: "site/content/start/schritte.md" },
    { art: "aussage", titel: "Daten", text: "Die Datenbank steht in Zürich. Zugangsdaten liegen verschlüsselt, Export und Löschung macht man selbst. Ehrlich: Trainings- und Gesundheitsdaten gehen an ein Sprachmodell eines Drittanbieters. NICHT sagen: „Deine Daten bleiben in Zürich“.", quelle: "site/content/start/daten.md, Launch-Video 28.09.2026" },
    { art: "aussage", titel: "Keine Medizin", text: "Sniixx stellt keine Diagnosen und ersetzt keine Ärztin und keinen Arzt.", quelle: "site/content/start/daten.md" },
    { art: "aussage", titel: "Probezeit", text: `${p.probezeitTage} Tage kostenlos, ohne Karte, ab Abschluss der Einrichtung. Mit einer Einladung ${p.probezeitTage + p.bonusTage} Tage.`, quelle: "lib/probezeit.ts, lib/empfehlungen.ts" },

    // ── Zielgruppen (Annahmen — der Analyst ersetzt sie durch Messungen) ────
    { art: "zielgruppe", titel: "Läuferin/Läufer mit Wettkampfziel", text: "Halbmarathon oder Marathon in der Schweiz (Zürich, Luzern, Lausanne, Jungfrau), Garmin am Handgelenk, Job und Familie. Will einen Plan, der Termine und schlechte Nächte einrechnet. Einwand: „Ich habe doch Garmin Coach gratis.“ Antwort: der Plan rechnet täglich nach und kennt den Kalender.", quelle: "Saat (Annahme)" },
    { art: "zielgruppe", titel: "Hyrox", text: "Hybrid aus Laufen und Kraft, schnell wachsende Szene in der Schweiz. Will Lauf- und Krafteinheiten in EINEM Plan. Einwand: „Ist das nicht nur für Läufer?“ Antwort: Hyrox ist eine der Sportarten mit eigener Logik.", quelle: "Saat (Annahme)" },
    { art: "zielgruppe", titel: "Triathlon (Amateur)", text: "Drei Sportarten, wenig Zeit, viele Termine. Will Belastung über alle drei Sportarten steuern. Einwand: Preis gegenüber einem menschlichen Trainer — Antwort ist der Preis selbst, nicht ein Vergleich.", quelle: "Saat (Annahme)" },
    { art: "zielgruppe", titel: "Rad und Mountainbike", text: "Ausfahrten am Wochenende, Höhenmeter, Wetter. Will wissen, wann hart und wann locker.", quelle: "Saat (Annahme)" },
    { art: "zielgruppe", titel: "Mannschaftssport plus Ausdauer", text: "Fussball im Verein und Laufen daneben. Will, dass Matchtage und Trainings im Plan zählen.", quelle: "Saat (Annahme)" },

    // ── Konkurrenz (nie in Werbung nennen — keine Vergleiche ohne Beleg) ───
    { art: "konkurrenz", titel: "Überblick", text: "2PEAK (adaptive Trainingspläne aus der Schweiz), Runna (Lauf-App mit Plänen), TrainingPeaks (Plattform, oft mit menschlichem Trainer), Garmin Coach (kostenlose Pläne in Garmin Connect), Athletica, Humango. Nur zur Einordnung — in keinem Text nennen oder vergleichen (UWG).", quelle: "Saat (Annahme, nicht geprüft)" },
  ];
}

/** Saat-Eintraege, die frueher anders hiessen — damit der alte Eintrag seinen neuen Text findet. */
const FRUEHERE_TITEL: Record<string, string> = { "Regeln als Dokument": "Regeln im Code" };

/** Die Vorgabe vom 13.10.2026 — in Produktion nachgetragen, weil die Saat dort nicht mehr greift. */
export const INTERNE_GRUNDLAGEN_TITEL = "Interne Trainingsgrundlagen";

/**
 * Fuehrt das Wissen nach (siehe Kopf): aktive Saat-Eintraege auf die Saat im
 * Code, alles andere, wo es die internen Trainingsgrundlagen nennt. Gibt die
 * Zahl geaenderter Eintraege zurueck. Laeuft in jedem Takt; ohne Fund ist es
 * eine Leseabfrage.
 */
export async function bereinigeWissen(): Promise<number> {
  const saat = new Map(saatEintraege().map((e) => [e.titel, e]));
  let geaendert = 0;
  // Die Vorgabe genau einmal nachtragen — auch nicht wieder, wenn du sie
  // abgeschaltet hast (gesucht wird ohne Blick auf aktiv).
  const [vorhanden] = await db.select({ id: marketingWissen.id }).from(marketingWissen).where(eq(marketingWissen.titel, INTERNE_GRUNDLAGEN_TITEL)).limit(1);
  const vorgabe = saat.get(INTERNE_GRUNDLAGEN_TITEL);
  if (!vorhanden && vorgabe) {
    await db.insert(marketingWissen).values({ ...vorgabe, von: "saat" });
    geaendert++;
  }
  const zeilen = await db.select().from(marketingWissen).where(eq(marketingWissen.aktiv, true));
  for (const z of zeilen) {
    const neu = z.von === "saat" ? saat.get(FRUEHERE_TITEL[z.titel] ?? z.titel) : undefined;
    // Ein Saat-Eintrag folgt der Saat — nur der Text der Saat zaehlt, nicht ob
    // er die Grundlagen nennt. Bleibt er gleich, kostet er keinen Schreibzugriff.
    if (neu && !nenntGrundlagen(neu.titel) && !nenntGrundlagen(neu.text)) {
      if (z.titel === neu.titel && z.text === neu.text && z.art === neu.art && z.quelle === neu.quelle) continue;
      await db
        .update(marketingWissen)
        .set({ art: neu.art, titel: neu.titel, text: neu.text, quelle: neu.quelle, updatedAt: new Date() })
        .where(eq(marketingWissen.id, z.id));
      geaendert++;
      continue;
    }
    if (!nenntGrundlagen(z.titel) && !nenntGrundlagen(z.text)) continue;
    const titel = neu?.titel ?? ohneDokumentVerweise(z.titel, { streng: true });
    const text = neu?.text ?? ohneDokumentVerweise(z.text, { streng: true });
    const bleibt = !nenntGrundlagen(titel) && !nenntGrundlagen(text);
    await db
      .update(marketingWissen)
      .set(bleibt ? { titel, text, updatedAt: new Date() } : { aktiv: false, updatedAt: new Date() })
      .where(eq(marketingWissen.id, z.id));
    geaendert++;
  }
  return geaendert;
}

/** Legt die Saat an, wenn die Tabelle leer ist. Gibt die Zahl neuer Eintraege zurueck. */
export async function saeeWissen(): Promise<number> {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(marketingWissen);
  if (n > 0) return 0;
  const zeilen = saatEintraege().map((s) => ({ ...s, von: "saat" }));
  await db.insert(marketingWissen).values(zeilen);
  return zeilen.length;
}

export type WissenZeile = typeof marketingWissen.$inferSelect;

export async function ladeWissen(arten?: WissenArt[], nurAktiv = true): Promise<WissenZeile[]> {
  return db
    .select()
    .from(marketingWissen)
    .where(and(arten ? inArray(marketingWissen.art, arten) : undefined, nurAktiv ? eq(marketingWissen.aktiv, true) : undefined))
    .orderBy(asc(marketingWissen.art), desc(marketingWissen.updatedAt));
}

export async function neuesWissen(w: { art: WissenArt; titel: string; text: string; quelle?: string | null; daten?: unknown; von: string }): Promise<string> {
  const [r] = await db
    .insert(marketingWissen)
    .values({
      art: w.art,
      titel: w.titel.trim().slice(0, 160),
      text: w.text.trim().slice(0, 8000),
      quelle: w.quelle?.trim().slice(0, 300) || null,
      daten: (w.daten ?? null) as never,
      von: w.von,
    })
    .returning({ id: marketingWissen.id });
  return r.id;
}
