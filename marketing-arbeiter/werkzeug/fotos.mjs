#!/usr/bin/env node
// Das Foto-Register (werkzeug/fotoSperre.mjs): welche Fotos frei sind und wo
// jedes verwendete steht. Jedes Foto steht nur in EINEM Beitrag, auf EINER
// Folie (Fynn, 09.11.2026).
//
//   node werkzeug/fotos.mjs liste
//       Frei und verwendet, mit Beitrag, Folie und Datum. Steht unter
//       «Frei» nichts mehr: dem Inhaber sagen, dass neue Fotos fehlen.
//   node werkzeug/fotos.mjs freigeben <beitrag>
//       Ein Entwurf wird nie gepostet: seine GEPLANTEN Fotos werden wieder
//       frei. Was gepostet ist, bleibt verwendet.
//   node werkzeug/fotos.mjs gepostet <beitrag>
//       Der Beitrag ist draussen: seine Fotos stehen danach als «gepostet».
//   node werkzeug/fotos.mjs eintragen <datei|adresse> --beitrag=<name> --folie=<n> [--motiv="…"] [--gepostet]
//       Ein Foto, das nicht ueber render.mjs in einen Beitrag kommt (Titelbild
//       eines Reels, Bild im Video): pruefen und eintragen. Gesperrt, wenn es
//       schon verwendet ist — dann Exit-Code 2.
//   node werkzeug/fotos.mjs hash <datei|adresse> …
//       Name, SHA-256 und dHash, ohne etwas einzutragen.
//
// Folien mit Foto traegt render.mjs selbst ein (--beitrag, --folie).

import { pathToFileURL } from "node:url";
import {
  behaeltEintrag,
  bibliotheksName,
  dHashe,
  freieFotos,
  gesperrtText,
  heute,
  keinFotoFreiText,
  ladePlaywright,
  ladeRegister,
  leseDatei,
  pruefeFotos,
  quelleVon,
  raeumePlatz,
  reserviere,
  sha256,
  speichereRegister,
  typVon,
  verwendungText,
} from "./fotoSperre.mjs";

const args = process.argv.slice(2);
const wert = (n) => args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
const hat = (n) => args.includes(`--${n}`);
const frei = args.filter((a) => !a.startsWith("--"));
const [befehl, ...rest] = frei;

function stopp(text, code = 1) {
  process.stderr.write(`${text}\n`);
  process.exit(code);
}

const adresseVon = (a) => (/^(https?|file):/.test(a) ? a : pathToFileURL(a).href);

/** Name, Bytes, SHA-256 und dHash von Dateien (fuer https: im Browser geladen). */
async function erkenne(liste, r) {
  const pw = ladePlaywright();
  if (!pw) stopp("Playwright fehlt (SX_PLAYWRIGHT setzen oder global installieren) — ohne Browser gibt es keinen dHash.");
  const browser = await pw.chromium.launch();
  try {
    const seite = await browser.newPage();
    const bilder = [];
    for (const a of liste) {
      const adresse = adresseVon(a);
      let bytes;
      if (adresse.startsWith("file:")) bytes = leseDatei(adresse);
      else {
        const antwort = await seite.goto(adresse);
        if (!antwort?.ok()) stopp(`Nicht geladen: ${adresse}`);
        bytes = await antwort.body();
      }
      bilder.push({ adresse, bytes, typ: typVon(adresse) });
    }
    await seite.goto("about:blank");
    const hashes = await dHashe(seite, bilder);
    return bilder.map((b, k) => ({
      url: b.adresse,
      datei: b.adresse,
      quelle: quelleVon(b.adresse),
      ident: { bibliothek: bibliotheksName(b.adresse, r), sha256: sha256(b.bytes), dhash: hashes[k] },
    }));
  } finally {
    await browser.close();
  }
}

let r;
try {
  r = ladeRegister();
} catch (err) {
  stopp(err.message);
}

if (befehl === "liste") {
  const frei = freieFotos(r);
  console.log(`Register: ${r.pfad}`);
  console.log(`\nFrei (${frei.length}):`);
  for (const f of frei) console.log(`- ${f.id}: ${f.motiv}`);
  if (!frei.length) console.log("- keines. Dem Inhaber sagen, dass neue Fotos fehlen.");
  console.log("\nVerwendet:");
  for (const f of r.fotos.filter((x) => (x.verwendet ?? []).length)) console.log(`- ${f.id}${f.bibliothek ? "" : " (nicht aus der Bibliothek)"}: ${f.motiv} — ${verwendungText(f)}`);
} else if (befehl === "freigeben" || befehl === "gepostet") {
  const beitrag = rest[0];
  if (!beitrag) stopp(`Aufruf: node werkzeug/fotos.mjs ${befehl} <beitrag>`);
  const betroffen = [];
  for (const f of r.fotos) {
    const vorher = f.verwendet ?? [];
    if (befehl === "freigeben") {
      f.verwendet = vorher.filter((v) => !(v.beitrag === beitrag && v.stand === "geplant"));
      if (f.verwendet.length !== vorher.length) betroffen.push(f.id);
    } else {
      f.verwendet = vorher.map((v) => (v.beitrag === beitrag && v.stand === "geplant" ? (betroffen.push(f.id), { ...v, stand: "gepostet" }) : v));
    }
  }
  // Ein Foto ausserhalb der Bibliothek ohne Verwendung braucht keinen Eintrag mehr, ausser seine Datei liegt im Repo.
  r.fotos = r.fotos.filter(behaeltEintrag);
  speichereRegister(r);
  console.log(betroffen.length ? `${befehl === "freigeben" ? "Wieder frei" : "Als gepostet eingetragen"}: ${betroffen.join(", ")}` : `Nichts geplant für «${beitrag}».`);
} else if (befehl === "eintragen") {
  const beitrag = wert("beitrag");
  const folie = wert("folie") ?? "1";
  if (!rest[0] || !beitrag) stopp("Aufruf: node werkzeug/fotos.mjs eintragen <datei|adresse> --beitrag=<name> --folie=<n> [--motiv=\"…\"] [--gepostet]");
  const [foto] = await erkenne([rest[0]], r);
  foto.motiv = wert("motiv") ?? "";
  const p = pruefeFotos(r, [foto], { beitrag, folie });
  if (p.gesperrt.length) stopp(gesperrtText(r, p.gesperrt), 2);
  // Ein anderes Foto, das hier geplant stand (Titelbild getauscht), wird frei.
  raeumePlatz(r, { beitrag, folie }, new Set(p.schonHier.map((x) => x.eintrag.id)));
  const f = reserviere(r, [...p.neu, ...p.schonHier][0], { beitrag, folie, datum: heute(), stand: hat("gepostet") ? "gepostet" : undefined });
  speichereRegister(r);
  console.log(`Eingetragen: ${f.id} für ${beitrag} Folie ${folie}. ${keinFotoFreiText(r)}`);
} else if (befehl === "hash") {
  if (!rest.length) stopp("Aufruf: node werkzeug/fotos.mjs hash <datei|adresse> …");
  for (const f of await erkenne(rest, r)) console.log(JSON.stringify({ quelle: f.quelle, ...f.ident }));
} else {
  stopp("Befehle: liste | freigeben <beitrag> | gepostet <beitrag> | eintragen <datei> --beitrag= --folie= | hash <datei> …");
}
