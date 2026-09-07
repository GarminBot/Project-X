// gzip fuer den Upload — pure JS (fflate), kein nativer Teil, also kein neuer
// Build. Ein Erst-Sync-Lauf waren 20 MB JSON (11 Stuecke a 2 MB); fuer
// Mobilfunk zu viel. Gepackt ist es rund ein Zehntel: die Typnamen, Quellen
// und Zeitstempel wiederholen sich in jeder Zeile. Der Server erkennt gzip an
// den Magic Bytes (route.ts), der Header ist nur Hoeflichkeit.
import { gzipSync, strToU8 } from "fflate";

export function gzipJson(wert: unknown): Uint8Array {
  return gzipSync(strToU8(JSON.stringify(wert)), { level: 6 });
}

export function istGzip(bytes: Uint8Array): boolean {
  return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}
