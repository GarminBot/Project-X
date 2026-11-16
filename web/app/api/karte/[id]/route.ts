// Der Kartenausschnitt zu EINER Einheit — als Bild von unserem Server.
//
// ── WARUM NICHT DIREKT VOM KARTENDIENST ────────────────────────────────────
// Die Datenschutzerklaerung zaehlt die Auftragsverarbeiter auf und schliesst
// mit "Niemand sonst." Laedt der Browser des Athleten die Karte direkt bei
// swisstopo, saehe der Dienst seine IP UND die Koordinaten, an denen er
// trainiert — das ist eine andere Kategorie als die bestehende Praxis (an
// Open-Meteo geht serverseitig die Ortsmitte, nie eine Athleten-IP).
//
// Ueber diesen Umweg sieht der Kartendienst nur eine Vercel-IP in Frankfurt.
// Praktikabel ist das nur, weil ein WMS-Bild EIN Abruf ist statt zwoelf
// Kacheln; bei Kacheln waere ein eigener Proxy teuer, und OpenStreetMap
// verbietet ihn ausdruecklich.
//
// ── DIE BOUNDING-BOX KOMMT AUS DER DATENBANK, NIE AUS DER ADRESSE ──────────
// Naheliegend waere gewesen, die Koordinaten als Parameter zu nehmen. Dann
// waere die Route aber ein offener Bildabruf fuer beliebige Ausschnitte der
// Welt — auf unsere Rechnung, unter unserem Fair-Use-Kontingent, und ohne
// jeden Bezug zu einem Athleten. Stattdessen: die id der Einheit, die Spur aus
// der Zeile, und die Zeile gehoert nachweislich dem Angemeldeten.
import { requireExistingUser } from "@/lib/auth";
import { KARTE_REGEL, pruefeUndZaehle, retryAfter, sperrText } from "@/lib/rateLimit";
import { getActivityById } from "@/lib/repo";
import { hatSpur, rundeAusschnitt } from "@/lib/route";
import type { KartenStil } from "@/lib/kartenHintergrund";
import { kartenAusschnitt } from "@/lib/routeBild";
import { imSichtfenster, ladeSicht } from "@/lib/sichtgrenze";

export const runtime = "nodejs";

/** Die Anzeige im Browser ist kleiner als das Telegram-Bild. */
const BREITE = 900;
const HOEHE = 510;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireExistingUser();

  const drossel = await pruefeUndZaehle("karte", user.sub, KARTE_REGEL);
  if (!drossel.erlaubt) {
    return new Response(sperrText(drossel.sperreSekunden), {
      status: 429,
      headers: { "content-type": "text/plain; charset=utf-8", ...retryAfter(drossel.sperreSekunden) },
    });
  }

  const { id } = await params;
  const row = await getActivityById(user.sub, id);
  // Hinter der Sichtgrenze (lib/sichtgrenze.ts) gibt es die Einheit in der App nicht.
  if (!row || !hatSpur(row.route) || !imSichtfenster(row.date, await ladeSicht(user.sub))) return new Response(null, { status: 404 });

  const q = new URL(req.url).searchParams;
  const stil: KartenStil = q.get("stil") === "luftbild" ? "luftbild" : "karte";

  // ── ZOOM: RELATIV ZUR STRECKE, NIE ABSOLUT ────────────────────────────────
  // Die Regel oben ("die Bounding-Box kommt aus der Datenbank") gilt
  // unveraendert. Diese drei Zahlen sagen nur, WELCHER TEIL der gespeicherten
  // Strecke gezeigt wird — `bboxAusschnitt` klemmt jeden Ausschnitt in die Box
  // der eigenen Spur. Ein Ausschnitt irgendwo sonst auf der Welt ist damit
  // nicht erreichbar, egal was in der Adresse steht.
  //
  // Gerundet, weil jeder neue Wert ein neuer Kartenabruf ist — die Rundung
  // deckelt ihre Zahl und laesst den Browser-Zwischenspeicher wirken. Die
  // ANZEIGE zeichnet dagegen mit dem rohen Zeigerwert und rechnet jedes Bild
  // ueber bildLage an seinen Platz; sie braucht dieselbe Rundung also nicht
  // mehr (siehe den Kopf von components/RouteKarte.tsx).
  const gewuenscht = rundeAusschnitt({
    zoom: Number(q.get("z")),
    cx: Number(q.get("cx")),
    cy: Number(q.get("cy")),
  });
  const ausschnitt = gewuenscht.zoom > 1 ? gewuenscht : undefined;

  // OHNE Linie: die legt die Anzeige als eigenes SVG darueber und bleibt damit
  // bei jeder Bildschirmgroesse scharf. Die Quellenangabe ist trotzdem im
  // Bild — sie haengt an der Karte, nicht an der Darstellung.
  // "vorschau": das Bild steckt in der App in rund der halben Breite, die
  // Quellenangabe braucht dort die doppelte Schriftgroesse, um lesbar zu
  // bleiben (siehe BESCHRIFTUNG in lib/routeBild.ts).
  // Hat der Browser die Anfrage schon aufgegeben (schnell weitergezoomt,
  // Popup geschlossen), ist jede weitere Zeile verschwendet — und der WMS-Abruf
  // laeuft auf unser Kontingent. Die Pruefung steht VOR der teuren Arbeit.
  if (req.signal.aborted) return new Response(null, { status: 499 });

  const bild = await kartenAusschnitt(row.route, stil, BREITE, HOEHE, false, "vorschau", ausschnitt);
  // 204 statt eines Platzhalters: die Anzeige laesst die Flaeche dann leer und
  // zeigt die Spur wie bisher. Ein erfundenes graues Rechteck wuerde
  // behaupten, es gaebe hier eine Karte.
  if (!bild) return new Response(null, { status: 204 });

  return new Response(new Uint8Array(bild), {
    headers: {
      "content-type": "image/jpeg",
      // Eine vergangene Einheit aendert ihre Strecke nie mehr, und die
      // Landeskarte aendert sich in Jahren. Lange Frist, privat: das Bild
      // gehoert zu EINEM Athleten und darf in keinem geteilten Zwischenspeicher
      // landen.
      "cache-control": "private, max-age=2592000, immutable",
    },
  });
}
