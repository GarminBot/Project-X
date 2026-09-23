// Trainingspartner — die Handlungen: einladen, annehmen, vergleichen, Status
// setzen. Was hier steht, braucht Plaene (lib/plan.ts) oder verschickt
// Nachrichten; die reine Rechnung liegt in lib/partnerMatch.ts und
// lib/partnerCheck.ts, die Datenschicht in lib/partnerRepo.ts.
//
// ── WAS DIESES MODUL NIE TUT ───────────────────────────────────────────────
// Es schreibt nichts in den Plan des ANDEREN und loest dort keine Neuplanung
// aus (E2). Es schickt keine Nachricht von sich aus an den Partner, ausser
// der kurzen Status-Nachricht, die der Athlet durch seine eigene Entscheidung
// ausloest (E5 Fall B, 3.2). Und es legt keine Verabredung fuer den Coach an
// (E9: lesen ja, schreiben nein).

import { publicAppUrl } from "./appUrl";
import { addCoachMessage, getAthleteProfile, getUserName } from "./repo";
import { zustellen, zustellwege } from "./deliver";
import { erzeugeEinladung, gibEinladungZurueck, loeseEinladungEin, merkeEinloeser } from "./invites";
import { ladePlanSicht, type PlanSichtTag } from "./plan";
import { loadOverloadVerdict } from "./overload";
import { skelettFuerTag } from "./skeleton";
import { shiftIsoDate, todayIsoIn, weekdayShortZurich } from "./time";
import { vorname } from "./vorname";
import {
  MAX_FREUNDE,
  fensterFuer,
  ladePartnerschaft,
  ladeVerfuegbarkeit,
  legePartnerschaftAn,
  lesePartnerEinladung,
  loescheOffenePartnerEinladungen,
  offenePartnerEinladung,
  setzeVerabredungStatus,
  zaehleAktiveFreunde,
  type PartnerEinladung,
} from "./partnerRepo";
import {
  gemeinsameTage,
  kategorieAus,
  ohnePlan,
  startVorschlag,
  vergleiche,
  verschiebbarkeit,
  URTEIL_RANG,
  type Fenster,
  type MatchErgebnis,
  type TagLage,
  type Zeitspanne,
} from "./partnerMatch";
import { pruefeVerabredung, type EigenCheck } from "./partnerCheck";
import { istAktiv, type GemeinsamerTermin, type VerabredungStatus } from "./partnerTermine";
import { WOCHENTAGE, wochentageText, wochentagIso } from "./tagesbloecke";

/**
 * Wie viele Tage der Vergleich voraus schaut. Vier Wochen, nicht zwei: wer nur
 * den Mittwoch anbietet, sieht sonst zwei Kandidaten — und wenn beide nicht
 * passen, gar nichts. Jenseits des Plans (14 Tage) ist das Urteil "offen".
 */
export const VERGLEICH_TAGE = 28;

/** Der Link, den der Athlet selbst verschickt (WhatsApp). Die App verschickt nichts. */
export function partnerLink(code: string): string {
  return `${publicAppUrl()}/freunde/einladung/${encodeURIComponent(code)}`;
}

/** Der offene Einladungslink des Athleten — oder ein neuer, wenn keiner offen ist. */
export async function meinPartnerLink(userId: string): Promise<PartnerEinladung> {
  const offen = await offenePartnerEinladung(userId);
  if (offen) return offen;
  const name = await getUserName(userId);
  await erzeugeEinladung(userId, `Trainingspartner-Einladung von ${vorname(name) || "Athlet"}`, "partner");
  const neu = await offenePartnerEinladung(userId);
  if (!neu) throw new Error("Einladung konnte nicht angelegt werden.");
  return neu;
}

/** Alten Link entwerten und einen neuen erzeugen — falls einer irgendwo gelandet ist, wo er nicht hingehoert. */
export async function erneuerePartnerLink(userId: string): Promise<PartnerEinladung> {
  await loescheOffenePartnerEinladungen(userId);
  return meinPartnerLink(userId);
}

export type AnnahmeErgebnis = { ok: true; partnerschaftId: string; vonName: string } | { ok: false; fehler: string };

/**
 * Einladung annehmen: der Code wird eingeloest (einmalig, atomar), die
 * Freundschaft angelegt, der Einladende kurz benachrichtigt (E7).
 *
 * Die Einwilligung hat der Athlet auf der Seite gelesen und mit dem Klick
 * gegeben (Abschnitt 7): an den Tagen, die beide anbieten, prueft die App, ob
 * die Trainings zusammenpassen — der andere sieht den Plan nicht, nur ob der
 * Tag passt. Widerruf = Freund entfernen.
 */
export async function nimmEinladungAn(userId: string, code: string): Promise<AnnahmeErgebnis> {
  const e = await lesePartnerEinladung(code);
  if (!e) return { ok: false, fehler: "Diese Einladung ist nicht mehr gültig — vielleicht wurde sie schon angenommen. Bitte um einen neuen Link." };
  if (e.vonId === userId) return { ok: false, fehler: "Das ist dein eigener Link — schick ihn deinem Freund." };
  const [meine, seine] = await Promise.all([zaehleAktiveFreunde(userId), zaehleAktiveFreunde(e.vonId)]);
  if (meine >= MAX_FREUNDE) return { ok: false, fehler: `Du hast schon ${MAX_FREUNDE} Trainingspartner — entfern zuerst einen.` };
  if (seine >= MAX_FREUNDE) return { ok: false, fehler: `${e.vonName} hat schon ${MAX_FREUNDE} Trainingspartner.` };

  const eingeloest = await loeseEinladungEin(code);
  if (!eingeloest || eingeloest.art !== "partner") {
    return { ok: false, fehler: "Diese Einladung ist nicht mehr gültig — vielleicht wurde sie gerade angenommen." };
  }
  const id = await legePartnerschaftAn(e.vonId, userId);
  if (!id) {
    await gibEinladungZurueck(code);
    return { ok: false, fehler: "Die Freundschaft konnte nicht angelegt werden." };
  }
  await merkeEinloeser(code, userId);

  const meinName = vorname(await getUserName(userId)) || "Dein Freund";
  await benachrichtige(
    e.vonId,
    `${meinName} hat deine Einladung angenommen — ihr seid jetzt Trainingspartner. Auf /freunde siehst du, an welchen Tagen ein gemeinsames Training passt. Wann du kannst, gibst du auf dem Profil von ${meinName} an.`,
  );
  return { ok: true, partnerschaftId: id, vonName: e.vonName };
}

/**
 * Kurze Coach-Nachricht — im Chatverlauf UND per Messenger, falls verbunden.
 * Kein Modellaufruf: der Text steht fest, es gibt nichts zu formulieren.
 * Wirft nie; eine Zustellung, die scheitert, darf die Handlung nicht kippen.
 */
async function benachrichtige(userId: string, text: string): Promise<void> {
  try {
    await addCoachMessage(userId, "assistant", text);
    const wege = await zustellwege(userId);
    if (wege.moeglich) await zustellen(wege, text, "Trainingspartner");
  } catch (err) {
    console.error(`Trainingspartner: Nachricht an ${userId} nicht zugestellt:`, err);
  }
}

/**
 * Status einer Verabredung an einem Tag setzen (E5 Fall B, Punkt 9) — und den
 * Partner kurz informieren, wenn es zeitkritisch ist (abgesagt, kleiner).
 * Ohne Grund, ohne Freitext: fuer das "warum" gibt es WhatsApp.
 */
export async function setzeStatus(
  userId: string,
  partnerschaftId: string,
  verabredungId: string,
  datum: string,
  status: VerabredungStatus,
): Promise<boolean> {
  const p = await ladePartnerschaft(userId, partnerschaftId);
  if (!p) return false;
  const ok = await setzeVerabredungStatus(userId, verabredungId, datum, status);
  if (!ok) return false;
  if (status === "gehalten") return true;
  const meinName = vorname(await getUserName(userId)) || "Dein Trainingspartner";
  const tag = `${WOCHENTAGE[wochentagIso(datum) - 1]} ${datum.slice(8, 10)}.${datum.slice(5, 7)}.`;
  await benachrichtige(
    p.partnerId,
    status === "abgesagt"
      ? `${meinName} hat die gemeinsame Einheit am ${tag} abgesagt. Den Grund erfährst du direkt von ${meinName}; dein Plan für den Tag bleibt dein eigener.`
      : `${meinName} schlägt vor, die gemeinsame Einheit am ${tag} kleiner zu machen — leichter, aber zusammen. Sag mir, wenn du deine Einheit dafür anpassen willst.`,
  );
  return true;
}

// ── DER VERGLEICH (E5 Fall A) ───────────────────────────────────────────────

export type VergleichTag = {
  datum: string;
  /** "Mi" */
  wochentag: string;
  fenster: Zeitspanne;
  urteil: MatchErgebnis["urteil"];
  satz: string;
  typ: MatchErgebnis["typ"];
  startVorschlag: string;
  /** An diesem Tag gibt es mit diesem Partner schon eine Verabredung. */
  schonVerabredet: boolean;
};

export type Vergleich = {
  /**
   * ALLE Tage, die beide anbieten — auch die mit Urteil "nein". Das Auftragsdokument
   * wollte sie gar nicht erst anbieten (E5 Fall A); in der Praxis sah der
   * Athlet dann eine leere Liste und hielt das Feature fuer kaputt (23.09.2026:
   * beide hatten am einzigen gemeinsamen Mittwoch einen Ruhetag). Jetzt steht
   * jeder Tag mit Urteil und Grund da; angeboten (verabreden) wird nur, was
   * nicht "nein" ist — das entscheidet die Seite.
   */
  tage: VergleichTag[];
  /** Warum die Liste leer ist — oder null. */
  grund: string | null;
  /** Hat der Athlet selbst schon Verfuegbarkeit fuer diesen Freund (oder allgemein)? */
  meineAngabe: boolean;
  seineAngabe: boolean;
  /** Was ich anbiete (fuer diese Freundschaft geltend). */
  meineFenster: Fenster[];
  /**
   * Was der Freund anbietet. Bewusst sichtbar: die Verfuegbarkeit ist das,
   * was man dem anderen ausdruecklich anbietet (E4) — ohne sie zu sehen,
   * versteht niemand, warum ein Tag fehlt.
   */
  seineFenster: Fenster[];
};

/**
 * Die Tageslage eines Athleten an einem Datum — aus SEINER Plansicht.
 *
 * Bei zwei Einheiten zaehlt die Trainingseinheit, nicht der fremde Termin:
 * "morgens locker, abends Vereinstraining" kann den lockeren Lauf teilen.
 * Nur ein Tag, der NUR aus fixen Terminen oder Ruhe besteht, ist belegt bzw.
 * geschuetzt.
 */
function tagLageAus(
  tage: PlanSichtTag[],
  datum: string,
  profil: { trainingSkeleton?: unknown; level: string },
  reduzieren: boolean,
): TagLage {
  const zeilen = tage.filter((t) => t.date === datum);
  if (zeilen.length === 0) return ohnePlan();
  const training = zeilen.find((z) => {
    const k = kategorieAus(z);
    return k !== "fix" && k !== "ruhe" && k !== "wettkampf";
  });
  const zeile = training ?? zeilen[0];
  const kategorie = kategorieAus(zeile);
  const rollen = skelettFuerTag(
    (profil.trainingSkeleton as Parameters<typeof skelettFuerTag>[0]) ?? null,
    weekdayShortZurich(datum),
    (profil.level as Parameters<typeof skelettFuerTag>[2]) ?? "amateur",
  );
  return {
    kategorie,
    dauerMin: zeile.durationMin ?? null,
    verschiebbar: verschiebbarkeit({
      kategorie,
      skelettRolle: rollen.some((r) => r.rolle === "schluessel") ? "schluessel" : null,
      vereinbart: zeile.pinned ?? false,
      reduzieren,
    }),
  };
}

/**
 * Serverseitig, in derselben Datenbank: die Tage, an denen ein gemeinsames
 * Training mit diesem Freund passt. Angezeigt wird NUR das Ergebnis — Plan
 * und Einheit des anderen bleiben hier drin (E1). Verglichen wird nur an
 * Tagen, die BEIDE anbieten (E4). Tage, die nicht passen, werden gar nicht
 * erst angeboten (E5 Fall A).
 */
export async function vergleicheMitPartner(userId: string, partnerschaftId: string): Promise<Vergleich> {
  const p = await ladePartnerschaft(userId, partnerschaftId);
  if (!p) {
    return { tage: [], grund: "Diese Freundschaft gibt es nicht mehr.", meineAngabe: false, seineAngabe: false, meineFenster: [], seineFenster: [] };
  }

  const [meinProfil, seinProfil, meineZeilen, seineZeilen] = await Promise.all([
    getAthleteProfile(userId),
    getAthleteProfile(p.partnerId),
    ladeVerfuegbarkeit(userId),
    ladeVerfuegbarkeit(p.partnerId),
  ]);
  const meine = fensterFuer(meineZeilen, partnerschaftId);
  const seine = fensterFuer(seineZeilen, partnerschaftId);
  const heute = todayIsoIn(meinProfil.timezone);
  const leer = (grund: string): Vergleich => ({
    tage: [],
    grund,
    meineAngabe: meine.length > 0,
    seineAngabe: seine.length > 0,
    meineFenster: meine,
    seineFenster: seine,
  });
  if (meine.length === 0) return leer("Gib zuerst an, wann du könntest — dann vergleicht die App.");
  if (seine.length === 0) return leer(`${p.partnerName} hat noch nicht angegeben, wann es passen würde.`);

  const kandidaten = gemeinsameTage({ von: heute, tage: VERGLEICH_TAGE, meine, seine });
  if (kandidaten.length === 0) return leer("Es gibt keinen Wochentag, den ihr beide anbietet — oder eure Zeitfenster überschneiden sich keine 30 Minuten.");

  // Beide Plaene — serverseitig, nie angezeigt. Dazu je Athlet die
  // Ueberlastungslage: "reduzieren" sperrt heute und morgen die Verhandlung.
  const [meineSicht, seineSicht, meinUrteil, seinUrteil] = await Promise.all([
    ladePlanSicht(userId, meinProfil),
    ladePlanSicht(p.partnerId, seinProfil),
    loadOverloadVerdict(userId, meinProfil.performanceSettings, heute, meinProfil.sourcePriority, meinProfil.sex).catch(() => null),
    loadOverloadVerdict(p.partnerId, seinProfil.performanceSettings, heute, seinProfil.sourcePriority, seinProfil.sex).catch(() => null),
  ]);
  const morgen = shiftIsoDate(heute, 1);
  const gesperrt = (urteil: { level: string } | null, datum: string) =>
    urteil?.level === "reduzieren" && (datum === heute || datum === morgen);

  const tage: VergleichTag[] = [];
  for (const k of kandidaten) {
    const ich = tagLageAus(meineSicht.tage, k.datum, meinProfil, gesperrt(meinUrteil, k.datum));
    const er = tagLageAus(seineSicht.tage, k.datum, seinProfil, gesperrt(seinUrteil, k.datum));
    const r = vergleiche(ich, er);
    const schonVerabredet = meineSicht.tage.some(
      (t) => t.date === k.datum && t.gemeinsam.some((g) => g.art === "partner" && g.quelleId === partnerschaftId && istAktiv(g)),
    );
    tage.push({
      datum: k.datum,
      wochentag: WOCHENTAGE[wochentagIso(k.datum) - 1],
      fenster: k.fenster,
      urteil: r.urteil,
      satz: r.satz,
      typ: r.typ,
      startVorschlag: startVorschlag(k.fenster),
      schonVerabredet,
    });
  }
  tage.sort((a, b) => (a.datum < b.datum ? -1 : 1));
  return { tage, grund: null, meineAngabe: true, seineAngabe: true, meineFenster: meine, seineFenster: seine };
}

/** Die Tage, an denen sich eine Verabredung anbietet — alles ausser "nein", die besten zuerst. */
export function nachEignung(tage: VergleichTag[]): VergleichTag[] {
  return tage
    .filter((t) => t.urteil !== "nein")
    .sort((a, b) => URTEIL_RANG[a.urteil] - URTEIL_RANG[b.urteil] || (a.datum < b.datum ? -1 : 1));
}

/** "Mi 17:15–19:00 · Sa ganztägig" — eine Verfuegbarkeit in Worten. */
export function fensterText(f: Fenster[]): string {
  if (f.length === 0) return "noch nichts angegeben";
  return f
    .map((x) => `${wochentageText(x.weekdays)} ${x.startTime && x.endTime ? `${x.startTime}–${x.endTime}` : "ganztägig"}`)
    .join(" · ");
}

// ── EIGEN-CHECK (E5 Fall B) fuer die Seite ──────────────────────────────────

export type TerminMitCheck = { termin: GemeinsamerTermin; check: EigenCheck };

/**
 * Jede anstehende gemeinsame Einheit gegen den eigenen Plan und die eigene
 * Ueberlastungslage. Braucht die Plansicht, die die Seite ohnehin laedt —
 * keine zweite Aufloesung.
 */
export function eigenChecks(
  sicht: { tage: PlanSichtTag[] },
  ueberlastung: { level: string } | null,
  heute: string,
): TerminMitCheck[] {
  const morgen = shiftIsoDate(heute, 1);
  const heraus: TerminMitCheck[] = [];
  for (const t of sicht.tage) {
    for (const g of t.gemeinsam) {
      if (!istAktiv(g) || g.datum < heute) continue;
      const zeilen = sicht.tage.filter((z) => z.date === g.datum);
      const traeger = zeilen.find((z) => z.gemeinsam.length === 0 || zeilen.length === 1) ?? zeilen[0];
      const eigen = traeger ? { kategorie: kategorieAus(traeger), dauerMin: traeger.durationMin ?? null } : null;
      const gate =
        ueberlastung?.level === "reduzieren" && (g.datum === heute || g.datum === morgen)
          ? { art: "reduzieren", grund: "Überlastungslage: reduzieren" }
          : null;
      heraus.push({ termin: g, check: pruefeVerabredung(g, eigen, gate) });
    }
  }
  return heraus;
}
