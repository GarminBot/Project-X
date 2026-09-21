import type { MetadataRoute } from "next";
import { HINTERGRUND } from "@/lib/pwa";

/**
 * Das Web-App-Manifest — Next liefert es unter /manifest.webmanifest aus und
 * verlinkt es selbst im <head>. Damit wird Sniixx auf Windows, macOS und
 * Android installierbar (Chrome, Edge, Safari ab macOS Sonoma); auf dem
 * iPhone liest Safari daraus Name und Startadresse, das Symbol kommt von
 * app/apple-icon.png.
 *
 * Wer hier etwas aendert, sieht die Wirkung erst nach dem naechsten Oeffnen
 * der installierten App — Chromium prueft das Manifest beim Start und
 * uebernimmt Name und Icons dann still.
 *
 * Der Proxy muss den Pfad durchlassen (proxy.ts, matcher): ohne Ausnahme
 * antwortete /manifest.webmanifest mit 307 auf /login, und kein Browser
 * boete die Installation an. tests/pwa.test.mjs haelt beides zusammen.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // id verankert die App unabhaengig von der Startadresse: aendert sich
    // start_url spaeter, bleibt es dieselbe installierte App.
    id: "/",
    name: "Sniixx",
    short_name: "Sniixx",
    description: "Dein persönlicher Trainingsbegleiter für Ausdauer- und Fitness-Sportarten.",
    lang: "de",
    // Ohne Sitzung leitet der Proxy die Wurzel auf /start (oeffentliche
    // Startseite mit "Anmelden") — die App oeffnet also nie ins Leere.
    start_url: "/",
    scope: "/",
    // standalone: eigenes Fenster ohne Adressleiste. Kein fullscreen (die
    // Statusleiste soll bleiben) und kein Window-Controls-Overlay (dafuer
    // muesste die Kopfzeile den Rahmen selbst zeichnen).
    display: "standalone",
    background_color: HINTERGRUND.hell,
    theme_color: HINTERGRUND.hell,
    icons: [
      { src: "/marke/sniixx-192.png", sizes: "192x192", type: "image/png" },
      { src: "/marke/sniixx-512.png", sizes: "512x512", type: "image/png" },
      // "maskable": bis in die Ecken gefuellt, Android schneidet selbst in
      // Kreis oder Squircle. Die Kachel mit Eckradius wuerde dort einen
      // Rand zwischen unserer und der System-Rundung zeigen.
      { src: "/marke/sniixx-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Rechtsklick auf das Symbol (Windows-Taskleiste, Android-Startbildschirm):
    // die zwei Ziele, die man mehrmals am Tag oeffnet.
    shortcuts: [
      {
        name: "Coach",
        short_name: "Coach",
        url: "/coach",
        icons: [{ src: "/marke/sniixx-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Trainingsplan",
        short_name: "Plan",
        url: "/plan",
        icons: [{ src: "/marke/sniixx-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
