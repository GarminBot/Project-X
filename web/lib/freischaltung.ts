// Freischaltung mit eigenem Enddatum — die Regeln und die Nachricht.
//
// ── WOHER ──────────────────────────────────────────────────────────────────
//
// Fynn, 09.11.2026: "bau für mich ein dass ich leute für eine custom
// zeitspanne freischalten kann. der user soll dann eine custom nachricht
// bekommen dass sein konto bis zum festgelegten zeitpunkt freigeschalten ist
// und nachher mit einem abo verlängert werden kann". Bis dahin kannte /admin
// nur "dauerhaft" und "60 Tage", und der Athlet erfuhr von keinem der beiden
// etwas. Anlass war Oscar: die Probezeit war seit dem 20.10. vorbei, und Oscar
// sollte 30 Tage bekommen.
//
// ── IMPORTFREI ─────────────────────────────────────────────────────────────
//
// Das Formular auf /admin (components/admin/FreischaltungBis.tsx) rechnet mit
// denselben Funktionen wie der Server: Datum pruefen, Nachricht vorschlagen,
// Datum im Text tauschen. Deshalb zieht dieses Modul nur lib/time.ts und
// lib/vorname.ts, die beide selbst nichts importieren. Gesetzt und zugestellt
// wird in lib/freischaltungAblauf.ts.
//
// ── WAS DAS DATUM HEISST ───────────────────────────────────────────────────
//
// "Bis und mit": der gewaehlte Tag ist der letzte freie Tag, gezaehlt im
// Kalender des Athleten. So liest probezeitLage (lib/probezeit.ts) die Spalte
// probezeit_frei_bis, und so steht es in der Nachricht.

import { shiftIsoDate } from "./time";
import { vorname } from "./vorname";

/** So weit voraus schlaegt das Formular das Ende vor (Oscar, 09.11.2026). */
export const FREISCHALTUNG_VORSCHLAG_TAGE = 30;

/** Die Knoepfe neben dem Datumsfeld: Tage ab heute. 60 war bis zum 09.11.2026 der einzige Knopf. */
export const FREISCHALTUNG_SCHNELLWAHL = [14, 30, 60, 90] as const;

/**
 * Hoechstens so weit voraus. Was laenger frei sein soll, ist "dauerhaft"
 * (eigener Knopf). Die Grenze faengt vor allem ein vertipptes Jahr ab.
 */
export const FREISCHALTUNG_MAX_TAGE = 366;

/** Telegram nimmt 4096 Zeichen je Nachricht; eine Freischaltung braucht keinen Brief. */
export const FREISCHALTUNG_NACHRICHT_MAX = 2000;

/** Die Art in sent_notifications (lib/athletenMeldung.ts). */
export const FREISCHALTUNG_ART = "freischaltung";

const ISO_TAG = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Ein echter Kalendertag? "2026-12-09" ja, "2026-02-30" und "9.12.2026" nicht. */
export function istIsoTag(s: string): boolean {
  const m = ISO_TAG.exec(s);
  if (!m) return false;
  const [j, mo, t] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(j, mo - 1, t));
  return d.getUTCFullYear() === j && d.getUTCMonth() === mo - 1 && d.getUTCDate() === t;
}

/** Kalendertage von `vonIso` bis `bisIso` — ueber Date.UTC, damit die Zeitumstellung keinen Tag verschluckt. */
export function tageBis(vonIso: string, bisIso: string): number {
  const [y1, m1, d1] = vonIso.split("-").map(Number);
  const [y2, m2, d2] = bisIso.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86_400_000);
}

export type BisPruefung = { ok: true; tage: number } | { ok: false; fehler: string };

/**
 * Taugt `bisIso` als letzter freier Tag? `heuteIso` ist HEUTE IN DER ZONE DES
 * ATHLETEN: sein Kalender entscheidet, wann der Tag vorbei ist.
 *
 * `tage` zaehlt wie probezeitLage ("noch 30 Tage"): bis und mit dem 9.12.
 * sind es am 9.11. dreissig Tage nach heute.
 */
export function pruefeFreischaltungBis(bisIso: string, heuteIso: string): BisPruefung {
  if (!istIsoTag(bisIso)) return { ok: false, fehler: "Kein gültiges Datum." };
  const tage = tageBis(heuteIso, bisIso);
  if (tage < 1) return { ok: false, fehler: "Das Ende muss nach heute liegen." };
  if (tage > FREISCHALTUNG_MAX_TAGE) return { ok: false, fehler: `Höchstens ${FREISCHALTUNG_MAX_TAGE} Tage. Für länger gibt es „dauerhaft“.` };
  return { ok: true, tage };
}

/** Der Vorschlag im Formular: heute plus FREISCHALTUNG_VORSCHLAG_TAGE. */
export function vorschlagBis(heuteIso: string): string {
  return shiftIsoDate(heuteIso, FREISCHALTUNG_VORSCHLAG_TAGE);
}

const WOCHENTAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

/**
 * "Mittwoch, 9. Dezember 2026".
 *
 * Von Hand statt mit Intl: Server und Browser muessen GENAU dieselbe
 * Zeichenkette bauen. Der Server schreibt sie in den Vorschlag, der Browser
 * sucht sie dort, wenn ein anderes Datum gewaehlt wird (tauscheDatum). Mit
 * Intl haengt das an der ICU-Version beider Seiten.
 */
export function datumLang(iso: string): string {
  const [j, m, t] = iso.split("-").map(Number);
  const wochentag = new Date(Date.UTC(j, m - 1, t)).getUTCDay();
  return `${WOCHENTAGE[wochentag]}, ${t}. ${MONATE[m - 1]} ${j}`;
}

/**
 * Der Vorschlag fuer die Nachricht. Der Betreiber kann ihn im Formular frei
 * aendern; gesendet wird, was dort steht.
 *
 * Inhalt nach Fynns Auftrag: bis wann das Konto frei ist und dass es danach
 * mit einem Abo weitergeht. Unterschrieben mit dem Vornamen dessen, der
 * freischaltet (Betreiber oder Mitgruender, lib/rollen.ts): in Telegram kommt
 * die Nachricht vom Coach-Bot, und ohne Unterschrift laese sie sich wie ein
 * Satz des Coachs.
 */
export function freischaltungNachricht(p: { name: string | null; bisIso: string; appHost: string; absender: string | null }): string {
  const v = vorname(p.name);
  const von = vorname(p.absender);
  return [
    v ? `Hallo ${v}` : "Hallo",
    `Dein Konto ist bis und mit **${datumLang(p.bisIso)}** freigeschaltet. Bis dahin steht dir alles offen, auch der Coach, ohne Abo und ohne Kosten.`,
    `Danach kannst du dein Konto mit einem Abo verlängern, in der App unter „Abo“ (${p.appHost}/abo).`,
    von ? `— ${von} von Sniixx` : "— Sniixx",
  ].join("\n\n");
}

/**
 * Ein anderes Datum gewaehlt: der Text bekommt es an jeder Stelle, an der das
 * alte stand. Auch in einem Text, den der Betreiber schon umgeschrieben hat —
 * solange das Datum darin noch in derselben Form steht. Steht es nicht mehr
 * darin, bleibt der Text, wie er ist (`getauscht: false`), und das Formular
 * sagt es.
 */
export function tauscheDatum(text: string, altIso: string, neuIso: string): { text: string; getauscht: boolean } {
  if (!istIsoTag(altIso) || !istIsoTag(neuIso)) return { text, getauscht: false };
  const alt = datumLang(altIso);
  if (!text.includes(alt)) return { text, getauscht: false };
  return { text: text.split(alt).join(datumLang(neuIso)), getauscht: true };
}

/** Steht das Datum in der Form drin, die der Vorschlag benutzt? Nur ein Hinweis im Formular, keine Sperre. */
export function nenntDatum(text: string, bisIso: string): boolean {
  return istIsoTag(bisIso) && text.includes(datumLang(bisIso));
}
