/**
 * Karussell «Ruhetag oder Long Run: isst du gleich viel?» (KARUSSELL.md), geplant fuer
 * Mi 11.11.2026, 18:30, anstelle von «Über uns». Kein React hier: die Texte
 * liest auch die Pruefung (Marke & Recht).
 *
 * Jede Aussage ist im Code nachgesehen (10.11.2026):
 * - Tagesbedarf = Grundumsatz + Alltag (Schritte) + Training (gemessen oder aus
 *   Tempo und Dauer, absolviert ODER geplant, jede Einheit einmal) + Verdauung:
 *   web/lib/tdee.ts (berechneTdee), web/lib/bedarfTraining.ts.
 * - Essen erfassen per Foto oder im Chat, Naehrwerte sind Schaetzungen:
 *   web/lib/meal.ts, web/app/ernaehrung/page.tsx («Ein Foto reicht …»).
 * - Esstipps nur an Tagen, an denen es zaehlt (harte oder lange Einheit, Spiel
 *   oder Wettkampf, zwei Einheiten), drei Stufen auf /coach:
 *   web/lib/essensvorschlag.ts (ESSEN_HINWEISE_ANZEIGE, woertlich uebernommen).
 * - Wochen-Essplan: sieben Tage, abgestimmt auf das Training, mit Portionen,
 *   Proteinziel, Trinkmenge und Einkaufsliste; Allergien und Ernaehrungsform
 *   werden geprueft; jede Woche anders; als PDF: web/lib/essplan.ts,
 *   essplanVielfalt.ts, essplanPdf.ts.
 *
 * Die Beispielzahlen sind mit der echten Funktion gerechnet (berechneTdee,
 * Mann, 70 kg, 178 cm, Jahrgang 1996, 6000 Schritte im Alltag; Long Run 120 Min
 * bei 5:45/km als geplante Einheit). Die App nennt dazu eine Spanne von rund
 * ±10 %; so steht es auf der Folie.
 */
export const VON = 7;

export const BEISPIEL = {
  person: "Mann, 70 kg, 178 cm, 30 Jahre, 6’000 Schritte im Alltag",
  ruhetag: 2436,
  longrun: 3952,
  teile: [
    { name: "Grundumsatz", woher: "aus Gewicht, Grösse und Alter", kcal: 1668 },
    { name: "Alltag", woher: "aus deinen Schritten", kcal: 567 },
    { name: "Training", woher: "von deiner Uhr und aus dem Plan", kcal: 1391 },
    { name: "Verdauung", woher: "was das Essen selbst kostet", kcal: 326 },
  ],
} as const;

/** Schweizer Schreibweise mit Hochkomma, wie in der App. */
export const zahl = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "’");

export const FOLIEN = {
  haken: {
    kicker: ["Ernährung", "für dein Training"],
    vorzeile: "Ruhetag oder Long Run:",
    gross: "Isst du|*gleich viel?*",
    a: "Ruhetag",
    b: "Long Run, 2 Stunden",
    hinweis: `Beispiel: ${"Mann, 70 kg, 178 cm, 30 Jahre"}. Gerechnet mit der Formel der App, rund ±10 %.`,
  },
  rechnung: {
    kicker: ["So rechnet", "Sniixx"],
    gross: "Dein Bedarf.|*Jeden Tag neu.*",
    summe: "Beispiel: Long Run, 2 Stunden",
    unter: "Geplante Einheiten zählen schon am Morgen mit. Jede nur einmal.",
  },
  heute: {
    kicker: ["In der App", "dein Tag"],
    gross: "Was noch fehlt,|*steht schon da.*",
    // aus der App-Ansicht des Demo-Kontos: «noch 1'190 kcal»
    zahl: "1’190",
    zahlText: "kcal fehlen heute noch",
    unter: "Dasselbe für Kohlenhydrate, Protein und Fett.",
    hinweis: "App-Ansicht aus dem Demo-Konto",
  },
  foto: {
    kicker: ["Mahlzeiten", "erfassen"],
    gross: "Foto vom Teller.|*Das reicht.*",
    wege: ["Foto", "Text", "Sprachnachricht"],
    unter: "Portion und Nährwerte schätzt der Coach. Oder du sagst es ihm: «zwei Teller Spaghetti» genügt.",
    hinweis: "App-Ansicht aus dem Demo-Konto",
  },
  tipps: {
    kicker: ["Esstipps", "vom Coach"],
    gross: "Tipps nur,|*wenn es zählt.*",
    tage: [
      { tag: "Mo", was: "", an: false }, { tag: "Di", was: "hart", an: true }, { tag: "Mi", was: "", an: false }, { tag: "Do", was: "", an: false },
      { tag: "Fr", was: "", an: false }, { tag: "Sa", was: "Spiel", an: true }, { tag: "So", was: "lang", an: true },
    ],
    frage: "Du stellst ein, wie oft:",
    // woertlich wie auf /coach (ESSEN_HINWEISE_ANZEIGE in web/lib/essensvorschlag.ts)
    stufen: [
      { name: "Wenn es zählt", text: "Morgens, nach dem Training, abends", an: true },
      { name: "Nur am Morgen", text: "In der Morgennachricht", an: false },
      { name: "Nur wenn ich frage", text: "Kein Esstipp von sich aus", an: false },
    ],
    hinweis: "Beispielwoche",
  },
  essplan: {
    kicker: ["Auf Wunsch", "einmal pro Woche"],
    gross: "Dein Essplan|*für sieben Tage.*",
    punkte: ["Abgestimmt auf dein Training", "Jede Woche anders", "Mit Einkaufsliste", "Achtet auf Allergien", "Auch als PDF"],
    hinweis: "App-Ansicht aus dem Demo-Konto",
  },
  schluss: {
    gross: "Iss passend|*zu deinem Training.*",
    unter: "Sniixx rechnet deinen Bedarf aus dem, was du trainierst.",
    angebot: "14 Tage kostenlos, ohne Karte,|ab Abschluss der Einrichtung.",
    knopf: "sniixx.com",
  },
} as const;

/** Alle Texte im Bild, fuer die Pruefung. */
export function texteImBild(): string[] {
  const f = FOLIEN;
  const ohne = (t: string) => t.replace(/\*/g, "").replace(/\|/g, " ");
  return [
    ...f.haken.kicker, f.haken.vorzeile, ohne(f.haken.gross), f.haken.a, f.haken.b, f.haken.hinweis, `${zahl(BEISPIEL.ruhetag)} kcal`, `${zahl(BEISPIEL.longrun)} kcal`, `+${zahl(BEISPIEL.longrun - BEISPIEL.ruhetag)} kcal`,
    ...f.rechnung.kicker, ohne(f.rechnung.gross), f.rechnung.summe, f.rechnung.unter, ...BEISPIEL.teile.flatMap((t) => [t.name, t.woher, zahl(t.kcal)]),
    ...f.heute.kicker, ohne(f.heute.gross), `${f.heute.zahl} ${f.heute.zahlText}`, f.heute.unter, f.heute.hinweis,
    ...f.foto.kicker, ohne(f.foto.gross), ...f.foto.wege, f.foto.unter, f.foto.hinweis,
    ...f.tipps.kicker, ohne(f.tipps.gross), ...f.tipps.tage.flatMap((t) => [t.tag, t.was]).filter(Boolean), f.tipps.frage, ...f.tipps.stufen.flatMap((s) => [s.name, s.text]), f.tipps.hinweis,
    ...f.essplan.kicker, ohne(f.essplan.gross), ...f.essplan.punkte, f.essplan.hinweis,
    ohne(f.schluss.gross), f.schluss.unter, ohne(f.schluss.angebot), f.schluss.knopf, "Wischen",
  ];
}
