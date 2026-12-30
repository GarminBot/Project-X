// Was vom Gedaechtnis bei JEDER Nachricht im Gespraech dabei ist, und was zur Frage dazukommt
// (R-131, Fynns Auftrag «Stabilisierung nach Audit»: unter 5'000 Zeichen im Kontext).
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
//
// Bis Dezember 2026 ging bei voller Tiefe alles Gueltige mit, bis 30'000 Zeichen: bei einem
// Konto 18'300, davon ein Drittel Protokolle ueber Einstellungen und Koerperanalysen als Text.
// Die gueltige Abmachung stand irgendwo dazwischen, und der Coach las daran vorbei.
//
// ── WIE NICHTS VERGESSEN GEHT ────────────────────────────────────────────────
//
// Weniger Text darf nicht heissen, dass er etwas nicht mehr weiss. Deshalb der Reihe nach:
//   1. Passt alles Gueltige hinein, steht alles ganz da. Das gilt fuer die meisten Konten.
//   2. Sonst stehen lange Eintraege mit ihrem Kern da («…»). Aerztliches, Gesundheit und
//      Abmachungen bleiben auch ueber die Grenze hinaus.
//   3. Was dann noch gilt, steht als Stichwort im Verzeichnis: der Coach weiss, dass es etwas
//      gibt, und liest es mit manage_memory nach.
//   4. Fragt der Athlet danach, kommt der ganze Eintrag dazu (passendesGedaechtnis), auch ein
//      ueberholter (mit Marke) und die Stelle aus einem aelteren Dokument.
// Ersetztes kommt nie, auch nicht auf eine Frage (S-24). Die Planung hat ihre eigene, grosse
// Auswahl (planungsGedaechtnis in memory.ts): sie kann nichts nachlesen.
//
// Rein, ohne Datenbank.

import type { MemoryEntry } from "../repo";
import { STARTWERTE } from "../startwerte";
import { istDaueraussage, istGemerkt, MERK_SOURCE } from "./episodisch";
import {
  etikett,
  istDokumentEintrag,
  kern,
  kurzThema,
  ohneEtikett,
  protokollSatz,
  spaeterGeaendert,
  standVon,
  ueberholtVermerk,
  type GedaechtnisStand,
} from "./gedaechtnisStruktur";
import { gehtVollstaendigAufIn, kategorisiere, unterscheidendeWoerter, type MemorySelection } from "./memory";
import { regelArt } from "./regelErkennung";
import { flach, themen } from "./themen";

const TAG_MS = 86_400_000;
const G = STARTWERTE.gedaechtnis;
const isoTag = (d: Date) => d.toISOString().slice(0, 10);
const tagesbeginn = (ms: number) => Math.floor(ms / TAG_MS) * TAG_MS;

type Posten = { e: MemoryEntry; index: number; stand: GedaechtnisStand };

const posten = (memory: readonly MemoryEntry[], jetzt: number): Posten[] => memory.map((e, index) => ({ e, index, stand: standVon(e, jetzt) }));

/** Was er NICHT soll oder will, und wo eine Grenze liegt. Fehlt so ein Satz, schlaegt der Coach genau das vor. */
const NEIN = /\b(?:kein|keine|keinen|keinem|keiner|nie|niemals|vermeiden|verzicht\w*|vertraegt|reizt|maximal|hoechstens)\b/;

/** Die Reihenfolge im festen Teil. Bis und mit GARANTIERT faellt nichts wegen der Laenge weg. */
const GARANTIERT = 2;
function rang(p: Posten): number {
  if (p.stand.urheber === "arzt") return 0;
  const kategorie = kategorisiere(p.e.content);
  if (kategorie === "gesundheit") return 1;
  if (p.stand.art === "verlauf") return 8;
  if (p.stand.art === "abmachung" || kategorie === "termin" || istDaueraussage(p.e.content) || NEIN.test(flach(ohneEtikett(p.e.content)))) return 2;
  if (p.stand.art === "ausruestung") return 3;
  if (kategorie === "ernaehrung") return 4;
  if (kategorie === "ziel") return 5;
  if (p.stand.art === "pruefpunkt") return 6;
  return istGemerkt(p.e.source) || p.e.source === "manual" || p.e.source === "onboarding" ? 7 : 8;
}

/** Was der Merk-Lauf geholt hat und der Code pruefen koennte: der Coach soll die feste Regel setzen. */
function regelVermerk(p: Posten): string {
  if (p.stand.abgelaufen || !(p.e.source === MERK_SOURCE || p.e.source.startsWith("plan:Chat"))) return "";
  const art = regelArt(p.e.content);
  if (art === "festeRegeln") return " [eine Regel: steht sie nicht unter «Feste Regeln», setz sie mit update_athlete_settings festeRegeln]";
  if (art === "makroplan") return " [ein Makroplan: stehen die Wochen nicht im Wochenskelett, setz sie mit update_athlete_settings makroplan]";
  return "";
}

/** «- [Abmachung, von ihm, 2026-03-22, Doppeltage] …», dahinter, was sich seither geaendert hat. */
function zeile(p: Posten, memory: readonly MemoryEntry[], max: number): string {
  const kopf = [etikett(p.e, p.stand), isoTag(p.e.createdAt), p.e.thema?.trim()].filter(Boolean).join(", ");
  const danach = p.stand.abgelaufen ? null : spaeterGeaendert(p.e, memory);
  return (
    `- [${kopf}] ${kern(ohneEtikett(p.e.content).replace(/\s*\n\s*/g, " "), max)}` +
    (danach ? ` [danach geaendert, ${isoTag(danach.createdAt)}: ${kern(protokollSatz(danach), G.nachtragZeichen)}]` : "") +
    (p.stand.abgelaufen ? ueberholtVermerk(p.e, p.stand) : "") +
    regelVermerk(p)
  );
}

const dokumentName = (e: MemoryEntry) => e.source.replace(/^[a-z]+:\s*/, "").trim() || "Dokument";
const istFrisch = (e: MemoryEntry, jetzt: number) => jetzt - e.createdAt.getTime() <= G.dokumentFrischTage * TAG_MS;

/** Ein aelteres Dokument: Name und Anfang, und wie man an den Rest kommt. */
const dokumentKurz = (e: MemoryEntry) =>
  `- [Dokument, ${isoTag(e.createdAt)}] «${dokumentName(e)}», Anfang: ${kern(e.content.replace(/\s+/g, " "), G.dokumentKurzZeichen)}`;

const HINWEIS =
  "(«von ihm»: er hat es so gesagt. Bei allem anderen sag nie, er habe es so festgelegt. «…»: gekuerzt, ganz mit manage_memory 'list' und match.)";

/**
 * Der feste Teil. Haengt NICHT von der Frage ab, damit er im Cache bleibt.
 * `memory` neueste zuerst, wie getMemoryEntries es liefert.
 */
export function gespraechsGedaechtnis(memory: readonly MemoryEntry[], jetztRoh = Date.now()): MemorySelection & { ganz: Set<string> } {
  // Auf den Tag gerundet: sonst kippt die Auswahl zwischen zwei Nachrichten und mit ihr der Cache.
  const jetzt = tagesbeginn(jetztRoh);
  if (memory.length === 0) {
    return { eintraege: [], text: "Noch nichts hinterlegt.", ausgewaehlt: 0, gesamt: 0, entdoppelt: 0, abgelaufen: 0, zeichen: 0, ganz: new Set() };
  }
  // Ein Dokument bleibt, auch wenn alle Daten darin vorbei sind: ein Laborbericht vom Oktober ist
  // nicht ueberholt, er ist vom Oktober. Bis Dezember 2026 fehlte er im Chat schon am Tag des Hochladens.
  const gueltig = posten(memory, jetzt).filter((p) => !p.stand.abgelaufen || (istDokumentEintrag(p.e) && !p.stand.ersetzt));

  // Wiederholungen: nur, was ganz in einem neueren derselben Kategorie aufgeht.
  const einmal: { p: Posten; woerter: Set<string>; kategorie: string }[] = [];
  for (const p of gueltig) {
    const woerter = unterscheidendeWoerter(ohneEtikett(p.e.content));
    const kategorie = kategorisiere(p.e.content);
    const doppelt = !istDokumentEintrag(p.e) && einmal.some((x) => x.kategorie === kategorie && !istDokumentEintrag(x.p.e) && gehtVollstaendigAufIn(woerter, x.woerter));
    if (!doppelt) einmal.push({ p, woerter, kategorie });
  }
  const dokumente = einmal.filter((x) => istDokumentEintrag(x.p.e)).map((x) => x.p);
  const notizen = einmal.filter((x) => !istDokumentEintrag(x.p.e)).map((x) => x.p);

  // Ein frisches Dokument ganz, denn gerade besprechen sie es. Es zaehlt nicht zum festen Teil
  // und verdraengt keine Notiz. Passt es nicht mehr ganz hinein, steht nur sein Anfang da.
  const ganz = new Set<string>();
  let dokumentZeichen = 0;
  const lang: string[] = [];
  const kurz: string[] = [];
  for (const p of dokumente) {
    const laenge = Math.min(p.e.content.length, G.dokumentVollZeichen);
    if (istFrisch(p.e, jetzt) && dokumentZeichen + laenge <= G.dokumenteZeichen) {
      const text = p.e.content.length > G.dokumentVollZeichen ? `${p.e.content.slice(0, G.dokumentVollZeichen)}…` : p.e.content;
      lang.push(`- [Dokument, ${isoTag(p.e.createdAt)}] ${text}${regelVermerk(p)}`);
      ganz.add(p.e.id);
      dokumentZeichen += laenge;
    } else kurz.push(dokumentKurz(p.e) + regelVermerk(p));
  }

  const sortiert = notizen.map((p) => ({ p, rang: rang(p) })).sort((a, b) => a.rang - b.rang || a.p.index - b.p.index);
  // Koerperanalysen als Text gehoeren nicht in jede Nachricht: nur ihr Stichwort, der Rest auf Nachfrage.
  const kandidaten = sortiert.filter((k) => k.p.stand.art !== "messwert").map((k) => ({ ...k, text: zeile(k.p, memory, G.eintragZeichen) }));
  const summe = (xs: readonly string[]) => xs.reduce((s, x) => s + x.length + 1, 0);
  const passtAlles = summe(kandidaten.map((k) => k.text)) + summe(kurz) <= G.grundZeichen;
  const drin: typeof kandidaten = [];
  let zeichen = summe(kurz);
  for (const k of kandidaten) {
    const text = passtAlles ? k.text : zeile(k.p, memory, G.kernZeichen);
    const max = k.rang <= GARANTIERT ? G.garantiertZeichen : G.grundZeichen - (passtAlles ? 0 : G.verzeichnisZeichen);
    if (zeichen + text.length + 1 > max) continue;
    drin.push({ ...k, text });
    zeichen += text.length + 1;
    if (ohneEtikett(k.p.e.content).length <= (passtAlles ? G.eintragZeichen : G.kernZeichen)) ganz.add(k.p.e.id);
  }

  // Das Verzeichnis: was gilt, aber nicht dasteht, das Wichtigste zuerst. Messungen teilen sich ein
  // Stichwort, sonst fuellen zehn Koerperanalysen es allein.
  const drinIds = new Set(drin.map((k) => k.p.e.id));
  const rest = sortiert.map((k) => k.p).filter((p) => !drinIds.has(p.e.id));
  const messungen = rest.filter((p) => p.stand.art === "messwert");
  const einzeln = messungen.length > 1 ? rest.filter((p) => p.stand.art !== "messwert") : rest;
  const stichworte = messungen.length > 1 ? [`${messungen.length} Messungen, die neuste vom ${isoTag(messungen[0].e.createdAt)}`] : [];
  let alleGenannt = true;
  for (const t of new Set(einzeln.map((p) => kurzThema(p.e)))) {
    alleGenannt = stichworte.join(" · ").length + t.length + 3 <= G.verzeichnisZeichen;
    if (!alleGenannt) break;
    stichworte.push(t);
  }
  const verzeichnis =
    rest.length > 0
      ? `Gilt auch, hier nur als Stichwort (${rest.length}; Text mit manage_memory 'list' und match): ${stichworte.join(" · ")}${alleGenannt ? "" : " · …"}`
      : "";

  const text = [...drin.map((k) => k.text), ...lang, ...kurz, verzeichnis].filter(Boolean).join("\n");
  const eintraege = [...drin.map((k) => k.p), ...dokumente].sort((a, b) => a.index - b.index).map((p) => p.e);
  return {
    eintraege,
    text: text ? `${text}\n${HINWEIS}` : "Nichts, was heute noch gilt (Frueheres mit manage_memory 'list').",
    ausgewaehlt: eintraege.length,
    gesamt: memory.length,
    entdoppelt: gueltig.length - einmal.length,
    abgelaufen: memory.length - gueltig.length,
    zeichen: text.length,
    ganz,
  };
}

// ── WAS ZUR FRAGE PASST ──────────────────────────────────────────────────────

/** Ein Dokument in Stuecken: ganze Zeilen, bis rund 300 Zeichen beisammen sind. */
function stuecke(text: string, max = 300): string[] {
  const raus: string[] = [];
  let teil = "";
  for (const z of text.split(/\n+/).flatMap((x) => (x.length > max ? (x.match(new RegExp(`[\\s\\S]{1,${max}}(?:\\s|$)`, "g")) ?? [x]) : [x]))) {
    if (teil && teil.length + z.length + 1 > max) {
      raus.push(teil);
      teil = "";
    }
    teil = teil ? `${teil}\n${z.trim()}` : z.trim();
  }
  if (teil) raus.push(teil);
  return raus.filter((x) => x.length > 10);
}

/**
 * Eintraege zur Frage, die im festen Teil nicht (ganz) stehen. Ein Wort, das in vielen Eintraegen
 * vorkommt, genuegt allein nicht («Wie war mein Lauf?» braechte sonst jedes Mal etwas), zusammen
 * mit einem zweiten schon.
 */
export function passendesGedaechtnis(memory: readonly MemoryEntry[], frage: string, jetztRoh = Date.now()): string {
  const gefragt = themen(frage);
  if (gefragt.size === 0 || memory.length === 0) return "";
  const jetzt = tagesbeginn(jetztRoh);
  // Was im festen Teil nur mit seinem Kern steht, kommt auf eine Frage hin ganz.
  const schon = gespraechsGedaechtnis(memory, jetzt).ganz;
  const alle = posten(memory, jetzt).filter((p) => !p.stand.ersetzt);
  const worte = new Map(alle.map((p) => [p.e.id, themen(`${p.e.thema ?? ""} ${ohneEtikett(p.e.content)}`)]));
  const haeufigkeit = (w: string) => [...worte.values()].filter((m) => m.has(w)).length;
  const gewicht = new Map([...gefragt].map((w) => [w, haeufigkeit(w)] as const).filter(([, n]) => n > 0).map(([w, n]) => [w, 1 / n]));
  const selten = 1 / Math.max(3, memory.length * 0.15);
  const wert = (m: ReadonlySet<string>, einWortGenuegt = false) => {
    const da = [...gewicht].filter(([w]) => m.has(w)).map(([, g]) => g);
    return einWortGenuegt || da.length >= 2 || da.some((g) => g >= selten) ? da.reduce((s, g) => s + g, 0) : 0;
  };

  const treffer = alle
    .filter((p) => !schon.has(p.e.id))
    .flatMap((p) => {
      if (!istDokumentEintrag(p.e)) {
        // Messungen stehen im festen Teil gar nicht: fragt er danach, genuegt das Wort.
        const w = wert(worte.get(p.e.id)!, p.stand.art === "messwert") * (p.stand.abgelaufen ? 0.6 : 1);
        return w > 0 ? [{ wert: w, index: p.index, text: zeile(p, memory, G.eintragZeichen) }] : [];
      }
      // Aus einem aelteren Dokument nur die Stelle, die dazu passt.
      const beste = stuecke(p.e.content).map((s) => ({ s, w: wert(themen(s)) })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w)[0];
      return beste ? [{ wert: beste.w, index: p.index, text: `- [aus «${dokumentName(p.e)}», ${isoTag(p.e.createdAt)}] ${beste.s.replace(/\n/g, " / ")}` }] : [];
    })
    .sort((a, b) => b.wert - a.wert || a.index - b.index);

  const raus: string[] = [];
  let zeichen = 0;
  for (const t of treffer) {
    if (zeichen + t.text.length + 1 > G.frageZeichen) continue;
    raus.push(t.text);
    zeichen += t.text.length + 1;
  }
  return raus.join("\n");
}
