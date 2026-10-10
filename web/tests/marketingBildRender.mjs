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
// Fuer die eigene Folie (Vorlage "eigen") braucht die Route die Datenbank —
// nur die lokale, wie in jedem DB-Test.
for (const z of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  if (z.startsWith("DATABASE_URL=")) process.env.DATABASE_URL = z.slice("DATABASE_URL=".length).trim().replace(/^"|"$/g, "");
}
const lokal = /@(localhost|127\.0\.0\.1)/.test(process.env.DATABASE_URL ?? "");
const require = createRequire(import.meta.url);
const geist = readFileSync(require.resolve("next/dist/compiled/@vercel/og/Geist-Regular.ttf"));
const webp = await sharp({ create: { width: 1400, height: 900, channels: 3, background: "#5C5250" } }).webp().toBuffer();

const abrufe = [];
const echt = globalThis.fetch;
globalThis.fetch = async (u) => {
  const s = String(u);
  abrufe.push(s.replace(/\?.*$/, ""));
  if (s.startsWith("https://fonts.googleapis.com/")) {
    return new Response("@font-face { src: url(https://fonts.gstatic.test/geist.ttf) format('truetype'); }");
  }
  if (s === "https://fonts.gstatic.test/geist.ttf") return new Response(geist);
  if (/\/(bilder|fotos)\/[\w-]+\.webp$/.test(s)) return new Response(webp, { headers: { "content-type": "image/webp" } });
  if (s.startsWith("data:")) return echt(u);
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

// Instagram nimmt nur JPEG: dieselbe Folie mit a=jpg.
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const art = async (url) => {
  const r = await GET(new Request(url));
  const b = Buffer.from(await r.arrayBuffer());
  return { status: r.status, typ: r.headers.get("content-type"), jpeg: b.subarray(0, 3).equals(JPEG), png: b.subarray(0, 8).equals(PNG), b };
};
const vorlageJpeg = await art(bildUrl("https://app.test", { vorlage: "titel", titel: "Was passiert, wenn deine Nacht schlecht war?" }, "hoch", { jpeg: true }));

// Eine eigene Folie aus der Datenbank, als PNG und als JPEG — und nur in ihrem Format.
let eigen = null;
if (lokal) {
  const { db } = await import("../db/index.ts");
  const { marketingBilder } = await import("../db/schema.ts");
  const { eq } = await import("drizzle-orm");
  const daten = await sharp({ create: { width: 1080, height: 1350, channels: 3, background: "#D92B20" } }).png().toBuffer();
  const [z] = await db.insert(marketingBilder).values({ rolle: "test-render", format: "hoch", png: daten, bytes: daten.byteLength, sha256: "x" }).returning({ id: marketingBilder.id });
  try {
    const folie = { vorlage: "eigen", titel: "Eigene Folie", bild: z.id };
    const alsPng = await art(bildUrl("https://app.test", folie, "hoch"));
    const alsJpeg = await art(bildUrl("https://app.test", folie, "hoch", { jpeg: true }));
    const falschesFormat = await art(bildUrl("https://app.test", folie, "quadrat"));
    eigen = { png: alsPng.png && alsPng.b.equals(daten), jpeg: alsJpeg.jpeg, jpegTyp: alsJpeg.typ, falschesFormat: falschesFormat.status };
  } finally {
    await db.delete(marketingBilder).where(eq(marketingBilder.id, z.id));
  }
}

// Nur Netzadressen — Satori laedt sein WASM als data:-Adresse ueber fetch.
const netz = [...new Set(abrufe.filter((u) => u.startsWith("https://")))];
console.log(
  JSON.stringify({ ergebnis, ohneSignatur: ohneSignatur.status, abrufe: netz, vorlageJpeg: { status: vorlageJpeg.status, typ: vorlageJpeg.typ, jpeg: vorlageJpeg.jpeg }, eigen }),
);
// Der Datenbank-Pool hielte den Prozess sonst offen.
process.exit(0);
