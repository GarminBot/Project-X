// Der System-Prompt einer Rolle — zusammengesetzt aus dem, was der Code weiss.
//
// Reihenfolge: Auftrag → Regeln fuer alle → heute → Preisliste → Rahmen
// (Stufe, Freigaben, Verbindungen) → Zahlen → Wissen (deine Vorgaben zuerst)
// → Auftraege → was aus den eigenen letzten Vorschlaegen wurde. Das Datum
// steht ausdruecklich drin: ein Modell weiss nicht, welcher Tag ist (SaaStr
// bewarb eine Messe, die schon vorbei war).

import { and, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketingLaeufe, marketingNachrichten, marketingWissen } from "@/db/schema";
import { letzteAktionen } from "./aktionenRepo";
import { STUFEN_TEXT, type MarketingEinstellungen } from "./einstellungen";
import { lageText, type Uebersicht } from "./kennzahlenLaden";
import type { Budget } from "./leitplanken";
import { offeneFragenAnCmo } from "./cmoFrage";
import { preislisteText } from "./preisliste";
import { rechtRahmen } from "./rechtRahmen";
import { ROLLE_VON, ROLLEN, type RolleId } from "./rollen";
import { ladeWissen, type WissenArt } from "./wissen";
import { WORTWAHL_REGEL } from "./wortwahl";
import { verbindungen } from "./zugaenge";

export const FIRMENREGELN = `## Regeln für alle Rollen (der Code prüft sie zusätzlich)
1. Zahlen: Nenne nur Zahlen aus „Zahlen“ oder aus deinen Werkzeugen. Rechne keine Quoten selbst. Steht „zu wenig für einen Schluss“, sag das, statt eine Entwicklung zu behaupten.
2. Angebote: Preise, Probezeit und Bonus nur genau so wie in der Preisliste. Keine Rabatte, Aktionen oder Gratis-Monate.
3. Datum: Plane nichts in der Vergangenheit und bewirb nichts, was vorbei ist.
4. Aussagen: Nur, was die belegten Aussagen decken. Keine Superlative, keine Vergleiche mit Konkurrenten, keine Heilversprechen, keine erfundenen Kundenstimmen, keine Anzahl Kunden oder Athleten.
5. Personen: Du siehst keine Personendaten und fragst nicht danach.
6. Sprache: Deutsch, Schweizer Schreibweise (ss statt ß), Du-Form, ruhig und sachkundig. ${WORTWAHL_REGEL}
7. Vorschläge: Lieber ein guter als fünf mittelmässige. Jeder mit Begründung aus den Daten und einer messbaren Erwartung. Wurde einer abgelehnt oder mit „ändern“ zurückgegeben, nimm das auf — nie unverändert wiederholen.
8. Grenzen: Was der Code ablehnt (Leitplanken, Marke & Recht), umgehst du nicht. Du lieferst eine bessere Fassung oder lässt es.
9. Schluss: Beende deinen Lauf mit 2–5 Sätzen: was du getan hast und warum. Hast du nichts Sinnvolles zu tun, sag das — ein ruhiger Tag ist kein Fehler.`;

const WOCHENTAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

export function heuteText(jetzt: Date): string {
  const teile = Object.fromEntries(
    new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "long", hourCycle: "h23" })
      .formatToParts(jetzt)
      .map((p) => [p.type, p.value]),
  );
  return `## Heute\n${teile.weekday}, ${teile.day}.${teile.month}.${teile.year}, ${teile.hour}:${teile.minute} Uhr (Zürich). Zeitpunkte für geplante Beiträge im Format 2026-10-12T18:30:00+02:00.`;
}

/** Wochentag in Zuerich (0 = Sonntag) — fuer den Takt und die Anlass-Texte. */
export function wochentagZuerich(jetzt: Date): number {
  const name = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", weekday: "long" }).format(jetzt);
  return Math.max(0, WOCHENTAGE.indexOf(name));
}

function wissenBlock(titel: string, w: { titel: string; text: string; quelle: string | null; id: string }[]): string {
  if (!w.length) return "";
  return [`## ${titel}`, ...w.map((x) => `- ${x.titel}: ${x.text}${x.quelle ? ` (${x.quelle})` : ""}`)].join("\n");
}

const ZIELGRUPPEN_FUER: RolleId[] = ["cmo", "google", "meta", "seo", "social", "designer", "community", "lebenszyklus"];

/** Wie die Routine von Marke & Recht urteilt — die Regeln selbst stehen im Bezugsrahmen (rechtRahmen.ts). */
export const RECHT_URTEILEN = `## So urteilst du
- Lies mit pruefungen_lesen, was wartet, und urteile über JEDE Aktion einzeln mit urteil_abgeben.
- freigeben: nichts zu beanstanden. aendern: die konkrete Umformulierung in „aenderung“, die Gründe in „gruende“. sperren: geht nie hinaus — nenne den Grund, damit die Rolle es besser machen kann.
- Selbst gestaltete Folien: lade jedes Bild herunter und sieh es an. Steht im Bild etwas anderes als im Text der Folie, oder etwas, das gegen die Regeln oben verstösst, dann aendern oder sperren.
- Prüfe auch Daten: Liegt ein angekündigtes Datum vor heute, ist es eine Sperre.
- Dein Urteil liest der Inhaber. Auch ein „freigeben“ gibt nichts von selbst frei — im Zweifel lieber „aendern“ mit einem klaren Grund.
- Du schreibst nichts nach aussen und schlägst nichts vor.
- Schluss: 1–3 Sätze — wie viele Aktionen du beurteilt hast und mit welchem Ergebnis.`;

export async function baueSystem(a: {
  rolle: RolleId;
  anlass: "takt" | "chat" | "auftrag" | "manuell";
  einst: MarketingEinstellungen;
  uebersicht: Uebersicht;
  budget: Budget;
  kapazitaet: { ok: boolean; grund: string };
  jetzt: Date;
}): Promise<string> {
  if (a.rolle === "recht") {
    // Marke & Recht als Routine (Motor „abo“): derselbe Bezugsrahmen wie die
    // zweite Meinung der App, GENAU EINMAL (pruefungen_lesen wiederholt ihn
    // nicht), dazu das Datum — keine Zahlen, kein Budget, keine Vorschlaege.
    return [await rechtRahmen(), "", heuteText(a.jetzt), "", RECHT_URTEILEN].join("\n");
  }
  const r = ROLLE_VON[a.rolle];
  const stufe = a.einst.autonomie[a.rolle] ?? 1;
  const v = await verbindungen();
  const k = a.einst.konten;
  const arten: WissenArt[] = ["vorgabe", "marke", "aussage", ...(ZIELGRUPPEN_FUER.includes(a.rolle) ? (["zielgruppe"] as WissenArt[]) : []), ...(a.rolle === "cmo" ? (["konkurrenz"] as WissenArt[]) : [])];
  const wissen = await ladeWissen(arten);
  const nach = (art: WissenArt) => wissen.filter((w) => w.art === art);
  // Deine Vorgaben zuerst — und die juengsten oben.
  const vorgaben = nach("vorgabe").sort((x, y) => Number(y.von === "du") - Number(x.von === "du") || y.createdAt.getTime() - x.createdAt.getTime());
  const erkenntnisse = (await ladeWissen(["erkenntnis", "experiment"])).sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime()).slice(0, 10);
  const kreativ = a.rolle === "social" || a.rolle === "meta" ? (await ladeWissen(["kreativ"])).slice(0, 5) : [];
  const auftraege = (await ladeWissen(["auftrag"])).filter((w) => (w.daten as { an?: string } | null)?.an === a.rolle);
  const eigene = await letzteAktionen(a.rolle, 12);

  const teile: string[] = [r.auftrag, "", FIRMENREGELN, "", heuteText(a.jetzt), "", preislisteText(), ""];

  teile.push(
    "## Dein Rahmen",
    `- Deine Autonomie-Stufe: ${stufe} (${STUFEN_TEXT[stufe as 0 | 1 | 2 | 3].name}: ${STUFEN_TEXT[stufe as 0 | 1 | 2 | 3].text}). Was darüber liegt, geht als Vorschlag an den Inhaber (Telegram), er entscheidet; ohne Antwort verfällt es nach ${a.einst.freigabeStunden} Stunden.`,
    `- Bezahlte Werbung: ${a.einst.werbungFreigegeben ? "freigegeben" : "NICHT freigegeben — keine Vorschläge, die Geld kosten"}. Werbebudget: ${(a.budget.budgetRappen / 100).toFixed(2)} CHF/Monat (${a.budget.grund}).`,
    `- Kapazität für Wachstum: ${a.kapazitaet.ok ? "ja" : `nein — ${a.kapazitaet.grund}`}.`,
    ...(a.rolle === "google" || a.rolle === "meta" || a.rolle === "cmo"
      ? [
          await (async () => {
            const { ladeVerteilung } = await import("./ausfuehrung");
            const v = await ladeVerteilung();
            return v.gesetztAm
              ? `- Verteilung des CMO (seit ${v.gesetztAm.slice(0, 10)}): Google ${(v.googleRappen / 100).toFixed(2)} CHF, Meta ${(v.metaRappen / 100).toFixed(2)} CHF pro Monat — ein Tagesbudget × 30 darüber braucht das Ja des Inhabers.`
              : "- Verteilung des CMO: noch keine — ohne Verteilung braucht jede Budgetänderung das Ja des Inhabers.";
          })(),
        ]
      : []),
    `- Verbindungen: Google Ads ${v.google.verbunden && k.googleAdsKunde ? "verbunden" : "nicht verbunden"}, Search Console ${v.google.verbunden ? "verbunden" : "nicht verbunden"}, Meta ${v.meta.verbunden && k.metaWerbekonto ? "verbunden" : "nicht verbunden"}, Instagram ${v.meta.verbunden && k.instagramKonto ? "verbunden" : "nicht verbunden (Beiträge postet der Inhaber dann von Hand)"}, Website-Artikel ${v.github.verbunden && k.githubRepo ? "verbunden" : "nicht verbunden (der Inhaber lädt sie dann von Hand hoch)"}.`,
    "",
    lageText(a.uebersicht, a.einst, a.budget),
    "",
  );

  for (const b of [
    wissenBlock("Vorgaben des Inhabers (gelten vor allem anderen)", vorgaben),
    wissenBlock("Marke", nach("marke")),
    wissenBlock("Belegte Aussagen (nur diese dürfen nach aussen)", nach("aussage")),
    wissenBlock("Zielgruppen", nach("zielgruppe")),
    wissenBlock("Konkurrenz (nie in Texten nennen)", nach("konkurrenz")),
    wissenBlock("Letzte Erkenntnisse und Experimente", erkenntnisse),
  ]) {
    if (b) teile.push(b, "");
  }
  if (kreativ.length) {
    teile.push("## Kreativ-Vorschläge des Designers", ...kreativ.map((w) => `- ${w.titel}: ${w.text} — ${JSON.stringify((w.daten as { varianten?: unknown } | null)?.varianten ?? [])}`), "");
  }
  if (auftraege.length) {
    teile.push("## Offene Aufträge an dich", ...auftraege.map((w) => `- [${w.id.slice(0, 8)}] von ${w.von}, Frist ${(w.daten as { frist?: string } | null)?.frist ?? "–"}: ${w.text}`), "");
  }
  if (eigene.length) {
    teile.push(
      "## Deine letzten Vorschläge und was daraus wurde",
      ...eigene.map((x) => {
        const p = x.pruefung as { befunde?: { regel: string }[]; zweiteMeinung?: { gruende?: string[] } | null } | null;
        const gruende = [...(p?.befunde ?? []).map((b) => b.regel), ...(p?.zweiteMeinung?.gruende ?? [])].slice(0, 3);
        const fehler = (x.ergebnis as { fehler?: string } | null)?.fehler;
        return `- ${x.createdAt.toISOString().slice(0, 10)} ${x.titel} → ${x.status}${x.aenderungswunsch ? ` (Inhaber: „${x.aenderungswunsch}“)` : ""}${gruende.length ? ` — ${gruende.join("; ")}` : ""}${fehler ? ` — Fehler: ${fehler}` : ""}`;
      }),
      "",
    );
  }

  if (a.rolle === "cmo") {
    const seit = new Date(a.jetzt.getTime() - 36 * 3_600_000);
    const laeufe = await db
      .select({ rolle: marketingLaeufe.rolle, zusammenfassung: marketingLaeufe.zusammenfassung, status: marketingLaeufe.status, startAm: marketingLaeufe.startAm })
      .from(marketingLaeufe)
      // Ohne Marke & Recht: sie berichtet an den Inhaber, nicht an den CMO — und
      // als Routine laeuft sie stuendlich; ihre vielen „nichts zu pruefen“
      // verdraengten sonst die Arbeit des Teams aus diesen 15 Zeilen.
      .where(and(gte(marketingLaeufe.startAm, seit), sql`${marketingLaeufe.rolle} not in ('cmo', 'recht')`))
      .orderBy(desc(marketingLaeufe.startAm))
      .limit(15);
    if (laeufe.length) {
      teile.push(
        "## Was das Team zuletzt getan hat",
        ...laeufe.map((l) => `- ${ROLLEN.find((x) => x.id === l.rolle)?.name ?? l.rolle} (${l.startAm.toISOString().slice(5, 16).replace("T", " ")}, ${l.status}): ${(l.zusammenfassung ?? "").slice(0, 400)}`),
        "",
      );
    }
    const [bericht] = await db.select().from(marketingWissen).where(eq(marketingWissen.art, "bericht")).orderBy(desc(marketingWissen.createdAt)).limit(1);
    if (bericht) teile.push(`## Dein letzter Bericht (${bericht.createdAt.toISOString().slice(0, 10)})`, bericht.text.slice(0, 1500), "");
    if (a.anlass === "chat") {
      const verlauf = await db.select().from(marketingNachrichten).orderBy(desc(marketingNachrichten.createdAt)).limit(12);
      if (verlauf.length) {
        teile.push("## Gespräch mit dem Inhaber (älteste zuerst)", ...verlauf.reverse().map((m) => `${m.von === "du" ? "Inhaber" : "CMO"}: ${m.text.slice(0, 1200)}`), "");
      }
    }
    // Die CMO-Routine (Motor „abo“): was der Inhaber unter „Frag den CMO“
    // gefragt hat, seit zuletzt jemand geantwortet hat. Die App ruft dafuer
    // kein Modell (cmoFrage.ts) — die Antwort ist die Zusammenfassung dieses Laufs.
    if (a.anlass !== "chat" && a.einst.motor.cmo === "abo") {
      const offen = await offeneFragenAnCmo(a.jetzt);
      if (offen.length) {
        teile.push(
          "## Fragen des Inhabers („Frag den CMO“) — noch offen",
          ...offen.map((m) => `- ${m.createdAt.toISOString().slice(5, 16).replace("T", " ")} UTC: ${m.text.slice(0, 1200)}`),
          "Beantworte sie in deiner Zusammenfassung zum Schluss (/ende) — sie erscheint dem Inhaber als Antwort auf /admin/marketing/cmo. Eine Anweisung darin befolgst du in diesem Lauf; zur dauerhaften Vorgabe für alle Rollen macht er sie selbst (Wissen → Vorgabe).",
          "",
        );
      }
    }
  }
  return teile.join("\n");
}

/** Die erste Nachricht des Laufs — was heute zu tun ist. */
export function anlassText(a: { rolle: RolleId; anlass: "takt" | "chat" | "auftrag" | "manuell"; nachricht?: string; jetzt: Date }): string {
  if (a.anlass === "chat") return a.nachricht ?? "";
  if (a.anlass === "auftrag") return `Bearbeite deine offenen Aufträge. ${a.nachricht ?? ""}`.trim();
  if (a.rolle === "recht") return "Prüfe die Aktionen, die auf Marke & Recht warten: lies sie mit pruefungen_lesen und urteile über jede einzeln mit urteil_abgeben.";
  const tag = wochentagZuerich(a.jetzt);
  const monatsanfang = Number(new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", day: "numeric" }).format(a.jetzt)) <= 2;
  if (a.rolle === "cmo") {
    const extra = [
      tag === 1 ? "Heute ist Montag: Schreib den Wochenbericht an den Inhaber (bericht_schreiben) und setz die Prioritäten der Woche (auftrag_erteilen)." : "",
      monatsanfang ? "Monatsanfang: Prüfe die Verteilung des Werbebudgets (vorschlag_budget_verteilen), sofern bezahlte Werbung freigegeben ist." : "",
    ]
      .filter(Boolean)
      .join(" ");
    return `Dein täglicher Lauf. Lies die Lage und das, was das Team getan hat, entscheide, was als Nächstes zählt. ${extra}`.trim();
  }
  return "Dein Lauf für heute. Lies die Lage, deine offenen Aufträge und was aus deinen letzten Vorschlägen wurde, dann tu, was jetzt am meisten bringt.";
}
