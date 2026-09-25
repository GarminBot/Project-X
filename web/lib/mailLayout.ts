// Die Huelle, in der jede Sniixx-Mail steckt — und der Grund, warum es sie
// als eigenes Modul gibt.
//
// ── EINE BESCHREIBUNG, ZWEI FASSUNGEN ──────────────────────────────────────
// Eine Mail geht IMMER zweimal raus: als HTML und als reiner Text. Der Text
// ist keine Hoeflichkeit gegenueber alten Postfaechern, er ist die Fassung,
// die die Vorschauzeile im Postfach, ein Vorleseprogramm und jeder Client im
// Textmodus zu sehen bekommen.
//
// Der naheliegende Weg waere, beide Fassungen nebeneinander zu schreiben.
// Genau das waere die Doppel-Wahrheit, die dieses Projekt an anderer Stelle
// teuer bezahlt hat (die Mahlzeiten-Regel stand viermal im Code, die vierte
// Kopie war fehlerhaft): jemand aendert den Preis im HTML, der Text nennt
// weiter den alten, und aufgefallen waere es niemandem — die zwei Fassungen
// sieht nie derselbe Mensch.
//
// Deshalb beschreibt eine Mail ihren Inhalt EINMAL als Bloecke, und dieses
// Modul rendert daraus beides. Was im HTML fehlt, fehlt dann auch im Text.
//
// ── WARUM DAS HTML SO ALTMODISCH AUSSIEHT ──────────────────────────────────
// Mail-Clients sind keine Browser. Outlook fuer Windows rendert mit der
// Word-Engine, Gmail entfernt <style>-Bloecke im <head>, und CSS-Variablen,
// Flexbox, Grid und Webfonts kommen in keiner dieser Welten zuverlaessig an.
// Was bleibt, ist, was 2005 schon ging: Tabellen zum Layouten, Stile direkt
// am Element, eine System-Schriftfamilie.
//
// ── KEINE BILDER ───────────────────────────────────────────────────────────
// Die Wortmarke im Kopf ist TEXT mit gefaerbten ii, kein Logo als Grafik.
// Viele Postfaecher laden Bilder erst nach einem Klick des Empfaengers —
// eine Mail, deren Absenderkennung erst nach diesem Klick erscheint, wirkt im
// ersten Moment wie eine leere Seite. Text kommt immer an.
//
// ── WARUM DER BRIEF 100 % BREIT IST UND NICHT 600 PIXEL ────────────────────
// Eine Tabelle mit `width="600"` schrumpft NICHT unter diese Breite, auch
// nicht mit `max-width:100%` daneben: bei `table-layout: auto` zaehlt eine
// gesetzte Breite als MINDESTbreite. Am 20.09.2026 gemessen — im 333 Pixel
// breiten Rahmen blieb der Brief 600 breit, die Mail waere auf dem Handy
// seitlich gerollt. Deshalb `width="100%"` mit `max-width:600px`, und fuer
// Outlook (das max-width ignoriert und den Brief sonst ueber die volle
// Fensterbreite zoege) eine bedingte Geister-Tabelle drumherum.
//
// ── NUR HELL ───────────────────────────────────────────────────────────────
// Apple Mail und Outlook faerben HTML-Mails im Dunkelmodus teils selbst um,
// und zwar unvorhersehbar (helle Flaechen werden dunkel, gesetzte Textfarben
// bleiben). `color-scheme: light` bittet darum, das zu lassen. Eine eigene
// dunkle Fassung waere ein zweites Design, das sich in Gmail ohnehin nicht
// zuverlaessig ansteuern laesst — das ist bewusst nicht gebaut.

import { anbieterZeile } from "./anbieter";
import { rechtstextAbsolut } from "./wechsel";
import { publicAppUrl } from "./appUrl";
import { vorname } from "./vorname";

/**
 * Die Farben der Marke, wie in web/app/globals.css (helle Fassung): Signalrot
 * fuer Knopf, Linie und die ii der Wortmarke, Papier als Grund, Weiss als
 * Brief, Tinte als Schrift (Vorlage "B2 · Signalrot", 25.09.2026).
 */
const SIGNALROT = "#d92b20";
const GRUND = "#faf7f6";
const PAPIER = "#ffffff";
const RAND = "#e8dedc";
const TEXT = "#3b3132";
const UEBERSCHRIFT = "#1c1414";
const LEISE = "#62585a";
const FUSS = "#756a6c";
const FLAECHE = "#f5f0ef";
const LINIE = "#dacdca";

/**
 * Keine Webfonts: Google Fonts laedt in Mails nicht (Gmail entfernt den Link,
 * Outlook ignoriert ihn). Der Stack trifft auf jedem System die Schrift, die
 * der Empfaenger ohnehin gewohnt ist.
 */
const SCHRIFT =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

export type MailBlock =
  /** Ein Absatz. `**fett**` ist erlaubt und wird im Text zu normalem Text. */
  | { art: "text"; inhalt: string }
  /** Die eine Handlung der Mail. Im Text wird daraus Beschriftung plus Adresse. */
  | { art: "knopf"; text: string; href: string }
  /** Aufzaehlung. Im Text mit "- " davor. */
  | { art: "punkte"; punkte: string[] }
  /** Hervorgehobener Hinweis auf hellem Grund — fuer Preise und Fristen. */
  | { art: "kasten"; inhalt: string }
  /** Ein Wert zum Abtippen, wenn der Knopf nicht geht (Einladungscode). */
  | { art: "code"; label: string; wert: string }
  /** Kleiner, leiser Zusatz unter der Hauptaussage. */
  | { art: "klein"; inhalt: string };

export type MailInhalt = {
  /** Die Ueberschrift. Im Text die erste Zeile. */
  titel: string;
  /**
   * Die Vorschauzeile im Postfach.
   *
   * OHNE diesen Text zeigt das Postfach neben dem Betreff den Anfang des
   * Bodys — bei einer HTML-Mail also oft Stilangaben oder die Wortmarke.
   * Der Empfaenger entscheidet aber genau an dieser Zeile, ob er die Mail
   * oeffnet. Im Textmodus braucht es ihn nicht: dort IST die erste Zeile die
   * Vorschau.
   */
  vorschau: string;
  bloecke: MailBlock[];
  /** Warum diese Mail kam, und was zu tun ist, wenn sie nicht erwartet war. */
  fussnote: string;
  /**
   * Adresse zum Abbestellen (lib/abmelden.ts) — nur bei Mails, die
   * regelmaessig kommen. Steht im Fuss als Link, dazu gehoert der Kopf
   * List-Unsubscribe beim Versand.
   */
  abmelden?: string;
};

/** `&`, `<`, `>` und `"` unschaedlich machen. */
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Escapen UND die Fett-Marker aufloesen — in dieser Reihenfolge.
 *
 * Umgekehrt waere ein Name wie `Lena <b>` ein eingeschleustes Tag. Namen
 * kommen aus der Datenbank, also aus einer Eingabe des Athleten; dass sie
 * hier in HTML landen, ist genau die Stelle, an der man das einmal richtig
 * macht. Zeilenumbruecke innerhalb eines Absatzes werden zu <br>.
 */
function reich(s: string): string {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, `<strong style="color:${UEBERSCHRIFT};font-weight:600;">$1</strong>`)
    .replace(/\n/g, "<br>");
}

/** Dieselbe Zeichenkette ohne Auszeichnung — fuer die Textfassung. */
function schlicht(s: string): string {
  return s.replace(/\*\*(.+?)\*\*/g, "$1");
}

function blockAlsText(b: MailBlock): string {
  switch (b.art) {
    case "text":
    case "kasten":
    case "klein":
      return schlicht(b.inhalt);
    case "knopf":
      // Beschriftung und Adresse untereinander: die Beschriftung sagt, wohin
      // der Link fuehrt, und eine nackte URL ohne diesen Satz ist in einer
      // Textmail das, was am ehesten wie Phishing aussieht.
      return `${schlicht(b.text)}:\n${b.href}`;
    case "punkte":
      return b.punkte.map((p) => `- ${schlicht(p)}`).join("\n");
    case "code":
      return `${schlicht(b.label)}: ${b.wert}`;
  }
}

function blockAlsHtml(b: MailBlock): string {
  const absatz = `margin:0 0 15px;font-family:${SCHRIFT};font-size:15px;line-height:1.58;color:${TEXT};word-break:break-word;`;
  switch (b.art) {
    case "text":
      return `<p style="${absatz}">${reich(b.inhalt)}</p>`;
    case "klein":
      return `<p style="margin:0 0 13px;font-family:${SCHRIFT};font-size:13px;line-height:1.55;color:${LEISE};">${reich(b.inhalt)}</p>`;
    case "punkte":
      // Kein <ul>: Outlook setzt Listen mit eigenen Abstaenden und eigenem
      // Einzug, die sich nicht zuverlaessig ueberschreiben lassen. Eine
      // Tabelle mit einer Linie links sieht ueberall gleich aus.
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 15px;">${b.punkte
        .map(
          (p) =>
            `<tr><td style="padding:8px 0 8px 14px;border-left:2px solid ${LINIE};font-family:${SCHRIFT};font-size:15px;line-height:1.5;color:${TEXT};">${reich(p)}</td></tr>`,
        )
        .join("")}</table>`;
    case "kasten":
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;"><tr><td style="padding:13px 16px;background:${FLAECHE};border-radius:10px;font-family:${SCHRIFT};font-size:14px;line-height:1.5;color:${TEXT};">${reich(b.inhalt)}</td></tr></table>`;
    case "code":
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;"><tr><td align="center" style="padding:14px 16px;background:${FLAECHE};border:1px dashed ${LINIE};border-radius:10px;"><div style="font-family:${SCHRIFT};font-size:11px;letter-spacing:0.09em;text-transform:uppercase;color:${LEISE};font-weight:600;">${esc(b.label)}</div><div style="margin-top:4px;font-family:Consolas,'Courier New',monospace;font-size:19px;letter-spacing:0.12em;color:${UEBERSCHRIFT};">${esc(b.wert)}</div></td></tr></table>`;
    case "knopf":
      // Ein <a> mit Innenabstand reicht in Outlook nicht — dort traegt die
      // TABELLENZELLE die Flaeche, und das <a> nur den Text darin.
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:2px 0 18px;"><tr><td align="center" bgcolor="${SIGNALROT}" style="border-radius:10px;"><a href="${esc(b.href)}" style="display:inline-block;padding:14px 20px;font-family:${SCHRIFT};font-size:15px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">${esc(b.text)}</a></td></tr></table>`;
  }
}

/**
 * Baut beide Fassungen einer Mail.
 *
 * Der Rueckgabewert passt direkt auf `Mail` in lib/mail.ts — `text` ist
 * Pflicht, `html` kommt daneben.
 */
export function baueMail(inhalt: MailInhalt): { text: string; html: string } {
  // Der Absender unter JEDER Mail: wer schreibt, und wo Impressum und
  // Datenschutz stehen. Bis zum 24.09.2026 stand dort nur, warum die Mail
  // kam. Die Angaben kommen aus lib/anbieter.ts, die Adressen aus APP_URL —
  // nach dem Wechsel die Fassung der Website (lib/wechsel.ts).
  const basis = publicAppUrl();
  const text = [
    inhalt.titel,
    "",
    ...inhalt.bloecke.flatMap((b) => [blockAlsText(b), ""]),
    inhalt.fussnote,
    ...(inhalt.abmelden ? [`Abbestellen: ${inhalt.abmelden}`] : []),
    "",
    anbieterZeile(),
    `Impressum: ${rechtstextAbsolut("/impressum", basis)} · Datenschutz: ${rechtstextAbsolut("/datenschutz", basis)}`,
  ].join("\n");
  const fussLink = (href: string, beschriftung: string) => `<a href="${esc(href)}" style="color:${FUSS};">${beschriftung}</a>`;
  const abmelden = inhalt.abmelden ? `<br>${fussLink(inhalt.abmelden, "Abbestellen")}` : "";

  const html = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(inhalt.titel)}</title>
</head>
<body style="margin:0;padding:0;background:${GRUND};">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:${GRUND};">${esc(inhalt.vorschau)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${GRUND};">
<tr><td align="center" style="padding:24px 12px 32px;">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:${PAPIER};border:1px solid ${RAND};border-radius:16px;">

<tr><td style="padding:20px 28px;border-bottom:3px solid ${SIGNALROT};font-family:${SCHRIFT};font-size:20px;line-height:24px;font-weight:800;letter-spacing:-0.035em;color:${UEBERSCHRIFT};">sn<span style="color:${SIGNALROT};font-style:italic;">ii</span>xx</td></tr>

<tr><td style="padding:26px 28px 10px;">
<h1 style="margin:0 0 14px;font-family:${SCHRIFT};font-size:22px;line-height:1.2;letter-spacing:-0.03em;font-weight:800;color:${UEBERSCHRIFT};">${reich(inhalt.titel)}</h1>
${inhalt.bloecke.map(blockAlsHtml).join("\n")}
</td></tr>

<tr><td style="padding:14px 28px 22px;border-top:1px solid ${RAND};font-family:${SCHRIFT};font-size:12px;line-height:1.5;color:${FUSS};">${reich(inhalt.fussnote)}${abmelden}<br><br>${esc(anbieterZeile())}<br>${fussLink(rechtstextAbsolut("/impressum", basis), "Impressum")} · ${fussLink(rechtstextAbsolut("/datenschutz", basis), "Datenschutz")}</td></tr>

</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;

  return { text, html };
}

/**
 * "Hallo Lena" — oder "Hallo", wenn kein Vorname da ist.
 *
 * Der Rueckfall war bis zum 20.09.2026 woertlich `nutzer.name || "du"`, also
 * "Hallo du" fuer jeden, der bei der Registrierung keinen Namen hinterlassen
 * hat. "Hallo" allein ist eine vollstaendige Anrede und faellt niemandem auf;
 * "Hallo du" liest sich wie ein Platzhalter, den jemand vergessen hat.
 *
 * Geschnitten wird HIER und nicht beim Aufrufer: sonst haette jede Mail ihre
 * eigene Meinung dazu, ob sie den vollen Namen oder den Vornamen nimmt —
 * genau der Bruch, den lib/vorname.ts am 08.09.2026 fuer das Dashboard
 * aufgeloest hat und der in den Mails stehen geblieben ist.
 */
export function anrede(name: string | null | undefined): string {
  const v = vorname(name);
  return v ? `Hallo ${v}` : "Hallo";
}
