// Vorschlagen, pruefen, entscheiden, ausfuehren — der Weg jeder Aktion.
//
//   schlageVor()   Katalog → Leitplanken → Marke & Recht (Code, dann zweite
//                  Meinung) → Stufe: selbst freigegeben oder „wartet“ auf dich
//                  Ist Marke & Recht eine Routine (Motor „abo“), endet der Weg
//                  nach dem Code bei „pruefung“; die Routine urteilt spaeter
//                  (beurteileAusRoutine), sonst nach RECHT_AUSFALL_STUNDEN der
//                  Takt (rechtAusfall) — danach derselbe Weg wie oben.
//   entscheide()   dein Ja / Nein / „ändern: …“ — nur solange sie wartet
//   fuehreAus()    nur „freigegeben“, und nur EINMAL: der Uebergang
//                  freigegeben → ausfuehrung ist ein bedingtes UPDATE, wer ihn
//                  gewinnt, fuehrt aus (zwei Takte, ein Doppelklick auf
//                  Telegram — es gibt nur einen Gewinner)
//   verfalle()     Schweigen heisst Nein: nach freigabeStunden „verfallen“
//
// ── WAS DER CODE ENTSCHEIDET, NICHT DIE ROLLE ──────────────────────────────
//
// Ob die Aktion ueberhaupt existiert (Katalog), wie riskant sie ist (Stufe),
// ob Geld da ist (Leitplanken), ob der Text hinaus darf (pruefung.ts). Die
// Rolle bekommt bei jeder Ablehnung den Grund zurueck und kann es besser
// machen — aber nie um die Grenze herum.

import { and, desc, eq, inArray, isNotNull, isNull, lt, lte, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { marketingAktionen, marketingBilder } from "@/db/schema";
import { darfSelbst, eigeneBilder, eintragVon, lesePruefbar, texteVon, type Kontext, type Pruefbare, type StufeNoetig } from "./aktionen";
import { FOTO_FREIGEBENDE_STATUS, FOTO_TYPEN, fotoFehler, fotosImVorschlag, type Gehalten } from "./fotoSperre";
import { pruefeText, urteil, type Befund } from "./pruefung";
import type { MarketingEinstellungen } from "./einstellungen";
import { RECHT_AUSFALL_STUNDEN, RECHT_FENSTER_TEXT, rechtAusfallAb } from "./rechtFenster";
import type { RolleId } from "./rollen";

export { RECHT_AUSFALL_STUNDEN };

export type ZweiteMeinungUrteil = { urteil: "freigeben" | "aendern" | "sperren"; gruende: string[]; aenderung: string };

export type Pruefung = {
  urteil: "freigeben" | "aendern" | "sperren";
  befunde: Befund[];
  /**
   * Die zweite Meinung der Rolle „Marke & Recht“ — fehlt, wenn schon der Code
   * gesperrt hat oder nichts oeffentlich ist; null, solange die Routine noch
   * nicht geurteilt hat (Status „pruefung“). `ueber: "abo"`: das Urteil kam
   * von der Claude-Code-Routine, nicht aus der App.
   */
  zweiteMeinung?: (ZweiteMeinungUrteil & { ueber?: "app" | "abo"; laufId?: string }) | null;
  /** Wie viele Folien selbst gestaltet sind — deren Bild prueft der Code nicht, nur titel/text (Freigaben zeigt den Hinweis). */
  eigeneBilder?: number;
  /** Die Routine von Marke & Recht hat innert RECHT_AUSFALL_STUNDEN nicht geurteilt — die Aktion ging ungeprueft an dich. */
  rechtAusgefallen?: boolean;
  /** Du hast entschieden, waehrend sie noch auf Marke & Recht wartete. */
  inhaberVorRecht?: boolean;
};

/** Der Vermerk, wenn die Routine nicht kam — derselbe Satz in Telegram und auf /admin/marketing/freigaben. */
export const RECHT_AUSFALL_TEXT = "Marke & Recht hat nicht geprüft (Routine lief nicht)";

/**
 * Was nach Marke & Recht mit einer Aktion geschieht — EINE Regel fuer beide
 * Wege: die zweite Meinung der App (sofort in schlageVor) und das Urteil der
 * Routine (spaeter in beurteileAusRoutine).
 *
 *   sperren                    → blockiert, geht nie hinaus
 *   aendern                    → wartet auf dich, auch auf Stufe 3
 *   eigene Folie im Vorschlag  → wartet auf dich (den Text im Bild liest der Code nicht)
 *   ueber den Abo-Weg          → wartet auf dich (siehe beurteileAusRoutine)
 *   sonst                      → die Stufe entscheidet
 */
export function statusNachPruefung(a: {
  stufe: StufeNoetig;
  autonomie: number;
  zweiteMeinung: Pruefung["zweiteMeinung"];
  eigeneBilder: number;
  ueberAbo?: boolean;
}): "blockiert" | "freigegeben" | "wartet" {
  if (a.zweiteMeinung?.urteil === "sperren") return "blockiert";
  const selbst = !a.ueberAbo && darfSelbst(a.stufe, a.autonomie) && a.zweiteMeinung?.urteil !== "aendern" && a.eigeneBilder === 0;
  return selbst ? "freigegeben" : "wartet";
}

function gesperrtText(z: ZweiteMeinungUrteil): string {
  return `Marke & Recht hat gesperrt:\n${z.gruende.map((g) => `- ${g}`).join("\n")}${z.aenderung ? `\nVorschlag: ${z.aenderung}` : ""}`;
}

/** Die zweite Meinung — eingesteckt, damit Tests sie ersetzen koennen (lib/marketing/rechtMeinung.ts im Betrieb). */
export type ZweiteMeinung = (p: Pruefbare) => Promise<Pruefung["zweiteMeinung"]>;

/** Was eine Aktion ueber Geld und Kapazitaet wissen muss — vom Aufrufer aus der Lage gefuellt. */
export type Geldlage = {
  werbebudgetRappen: number;
  kapazitaet: { ok: boolean; grund: string };
};

export type Vorschlag = {
  rolle: RolleId;
  laufId: string | null;
  typ: string;
  nutzlast: unknown;
  begruendung: string;
  erwartung?: string;
  /** Fruehestens dann ausfuehren (geplante Beitraege). */
  ausfuehrenAb?: Date | null;
  einst: MarketingEinstellungen;
  kontext?: Partial<Kontext>;
  geld: Geldlage;
  zweiteMeinung?: ZweiteMeinung;
  jetzt?: Date;
};

export type VorschlagErgebnis =
  | { status: "ungueltig"; text: string }
  | { status: "blockiert"; id: string; text: string }
  | { status: "pruefung"; id: string; text: string; stufe: number }
  | { status: "wartet"; id: string; text: string; stufe: number }
  | { status: "freigegeben"; id: string; text: string; stufe: number };

const WACHSTUM = new Set(["google.kampagne", "meta.kampagne"]);

function befundText(b: Befund[]): string {
  return b.map((x) => `- ${x.regel}${x.stelle ? ` („${x.stelle}“)` : ""}`).join("\n");
}

/**
 * Die Fotos, die Vorschlaege in der Datenbank halten (jeder Status ausser
 * FOTO_FREIGEBENDE_STATUS): Name → Titel. Fuer die Sperre in schlageVor und
 * fuer „frei“ in bild_vorlagen_lesen — die Routinen schreiben das Register
 * nicht zurueck, also steht ein vorgeschlagenes Foto nur hier.
 */
export async function fotosInVorschlaegen(): Promise<Gehalten> {
  const zeilen = await db
    .select({ typ: marketingAktionen.typ, nutzlast: marketingAktionen.nutzlast, titel: marketingAktionen.titel })
    .from(marketingAktionen)
    .where(and(inArray(marketingAktionen.typ, [...FOTO_TYPEN]), notInArray(marketingAktionen.status, [...FOTO_FREIGEBENDE_STATUS])));
  const gehalten: Gehalten = new Map();
  for (const z of zeilen) for (const foto of fotosImVorschlag(z.typ, (z.nutzlast ?? {}) as Record<string, unknown>)) if (!gehalten.has(foto)) gehalten.set(foto, z.titel);
  return gehalten;
}

export async function schlageVor(v: Vorschlag): Promise<VorschlagErgebnis> {
  const jetzt = v.jetzt ?? new Date();
  const kontext: Kontext = { maxAenderung: v.einst.tagesAenderungMax, ...v.kontext };
  const gelesen = lesePruefbar(v.rolle, v.typ, v.nutzlast, kontext);
  if (!gelesen.ok) return { status: "ungueltig", text: gelesen.fehler };
  const p = gelesen.p;
  // Eigene Folien (Claude Code): das Bild muss es geben, im Format seines
  // Einsatzes. Ein erfundenes oder falsch geschnittenes Bild ist ein Fehler
  // der Rolle — keine Zeile, nur der Grund, damit sie es richtig hochlaedt.
  const eigene = eigeneBilder(p.eintrag.typ, p.nutzlast);
  if (eigene.length) {
    const da = await db
      .select({ id: marketingBilder.id, format: marketingBilder.format })
      .from(marketingBilder)
      .where(inArray(marketingBilder.id, [...new Set(eigene.map((b) => b.id))]));
    const format = new Map(da.map((b) => [b.id, b.format]));
    for (const b of eigene) {
      if (!format.has(b.id)) return { status: "ungueltig", text: `Das Bild ${b.id} gibt es nicht — erst hochladen (POST /api/marketing/arbeiter/bild), dann die Bild-ID verwenden.` };
      if (format.get(b.id) !== b.format) return { status: "ungueltig", text: `Das Bild ${b.id} ist im Format ${format.get(b.id)} hochgeladen, hier braucht es ${b.format}.` };
    }
  }
  // Jedes Foto nur einmal (Fynn, 09.11.2026): nicht im Register, nicht in
  // einem anderen lebenden Vorschlag, nicht zweimal in diesem. Wie ein
  // falsches Bild ein Fehler der Rolle — keine Zeile, nur der Grund.
  if (fotosImVorschlag(p.eintrag.typ, p.nutzlast).length) {
    const andere = [...(await fotosInVorschlaegen())].map(([foto, titel]) => ({ foto, titel }));
    const fehler = fotoFehler(p.eintrag.typ, p.nutzlast, andere);
    if (fehler) return { status: "ungueltig", text: fehler };
  }
  const begruendung = String(v.begruendung ?? "").trim().slice(0, 2000) || "(keine Begründung)";
  const erwartung = v.erwartung ? String(v.erwartung).trim().slice(0, 1000) : null;

  const blockiere = async (grund: string, pruefung?: Pruefung): Promise<VorschlagErgebnis> => {
    const [row] = await db
      .insert(marketingAktionen)
      .values({
        rolle: v.rolle,
        laufId: v.laufId,
        typ: p.eintrag.typ,
        nutzlast: p.nutzlast,
        titel: p.titel,
        begruendung,
        erwartung,
        stufe: p.stufe,
        status: "blockiert",
        pruefung: pruefung ?? { urteil: "sperren", befunde: [{ stufe: "sperren", regel: grund, stelle: "" }] },
        entschiedenVon: "code",
        entschiedenAm: jetzt,
      })
      .returning({ id: marketingAktionen.id });
    return { status: "blockiert", id: row.id, text: grund };
  };

  // ── Leitplanken: Geld und Kapazitaet ────────────────────────────────────
  if (p.eintrag.kostetGeld) {
    if (!v.einst.werbungFreigegeben) {
      return blockiere("Bezahlte Werbung ist nicht freigegeben — der Inhaber schaltet sie in den Einstellungen ein, sobald Messung und Probezeit stehen.");
    }
    if (p.eintrag.typ === "budget.verteilen") {
      const summe = Math.round(((p.nutzlast.google as number) + (p.nutzlast.meta as number)) * 100);
      if (summe > v.geld.werbebudgetRappen) {
        return blockiere(`Die Verteilung (${(summe / 100).toFixed(2)} CHF) übersteigt das Werbebudget der Leitplanken (${(v.geld.werbebudgetRappen / 100).toFixed(2)} CHF pro Monat).`);
      }
    }
    // Eine neue Kampagne, deren Tagesbudget ueber einen Monat mehr kostet, als
    // die Werbung insgesamt haben darf, zoege sonst am naechsten Tag die
    // Notbremse — besser gar nicht erst anlegen.
    if ((p.eintrag.typ === "google.kampagne" || p.eintrag.typ === "meta.kampagne") && Math.round((p.nutzlast.tagesbudgetChf as number) * 100) * 30 > v.geld.werbebudgetRappen) {
      return blockiere(`${(p.nutzlast.tagesbudgetChf as number).toFixed(2)} CHF pro Tag sind über einen Monat mehr als das Werbebudget (${(v.geld.werbebudgetRappen / 100).toFixed(2)} CHF).`);
    }
    const waechst =
      WACHSTUM.has(p.eintrag.typ) ||
      ((p.eintrag.typ === "google.status" || p.eintrag.typ === "meta.status") && p.nutzlast.status === "einschalten") ||
      ((p.eintrag.typ === "google.budget" || p.eintrag.typ === "meta.budget") &&
        kontext.tagesbudgetAltRappen !== undefined &&
        Math.round((p.nutzlast.tagesbudgetChf as number) * 100) > kontext.tagesbudgetAltRappen);
    if (waechst && !v.geld.kapazitaet.ok) {
      return blockiere(`Kein Wachstum: ${v.geld.kapazitaet.grund}.`);
    }
  }

  // ── Marke & Recht ───────────────────────────────────────────────────────
  let pruefung: Pruefung | null = null;
  if (p.eintrag.oeffentlich) {
    const befunde = p.texte.flatMap((t) => pruefeText(t.text, { art: t.art, jetzt }));
    pruefung = { urteil: urteil(befunde), befunde, ...(eigene.length ? { eigeneBilder: eigene.length } : {}) };
    if (pruefung.urteil !== "freigeben") {
      const r = await blockiere("Marke & Recht (Prüfung im Code)", pruefung);
      return { ...r, text: `Marke & Recht hat den Vorschlag ${pruefung.urteil === "sperren" ? "gesperrt" : "zur Änderung zurückgegeben"}:\n${befundText(befunde)}\nÜberarbeite ihn und schlag ihn neu vor.` };
    }
    if (v.einst.motor.recht === "abo") {
      // Marke & Recht ist eine Claude-Code-Routine (Entscheidung vom
      // 11.10.2026: keine Rolle mehr ueber OpenRouter). Die App ruft deshalb
      // KEIN Modell: die Aktion wartet im Status „pruefung“ — keine Telegram-
      // Freigabe, keine Selbstfreigabe, keine Ausfuehrung —, bis die Routine
      // urteilt (stuendlich, beurteileAusRoutine) oder der Takt sie nach
      // RECHT_AUSFALL_STUNDEN im Fenster der Routine ungeprueft an dich
      // schickt (rechtAusfall).
      //
      // FRIST: auch „pruefung“ verfaellt — aber erst nach dem Ausfall plus
      // deiner Frist. Mit der Frist ab jetzt verfiele ein Abend-Vorschlag bei
      // freigabeStunden 1–2 still, bevor der Ausfall ihn je an dich schickt
      // (der Takt raeumt VOR dem Ausfall auf; Pruefung vom 11.10.2026). So
      // verfaellt er nur, wenn auch der Takt nicht lief; das Urteil und der
      // Ausfall setzen die Frist neu, sobald du gefragt wirst.
      pruefung.zweiteMeinung = null;
      const [row] = await db
        .insert(marketingAktionen)
        .values({
          rolle: v.rolle,
          laufId: v.laufId,
          typ: p.eintrag.typ,
          nutzlast: p.nutzlast,
          titel: p.titel,
          begruendung,
          erwartung,
          stufe: p.stufe,
          status: "pruefung",
          pruefung,
          // Ausdruecklich: der Ausfall zaehlt ab createdAt, die Frist ab jetzt — dieselbe Uhr.
          createdAt: jetzt,
          faelligBis: new Date(rechtAusfallAb(jetzt).getTime() + v.einst.freigabeStunden * 3_600_000),
          ausfuehrenAb: v.ausfuehrenAb ?? null,
        })
        .returning({ id: marketingAktionen.id });
      return {
        status: "pruefung",
        id: row.id,
        stufe: p.stufe,
        text: `Der Code hat nichts gefunden. Jetzt prüft Marke & Recht (stündlich ${RECHT_FENSTER_TEXT}), danach entscheidet der Inhaber — ohne Prüfung geht der Vorschlag nach ${RECHT_AUSFALL_STUNDEN} Stunden in diesem Fenster trotzdem an ihn. Nicht nochmals einreichen.`,
      };
    }
    if (v.zweiteMeinung) {
      let zweite: Pruefung["zweiteMeinung"] = null;
      try {
        zweite = await v.zweiteMeinung(p);
      } catch (err) {
        // Ohne zweite Meinung geht nichts selbst hinaus: der Vorschlag wartet
        // dann auf dich, mit dem Vermerk, dass die Pruefung ausfiel.
        console.error("[Marketing] Zweite Meinung fehlgeschlagen:", err);
        zweite = { urteil: "aendern", gruende: ["Die Prüfung durch Marke & Recht ist ausgefallen — bitte selbst lesen."], aenderung: "" };
      }
      pruefung.zweiteMeinung = zweite;
    }
  }

  // ── Stufe: selbst oder du ───────────────────────────────────────────────
  const autonomie = v.einst.autonomie[v.rolle] ?? 1;
  // Die Regel steht in statusNachPruefung — dieselbe fuer das spaetere Urteil
  // der Routine: „sperren“ blockiert, „aendern“ und eigene Folien nehmen der
  // Rolle die Selbstfreigabe, sonst entscheidet die Stufe.
  const nach = statusNachPruefung({ stufe: p.stufe, autonomie, zweiteMeinung: pruefung?.zweiteMeinung, eigeneBilder: eigene.length });
  if (nach === "blockiert") {
    const r = await blockiere("Marke & Recht (zweite Meinung)", pruefung ?? undefined);
    return { ...r, text: gesperrtText(pruefung?.zweiteMeinung as ZweiteMeinungUrteil) };
  }
  const selbst = nach === "freigegeben";
  const status = nach;
  const [row] = await db
    .insert(marketingAktionen)
    .values({
      rolle: v.rolle,
      laufId: v.laufId,
      typ: p.eintrag.typ,
      nutzlast: p.nutzlast,
      titel: p.titel,
      begruendung,
      erwartung,
      stufe: p.stufe,
      status,
      pruefung,
      entschiedenVon: selbst ? `rolle:${v.rolle}` : null,
      entschiedenAm: selbst ? jetzt : null,
      faelligBis: selbst ? null : new Date(jetzt.getTime() + v.einst.freigabeStunden * 3_600_000),
      ausfuehrenAb: v.ausfuehrenAb ?? null,
    })
    .returning({ id: marketingAktionen.id });
  return selbst
    ? { status: "freigegeben", id: row.id, stufe: p.stufe, text: `Freigegeben im Rahmen deiner Stufe (${autonomie}) — wird ${v.ausfuehrenAb ? `ab ${v.ausfuehrenAb.toISOString().slice(0, 16)} UTC` : "im nächsten Schritt"} ausgeführt.` }
    : { status: "wartet", id: row.id, stufe: p.stufe, text: `Wartet auf das Ja des Inhabers (nötige Stufe ${p.stufe}, deine Stufe ${autonomie}). Ohne Antwort verfällt der Vorschlag nach ${v.einst.freigabeStunden} Stunden.` };
}

export type Entscheid = "ja" | "nein" | "aendern";

/**
 * Deine Entscheidung. Wirkt nur auf eine Aktion, die WARTET — eine schon
 * entschiedene, verfallene oder ausgefuehrte bleibt, wie sie ist (zweiter
 * Tipp auf Telegram, alter Tab).
 *
 * auchInPruefung: auf der Seite darfst du auch entscheiden, solange Marke &
 * Recht (Routine) noch nicht geurteilt hat — dein Ja ist die letzte Instanz.
 * In der Zeile steht dann `inhaberVorRecht`. Telegram kennt diese Aktionen
 * nicht (sie bekommen erst nach dem Urteil eine Nachricht).
 */
export async function entscheide(
  id: string,
  e: Entscheid,
  wunsch?: string,
  jetzt = new Date(),
  opts: { auchInPruefung?: boolean } = {},
): Promise<{ ok: boolean; status: string; titel?: string }> {
  const neu = e === "ja" ? "freigegeben" : e === "nein" ? "abgelehnt" : "abgelehnt";
  const r = await db
    .update(marketingAktionen)
    .set({
      status: neu,
      entschiedenVon: "du",
      entschiedenAm: jetzt,
      aenderungswunsch: e === "aendern" ? (wunsch ?? "").trim().slice(0, 2000) || "ändern" : null,
      // In SET liest Postgres die ALTEN Werte — „status“ ist hier der vor der Entscheidung.
      pruefung: sql`case when ${marketingAktionen.status} = 'pruefung' then coalesce(${marketingAktionen.pruefung}, '{}'::jsonb) || '{"inhaberVorRecht": true}'::jsonb else ${marketingAktionen.pruefung} end`,
      updatedAt: jetzt,
    })
    .where(
      and(
        eq(marketingAktionen.id, id),
        opts.auchInPruefung ? inArray(marketingAktionen.status, ["wartet", "pruefung"]) : eq(marketingAktionen.status, "wartet"),
      ),
    )
    .returning({ status: marketingAktionen.status, titel: marketingAktionen.titel });
  if (r.length === 0) {
    const [jetzig] = await db.select({ status: marketingAktionen.status, titel: marketingAktionen.titel }).from(marketingAktionen).where(eq(marketingAktionen.id, id)).limit(1);
    return { ok: false, status: jetzig?.status ?? "unbekannt", titel: jetzig?.titel };
  }
  return { ok: true, status: r[0].status, titel: r[0].titel };
}

/** Schweigen heisst Nein: was ueber die Frist wartet (auf dich oder auf Marke & Recht), verfaellt. */
export async function verfalle(jetzt = new Date()): Promise<number> {
  const r = await db
    .update(marketingAktionen)
    .set({ status: "verfallen", entschiedenVon: "code", entschiedenAm: jetzt, updatedAt: jetzt })
    .where(and(inArray(marketingAktionen.status, ["wartet", "pruefung"]), lt(marketingAktionen.faelligBis, jetzt)))
    .returning({ id: marketingAktionen.id });
  // Freigegeben, aber der Zugang kam nie: nach 14 Tagen weg, ein geplanter
  // Beitrag schon 2 Tage nach seinem Termin. Wer entschieden hat (du), bleibt
  // stehen — verfallen ist sie, weil die Verbindung fehlte, nicht dein Ja.
  const tag = 86_400_000;
  const w = await db
    .update(marketingAktionen)
    .set({
      status: "verfallen",
      ergebnis: sql`${marketingAktionen.ergebnis} || jsonb_build_object('verfallen', ${"Die Verbindung kam nicht rechtzeitig — nichts wurde veröffentlicht."}::text)`,
      updatedAt: jetzt,
    })
    .where(
      and(
        eq(marketingAktionen.status, "freigegeben"),
        sql`${marketingAktionen.ergebnis} ? 'wartetAuf'`,
        or(
          sql`(${marketingAktionen.ergebnis} ->> 'seit')::timestamptz < ${new Date(jetzt.getTime() - WARTEN_AUF_VERBINDUNG_TAGE * tag)}`,
          and(isNotNull(marketingAktionen.ausfuehrenAb), lt(marketingAktionen.ausfuehrenAb, new Date(jetzt.getTime() - GEPLANT_HOECHSTENS_SPAETER_TAGE * tag))),
        ),
      ),
    )
    .returning({ id: marketingAktionen.id });
  return r.length + w.length;
}

// ── Marke & Recht als Routine ──────────────────────────────────────────────

/** Was auf Marke & Recht wartet — die aeltesten zuerst (Werkzeug pruefungen_lesen). */
export async function wartendAufRecht(n = 10) {
  return db.select().from(marketingAktionen).where(eq(marketingAktionen.status, "pruefung")).orderBy(marketingAktionen.createdAt).limit(n);
}

export async function anzahlAufRecht(): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(marketingAktionen).where(eq(marketingAktionen.status, "pruefung"));
  return Number(r?.n ?? 0);
}

export type RoutinenUrteil = ZweiteMeinungUrteil;

type UrteilErgebnis =
  | { ok: true; status: "wartet" | "blockiert" | "freigegeben"; titel: string; rolle: string }
  | { ok: false; status: string | null; titel?: string };

/**
 * Ein Urteil von Marke & Recht auf eine Aktion im Status „pruefung“ — EIN Weg
 * fuer beide Herkuenfte: die Routine (beurteileAusRoutine) und die zweite
 * Meinung der App, die der Takt nachholt (pruefeWartendeInApp). Dieselben
 * Felder in `pruefung` wie in schlageVor, dieselbe Regel (statusNachPruefung).
 *
 * GLEICHZEITIGKEIT: der Uebergang aus „pruefung“ ist EIN bedingtes UPDATE
 * (… where status = 'pruefung'). Zwei parallele Laeufe (Ultracode) oder dein
 * Ja auf der Seite im selben Moment: genau einer gewinnt, der andere bekommt
 * { ok: false } mit dem jetzigen Status. Das Lesen davor holt nur Stufe und
 * Rolle — es entscheidet nichts.
 */
async function wendeRechtUrteilAn(
  aktionId: string,
  u: ZweiteMeinungUrteil,
  a: { einst: MarketingEinstellungen; ueber: "app" | "abo"; laufId: string | null; jetzt: Date },
): Promise<UrteilErgebnis> {
  const [z] = await db
    .select({ rolle: marketingAktionen.rolle, stufe: marketingAktionen.stufe, typ: marketingAktionen.typ, nutzlast: marketingAktionen.nutzlast })
    .from(marketingAktionen)
    .where(eq(marketingAktionen.id, aktionId))
    .limit(1);
  if (!z) return { ok: false, status: null };
  const zweite: NonNullable<Pruefung["zweiteMeinung"]> = {
    urteil: u.urteil,
    gruende: u.gruende.map((g) => String(g).trim().slice(0, 500)).filter(Boolean).slice(0, 8),
    aenderung: String(u.aenderung ?? "").trim().slice(0, 2000),
    ueber: a.ueber,
    ...(a.laufId ? { laufId: a.laufId } : {}),
  };
  const ueberAbo = a.ueber === "abo";
  const nach = statusNachPruefung({
    stufe: Math.min(4, Math.max(1, z.stufe)) as StufeNoetig,
    autonomie: a.einst.autonomie[z.rolle as RolleId] ?? 1,
    zweiteMeinung: zweite,
    eigeneBilder: eigeneBilder(z.typ, (z.nutzlast ?? {}) as Record<string, unknown>).length,
    ueberAbo,
  });
  // statusNachPruefung mit ueberAbo gibt nie „freigegeben“ — hier trotzdem
  // ausdruecklich, damit ein spaeterer Umbau der Regel diese Grenze nicht still oeffnet.
  const status: "wartet" | "blockiert" | "freigegeben" = ueberAbo && nach === "freigegeben" ? "wartet" : nach;
  const selbst = status === "freigegeben";
  const r = await db
    .update(marketingAktionen)
    .set({
      status,
      pruefung: sql`coalesce(${marketingAktionen.pruefung}, '{}'::jsonb) || ${JSON.stringify({ zweiteMeinung: zweite })}::jsonb`,
      entschiedenVon: status === "blockiert" ? "code" : selbst ? `rolle:${z.rolle}` : null,
      entschiedenAm: status === "wartet" ? null : a.jetzt,
      // Die Frist fuer dein Ja beginnt, wenn du gefragt wirst — nicht beim Vorschlag.
      faelligBis: status === "wartet" ? new Date(a.jetzt.getTime() + a.einst.freigabeStunden * 3_600_000) : null,
      updatedAt: a.jetzt,
    })
    .where(and(eq(marketingAktionen.id, aktionId), eq(marketingAktionen.status, "pruefung")))
    .returning({ titel: marketingAktionen.titel, rolle: marketingAktionen.rolle });
  if (r.length === 0) {
    const [jetzig] = await db.select({ status: marketingAktionen.status, titel: marketingAktionen.titel }).from(marketingAktionen).where(eq(marketingAktionen.id, aktionId)).limit(1);
    return { ok: false, status: jetzig?.status ?? null, titel: jetzig?.titel };
  }
  return { ok: true, status, titel: r[0].titel, rolle: r[0].rolle };
}

/**
 * Das Urteil der Routine „Marke & Recht“ (Werkzeug urteil_abgeben). Wirkt wie
 * die zweite Meinung in schlageVor und nur auf eine Aktion im Status
 * „pruefung“ (wendeRechtUrteilAn).
 *
 * SICHERHEIT: Alle Claude-Code-Routinen teilen EINEN Schluessel
 * (lib/marketing/arbeiter.ts). Eine Routine koennte sich also als „recht“
 * ausgeben und ihren eigenen Vorschlag freisprechen. Deshalb gibt ein Urteil
 * ueber diesen Weg NIE die Selbstfreigabe frei — auch nicht auf Stufe 2 oder
 * 3 und auch nicht bei „freigeben“: die Aktion geht immer an dich. Wer das
 * aendern will, braucht zuerst einen eigenen Schluessel fuer Marke & Recht.
 */
export async function beurteileAusRoutine(
  aktionId: string,
  u: RoutinenUrteil,
  a: { einst: MarketingEinstellungen; laufId: string | null; jetzt?: Date },
): Promise<{ ok: true; status: "wartet" | "blockiert"; titel: string; rolle: string } | { ok: false; status: string | null; titel?: string }> {
  const r = await wendeRechtUrteilAn(aktionId, u, { einst: a.einst, ueber: "abo", laufId: a.laufId, jetzt: a.jetzt ?? new Date() });
  if (r.ok && r.status === "freigegeben") throw new Error("Ein Urteil über den Abo-Weg darf nie selbst freigeben.");
  return r as { ok: true; status: "wartet" | "blockiert"; titel: string; rolle: string } | { ok: false; status: string | null; titel?: string };
}

/**
 * Marke & Recht laeuft (wieder) in der App, aber Aktionen warten noch im
 * Status „pruefung“ — liegengeblieben vom Abo-Weg, weil du den Motor
 * zurueckgestellt hast (die Routine bricht dann beim naechsten Schritt ab,
 * arbeiter.ts nochErlaubt). Der Takt holt fuer sie die zweite Meinung der App
 * nach, genau wie schlageVor sie beim Vorschlag geholt haette, und es gilt
 * dieselbe Regel (statusNachPruefung, ohne die Grenze des Abo-Wegs). Ohne das
 * gingen sie nach dem Ausfall ungeprueft und mit dem falschen Vermerk
 * „Routine lief nicht“ an dich (Pruefung vom 11.10.2026).
 *
 * Faellt die zweite Meinung aus, wartet die Aktion auf dich — wie in
 * schlageVor, mit demselben Vermerk. Hoechstens `n` je Takt: jede zweite
 * Meinung ist ein Modellaufruf, der Rest kommt im naechsten Takt.
 */
export async function pruefeWartendeInApp(
  einst: MarketingEinstellungen,
  zweiteMeinung: ZweiteMeinung,
  jetzt = new Date(),
  n = 5,
): Promise<{ beurteilt: number; selbst: number; gesperrt: number }> {
  const ausgefallen: ZweiteMeinungUrteil = { urteil: "aendern", gruende: ["Die Prüfung durch Marke & Recht ist ausgefallen — bitte selbst lesen."], aenderung: "" };
  const zaehler = { beurteilt: 0, selbst: 0, gesperrt: 0 };
  for (const z of await wartendAufRecht(n)) {
    const eintrag = eintragVon(z.typ);
    let u: ZweiteMeinungUrteil = ausgefallen;
    if (eintrag) {
      try {
        const nutzlast = (z.nutzlast ?? {}) as Record<string, unknown>;
        const m = await zweiteMeinung({ eintrag, nutzlast, stufe: Math.min(4, Math.max(1, z.stufe)) as StufeNoetig, titel: z.titel, texte: texteVon(z.typ, nutzlast) });
        // Ohne Urteil geht nichts selbst hinaus (in schlageVor entschiede dann die Stufe — hier, Stunden spaeter, lieber du).
        if (m) u = { urteil: m.urteil, gruende: m.gruende, aenderung: m.aenderung };
      } catch (err) {
        console.error("[Marketing] Nachgeholte zweite Meinung fehlgeschlagen:", err);
      }
    }
    const r = await wendeRechtUrteilAn(z.id, u, { einst, ueber: "app", laufId: null, jetzt });
    if (!r.ok) continue;
    zaehler.beurteilt++;
    if (r.status === "freigegeben") zaehler.selbst++;
    if (r.status === "blockiert") zaehler.gesperrt++;
  }
  return zaehler;
}

/**
 * Die Routine lief nicht: was RECHT_AUSFALL_STUNDEN Stunden IM FENSTER der
 * Routine (rechtFenster.ts, 07:45–21:45) auf Marke & Recht wartet, geht
 * trotzdem an dich — wie nach einem „aendern“ (wartet, ohne Selbstfreigabe;
 * statusNachPruefung gaebe fuer „aendern“ dasselbe), mit dem Vermerk
 * RECHT_AUSFALL_TEXT in Telegram und auf der Seite. Gezaehlt wird nur die Zeit
 * im Fenster: ein Vorschlag von 22:30 ist um 02:00 nicht ausgefallen, die
 * Routine kommt erst um 07:45. Bedingt auf „pruefung“ wie das Urteil: kommt
 * die Routine im selben Moment, gewinnt einer.
 */
export async function rechtAusfall(einst: Pick<MarketingEinstellungen, "freigabeStunden">, jetzt = new Date()): Promise<number> {
  // Vorfilter in der Datenbank: im Fenster vergeht nie mehr Zeit als auf der Uhr.
  const kandidaten = await db
    .select({ id: marketingAktionen.id, createdAt: marketingAktionen.createdAt })
    .from(marketingAktionen)
    .where(and(eq(marketingAktionen.status, "pruefung"), lt(marketingAktionen.createdAt, new Date(jetzt.getTime() - RECHT_AUSFALL_STUNDEN * 3_600_000))));
  const faellig = kandidaten.filter((k) => rechtAusfallAb(k.createdAt).getTime() <= jetzt.getTime()).map((k) => k.id);
  if (!faellig.length) return 0;
  const vermerk = {
    rechtAusgefallen: true,
    zweiteMeinung: { urteil: "aendern", gruende: [`${RECHT_AUSFALL_TEXT} — bitte selbst lesen.`], aenderung: "" },
  };
  const r = await db
    .update(marketingAktionen)
    .set({
      status: "wartet",
      pruefung: sql`coalesce(${marketingAktionen.pruefung}, '{}'::jsonb) || ${JSON.stringify(vermerk)}::jsonb`,
      faelligBis: new Date(jetzt.getTime() + einst.freigabeStunden * 3_600_000),
      updatedAt: jetzt,
    })
    .where(and(inArray(marketingAktionen.id, faellig), eq(marketingAktionen.status, "pruefung")))
    .returning({ id: marketingAktionen.id });
  return r.length;
}

/**
 * Das Schloss: freigegeben → ausfuehrung, als EIN bedingtes UPDATE. Wer es
 * gewinnt, bekommt die Zeile; jeder weitere Versuch (zweiter Takt, Telegram-
 * Knopf waehrend des Takts) bekommt null — auch wenn er die Aktion vorher
 * noch als „freigegeben“ gelesen hat.
 */
export async function beanspruche(id: string, jetzt = new Date()) {
  const [a] = await db
    .update(marketingAktionen)
    .set({ status: "ausfuehrung", updatedAt: jetzt })
    .where(and(eq(marketingAktionen.id, id), eq(marketingAktionen.status, "freigegeben")))
    .returning();
  return a ?? null;
}

/** Die Ausfuehrung einer Aktion — eingesteckt (lib/marketing/ausfuehrung.ts im Betrieb, eine Attrappe im Test). */
export type Ausfuehrer = (a: { id: string; typ: string; nutzlast: Record<string, unknown>; rolle: string }) => Promise<{ ergebnis: unknown; rueckgaengig?: unknown }>;

/**
 * Fuehrt aus, was freigegeben und faellig ist — jede Aktion genau einmal.
 * Der Uebergang freigegeben → ausfuehrung ist das Schloss.
 */
export async function fuehreFaelligeAus(ausfuehrer: Ausfuehrer, opts: { jetzt?: Date; nurId?: string; max?: number } = {}): Promise<{ id: string; status: string; fehler?: string }[]> {
  const jetzt = opts.jetzt ?? new Date();
  const kandidaten = await db
    .select({ id: marketingAktionen.id })
    .from(marketingAktionen)
    .where(
      and(
        eq(marketingAktionen.status, "freigegeben"),
        or(isNull(marketingAktionen.ausfuehrenAb), lte(marketingAktionen.ausfuehrenAb, jetzt)),
        opts.nurId ? eq(marketingAktionen.id, opts.nurId) : undefined,
      ),
    )
    .orderBy(marketingAktionen.createdAt)
    .limit(opts.max ?? 10);
  const raus: { id: string; status: string; fehler?: string }[] = [];
  for (const k of kandidaten) {
    const a = await beanspruche(k.id, jetzt);
    if (!a) continue;
    try {
      const r = await ausfuehrer({ id: a.id, typ: a.typ, nutzlast: a.nutzlast as Record<string, unknown>, rolle: a.rolle });
      await db
        .update(marketingAktionen)
        .set({ status: "ausgefuehrt", ausgefuehrtAm: new Date(), ergebnis: (r.ergebnis ?? null) as never, rueckgaengig: (r.rueckgaengig ?? null) as never, updatedAt: new Date() })
        .where(eq(marketingAktionen.id, a.id));
      raus.push({ id: a.id, status: "ausgefuehrt" });
    } catch (err) {
      const fehler = err instanceof Error ? err.message : String(err);
      // OHNE VERBINDUNG IST NOCH NICHTS HINAUSGEGANGEN. Die Adapter werfen
      // NichtVerbunden (lib/marketing/zugaenge.ts), BEVOR sie die Plattform
      // ansprechen — ein zweiter Versuch ist also gefahrlos. Die Aktion bleibt
      // freigegeben und geht hinaus, sobald der Zugang steht. Vorher wurde sie
      // „fehlgeschlagen“, und dein Ja samt der Arbeit der Rolle war verloren,
      // nur weil du freigegeben hattest, bevor GitHub verbunden war
      // (10.10.2026, der erste Wissensartikel).
      const ohne = ohneVerbindung(err);
      if (ohne) {
        const vorher = a.ergebnis as WarteAufVerbindung | null;
        const ergebnis: WarteAufVerbindung = { wartetAuf: ohne, hinweis: fehler.slice(0, 500), seit: vorher?.wartetAuf && vorher.seit ? vorher.seit : jetzt.toISOString() };
        await db
          .update(marketingAktionen)
          .set({ status: "freigegeben", ergebnis: ergebnis as never, updatedAt: new Date() })
          .where(eq(marketingAktionen.id, a.id));
        raus.push({ id: a.id, status: "wartet-verbindung", fehler });
        continue;
      }
      await db
        .update(marketingAktionen)
        .set({ status: "fehlgeschlagen", ergebnis: { fehler: fehler.slice(0, 2000) } as never, updatedAt: new Date() })
        .where(eq(marketingAktionen.id, a.id));
      raus.push({ id: a.id, status: "fehlgeschlagen", fehler });
    }
  }
  return raus;
}

/** Was im Ergebnis einer freigegebenen Aktion steht, solange ihr Zugang fehlt. */
export type WarteAufVerbindung = { wartetAuf: string; hinweis: string; seit: string };

/**
 * Die Plattform, wenn der Fehler „nicht verbunden“ heisst — sonst null.
 * Am Namen erkannt statt mit instanceof: so muss dieses Modul den Tresor
 * (zugaenge.ts → vault.ts) nicht laden, und eine zweite Kopie der Klasse
 * (Bundler, Test-Lader) fiele nicht durch.
 */
export function ohneVerbindung(err: unknown): string | null {
  if (!(err instanceof Error) || err.name !== "NichtVerbunden") return null;
  const p = (err as Error & { plattform?: unknown }).plattform;
  return typeof p === "string" && p ? p : "Plattform";
}

/** Wie lange eine freigegebene Aktion auf ihren Zugang wartet, bevor sie verfaellt. */
export const WARTEN_AUF_VERBINDUNG_TAGE = 14;
/** Ein geplanter Beitrag verfaellt schon so lange nach seinem Termin — ein „Montags“-Post am Donnerstag waere schlimmer als keiner. */
export const GEPLANT_HOECHSTENS_SPAETER_TAGE = 2;

/** Der Text, mit dem NichtVerbunden endet (lib/marketing/zugaenge.ts) — nur fuer die Zeilen von vor dem 10.10.2026. */
const NICHT_VERBUNDEN_ENDE = " ist nicht verbunden — verbinden unter /admin/marketing/einstellungen";

/**
 * Holt zurueck, was vor dem 10.10.2026 an einer fehlenden Verbindung
 * „fehlgeschlagen“ ist: erkannt am woertlichen Ende der Meldung von
 * NichtVerbunden, nie ausgefuehrt. Danach wartet es wie jede neue Aktion.
 * Gefahrlos aus demselben Grund wie oben — bis zu dieser Meldung hatte der
 * Adapter die Plattform nicht angesprochen.
 */
export async function belebeOhneVerbindung(jetzt = new Date()): Promise<number> {
  const fehler = sql`${marketingAktionen.ergebnis} ->> 'fehler'`;
  const r = await db
    .update(marketingAktionen)
    .set({
      status: "freigegeben",
      ergebnis: sql`jsonb_build_object('wartetAuf', left(${fehler}, ${-NICHT_VERBUNDEN_ENDE.length}::int), 'hinweis', ${fehler}, 'seit', to_jsonb(${marketingAktionen.updatedAt}))`,
      updatedAt: jetzt,
    })
    .where(
      and(
        eq(marketingAktionen.status, "fehlgeschlagen"),
        isNull(marketingAktionen.ausgefuehrtAm),
        sql`right(${fehler}, ${NICHT_VERBUNDEN_ENDE.length}::int) = ${NICHT_VERBUNDEN_ENDE}`,
      ),
    )
    .returning({ id: marketingAktionen.id });
  return r.length;
}

/**
 * Eine haengengebliebene Ausfuehrung (Funktion beendet, bevor das Ergebnis
 * geschrieben war) wird nach 15 Minuten als fehlgeschlagen markiert — NICHT
 * wiederholt: ob die Plattform den Auftrag angenommen hat, weiss niemand,
 * und eine Anzeige zweimal ist schlimmer als keine.
 */
export async function raeumeHaengendeAuf(jetzt = new Date()): Promise<number> {
  const r = await db
    .update(marketingAktionen)
    .set({ status: "fehlgeschlagen", ergebnis: { fehler: "Ausführung abgebrochen — ob die Plattform den Auftrag angenommen hat, ist unbekannt. Bitte im Konto der Plattform nachsehen." } as never, updatedAt: jetzt })
    .where(and(eq(marketingAktionen.status, "ausfuehrung"), lt(marketingAktionen.updatedAt, new Date(jetzt.getTime() - 15 * 60_000))))
    .returning({ id: marketingAktionen.id });
  return r.length;
}

/** Die letzten Aktionen einer Rolle — fuer ihre Lage (was wurde aus meinen Vorschlaegen?). */
export async function letzteAktionen(rolle: RolleId, n = 12) {
  return db
    .select({
      id: marketingAktionen.id,
      typ: marketingAktionen.typ,
      titel: marketingAktionen.titel,
      status: marketingAktionen.status,
      aenderungswunsch: marketingAktionen.aenderungswunsch,
      pruefung: marketingAktionen.pruefung,
      ergebnis: marketingAktionen.ergebnis,
      createdAt: marketingAktionen.createdAt,
    })
    .from(marketingAktionen)
    .where(eq(marketingAktionen.rolle, rolle))
    .orderBy(desc(marketingAktionen.createdAt))
    .limit(n);
}

export async function wartende() {
  return db.select().from(marketingAktionen).where(eq(marketingAktionen.status, "wartet")).orderBy(desc(marketingAktionen.createdAt));
}

export async function aktionenMitStatus(status: string[], n = 50) {
  return db.select().from(marketingAktionen).where(inArray(marketingAktionen.status, status)).orderBy(desc(marketingAktionen.updatedAt)).limit(n);
}
