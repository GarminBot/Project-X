/**
 * Die Schlagzeile der Verbindungen-Seite — als reine Funktion, damit sie
 * ohne Datenbank pruefbar ist (dasselbe Muster wie lib/planKlartext.ts).
 *
 * Sie sagt in EINEM Satz, woran der Athlet ist: welche Quellen liefern,
 * und falls etwas klemmt, was. Rangfolge der Urteile, vom Dringendsten:
 *
 *   1. eine laufende Rate-Limit-Pause (endet von selbst, aber jetzt kommt
 *      nichts),
 *   2. ein fehlgeschlagener letzter Abruf OHNE frische Lieferung (die
 *      abgelaufene Garmin-Sitzung — der haeufigste echte Defekt, und der
 *      Athlet muss etwas tun),
 *   3. eine seit Tagen stille Quelle,
 *   4. sonst die frischeste Lieferung,
 *   5. und ganz ohne Lieferung: "die ersten kommen mit dem naechsten Abruf"
 *      — nur, wenn auch kein Abruf gescheitert ist. Vorher stand dieser Satz
 *      auch ueber einer Verbindung, deren Sitzung seit einer Stunde
 *      abgelaufen war.
 */

export type QuellenLage = {
  name: string;
  /** Rate-Limit-Pause: Uhrzeit, bis zu der gewartet wird. */
  pauseBis?: string | null;
  /** Der letzte Abruf hatte mindestens einen fehlgeschlagenen Teil. */
  abrufFehler?: boolean;
  /** Letzte Lieferung, falls je eine kam. */
  lieferung?: { wann: string; still: boolean; tage: number; at: string } | null;
};

export type Schlagzeile = { kopf: string; rest: string };

export function aufzaehlung(w: string[]): string {
  if (w.length <= 1) return w[0] ?? "";
  return `${w.slice(0, -1).join(", ")} und ${w[w.length - 1]}`;
}

export function verbindungenSchlagzeile(geraete: QuellenLage[], kanaele: string[]): Schlagzeile {
  if (geraete.length === 0) {
    return kanaele.length > 0
      ? { kopf: aufzaehlung(kanaele), rest: "ist verbunden — für die Daten fehlt noch deine Uhr." }
      : { kopf: "Noch nichts verbunden", rest: "— fang mit deiner Uhr an, der Rest ergibt sich von selbst." };
  }
  const kopf = geraete.length > 3 ? `${geraete.length} Quellen` : aufzaehlung(geraete.map((g) => g.name));
  const verb = geraete.length === 1 ? "liefert" : "liefern";

  const pause = geraete.find((g) => g.pauseBis);
  if (pause) return { kopf, rest: `${verb} deine Daten — ${pause.name} pausiert bis ${pause.pauseBis} Uhr.` };

  // Ein gescheiterter Abruf zaehlt nur, solange keine frische Lieferung
  // dagegensteht: ist der Schlaf-Teil fehlgeschlagen, die Trainings aber
  // vor drei Minuten angekommen, ist die Verbindung nicht "kaputt".
  const defekt = geraete.find((g) => g.abrufFehler && (!g.lieferung || g.lieferung.still));
  if (defekt) {
    return {
      kopf,
      rest:
        geraete.length === 1
          ? `liefert keine Daten — der letzte Abruf ist fehlgeschlagen. Unten steht, woran es liegt.`
          : `${verb} deine Daten — bei ${defekt.name} ist der letzte Abruf fehlgeschlagen.`,
    };
  }

  const still = geraete.find((g) => g.lieferung?.still);
  if (still) return { kopf, rest: `${verb} deine Daten — ${still.name} hat seit ${still.lieferung!.tage} Tagen nichts geliefert.` };

  const frischeste = geraete
    .filter((g) => g.lieferung)
    .sort((a, b) => Date.parse(b.lieferung!.at) - Date.parse(a.lieferung!.at))[0];
  if (frischeste) return { kopf, rest: `${verb} deine Daten — zuletzt ${frischeste.lieferung!.wann}.` };

  return { kopf, rest: `${verb} deine Daten — die ersten kommen mit dem nächsten Abruf.` };
}

/**
 * Steht der Kalender-Abschnitt auf /verbindungen offen?
 *
 * Zugeklappt ist die Vorgabe (Fynn, 03.11.2026: „dieser ganze kalender
 * abschnitt soll eingeklappt sein“). Offen nur, wenn der Athlet genau dorthin
 * kommt:
 *   - aus dem Chat zu iCloud, CalDAV oder einem Abo (`?fokus=`): diese drei
 *     haben keine eigene Zeile, ihr Formular steht nur im Abschnitt;
 *   - zurueck von Google oder Microsoft (`?verbunden=`, lib/oauthReturn.ts):
 *     die neuen Kalender sind gesperrt, bis er sie dort freigibt.
 * Google Kalender und Outlook selbst haben ihre Zeile unter den Geraeten —
 * ein `?fokus=` auf sie springt dorthin, nicht hierher.
 */
export function kalenderAufgeklappt(such: { fokus?: string | null; verbunden?: string | null }): boolean {
  const fokus = such.fokus ?? "";
  const verbunden = such.verbunden ?? "";
  return ["kalender", "apple_calendar", "caldav", "ics_feed"].includes(fokus) || verbunden === "google_calendar" || verbunden === "microsoft_calendar";
}
