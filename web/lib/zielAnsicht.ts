// «Dein Ziel» auf der Analyse-Seite (R-134): «Der Athlet sieht jederzeit, wohin der Plan führt»
// (Fynns Auftrag vom 22.12.2026). Dieselbe Ziellage und dieselben Zahlen wie im Chat
// (lib/ziellage.ts, lib/zielleiter.ts), hier nur auf Zellen und Saetze verteilt.
//
// In den Tagen vor einem Wettkampf (sperrfensterTage) zeigt die Seite, was zu erwarten ist und wie
// das Rennen einzuteilen ist, nicht, was zum Ziel fehlt (R-133): ungefragt wertet auch die App es
// nicht ab.
//
// Rein, ohne Datenbank.

import type { EigenePrognoseLage } from "./eigenePrognose";
import { tempospanneText, zeitspanneText, zielzeitText } from "./prognoseSpanne";
import type { PrognoseKennzahl } from "./prognoseVerlauf";
import { STARTWERTE } from "./startwerte";
import { gleichesZiel, RENNEN_IM_KONTEXT, type Rennlage, type ZielArt, type Ziellage } from "./ziellage";
import { abstandSatz, einteilungSatz, herkunftText, inMonaten, leiterTeile, massText, renntagSatz, spannenText, stufenSatz, zielwertText, zielwertVon, type Leiterteile, type Zielleiter } from "./zielleiter";

const Z = STARTWERTE.zielleiter;

/** Eine Zelle in der Form der Analyse-Seite (components/analytics/klartext/Rahmen.tsx, Kennzahl). */
export type Zielzelle = { label: string; wert: string | null; einheit?: string; notiz?: string | null; leerGrund?: string };
export type Zielkarte = { titel: string | null; zellen: Zielzelle[]; saetze: string[] };
/** `hinweis`: es gibt nichts zu rechnen, und er kann das aendern. */
export type Zielansicht = { karten: Zielkarte[]; hinweis: string | null };

const kurzDatum = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const wann = (tage: number) => (tage === 0 ? "heute" : tage === 1 ? "morgen" : `in ${tage} Tagen`);

/** «1:35 bis 1:46 h» wird «1:35–1:46» mit der Einheit «h»: in der Zelle zaehlt jeder Buchstabe. */
function zelle(text: string): Pick<Zielzelle, "wert" | "einheit"> {
  const m = /^(.*\S) (h|W)$/.exec(text);
  const wert = (m ? m[1] : text).replace(" bis ", "–");
  return m ? { wert, einheit: m[2] } : { wert };
}

/**
 * Die Leiter eines Ziels oder eines Wettkampfs. `still`: ein Wettkampf steht vor der Tuer, dann nur
 * Ziel und Standort, ohne Abstand, Stufen und Urteil ueber die Tests. `nurRenntag`: dasselbe Ziel steht
 * schon da, neu ist nur der Renntag.
 */
function leiterkarte(l: Zielleiter, o: { titel: string | null; zielArt?: ZielArt; testSaetze?: readonly string[]; still: boolean; nurRenntag?: boolean }): Zielkarte {
  const wert = zielwertVon(l.ziel);
  const was = massText(l.ziel);
  const zellen: Zielzelle[] = [];
  if (wert != null) zellen.push({ label: "Ziel", ...zelle(zielwertText(l.ziel, wert)), notiz: o.titel ? was : l.renntag ? `${was} am ${kurzDatum(l.renntag.datum)}` : `${was}, ohne Datum` });
  const mitRenntag = l.renntag != null && l.amRenntag != null && renntagSatz(l) !== "";
  const amRenntag: Zielzelle[] = mitRenntag && l.amRenntag ? [{ label: "Am Renntag", ...zelle(spannenText(l.ziel, l.amRenntag)), notiz: "wenn das Training läuft wie geplant" }] : [];
  if (o.nurRenntag) return { titel: o.titel, zellen: [...zellen, ...amRenntag], saetze: mitRenntag || o.still ? [] : [renntagSatz(l)].filter(Boolean) };
  zellen.push(
    l.standort
      ? { label: "Standort heute", ...zelle(spannenText(l.ziel, l.standort)), notiz: `${wert == null ? `${was}, ` : ""}${herkunftText(l.standort)}` }
      : { label: "Standort heute", wert: null, leerGrund: "Test fehlt", notiz: wert == null ? was : null },
  );
  const erste = l.stufen[0];
  if (!o.still && erste && (l.lage === "ohneZahl" || l.stufen.length > 1)) zellen.push({ label: "Nächste Stufe", ...zelle(zielwertText(l.ziel, erste.wert)), notiz: inMonaten(erste.monate) });
  zellen.push(...amRenntag);

  const saetze: string[] = [];
  if (!l.standort) saetze.push("Für den Standort braucht es zuerst einen Test.");
  if (!o.still) {
    if (o.zielArt === "massstab") saetze.push(`Dein Ziel hat keine Zahl. Gemessen wird es hier an ${was === "FTP" ? "deiner FTP" : was}.`);
    else if (o.zielArt === "strecke") saetze.push(`Dein Ziel nennt keine ${was === "FTP" ? "Zahl" : "Zeit"}, darum steht hier nur die nächste Stufe.`);
    if (l.standort) saetze.push(abstandSatz(l), l.lage === "aufbau" || l.lage === "weit" ? stufenSatz(l) : "", mitRenntag ? "" : renntagSatz(l));
    saetze.push(...(o.testSaetze ?? []));
  }
  return { titel: o.titel, zellen, saetze: saetze.filter(Boolean) };
}

const NACH_ANSTRENGUNG = "Teil dir das Rennen nach Anstrengung ein: verhalten los, gleichmässig weiter, erst im letzten Drittel zulegen.";

/** Der Wettkampf der naechsten Tage: Spanne und Einteilung, kein Vergleich mit dem Ziel. */
function rennkarte(r: Rennlage): Zielkarte {
  const titel = `${r.name}, ${kurzDatum(r.date)} (${wann(r.tage)})`;
  const e = r.einteilung;
  const zellen: Zielzelle[] = [];
  if (r.zielSek != null) zellen.push({ label: "Ziel", ...zelle(zielzeitText(r.zielSek)), notiz: r.strecke?.label ?? null });
  if (e) zellen.push({ label: "Zu erwarten", ...zelle(zeitspanneText(e.spanne)), notiz: `${tempospanneText(e.spanne)}, flache Strecke` });
  const satz = e
    ? `Einteilung: ${einteilungSatz(e)}`
    : !r.strecke
      ? "Die Strecke steht noch nicht fest. Schreib dem Coach Distanz und Zielzeit, dann steht hier eine Einteilung."
      : (r.strecke.hoehenmeterJeKm ?? 0) > Z.maxHoehenmeterJeKm
        ? `Bei so vielen Höhenmetern gibt es keine gerechnete Zeit. ${NACH_ANSTRENGUNG}`
        : `Für eine gerechnete Zeit fehlt noch eine Grundlage. ${NACH_ANSTRENGUNG}`;
  return { titel, zellen, saetze: [satz] };
}

export function zielansicht(z: Ziellage): Zielansicht {
  const s = z.sperrfenster;
  const still = s != null;
  const karten: Zielkarte[] = [];
  const imFenster = s ? z.rennen.find((r) => r.date === s.date && r.name === s.name) : undefined;
  if (imFenster) karten.push(rennkarte(imFenster));
  // Nennt der Zieltext das Datum des Rennens, ist es dasselbe Ziel: einmal reicht.
  if (z.leiter && !(imFenster && z.leiter.renntag?.datum === imFenster.date)) karten.push(leiterkarte(z.leiter, { titel: null, zielArt: z.zielArt, testSaetze: z.testSaetze, still }));
  for (const r of z.rennen.filter((x) => x !== imFenster && x.leiter && x.date !== z.leiter?.renntag?.datum).slice(0, RENNEN_IM_KONTEXT)) {
    const nurRenntag = gleichesZiel(z, r);
    const karte = leiterkarte(r.leiter as Zielleiter, { titel: `${r.name}, ${kurzDatum(r.date)}`, still, nurRenntag });
    // Weder eine Spanne noch ein Satz zum Renntag: dann sagt die Karte nichts, was nicht schon dasteht.
    if (!nurRenntag || karte.saetze.length > 0 || karte.zellen.some((x) => x.label === "Am Renntag")) karten.push(karte);
  }
  const hinweis = z.zielVorbei
    ? `In deinem Ziel steht ein Datum, das vorbei ist (${kurzDatum(z.zielVorbei)}). Sag dem Coach, was als Nächstes kommt.`
    : z.zielArt === "leer" && karten.length === 0
      ? "Du hast noch kein Ziel eingetragen. Sag dem Coach, worauf du hinarbeitest."
      : null;
  return { karten, hinweis };
}

/**
 * Dasselbe als Text, fuer die Zusammenfassung nach den ersten zwei Wochen (lib/kalibrierungPflege.ts):
 * zuerst ein Ziel mit einer Zahl, ob im Zieltext oder am Wettkampf, sonst das erste, das zu rechnen ist.
 * Kurz vor einem Wettkampf nur der Standort: ungefragt wertet auch diese Nachricht das Ziel nicht ab.
 */
export function zielteile(z: Ziellage): Leiterteile {
  const leitern = [z.leiter, ...z.rennen.map((r) => r.leiter)].filter((l): l is Zielleiter => l != null);
  const l = leitern.find((x) => zielwertVon(x.ziel) != null) ?? leitern[0];
  if (!l) return { standort: "", abstand: "", stufen: "" };
  return z.sperrfenster ? { ...leiterTeile(l), abstand: "", stufen: "" } : leiterTeile(l);
}

/** Woran die Ansicht rechnet, fuer die Quellenangabe: aus den Laeufen, aus der FTP oder beides. */
export function zielGrundlage(z: Ziellage): { laeufe: boolean; ftp: boolean } {
  const rad = z.leiter?.ziel.art === "rad" || z.leiter?.ziel.art === "ftp";
  return { laeufe: Boolean((z.leiter?.standort && !rad) || z.rennen.some((r) => r.leiter?.standort || r.einteilung)), ftp: Boolean(rad && z.leiter?.standort) };
}

/** Die Prognose-Zellen mit ihrer Spanne vorne in der Notiz. Ohne heutige Prognose unveraendert. */
export function mitSpannen(zellen: readonly PrognoseKennzahl[], lage: EigenePrognoseLage): PrognoseKennzahl[] {
  if (!lage.ok) return [...zellen];
  const spanne = new Map(lage.prognose.distanzen.map((d) => [d.key, zeitspanneText(d)]));
  return zellen.map((k) => (k.wert != null && spanne.has(k.key) ? { ...k, notiz: [spanne.get(k.key), k.notiz].filter(Boolean).join(" · ") } : { ...k }));
}
