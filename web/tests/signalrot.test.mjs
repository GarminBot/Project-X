// Signalrot (25.09.2026, Vorlage „B2 · Signalrot"): die Zusagen des
// Design-Umbaus, als Waechter. Jede Regel hier hat einen Grund, der im Browser
// erst auffaellt, wenn jemand genau hinsieht — dunkel, auf dem Handy, bei
// einem bestimmten Wert.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("..", import.meta.url));
const lies = (rel) => readFileSync(path.join(WEB, rel), "utf8");

/** Alle .ts/.tsx unter app/, components/, lib/ — relativ zu web/. */
function quellen() {
  const out = [];
  const lauf = (d) => {
    for (const n of readdirSync(path.join(WEB, d))) {
      const rel = `${d}/${n}`;
      if (statSync(path.join(WEB, rel)).isDirectory()) lauf(rel);
      else if (/\.(ts|tsx)$/.test(n)) out.push(rel);
    }
  };
  for (const d of ["app", "components", "lib"]) lauf(d);
  return out;
}
const QUELLEN = quellen();

/** Zeichenketten eines Quelltexts ("..." und `...` ohne Zeilenumbruch). */
const ketten = (t) => [...t.matchAll(/"([^"\n]*)"|`([^`\n]*)`/g)].map((m) => m[1] ?? m[2]);
/** Quelltext ohne Kommentare — grob, reicht fuer die Suche nach Farbwerten. */
const ohneKommentare = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
const hat = (kette, klasse) => new RegExp(`(^|\\s|:)${klasse.replace(/[[\]().:/]/g, "\\$&")}(\\s|$)`).test(kette);

/** Die Werte eines Tokens in globals.css, in Reihenfolge: hell, dunkel (System), dunkel (Wahl). */
function token(name) {
  const css = lies("app/globals.css");
  return [...css.matchAll(new RegExp(`--${name}:\\s*(#[0-9a-f]{6}|rgba\\([^)]*\\))`, "gi"))].map((m) => m[1].toLowerCase());
}

test("die Palette der Vorlage: Papier, Tinte, Signalrot hell — Russ, Hellrot dunkel", () => {
  assert.deepEqual(token("background"), ["#faf7f6", "#1a0f0e", "#1a0f0e"]);
  assert.deepEqual(token("foreground"), ["#1c1414", "#f7efee", "#f7efee"]);
  assert.deepEqual(token("brand"), ["#d92b20", "#ff5a4f", "#ff5a4f"], "Rot als Text: hell Signalrot, dunkel Hellrot");
  assert.deepEqual(token("muted").slice(0, 1), ["#62585a"]);
  assert.deepEqual(token("surface-border").slice(0, 1), ["#e8dedc"]);
  assert.deepEqual(token("brand-tint").slice(0, 1), ["#fbe4e1"], "die Toenung unter dem Chip „Heute“");
});

test("die Flaeche eines Knopfs ist IMMER Signalrot mit Weiss — auch dunkel", () => {
  // Hellrot mit weisser Schrift hat nur 3.1:1; Signalrot mit Weiss 4.86:1.
  assert.deepEqual(token("brand-fill"), ["#d92b20", "#d92b20", "#d92b20"]);
  assert.deepEqual(token("brand-foreground"), ["#ffffff", "#ffffff", "#ffffff"]);
  const css = lies("app/globals.css");
  const knopf = css.slice(css.indexOf(".knopf,\n  .knopf-zweit {"), css.indexOf(".knopf-klein,\n  .knopf-zweit-klein {"));
  assert.match(knopf, /height:\s*3rem/, "Knopf 48 px hoch wie in der Vorlage");
  assert.match(knopf, /border-radius:\s*10px/, "Radius 10 wie in der Vorlage");
  assert.match(css, /\.knopf,\s*\.knopf-klein\s*\{[^}]*background:\s*var\(--brand-fill\)/);
});

test("keine weisse Schrift auf bg-brand: die Flaeche dafuer heisst bg-brand-fill", () => {
  // bg-brand ist dunkel Hellrot. Wer darauf Weiss setzt, baut den 3.1:1-Knopf.
  const funde = [];
  for (const rel of QUELLEN) {
    for (const k of ketten(lies(rel))) {
      const flaeche = /(^|\s)(peer-checked:)?bg-brand(\/\S+)?(\s|$)/.test(k);
      const weiss = /brand-foreground\)?\]?(\s|$)|(^|\s)text-white(\s|$)/.test(k) && !/bg-\[color:var\(--brand-foreground\)\]/.test(k);
      if (flaeche && weiss) funde.push(`${rel}: ${k.slice(0, 90)}`);
    }
  }
  assert.deepEqual(funde, []);
});

test("kein Signalrot als Schrift auf der Toenung — dort steht Tinte (4.0:1 statt 14.9:1)", () => {
  const funde = [];
  for (const rel of QUELLEN) {
    for (const k of ketten(lies(rel))) {
      const toenung = hat(k, "bg-brand-tint") || k.includes("bg-[color:var(--brand-tint)]") || /(^|\s)bg-brand\/(10|12|15)(\s|$)/.test(k);
      if (toenung && /(^|\s)text-brand(\s|$)/.test(k)) funde.push(`${rel}: ${k.slice(0, 90)}`);
    }
  }
  assert.deepEqual(funde, []);
});

test("eine Schrift: Schibsted Grotesk, Geist Mono nur noch fuer Code", () => {
  const layout = lies("app/layout.tsx");
  assert.match(layout, /import \{ Geist_Mono, Schibsted_Grotesk \} from "next\/font\/google";/);
  assert.match(layout, /Schibsted_Grotesk\(\{\s*variable: "--font-display"/);
  assert.doesNotMatch(layout, /Space_Grotesk|\bGeist\(/);
  assert.match(lies("app/globals.css"), /--font-sans: var\(--font-display\);/);
});

test("keine tabellarischen Ziffern: Schibsted setzt darunter Punkt und Doppelpunkt auf Ziffernbreite", () => {
  const funde = QUELLEN.filter((rel) => /(^|[\s"'`])tabular-nums/.test(lies(rel)));
  assert.deepEqual(funde, []);
  const tnum = lies("app/globals.css").match(/\.tnum\s*\{([^}]*)\}/)[1];
  assert.doesNotMatch(tnum, /tabular-nums|"tnum"/, ".tnum setzt wieder tabellarische Ziffern");
});

test("das alte Gruen steht nirgends mehr im Code (Kommentare ausgenommen)", () => {
  const alt = /#(0e7a4b|4dbe86|8bd4ab|1f6f4e|3ba676|121615|f4f6f3|0e1210|eef1ee|05130c|26a5e4)\b/i;
  const funde = QUELLEN.filter((rel) => alt.test(ohneKommentare(lies(rel))));
  for (const datei of ["public/offline.html", "public/marke/sniixx.svg"]) {
    if (alt.test(lies(datei).replace(/<!--[\s\S]*?-->/g, ""))) funde.push(datei);
  }
  assert.deepEqual(funde, []);
});

test("Rot heisst nie „gut“: Messbalken neutral, die Ampel endet gruen", () => {
  // Der Bereitschaftsbalken bei 96 war nach dem Umstellen ein roter Balken.
  assert.doesNotMatch(lies("components/dashboard/Bausteine.tsx"), /left-0 rounded-full bg-brand"/);
  // "severity" niedrig war bg-brand — also Rot fuer den harmlosesten Fall.
  assert.match(lies("components/analytics/klartext/Heute.tsx"), /"bg-amber-500\/80" : "bg-emerald-500\/80"/);
  // Fitness und Ermuedung waren beide rot (brand und rose zeigen auf Signalrot).
  const analyse = lies("app/analytics/page.tsx");
  assert.match(analyse, /\{ farbe: "ink", label: "Ermüdung \(ATL\)" \}/);
  // Die Zonen: eine steigende Skala, kein Rot fuer Z3 UND Z5.
  for (const rel of ["components/analytics/klartext/Zonenverteilung.tsx", "components/analytics/klartext/Leistungsprofil.tsx"]) {
    const zeile = lies(rel).split("\n").find((z) => /^const (FARBE|ZONEN_FARBE) = \[/.test(z));
    assert.ok(zeile, `${rel}: Zonenfarben nicht gefunden`);
    const farben = [...zeile.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(farben).size, farben.length, `${rel}: zwei Zonen in derselben Farbe`);
    assert.ok(!farben.some((f) => /amber|rose/.test(f)), `${rel}: Ampelfarben in der Zonenskala`);
  }
});

test("die Mail traegt Signalrot, Papier und die Radien der Vorlage", () => {
  const mail = lies("lib/mailLayout.ts");
  assert.match(mail, /const SIGNALROT = "#d92b20";/);
  assert.match(mail, /const GRUND = "#faf7f6";/);
  assert.match(mail, /bgcolor="\$\{SIGNALROT\}" style="border-radius:10px;"/);
});
