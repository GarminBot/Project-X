/**
 * Die Schlagzeile der Verbindungen-Seite — als reine Funktion, damit sie
 * ohne Datenbank pruefbar ist (dasselbe Muster wie lib/planKlartext.ts).
 *
 * Sie sagt in EINEM Satz, woran der Athlet ist: welche Quellen liefern,
 * und falls etwas klemmt, was. Rangfolge der Urteile, vom Dringendsten:
 *
 *   1. ein Zugang, der nicht mehr gilt: nur der Athlet kann ihn erneuern,
 *   2. eine laufende Rate-Limit-Pause (endet von selbst, aber jetzt kommt
 *      nichts),
 *   3. ein fehlgeschlagener letzter Abruf OHNE frische Lieferung,
 *   4. eine seit Tagen stille Quelle,
 *   5. sonst die frischeste Lieferung,
 *   6. und ganz ohne Lieferung: "die ersten kommen mit dem naechsten Abruf"
 *      (schickt der Dienst von sich aus: "sobald deine Uhr synchronisiert")
 *      — nur, wenn auch kein Abruf gescheitert ist. Vorher stand dieser Satz
 *      auch ueber einer Verbindung, deren Sitzung seit einer Stunde
 *      abgelaufen war.
 */

export type QuellenLage = {
  name: string;
  /** Der Zugang gilt nicht mehr, es kommt nichts, bis er neu verbindet. */
  neuVerbinden?: boolean;
  /** Rate-Limit-Pause: Uhrzeit, bis zu der gewartet wird. */
  pauseBis?: string | null;
  /** Der letzte Abruf hatte mindestens einen fehlgeschlagenen Teil. */
  abrufFehler?: boolean;
  /** Letzte Lieferung, falls je eine kam. */
  lieferung?: { wann: string; still: boolean; tage: number; at: string } | null;
  /** Der Coach sieht nichts davon (Strava, lib/stravaGrenze.ts). */
  nurAnzeige?: boolean;
  /** Der Dienst schickt neue Daten selbst, hier ruft niemand ab (Garmins offizieller Weg). */
  schicktSelbst?: boolean;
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

  const neu = geraete.find((g) => g.neuVerbinden);
  if (neu) {
    return { kopf, rest: geraete.length === 1 ? "liefert keine Daten — verbinde es unten einmal neu." : `${verb} deine Daten — ${neu.name} musst du einmal neu verbinden.` };
  }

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

  // Nur Strava verbunden: "liefert deine Daten" klaenge, als haette der Coach sie.
  if (geraete.every((g) => g.nurAnzeige)) return { kopf, rest: `${geraete.length === 1 ? "ist" : "sind"} verbunden — für deinen Coach fehlt noch deine Uhr.` };

  const frischeste = geraete
    .filter((g) => g.lieferung)
    .sort((a, b) => Date.parse(b.lieferung!.at) - Date.parse(a.lieferung!.at))[0];
  if (frischeste) return { kopf, rest: `${verb} deine Daten — zuletzt ${frischeste.lieferung!.wann}.` };

  return { kopf, rest: `${verb} deine Daten — die ersten kommen${geraete.every((g) => g.schicktSelbst) ? ", sobald deine Uhr synchronisiert" : " mit dem nächsten Abruf"}.` };
}

/** Neben „Verbunden“: wie neue Daten hierher kommen. */
export function lieferweg(quellen: Pick<QuellenLage, "nurAnzeige" | "schicktSelbst">[]): string {
  if (quellen.every((q) => q.nurAnzeige)) return "neue Einheiten meldet Strava";
  if (quellen.every((q) => q.nurAnzeige || q.schicktSelbst)) return "neue Daten kommen von selbst";
  return "Abruf alle paar Minuten";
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

/**
 * Eine Zeile der Liste «Verbunden» — die zugleich die Reihenfolge der Quellen
 * ist.
 *
 * Bis zum 06.12.2026 standen dieselben Geräte zweimal untereinander: als
 * Verbindung und darunter im Abschnitt «Welche Quelle gilt». Fynn, 06.12.2026:
 * „fasse zusammen: verbunden und welche quelle zuerst“. Jetzt ist die Folge der
 * Zeilen die Reihenfolge, und die Pfeile stehen in der Zeile.
 */
export type VerbundenZeile = {
  /** Anbieter-Kennung (connections.provider); null: keine Verbindung mehr, aber Daten. */
  anbieter: string | null;
  /** Name der Quelle in der Reihenfolge; null bei Verbindungen, die keine Quelle sind. */
  quelle: string | null;
  /** Der SICHTBARE Nachbar darüber und darunter — dorthin schieben die Pfeile. */
  oben: string | null;
  unten: string | null;
  /** Pfeile gibt es erst ab zwei Quellen: mit einer gibt es nichts abzuwägen. */
  pfeile: boolean;
};

/**
 * Die Liste «Verbunden», fertig sortiert.
 *
 * Oben die Quellen in der Reihenfolge des Athleten: verbunden oder mit Daten.
 * Eine Quelle ohne Verbindung bleibt drin, solange ihre Daten zählen — sonst
 * entschiede ihr Platz weiter, ohne dass man ihn sieht oder ändern kann.
 * Darunter, was keine Quelle ist (Intervals.icu schreibt nur, Kalender), in
 * der Folge, in der es hereinkommt, und ohne Pfeile.
 *
 * Die Nachbarn sind die sichtbaren, nicht die in der vollen Reihenfolge:
 * dazwischen stehen Quellen, die weder verbunden sind noch Daten haben, und ein
 * Schritt dorthin sähe wirkungslos aus (verschiebeQuelle in lib/sourcePriority.ts).
 */
export function verbundenListe(
  reihenfolge: readonly string[],
  verbunden: readonly { anbieter: string; quelle: string | null }[],
  mitDaten: ReadonlySet<string>,
): VerbundenZeile[] {
  const anbieterZu = new Map<string, string>();
  for (const v of verbunden) if (v.quelle && !anbieterZu.has(v.quelle)) anbieterZu.set(v.quelle, v.anbieter);
  const sichtbar = reihenfolge.filter((q, i) => reihenfolge.indexOf(q) === i && (anbieterZu.has(q) || mitDaten.has(q)));
  const pfeile = sichtbar.length >= 2;
  const quellen: VerbundenZeile[] = sichtbar.map((q, i) => ({
    anbieter: anbieterZu.get(q) ?? null,
    quelle: q,
    oben: pfeile ? (sichtbar[i - 1] ?? null) : null,
    unten: pfeile ? (sichtbar[i + 1] ?? null) : null,
    pfeile,
  }));
  const gezeigt = new Set(quellen.map((z) => z.anbieter));
  const rest: VerbundenZeile[] = verbunden
    .filter((v) => !gezeigt.has(v.anbieter))
    .map((v) => ({ anbieter: v.anbieter, quelle: null, oben: null, unten: null, pfeile: false }));
  return [...quellen, ...rest];
}
