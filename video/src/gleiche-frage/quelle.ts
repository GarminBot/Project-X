/**
 * Bezugsgroessen der Aufnahmen (Pixel der Datei). Kein React hier: die Daten
 * der Folgen (folge<N>.ts) liest auch der Ton in Node.
 */
export type Quelle = { b: number; h: number };
/** Folge 5: die WhatsApp-Fassung (384×848). */
export const WHATSAPP: Quelle = { b: 384, h: 848 };
/** Ab Folge 1 und 4: die Originale vom iPhone (1180×2556, per Kabel). */
export const ORIGINAL: Quelle = { b: 1180, h: 2556 };
