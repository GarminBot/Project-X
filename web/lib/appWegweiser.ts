// Wo was in der App steht — EINE Liste, aus der der Coach antwortet.
//
// ── WARUM ES DAS GIBT ──────────────────────────────────────────────────────
//
// 13.11.2026, Fynn: „hab heute gefragt, wo ich mit ihm whatsapp verbinden kann
// dann hat er immernoch gesagt auf /verbindungen das ist ja falsch.“ Die
// Antwort im Chat lautete „Über /verbindungen — dort kannst du WhatsApp neben
// Telegram als Kanal verbinden“. Telegram und WhatsApp stehen seit dem
// 15.09.2026 im Coach-Chat (components/coach/CoachEinstellungen.tsx), nicht
// mehr bei den Geräten.
//
// Der Coach hatte keine Karte der App. Der einzige Ortshinweis in seinem
// Kontext war „verweis auf /verbindungen“ für Geräte — also schloss er von
// dort auf alles, was nach „verbinden“ klingt. Jede Seite, die umzieht, hätte
// denselben Fehler erzeugt.
//
// ── WAS HIER GILT ──────────────────────────────────────────────────────────
//
// - Die Punkte kommen aus lib/appMenue.ts, derselben Liste, die die Leiste
//   und die Liste hinter «Mehr» zeichnen. Ein Menü oben rechts gibt es seit
//   dem 02.12.2026 nicht mehr: vier Seiten stehen in der Leiste, rechts
//   daneben der Knopf «Mehr», der eine Liste mit allem anderen öffnet — so
//   nennt der Coach auch den Weg (wegZu: «Mehr» → «Verbindungen»).
// - Jede `beschriftung` und jeder `knopf` steht genau so auf dem Bildschirm.
//   tests/appWegweiser.test.mjs sucht jede davon in den Dateien, die die
//   Seite zeichnen. Zieht ein Abschnitt um oder heisst er anders, wird der
//   Test rot, bevor der Coach etwas Falsches sagt.
// - `werkzeug` heisst: das stellt der Coach auf Wunsch selbst um. Der Test
//   prüft, dass es das Werkzeug gibt.
// - Nur, was jeder Athlet sieht. Admin-Seiten und Runclubs (nur Betreiber,
//   lib/runclubSichtbarkeit.ts) gehören nicht in einen Prompt, den alle teilen.
//
// Der Text steht im gemeinsamen, gecachten System-Block (lib/coach.ts,
// coachSystemBlocks). Was für EINEN Athleten gilt — ob Telegram oder WhatsApp
// schon verknüpft ist, ob er WhatsApp überhaupt sieht —, steht im Kontext
// unter „## Verbundene Apps“ (messengerZeile unten).
//
// Ohne Imports ausser der Liste aus lib/appMenue.ts: der Test lädt die Datei direkt.

import { APP_MENUE, LEISTE, MEHR } from "./appMenue";

export type WegweiserOrt = {
  /** Abschnitt, Reiter oder Feld — genau so beschriftet wie auf dem Bildschirm. */
  beschriftung: string;
  /** Knöpfe oder Unterabschnitte darin, ebenfalls wörtlich. */
  knoepfe?: string[];
  /** Was er dort tut, wenn die Beschriftung es nicht schon sagt. */
  was?: string;
  /** Das Werkzeug, mit dem der Coach es ihm selbst umstellt. */
  werkzeug?: string;
};

export type WegweiserSeite = {
  /** Pfad der Seite — muss in lib/appMenue.ts stehen (Leiste oder Liste hinter «Mehr»). */
  pfad: string;
  /** Wofür die Seite da ist, ein paar Worte. */
  kurz: string;
  /** Wo auf der Seite die Orte stehen, wenn das nicht von selbst klar ist. */
  lage?: string;
  orte: WegweiserOrt[];
  /** Was man hier vermuten würde, aber woanders steht. */
  nicht?: string;
};

export const WEGWEISER: readonly WegweiserSeite[] = [
  {
    pfad: "/",
    kurz: "der Tag auf einen Blick",
    lage: "eine Einheit antippen zeigt ihre Kennzahlen",
    orte: [],
  },
  {
    pfad: "/plan",
    kurz: "Plan und Wettkämpfe",
    orte: [
      {
        beschriftung: "Dein Plan",
        knoepfe: ["Mit dem Coach abgleichen", "Zurück zum Standardplan"],
        was: "eine Einheit antippen zeigt ihren Aufbau",
      },
      {
        beschriftung: "Jetzt auf die Uhr pushen",
        was: "an der Einheit, nur mit Garmin; liegt sie schon drauf: «Von der Uhr entfernen»",
        werkzeug: "push_workout_to_watch",
      },
      {
        beschriftung: "Wettkämpfe und Trainingslager",
        knoepfe: ["Termin eintragen", "Absagen", "Entfernen"],
        werkzeug: "manage_races",
      },
      { beschriftung: "Streckendatei (GPX) hinterlegen", was: "am einzelnen Wettkampf" },
      {
        beschriftung: "Deine feste Struktur",
        knoepfe: ["Struktur aufheben"],
        was: "nur sichtbar, wenn ihr eine vereinbart habt",
        werkzeug: "update_athlete_settings",
      },
    ],
  },
  {
    pfad: "/coach",
    kurz: "der Chat mit dir",
    lage: "die Einstellungen stehen am Computer rechts neben dem Chat, auf dem Handy unter dem Chat (nach unten scrollen)",
    orte: [
      {
        beschriftung: "Telegram und WhatsApp",
        knoepfe: ["Telegram verknüpfen", "WhatsApp verknüpfen"],
        // Wie der Abschnitt bei IHM heisst, steht in seiner Messenger-Zeile
        // (messengerZeile). Ein allgemeiner Satz „ohne WhatsApp heisst er nur
        // «Telegram»“ hier liess das Modell in der Probe vom 13.11.2026 auch
        // einem Admin mit WhatsApp-Knopf sagen, bei ihm heisse er nur «Telegram».
        was: "danach «In Telegram öffnen» bzw. «In WhatsApp öffnen» und die vorbereitete Nachricht abschicken, der Code gilt 15 Minuten; verknüpfen kann nur er; ist einer verknüpft, steht dort «Trennen»",
      },
      { beschriftung: "Wer dich begleitet", was: "dein Charakter", werkzeug: "update_athlete_settings" },
      { beschriftung: "Wie ausführlich", werkzeug: "update_athlete_settings" },
      { beschriftung: "Anweisungen an den Coach", werkzeug: "update_athlete_settings" },
      {
        beschriftung: "Wann er sich meldet",
        knoepfe: ["Morgennachricht schicken", "frühestens ab"],
        werkzeug: "update_athlete_settings",
      },
      { beschriftung: "Essen und Trinken", was: "ob du Essen und Trinken von dir aus ansprichst", werkzeug: "update_athlete_settings" },
    ],
  },
  {
    pfad: "/analytics",
    kurz: "Auswertungen in Reitern",
    orte: [
      {
        beschriftung: "Intensität",
        knoepfe: ["Schwellen und Zonen"],
        was: "FTP, Schwellenpuls, Schwellenpace, Stryd-CP, eigene Zonengrenzen",
        werkzeug: "update_performance_settings",
      },
      { beschriftung: "Leistung", knoepfe: ["Dein Ziel"], was: "Standort und Stufen" },
    ],
  },
  {
    pfad: "/profil",
    kurz: "Stammdaten und Konto",
    orte: [
      { beschriftung: "Dein Sport", was: "Hauptsportart, Hybrid, Level", werkzeug: "update_athlete_settings" },
      {
        beschriftung: "Dein Rahmen",
        was: "Saisonziel, Wochenbudget, Wohnort, Zeitzone, Trainingsjahre, Rahmenbedingungen, Vorlieben, Geburtsdatum, Grösse, Geschlecht",
        werkzeug: "update_athlete_settings",
      },
      { beschriftung: "Wie hart du trainieren willst", werkzeug: "update_athlete_settings" },
      { beschriftung: "Was er über dich weiss", knoepfe: ["Etwas ergänzen"], was: "dein Gedächtnis, Einträge löschen, PDF hochladen", werkzeug: "manage_memory" },
      { beschriftung: "Zyklusdaten", was: "seine Zustimmung, nur er" },
      { beschriftung: "Konto", knoepfe: ["Passwort ändern", "Andere Geräte abmelden", "Daten herunterladen", "Konto löschen"] },
      { beschriftung: "Zweiter Faktor" },
      { beschriftung: "Sniixx als App", was: "installieren" },
      // Bis zum 02.12.2026 im Menü der Kopfzeile.
      { beschriftung: "Darstellung", was: "hell oder dunkel" },
      { beschriftung: "Neu anfangen", was: "löscht Ziel, Gedächtnis und Chatverlauf" },
    ],
  },
  {
    pfad: "/freunde",
    kurz: "Trainingspartner",
    orte: [
      { beschriftung: "Noch jemanden einladen", knoepfe: ["Link erneuern"], was: "beim ersten Mal heisst der Abschnitt «So geht es los»" },
      { beschriftung: "Wann könntest du?" },
      { beschriftung: "Verabredungen", was: "abmachen und absagen tut nur er" },
    ],
  },
  {
    pfad: "/ernaehrung",
    kurz: "Essen",
    orte: [
      { beschriftung: "Erfassen", was: "Mahlzeit per Foto", werkzeug: "log_meal" },
      {
        beschriftung: "Wochenplan",
        knoepfe: ["Was du isst und wann der Plan kommt"],
        was: "Ernährungsform, Allergien, Budget, Kochzeit, Kochweise, Personen, Versandtag",
        werkzeug: "manage_meal_plan",
      },
      { beschriftung: "Dein Bedarf", werkzeug: "manage_nutrition_targets" },
    ],
  },
  {
    pfad: "/verbindungen",
    kurz: "NUR Geräte und Daten-Apps: Uhr, Strava, Apple Health über die Sync-App, Kalender",
    orte: [
      { beschriftung: "Weitere Geräte und Apps", was: "verbinden" },
      {
        // Seit dem 06.12.2026 ist die Liste zugleich die Reihenfolge der
        // Quellen; den Abschnitt «Welche Quelle gilt» gibt es nicht mehr.
        // Knapp, weil der Wegweiser mit jeder Nachricht mitgeht (Grenze im Test).
        beschriftung: "Verbunden",
        knoepfe: ["Jetzt abrufen", "Trennen"],
        was: "die obere Quelle gilt, Pfeile sortieren um",
        werkzeug: "update_athlete_settings",
      },
      { beschriftung: "Trainings automatisch auf die Uhr", was: "bei Garmin", werkzeug: "update_athlete_settings" },
      { beschriftung: "Nach dem Training in die Strava-Beschreibung", was: "bei Strava", werkzeug: "edit_strava_description" },
      {
        // In der Probe vom 13.11.2026 hielt das Modell «Trainings hierhin
        // schreiben» für die Lese-Freigabe — deshalb jeder Schalter mit Namen.
        beschriftung: "Kalender",
        knoepfe: ["Der Coach darf diesen Kalender sehen", "Auch Titel und Ort mitschicken", "Trainings hierhin schreiben"],
        was: "je Kalender: sehen, Titel, und wohin die Trainings geschrieben werden; das Schreibziel wählt nur er",
        werkzeug: "update_athlete_settings",
      },
    ],
    nicht: "Telegram und WhatsApp stehen NICHT hier, sondern unter «Coach»",
  },
  {
    pfad: "/ki",
    kurz: "Sniixx in Claude, ChatGPT und anderen KI-Apps (MCP)",
    orte: [
      { beschriftung: "Deine Adresse", knoepfe: ["Kopieren"] },
      { beschriftung: "So verbindest du", was: "je App" },
      { beschriftung: "Verbundene Apps", knoepfe: ["Trennen"] },
      { beschriftung: "Abo", was: "MCP-Abo, im Coach-Abo inbegriffen" },
    ],
    nicht: "Geräte stehen unter «Verbindungen»",
  },
  {
    pfad: "/abo",
    kurz: "Bezahlen, nur er",
    orte: [
      { beschriftung: "Dein Stand" },
      { beschriftung: "Abo abschliessen" },
      { beschriftung: "Abo verwalten", was: "kündigen, Zahlungsmittel, Rechnungen — im Kundenportal von Stripe" },
      { beschriftung: "Pause", was: "Abo pausieren" },
      { beschriftung: "Freunde einladen", was: "Einladungslink: wer damit ein Abo abschliesst, bekommt nach der ersten Zahlung Tage gratis dazu" },
    ],
  },
  {
    pfad: "/tools",
    kurz: "Rechner für seine Sportart, mit seinen Werten vorbelegt",
    orte: [],
  },
];

/** In der Liste hinter «Mehr» selbst, unter den Seiten (components/MehrMenue.tsx). */
export const MEHR_ZUSATZ: readonly WegweiserOrt[] = [{ beschriftung: "Abmelden" }];

/** Der Name eines Punkts zu einem Pfad, genau wie in Leiste und Liste. */
export function menuepunkt(pfad: string): string {
  const eintrag = APP_MENUE.find((m) => m.href === pfad);
  if (!eintrag) throw new Error(`appWegweiser: ${pfad} steht nicht in lib/appMenue.ts`);
  return eintrag.label;
}

/**
 * Der Weg zu einem Punkt, so wie er ihn sieht: «Coach» für eine Seite der
 * Leiste, «Mehr» → «Verbindungen» für einen Eintrag der Liste dahinter.
 */
export function wegZu(pfad: string): string {
  const eintrag = APP_MENUE.find((m) => m.href === pfad);
  if (!eintrag) throw new Error(`appWegweiser: ${pfad} steht nicht in lib/appMenue.ts`);
  return eintrag.ort === "leiste" ? `«${eintrag.label}»` : `«${MEHR}» → «${eintrag.label}»`;
}

function ortText(o: WegweiserOrt): string {
  const knoepfe = o.knoepfe?.length ? ` → ${o.knoepfe.map((k) => `«${k}»`).join(", ")}` : "";
  const was = o.was ? ` (${o.was})` : "";
  const werkzeug = o.werkzeug ? ` [${o.werkzeug}]` : "";
  return `«${o.beschriftung}»${knoepfe}${was}${werkzeug}`;
}

/**
 * Der Abschnitt für den System-Prompt. Kurz gehalten: er geht mit jeder
 * Nachricht mit (gecacht, aber nicht gratis).
 */
export function wegweiserText(): string {
  const zeilen = [
    "## Wo was in der App steht",
    "",
    `Fragt er, wo er etwas findet oder einstellt, nimm den Weg aus dieser Liste — nie geraten. Sagte eine frühere Antwort von dir etwas anderes, war sie falsch: sag ihm das. Nenn den Weg so, wie er ihn sieht: Punkt → Abschnitt oder Knopf, die Namen in «» genau wie beschriftet. Ein Menü oben rechts gibt es nicht mehr: ${LEISTE.map((m) => `«${m.label}»`).join(", ")} stehen in der Leiste (Handy unten, sonst oben), daneben «${MEHR}» mit allem anderen. Schreib ihm nie einen Pfad wie /coach oder /verbindungen — er sieht nur diese Namen. Steht ein [Werkzeug] dabei, stellst du es ihm auf Wunsch auch selbst um — biete das an. Ohne [Werkzeug] kann nur er es tun: biete dann nicht an, es selbst zu erledigen. Was hier nicht steht, weisst du nicht sicher; sag das, statt eine Seite zu nennen.`,
  ];
  for (const s of WEGWEISER) {
    const teile = [`- ${wegZu(s.pfad)}: ${s.kurz}.`];
    if (s.lage) teile.push(`${s.lage[0].toUpperCase()}${s.lage.slice(1)}.`);
    if (s.orte.length) teile.push(`${s.orte.map(ortText).join("; ")}.`);
    if (s.nicht) teile.push(`${s.nicht}.`);
    zeilen.push(teile.join(" "));
  }
  zeilen.push(`- «${MEHR}» → ${MEHR_ZUSATZ.map(ortText).join(", ")}.`);
  return zeilen.join("\n");
}

/**
 * Die Messenger dieses Athleten — für den Block „## Verbundene Apps“.
 *
 * WARUM JE ATHLET: der Wegweiser oben ist für alle derselbe, aber ob WhatsApp
 * sich verknüpfen lässt, hängt an der Einrichtung und der Rolle
 * (lib/messengerKanaele.ts). Ohne Freigabe zeigt der Coach-Chat den Knopf gar
 * nicht, und der Abschnitt heisst nur «Telegram» (CoachEinstellungen.tsx).
 * Ein Coach, der dann auf «WhatsApp verknüpfen» verweist, schickt den
 * Athleten zu einem Knopf, den es für ihn nicht gibt — derselbe Fehler wie
 * am 29.10.2026 mit WHOOP auf /verbindungen.
 */
export function messengerZeile(lage: { telegram: boolean; whatsapp: boolean; whatsappVerbindbar: boolean }): string {
  const mitWhatsapp = lage.whatsapp || lage.whatsappVerbindbar;
  const abschnitt = mitWhatsapp ? "Telegram und WhatsApp" : "Telegram";
  const stand = [
    `Telegram ${lage.telegram ? "verknüpft" : "nicht verknüpft"}`,
    lage.whatsapp ? "WhatsApp verknüpft" : lage.whatsappVerbindbar ? "WhatsApp nicht verknüpft" : null,
  ].filter(Boolean);
  const satz = [
    `Messenger: ${stand.join(", ")}. Verknüpfen und trennen: ${wegZu("/coach")} → «${abschnitt}» — nicht unter ${wegZu("/verbindungen")}.`,
  ];
  if (!mitWhatsapp) {
    // Gemessen am 13.11.2026 mit dem echten Chat-Modell: mit „noch nicht“
    // versprach es „das kommt erst später“, und mit dem Abschnittsnamen nur im
    // Pfad nannte es trotzdem «Telegram und WhatsApp» aus dem Wegweiser. Mit
    // „ohne zu versprechen“ schrieb es „ich will dir nichts versprechen“ —
    // deshalb: zum Zeitpunkt gar nichts.
    satz.push(
      "WhatsApp kann er nicht verknüpfen: bei ihm gibt es den Knopf nicht, und der Abschnitt heisst nur «Telegram». Sag ihm das und biete Telegram an. Ob oder wann WhatsApp kommt, weisst du nicht — sag dazu nichts.",
    );
  }
  return satz.join(" ");
}
