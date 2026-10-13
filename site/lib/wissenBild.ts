/**
 * Die Bilder eines Wissensartikels — die EINE Regel fuer die Artikelseite
 * und die Uebersicht /wissen.
 *
 * Seit dem 13.10.2026 hat jeder Artikel ein Foto. Die ersten zwei standen
 * live ohne Bild und als schmale Spalte am linken Rand („das darf nicht
 * passieren“). Deshalb:
 *
 * - `bild` im Kopf nennt ein Foto aus public/fotos (Name wie in lib/fotos.ts).
 *   Fehlt es oder ist es unbekannt, waehlt `artikelFoto` nach dem Thema
 *   (Suchbegriff, Titel, Adresse) — und ohne Treffer den Hero. Ein Artikel
 *   ohne Bild ist damit nicht moeglich, auch nicht mit einem Tippfehler im Kopf.
 * - `appBild` (freiwillig) nennt eine App-Ansicht aus public/bilder, ohne
 *   -hell/-dunkel. Sie steht nach dem ersten Absatz.
 *
 * Die Marketing-Zentrale waehlt aus derselben Liste
 * (web/lib/marketing/artikelBilder.ts); web/tests/marketingWissenBilder.test.mjs
 * haelt beide Listen und die Dateien gleich.
 *
 * Nur Typ-Importe: die Datei laeuft so auch unter node --test ohne Bundler.
 */
import type { BildName } from "./bilder";
import type { FotoName } from "./fotos";

/**
 * Jedes Foto der Website ausser `hero-hoch` — das ist kein eigenes Motiv,
 * sondern der Hero im Hochformat fuer schmale Bildschirme.
 */
export const ARTIKEL_FOTOS = [
  "hero",
  "funktionen",
  "geraete",
  "wissenschaft",
  "ueber",
  "panorama",
  "schluss",
  "zuerich",
  "problem",
  "sport-laufsport",
  "sport-radsport",
  "sport-mountainbike",
  "sport-triathlon",
  "sport-hyrox",
  "sport-fitness",
  "sport-fussball",
  "sport-motocross",
  "sport-langlauf",
] as const satisfies readonly FotoName[];

export type ArtikelFoto = (typeof ARTIKEL_FOTOS)[number];

/**
 * Die App-Ansichten, die ein Artikel zeigen kann, mit ihrem Bildtext. Ohne
 * `chat-zahl` und `dashboard-zahlen`: die zwei sind ein Paar (dieselbe Zahl
 * im Dashboard und im Chat), und ihr Bildtext nennt die Kilometer aus der
 * Saat (components/DieselbeZahl.tsx) — allein und mit getipptem Text waeren
 * sie genau der Fehler, den der Test dort faengt.
 */
export const ARTIKEL_APP_BILDER = {
  "plan-saison":
    "Die Saison auf dem Trainingsplan: Phase, Zielwettkampf in 68 Tagen, ein Zeitstrahl mit Turnier, Vereinslauf, Trainingslager und dem Taper vor dem Halbmarathon, darunter die laufende Woche",
  "plan-woche":
    "Zwei Wochen als Band: je Tag ein Block, so hoch wie die Einheit lang ist und so kräftig, wie sie hart ist — Grundlage, Schwelle, Intervalle, Kraft, dazu Ruhetage und vereinbarte Termine",
  "analyse-heute":
    "Drei Urteile aus den Daten: Abweichung von der eigenen Norm, Verletzungsrisiko und Belastungs-Balance aus Load Ratio und Rampe, darunter Schwellenpuls und Schwellenpace, aus denen die Zonen folgen",
  "analyse-last": "Die Trainingslast über Wochen: Fitness, Ermüdung und Form als Linien über den Tageslasten, mit Legende",
  "coach-chat":
    "Der Chat: das Turnier am Samstag wird eingetragen, die Radtour verschoben, danach die Frage nach dem Tempo beim Longrun und die Antwort mit dem Schnitt der letzten acht Wochen",
  "chat-planaenderung":
    "Ein Chat-Ausschnitt: das Turnier am Samstag ist dazugekommen, der Coach trägt es ein, legt die Radtour auf Freitag und kürzt den Longrun am Sonntag",
  "dashboard-handy":
    "Das Dashboard auf dem Handy: die Schlagzeile des Tages, die Bereitschaft von der Uhr und der Tag als Achse mit Nacht, Morgenlauf und belegten Stunden",
  "ernaehrung-heute": "Heute erfasst: 1'460 Kalorien aus drei Mahlzeiten, mit Kohlenhydraten, Protein und Fett je Eintrag",
  "einrichten-zeit": "Schritt 6 von 10 der Einrichtung: Wochenbudget in Stunden und die festen Tage — Montag Ruhetag, Dienstag Lauftreff um 19:00",
  verbindungen: "Die Seite Verbindungen: Strava und Garmin Connect mit dem Zeitpunkt der letzten Daten",
  "kalender-freigaben":
    "Ein Kalender-Abo mit vier Schaltern: der Coach darf ihn sehen, Titel und Ort mitschicken, als Wettkampfkalender einstufen, Trainings hineinschreiben",
  "profil-zyklus":
    "Die Einstellung auf der Profilseite: Zyklusdaten einbeziehen, mit dem Hinweis, was damit nicht gemacht wird und dass ein Widerruf die Daten löscht",
} as const satisfies Partial<Record<BildName, string>>;

export type ArtikelAppBild = keyof typeof ARTIKEL_APP_BILDER;

/**
 * Das Thema, wenn `bild` fehlt. Die Reihenfolge zaehlt: Langlauf vor Lauf,
 * Triathlon vor Rad und Lauf. Ein Wortanfang ist hier „kein Buchstabe davor“
 * statt \b, weil \b neben Umlauten eine Grenze sieht — und „rad“ soll in
 * „Grad“ oder „gerade“ nicht treffen.
 */
const VOR = "(?:^|[^a-zäöüß])";
const THEMEN: readonly (readonly [RegExp, ArtikelFoto])[] = [
  [/langlauf|skating|loipe/, "sport-langlauf"],
  [/triathlon|ironman/, "sport-triathlon"],
  [/hyrox/, "sport-hyrox"],
  [new RegExp(`mountainbike|${VOR}mtb|${VOR}bike`), "sport-mountainbike"],
  [new RegExp(`motocross|${VOR}mx(?![a-zäöüß])`), "sport-motocross"],
  [/fussball|fußball/, "sport-fussball"],
  [new RegExp(`${VOR}rad|rennrad|velo|${VOR}ftp(?![a-zäöüß])`), "sport-radsport"],
  [/kraft|fitness/, "sport-fitness"],
  [/lauf|läuf|marathon|jogg|zonen/, "sport-laufsport"],
];

/** Das Foto eines Artikels: das genannte, sonst nach dem Thema, sonst der Hero. Nie keines. */
export function artikelFoto(a: { bild?: string; suchbegriff?: string; titel?: string; slug?: string }): ArtikelFoto {
  const genannt = (a.bild ?? "").trim();
  if ((ARTIKEL_FOTOS as readonly string[]).includes(genannt)) return genannt as ArtikelFoto;
  const text = [a.suchbegriff, a.titel, a.slug?.replace(/-/g, " ")].filter(Boolean).join(" ").toLowerCase();
  for (const [muster, foto] of THEMEN) if (muster.test(text)) return foto;
  return "hero";
}

/** Die App-Ansicht eines Artikels samt Bildtext — oder keine, wenn der Kopf keine (bekannte) nennt. */
export function artikelAppBild(name: string | undefined): { name: ArtikelAppBild; alt: string } | null {
  const n = (name ?? "").trim().replace(/-(hell|dunkel)(\.webp)?$/, "");
  if (!Object.hasOwn(ARTIKEL_APP_BILDER, n)) return null;
  return { name: n as ArtikelAppBild, alt: ARTIKEL_APP_BILDER[n as ArtikelAppBild] };
}
