// Das Bild einer Marketing-Folie — eine feste Vorlage im Design „Signalrot“.
//
// Oeffentlich (Instagram und Meta holen die Bilder ohne Anmeldung), aber nur
// mit gueltiger Signatur aus lib/marketing/bilder.ts: wer die Adresse nicht
// von uns hat, bekommt 403 statt eines Bilds im Sniixx-Design mit beliebigem
// Text.
//
// Schrift: Schibsted Grotesk, zur Laufzeit von Google Fonts geholt (nur die
// Zeichen, die im Bild stehen) — wie in Vercels Vorlage fuer next/og. Die
// App laedt dieselbe Schrift ueber next/font beim Bauen; eine TTF-Datei, die
// Satori lesen kann, legt das aber nirgends ab.
//
// Bilder aus der Bibliothek kommen von der Website (sniixx.com) und werden
// mit sharp nach PNG gewandelt — Satori kann kein WebP.

import { ImageResponse } from "next/og";
import sharp from "sharp";

/* eslint-disable @next/next/no-img-element -- Satori (next/og) kennt nur <img>, next/image gibt es dort nicht. */
import { bibliothekUrl, EIGEN, folieAusAdresse, FORMATE, signaturGueltig, type Folie } from "@/lib/marketing/bilder";

export const runtime = "nodejs";

const FARBE = {
  signalrot: "#D92B20",
  hellrot: "#FF5A4F",
  russ: "#1A0F0E",
  tinte: "#1C1414",
  papier: "#FAF7F6",
  linie: "#E8DEDC",
  grau: "#5C5250",
};

// Schriftschnitte von Google Fonts im Modulscope, bewusst: ein Karussell hat
// bis zu zehn Folien, jede ein eigener Aufruf dieser Route, und jede braucht
// dieselben zwei bis drei Schnitte. Nur in der warmen Instanz; eine kalte
// laedt neu. Schluessel ist Gewicht plus Zeichenvorrat, nichts Persoenliches.
const schriftCache = new Map<string, ArrayBuffer>();

async function schrift(gewicht: 400 | 600 | 800, text: string): Promise<ArrayBuffer> {
  const zeichen = [...new Set(text)].sort().join("");
  const s = `${gewicht}:${zeichen}`;
  const alt = schriftCache.get(s);
  if (alt) return alt;
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@${gewicht}&text=${encodeURIComponent(zeichen)}`)).text();
  const url = css.match(/src: url\((.+?)\) format\('(?:opentype|truetype)'\)/)?.[1];
  if (!url) throw new Error("Schrift nicht gefunden");
  const daten = await (await fetch(url)).arrayBuffer();
  if (schriftCache.size > 50) schriftCache.clear();
  schriftCache.set(s, daten);
  return daten;
}

async function bildAlsPng(url: string, breite: number): Promise<string | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const png = await sharp(Buffer.from(await r.arrayBuffer())).resize({ width: breite, withoutEnlargement: true }).png().toBuffer();
    return `data:image/png;base64,${png.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Die Wortmarke als Text — „sniixx“, die beiden i in Signalrot (wie auf der Website). */
function Marke({ hell }: { hell: boolean }) {
  const farbe = hell ? FARBE.papier : FARBE.tinte;
  const i = hell ? FARBE.hellrot : FARBE.signalrot;
  return (
    <div style={{ display: "flex", fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>
      <span style={{ color: farbe }}>sn</span>
      <span style={{ color: i }}>ii</span>
      <span style={{ color: farbe }}>xx</span>
    </div>
  );
}

function zeilenAus(text: string): string[] {
  return text
    .split(/\n|;/)
    .map((z) => z.replace(/^[-•·]\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 5);
}

function Inhalt({ f, bild, breite, hoehe }: { f: Folie; bild: string | null; breite: number; hoehe: number }) {
  const rand = 84;
  if (f.vorlage === "foto") {
    return (
      <div style={{ display: "flex", width: breite, height: hoehe, position: "relative", backgroundColor: FARBE.russ }}>
        {bild ? <img src={bild} alt="" width={breite} height={hoehe} style={{ position: "absolute", top: 0, left: 0, width: breite, height: hoehe, objectFit: "cover" }} /> : null}
        <div style={{ position: "absolute", top: 0, left: 0, width: breite, height: hoehe, backgroundImage: "linear-gradient(180deg, rgba(26,15,14,0.15) 0%, rgba(26,15,14,0.82) 100%)" }} />
        <div style={{ position: "absolute", left: rand, right: rand, bottom: rand, display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.02, letterSpacing: -2.5, color: FARBE.papier }}>{f.titel}</div>
          {f.text ? <div style={{ fontSize: 36, fontWeight: 400, lineHeight: 1.3, color: FARBE.papier, opacity: 0.92 }}>{f.text}</div> : null}
          <Marke hell />
        </div>
      </div>
    );
  }
  if (f.vorlage === "zitat") {
    return (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: breite, height: hoehe, padding: rand, backgroundColor: FARBE.russ }}>
        <div style={{ fontSize: 200, fontWeight: 800, lineHeight: 0.8, color: FARBE.hellrot }}>„</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
          <div style={{ fontSize: 64, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1.5, color: FARBE.papier }}>{f.titel}</div>
          {f.text ? <div style={{ fontSize: 32, color: FARBE.papier, opacity: 0.8 }}>{f.text}</div> : null}
        </div>
        <Marke hell />
      </div>
    );
  }
  const kopf = (
    <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
      <div style={{ width: 14, height: 64, backgroundColor: FARBE.signalrot, borderRadius: 3 }} />
      <Marke hell={false} />
    </div>
  );
  if (f.vorlage === "screenshot") {
    return (
      <div style={{ display: "flex", flexDirection: "column", width: breite, height: hoehe, padding: rand, gap: 40, backgroundColor: FARBE.papier }}>
        {kopf}
        <div style={{ fontSize: 60, fontWeight: 800, lineHeight: 1.05, letterSpacing: -1.5, color: FARBE.tinte }}>{f.titel}</div>
        {f.text ? <div style={{ fontSize: 30, lineHeight: 1.3, color: FARBE.grau }}>{f.text}</div> : null}
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {bild ? (
            <img src={bild} alt="" style={{ maxWidth: breite - 2 * rand, maxHeight: "100%", objectFit: "contain", borderRadius: 16, border: `2px solid ${FARBE.linie}` }} />
          ) : null}
        </div>
      </div>
    );
  }
  if (f.vorlage === "liste") {
    return (
      <div style={{ display: "flex", flexDirection: "column", width: breite, height: hoehe, padding: rand, gap: 44, backgroundColor: FARBE.papier }}>
        {kopf}
        <div style={{ fontSize: 68, fontWeight: 800, lineHeight: 1.04, letterSpacing: -2, color: FARBE.tinte }}>{f.titel}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
          {zeilenAus(f.text ?? "").map((z, i) => (
            <div key={i} style={{ display: "flex", gap: 24, alignItems: "flex-start" }}>
              <div style={{ display: "flex", fontSize: 34, fontWeight: 800, color: FARBE.signalrot, width: 44 }}>{String(i + 1)}</div>
              <div style={{ display: "flex", fontSize: 36, lineHeight: 1.28, color: FARBE.tinte, flex: 1 }}>{z}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (f.vorlage === "zahl") {
    return (
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: breite, height: hoehe, padding: rand, backgroundColor: FARBE.papier }}>
        {kopf}
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ fontSize: 180, fontWeight: 800, lineHeight: 0.95, letterSpacing: -6, color: FARBE.tinte }}>{f.titel}</div>
          {f.text ? <div style={{ fontSize: 40, lineHeight: 1.25, color: FARBE.grau }}>{f.text}</div> : null}
        </div>
        <div style={{ height: 4, backgroundColor: FARBE.linie }} />
      </div>
    );
  }
  // titel
  return (
    <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: breite, height: hoehe, padding: rand, backgroundColor: FARBE.papier }}>
      {kopf}
      <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
        <div style={{ fontSize: 92, fontWeight: 800, lineHeight: 1.0, letterSpacing: -3, color: FARBE.tinte }}>{f.titel}</div>
        {f.text ? <div style={{ fontSize: 38, lineHeight: 1.3, color: FARBE.grau }}>{f.text}</div> : null}
      </div>
      <div style={{ fontSize: 28, fontWeight: 600, color: FARBE.signalrot }}>sniixx.com</div>
    </div>
  );
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const gelesen = folieAusAdresse(q);
  if (!gelesen || !signaturGueltig(gelesen.folie, gelesen.format, q.get("s"))) {
    return new Response("Ungültige oder fehlende Signatur", { status: 403 });
  }
  const { folie, format } = gelesen;
  // Instagram nimmt nur JPEG (lib/marketing/bilder.ts bildUrl) — dann wird
  // das fertige PNG umkodiert, Hintergrund Papier statt Transparenz.
  const alsJpeg = q.get("a") === "jpg";
  const ausliefern = async (png: Uint8Array): Promise<Response> => {
    const daten = alsJpeg ? await sharp(png).flatten({ background: FARBE.papier }).jpeg({ quality: 92, mozjpeg: true }).toBuffer() : png;
    return new Response(new Uint8Array(daten), {
      headers: { "content-type": alsJpeg ? "image/jpeg" : "image/png", "cache-control": "public, max-age=31536000, immutable" },
    });
  };
  if (folie.vorlage === EIGEN) {
    // Selbst gestaltet (Claude Code): genau das hochgeladene PNG, kein Rendern.
    // Erst hier geladen, damit die Vorlagen ohne Datenbank auskommen (Test).
    const { ladeEigenesBild } = await import("@/lib/marketing/bilderSpeicher");
    const png = await ladeEigenesBild(folie.bild as string, format);
    if (!png) return new Response("Bild nicht gefunden", { status: 404 });
    return ausliefern(png);
  }
  const { breite, hoehe } = FORMATE[format];
  const url = folie.bild ? bibliothekUrl(folie.vorlage, folie.bild) : null;
  const bild = url ? await bildAlsPng(url, folie.vorlage === "foto" ? breite : breite - 168) : null;
  const text = `${folie.titel}${folie.text ?? ""}sniixx.com„123456789`;
  const [w400, w600, w800] = await Promise.all([schrift(400, text), schrift(600, text), schrift(800, text)]);
  const gerendert = new ImageResponse(<Inhalt f={folie} bild={bild} breite={breite} hoehe={hoehe} />, {
    width: breite,
    height: hoehe,
    fonts: [
      { name: "Schibsted Grotesk", data: w400, weight: 400, style: "normal" },
      { name: "Schibsted Grotesk", data: w600, weight: 600, style: "normal" },
      { name: "Schibsted Grotesk", data: w800, weight: 800, style: "normal" },
    ],
    headers: { "cache-control": "public, max-age=31536000, immutable" },
  });
  return alsJpeg ? ausliefern(new Uint8Array(await gerendert.arrayBuffer())) : gerendert;
}
