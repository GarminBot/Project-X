// Trainingspartner — die Handlungen: einladen, annehmen, vergleichen, Status
// setzen. Was hier steht, braucht Plaene (lib/plan.ts) oder verschickt
// Nachrichten; die reine Rechnung liegt in lib/partnerMatch.ts und
// lib/partnerCheck.ts, die Datenschicht in lib/partnerRepo.ts.
//
// ── WAS DIESES MODUL NIE TUT ───────────────────────────────────────────────
// Es schreibt nichts in den Plan des ANDEREN — keine Zeile, keine Kopie (E2,
// 3.1). Seit dem 23.09.2026 stoesst eine Verabredung aber die Neuplanung in
// BEIDEN Konten an (lib/partnerActions.ts, planeBeideNeu): der Coach des
// anderen plant dessen eigene Einheit hinein, aus dessen eigenem Kontext. Es
// schickt dem Partner nur feste Kurznachrichten, die der Athlet durch seine
// eigene Handlung ausloest (neue Verabredung, Status nach E5 Fall B). Und es
// legt keine Verabredung fuer den Coach an (E9: lesen ja, schreiben nein).

import { after } from "next/server";
import { publicAppUrl } from "./appUrl";
import { addCoachMessage, claimNotification, confirmNotification, getAthleteProfile, getUserName } from "./repo";
import { zustellen, zustellwege } from "./deliver";
import { erzeugeEinladung, gibEinladungZurueck, loeseEinladungEin, merkeEinloeser } from "./invites";
import { ladePlanSicht, PLAN_TAGE, type PlanSichtTag } from "./plan";
import { loadOverloadVerdict } from "./overload";
import { skelettFuerTag } from "./skeleton";
import { zuletztGeplantAm } from "./planFenster";
import { shiftIsoDate, todayIsoIn, weekdayShortZurich, zurichDayKey } from "./time";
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
import {
  GEMEINSAM_TYP_LABEL,
  decktTerminAb,
  galtImPlanfenster,
  istAktiv,
  traegtTerminSicher,
  regelText,
  tagLabel,
  type GemeinsamTyp,
  type GemeinsamerTermin,
  type VerabredungStatus,
} from "./partnerTermine";
import { WOCHENTAGE, wochentageText, wochentagIso } from "./tagesbloecke";
import { antwortZuerst } from "./antwortZuerst";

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
 *
 * Wartet der Empfaenger gerade auf eine Antwort des Coachs, kommt die zuerst (R-140). Geklickt hat
 * aber jemand anderes: gewartet wird erst, wenn dessen Seite schon steht (after). Ausserhalb einer
 * Anfrage gibt es kein after, dann laeuft es direkt.
 */
async function benachrichtige(userId: string, text: string): Promise<void> {
  const senden = async (): Promise<void> => {
    try {
      await antwortZuerst(userId);
      await addCoachMessage(userId, "assistant", text);
      const wege = await zustellwege(userId);
      if (wege.moeglich) await zustellen(wege, text, "Trainingspartner");
    } catch (err) {
      console.error(`Trainingspartner: Nachricht an ${userId} nicht zugestellt:`, err);
    }
  };
  try {
    after(senden);
  } catch {
    await senden();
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
  await meldeBegrenzt(
    p.partnerId,
    partnerschaftId,
    status === "abgesagt"
      ? `${meinName} hat die gemeinsame Einheit am ${tag} abgesagt. Den Grund erfährst du direkt von ${meinName}; ich plane den Tag für dich neu.`
      : `${meinName} möchte die gemeinsame Einheit am ${tag} kleiner machen — leichter, aber zusammen. Ich passe deine Einheit dafür an.`,
  );
  return true;
}

/**
 * Der Freund erfaehrt von einer neuen Verabredung — denn sein Plan aendert
 * sich jetzt durch die Handlung eines anderen (23.09.2026: beide Plaene werden
 * neu gerechnet). Ohne Freitext: Tag, Zeit, Dauer, Struktur. Das "warum"
 * laeuft ueber WhatsApp.
 */
export async function meldeNeueVerabredung(
  userId: string,
  partnerschaftId: string,
  v: { datum?: string | null; weekdays?: number[] | null; startTime: string | null; dauerMin: number | null; typ: GemeinsamTyp },
  planWirdAngepasst: boolean,
): Promise<void> {
  const p = await ladePartnerschaft(userId, partnerschaftId);
  if (!p) return;
  const meinName = vorname(await getUserName(userId)) || "Dein Trainingspartner";
  const wann = v.datum ? `am ${tagLabel(v.datum)}` : regelText(v.weekdays ?? []);
  const kenn = [v.startTime ? `um ${v.startTime}` : null, v.dauerMin ? `${v.dauerMin} Min` : null, GEMEINSAM_TYP_LABEL[v.typ]]
    .filter(Boolean)
    .join(", ");
  await meldeBegrenzt(
    p.partnerId,
    partnerschaftId,
    `${meinName} hat mit dir eine gemeinsame Einheit ${wann} eingetragen (${kenn}). ` +
      (planWirdAngepasst
        ? "Ich plane deine Einheit an dem Tag darauf ein — gleiche Struktur, dein eigenes Tempo."
        : "Sobald dein Plan so weit reicht, plane ich deine Einheit darauf ein.") +
      " Passt es nicht, kannst du sie auf der Seite Freunde absagen.",
  );
}

/**
 * Loeschen wirkt fuer den Freund wie eine Absage: sein Plan wird neu gerechnet,
 * also erfaehrt er es — wie bei "abgesagt" (Review 23.09.2026).
 */
export async function meldeGeloeschteVerabredung(
  userId: string,
  partnerschaftId: string,
  v: { datum?: string | null; weekdays?: number[] | null },
  planWirdAngepasst: boolean,
): Promise<void> {
  const p = await ladePartnerschaft(userId, partnerschaftId);
  if (!p) return;
  const meinName = vorname(await getUserName(userId)) || "Dein Trainingspartner";
  const wann = v.datum ? `am ${tagLabel(v.datum)}` : regelText(v.weekdays ?? []);
  await meldeBegrenzt(
    p.partnerId,
    partnerschaftId,
    `${meinName} hat die gemeinsame Einheit ${wann} gelöscht. Den Grund erfährst du direkt von ${meinName}` +
      (planWirdAngepasst ? "; ich plane den Tag für dich neu." : "."),
  );
}

/**
 * Hoechstens so viele Termin-Nachrichten je Freundschaft und Tag. Ohne Grenze
 * koennte ein Freund durch Anlegen und Loeschen im Minutentakt den Chat und
 * Telegram des anderen fluten. Reserviert ueber sent_notifications, also auch
 * ueber Instanzen hinweg.
 */
const MELDUNGEN_JE_TAG = 6;

async function meldeBegrenzt(partnerId: string, partnerschaftId: string, text: string): Promise<void> {
  const tag = todayIsoIn(null);
  for (let n = 1; n <= MELDUNGEN_JE_TAG; n++) {
    const schluessel = `${partnerschaftId}|${tag}|${n}`;
    if (!(await claimNotification(partnerId, "partner-termin", schluessel))) continue;
    await benachrichtige(partnerId, text);
    await confirmNotification(partnerId, "partner-termin", schluessel);
    return;
  }
  console.log(`Trainingspartner: Tagesgrenze fuer Nachrichten an ${partnerId} erreicht — nicht zugestellt.`);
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
    // Aus der GANZEN Terminliste, nicht von den Plantagen: der Vergleich reicht
    // 28 Tage, der Plan 14 — ein verabredeter Tag dahinter galt sonst als frei
    // und wurde gleich nochmals vorgeschlagen (Review 23.09.2026).
    const schonVerabredet = meineSicht.gemeinsameTermine.some(
      (g) => g.datum === k.datum && g.art === "partner" && g.quelleId === partnerschaftId && istAktiv(g),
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

/**
 * `check` ist null, wenn der Tag noch hinter dem Plan liegt: dann gibt es
 * nichts zu pruefen, die eigene Einheit plant die Wochenplanung dort hinein.
 */
export type TerminMitCheck = {
  termin: GemeinsamerTermin;
  check: EigenCheck | null;
  /**
   * Die eigene Planzeile, die diesen Termin traegt (decktTerminAb) — daran
   * sieht der Athlet, ob sein Plan die Verabredung schon aufgenommen hat.
   * null: hinter dem Plan, oder der Plan kennt sie (noch) nicht.
   */
  eigeneEinheit: { title: string; durationMin: number | null; slot: string | null } | null;
};

/**
 * Wo steht die Verabredung im eigenen Plan? Die Seite sagte bis hierher immer
 * "wird gerade angepasst" — auch wenn der Anstoss laengst gescheitert war
 * (lokal nachgestellt am 23.09.2026). Jetzt aus den Zeitstempeln des Profils:
 * ein Versuch NACH der Aenderung, der nicht zum Erfolg wurde, ist gescheitert,
 * sobald er laenger her ist als ein Neuaufbau dauern darf.
 */
export type PlanStand = "im-plan" | "hinter-plan" | "laeuft" | "gescheitert" | "wartet" | "fehlt";

/** So lange darf ein Neuaufbau laufen, bevor "laeuft" nicht mehr stimmt (gemessen bis 6 Min). */
const NEUAUFBAU_HOECHSTENS_MS = 10 * 60_000;

export function planStand(
  c: Pick<TerminMitCheck, "check" | "eigeneEinheit"> & { termin: Pick<GemeinsamerTermin, "geaendertAm" | "datum"> },
  profil: { planLastAttemptAt?: Date | null; planLastRegeneratedAt?: Date | null; planUmgeplantAm?: Date | null; planLastRegenerationError?: string | null },
  jetzt: Date,
): PlanStand {
  if (!c.check) return "hinter-plan";
  const geaendertAm = c.termin.geaendertAm ?? null;
  const geaendert = geaendertAm?.getTime() ?? 0;
  const erfolg = zuletztGeplantAm(profil)?.getTime() ?? 0;
  const versuch = profil.planLastAttemptAt?.getTime() ?? 0;
  // Verlangt die letzte Aenderung noch einen Neuaufbau? Nur wenn sie juenger ist
  // als der Plan UND der Tag damals schon im Planfenster lag — dieselbe Regel
  // wie planRefreshNeed. Sonst traegt entweder der Plan die Einheit, oder sie
  // fehlt wirklich.
  const offen = Boolean(geaendertAm) && geaendert > erfolg && galtImPlanfenster(c.termin.datum, zurichDayKey(geaendertAm!), PLAN_TAGE);
  if (!offen) return c.eigeneEinheit ? "im-plan" : "fehlt";
  // Ein Versuch nach der Aenderung: mit Fehlertext sofort gescheitert, ohne
  // Ergebnis nur so lange "laeuft", wie ein Neuaufbau dauern darf.
  if (versuch > geaendert) {
    if (profil.planLastRegenerationError) return "gescheitert";
    return jetzt.getTime() - versuch < NEUAUFBAU_HOECHSTENS_MS ? "laeuft" : "gescheitert";
  }
  return jetzt.getTime() - geaendert < NEUAUFBAU_HOECHSTENS_MS ? "laeuft" : "wartet";
}

/** Kurz fuer die Freundeskarte, lang fuer die Liste der Verabredungen. */
export const PLAN_STAND_TEXT: Record<PlanStand, { kurz: string; lang: string }> = {
  "im-plan": { kurz: "✓ in deinem Plan", lang: "" },
  "hinter-plan": {
    kurz: "noch hinter deinem Plan",
    lang: "Liegt hinter deinem heutigen Plan — dein Coach plant die Einheit ein, sobald der Plan so weit reicht.",
  },
  laeuft: {
    kurz: "Plan wird angepasst",
    lang: "Dein Plan wird gerade darauf angepasst. Das dauert ein bis zwei Minuten; lade die Seite danach neu.",
  },
  gescheitert: {
    kurz: "Anpassung gescheitert",
    lang: "Die Anpassung deines Plans hat nicht geklappt. Die Planpflege versucht es in ein paar Stunden erneut — oder sag es deinem Coach im Chat.",
  },
  wartet: {
    kurz: "wird bei der Planpflege eingeplant",
    lang: "Dein Plan wird bei der nächsten Planpflege darauf angepasst (dreimal täglich).",
  },
  fehlt: {
    kurz: "noch nicht im Plan",
    lang: "Dein Plan trägt die Verabredung noch nicht — sag es deinem Coach im Chat, dann plant er sie ein.",
  },
};

/**
 * Jede anstehende gemeinsame Einheit gegen den eigenen Plan und die eigene
 * Ueberlastungslage. Braucht die Plansicht, die die Seite ohnehin laedt —
 * keine zweite Aufloesung.
 *
 * Die Liste kommt aus `gemeinsameTermine` (ALLE Termine im Terminfenster), nicht
 * aus den Plantagen: eine Verabredung jenseits des Planendes fehlte sonst ganz
 * auf /freunde (23.09.2026 — angelegt, aber nirgends zu sehen). Die eigene
 * Einheit an dem Tag ist die Zeile, die den Termin traegt (decktTerminAb, wie
 * im Coach-Kontext), sonst die erste des Tages.
 */
export function eigenChecks(
  sicht: { tage: PlanSichtTag[]; gemeinsameTermine?: GemeinsamerTermin[] },
  ueberlastung: { level: string } | null,
  heute: string,
): TerminMitCheck[] {
  const morgen = shiftIsoDate(heute, 1);
  const termine = sicht.gemeinsameTermine ?? sicht.tage.flatMap((t) => t.gemeinsam);
  const heraus: TerminMitCheck[] = [];
  for (const g of termine) {
    if (!istAktiv(g) || g.datum < heute) continue;
    const zeilen = sicht.tage.filter((z) => z.date === g.datum);
    if (zeilen.length === 0) {
      heraus.push({ termin: g, check: null, eigeneEinheit: null });
      continue;
    }
    // Fuer den Eigen-Check dieselbe grosszuegige Zuordnung wie im Coach-Kontext;
    // fuer die ANZEIGE "✓ In deinem Plan" nur eine Zeile, die den Termin
    // sicher traegt (traegtTerminSicher) — sonst hiesse "Maximalkraft" bei
    // Partner "Max" schon "eingeplant".
    const traeger = zeilen.find((z) => decktTerminAb({ title: z.title, detail: z.detail, startTime: z.startTime ?? null }, g)) ?? zeilen[0];
    const deckend = zeilen.find((z) => traegtTerminSicher({ title: z.title, detail: z.detail, startTime: z.startTime ?? null }, g));
    const eigen = { kategorie: kategorieAus(traeger), dauerMin: traeger.durationMin ?? null };
    const gate =
      ueberlastung?.level === "reduzieren" && (g.datum === heute || g.datum === morgen)
        ? { art: "reduzieren", grund: "Überlastungslage: reduzieren" }
        : null;
    heraus.push({
      termin: g,
      check: pruefeVerabredung(g, eigen, gate),
      eigeneEinheit: deckend ? { title: deckend.title, durationMin: deckend.durationMin ?? null, slot: deckend.slot ?? null } : null,
    });
  }
  return heraus;
}
