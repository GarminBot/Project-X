// Versand des Wochen-Ernaehrungsplans und des einmaligen Angebots.
//
// Beides sind FESTE Texte (der Plan ist gespeichert, das Angebot steht fest)
// und gehen deshalb ueber lib/athletenMeldung.ts: Telegram, sonst Mail, und in
// jedem Fall in den Chat — dieselbe Regel wie fuer die anderen festen
// Meldungen (Entscheid des Betreibers, 21.09.2026). Kein zweiter Zusteller.
//
// Telegram und Chat bekommen die KURZE Fassung mit Link, die Mail den ganzen
// Plan samt Einkaufsliste (Entscheid des Betreibers, 23.09.2026): eine Mail
// hat keine Laengengrenze und wird zum Einkaufen ausgedruckt oder
// weitergeleitet; in Telegram waeren es drei bis vier Nachrichten.

import type { MailBlock } from "./mailLayout";
import { anrede, baueMail } from "./mailLayout";
import { publicAppUrl } from "./appUrl";
import { abmeldeKopf, abmeldeLink } from "./abmelden";
// meldeAthleten wird erst im Versand geladen (await import unten):
// athletenMeldung zieht ueber telegram → chatbot die Werkzeugliste nach, und
// essplanTool → essplanRunde → diese Datei schloss damit einen Kreis mit
// coachTools — wer essplanTool zuerst lud, bekam "Cannot access
// 'ESSPLAN_TOOL' before initialization" (tests/werkzeugImportKreis.test.mjs).
import type { MeldungErgebnis } from "./athletenMeldung";
import {
  ANGEBOT_SCHLUESSEL,
  angebotText,
  datumKurz,
  ESSPLAN_PFAD,
  kurznachricht,
  literText,
  leseVersandtag,
  planPersonen,
  tagZeilen,
  VERSANDTAG_NAMEN,
  zeitraumText,
  type GespeicherterPlan,
} from "./essplan";

export const ESSPLAN_KIND = "essplan";
export const ANGEBOT_KIND = "essplan-angebot";

export function essplanLink(): string {
  return `${publicAppUrl()}${ESSPLAN_PFAD}`;
}

/**
 * Die volle Fassung als Mail — jeder Tag, die Einkaufsliste, die Tipps.
 *
 * Mit `userId` bekommt sie einen Abmeldelink (Fuss) und die Kopfzeilen nach
 * RFC 8058: der Essplan ist die einzige Mail, die regelmaessig kommt, ohne
 * dass jemand sie einzeln anstoesst (lib/abmelden.ts).
 */
export function essplanMail(
  name: string | null,
  p: { plan: GespeicherterPlan; ohneAngaben: boolean; versandtag: string | null; userId?: string },
): { betreff: string; text: string; html: string; kopfzeilen?: Record<string, string> } {
  const abmelden = p.userId ? abmeldeLink(publicAppUrl(), p.userId, "essplan") : null;
  const { plan } = p;
  const g = plan.grundlage;
  const bloecke: MailBlock[] = [
    { art: "text", inhalt: `${anrede(name)}, hier ist dein Ernährungsplan für die nächsten sieben Tage — abgestimmt auf dein Training.` },
  ];
  const kopf: string[] = [];
  if (g.proteinZielG != null) kopf.push(`**Proteinziel:** ${g.proteinZielG} g pro Tag`);
  const liter = g.tage.filter((x) => x.trinkenMinMl != null);
  if (liter.length > 0) {
    kopf.push(`**Trinken:** ${literText(Math.min(...liter.map((x) => x.trinkenMinMl!)), Math.max(...liter.map((x) => x.trinkenMaxMl!)))} je nach Training`);
  }
  if (kopf.length > 0) bloecke.push({ art: "kasten", inhalt: kopf.join("\n") });

  for (const tag of plan.inhalt.tage) {
    const grund = g.tage.find((x) => x.datum === tag.datum);
    bloecke.push({ art: "text", inhalt: `**${datumKurz(tag.datum)}${grund ? ` — ${grund.training}` : ""}**${tag.fokus ? `\n${tag.fokus}` : ""}` });
    const zeilen = tagZeilen(tag);
    const trinken = grund ? literText(grund.trinkenMinMl, grund.trinkenMaxMl) : null;
    if (trinken) zeilen.push(`Trinken: ${trinken}`);
    bloecke.push({ art: "punkte", punkte: zeilen });
  }

  const personen = planPersonen(g);
  bloecke.push({ art: "text", inhalt: personen > 1 ? `**Einkaufsliste für ${personen} Personen**` : "**Einkaufsliste**" });
  bloecke.push({
    art: "punkte",
    punkte: plan.inhalt.einkaufsliste.map((k) => `**${k.kategorie}:** ${k.artikel.map((x) => (x.menge ? `${x.name} (${x.menge})` : x.name)).join(", ")}`),
  });
  if (plan.inhalt.tipps.length > 0) {
    bloecke.push({ art: "text", inhalt: "**Tipps**" });
    bloecke.push({ art: "punkte", punkte: plan.inhalt.tipps });
  }
  bloecke.push({ art: "knopf", text: "Plan in der App öffnen", href: essplanLink() });
  if (p.ohneAngaben) {
    bloecke.push({
      art: "klein",
      inhalt: "Du hast mir noch nicht gesagt, was du isst und was nicht (vegi, vegan, Allergien, was du gar nicht magst). Sag es mir im Chat oder trag es in der App unter Ernährung ein — dann passe ich den Plan an.",
    });
  }
  const tag = leseVersandtag(p.versandtag);
  const inhalt = baueMail({
    titel: `Dein Ernährungsplan für ${zeitraumText(plan.start)}`,
    vorschau: g.proteinZielG != null ? `Proteinziel ${g.proteinZielG} g pro Tag, mit Einkaufsliste.` : "Sieben Tage, mit Einkaufsliste.",
    bloecke,
    fussnote:
      (tag && tag !== "aus"
        ? `Du bekommst den Plan jeden ${VERSANDTAG_NAMEN[tag]}, weil du ihn eingeschaltet hast. `
        : "Du bekommst diesen Plan, weil du ihn angefordert hast. ") +
      "Ändern oder abschalten: in der App unter Ernährung → Wochenplan, oder sag es deinem Coach im Chat. Antworten auf diese Mail erreichen ihn nicht.",
    ...(abmelden ? { abmelden } : {}),
  });
  const kopfzeilen = abmeldeKopf(abmelden);
  return { betreff: `Dein Ernährungsplan für ${zeitraumText(plan.start)}`, ...inhalt, ...(kopfzeilen ? { kopfzeilen } : {}) };
}

/** Schickt den gespeicherten Plan. Wirft nie (meldeAthleten faengt alles ab). */
export async function versendeEssplan(
  userId: string,
  p: { plan: GespeicherterPlan; heute: string; ohneAngaben: boolean; versandtag: string | null },
): Promise<MeldungErgebnis> {
  const { meldeAthleten } = await import("./athletenMeldung");
  return meldeAthleten(userId, {
    kind: ESSPLAN_KIND,
    // Je gespeichertem Stand genau einmal: ein neu erstellter Plan fuer
    // denselben Starttag ist ein neuer Anlass, derselbe Stand nicht.
    dedupKey: `${p.plan.start}@${p.plan.erstelltAm.toISOString()}`,
    text: kurznachricht({ plan: p.plan, heute: p.heute, ohneAngaben: p.ohneAngaben }),
    mail: (name) => essplanMail(name, { ...p, userId }),
  });
}

/** Das einmalige Angebot als Mail — fuer alle ohne Telegram. */
export function angebotMail(name: string | null): { betreff: string; text: string; html: string } {
  const inhalt = baueMail({
    titel: "Neu: dein Ernährungsplan für die Woche",
    vorschau: "Einmal pro Woche ein Essplan, abgestimmt auf dein Training — mit Einkaufsliste.",
    bloecke: [
      { art: "text", inhalt: `${anrede(name)},` },
      {
        art: "text",
        inhalt:
          "ich kann dir ab sofort einmal pro Woche einen Essplan für die nächsten sieben Tage schicken — abgestimmt auf dein Training: mehr Kohlenhydrate vor den langen und harten Einheiten, weniger an Ruhetagen.",
      },
      {
        art: "punkte",
        punkte: [
          "Frühstück, Mittag, Abend und Snacks mit ungefähren Portionen",
          "ein Proteinziel pro Tag und wie viel du trinken solltest",
          "eine Einkaufsliste für die ganze Woche",
          "einfach, ausgewogen und leicht wiederholbar — passend zu Budget und Kochzeit",
        ],
      },
      {
        art: "text",
        inhalt: "Willst du das? Sag es mir im Chat — ich schicke ihn dir dann jeden Montagmorgen, oder an einem anderen Tag, wenn dir einer besser passt.",
      },
      { art: "knopf", text: "Im Coach-Chat antworten", href: `${publicAppUrl()}/coach` },
      { art: "klein", inhalt: "Oder direkt in der App einschalten: Ernährung → Wochenplan. Dort sagst du auch, was du isst und was nicht." },
    ],
    fussnote: "Diese Mail kommt einmal, weil es die Funktion neu gibt. Antworten auf diese Mail erreichen deinen Coach nicht — schreib ihm im Chat.",
  });
  return { betreff: "Neu: dein Ernährungsplan für die Woche", ...inhalt };
}

export async function sendeEssplanAngebot(userId: string): Promise<MeldungErgebnis> {
  const { meldeAthleten } = await import("./athletenMeldung");
  return meldeAthleten(userId, { kind: ANGEBOT_KIND, dedupKey: ANGEBOT_SCHLUESSEL, text: angebotText(), mail: angebotMail });
}
