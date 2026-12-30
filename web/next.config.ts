import type { NextConfig } from "next";
import { SICHERHEITS_HEADER } from "./lib/sicherheitsHeader";

const nextConfig: NextConfig = {
  // Das sportwissenschaftliche Referenzdokument wird zur Laufzeit gelesen
  // (lib/frameworkDoc.ts). Ohne diesen Eintrag landet es beim Deploy NICHT
  // neben dem Code — Next.js verfolgt nur importierte Module, keine per
  // fs.readFileSync gelesenen Dateien. Der Schlüssel "/*" gilt für alle
  // Routen, die Pfade sind relativ zum Next-Projektordner (web/).
  outputFileTracingIncludes: {
    "/*": ["docs/**/*.md"],
    // Der Text der oeffentlichen Startseite (content/landing.md) wird zur
    // Laufzeit gelesen, genau wie die Referenzdokumente. Ohne diesen Eintrag
    // liegt die Datei im Deploy NICHT neben dem Code, und die Seite waere in
    // Produktion leer — lokal faellt das nie auf.
    //
    // Als "/**" statt "/*": der Stern trifft nur eine Segmentebene. Sollte
    // die Startseite spaeter auf "/" wandern oder unter einer Route-Gruppe
    // liegen, greift der Eintrag weiterhin.
    //
    // Dieselbe Falle bei der Schrift (lib/schrift.ts): sie wird zur Laufzeit
    // ueber einen Pfad an fontconfig gereicht, nicht importiert. Fehlt sie im
    // Deploy, findet librsvg irgendeine Container-Schrift ohne lateinische
    // Glyphen und zeichnet ein Ersatzrechteck je Zeichen — am 19.09.2026 live
    // als elf Kaestchen statt "© swisstopo" auf dem Dashboard zu sehen.
    "/**": [
      "content/**/*.md",
      "assets/schrift/*.ttf",
      // Dieselbe Falle bei den PDF-Seitenbildern (lib/pdfSeiten.ts): pdf.js
      // liest Ersatzschriften fuer nicht eingebettete Fonts, die Decoder fuer
      // JBIG2/JPEG-2000-Scans und Zeichentabellen per Dateipfad. Fehlen sie
      // im Deploy, kommt ein PDF mit Helvetica als Seite ohne Text beim
      // Modell an — ohne Fehlermeldung.
      "node_modules/pdfjs-dist/standard_fonts/*",
      "node_modules/pdfjs-dist/wasm/*",
      "node_modules/pdfjs-dist/cmaps/*",
      "node_modules/pdfjs-dist/iccs/*",
    ],
  },
  // pdf.js und sein Canvas (lib/pdfSeiten.ts) laufen ungebuendelt aus
  // node_modules: @napi-rs/canvas ist ein natives Modul, und pdf.js laedt es
  // selbst per require — beides uebersteht das Buendeln nicht.
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  // Kein "X-Powered-By: Next.js" — verraet die Technik, nuetzt niemandem.
  poweredByHeader: false,
  // Sicherheitsheader auf JEDER Antwort, auch API-Routen. Gemessen am
  // 05.09.2026: die Produktion lieferte keinen einzigen. Begruendung je Header
  // in lib/sicherheitsHeader.ts, Waechter in tests/sicherheitsHeader.test.mjs.
  async headers() {
    return [{ source: "/(.*)", headers: SICHERHEITS_HEADER }];
  },
  // /framework zeigte bis zum 13.10.2026 die Trainingsgrundlagen jedem
  // Konto. Sie sind seither intern (lib/internesWissen.ts); ein alter
  // Lesezeichen-Link landet auf dem Dashboard statt auf einer Fehlerseite.
  //
  // /admin/marketing gibt es seit dem 28.12.2026 nicht mehr: das Marketing-Team
  // laeuft ausserhalb der App. Finanzen und die Konten sind umgezogen, alte
  // Lesezeichen (und Links in alten Telegram-Nachrichten) gehen mit. Nicht
  // permanent — ein Browser merkt sich ein 308 fuer immer.
  async redirects() {
    return [
      { source: "/framework", destination: "/", permanent: true },
      { source: "/admin/marketing/finanzen", destination: "/admin/finanzen", permanent: false },
      { source: "/admin/marketing/finanzen/export", destination: "/admin/finanzen/export", permanent: false },
      { source: "/admin/marketing/einstellungen", destination: "/admin/einstellungen", permanent: false },
      { source: "/admin/marketing/:rest*", destination: "/admin", permanent: false },
    ];
  },
  experimental: {
    // Erlaubt PDF-Uploads (bisherige Unterlagen + Phasenplan, mehrere pro
    // Anfrage möglich) über Server Actions, siehe lib/trainingHistory.ts /
    // lib/phasePlan.ts.
    serverActions: {
      bodySizeLimit: "20mb",
    },
  },
};

export default nextConfig;
