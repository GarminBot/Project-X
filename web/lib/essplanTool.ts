// Coach-Werkzeug fuer den Wochen-Ernaehrungsplan.
//
// Der Coach aendert, was dem Athleten gehoert (CLAUDE.md, Regel 8) — dazu
// gehoert der Plan und alles, woraus er entsteht. Die Aktionen:
//
//   einstellen    Versandtag und Angaben (Form, Allergien, Abneigungen,
//                 Budget, Kochzeit, Kochweise). Der Weg, auf dem das Angebot vom
//                 24.09.2026 beantwortet wird: "ja" im Chat wird hier zum
//                 Versandtag.
//   erstellen     neu, im Hintergrund (eigene Invocation, lib/essplanRunde.ts)
//                 — der Plan kommt danach als Nachricht mit Link.
//   wunsch        merken, was beim NAECHSTEN Plan anders sein soll ("am
//                 Samstag kommen Gaeste") — die Antwort auf die Frage vor dem
//                 naechsten Plan (lib/essplanFrage.ts, 09.12.2026). Der Plan
//                 liest ihn als <wunsch> und leert ihn (lib/essplanErstellen.ts).
//   tauschen      eine Mahlzeit ersetzen. OHNE Modellaufruf: der Coach hat das
//                 Ersatzgericht im Gespraech schon formuliert. Gegen Form und
//                 Allergien geprueft wie jeder Entwurf.
//   einkaufsliste lesen — sie steht bewusst nicht im Kontext (so lang wie der
//                 ganze Rest des Blocks).
//   pdf           die Einkaufsliste und/oder den Essensplan als Datei
//                 (28.09.2026). Das Ergebnis traegt einen Marker, den die
//                 Werkzeug-Schleife herausnimmt und an die Antwort haengt
//                 (lib/chatMarker.ts, trenneBeilagen) — Telegram schickt die
//                 Datei, der Web-Chat zeigt einen Link.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import type { EssplanInhalt, EssplanMahlzeit } from "@/db/schema";
import { getAthleteProfile } from "./repo";
import { pruefeUndZaehle, sperrText, ESSPLAN_REGEL } from "./rateLimit";
import { todayIsoIn } from "./time";
import {
  ALLERGIEN,
  BUDGETS,
  bereinigeVorlieben,
  datumKurz,
  einkaufslisteText,
  ERNAEHRUNGSFORMEN,
  hatVorlieben,
  KEIN_PLAN,
  KOCHWEISEN,
  KOCHZEITEN,
  leseVersandtag,
  MAHLZEIT_ARTEN,
  MAHLZEIT_NAMEN,
  ARTIKEL_ZEICHEN,
  GERICHT_ZEICHEN,
  MAX_ANWEISUNG,
  PORTION_ZEICHEN,
  mergeVorlieben,
  ZUBEREITUNGEN,
  PERSONEN_MAX,
  PERSONEN_MIN,
  personenText,
  planGiltAm,
  planPersonen,
  tagZeilen,
  VERSAND_AB_STUNDE,
  VERSANDTAG_NAMEN,
  VERSANDTAGE,
  verstoesseImText,
  vorliebenZeile,
  zeitraumText,
  type MahlzeitArt,
} from "./essplan";
import { aendereEssplanInhalt, ladeAktuellenEssplan, merkeWunsch, speichereEssplanEinstellung } from "./essplanRepo";
import { pdfMarker } from "./chatMarker";
import { istPdfArt, PDF_ARTEN, PDF_NAMEN, type PdfArt } from "./essplanDatei";
import { sauberGekuerzt } from "./textKuerzen";
import { stosseEssplanAn } from "./essplanRunde";
import { erstelleEssplan } from "./essplanErstellen";

export type EssplanToolInput = {
  action: "einstellen" | "erstellen" | "wunsch" | "tauschen" | "einkaufsliste" | "pdf";
  datei?: string;
  personen?: number;
  fuerAlle?: string;
  versandtag?: string;
  form?: string;
  allergien?: string[];
  allergienText?: string;
  abneigungen?: string;
  budget?: string;
  kochzeit?: string;
  kochweise?: string;
  anweisung?: string;
  datum?: string;
  mahlzeit?: string;
  nummer?: number;
  gericht?: string;
  portion?: string;
  proteinG?: number;
  zubereitung?: string;
  einkauf?: string[];
};

export const ESSPLAN_TOOL: Anthropic.Tool = {
  name: "manage_meal_plan",
  description:
    "Wochen-Ernaehrungsplan: einstellen (Versandtag, Ernaehrungsform, Allergien, Abneigungen, Budget, Kochzeit, Kochweise, Personen), erstellen (neu, im Hintergrund), wunsch (merken, was beim naechsten Plan anders sein soll), tauschen (eine Mahlzeit ersetzen), einkaufsliste (lesen), pdf (Einkaufsliste oder Essensplan als Datei schicken).",
  input_schema: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["einstellen", "erstellen", "wunsch", "tauschen", "einkaufsliste", "pdf"] },
      datei: { type: "string", enum: ["einkaufsliste", "essensplan", "beide"], description: "pdf: welche Datei. Ohne Angabe die Einkaufsliste." },
      personen: { type: "integer", minimum: PERSONEN_MIN, maximum: PERSONEN_MAX, description: "Fuer wie viele Personen eingekauft wird (er mitgezaehlt)." },
      versandtag: { type: "string", enum: [...VERSANDTAGE, KEIN_PLAN], description: "Tag, an dem der Plan kommt; 'aus' = kein Plan." },
      form: { type: "string", enum: ERNAEHRUNGSFORMEN.map((f) => f.id) },
      allergien: { type: "array", items: { type: "string", enum: ALLERGIEN.map((a) => a.id) }, description: "ERSETZT die Liste." },
      allergienText: { type: "string", description: "Weitere Unvertraeglichkeiten im Klartext. ERSETZT." },
      abneigungen: { type: "string", description: "Was er gar nicht mag, kommagetrennt. ERSETZT." },
      budget: { type: "string", enum: BUDGETS.map((b) => b.id) },
      kochzeit: { type: "string", enum: KOCHZEITEN.map((k) => k.id), description: "Minuten pro Tag." },
      kochweise: {
        type: "string",
        enum: KOCHWEISEN.map((k) => k.id),
        description: "vorkochen = Meal Prep (hoechstens einmal am Tag kochen, mittags Vorgekochtes; die Vorgabe), frisch = jeden Tag frisch kochen. Wirkt ab dem naechsten Plan.",
      },
      anweisung: {
        type: "string",
        description:
          "erstellen: Wunsch fuer diesen Plan. wunsch: was beim NAECHSTEN Plan anders sein soll (Gaeste, Tage weg, Lust auf etwas) — ERSETZT den gemerkten, also den ganzen Text; leer = loeschen.",
      },
      datum: { type: "string", description: "tauschen: YYYY-MM-DD." },
      mahlzeit: { type: "string", enum: [...MAHLZEIT_ARTEN] },
      nummer: { type: "integer", description: "tauschen, bei mehreren Snacks: der wievielte (1 = erster)." },
      gericht: { type: "string" },
      portion: { type: "string", description: "Ungefaehre Mengen." },
      proteinG: { type: "integer" },
      zubereitung: {
        type: "string",
        enum: [...ZUBEREITUNGEN],
        description: "tauschen: kochen, vorgekocht (an einem frueheren Tag gekocht) oder ohne_kochen.",
      },
      fuerAlle: { type: "string", description: "tauschen, wenn der Plan fuer mehrere Personen gilt: die Mengen fuer alle zusammen." },
      einkauf: { type: "array", items: { type: "string" }, description: "tauschen: was zusaetzlich auf die Einkaufsliste gehoert, z.B. '200 g Tofu'." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

const VORLIEBEN_FELDER = ["form", "allergien", "allergienText", "abneigungen", "budget", "kochzeit", "kochweise", "personen"] as const;

export async function executeEssplanTool(userId: string, input: EssplanToolInput): Promise<string> {
  const profile = await getAthleteProfile(userId);
  const heute = todayIsoIn(profile.timezone);

  if (input.action === "einstellen") {
    const teil: Record<string, unknown> = {};
    for (const f of VORLIEBEN_FELDER) if (input[f] !== undefined) teil[f] = input[f];
    const sauber = bereinigeVorlieben(teil);
    const abgelehnt = Object.keys(teil).filter((k) => sauber[k as keyof typeof sauber] === undefined);
    let versandtag: string | undefined;
    if (input.versandtag !== undefined) {
      const t = leseVersandtag(input.versandtag);
      if (!t) abgelehnt.push("versandtag");
      else versandtag = t;
    }
    if (Object.keys(teil).length === 0 && versandtag === undefined) {
      return abgelehnt.length > 0 ? `Nichts gespeichert — ungültig: ${abgelehnt.join(", ")}.` : "Nichts angegeben — nichts gespeichert.";
    }
    const vorlieben = Object.keys(sauber).length > 0 ? mergeVorlieben(profile.ernaehrungVorlieben, sauber) : undefined;
    await speichereEssplanEinstellung(userId, { ...(versandtag !== undefined ? { versandtag } : {}), ...(vorlieben ? { vorlieben } : {}) });
    revalidatePath("/ernaehrung");

    const tag = versandtag ?? profile.essplanVersandtag;
    const teile: string[] = [];
    if (versandtag === KEIN_PLAN) teile.push("Wochenplan ausgeschaltet — es kommt keiner mehr.");
    else if (versandtag) teile.push(`Wochenplan: kommt jeden ${VERSANDTAG_NAMEN[versandtag as keyof typeof VERSANDTAG_NAMEN]} ab ${VERSAND_AB_STUNDE} Uhr und gilt je 7 Tage ab diesem Tag.`);
    const jetzt = vorlieben ?? profile.ernaehrungVorlieben;
    teile.push(`Was er isst: ${vorliebenZeile(jetzt)}.`);
    if (abgelehnt.length > 0) teile.push(`NICHT gespeichert (ungültiger Wert): ${abgelehnt.join(", ")}.`);
    const aktuell = await ladeAktuellenEssplan(userId, heute);
    if (tag && tag !== KEIN_PLAN) {
      if (!hatVorlieben(jetzt)) {
        teile.push("Frag ihn jetzt in EINER Nachricht nach Ernährungsform (alles/pescetarisch/vegetarisch/vegan), Allergien, was er gar nicht mag, Budget und Kochzeit — und trag die Antworten hier ein.");
      }
      if (!aktuell) teile.push("Für diese Woche liegt noch kein Plan vor — biete an, ihn gleich zu erstellen (action erstellen), statt bis zum Versandtag zu warten.");
    }
    // Die Personenzahl wirkt erst im naechsten Plan: der gespeicherte ist
    // fuer die Zahl gerechnet, die beim Planen galt (grundlage.personen).
    if (input.personen !== undefined && sauber.personen != null && aktuell && planPersonen(aktuell.grundlage) !== sauber.personen) {
      teile.push(
        `Der aktuelle Plan ist für ${personenText(planPersonen(aktuell.grundlage))} gerechnet — Einkaufsliste und Mengen für ${personenText(sauber.personen)} gibt es mit einem neuen Plan. Biete an, ihn gleich zu erstellen (action erstellen).`,
      );
    }
    // Wie die Personenzahl: der gespeicherte Plan bleibt, wie er geplant wurde.
    if (input.kochweise !== undefined && sauber.kochweise && aktuell) {
      teile.push(
        `Die Kochweise gilt ab dem nächsten Plan — der aktuelle (${zeitraumText(aktuell.start)}) bleibt, wie er ist. Biete an, ihn gleich neu zu erstellen (action erstellen).`,
      );
    }
    return teile.join(" ");
  }

  if (input.action === "wunsch") {
    const text = input.anweisung?.trim().slice(0, MAX_ANWEISUNG) ?? "";
    await merkeWunsch(userId, text ? { text, am: heute } : null);
    if (!text) return "Wunsch für den nächsten Plan gelöscht.";
    const tag = leseVersandtag(profile.essplanVersandtag);
    const wann =
      tag && tag !== KEIN_PLAN
        ? `Der nächste Plan (kommt am ${VERSANDTAG_NAMEN[tag]}) berücksichtigt ihn, danach ist er weg.`
        : "Er bekommt keinen Wochenplan von selbst — der Wunsch gilt für den nächsten, den du erstellst (biete das an).";
    return `Gemerkt für den nächsten Plan: «${text}». ${wann} Der aktuelle Plan bleibt, wie er ist.`;
  }

  if (input.action === "erstellen") {
    const drossel = await pruefeUndZaehle("essplan", userId, ESSPLAN_REGEL);
    if (!drossel.erlaubt) return `Nicht erstellt: ${sperrText(drossel.sperreSekunden)}`;
    const anweisung = input.anweisung?.trim().slice(0, MAX_ANWEISUNG) || null;
    const angestossen = await stosseEssplanAn(userId, { start: heute, quelle: "coach", anweisung });
    if (angestossen.ok) {
      return `Der Plan für ${zeitraumText(heute)} wird im Hintergrund erstellt und kommt in ein bis zwei Minuten als eigene Nachricht mit Link (ganz auf /ernaehrung). Er ist JETZT noch nicht fertig — sag das so, und nenne keine Gerichte daraus.`;
    }
    // Ohne Hintergrund-Weg (fehlendes Geheimnis, Route nicht erreichbar):
    // direkt hier. Der Chat hat 300 Sekunden, und ein Plan, der nicht kommt,
    // ist schlechter als eine Antwort, die eine Minute dauert.
    console.warn(`manage_meal_plan erstellen fuer ${userId}: Hintergrund nicht erreichbar (${angestossen.grund}) — erstelle direkt.`);
    const r = await erstelleEssplan(userId, { start: heute, quelle: "coach", anweisung });
    revalidatePath("/ernaehrung");
    if (!r.ok) return `Der Plan konnte nicht erstellt werden: ${r.grund}`;
    const tagHeute = r.plan.inhalt.tage.find((t) => t.datum === heute);
    return `Plan für ${zeitraumText(heute)} erstellt und gespeichert (steht auf /ernaehrung).${tagHeute ? ` Heute: ${tagZeilen(tagHeute).join(" | ")}` : ""}`;
  }

  if (input.action === "einkaufsliste") {
    const plan = await ladeAktuellenEssplan(userId, heute);
    if (!plan) return "Es gibt gerade keinen gültigen Wochenplan — also auch keine Einkaufsliste.";
    const personen = planPersonen(plan.grundlage);
    return `Einkaufsliste für ${zeitraumText(plan.start)}${personen > 1 ? ` (${personen} Personen)` : ""}:\n${einkaufslisteText(plan.inhalt)}\n(Als Datei: action pdf.)`;
  }

  if (input.action === "pdf") {
    const plan = await ladeAktuellenEssplan(userId, heute);
    if (!plan) return "Es gibt gerade keinen gültigen Wochenplan — also auch keine Datei. Biete an, einen zu erstellen (action erstellen).";
    const arten: PdfArt[] = input.datei === "beide" ? [...PDF_ARTEN] : [istPdfArt(input.datei) ? input.datei : "einkaufsliste"];
    const personen = planPersonen(plan.grundlage);
    const namen = arten.map((a) => PDF_NAMEN[a]).join(" und ");
    // Der Marker am Ende geht NICHT ans Modell: die Werkzeug-Schleife nimmt
    // ihn heraus und haengt ihn an die fertige Antwort (trenneBeilagen).
    return [
      `${namen} für ${zeitraumText(plan.start)}${personen > 1 ? ` (${personen} Personen)` : ""} hängt als PDF an deiner Antwort — in Telegram kommt die Datei direkt, im Web-Chat ein Link zum Herunterladen. Sag das in einem Satz; schreib die Liste NICHT ab.`,
      ...arten.map((a) => pdfMarker(a, plan.start, false)),
    ].join("\n");
  }

  if (input.action === "tauschen") {
    const plan = await ladeAktuellenEssplan(userId, heute);
    if (!plan) return "Es gibt gerade keinen gültigen Wochenplan — nichts zu tauschen.";
    const datum = input.datum ?? heute;
    if (!planGiltAm(plan.start, datum)) return `${datum} gehört nicht zum aktuellen Plan (${zeitraumText(plan.start)}).`;
    const art = MAHLZEIT_ARTEN.find((a) => a === input.mahlzeit) as MahlzeitArt | undefined;
    if (!art) return "Welche Mahlzeit? mahlzeit fehlt (fruehstueck, mittag, abend oder snack).";
    // Bei mehreren Personen die Mengen fuer alle — sonst stuende im PDF bei
    // genau dieser Mahlzeit "pro Person".
    const ganz = { gericht: input.gericht?.trim(), portion: input.portion?.trim(), fuerAlle: planPersonen(plan.grundlage) > 1 ? input.fuerAlle?.trim() || null : null };
    if (!ganz.gericht || !ganz.portion) return "Für den Tausch braucht es gericht UND portion.";
    const gericht = sauberGekuerzt(ganz.gericht, GERICHT_ZEICHEN);
    const portion = sauberGekuerzt(ganz.portion, PORTION_ZEICHEN);
    const fuerAlle = ganz.fuerAlle && sauberGekuerzt(ganz.fuerAlle, PORTION_ZEICHEN);

    // Dieselbe Pruefung wie bei jedem Entwurf, und am ganzen Text: ein Tausch
    // darf nicht hineinbringen, was der erste Plan nicht durfte.
    const harte = verstoesseImText(`${ganz.gericht} — ${ganz.portion}${ganz.fuerAlle ? ` — ${ganz.fuerAlle}` : ""}`, profile.ernaehrungVorlieben).filter(
      (v) => v.art === "hart",
    );
    if (harte.length > 0) {
      return `NICHT getauscht: «${harte[0].wort}» passt nicht zu seinen Angaben (${harte.map((v) => v.regel).join(", ")}). Schlag etwas anderes vor.`;
    }

    const inhalt: EssplanInhalt = structuredClone(plan.inhalt);
    const tag = inhalt.tage.find((t) => t.datum === datum);
    if (!tag) return `${datumKurz(datum)} fehlt im Plan.`;
    const passende = tag.mahlzeiten.map((m, i) => ({ m, i })).filter((x) => x.m.art === art);
    const nummer = Math.max(1, Math.floor(input.nummer ?? 1));
    const ziel = passende[nummer - 1];
    // Nur, was er sagt: die Zubereitung des alten Gerichts passt selten zum neuen.
    const zubereitung = ZUBEREITUNGEN.find((z) => z === input.zubereitung);
    const neu: EssplanMahlzeit = {
      art,
      gericht,
      portion,
      proteinG: typeof input.proteinG === "number" && input.proteinG >= 0 && input.proteinG <= 150 ? Math.round(input.proteinG) : null,
      zeitpunkt: ziel?.m.zeitpunkt ?? null,
      ...(fuerAlle ? { fuerAlle } : {}),
      ...(zubereitung ? { zubereitung } : {}),
    };
    // Kein Snack an dieser Stelle: dann ist es ein zusaetzlicher.
    if (ziel) tag.mahlzeiten[ziel.i] = neu;
    else tag.mahlzeiten.push(neu);
    tag.mahlzeiten.sort((x, y) => MAHLZEIT_ARTEN.indexOf(x.art) - MAHLZEIT_ARTEN.indexOf(y.art));

    const einkauf = (input.einkauf ?? []).map((x) => sauberGekuerzt(x.trim(), ARTIKEL_ZEICHEN)).filter(Boolean).slice(0, 10);
    if (einkauf.length > 0) {
      const kategorie = inhalt.einkaufsliste.find((k) => k.kategorie === "Ergänzt");
      const artikel = einkauf.map((name) => ({ name, menge: "" }));
      if (kategorie) kategorie.artikel.push(...artikel);
      else inhalt.einkaufsliste.push({ kategorie: "Ergänzt", artikel });
    }

    await aendereEssplanInhalt(userId, plan.id, inhalt);
    revalidatePath("/ernaehrung");
    return `Getauscht (${datumKurz(datum)}, ${MAHLZEIT_NAMEN[art]}${ziel ? "" : ", neu hinzugefügt"}). Der Tag jetzt: ${tagZeilen(tag).join(" | ")}${einkauf.length > 0 ? ` — auf der Einkaufsliste ergänzt: ${einkauf.join(", ")}` : ""}.`;
  }

  return `Unbekannte Aktion "${String((input as { action?: unknown }).action)}".`;
}
