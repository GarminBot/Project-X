// Welche Datenquelle gilt, wenn mehrere dasselbe liefern — EINE Reihenfolge
// fuer das ganze Projekt.
//
// WARUM DAS EIN EIGENES MODUL IST: bis hierher gab es DREI fest verdrahtete
// Listen, die dasselbe entscheiden sollten und schon auseinandergelaufen
// waren — lib/repo.ts (was Dashboard und Data Engine lesen),
// lib/analyticsShaping.ts (welche Zeile bei einem Duplikat die Basis ist) und
// lib/sync.ts (worauf die Nachricht nach dem Training beruht). Sie
// unterschieden sich bereits: "Manuell" stand in einer davor, in einer
// dahinter und in der dritten gar nicht drin. Dasselbe Training konnte damit
// im Chat anders aussehen als auf /analytics.
//
// Dieses Modul hat bewusst keine Importe (auch keine aus db/ oder repo), damit
// es von reinen Rechenmodulen genauso genutzt werden kann wie von den Seiten.

/** Von Hand vom Athleten erfasste Werte und Einheiten. */
export const MANUAL_SOURCE = "Manuell";

/**
 * Quellen, die nur einen AUSSCHNITT des Trainings kennen.
 *
 * ── DAS PROBLEM, DAS SIE LOESEN ────────────────────────────────────────────
 *
 * Das Prioritaetsmodell unten setzt stillschweigend voraus, dass eine Quelle
 * ALLES abdeckt: es waehlt genau eine aus und `getActivities` filtert hart auf
 * sie. Fuer eine Uhr stimmt das — sie zeichnet Laufen, Radfahren und Kraft
 * gleichermassen auf. Fuer eine Indoor-Plattform stimmt es nicht: Zwift und
 * MyWhoosh kennen ausschliesslich Rollentrainer-Fahrten.
 *
 * Eine solche Quelle darf deshalb NIE die Primaerquelle sein. Gewinnt sie,
 * fuehrt sie das Zusammenfuehren der Duplikate an (app/page.tsx) und steht im
 * Umschalter als die geltende Quelle — obwohl sie von Laufen und Aussenfahrten
 * nichts weiss.
 *
 * ── EINE PRAEZISIERUNG, DIE BEIM NACHPRUEFEN HERAUSKAM ─────────────────────
 *
 * Die naheliegende Sorge waere: `getActivities(userId, limit, source)` filtert
 * hart auf die Primaerquelle, also waeren die Zeilen einer Quelle, die nie
 * gewinnt, komplett unsichtbar. Das WAR einmal so und ist es heute nicht mehr:
 * kein einziger Aufrufer uebergibt noch eine Quelle (nachgezaehlt: 20
 * Aufrufstellen, alle mit zwei Argumenten). Dashboard und /analytics wurden
 * bewusst umgestellt, weil der Filter an echten Daten Einheiten verschluckte
 * — 176 km gegen 264 km beim selben Athleten.
 *
 * Der Filter bleibt trotzdem korrekt versorgt (IMMER_MITLESEN unten): ein
 * toter Zweig, der bei seiner Wiederbelebung falsch waere, ist eine Falle mit
 * Zeitzuender.
 *
 * ── WARUM DIESELBE LOESUNG WIE BEI "MANUELL" ───────────────────────────────
 *
 * "Manuell" hatte exakt dieses Problem und exakt diese Ursache: eine von Hand
 * nachgetragene Einheit war auf Dashboard und /analytics unsichtbar, obwohl
 * das Werkzeug dem Athleten woertlich zusagte, sie zaehle in der Trainingslast
 * mit. Die Loesung war, sie NIE als Primaerquelle zu behandeln und statt
 * dessen IMMER zusaetzlich einzubeziehen.
 *
 * Genau das gilt hier, mit einem Unterschied: "Manuell" schlaegt jede Messung
 * (der Athlet weiss es besser), eine Zusatzquelle ist eine gewoehnliche
 * Messung und hat keinen Vorrang. Sie ist nur nicht wegzudenken.
 *
 * ── WAS GEGEN DOPPELZAEHLUNG SCHUETZT ──────────────────────────────────────
 *
 * Nichts an dieser Stelle — sondern `groupLikelyDuplicateActivities`
 * (lib/analyticsShaping.ts). Beide Plattformen laden dieselbe Fahrt auch zu
 * Strava und Garmin hoch, es liegen also zwei bis drei Zeilen derselben realen
 * Einheit vor. Die Gruppierung fuehrt sie zusammen, und das ist an echten
 * Daten belegt: 42 von 42 Indoor-Paaren, Distanzabweichung 0.0 %, weil beide
 * Seiten aus DERSELBEN FIT-Datei stammen.
 *
 * Ihre harte Vorbedingung ist `a.date === b.date`. Deshalb muss jede
 * Zusatzquelle ihr Datum in der Zeitzone des Athleten bilden, nicht ueber
 * `toISOString()` — eine Fahrt um 23:40 Ortszeit faellt sonst auf den
 * Folgetag, und die Gruppierung ist ohne Chance. Diese Fehlerklasse hat in
 * diesem Projekt bereits viermal zugeschlagen.
 */
export const ZUSATZ_QUELLEN: readonly string[] = ["Zwift", "MyWhoosh"];

/** Deckt diese Quelle nur einen Ausschnitt ab? */
export function istZusatzQuelle(quelle: string): boolean {
  return ZUSATZ_QUELLEN.includes(quelle);
}

/**
 * Die Quellen, die in `getActivities` IMMER mitgelesen werden — zusaetzlich
 * zur gewaehlten Geraetequelle.
 *
 * An einer Stelle, damit der naechste Verbraucher nicht "Manuell" nimmt und
 * die Zusatzquellen vergisst. Genau so ist der urspruengliche "Manuell"-Fehler
 * entstanden: die Liste stand dort einzeln im Code.
 *
 * Heute laeuft kein Aufrufer mehr durch diesen Zweig (siehe oben) — die
 * Konstante ist die Absicherung fuer den Tag, an dem doch wieder jemand nach
 * Quelle filtert.
 */
export const IMMER_MITLESEN: readonly string[] = [MANUAL_SOURCE, ...ZUSATZ_QUELLEN];

/**
 * Quellen, die der Athlet im Umschalter waehlen kann.
 *
 * Weder "Manuell" noch eine Zusatzquelle gehoeren hinein: sie zaehlen ohnehin
 * immer mit. Als waehlbare Option suggerieren sie eine Trennung, die es nicht
 * gibt — und eine Zusatzquelle auszuwaehlen hiesse, alles andere auszublenden.
 */
export function waehlbareQuellen(vorhanden: string[]): string[] {
  return vorhanden.filter((q) => q !== MANUAL_SOURCE && !istZusatzQuelle(q));
}

/**
 * Werkseinstellung: Geraete, die selbst am Handgelenk/Finger messen, zuerst —
 * Portale wie Strava sind bei den meisten Athleten nur die Weiterleitung
 * genau so einer Aufzeichnung, keine eigene Messung.
 *
 * Ausdruecklich vom Nutzer so gewuenscht: "priorisierung ist hier immer eine
 * app welche direkt die daten von einer uhr oder einem armband bekommt, nur
 * wenn das nicht geht, soll auf strava oder sonst eine drittanbieterapp
 * zurueckgegriffen werden."
 *
 * Die Reihenfolge INNERHALB der Geraete ist keine Qualitaetsaussage — sie ist
 * nur ein Startwert, den jeder Athlet auf /verbindungen selbst umsortieren
 * kann (athlete_profiles.source_priority).
 */
export const DEFAULT_SOURCE_PRIORITY: string[] = [
  "Garmin",
  "Polar",
  "Suunto",
  // COROS misst wie Garmin am Handgelenk (Trainings samt FIT-Datei, Schlaf,
  // Ruhepuls, HRV) — eine Uhr, keine Weiterleitung. Der Name muss exakt
  // COROS_SOURCE in lib/coros.ts entsprechen.
  "Coros",
  // Wahoo steht bei den Radcomputern und nicht weiter unten, weil ein ELEMNT
  // oder eine KICKR die AUFZEICHNENDE Stelle ist: Strava und Apple Health
  // bekommen dieselbe Fahrt nur weitergereicht. Und Wahoo liefert Normalized
  // Power direkt mit, die auf dem Umweg ueber Strava ohne Premium-Konto fehlt.
  "Wahoo",
  "Whoop",
  "Oura",
  // Die Indoor-Plattformen. Sie stehen hier NICHT, um Primaerquelle werden zu
  // koennen — das schliesst waehlePrimaerquelle aus —, sondern weil eine
  // Quelle, die hier fehlt, von resolveSourceOrder ausgeworfen wird und in
  // sortiereNachQuelle den Rang MAX_SAFE_INTEGER bekaeme. Sie sortierte dann
  // beim Zusammenfuehren eines Duplikats immer ans Ende, auch wenn sie die
  // einzige Zeile mit Wattwerten ist.
  //
  // Ueber Apple Health und Strava, weil sie die QUELLE der Fahrt sind: der
  // Rollentrainer spricht mit Zwift, und Strava wie Apple Health bekommen
  // dieselbe Aufzeichnung nur weitergereicht. Unter den Uhren, weil die den
  // Puls vom Brustgurt messen und die Plattform nur den weitergereichten Wert
  // kennt.
  "Zwift",
  "MyWhoosh",
  "Apple Health",
  // Health Connect ist das Android-Gegenstueck: die Sync-App liest, was
  // Samsung Health, Zepp, Mi Fitness oder Fitbit auf dem Telefon ablegen.
  // Ein Sammler wie Apple Health, deshalb daneben und unter den Uhren. Der
  // Name muss exakt HC_QUELLE in lib/healthConnect/abbildung.ts entsprechen.
  "Health Connect",
  // Google Health ist wie Apple Health ein Sammler: Fitbit und Pixel Watch
  // schreiben direkt hinein, alles andere (Zepp, Samsung, Xiaomi) kommt ueber
  // Health Connect weitergereicht. Deshalb neben Apple Health und unter den
  // Uhren, die selbst messen. Der Name muss exakt GOOGLE_HEALTH_SOURCE in
  // lib/googleHealth.ts entsprechen.
  "Google Health",
  // Strava steht hier nicht: seine Einheiten sieht nur der Athlet, sie werden mit
  // nichts zusammengefuehrt (lib/stravaGrenze.ts). Aeltere gespeicherte Reihenfolgen
  // mit "Strava" wirft resolveSourceOrder als unbekannt aus.
];

/**
 * Loest die gespeicherte Wunsch-Reihenfolge eines Athleten auf.
 *
 * Zwei Regeln, beide wichtig:
 *
 *  1. Unbekannte Eintraege fliegen raus (Altbestand, Tippfehler, eine Quelle,
 *     die es nicht mehr gibt) — sonst wuerde eine tote Zeichenkette echte
 *     Quellen nach hinten schieben.
 *  2. Eine Quelle, die in der gespeicherten Liste FEHLT, haengt hinten an
 *     statt zu verschwinden. Ohne diese Regel waere jede kuenftig ergaenzte
 *     Quelle fuer alle Athleten, die ihre Reihenfolge einmal gespeichert
 *     haben, stillschweigend unsichtbar — der Fehler faellt erst auf, wenn
 *     jemand seine Daten vermisst.
 *
 * Dass eine neu dazugekommene Quelle damit zunaechst HINTER Strava landet, ist
 * bewusst in Kauf genommen: eine gespeicherte Reihenfolge ist eine bewusste
 * Entscheidung des Athleten, und die darf ein Update nicht eigenmaechtig
 * umsortieren. Auf /verbindungen erscheint sie sichtbar am Ende der Liste und
 * ist mit zwei Klicks nach oben geschoben.
 *
 * Die Eingabe wird bewusst NICHT dem Typ geglaubt: die Spalte ist `jsonb`, und
 * Postgres nimmt dort auch ein Objekt, eine Zahl oder `true` an — Drizzle
 * typisiert nur zur Uebersetzungszeit. Ein einziger solcher Wert haette diese
 * Funktion werfen lassen, und sie laeuft in getAthleteProfile, also auf
 * praktisch jeder authentifizierten Seite: das Konto waere komplett vom Netz.
 * Deshalb `Array.isArray` statt `?? []`.
 */
export function resolveSourceOrder(gespeichert?: unknown): string[] {
  const bekannt = new Set(DEFAULT_SOURCE_PRIORITY);
  const out: string[] = [];
  for (const eintrag of Array.isArray(gespeichert) ? gespeichert : []) {
    if (typeof eintrag !== "string") continue;
    if (!bekannt.has(eintrag)) continue;
    if (out.includes(eintrag)) continue;
    out.push(eintrag);
  }
  for (const quelle of DEFAULT_SOURCE_PRIORITY) {
    if (!out.includes(quelle)) out.push(quelle);
  }
  return out;
}

/**
 * Setzt `quelle` direkt vor (`hoch`) bzw. hinter (`runter`) `nachbar`.
 *
 * WARUM NICHT "EINEN PLATZ WEITER": auf /verbindungen sind nur Quellen
 * sichtbar, die verbunden sind oder Daten haben — zwischen zwei sichtbaren
 * Zeilen koennen also unsichtbare stehen. Ein Schritt um genau einen Platz in
 * der VOLLEN Liste tauschte dann mit einer unsichtbaren Quelle, und der Klick
 * sah wirkungslos aus. Bei der haeufigsten echten Konfiguration (nur Garmin
 * und Strava, dazwischen vier ungenutzte) waren das vier Klicks ohne jede
 * sichtbare Aenderung, bevor beim fuenften etwas passierte.
 *
 * Ausschneiden und Einfuegen statt Tausch: ein Tausch ueber die Luecke hinweg
 * haette die Gegenseite ans andere Ende geworfen (Garmin ploetzlich hinter
 * Polar, Whoop und Oura, die noch gar nichts liefern). So behalten alle
 * uebrigen Quellen ihre relative Reihenfolge.
 *
 * Gibt `null` zurueck, wenn nichts zu tun ist oder die Eingabe nicht
 * zusammenpasst — der Aufrufer speichert dann nichts, statt eine verdrehte
 * Liste zu schreiben.
 */
export function verschiebeQuelle(
  reihenfolge: string[],
  quelle: string,
  nachbar: string,
  richtung: "hoch" | "runter",
): string[] | null {
  const i = reihenfolge.indexOf(quelle);
  const n = reihenfolge.indexOf(nachbar);
  if (i === -1 || n === -1 || i === n) return null;
  // Der Nachbar muss auf der Seite liegen, in die verschoben werden soll —
  // sonst ist das Formular manipuliert und wuerde die Liste verdrehen.
  if (richtung === "hoch" ? n > i : n < i) return null;

  const neu = reihenfolge.filter((q) => q !== quelle);
  const nachIndex = neu.indexOf(nachbar);
  neu.splice(richtung === "hoch" ? nachIndex : nachIndex + 1, 0, quelle);
  return neu;
}

/**
 * Rang einer Quelle in einer Reihenfolge. Unbekanntes landet hinten, statt
 * versehentlich ganz vorne (indexOf liefert -1, und -1 sortiert vor 0).
 */
export function quellenRang(reihenfolge: string[], quelle: string): number {
  const i = reihenfolge.indexOf(quelle);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

/**
 * Die vollstaendige Reihenfolge inklusive "Manuell" — und zwar GANZ VORNE.
 *
 * Eine von Hand eingetragene Angabe ist eine bewusste Aussage des Athleten
 * ("hab nur 5 Stunden geschlafen", "das war ein Fussballmatch, kein Lauf") und
 * schlaegt deshalb jede Messung. Das war fuer Gesundheitsdaten schon so und
 * gilt jetzt auch fuer Aktivitaeten — vorher stand "Manuell" dort mitten in
 * der Geraeteliste, was dieselbe Angabe je nach Datenart unterschiedlich
 * gewichtete.
 *
 * Zu verlieren gibt es dabei nichts: fehlende Messwerte (Puls, Pace, Distanz)
 * werden feldweise aus der Geraetezeile nachgezogen, die manuelle Zeile
 * bestimmt nur Titel, Art und die Werte, die sie selbst traegt.
 */
export function mitManuell(reihenfolge: string[]): string[] {
  return [MANUAL_SOURCE, ...reihenfolge.filter((q) => q !== MANUAL_SOURCE)];
}

/**
 * Sortiert beliebige Zeilen nach der Quellen-Reihenfolge — stabil, damit
 * gleichrangige Zeilen ihre Eingangsreihenfolge behalten (sonst haenge das
 * Ergebnis von der Datenbank-Sortierung ab, und der Prompt-Cache waere
 * entwertet).
 */
export function sortiereNachQuelle<T>(items: T[], quelleVon: (item: T) => string, reihenfolge: string[]): T[] {
  return items
    .map((item, i) => ({ item, i }))
    .sort((a, b) => {
      const ra = quellenRang(reihenfolge, quelleVon(a.item));
      const rb = quellenRang(reihenfolge, quelleVon(b.item));
      return ra === rb ? a.i - b.i : ra - rb;
    })
    .map((x) => x.item);
}

/**
 * Die eine Quelle, die angezeigt wird, wenn der Athlet nicht selbst umschaltet:
 * die hoechstpriorisierte unter den tatsaechlich vorhandenen.
 *
 * "Manuell" gewinnt hier bewusst NICHT — sonst haette ein einzelner von Hand
 * nachgetragener Wert die ganze Geraetequelle verdraengt. Manuelle Angaben
 * werden stattdessen ueberall feldweise ergaenzt (siehe lib/repo.ts).
 */
export function waehlePrimaerquelle(vorhanden: string[], reihenfolge: string[]): string | undefined {
  // Zusatzquellen sind hier aus demselben Grund draussen wie "Manuell", nur
  // schaerfer: eine Indoor-Plattform als Primaerquelle wuerde saemtliche
  // Laeufe und Aussenfahrten ausblenden (siehe ZUSATZ_QUELLEN oben).
  const geraete = vorhanden.filter((q) => q !== MANUAL_SOURCE && !istZusatzQuelle(q));
  if (geraete.length > 0) return sortiereNachQuelle(geraete, (q) => q, reihenfolge)[0];
  // Nur Zusatz- und/oder manuelle Quellen vorhanden. Dann gewinnt die
  // Zusatzquelle vor "Manuell" — nicht aus Rangfolge, sondern damit das
  // Ergebnis nicht von der Eingabereihenfolge abhaengt (der Prompt-Cache
  // haengt an byte-gleichen Antworten). Sichtbar sind ohnehin beide, weil
  // IMMER_MITLESEN sie in getActivities zusammenfuehrt.
  return vorhanden.find((q) => q !== MANUAL_SOURCE) ?? vorhanden[0];
}
