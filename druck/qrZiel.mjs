// Die Adresse hinter dem QR-Code eines Flyers — EINE Stelle für render.mjs und
// den Wächter in web/tests/aktionscodes.test.mjs, der den Weg nachspielt:
// Scan → Website → Knopf in die App → Registrierung mit dem Code im Feld.
//
// Jeder QR-Code führt auf die Website, auch einer mit Aktionscode (Fynn,
// 06.11.2026: „qr-code soll nicht auf app.sniixx.com sondern auf sniixx.com“).
// Den Code reicht die Website an die Knöpfe in die App weiter
// (site/public/bewegung.js, Punkt 4), /login trägt ihn ins Feld
// (app/login/page.tsx). Nach „Nicht merken“ geht er nicht mit — dann tippt
// man ihn ab, er steht gross auf der Rückseite.
//
// Ohne Importe, damit der Wächter der App die Datei direkt laden kann.

export const WEBSITE = "https://sniixx.com/";

/**
 * @param {string | undefined} ort  Verteilort aus entwuerfe.json oder --ort (a-z, 0-9, Bindestrich)
 * @param {{ code: string, kampagne: Record<string, string> } | null} aktion  Eintrag aus web/lib/aktionscodes.ts
 * @returns {URL}
 */
export function qrZiel(ort, aktion = null) {
  if (ort !== undefined && !/^[a-z0-9-]{2,50}$/.test(ort)) throw new Error(`Ort „${ort}“: nur a-z, 0-9 und Bindestrich (z. B. social-run-bern)`);
  const kampagne = ort ? `flyer-${ort}` : "flyer-a5";
  const ziel = new URL(WEBSITE);
  // utm_source=runclub legt die Anmeldung in den Kanal „Runclub/Verein“
  // (kanalAusKontakt in web/lib/marketing/herkunft.ts). Mit "flyer" als
  // Quelle stünde sie unter „Verweis“, wie ein Link von einer fremden Website.
  ziel.searchParams.set("utm_source", "runclub");
  ziel.searchParams.set("utm_medium", "flyer");
  ziel.searchParams.set("utm_campaign", kampagne);
  if (aktion) {
    if (aktion.kampagne.utm_campaign !== kampagne) {
      throw new Error(`Aktionscode ${aktion.code} gehört zur Kampagne „${aktion.kampagne.utm_campaign}“, der Flyer zu „${kampagne}“ (web/lib/aktionscodes.ts, entwuerfe.json „ort“)`);
    }
    // Dieselben Angaben wie bei einem abgetippten Code (herkunftAusAktionscode).
    for (const [k, v] of Object.entries(aktion.kampagne)) ziel.searchParams.set(k, v);
    ziel.searchParams.set("einladung", aktion.code);
  }
  return ziel;
}
