import { APP_HINWEIS, ohne } from "./gemeinsamDaten";

/**
 * Karussell «Mythen zu deinen Daten» (KARUSSELL.md), geplant fuer Mi 18.11.2026,
 * 18:30. Kein React hier.
 *
 * Die Aussagen sind dieselben wie in der Fassung vom 25.10.2026. Am 11.11.2026
 * nachgelesen, wo sie oeffentlich stehen:
 * - Training der Modelle: web/content/datenschutz.md («die Anbieter duerfen sie
 *   nicht zum Training verwenden», `data_collection: deny` bei jedem Aufruf).
 * - Kalender: datenschutz.md und site/content/faq/geraete.md («Standardmaessig
 *   nur, dass eine Zeit belegt ist; Titel und Ort nur, wenn du das pro Kalender
 *   freigibst»).
 * - Ort der Daten: datenschutz.md (Supabase in Zuerich, Vercel in Frankfurt,
 *   Ausschnitte an die Sprachmodelle, die dort aufgezaehlt sind).
 * - Export und Loeschung: datenschutz.md («auf deiner Profilseite … jederzeit,
 *   ohne Anfrage»), site/content/faq/daten.md («beides selbst, ohne Anfrage»).
 * - Zahlen aus der Datenbank, Urteile ueber Belastung aus dem Code; keine
 *   Diagnosen: site/content/start (unterschiede, fakten), AGB.
 *
 * Im Zitat bricht `|` die Zeile, damit jeder Mythos in zwei Zeilen steht.
 * `groesse` ist die Schriftgroesse der Antwort: so gross, wie ihre laengste Zeile es zulaesst.
 */
export const VON = 8;

export const FOLIEN = {
  haken: {
    kicker: ["Mythos oder Fakt?", "KI-Coaching"],
    gross: "Was passiert|mit *deinen|Daten?*",
    unter: "Sechs Mythen über KI-Coaching, ehrlich beantwortet.",
  },
  mythen: [
    {
      zitat: "Meine Daten|trainieren die KI.",
      gross: "Deine Daten|dürfen keine KI|*trainieren.*",
      groesse: 106,
      unter: "Die Anbieter der Sprachmodelle dürfen sie nicht zum Training verwenden.",
    },
    {
      zitat: "Die App liest meinen|ganzen Kalender.",
      gross: "Belegt, ja. *Titel|nur mit deinem Ja.*",
      groesse: 92,
      unter: "Standardmässig sieht der Coach nur, dass eine Zeit belegt ist.",
      hinweis: APP_HINWEIS,
    },
    {
      zitat: "Niemand weiss, wo|meine Daten liegen.",
      gross: "Wo sie liegen,|steht *offen da.*",
      groesse: 120,
      unter: "Die Datenbank steht in Zürich, die App läuft in Frankfurt.",
      klein: "Für Antworten gehen Ausschnitte an Sprachmodell-Anbieter. Welche das sind, steht in der Datenschutzerklärung.",
    },
    {
      zitat: "Einmal angemeldet, komme|ich nie mehr raus.",
      gross: "Export und|Löschung:|*selbst, jederzeit.*",
      groesse: 106,
      unter: "Ohne Anfrage, direkt auf deiner Profilseite.",
    },
    {
      zitat: "Die KI|erfindet Zahlen.",
      gross: "Zahlen kommen|aus der|*Datenbank.*",
      groesse: 106,
      unter: "Urteile über Belastung rechnet der Code, das Sprachmodell formuliert.",
      klein: "Ein Satz kann trotzdem falsch formuliert sein. Darum steht jede Zahl auch in der App.",
    },
    {
      // Bis 10.11. «Die App stellt Diagnosen.»: das sperrt die Pruefung (Regel «Diagnose»), auch als Zitat eines Mythos
      zitat: "Die KI weiss,|was mir fehlt.",
      gross: "Keine Diagnosen.|*Nie.*",
      groesse: 110,
      unter: "Bei Schmerzen oder Krankheitszeichen gehört der Arztbesuch vor jede App.",
    },
  ],
  schluss: {
    gross: "Ehrlich zu|*deinen Daten.*",
    unter: "Export und Löschung machst du selbst, ohne Anfrage.",
  },
} as const;

/** Alle Texte im Bild, fuer die Pruefung. */
export function texteImBild(): string[] {
  const f = FOLIEN;
  return [
    ...f.haken.kicker, ohne(f.haken.gross), f.haken.unter, "Wischen", "Mythos", "Fakt",
    ...f.mythen.flatMap((m, i) => [`Mythos ${i + 1} von ${f.mythen.length}`, `«${ohne(m.zitat)}»`, ohne(m.gross), m.unter, ..."klein" in m ? [m.klein] : [], ..."hinweis" in m ? [m.hinweis] : []]),
    ohne(f.schluss.gross), f.schluss.unter,
  ];
}
