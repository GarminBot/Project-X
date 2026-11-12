// Suchvorschläge von Google — dieselbe Quelle, aus der Answer the Public baut:
// je Grundbegriff die Vorschläge mit Fragewörtern, Präpositionen, Vergleichen
// und dem Alphabet. Nur lesend, eine Anfrage nach der anderen, rund 48 je Begriff.
//
// Aufruf:  node vorschlaege.mjs <ausgabe.json> <begriff> [<begriff> ...]
// Ansehen: node vorschlaege.mjs --zeigen <ausgabe.json> [<wie viele je Buchstabe-Liste>]
//
// Die Vorschläge sagen, WONACH gesucht wird, nicht wie oft. Zahlen dazu geben
// Google Trends (Verlauf, relativ) und Ubersuggest oder der Keyword Planner
// (Suchen im Monat).

import fs from "node:fs";

const FRAGEN = ["wie", "was", "wann", "warum", "welcher", "welche", "wo", "wer", "wie oft", "wie lange", "wie viel", "kann man"];
const PRAEP = ["für", "mit", "ohne", "bei", "nach", "zum", "zu"];
const VERGLEICH = ["oder", "vs", "und", "wie"];
const ALPHABET = "abcdefghijklmnopqrstuvwz".split("");

const warte = (ms) => new Promise((f) => setTimeout(f, ms));

async function vorschlag(q) {
  const url = `https://suggestqueries.google.com/complete/search?client=firefox&hl=de&gl=ch&q=${encodeURIComponent(q)}`;
  for (let v = 0; v < 3; v++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10000) });
      if (r.ok) {
        // Der Zeichensatz steht in der Antwort. Am 12.11.2026 war es UTF-8;
        // als ISO-8859-1 gelesen wurde aus jedem Umlaut ein Paar falscher Zeichen.
        const satz = /charset=([^;\s]+)/i.exec(r.headers.get("content-type") ?? "")?.[1] ?? "utf-8";
        const text = new TextDecoder(satz).decode(await r.arrayBuffer());
        return JSON.parse(text)[1] ?? [];
      }
      if (r.status === 429 || r.status === 403) await warte(5000 * (v + 1));
    } catch {
      await warte(1500);
    }
  }
  return null;
}

function zeigen(datei, max) {
  const roh = JSON.parse(fs.readFileSync(datei, "utf8"));
  for (const [b, e] of Object.entries(roh)) {
    const eins = (a) => [...new Set(a)];
    console.log(`\n##### ${b}`);
    console.log("direkt: " + eins(e.direkt).join(" | "));
    console.log("fragen: " + eins(Object.values(e.fragen).flat()).join(" | "));
    console.log("präpositionen: " + eins(Object.values(e.praep).flat()).join(" | "));
    console.log("vergleiche: " + eins(Object.values(e.vergleich).flat()).join(" | "));
    const al = eins(Object.values(e.alphabet).flat()).filter((x) => !e.direkt.includes(x));
    console.log(`alphabet (${al.length}, erste ${max}): ` + al.slice(0, max).join(" | "));
  }
}

if (process.argv[2] === "--zeigen") {
  zeigen(process.argv[3], Number(process.argv[4] ?? 40));
} else {
  const AUSGABE = process.argv[2];
  const BEGRIFFE = process.argv.slice(3);
  if (!AUSGABE || BEGRIFFE.length === 0) {
    console.error("Aufruf: node vorschlaege.mjs <ausgabe.json> <begriff> [<begriff> ...]");
    process.exit(2);
  }
  const ergebnis = {};
  let anfragen = 0;
  for (const b of BEGRIFFE) {
    const e = { direkt: [], fragen: {}, praep: {}, vergleich: {}, alphabet: {} };
    const frag = async (q) => {
      anfragen++;
      await warte(180);
      return (await vorschlag(q)) ?? [];
    };
    e.direkt = await frag(b);
    for (const f of FRAGEN) e.fragen[f] = (await frag(`${f} ${b}`)).filter((x) => x !== `${f} ${b}`);
    for (const p of PRAEP) e.praep[p] = (await frag(`${b} ${p} `)).filter((x) => x !== `${b} ${p}`);
    for (const v of VERGLEICH) e.vergleich[v] = (await frag(`${b} ${v} `)).filter((x) => x !== `${b} ${v}`);
    for (const a of ALPHABET) e.alphabet[a] = await frag(`${b} ${a}`);
    ergebnis[b] = e;
    const alle = new Set([...e.direkt, ...Object.values(e.fragen).flat(), ...Object.values(e.praep).flat(), ...Object.values(e.vergleich).flat(), ...Object.values(e.alphabet).flat()]);
    console.log(`${b}: ${alle.size} verschiedene Vorschläge`);
  }
  fs.writeFileSync(AUSGABE, JSON.stringify(ergebnis, null, 1));
  console.log(`${anfragen} Anfragen -> ${AUSGABE}`);
}
