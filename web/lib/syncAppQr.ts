import "server-only";
import QRCode from "qrcode";

/**
 * QR-Code als SVG-Zeichenkette, serverseitig erzeugt (Server Action).
 *
 * Serverseitig statt im Browser, weil das Token nur EINMAL sichtbar ist
 * (connectAppleHealthAction): das SVG kommt mit demselben Ergebnis zurueck
 * wie der Klartext und braucht im Client keine Bibliothek. Fehler-
 * Korrekturstufe M und Rand 1 halten den Code auf einem Handy-Bildschirm
 * gross genug zum Scannen mit der Kamera-App.
 */
export async function syncAppQrSvg(inhalt: string): Promise<string> {
  return QRCode.toString(inhalt, { type: "svg", errorCorrectionLevel: "M", margin: 1, width: 220 });
}
