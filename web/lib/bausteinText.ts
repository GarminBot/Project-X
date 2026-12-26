// Einen Baustein aus Titel und Beschreibung einer Einheit nehmen, ohne dass Satzreste stehen bleiben.
//
// ── DER ANLASS (26.12.2026) ─────────────────────────────────────────────────
// lib/bausteinSperre.ts nimmt gesperrte Spruenge und Antritte aus dem Text. Geschnitten wurde an jedem
// Komma und nach jedem Punkt. An 49 echten Krafteinheiten nachgerechnet blieb in rund der Haelfte ein
// Rest: «Ca. Niedrige Höhe). Hauptteil: …», «Stufe 1. 20 cm), weich und ruhig landen», «Dann Kniebeuge 3×6».
//
// ── DIE REGEL ───────────────────────────────────────────────────────────────
// Eine Klammer bleibt ganz, und nach «ca.» oder «z. B.» endet kein Satz. Mit dem Baustein faellt, was
// nur ihn beschreibt («weicher Untergrund», «dazwischen gehen»). Was eine eigene Dosis hat, eine Uebung
// nennt oder zum Rahmen gehoert (Einlaufen, Dehnen), bleibt. Haengt der erste Satz danach in der Luft
// («Danach Kniebeuge …»), faellt der Anschluss.
//
// Rein, ohne Datenbank.

import { findeUebung } from "./uhr/garminKraft";

/** Nennt dieser Teil den Baustein? */
type Trifft = (text: string) => boolean;
/** Ein Teil einer Aufzaehlung samt dem Trenner davor. */
type Teil = { davor: string; text: string };

const ABKUERZUNG = /(?:^|[^a-zäöüß])(?:z\.\s?b|d\.\s?h|u\.\s?a|[zdu]|bzw|ca|evtl|inkl|ggf|nr|vs|usw|etc|mind|max)$/i;
const ANSCHLUSS = "(?:und|sowie|dazu|dann|danach|anschliessend)";
const TRENNER = new RegExp(`^(?:\\s*[,;·+]\\s*(?:${ANSCHLUSS}\\s+)?|\\s+[—–]\\s+|\\s+${ANSCHLUSS}\\s+)`, "i");
const AUFTAKT = new RegExp(`^${ANSCHLUSS}\\s+`, "i");

/** «3×6», «2 Sätze», «10 Min»: eine Uebung oder ein Abschnitt fuer sich. */
const DOSIS = /\d\s*[x×]\s*\d|\d\s*(?:Sätze|Saetze|Runden|Wdh|Wiederholungen|Min|km)(?![a-zäöüß])/i;
const RAHMEN = /aufw(?:ä|ae)rm|einw(?:ä|ae)rm|mobil|dehn|einlaufen|auslaufen|austraben|ausrollen|einrollen|ausfahren|einfahren|auslockern|ausklingen|cool/i;
/** Wie oder wozu der Baustein gemacht wird: ohne ihn sagt der Teil nichts mehr. */
const NUR_WIE =
  /untergr[uü]nd|h(?:öhe|oehe)(?![a-zäöüß])|(?<![a-zäöüß])land(?:en|ung)|abfeder|absor[bp]|kontakten?(?![a-zäöüß])|einheitenbeginn|(?:am|zum)\s+(?:anfang|beginn)|(?<![a-zäöüß])frisch|^stufe\s*\d|zwischen\s+den\s+(?:bl(?:ö|oe)cken|spr(?:ü|ue)ngen|serien)|h(?:ü|ue)rden|richtungswechsel|lauf(?:ö|oe)konomie/i;
/** «… , je 90 s Pause», «… , auf 2-3 Sätze verteilt»: haengt an dem, was davor stand, auch mit einer Zahl. */
const FORTSETZUNG = /^(?:auf|in|je|mit|aus|bei|über|ueber|pro|à|jeweils)\s/i;
const DAZWISCHEN = /^dazwischen(?![a-zäöüß])/i;

const eigenstaendig = (t: string): boolean => DOSIS.test(t) || RAHMEN.test(t) || findeUebung(t) != null;

function saetze(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  let tiefe = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(") tiefe++;
    else if (c === ")") tiefe = Math.max(0, tiefe - 1);
    if (tiefe > 0 || !/[.!?\n]/.test(c)) continue;
    if (c !== "\n" && !/^\s+\S/.test(text.slice(i + 1, i + 4))) continue;
    if (c === "." && ABKUERZUNG.test(text.slice(Math.max(0, i - 8), i))) continue;
    out.push(text.slice(start, i + 1));
    start = i + 1;
  }
  out.push(text.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}

function teileVon(satz: string): Teil[] {
  const out: Teil[] = [];
  let teil: Teil = { davor: "", text: "" };
  let tiefe = 0;
  for (let i = 0; i < satz.length; ) {
    const trenner = tiefe === 0 && teil.text ? TRENNER.exec(satz.slice(i))?.[0] : undefined;
    if (trenner) {
      out.push(teil);
      teil = { davor: trenner, text: "" };
      i += trenner.length;
      continue;
    }
    if (satz[i] === "(") tiefe++;
    else if (satz[i] === ")") tiefe = Math.max(0, tiefe - 1);
    teil.text += satz[i++];
  }
  return [...out, teil].filter((t) => t.text.trim());
}

/** Steht der Baustein nur in einer Klammer oder hinter «mit», bleibt der Rest des Teils. Null = er faellt ganz. */
function teilOhne(t: string, trifft: Trifft): string | null {
  if (!trifft(t)) return t;
  const ohneKlammer = t.replace(/\s*\([^()]*\)/g, (k) => (trifft(k) ? "" : k));
  if (!trifft(ohneKlammer)) return ohneKlammer.trim() ? ohneKlammer : null;
  const vorMit = /^(.*?\S)\s+(?:mit|inkl\.?|inklusive|plus)\s/i.exec(ohneKlammer)?.[1];
  return vorMit && !trifft(vorMit) && eigenstaendig(vorMit) ? vorMit : null;
}

/** Die Beschreibung ohne die Teile, die den Baustein nennen oder nur ihn beschreiben. */
export function textOhne(text: string, trifft: Trifft): string {
  const bleibt: string[] = [];
  let geradeWeg = false;
  for (const satz of saetze(text)) {
    const ende = /[.!?]+$/.exec(satz)?.[0] ?? "";
    const ganz = satz.slice(0, satz.length - ende.length);
    if (!trifft(satz)) {
      if (geradeWeg && teileVon(ganz.replace(AUFTAKT, "")).every((t) => (NUR_WIE.test(t.text) && !eigenstaendig(t.text)) || DAZWISCHEN.test(t.text))) continue;
      bleibt.push(geradeWeg && bleibt.length === 0 ? satz.replace(AUFTAKT, "") : satz);
      geradeWeg = false;
      continue;
    }
    // Eine Ueberschrift («Kraft Beine: …») bleibt ueber dem, was von ihrer Aufzaehlung bleibt.
    const kopf = /^([^:()]{2,60}):\s+/.exec(ganz);
    const rest: Teil[] = [];
    let weg = kopf != null && trifft(kopf[1]);
    for (const t of teileVon(kopf ? ganz.slice(kopf[0].length) : ganz)) {
      const teil = teilOhne(t.text, trifft);
      const nurDazu =
        teil != null &&
        ((weg && (DAZWISCHEN.test(teil) || (FORTSETZUNG.test(teil) && !RAHMEN.test(teil)))) ||
          (!eigenstaendig(teil) && (NUR_WIE.test(teil) || (weg && /^[a-zäöüß]/.test(teil)))));
      weg = teil == null || nurDazu;
      if (teil != null && !weg) rest.push({ davor: t.davor, text: teil });
    }
    geradeWeg = rest.length === 0;
    if (geradeWeg) continue;
    const neu = rest.map((t, i) => (i === 0 ? t.text : t.davor + t.text)).join("");
    const titel = kopf && !trifft(kopf[1]) && !NUR_WIE.test(kopf[1]) ? `${kopf[1]}: ` : "";
    bleibt.push(`${(titel + neu.replace(AUFTAKT, "")).trim()}${ende || "."}`);
  }
  return bleibt.map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join(" ");
}

const TITEL_TRENNER = /(\s*[+:,·/]\s*|\s+[—–]\s+|\s+(?:mit|und|inkl\.?|plus)\s+)/;

function titelTeile(titel: string, trifft: Trifft): string {
  const t = titel.split(TITEL_TRENNER);
  let out = "";
  for (let i = 0; i < t.length; i += 2) {
    if (!trifft(t[i])) out += (out && t[i].trim() ? t[i - 1] : "") + t[i];
    // «… mit Plyometrie (Ankereinheit)»: die Klammer gehoert zur Einheit, nicht zum Baustein.
    else out += (t[i].match(/\s*\([^()]*\)/g) ?? []).filter((k) => !trifft(k)).join("");
  }
  return out.trim();
}

/** Ein Titel ohne den Baustein: «Lockerer Lauf mit Steigerungen» → «Lockerer Lauf». Null, wenn nichts bleibt. */
export function titelOhne(titel: string, trifft: Trifft): string | null {
  if (!trifft(titel)) return titel;
  const ohneKlammer = titel.replace(/\s*\(([^()]*)\)/g, (k, innen: string) => {
    const bleibt = trifft(innen) ? titelTeile(innen, trifft) : innen;
    return !bleibt || (NUR_WIE.test(bleibt) && !eigenstaendig(bleibt)) ? "" : k.replace(innen, () => bleibt);
  });
  const neu = titelTeile(ohneKlammer, trifft);
  return neu.replace(/\([^()]*\)/g, "").trim().length >= 4 ? neu : null;
}
