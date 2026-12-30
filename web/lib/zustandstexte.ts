// Abschnitt 5.10 des Referenzdokuments: feste Texte fuer Zustandswechsel.
//
// DIE LUECKE, DIE DAS SCHLIESST: mehrere Zustandswechsel im Framework hatten
// bisher nur die Logik, nicht den tatsaechlichen proaktiven Text. Der Plan
// aenderte sich also still — Volumen faellt im Taper, das Lager erhoeht es,
// nach einer Pause startet der Wiedereinstieg bei 60 % — und der Athlet sah
// nur eine unerklaerte Kuerzung im Kalender.
//
// Das Dokument sagt dazu (5.10, Prinzip): "Jede automatische Trainingsplan-
// Aenderung bekommt eine kurze Begruendung im Klartext, nicht nur eine stille
// Anpassung im Kalender" — konsistent mit 6.3 ("Handlungsanweisungen statt
// reiner Flags").
//
// WARUM HIER TEXTE UND NICHT NUR FLAGS: das ist bewusst die Ausnahme von der
// sonstigen Arbeitsteilung (Regeln rechnen, Coach formuliert). Das Dokument
// gibt fuer genau diese sechs Faelle Beispieltexte vor, weil die Aussage
// selbst normativ ist — "das ist beabsichtigt, kein Formverlust" darf nicht
// jeden Tag anders klingen. Der Coach bekommt sie als VORLAGE, nicht als
// Zwangsformulierung: er darf sie in seinen Ton bringen, aber die Kernaussage
// muss stehen bleiben.

/** Die Zustandswechsel aus der Tabelle in 5.10. */
export type ZustandsWechsel =
  | "taper-start"
  | "return-start"
  | "nfor-eskalation"
  | "lager-start"
  | "lager-ende"
  | "test-faellig"
  | "deload-start";

export type Zustandstext = {
  wechsel: ZustandsWechsel;
  /** Regel-ID aus dem Register (Abschnitt 0.4). */
  regel: "R-23";
  /** Abschnitt des Dokuments, aus dem die Aussage stammt. */
  quelle: string;
  text: string;
};

/**
 * Die Beispieltexte, wortgleich aus 5.10 uebernommen.
 *
 * `[Wettkampf]` wird ersetzt, wenn der Name bekannt ist — steht er nicht zur
 * Verfuegung, faellt der Platzhalter ersatzlos weg statt als roher Platzhalter
 * beim Athleten zu landen.
 */
const TEXTE: Record<ZustandsWechsel, { quelle: string; text: string }> = {
  "taper-start": {
    quelle: "7.2",
    text: "Ab heute startet deine Taper-Phase für [Wettkampf] – dein Volumen sinkt gezielt, die Intensität bleibt. Das ist beabsichtigt, kein Formverlust.",
  },
  // Der groesste automatische Eingriff im ganzen System — rund ein Drittel
  // weniger Volumen — kam bisher WORTLOS. Genau davor warnt 5.10: eine stille
  // Anpassung im Kalender wird als unerklaerte Kuerzung wahrgenommen, nicht
  // als bewusste Steuerung.
  "deload-start": {
    quelle: "1 / 3.2",
    text: "Diese Woche ist bewusst eine Entlastungswoche – rund ein Drittel weniger Volumen, Intensität nur kurz angetippt. Das ist geplante Erholung vor dem nächsten Block, kein Formverlust.",
  },
  "return-start": {
    quelle: "11.3",
    text: "Willkommen zurück! Wir starten bewusst bei ~60 % deines Vor-Pause-Volumens, um sicher wieder aufzubauen, statt dort weiterzumachen, wo du aufgehört hast.",
  },
  "nfor-eskalation": {
    quelle: "12.2",
    text: "Deine Belastungssignale zeigen seit mehreren Wochen ein wiederkehrendes Muster, das über eine normale harte Woche hinausgeht – wir bauen diese Woche bewusst stark ab und empfehlen, das mit einer Sportmedizin- oder Fachperson zu besprechen.",
  },
  "lager-start": {
    quelle: "16.2/16.3",
    text: "Dein Lager beginnt – Volumen wird temporär erhöht, wir überwachen deine Erholungssignale in dieser Zeit genauer, nicht weniger.",
  },
  "lager-ende": {
    quelle: "16.2/16.3",
    text: "Lager beendet – diese Woche bauen wir bewusst ab, bevor der reguläre Rhythmus weitergeht.",
  },
  "test-faellig": {
    quelle: "3.2",
    text: "Deine aktuellen Zonen basieren auf deinem letzten Test – Zeit für einen neuen Test, damit dein Training weiter genau passt.",
  },
};

export function zustandstext(wechsel: ZustandsWechsel, wettkampfName?: string | null): Zustandstext {
  const eintrag = TEXTE[wechsel];
  const text = eintrag.text.replace(
    /\s*für \[Wettkampf\]/,
    wettkampfName ? ` für ${wettkampfName}` : "",
  );
  return { wechsel, regel: "R-23", quelle: eintrag.quelle, text };
}

export type ZustandsEingabe = {
  /** Beginnt HEUTE die Taper-Phase? (7.2) */
  taperBeginntHeute: boolean;
  /** Name des A-Wettkampfs, falls bekannt. */
  wettkampfName?: string | null;
  /** Beginnt HEUTE der Wiedereinstieg nach einer Pause? (11.3) */
  returnBeginntHeute: boolean;
  /** Ist die NFOR-Eskalation neu (12.2)? */
  nforNeu: boolean;
  /** Beginnt / endet heute ein Lager? (16.2) */
  lagerBeginntHeute: boolean;
  lagerEndetHeute: boolean;
  /** Steht ein Test an? (3.2) */
  testFaellig: boolean;
  /** Beginnt HEUTE die Entlastungswoche? (1 / 3.2) */
  deloadBeginntHeute?: boolean;
};

/**
 * Welche Zustandswechsel HEUTE zu kommunizieren sind.
 *
 * Bewusst mehrere gleichzeitig moeglich: ein Lager kann enden, waehrend der
 * Test faellig wird. Der Coach entscheidet, wie er das zusammenzieht — das ist
 * genau die Abwaegung, die laut Architektur-Grundsatz seine Aufgabe ist.
 */
export function faelligeZustandstexte(e: ZustandsEingabe): Zustandstext[] {
  const out: Zustandstext[] = [];
  if (e.taperBeginntHeute) out.push(zustandstext("taper-start", e.wettkampfName));
  if (e.returnBeginntHeute) out.push(zustandstext("return-start"));
  if (e.nforNeu) out.push(zustandstext("nfor-eskalation"));
  if (e.lagerBeginntHeute) out.push(zustandstext("lager-start"));
  if (e.lagerEndetHeute) out.push(zustandstext("lager-ende"));
  if (e.testFaellig) out.push(zustandstext("test-faellig"));
  if (e.deloadBeginntHeute) out.push(zustandstext("deload-start"));
  return out;
}

/**
 * Wird die Testwoche HEUTE angekuendigt? Nur an ihrem ersten Tag — "tritt heute in
 * Kraft", wie jeder andere Wechsel hier — und nicht, solange eine gemeldete Beschwerde
 * den Test sperrt (lib/beschwerden.ts).
 *
 * Bis zum 16.11.2026 stand die Ankuendigung die ganze Testwoche in jedem Kontext. Der
 * Coach nannte den Feldtest deshalb in fast jeder Nachricht, einem Athleten mit
 * Wadenverletzung jeden Morgen ("deine Zonen haengen noch am letzten Test").
 *
 * Faellt die Sperre mitten in der Testwoche weg (`gesperrtGestern`), ist heute der erste
 * Tag, an dem der Test angekuendigt werden darf: sonst ging die Ankuendigung fuer die
 * ganze Woche verloren (Pruefer, 16.11.2026).
 */
export function testHeuteAnkuendigen(
  heute: { faellig: boolean },
  gestern: { faellig: boolean },
  gesperrt: boolean,
  gesperrtGestern = false,
): boolean {
  return heute.faellig && !gesperrt && (!gestern.faellig || gesperrtGestern);
}

/** Fuer den Kontext-Block. Leer, wenn heute kein Wechsel ansteht. */
export function renderZustandstexte(texte: Zustandstext[]): string {
  if (texte.length === 0) return "";
  const zeilen = texte.map((t) => `- [${t.wechsel}, ${t.quelle}] ${t.text}`);
  return [
    "## Heute zu kommunizieren (Zustandswechsel)",
    "Diese Plan-Änderung tritt heute in Kraft. Sag sie dem Athleten — eine stille Anpassung",
    "im Kalender liest sich als unerklärte Kürzung. Die Vorlage ist die Kernaussage, nicht der",
    "Wortlaut: bring sie in deinen Ton, aber lass die Begründung stehen.",
    ...zeilen,
  ].join("\n");
}

// ── Fundamentphase (Fynns Trainingsdokument 11.4, R-86): feste Kernsaetze ─────
//
// "Kommunikation im 5.10-Muster mit Klartext-Begruendung": Beginn, Ende, faelliger
// Entscheid und der Waechter kommen als fester Text — die Planpflege schickt sie
// ohne Modell (lib/fundamentPflege.ts), einmal je Anlass. Eigene Worte mit
// Umlauten, keine Regelnummer, kein Wort fuer das Dokument.

export type FundamentWechsel = "fundament-beginn" | "fundament-ende" | "fundament-entscheid" | "fundament-waechter";

export function fundamentMeldung(
  w: FundamentWechsel,
  a: {
    art: "einsteiger" | "wiedereinstieg";
    /** Ende: "kriterien" | "ohne-antwort". Entscheid: "sechs-monate" | "zwoelf-monate" | "nicht-messbar". */
    grund?: string;
    pauseWochen?: number | null;
    /** Woche der Phase (fuer den Entscheid). */
    woche?: number | null;
    /** Entscheid: an diesem Tag endet die Phase ohne Antwort (Text, z. B. "Mittwoch, 25. November 2026"). */
    endetAmText?: string;
    /**
     * Beginn: der letzte Tag ohne Intensitaet, solange er noch kommt (Text). Fehlt er,
     * liegen die zwei lockeren Wochen nach der Rueckkehr schon hinter dem Athleten —
     * dann sagt die Meldung sie nicht an.
     */
    lockerBisText?: string;
    /** Beginn: womit die Phase endet und wann das erste Mal geprueft wird (lib/fundament.ts endeBedingung, naechstePruefung). */
    ende?: { bedingung: string; pruefungText: string };
    /** Waechter: laeuft gerade eine Fundamentphase? Nur dann ist von einer Vorsichtsphase die Rede. */
    phaseLaeuft?: boolean;
  },
): string {
  const einsteigerZeile = a.art === "einsteiger" ? " Ich führe dich ab heute als Amateur." : "";
  switch (w) {
    case "fundament-beginn": {
      const zuerst = a.lockerBisText ? `bis und mit ${a.lockerBisText} nur locker, danach eine Schwelleneinheit pro Woche` : "eine Schwelleneinheit pro Woche";
      return (
        // Der Code kennt nur die Aufzeichnungen: ob es eine Pause war, weiss er nicht (27.12.2026).
        `Willkommen zurück! ${a.pauseWochen ? `Nach ${a.pauseWochen} Wochen ohne aufgezeichnetes Training` : "Nach der langen Pause"} starten wir mit einer Fundamentphase: ` +
        `${zuerst}, noch nichts darüber, ein ruhiger Aufbau.` +
        (a.ende ? ` Sie endet, sobald ${a.ende.bedingung}. Das prüfe ich an deinen Daten, zum ersten Mal am ${a.ende.pruefungText}.` : "") +
        (a.pauseWochen ? " Hast du in dieser Zeit trainiert, nur ohne Aufzeichnung, dann sag es mir, und ich plane normal weiter." : "")
      );
    }
    case "fundament-ende":
      return a.grund === "kriterien"
        ? `Deine Fundamentphase ist geschafft: Du hast die letzten vier Wochen zuverlässig trainiert, deine Grundlage ist stabil, und die ${a.art === "einsteiger" ? "Tempo-Einheiten" : "Schwelleneinheiten"} hast du gut vertragen. ` +
            `Ab jetzt gilt das normale Training, mit mehr harten Einheiten und auch mit Einheiten über der Schwelle.${einsteigerZeile}`
        : `Deine Fundamentphase endet heute. Ich hatte dich gefragt, ob wir sie verlängern sollen, und keinen Grund dafür gehört. ` +
            `Ab jetzt gilt das normale Training.${einsteigerZeile} Passt es noch nicht, sag es mir — dann verlängern wir, mit einem Grund und einem Datum.`;
    case "fundament-entscheid": {
      const ohne = a.endetAmText ? ` Ohne Antwort endet sie am ${a.endetAmText}.` : "";
      if (a.grund === "nicht-messbar") {
        return (
          `Deine Fundamentphase läuft seit ${a.woche ?? "einigen"} Wochen. Was ich messen kann, sieht gut aus — aber nicht alles lässt sich bei dir messen. ` +
          `Deshalb frage ich dich: Fühlst du dich bereit für das normale Training, oder sollen wir die Phase verlängern?${ohne}`
        );
      }
      const dauer = a.grund === "zwoelf-monate" ? "zwölf Monaten" : "sechs Monaten";
      return (
        `Deine Fundamentphase läuft seit ${dauer}. Zeit für einen Entscheid: Beenden wir sie, oder gibt es einen Grund, sie zu verlängern, zum Beispiel eine Verletzung?` +
        (a.art === "einsteiger" && a.grund === "sechs-monate" ? " Läuft es einfach nach Plan, ist das auch ein Grund." : "") +
        ohne
      );
    }
    case "fundament-waechter":
      // Der Waechter gilt unabhaengig von Level und Phase: von einer Vorsichtsphase
      // spricht die Meldung nur, wenn eine laeuft (Pruefer-Befund 11.11.2026).
      return (
        `Seit über zwölf Wochen war keine Einheit an oder über der Schwelle dabei.` +
        (a.phaseLaeuft ? ` Das ist länger, als eine Vorsichtsphase dauern sollte.` : "") +
        ` Lass uns kurz anschauen, ob wir wieder etwas Intensität einbauen.`
      );
  }
}
