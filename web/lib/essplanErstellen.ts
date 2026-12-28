// Erstellt einen Wochen-Ernaehrungsplan: rechnen, planen lassen, pruefen,
// speichern. Der Versand liegt getrennt in lib/essplanVersand.ts (gerufen von
// lib/essplanRunde.ts) — diese Datei schickt nichts.
//
// ── ZWEI ENTWUERFE, NICHT MEHR ──────────────────────────────────────────────
//
// Der erste mit dem gewaehlten Modell (route("essplan"), GLM — DeepSeek war
// es am 24.09. fuer ein paar Stunden, siehe dort). Faellt er durch — Tag
// fehlt, Allergen drin, etwas, das er nicht mag —, geht ein ZWEITER an das
// Gegenmodell (DeepSeek), und zwar mit den Befunden des ersten
// (<nachbessern>): "nochmals dasselbe" haette dieselbe Chance, denselben
// Fehler zu machen. Danach ist Schluss; ein dritter Aufruf wuerde eine
// Kostenschleife, und ein Plan mit Allergen geht nie raus.
//
// Nur "weiche" Befunde (was er nicht mag, aus Freitext geraten; ein Tag, der
// das Proteinziel verfehlt; zu wenig Abwechslung, lib/essplanVielfalt.ts)
// lassen einen Plan nicht scheitern: bleibt der zweite Entwurf schlechter,
// gilt der erste.
//
// ── WIE LANGE DAS DAUERT ────────────────────────────────────────────────────
//
// Gemessen am 23.09.2026 mit echten Aufrufen: GLM 94 s bzw. 120 s bis zur
// Frist, der Rueckfall (DeepSeek Flash) 60-76 s — ein Plan sind also 1-3
// Minuten, im schlechtesten Fall (Frist, Rueckfall, zweiter Entwurf) rund
// fuenf. Deshalb laeuft das nie im Takt einer Seite oder des Crons, sondern
// in einer eigenen Invocation (app/api/internal/essplan, 800 s).

import type { EssplanInhalt } from "@/db/schema";
import { strukturierterAufruf } from "./llm/strukturiert";
import { routeFuerAthlet } from "./llm/modellWahl";
import { rueckfallModellFuer } from "./llm/modelle";
import { schluesselVorhanden } from "./llm/aufruf";
import { darfProaktiv } from "./budget";
import { buildContext } from "./nutritionStore";
import { neuErzeugen } from "./ausgabeFilter";
import { hinweiseIm, ohneHinweise } from "./engines/hinweise";
import { jungerVerlauf, PROAKTIV_VERLAUF_LADEN, renderProaktivVerlauf } from "./proaktivVerlauf";
import { getAthleteProfile, getCoachMessages } from "./repo";
import { ladeEssplanGrundlage } from "./essplanGrundlage";
import { grundlageNachVorlieben, ladeVorwochenPlaene, leereWunsch, merkeEssplanSpur, speichereEssplan, type EssplanZeile } from "./essplanRepo";
import {
  baueAnfrage,
  ESSPLAN_SCHEMA,
  ESSPLAN_SYSTEM,
  fokusAmRichtigenTag,
  kochweiseVon,
  leseEntwurf,
  offenerWunsch,
  planPersonen,
  planZeitraum,
  proteinBefunde,
  verstoesse,
  wunschFuerPlan,
  type Verstoss,
} from "./essplan";
import { abwechslungBlock, vielfaltBefunde } from "./essplanVielfalt";
import { shiftIsoDate } from "./time";

export type EssplanQuelle = "automatisch" | "seite" | "coach";

export type ErstellErgebnis =
  | { ok: true; plan: EssplanZeile; weich: Verstoss[] }
  | {
      ok: false;
      /** Im Klartext, so wie er auf /ernaehrung steht. */
      grund: string;
      /** Ging ein Modellaufruf raus? Dann kostet ein erneuter Versuch wieder. */
      bezahlt: boolean;
    };

/** Label in api_usage — dieselbe Zeile, unter der /admin die Kosten zeigt. */
export const ESSPLAN_LABEL = "ernaehrungsplan";

function beschreibe(v: Verstoss[]): string[] {
  const gesehen = new Set<string>();
  const out: string[] = [];
  for (const x of v) {
    const k = `${x.regel}:${x.wort}`;
    if (gesehen.has(k)) continue;
    gesehen.add(k);
    out.push(x.wort ? `${x.wo}: «${x.wort}» (${x.regel})` : `${x.wo}: ${x.regel}`);
  }
  return out.slice(0, 8);
}

/** Jeder Text im Plan. */
function alleTexte(p: EssplanInhalt): string {
  return [
    ...p.tage.flatMap((t) => [t.fokus, t.vorkochen, ...t.mahlzeiten.flatMap((m) => [m.gericht, m.portion, m.zeitpunkt, m.fuerAlle])]),
    ...p.einkaufsliste.flatMap((k) => [k.kategorie, ...k.artikel.flatMap((a) => [a.name, a.menge])]),
    ...p.tipps,
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Im Tagesfokus und in den Tipps geht es ums Essen. «Früh ins Bett» stand in 6 von 434 Tagesfokussen,
 * zweimal mit seinen Schlafwerten: das sagt der Coach hoechstens einmal pro Woche (R-151), hier nie.
 */
function nurEssen(p: EssplanInhalt): EssplanInhalt {
  const ohneSchlaf = (s: string): string => {
    const { text } = ohneHinweise(s, new Set(["schlaf"]));
    return hinweiseIm(text).some((h) => h.thema === "schlaf") ? "" : text; // sagte sonst nichts
  };
  return { ...p, tage: p.tage.map((t) => ({ ...t, fokus: ohneSchlaf(t.fokus) })), tipps: p.tipps.map(ohneSchlaf).filter(Boolean) };
}

export async function erstelleEssplan(
  userId: string,
  opts: {
    start: string;
    quelle: EssplanQuelle;
    anweisung?: string | null;
    /** Der wievielte automatische Versuch fuer diesen Starttag (lib/essplan.ts essplanFaellig). */
    versuch?: number;
  },
): Promise<ErstellErgebnis> {
  const fehlschlag = async (grund: string, bezahlt: boolean): Promise<ErstellErgebnis> => {
    try {
      await merkeEssplanSpur(userId, { at: new Date().toISOString(), status: "fehler", start: opts.start, grund, versuche: opts.versuch ?? 1 });
    } catch (err) {
      console.error(`Essplan-Spur fuer ${userId} nicht schreibbar:`, err);
    }
    return { ok: false, grund, bezahlt };
  };

  const profile = await getAthleteProfile(userId);
  // Der gemerkte Wunsch (die Frage vor dem naechsten Plan, manage_meal_plan
  // wunsch, 09.12.2026) gehoert in DIESEN Plan, gleich auf welchem Weg er
  // entsteht — automatisch, von der Seite oder vom Coach. Nach dem Speichern
  // ist er weg (speichern, leereWunsch).
  const gemerkt = offenerWunsch(profile.essplanSpur, opts.start);
  const anweisung = wunschFuerPlan(opts.anweisung, gemerkt?.text);
  const mitWunsch = { ...opts, anweisung, gemerkterWunsch: gemerkt ? (profile.essplanSpur?.wunsch ?? null) : null };
  // Dieselbe Schranke wie jeder ungefragte Modellaufruf: Probezeit und die
  // Notbremsen des Budgets (lib/budget.ts).
  const entscheid = await darfProaktiv(userId, ESSPLAN_LABEL);
  if (!entscheid.erlaubt) return fehlschlag(entscheid.nachricht ?? "Budget erreicht.", false);

  const routing = await routeFuerAthlet(userId, "essplan", entscheid.budget, { fremdErlaubt: true });
  if (!schluesselVorhanden(routing.model)) {
    // Der Grund steht auf /ernaehrung und im Kontext des Coachs: ohne Technik (R-154, 23.12.2026).
    console.error(`Essplan ${userId}: Schluessel fuer ${routing.model} fehlt.`);
    return fehlschlag("Die Erstellung ist gerade nicht verfügbar.", false);
  }

  const [grundlage, kontext, vorwochen, verlauf] = await Promise.all([
    ladeEssplanGrundlage(userId, profile, opts.start),
    buildContext(userId, routing.kontextVoll ? "voll" : "knapp"),
    ladeVorwochenPlaene(userId, opts.start),
    getCoachMessages(userId, PROAKTIV_VERLAUF_LADEN.tage, PROAKTIV_VERLAUF_LADEN.zeilen).catch(() => []),
  ]);
  // Dieselben letzten Beitraege wie jeder andere Schreiber (R-141): wer gestern schrieb, dass er am Freitag
  // auswaerts isst, bekam bis zum 24.12.2026 trotzdem ein Abendessen geplant.
  const gespraech = verlauf.length > 0 ? renderProaktivVerlauf(jungerVerlauf(verlauf), profile.timezone) : "";
  const vorlieben = profile.ernaehrungVorlieben;
  // Was er zuletzt gegessen hat, welche Kuechen diese Woche dran sind und was
  // Saison hat (lib/essplanVielfalt.ts) — fuer beide Entwuerfe derselbe Block.
  const abwechslung = abwechslungBlock({ start: opts.start, userId, vorlieben, vorwochen });
  const zeitraum = planZeitraum(opts.start);
  const modelle = [routing.model, rueckfallModellFuer(routing.model)].filter((m, i, a): m is string => Boolean(m) && a.indexOf(m) === i);

  let bezahlt = false;
  let nachbessern: string[] = [];
  let grund = "";
  let nurWeich: { inhalt: EssplanInhalt; weich: Verstoss[] } | null = null;

  for (const model of modelle) {
    let roh: unknown;
    try {
      const antwort = await strukturierterAufruf({
        userId,
        label: ESSPLAN_LABEL,
        model,
        maxTokens: routing.maxTokens,
        reasoningEffort: routing.reasoning || undefined,
        system: ESSPLAN_SYSTEM,
        schema: ESSPLAN_SCHEMA as unknown as Record<string, unknown>,
        inhalt: [
          {
            art: "text",
            text: `<athlete_context>\n${kontext}\n</athlete_context>\n\n${baueAnfrage({ start: opts.start, grundlage: grundlageNachVorlieben(grundlage, profile.textVorlieben), vorlieben, anweisung, nachbessern, abwechslung, gespraech })}`,
          },
        ],
      });
      bezahlt = true;
      roh = JSON.parse(antwort.text || "null");
    } catch (err) {
      grund = "Es kam keine Antwort zurück.";
      console.warn(`Essplan ${userId} mit ${model}: keine Antwort (${err instanceof Error ? err.message.slice(0, 160) : String(err)}).`);
      continue;
    }

    const gelesen = leseEntwurf(roh, zeitraum, planPersonen(grundlage));
    if (!gelesen.ok) {
      grund = `Der Entwurf war unvollständig: ${gelesen.fehler.slice(0, 3).join(" ")}`;
      nachbessern = gelesen.fehler.slice(0, 8);
      console.warn(`Essplan ${userId} mit ${model}: ${grund}`);
      continue;
    }

    // Fremde Schriftzeichen (R-154): einmal in 62 Plaenen stand «今天» mitten im Tagesfokus.
    const verdorben = neuErzeugen(alleTexte(gelesen.inhalt));
    if (verdorben) {
      grund = "Der Entwurf war nicht lesbar.";
      nachbessern = [`Zeichen aus einer fremden Schrift («${verdorben.beleg}»): schreib alles auf Deutsch`];
      console.warn(`Essplan ${userId} mit ${model}: ${verdorben.grund}.`);
      continue;
    }
    const training = new Map(grundlage.tage.map((t) => [t.datum, t.training]));
    const inhalt = nurEssen({
      ...gelesen.inhalt,
      tage: gelesen.inhalt.tage.map((t) => ({ ...t, fokus: fokusAmRichtigenTag(t.fokus, training.get(t.datum) ?? "", training.get(shiftIsoDate(t.datum, 1)) ?? "") })),
    });

    // Eine Allergie im Teil, der nicht ins Feld passt, steckt trotzdem im Gericht: geprueft wird der ganze Text,
    // aber nur, was auch im Plan steht (ein gestrichener Rat zum Schlaf haelt keinen Plan auf).
    const ganz = leseEntwurf(roh, zeitraum, planPersonen(grundlage), true);
    const befunde = [
      ...verstoesse(ganz.ok ? nurEssen(ganz.inhalt) : inhalt, vorlieben),
      ...proteinBefunde(inhalt, grundlage.proteinZielG),
      // Mit einem Wunsch ("jeden Morgen Haferflocken", "nochmal dieselben
      // Abendessen") prueft die Abwechslung nicht nach: der Prompt sagt
      // "Ein <wunsch> geht vor", und ein <nachbessern> "diesmal NICHT" hiesse
      // das Gegenteil (Pruefer, 26.10.2026).
      // Dasselbe fuer Meal Prep (09.12.2026): "diese Woche koche ich jeden
      // Abend" waere sonst ein <nachbessern> gegen seinen eigenen Wunsch.
      ...(anweisung ? [] : vielfaltBefunde(inhalt, vorwochen, kochweiseVon(vorlieben))),
    ];
    const harte = befunde.filter((x) => x.art === "hart");
    const weiche = befunde.filter((x) => x.art === "weich");
    if (harte.length > 0) {
      grund = `Der Entwurf enthielt, was du nicht isst: ${beschreibe(harte).slice(0, 3).join("; ")}.`;
      nachbessern = beschreibe([...harte, ...weiche]);
      console.warn(`Essplan ${userId} mit ${model}: ${grund}`);
      continue;
    }
    if (weiche.length > 0) {
      if (!nurWeich || weiche.length < nurWeich.weich.length) nurWeich = { inhalt, weich: weiche };
      nachbessern = beschreibe(weiche);
      // Sonst steht nirgends, warum ein zweiter Aufruf rausging — am 24.09.
      // lokal gesehen, als der erste Entwurf nur das Protein verfehlte.
      console.warn(`Essplan ${userId} mit ${model}: nur weiche Befunde: ${nachbessern.slice(0, 3).join("; ")}`);
      continue;
    }
    return speichern(userId, mitWunsch, inhalt, grundlage, []);
  }

  if (nurWeich) return speichern(userId, mitWunsch, nurWeich.inhalt, grundlage, nurWeich.weich);
  return fehlschlag(grund || "Kein brauchbarer Entwurf.", bezahlt);
}

async function speichern(
  userId: string,
  opts: { start: string; quelle: EssplanQuelle; anweisung?: string | null; gemerkterWunsch?: { text: string; am: string } | null },
  inhalt: EssplanInhalt,
  grundlage: Awaited<ReturnType<typeof ladeEssplanGrundlage>>,
  weich: Verstoss[],
): Promise<ErstellErgebnis> {
  const plan = await speichereEssplan(userId, { start: opts.start, inhalt, grundlage, quelle: opts.quelle, anweisung: opts.anweisung });
  try {
    await merkeEssplanSpur(userId, { at: new Date().toISOString(), status: "erstellt", start: opts.start, grund: "", versuche: 0 });
  } catch (err) {
    console.error(`Essplan-Spur fuer ${userId} nicht schreibbar:`, err);
  }
  // Der gemerkte Wunsch steht jetzt im Plan (anweisung) — weg damit. Nur wenn
  // er noch derselbe ist: einen neuen, waehrend der Plan entstand, behalten.
  if (opts.gemerkterWunsch) {
    await leereWunsch(userId, opts.gemerkterWunsch).catch((err) => console.error(`Essplan-Wunsch fuer ${userId} nicht geleert:`, err));
  }
  if (weich.length > 0) console.warn(`Essplan ${userId}: gespeichert mit weichen Befunden: ${beschreibe(weich).join("; ")}`);
  return { ok: true, plan, weich };
}
