// Helfer fuer tests/marketingBild.test.mjs — KEIN Test (kein .test.mjs).
//
// Rendert jede Vorlage in jedem Format ueber die ECHTE Route
// (app/api/marketing/bild/route.tsx) und gibt das Ergebnis als JSON aus.
// Laeuft unter tsx, weil die Route JSX ist und "@/"-Pfade nutzt — der
// Test-Loader des Projekts (tests/hook.mjs) kann beides nicht.
//
// Abgefangen wird nur das Netz: die Schrift (statt Schibsted Grotesk von
// Google Fonts die Geist-Schrift, die next/og mitbringt) und die Bilder der
// Website (ein erzeugtes WebP, damit der Weg ueber sharp mitlaeuft).
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import sharp from "sharp";

process.env.MARKETING_BILD_SCHLUESSEL = "nur-fuer-den-test-0123456789abcdef";
const require = createRequire(import.meta.url);
const geist = readFileSync(require.resolve("next/dist/compiled/@vercel/og/Geist-Regular.ttf"));
const webp = await sharp({ create: { width: 1400, height: 900, channels: 3, background: "#5C5250" } }).webp().toBuffer();

const abrufe = [];
globalThis.fetch = async (u) => {
  const s = String(u);
  abrufe.push(s.replace(/\?.*$/, ""));
  if (s.startsWith("https://fonts.googleapis.com/")) {
    return new Response("@font-face { src: url(https://fonts.gstatic.test/geist.ttf) format('truetype'); }");
  }
  if (s === "https://fonts.gstatic.test/geist.ttf") return new Response(geist);
  if (/\/(bilder|fotos)\/[\w-]+\.webp$/.test(s)) return new Response(webp, { headers: { "content-type": "image/webp" } });
  throw new Error(`unerwarteter Abruf: ${s}`);
};

const { GET } = await import("../app/api/marketing/bild/route.tsx");
const { bildUrl, VORLAGEN, FORMATE } = await import("../lib/marketing/bilder.ts");

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const BILD = { screenshot: "plan-woche", foto: "panorama" };
const ergebnis = [];

for (const vorlage of VORLAGEN) {
  for (const format of Object.keys(FORMATE)) {
    // Der laengste erlaubte Fall: Titel, mehrzeiliger Text mit Umlauten und
    // Doppelpunkt — genau der Text, an dem die Liste am 09.10. scheiterte.
    const folie = {
      vorlage,
      titel: vorlage === "zahl" ? "3:1" : "Was passiert, wenn deine Nacht schlecht war?",
      text: "Erholung gegen deine eigene Norm\nÜber mehrere Tage beobachtet\nKippt etwas: harte Einheit wird zurückgestuft",
      ...(BILD[vorlage] ? { bild: BILD[vorlage] } : {}),
    };
    try {
      const r = await GET(new Request(bildUrl("https://app.test", folie, format)));
      const b = Buffer.from(await r.arrayBuffer());
      const png = b.subarray(0, 8).equals(PNG);
      ergebnis.push({
        vorlage,
        format,
        status: r.status,
        png,
        breite: png ? b.readUInt32BE(16) : null,
        hoehe: png ? b.readUInt32BE(20) : null,
      });
    } catch (e) {
      ergebnis.push({ vorlage, format, fehler: String(e?.cause?.message ?? e?.message ?? e) });
    }
  }
}

const ohneSignatur = await GET(new Request("https://app.test/api/marketing/bild?v=titel&t=Fremd&f=hoch&s=falsch"));

// Nur Netzadressen — Satori laedt sein WASM als data:-Adresse ueber fetch.
const netz = [...new Set(abrufe.filter((u) => u.startsWith("https://")))];
console.log(JSON.stringify({ ergebnis, ohneSignatur: ohneSignatur.status, abrufe: netz }));
