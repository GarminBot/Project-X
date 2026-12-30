// Was von den geplanten Einheiten EINES Tages schon gemacht ist — als
// Aussage an der Einheit, nicht als Rechenaufgabe fuer das Modell.
//
// ── DIE MELDUNG (Bewertung aus der App, 09.12.2026) ─────────────────────────
// "Manchmal vergisst die KI, dass das Training schon gemacht wurde."
//
// ── WAS ES WAR ─────────────────────────────────────────────────────────────
// Der Kontext des Coachs trug zwei getrennte Aussagen:
//   - "PLAN HEUTE UND MORGEN — das gilt": HEUTE: Lockerer Dauerlauf — 50 Min
//   - "## Heute": Heute BEREITS aufgezeichnet: Morning Run (9.8 km, 52 Min)
// Dass der Morning Run der Dauerlauf IST, musste das Modell selbst schliessen.
// Bei anderem Titel, am Doppeltag oder in einer Nebenbemerkung tat es das
// nicht zuverlaessig und kuendigte die Einheit als noch anstehend an.
// Ganz ohne Spur blieb die Rueckmeldung des Athleten: wer ohne Uhr trainiert
// und "erledigt" sagt, bekommt die Einheit per edit_planned_workouts 'mark'
// als erledigt — gelesen wurde dieses outcome aber nur von /plan und vom
// Rueckblick ab gestern. Im Kontext stand die Einheit danach weiter als
// geplant und "Heute ist noch KEINE Einheit aufgezeichnet".
//
// Dieselbe Lehre wie in lib/nutritionStore.ts (describeTrainingToday): stand
// dort neben dem Absolvierten der ganze Plan, las das Modell den Longrun
// "einmal als erledigt und einmal als geplant".
//
// ── WER HIER WAS ENTSCHEIDET ────────────────────────────────────────────────
// Die Zuordnung ist comparePlanToActual (lib/plan.ts) — dieselbe wie /plan,
// Soll-Ist und Bedarf (Sportart zuerst, am Doppeltag die Startzeit). Eine
// zweite Zuordnung waere eine zweite Antwort auf dieselbe Frage. Die
// Rueckmeldung des Athleten ('mark') schlaegt die Ableitung, wie dort.
// Garmin und Strava derselben Einheit werden vorher zusammengefuehrt
// (mergeDuplicateActivities), wie im Coach-Kontext und im Bedarf.
//
// Fuer einen laufenden Tag heisst "keine Aufzeichnung" nicht "ausgefallen":
// die Einheit kann noch kommen, oder er trainiert ohne Geraet. Daraus wird
// hier "noch keine Aufzeichnung", nie "ausgefallen".
//
// Rein, ohne Datenbank: der Aufrufer laedt Plan und Aktivitaeten.

import { KURZAUFZEICHNUNG_MIN, mergeDuplicateActivities, type LoggedActivity } from "./analyticsShaping";
import { istGolf, istLastfreiTitel } from "./lastfrei";
import { comparePlanToActual, REST_TITLE } from "./plan";
import { nurDrumherum } from "./renntagAufzeichnung";

/** Eine geplante Einheit, wie sie ladePlanSicht liefert (PlanDay) — nur, was hier zaehlt. */
export type StandEinheit = {
  date: string;
  day?: string;
  title: string;
  durationMin?: number | null;
  slot?: string | null;
  watchSport?: string | null;
  sessionTyp?: string | null;
  /** Rueckmeldung des Athleten ("erledigt", "ausgefallen", "teilweise") ueber 'mark'. */
  outcome?: string | null;
  outcomeNote?: string | null;
};

/** Eine Aktivitaetszeile — getActivities liefert sie. */
export type StandAktivitaet = LoggedActivity & { startedAt?: string | null };

export type EinheitStatus =
  /** Gemacht: aufgezeichnet oder vom Athleten so gemeldet. */
  | "erledigt"
  /** Vom Athleten als teilweise gemacht gemeldet. */
  | "teilweise"
  /** Vom Athleten als ausgefallen gemeldet — nie abgeleitet. */
  | "ausgefallen"
  /** Zwei gleichartige Einheiten, weniger Aufzeichnungen, ohne Startzeit — welche, weiss nur er. */
  | "unklar"
  /** Keine passende Aufzeichnung, keine Rueckmeldung. */
  | "offen"
  | "ruhetag";

export type EinheitStand = {
  einheit: StandEinheit;
  status: EinheitStatus;
  /** Woher der Status kommt: seine Rueckmeldung oder eine Aufzeichnung. */
  quelle: "athlet" | "aufzeichnung" | null;
  /** Was dazu aufgezeichnet ist ("Morning Run 9.8 km, 52 Min"). Bei einem offenen Rennen: nur das Aufwaermen. */
  aufgezeichnet: string | null;
  /** Sein Grund zur Rueckmeldung ("nach 20 Minuten abgebrochen"). */
  notiz: string | null;
};

export type TagesStand = {
  einheiten: EinheitStand[];
  /**
   * Aufzeichnungen des Tages, die KEINE geplante Einheit erfuellen (andere
   * Sportart, andere Tageshaelfte). Eine Radfahrt statt des Laufs ist das
   * haeufigste: der Lauf bleibt "offen", aber gemacht hat er etwas.
   */
  ohneZuordnung: StandAktivitaet[];
};

function istRuhe(u: StandEinheit): boolean {
  // Dieselbe Regel wie Dashboard und Bedarf (REST_TITLE aus lib/plan.ts).
  return u.durationMin === 0 || REST_TITLE.test(u.title);
}

function zumAbgleich(u: StandEinheit, mitRueckmeldung: boolean) {
  return {
    date: u.date,
    day: u.day ?? "",
    title: u.title,
    slot: u.slot ?? null,
    outcome: mitRueckmeldung ? (u.outcome ?? null) : null,
    outcomeNote: mitRueckmeldung ? (u.outcomeNote ?? null) : null,
    watchSport: u.watchSport ?? null,
    sessionTyp: u.sessionTyp ?? null,
  };
}

function aktivitaetZumAbgleich(a: StandAktivitaet) {
  return {
    date: a.date,
    title: a.title,
    distanceKm: a.distanceKm,
    durationMin: a.durationMin,
    startZeit: a.startedAt ?? null,
    type: a.type,
  };
}

/**
 * Der Stand der geplanten Einheiten eines Tages.
 *
 * `plan` darf mehr Tage enthalten — es zaehlt nur `datum`. Ebenso die
 * Aktivitaeten.
 */
export function tagesStand(p: { datum: string; plan: readonly StandEinheit[]; aktivitaeten: readonly StandAktivitaet[] }): TagesStand {
  const geplant = p.plan.filter((u) => u.date === p.datum);
  // Eine Einheit je Training (Garmin + Strava = eine), Stummel unter drei
  // Minuten zaehlen nicht (comparePlanToActual uebergeht sie ebenso).
  const amTag = mergeDuplicateActivities(p.aktivitaeten.filter((a) => a.date === p.datum)).filter(
    (a) => a.durationMin >= KURZAUFZEICHNUNG_MIN,
  );
  if (geplant.length === 0) return { einheiten: [], ohneZuordnung: amTag };

  const urteil = comparePlanToActual(
    geplant.map((u) => zumAbgleich(u, true)),
    amTag.map(aktivitaetZumAbgleich),
  );

  const einheiten: EinheitStand[] = geplant.map((u, i) => {
    const r = urteil[i];
    const aufgezeichnet = r?.actual ?? null;
    const rueckmeldung = (u.outcome ?? "").trim();
    if (rueckmeldung === "erledigt" || rueckmeldung === "teilweise" || rueckmeldung === "ausgefallen") {
      return {
        einheit: u,
        status: rueckmeldung,
        quelle: "athlet",
        aufgezeichnet,
        notiz: u.outcomeNote?.trim() || null,
      };
    }
    if (istRuhe(u)) return { einheit: u, status: "ruhetag", quelle: null, aufgezeichnet: null, notiz: null };
    if (r?.outcome === "gemacht") return { einheit: u, status: "erledigt", quelle: "aufzeichnung", aufgezeichnet, notiz: null };
    if (r?.outcome === "teilweise") return { einheit: u, status: "unklar", quelle: "aufzeichnung", aufgezeichnet, notiz: null };
    const drumherum = amTag.filter((a) => nurDrumherum(u, a)).map(aufzeichnungKurz);
    return { einheit: u, status: "offen", quelle: null, aufgezeichnet: drumherum.join(" + ") || null, notiz: null };
  });

  // Welche Aufzeichnung erfuellt KEINE geplante Einheit? Dieselbe Frage wie
  // "Ersatz statt Zusatz" in lib/bedarfTraining.ts: jede Aktivitaet einzeln
  // gegen den Plan ohne Rueckmeldungen — sonst beanspruchte eine als
  // "erledigt" gemeldete Einheit jede Aufzeichnung des Tages fuer sich.
  // Das Einlaufen ist nicht das Rennen, gehoert aber dazu (R-155).
  const ohneRueckmeldung = geplant.filter((u) => !istRuhe(u)).map((u) => zumAbgleich(u, false));
  const ohneZuordnung =
    ohneRueckmeldung.length === 0
      ? amTag
      : amTag.filter((a) => {
          if (geplant.some((u) => nurDrumherum(u, a))) return false;
          const einzeln = comparePlanToActual(ohneRueckmeldung, [aktivitaetZumAbgleich(a)]);
          return !einzeln.some((x) => x.outcome === "gemacht" || x.outcome === "teilweise");
        });

  return { einheiten, ohneZuordnung };
}

/**
 * Steht an diesem Tag noch Training an? Dehnen und andere lastfreie Einheiten zaehlen nicht. Ohne eine
 * Planzeile null: dann laesst es sich nicht sagen.
 *
 * Anlass (26.12.2026): Eine Nacht kam um 18 Uhr an, die Krafteinheit war gemacht und besprochen, und der
 * naechste Satz hiess «Dein Training für heute bleibt, wie es ist».
 */
export function nochTraining(p: { datum: string; plan: readonly StandEinheit[]; aktivitaeten: readonly StandAktivitaet[] }): boolean | null {
  const { einheiten } = tagesStand(p);
  if (einheiten.length === 0) return null;
  return einheiten.some((e) => (e.status === "offen" || e.status === "unklar") && !istLastfreiTitel(e.einheit.title));
}

/** Die Aufzeichnung kurz: "Morning Run 9.8 km, 52 Min" — wie actual in comparePlanToActual. */
export function aufzeichnungKurz(a: Pick<StandAktivitaet, "title" | "distanceKm" | "durationMin">): string {
  return `${a.title}${a.distanceKm > 0 ? ` ${a.distanceKm} km` : ""}, ${a.durationMin} Min`;
}

/**
 * Der Stand einer Einheit als Anhang an ihre Planzeile — fuer den Kontext
 * des Coachs. Leer bei einem Ruhetag. In "ae/oe/ue" wie der Coach-Kontext.
 */
export function standAnhang(s: EinheitStand): string {
  const notiz = s.notiz ? ` (${s.notiz})` : "";
  const aufz = s.aufgezeichnet ? `aufgezeichnet: ${s.aufgezeichnet}` : "";
  switch (s.status) {
    case "erledigt":
      return s.quelle === "athlet"
        ? ` → ERLEDIGT laut seiner Rueckmeldung${notiz}${aufz ? `, ${aufz}` : ""}`
        : ` → ERLEDIGT (${aufz || "aufgezeichnet"})`;
    case "teilweise":
      return ` → TEILWEISE gemacht laut seiner Rueckmeldung${notiz}${aufz ? `, ${aufz}` : ""}`;
    case "ausgefallen":
      return ` → AUSGEFALLEN laut seiner Rueckmeldung${notiz}`;
    case "unklar":
      return ` → UNKLAR, ob erledigt: ${s.aufgezeichnet ?? "eine Aufzeichnung ohne Startzeit"}`;
    case "offen":
      return s.aufgezeichnet ? ` → noch keine Aufzeichnung davon, erst vom Aufwärmen: ${s.aufgezeichnet}` : " → noch keine Aufzeichnung";
    default:
      return "";
  }
}

/**
 * Der Satz zu Aufzeichnungen, die keiner geplanten Einheit gehoeren — nur,
 * wenn an dem Tag ueberhaupt eine Einheit (kein Ruhetag) geplant war; ohne
 * Plan sagt "## Heute" schon alles.
 */
export function ohneZuordnungSatz(stand: TagesStand): string {
  if (stand.ohneZuordnung.length === 0) return "";
  if (!stand.einheiten.some((s) => s.status !== "ruhetag")) return "";
  // Golf ersetzt keine Einheit (R-161), danach fragt niemand.
  const offen = stand.einheiten.some((s) => s.status === "offen") && !stand.ohneZuordnung.every(istGolf);
  return (
    `Ausserdem heute aufgezeichnet, keiner geplanten Einheit zugeordnet (andere Sportart oder Tageshaelfte): ` +
    stand.ohneZuordnung.map(aufzeichnungKurz).join(" + ") +
    "." +
    (offen ? " Ob das eine offene Einheit ersetzt hat, weiss nur er — frag, statt sie als noch anstehend anzukuendigen." : "")
  );
}

/**
 * Die Faktenzeile fuer den Morgengruss (lib/briefing.ts): was heute schon
 * gemacht, abgebrochen oder ausgefallen ist — oder null, wenn alles noch
 * ansteht. Wer vor dem Morgengruss trainiert oder die Einheit ohne Uhr
 * gemeldet hat, liest sonst "heute steht dein Lauf an".
 */
export function standHeuteZeile(p: { datum: string; plan: readonly StandEinheit[]; aktivitaeten: readonly StandAktivitaet[] }): string | null {
  const schonGemacht = tagesStand(p).einheiten.filter((s) => s.status !== "offen" && s.status !== "ruhetag");
  if (schonGemacht.length === 0) return null;
  return `Stand heute: ${schonGemacht.map((s) => `${s.einheit.title}${standAnhang(s)}`).join(" | ")} — nicht als noch anstehend ankuendigen`;
}
