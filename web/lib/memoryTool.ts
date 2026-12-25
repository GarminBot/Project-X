// Coach-Werkzeug: Gedächtnis gezielt ergänzen und aufräumen — und den
// Chatverlauf auf Bitte des Athleten löschen.
//
// Schreiben konnte der Coach bisher nur als Nebenwirkung — update_training_plan
// legt seine Instruktion als Eintrag ab. Etwas gezielt merken ("ich arbeite ab
// September Schicht", "Knie ist wieder gut") oder etwas Überholtes entfernen
// ging gar nicht: veraltete Einträge blieben für immer stehen und flossen
// weiter in jede Planung ein. Genau das war mit "alles ändern oder löschen
// oder hinzufügen können" gemeint.
//
// ── WARUM DER CHATVERLAUF HIER MIT DRIN IST ────────────────────────────────
//
// Es sind zwei Speicher, aber eine Frage. Sagt der Athlet "vergiss das", kann
// er den gemerkten Fakt meinen, den Wortwechsel — oder beides. Läge das in
// zwei Werkzeugen, müsste das Modell erst das richtige finden; hier sieht es
// beide Möglichkeiten in einem Blick. (Und ein zurückgehaltenes Werkzeug
// findet es nur über Name und Beschreibung — in Session 43 waren 12 von 24
// Kategorien unauffindbar, weil dort nur der Singular stand.)
//
// GELÖSCHT WIRD, GEÄNDERT NIE. Eine bereits gefallene Aussage umzuschreiben
// wäre Geschichtsfälschung: der Coach könnte eine falsche Auskunft
// nachträglich verschwinden lassen, und niemand würde es merken. Ein Löschen
// ist sichtbar (die Nachricht ist weg), ein Umschreiben nicht. Deshalb gibt es
// hier bewusst kein "edit_chat".
//
// Der Athlet sieht und löscht dieselben Einträge weiterhin selbst auf /profil,
// und "Coach-Wissen löschen & neu starten" räumt dort alles auf einmal ab.

import type Anthropic from "@anthropic-ai/sdk";
import { revalidatePath } from "next/cache";
import { ohneCodeMarker } from "./chatMarker";
import { ERSETZBARE_QUELLEN, giltBis } from "./engines/episodisch";
import {
  abgeloestDurchThema,
  artVon,
  artZumSpeichern,
  etikett,
  istErsetzt,
  istUrheber,
  ohneEtikett,
  standVon,
  themaText,
  ueberholtVermerk,
  urheberVon,
  type GedaechtnisUrheber,
} from "./engines/gedaechtnisStruktur";
import { aehnlicheEintraege } from "./engines/merkPruefung";
import { regelArt, schonAlsRegel } from "./engines/regelErkennung";
import { flach, gemeinsameThemen, themen } from "./engines/themen";
import { istIsoTag } from "./freischaltung";
import { merkeTextVorliebe } from "./laengenWunsch";
import { nenntTrainer } from "./planVorgabe";
import {
  MEMO_SOURCE,
  addMemoryEntry,
  deleteCoachMessagesByIds,
  deleteMemoryEntry,
  getAthleteProfile,
  getCoachMessageRows,
  getCoachMessages,
  getMemoryEntries,
  getMemoryEntriesAlle,
  markiereErsetzt,
  sucheCoachMessages,
  suchWoerter,
  type MemoryEntry,
} from "./repo";
import { ortszeitZuDate } from "./scheduleTool";
import { TEXT_VORLIEBE_NAME } from "./textVorlieben";
import { todayIsoZurich, zeitzoneOderZurich } from "./time";

export type MemoryToolInput = {
  action: "add" | "delete" | "list" | "list_chat" | "search_chat" | "delete_chat";
  content?: string;
  /** Bei 'add': welche aelteren Eintraege mit dem neuen nicht mehr gelten (id oder Textstueck). */
  ersetzt?: string[];
  /** Bei 'add': die Felder des Eintrags (lib/engines/gedaechtnisStruktur.ts). */
  art?: string;
  thema?: string;
  urheber?: string;
  gueltigBis?: string;
  id?: string;
  match?: string;
  letzte?: number;
  von?: string;
  bis?: string;
};

/**
 * Wie weit zurück der Verlauf überhaupt angeschaut wird.
 *
 * Grosszügiger als das Kontextfenster (4 Tage): der Athlet kann sich auf
 * etwas beziehen, das der Coach selbst gar nicht mehr sieht — "lösch das
 * Gespräch von letzter Woche".
 */
const VERLAUF_TAGE = 30;

/**
 * Wie weit zurück gesucht wird. Der Coach liest vier Tage Verlauf, die Nachrichten bleiben
 * aber gespeichert: "ich weiss nicht, was wir im Oktober abgemacht haben" war eine Auskunft
 * über sein Fenster, nicht über das Gespräch.
 */
const SUCHE_TAGE = 180;
const SUCHE_TREFFER = 10;
const SUCHE_ZEICHEN = 6_000;

/** Obergrenze pro Aufruf. Wer wirklich alles will, hat den Knopf auf /profil. */
const MAX_WORTWECHSEL = 50;

export const MEMORY_TOOL: Anthropic.Tool = {
  name: "manage_memory",
  description:
    "Gedaechtnis und Chatverlauf: etwas dauerhaft merken, Ueberholtes ersetzen oder vergessen, Eintraege auflisten, " +
    "in aelteren Nachrichten suchen — und auf ausdrueckliche Bitte Nachrichten/Unterhaltung/Gespraech aus dem Chatverlauf loeschen.",
  input_schema: {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["add", "delete", "list", "list_chat", "search_chat", "delete_chat"],
        description:
          "add/delete/list betreffen das GEDAECHTNIS (dauerhafte Fakten). list_chat/search_chat/delete_chat betreffen den CHATVERLAUF (was gesagt wurde).",
      },
      content: { type: "string", description: "Bei 'add': der Merksatz, kurz und für sich verständlich." },
      art: {
        type: "string",
        enum: ["abmachung", "angabe", "ausruestung", "verlauf", "pruefpunkt"],
        description:
          "Bei 'add': abmachung = so trainiert ihr oder so schreibst du; angabe = eine Tatsache über ihn (verträgt keine Gels, arbeitet Schicht); ausruestung = was er hat oder nicht hat, und wo; verlauf = was war, zählt nur zwei Wochen; pruefpunkt = noch offen, verfällt nach vier Wochen.",
      },
      thema: {
        type: "string",
        description: "Bei 'add': wovon er handelt, 2 bis 4 Wörter, so genau, dass dazu nur EIN Stand gelten kann ('Ruhetag Freitag', nicht 'Training'). Ein älterer Eintrag mit demselben Thema ist damit ersetzt.",
      },
      urheber: {
        type: "string",
        enum: ["athlet", "trainer", "coach"],
        description: "Bei 'add': athlet = er hat es selbst gesagt; trainer = sein Trainer gibt es vor; coach = dein Vorschlag, auch wenn er zugestimmt hat.",
      },
      gueltigBis: { type: "string", description: "Bei 'add': der letzte Tag, an dem es gilt (YYYY-MM-DD), wenn es ein Ende hat." },
      ersetzt: {
        type: "array",
        items: { type: "string" },
        description:
          "Bei 'add': ältere Einträge, die damit NICHT MEHR gelten — je die id oder ein charakteristisches Stück Text. Du siehst sie danach nicht mehr.",
      },
      match: {
        type: "string",
        description:
          "Bei 'delete': ein charakteristisches Stück Text aus dem Eintrag, z.B. 'Knieschmerzen'. Passt es auf mehrere, bekommst du sie aufgelistet und fragst nach. Bei 'list' optional als Filter. Bei 'search_chat': die Suchwörter, z.B. 'Januar Wiederholungen'.",
      },
      id: { type: "string", description: "Bei 'delete': alternativ die id, z.B. aus einem vorherigen 'list'." },
      letzte: {
        type: "integer",
        description:
          "Bei 'delete_chat'/'list_chat': die letzten N Wortwechsel. Ein Wortwechsel ist eine Nachricht des Athleten samt allem, was du darauf geantwortet hast — gelöscht wird immer der ganze, nie eine halbe Unterhaltung.",
      },
      von: { type: "string", description: "Bei 'delete_chat'/'list_chat'/'search_chat': erster Tag (YYYY-MM-DD, Ortszeit des Athleten)." },
      bis: { type: "string", description: "Bei 'delete_chat'/'list_chat'/'search_chat': letzter Tag (YYYY-MM-DD, einschliesslich)." },
    },
    required: ["action"],
    additionalProperties: false,
  },
};

/** So viel Text zeigt 'list' zusammen: ein ganzes Dokument hat Platz (DOKUMENT_MAX in merkPruefung.ts). */
const LISTE_ZEICHEN = 12_000;
const LISTE_MIN = 120;

/** Ein Eintrag mit seiner id, von wem er ist und ob er noch gilt. Lang ist er nur, wo der Platz reicht. */
function renderEntry(e: MemoryEntry, max = LISTE_MIN): string {
  const stand = standVon(e, Date.now());
  const kopf = [`id ${e.id}`, etikett(e, stand), e.createdAt.toISOString().slice(0, 10), e.thema?.trim()].filter(Boolean).join(" · ");
  const text = max > LISTE_MIN ? ohneEtikett(e.content) : ohneEtikett(e.content).replace(/\s+/g, " ");
  return `- [${kopf}] ${text.slice(0, max)}${text.length > max ? "…" : ""}${stand.abgelaufen ? ueberholtVermerk(e, stand) : ""}`;
}

/** Wie lang jeder Eintrag in der Liste sein darf: kurze geben ihren Platz an lange ab. */
function platzJeEintrag(eintraege: readonly MemoryEntry[]): number {
  const laengen = eintraege.map((e) => e.content.length).sort((a, b) => a - b);
  let rest = LISTE_ZEICHEN;
  for (const [i, laenge] of laengen.entries()) {
    const anteil = rest / (laengen.length - i);
    if (laenge > anteil) return Math.max(LISTE_MIN, Math.floor(anteil));
    rest -= laenge;
  }
  return LISTE_ZEICHEN;
}

/** Eintraege, die dieses Textstueck enthalten: ohne Unterschied bei Umlauten und Gross/Klein, auch im Thema, auch abgeschrieben mit «…» am Ende. */
function mitText(eintraege: readonly MemoryEntry[], stueck: string): MemoryEntry[] {
  const nadel = flach(stueck);
  return nadel ? eintraege.filter((e) => flach(`${e.thema ?? ""} ${e.content}`).includes(nadel)) : [];
}

/** Steht es nirgends woertlich, dann das, was vom selben handelt. Nur zum Zeigen, nie zum Loeschen. */
function vomSelben(eintraege: readonly MemoryEntry[], stueck: string): MemoryEntry[] {
  const n = themen(stueck).size;
  const treffer = eintraege.map((e) => ({ e, g: gemeinsameThemen(stueck, `${e.thema ?? ""} ${e.content}`) })).filter((x) => x.g >= 2 || (x.g === 1 && n === 1));
  return treffer.sort((a, b) => b.g - a.g).slice(0, 8).map((x) => x.e);
}

type Nachricht = { id: string; role: string; content: string; createdAt: Date };

/**
 * Ein Wortwechsel: eine Nachricht des Athleten samt allem, was darauf folgte.
 *
 * DAS IST DIE EINHEIT DES LÖSCHENS, und das hat einen technischen Grund. Die
 * Messages-API verlangt einen strengen Rollenwechsel; zwei gleiche Rollen
 * hintereinander lehnt sie ab. `toAlternatingMessages` (lib/conversation.ts)
 * fängt das ab, aber es ist besser, den Zustand gar nicht erst zu erzeugen:
 * löschte man nur die Frage, bliebe eine Antwort ohne Frage stehen — für den
 * Athleten unverständlich und für den Verlauf eine Stolperstelle.
 *
 * Eine proaktive Nachricht (Morgengruss, Post-Workout) hat gar keine Frage
 * davor. Sie bildet einen eigenen Wortwechsel, sonst wäre sie nicht löschbar.
 */
function wortwechsel(rows: Nachricht[]): { beginn: Date; ids: string[]; frage: string | null; antworten: number }[] {
  const bloecke: { beginn: Date; ids: string[]; frage: string | null; antworten: number }[] = [];
  for (const r of rows) {
    const neuerBlock = r.role === "user" || bloecke.length === 0;
    if (neuerBlock) {
      bloecke.push({
        beginn: r.createdAt,
        ids: [r.id],
        frage: r.role === "user" ? r.content : null,
        antworten: r.role === "user" ? 0 : 1,
      });
      continue;
    }
    const letzter = bloecke[bloecke.length - 1];
    letzter.ids.push(r.id);
    letzter.antworten++;
  }
  return bloecke;
}

function renderWortwechsel(w: { beginn: Date; ids: string[]; frage: string | null; antworten: number }, zone: string): string {
  const zeit = new Intl.DateTimeFormat("de-CH", {
    timeZone: zone,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(w.beginn);
  const text = (w.frage ?? "(von dir aus geschrieben)").replace(/\s+/g, " ").trim();
  const anhang = w.antworten > 0 ? ` (+${w.antworten} Antwort${w.antworten > 1 ? "en" : ""})` : "";
  return `- ${zeit}: "${text.slice(0, 90)}${text.length > 90 ? "…" : ""}"${anhang}`;
}

/** Wählt die betroffenen Wortwechsel — oder sagt, warum die Auswahl leer ist. */
function waehle(
  alle: ReturnType<typeof wortwechsel>,
  input: MemoryToolInput,
  zone: string,
): { treffer: ReturnType<typeof wortwechsel> } | { fehler: string } {
  if (input.von || input.bis) {
    const vonD = input.von ? ortszeitZuDate(`${input.von}T00:00`, zone) : null;
    const bisD = input.bis ? ortszeitZuDate(`${input.bis}T23:59`, zone) : null;
    if (input.von && !vonD) return { fehler: `"${input.von}" konnte ich nicht als Datum lesen (Format YYYY-MM-DD).` };
    if (input.bis && !bisD) return { fehler: `"${input.bis}" konnte ich nicht als Datum lesen (Format YYYY-MM-DD).` };
    // Ein Wortwechsel zählt dazu, sobald er IM Zeitraum BEGINNT. Damit bleibt
    // die Einheit erhalten, auch wenn die Antwort erst nach Mitternacht kam.
    return {
      treffer: alle.filter(
        (w) => (!vonD || w.beginn >= vonD) && (!bisD || w.beginn <= bisD),
      ),
    };
  }
  if (input.letzte && input.letzte > 0) {
    return { treffer: alle.slice(-Math.min(input.letzte, MAX_WORTWECHSEL)) };
  }
  return {
    fehler:
      "Sag mir, was weg soll: 'letzte' (die letzten N Wortwechsel) oder 'von'/'bis' (ein Zeitraum). " +
      "Ohne Angabe lösche ich nichts.",
  };
}

/** Ältere Nachrichten zu einem Stichwort oder Zeitraum, wörtlich und mit Datum. */
async function sucheVerlauf(userId: string, input: MemoryToolInput): Promise<string> {
  const zone = zeitzoneOderZurich((await getAthleteProfile(userId)).timezone);
  const vonD = input.von ? ortszeitZuDate(`${input.von}T00:00`, zone) : null;
  const bisD = input.bis ? ortszeitZuDate(`${input.bis}T23:59`, zone) : null;
  if ((input.von && !vonD) || (input.bis && !bisD)) return "Das Datum konnte ich nicht lesen (Format YYYY-MM-DD).";
  const text = (input.match ?? input.content ?? "").trim();
  if (suchWoerter(text).length === 0 && !vonD && !bisD) return "Zum Suchen brauche ich Suchwörter (match) oder einen Zeitraum (von/bis).";
  const grenze = new Date(Date.now() - SUCHE_TAGE * 86_400_000);
  const treffer = await sucheCoachMessages(userId, {
    text,
    von: vonD && vonD > grenze ? vonD : grenze,
    ...(bisD ? { bis: bisD } : {}),
    limit: SUCHE_TREFFER,
  });
  if (treffer.length === 0) {
    return `Dazu steht in den letzten ${SUCHE_TAGE} Tagen nichts im Verlauf. Versuch es mit einem anderen Wort, sonst frag ihn.`;
  }
  // Wenige Treffer dürfen lang sein (ein eingefügter Plan), viele nur kurz.
  const max = Math.max(400, Math.min(4_000, Math.floor(SUCHE_ZEICHEN / treffer.length)));
  const datum = new Intl.DateTimeFormat("de-CH", { timeZone: zone, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const erstes = suchWoerter(text)[0];
  const zeilen = treffer
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((m) => {
      // Auch ohne [[antworten: …]]: alte Knoepfe sind heute kein Angebot mehr.
      const t = ohneCodeMarker(m.content).replace(/\[\[[^\]]*\]\]/g, "").replace(/\s+/g, " ").trim();
      // Der Ausschnitt um das erste Suchwort, nicht der Anfang einer langen Nachricht.
      const stelle = erstes ? t.toLowerCase().indexOf(erstes) : 0;
      const ab = t.length > max && stelle > max / 2 ? Math.floor(stelle - max / 4) : 0;
      return `- ${datum.format(m.createdAt)} ${m.role === "user" ? "ER" : "DU"}: ${ab > 0 ? "… " : ""}${t.slice(ab, ab + max)}${t.length > ab + max ? " …" : ""}`;
    });
  return (
    `${treffer.length} Nachricht${treffer.length === 1 ? "" : "en"} aus dem Verlauf, wörtlich, das Älteste zuerst. Es ist der Stand von damals; gilt davon etwas weiter und steht nicht im Gedächtnis, merk es dir mit 'add':\n` +
    zeilen.join("\n")
  );
}

/** Welche Einträge das Modell mit 'ersetzt' meint — und was davon der Code stehen lässt. */
function loeseErsetzt(angaben: string[], eintraege: MemoryEntry[]): { ids: string[]; hinweise: string[] } {
  const ids: string[] = [];
  const hinweise: string[] = [];
  for (const angabe of angaben.map((a) => String(a).trim()).filter(Boolean)) {
    const genau = eintraege.filter((e) => e.id === angabe);
    const treffer = genau.length > 0 || angabe.length < 4 ? genau : mitText(eintraege, angabe);
    if (treffer.length === 0) {
      hinweise.push(`Zu "${angabe.slice(0, 60)}" gibt es keinen gültigen älteren Eintrag.`);
    } else if (treffer.length > 1) {
      hinweise.push(`Auf "${angabe.slice(0, 60)}" passen ${treffer.length} Einträge — nimm die id:\n${treffer.map((e) => renderEntry(e)).join("\n")}`);
    } else if (!ERSETZBARE_QUELLEN.includes(treffer[0].source)) {
      // Von Hand, aus der Einrichtung oder vom Arzt: das ändert nur er selbst.
      hinweise.push(`Dieser Eintrag stammt von ihm selbst oder vom Arzt und gilt weiter. Sag ihm, dass er dem Neuen widerspricht und auf /profil steht:\n${renderEntry(treffer[0])}`);
    } else if (!ids.includes(treffer[0].id)) {
      ids.push(treffer[0].id);
    }
  }
  return { ids, hinweise };
}

/**
 * Von wem der Satz ist. «Er» und «sein Trainer» nur, wenn das Gespraech es hergibt: «das hast du
 * selbst so festgelegt» ueber einen Satz des Coachs war einer der haeufigsten Fehler des Audits
 * (22.12.2026). Ein blosses «ja» macht aus einem Vorschlag eine Abmachung, aber nicht seinen Satz.
 * Eben jetzt genuegt ein gemeinsames Wort, in den Tagen davor braucht es zwei.
 */
async function urheberDesSatzes(userId: string, satz: string, angabe: unknown, athletenText: string): Promise<{ urheber: GedaechtnisUrheber; hinweis: string | null }> {
  const gemeint = istUrheber(angabe) ? angabe : urheberVon({ id: "", content: satz, source: MEMO_SOURCE, createdAt: new Date() });
  if (gemeint === "coach") return { urheber: "coach", hinweis: null };
  const seine = (await getCoachMessages(userId)).filter((m) => m.role === "user").map((m) => m.content);
  if (gemeint === "trainer") {
    if ([athletenText, ...seine].some(nenntTrainer)) return { urheber: "trainer", hinweis: null };
  } else if (gemeinsameThemen(satz, athletenText) >= 1 || seine.some((t) => gemeinsameThemen(satz, t) >= Math.min(2, Math.max(1, themen(satz).size)))) {
    return { urheber: "athlet", hinweis: null };
  }
  const hinweis = `Als Urheber steht «coach»: in seinen Nachrichten steht davon nichts. Sag also nie, ${gemeint === "trainer" ? "sein Trainer habe es so vorgegeben" : "er habe es so festgelegt"}.`;
  return { urheber: "coach", hinweis: istUrheber(angabe) ? hinweis : null };
}

const deTag = (iso: string) => iso.split("-").reverse().join(".");

export async function executeMemoryTool(userId: string, input: MemoryToolInput, athletenText = ""): Promise<string> {
  if (input.action === "search_chat") return sucheVerlauf(userId, input);

  if (input.action === "list_chat" || input.action === "delete_chat") {
    const profile = await getAthleteProfile(userId);
    const zone = zeitzoneOderZurich(profile.timezone);
    const seit = new Date();
    seit.setDate(seit.getDate() - VERLAUF_TAGE);
    const alle = wortwechsel(await getCoachMessageRows(userId, seit));

    if (alle.length === 0) return `Im Chatverlauf der letzten ${VERLAUF_TAGE} Tage steht nichts.`;

    if (input.action === "list_chat") {
      const gewaehlt = waehle(alle, { ...input, letzte: input.letzte ?? 10 }, zone);
      if ("fehler" in gewaehlt) return gewaehlt.fehler;
      if (gewaehlt.treffer.length === 0) return "In dem Zeitraum steht nichts im Verlauf.";
      return (
        `${gewaehlt.treffer.length} Wortwechsel:\n` +
        gewaehlt.treffer.map((w) => renderWortwechsel(w, zone)).join("\n")
      );
    }

    const gewaehlt = waehle(alle, input, zone);
    if ("fehler" in gewaehlt) return gewaehlt.fehler;
    if (gewaehlt.treffer.length === 0) return "Dazu finde ich nichts im Verlauf — nichts gelöscht.";

    const ids = gewaehlt.treffer.flatMap((w) => w.ids);
    const vorschau = gewaehlt.treffer.map((w) => renderWortwechsel(w, zone)).join("\n");
    const weg = await deleteCoachMessagesByIds(userId, ids);
    revalidatePath("/coach");
    return (
      `${weg} Nachricht${weg === 1 ? "" : "en"} aus ${gewaehlt.treffer.length} Wortwechsel gelöscht:\n${vorschau}\n\n` +
      "Das Gedächtnis ist davon unberührt — was du dir dauerhaft gemerkt hast, steht weiter."
    );
  }

  if (input.action === "list") {
    const existing = await getMemoryEntries(userId);
    const needle = input.match?.trim();
    const woertlich = needle ? mitText(existing, needle) : existing;
    const shown = needle && woertlich.length === 0 ? vomSelben(existing, needle) : woertlich;
    if (shown.length === 0) {
      return needle
        ? `Kein Gedächtnis-Eintrag enthält "${input.match}". Insgesamt sind ${existing.length} Einträge gespeichert.`
        : "Das Gedächtnis ist leer.";
    }
    const max = platzJeEintrag(shown);
    const kopf = woertlich.length > 0 ? `${shown.length} Gedächtnis-Eintrag/-Einträge:` : `Wörtlich steht "${input.match}" nirgends. Vom selben Thema:`;
    return `${kopf}\n${shown.map((e) => renderEntry(e, max)).join("\n")}`;
  }

  if (input.action === "delete") {
    const alle = await getMemoryEntriesAlle(userId);
    const existing = alle.filter((e) => !istErsetzt(e));

    // Über Text statt id auflösbar: im Chat sieht der Coach eine nach der
    // Frage AUSGEWÄHLTE Teilmenge des Gedächtnisses (lib/engines/memory.ts),
    // nicht alle Einträge mit ihren ids — eine id-Pflicht hätte das Löschen
    // dort unmöglich gemacht.
    let hit = input.id ? alle.find((e) => e.id === input.id) : undefined;
    if (!hit && input.match) {
      // Zuerst, was gilt. Ein ersetzter nur, wenn sonst nichts passt: den will er ganz weghaben.
      const geltend = mitText(existing, input.match);
      const matches = geltend.length > 0 ? geltend : mitText(alle, input.match);
      // Sackgasse vermeiden: bei null Treffern die Einträge gleich mitliefern,
      // statt das Modell mit "nichts gefunden" alleinzulassen. Ein Begriff aus
      // der Auswahl muss im Roheintrag gar nicht wörtlich vorkommen.
      if (matches.length === 0) {
        const liste = existing.length > 0 ? `\nGespeichert ist:\n${existing.map((e) => renderEntry(e)).join("\n")}` : "";
        return `Kein Gedächtnis-Eintrag enthält "${input.match}" — nichts gelöscht.${liste}`;
      }
      if (matches.length > 1) {
        return (
          `Auf "${input.match}" passen ${matches.length} Einträge — frag den Athleten, welcher weg soll:\n` +
          matches.map((e) => renderEntry(e)).join("\n")
        );
      }
      hit = matches[0];
    }
    if (!hit) return "Zum Löschen brauche ich entweder eine id oder ein Textstück aus dem Eintrag (match).";

    // «Vergiss das, es bleibt wie vorher»: was der Geloeschte ersetzt hatte, gilt nicht von selbst wieder.
    const vorher = alle.filter((e) => e.ersetztDurch === hit.id).map((e) => `«${ohneEtikett(e.content).slice(0, 400)}»`);
    await deleteMemoryEntry(userId, hit.id);
    revalidatePath("/profil");
    const satz = ohneEtikett(hit.content);
    return (
      `Eintrag gelöscht: "${satz.slice(0, 60)}${satz.length > 60 ? "…" : ""}"` +
      (vorher.length > 0 ? `\nEr hatte ersetzt: ${vorher.join(" und ")}. Soll das wieder gelten, merk es mit 'add' neu.` : "")
    );
  }

  const satz = ohneEtikett(input.content ?? "");
  if (!satz) return "Ohne Inhalt kann ich nichts merken.";
  // Als Notiz stand eine Koerperanalyse mit fuenfzehn Zahlen vor jeder Antwort, und ein Verlauf war
  // daraus nicht zu lesen. Die Zahlen gehoeren in die Messreihen (lib/messreihen.ts).
  if (input.art === "messwert" || artVon({ id: "", content: satz, source: MEMO_SOURCE, createdAt: new Date() }).art === "messwert") {
    return (
      "NICHT gespeichert: das sind Messwerte. Trag sie mit log_health_metric unter werte ein, jede Zahl einzeln mit groesse, wert, einheit und date. " +
      "Steht darin sonst etwas Dauerhaftes, merk nur diesen Satz."
    );
  }
  const heute = todayIsoZurich();
  const wunschEnde = input.gueltigBis?.trim() || null;
  // Ein Ende, das vorbei oder unlesbar ist, wird nicht gesetzt: um den Jahreswechsel traegt das
  // Modell gern das alte Jahr ein, und der Eintrag waere im selben Moment ungueltig.
  const ende = wunschEnde && istIsoTag(wunschEnde) && wunschEnde >= heute ? wunschEnde : null;
  // Das Ende steht auch im Satz, damit ihn jeder Leser gleich versteht.
  const content = ende && giltBis(satz) == null ? `${satz.replace(/[.\s]+$/, "")}. Gilt bis ${deTag(ende)}.` : satz;
  const thema = themaText(input.thema);
  const { urheber, hinweis } = await urheberDesSatzes(userId, satz, input.urheber, athletenText);

  // MEMO_SOURCE statt "chat": ein ausdrücklich gemerkter Fakt darf nicht in
  // derselben 25er-Quote landen wie jede Routine-Planinstruktion und dort
  // still verdrängt werden (siehe lib/repo.ts addMemoryEntry).
  const bestand = await getMemoryEntries(userId);
  // Zuerst das Neue, dann der Vermerk am Alten: bricht es dazwischen ab, stehen zwei
  // Einträge da statt keiner.
  const neueId = await addMemoryEntry(userId, content, MEMO_SOURCE, undefined, { art: artZumSpeichern(input.art, satz), urheber, thema, gueltigBis: ende });
  const uebrige = bestand.filter((e) => e.id !== neueId);
  const { ids, hinweise } = loeseErsetzt(Array.isArray(input.ersetzt) ? input.ersetzt : [], uebrige);
  // Je Thema gilt ein Stand (R-131). Den ersetzten Satz nennt die Antwort ganz: gilt er daneben
  // weiter, war das Thema zu weit gefasst, und der Coach kann es im selben Zug richten.
  const gleichesThema = abgeloestDurchThema({ thema, gueltigBis: ende, content }, uebrige, Date.now()).filter((e) => !ids.includes(e.id));
  const ersetzt = await markiereErsetzt(userId, [...ids, ...gleichesThema.map((e) => e.id)], heute, neueId);
  const nachThema = gleichesThema.filter((e) => ersetzt.includes(e.id));
  revalidatePath("/profil");

  const teile = [`Gemerkt: "${content.slice(0, 80)}${content.length > 80 ? "…" : ""}"`];
  const nachAngabe = ersetzt.length - nachThema.length;
  if (nachAngabe > 0) teile.push(`${nachAngabe === 1 ? "Ein älterer Eintrag gilt" : `${nachAngabe} ältere Einträge gelten`} damit als überholt.`);
  if (nachThema.length > 0) {
    teile.push(
      `Zum Thema «${thema}» gilt nur noch das Neue. Ersetzt: ${nachThema.map((e) => `«${ohneEtikett(e.content).slice(0, 600)}»`).join(" und ")}. ` +
        "Gilt davon etwas daneben weiter, merk es gleich nochmals mit einem genaueren Thema.",
    );
  }
  if (wunschEnde && !ende) {
    teile.push(
      `Das Ende "${wunschEnde}" ${istIsoTag(wunschEnde) ? "ist schon vorbei" : "konnte ich nicht lesen (YYYY-MM-DD)"}, der Eintrag steht deshalb ohne Ende da. ` +
        `Hat er eines, ruf 'add' nochmals auf, mit demselben content, dem richtigen gueltigBis und "${neueId}" in 'ersetzt'.`,
    );
  }
  if (hinweis) teile.push(hinweis);
  teile.push(...hinweise);
  if (!input.ersetzt?.length) {
    const aehnlich = aehnlicheEintraege(content, uebrige.filter((e) => !ersetzt.includes(e.id)));
    if (aehnlich.length > 0) {
      teile.push(
        "Ältere Einträge zum selben Thema:\n" +
          aehnlich.map((e) => renderEntry(e)).join("\n") +
          "\nGilt einer davon mit dem Neuen nicht mehr, ruf 'add' jetzt nochmals auf, mit demselben content und seiner id in 'ersetzt'. Gelten sie daneben weiter, lass sie stehen.",
      );
    }
  }
  // Ein Wunsch an die Texte wirkt nur als Einstellung (R-136). Mit einem Ende ist er keine.
  const vorlieben = ende ? [] : await merkeTextVorliebe(userId, content);
  if (vorlieben.length > 0) {
    teile.push(`Dazu als feste Einstellung gesetzt: ${vorlieben.map((v) => TEXT_VORLIEBE_NAME[v]).join(", ")} kommen in deinen Texten nicht mehr vor. Der Code hält das ein, er kann es auf /coach ändern.`);
  }
  const art = regelArt(content);
  if (art === "festeRegeln" && !schonAlsRegel(content, (await getAthleteProfile(userId)).trainingSkeleton?.festeRegeln)) {
    teile.push("Das ist eine Regel, die der Code prüfen kann: setz sie zusätzlich mit update_athlete_settings (festeRegeln). Gilt sie an einem Wochentag für jede Einheit, sind es dort nieVormittagsAn, keineIntensitaetAn oder dauerGrenzen. Als Notiz allein hält sie den Plan nicht auf.");
  } else if (art === "makroplan") {
    teile.push("Wochen mit Stunden oder Fahrtagen gehören in den Makroplan: update_athlete_settings (makroplan). Als Notiz allein bindet er die Planung nicht.");
  }
  return teile.join("\n");
}
