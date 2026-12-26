// /admin/technik — die Engine- und Betriebsansicht für Admins.
//
// Zeigt für einen ausgewählten Athleten, was die Engines GERADE entscheiden —
// und macht die Schwellen bearbeitbar, ohne Deployment.
//
// Warum das existiert: Die Engines treffen inzwischen die meisten
// Entscheidungen (ob eine Nachricht rausgeht, ob das Modell gerufen wird,
// welche Erinnerungen mitgehen). Ohne Einblick war das eine Blackbox — bei
// jedem Fehlverhalten blieb nur, in der Datenbank zu graben.
//
// Bis zum 24.09.2026 war das die Seite /admin selbst. Seither ist /admin ein
// Dashboard mit dem, was der Betreiber täglich braucht (Kosten gesamt und je
// Konto, Runclubs, Übungsvideos, Einladungen, Freischaltung, Gefahrenzone),
// und alles hier ist unverändert eine Seite weiter gezogen — nichts ist
// verloren. Gebraucht wird es selten, dann aber dringend: der Live-Stand vor
// dem Entfernen einer Datenbank-Spalte (CLAUDE.md), der Not-Schalter auf
// Anthropic in der Modellwahl, die Diagnose einer ausgebliebenen Nachricht.

import Link from "next/link";
import TelegramSichern from "@/components/admin/TelegramSichern";
import { TAKT_GRENZE_MIN, alterMinuten, lesePuls } from "@/lib/heartbeat";
import { verbindungsArt } from "@/db";
import { kontingentProzent } from "@/lib/fanout";
import { webhookIstGesichert, holeWebhookInfo, webhookAdresse } from "@/lib/telegramWebhook";
import { registrierungsLage } from "@/lib/registrierungen";
import ResetLinkPanel from "@/components/admin/ResetLinkPanel";
import UmgebungPanel from "@/components/admin/UmgebungPanel";
import { pruefeAnmeldewege } from "@/lib/authDiagnose";
import { pruefeUmgebung, querbezuege } from "@/lib/umgebung";
import { appleHealthAdresseOhneToken } from "@/lib/appleHealthAdresse";
import { publicAppUrl } from "@/lib/appUrl";
import { headers } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { rollenBeschriftung } from "@/lib/rollen";
import { taktLage as taktLageAus } from "@/lib/adminUebersicht";
import { einrichtungsStand } from "@/lib/einrichten";
import { route, ALLE_TASK_TYPEN } from "@/lib/modelRouting";
import { gesamtlage, leseBudget } from "@/lib/budget";
import { GESAMTGRENZE_MAX_USD, GESAMTGRENZE_MIN_USD, gesamtgrenzeFehlerText, gesamtgrenzeQuelleText, type GesamtgrenzeQuelle } from "@/lib/gesamtgrenze";
import { GELTUNG_TAGE, leseCacheUebersicht } from "@/lib/rechercheCache";
import { CHAT_AUSWEICH, MODELLE, modellLabel, openrouterAktiv } from "@/lib/llm/modelle";
import {
  FELD_TEXTE,
  MODELL_FELDER,
  alleAthletenWahlen,
  loeseWahlAuf,
  FELD_AUFGABEN,
  type ModellWahl,
  ladeAthletenWahl,
  ladeGlobaleWahl,
  ladeWahl,
} from "@/lib/llm/modellWahl";
import { loadAthleteState } from "@/lib/engines/state";
import { syncStateFuer, tresorUebersicht } from "@/lib/healthkit/tresor";
import { getSyncAppSpur } from "@/lib/healthkit/verarbeite";
import { hkTyp } from "@/lib/healthkit/typen";
import { entscheideTageslage, entscheideNachTraining } from "@/lib/engines/decision";
import { gespraechsGedaechtnis, passendesGedaechtnis } from "@/lib/engines/gedaechtnisGespraech";
import { schnellAntwort } from "@/lib/engines/quickReply";
import { pruefeAufwachen } from "@/lib/engines/wake";
import {
  EINSTELLUNGS_TEXTE,
  engineSettingsMeta,
  STANDARD_ENGINE_SETTINGS,
} from "@/lib/engines/settings";
import {
  resetAllModelsAction,
  resetEngineSettingsAction,
  saveEngineSettingsAction,
  setzeGesamtgrenzeAction,
  saveGlobalModelChoiceAction,
  saveModelChoiceAction,
  dryRunModelChoiceAction,
} from "@/lib/adminActions";
import {
  getBackendUeberblick,
  getCoachTurn,
  getConnectionOhneToken,
  getHealthMetricForDate,
  getLatestGarminSnapshot,
  getProactiveRun,
  getRecentNotifications,
  listAthletes,
} from "@/lib/repo";
import type { BackendUeberblick } from "@/lib/repo";
import type { GarminSnapshot } from "@/lib/garminMetrics";
import { lesePrognoseVerlaufStand } from "@/lib/prognoseVerlauf";
import { currentTimeIn, shiftIsoDate, todayIsoIn, todayIsoZurich, zonenTeile } from "@/lib/time";
import { ladeMessgroessen } from "@/lib/messgroessenLaden";
import { ladeBetrieb, vergleichAus } from "@/lib/messgroessenBetriebLaden";
import { ladeKraftJeWoche, wochenOhneKraft } from "@/lib/wochenvertragKpi";
import { ladeSchritteKpi } from "@/lib/uhr/schritteKpi";
import { SCHLAF_TRACKING_TAGE } from "@/lib/geburtstag";
import { aktivitaetAmMorgen, type NachtStand } from "@/lib/nachtLage";
import { schlafNorm } from "@/lib/engines/schlafGuete";
import { MANUAL_SOURCE } from "@/lib/sourcePriority";
import { APPLE_HEALTH_QUELLE } from "@/lib/syncAnstoss";
import { STARTWERTE } from "@/lib/startwerte";
import { leseNutzungsReport } from "@/lib/usage";
import { bewerte, BUDGET_USD, NOTBREMSE_FAKTOR, NOTBREMSE_USD } from "@/lib/budget";
import { probezeitAktiv, probezeitLage, probezeitText } from "@/lib/probezeit";
import { formatUsd } from "@/lib/pricing";
import { leseKassenLage, zahlungsartName } from "@/lib/stripe";
import { modellKurz } from "@/lib/modelRouting";
import SubmitButton from "@/components/SubmitButton";
import AlleAufklappen from "@/components/admin/AlleAufklappen";
import Messgroessen from "@/components/admin/Messgroessen";
import Betriebswerte from "@/components/admin/Betriebswerte";
import GarminKatalog from "@/components/GarminKatalog";
import { GARMIN_KATALOG } from "@/lib/garminCatalog";
import { alterInMinuten, alterText, briefingLage, tonKlasse, type Lage, type Ton } from "@/lib/briefingLage";
import type { EngineSettings } from "@/db/schema";

export const metadata = { title: "Technik" };

/**
 * Wie viele der geladenen Gesundheitstage welchen Ruhepuls-Ursprung haben.
 *
 * Nur eine Zaehlung, aber die entscheidende: eine gemischte Reihe ist die
 * belegte Ursache des gemeldeten "Readiness 7", und ein Kanal, der wegen der
 * Mischung ganz ausfaellt, hinterlaesst sonst keine Spur.
 */
function rhrMethodenText(tage: { restingHr: number | null; restingHrMethod?: string | null }[]): string {
  const mitWert = tage.filter((t) => t.restingHr != null);
  if (mitWert.length === 0) return "kein Ruhepuls gespeichert";
  const zaehler = new Map<string, number>();
  for (const t of mitWert) {
    const k = t.restingHrMethod ?? "ohne Angabe";
    zaehler.set(k, (zaehler.get(k) ?? 0) + 1);
  }
  const namen: Record<string, string> = {
    device: "Garmin selbst",
    estimated_min_hr: "unsere Näherung",
    manual: "von Hand",
    "ohne Angabe": "ohne Angabe",
  };
  const teile = [...zaehler.entries()].map(([k, n]) => `${namen[k] ?? k}: ${n}`);
  return `${teile.join(", ")}${zaehler.size > 1 ? " — gemischt, der Vergleich nutzt nur die Gruppe von heute" : ""}`;
}

/** Laeuft der Hintergrund-Takt ueberhaupt? Ohne ihn passiert gar nichts. */
function laufLage(a: BackendUeberblick): Lage {
  const min = alterInMinuten(a.letzterLauf?.at);
  if (min == null) return { text: "nie gelaufen", ton: "schlecht" };
  if (min <= 30) return { text: alterText(min), ton: "gut" };
  if (min <= 120) return { text: alterText(min), ton: "warn" };
  return { text: alterText(min), ton: "schlecht" };
}

/** Die schwaechste Datenquelle — sie bestimmt, wie frisch der Coach urteilt. */
function quellenLage(a: BackendUeberblick): Lage {
  if (a.quellen === 0) return { text: "keine Uhr verbunden", ton: "warn" };
  const min = alterInMinuten(a.aeltesterSync);
  const wo = a.aelteste ? ` (${a.aelteste})` : "";
  if (min == null) return { text: `nie gesynct${wo}`, ton: "schlecht" };
  const ton: Ton = min <= 30 ? "gut" : min <= 180 ? "warn" : "schlecht";
  return { text: `${a.quellen} · älteste ${alterText(min)}${wo}`, ton };
}

/**
 * Wann würde die Morgennachricht heute rausgehen — und was, wenn die
 * Schlafdaten erst später eintreffen?
 *
 * Spielt den echten Cron-Takt (alle 10 Minuten) durch die ECHTE Gate-Funktion,
 * mit den echten Werten dieses Athleten. Beantwortet damit ohne Warten die
 * Frage, die sonst erst am nächsten Morgen zu beantworten wäre.
 *
 * Warum das dauerhaft hier steht: Der Ausfall am 08.08. war von aussen erst
 * sichtbar, NACHDEM zwei Athleten nichts bekommen hatten. Diese Vorschau hätte
 * ihn vorher gezeigt — für jede eingestellte Schwelle, sofort.
 */
const NACHT_TEXT: Record<NachtStand, string> = {
  fertig: "fertig",
  fehlt: "fehlt (Bericht ohne Nachtwerte)",
  unvollstaendig: "unvollständig (Bericht ohne Nachtwerte)",
  "ohne-tracking": "kein Schlaf-Tracking",
};

function morgenVorschau(
  eingabe: {
    sleepHours: number | null;
    sleepStatus: string | null;
    sleepEndAt: Date | string | null;
    wunschStunde: number | null;
    wunschMinute: number;
    schlafSignalMoeglich: boolean;
    zeitzone: string | null;
    todayIso: string;
    spaetestensMin: number | null;
  },
  cfg: Required<EngineSettings>,
): { ankunft: string; spanne: string; vollstaendig: boolean }[] {
  const alsZeit = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const ticks: number[] = [];
  for (let m = 3 * 60; m <= 23 * 60 + 50; m += 10) ticks.push(m);

  // "Ab wann sind die Schlafdaten sichtbar" — jetzt (also: wie heute) plus
  // die realistischen Verzögerungen, die Garmin tatsächlich zeigt.
  const szenarien: { label: string; abMin: number | null }[] = [
    { label: "wie jetzt", abMin: 0 },
    { label: "erst ab 10:00", abMin: 600 },
    { label: "erst ab 12:00", abMin: 720 },
    { label: "kommen heute nicht", abMin: null },
  ];

  return szenarien.map((s) => {
    let erster: number | null = null;
    let letzter: number | null = null;
    let mitDaten = false;
    let vorher: { date: string; sleepHours: number | null; seenAt: string } | null = null;
    for (const m of ticks) {
      const sichtbar = s.abMin != null && m >= s.abMin;
      const r = pruefeAufwachen({
        sleepHours: sichtbar ? eingabe.sleepHours : null,
        sleepStatus: sichtbar ? eingabe.sleepStatus : null,
        sleepEndAt: sichtbar ? eingabe.sleepEndAt : null,
        vorher,
        todayIso: eingabe.todayIso,
        aktuelleStunde: Math.floor(m / 60),
        aktuelleMinute: m % 60,
        wunschStunde: eingabe.wunschStunde,
        wunschMinute: eingabe.wunschMinute,
        schlafSignalMoeglich: eingabe.schlafSignalMoeglich,
        jetzt: new Date(`${eingabe.todayIso}T${alsZeit(m)}:00`),
        geduldStunden: cfg.wakeGeduldStunden,
        stabilMinuten: cfg.wakeStabilMinuten,
        fruehestensStunde: cfg.wakeFruehestensStunde,
        wachMinuten: cfg.wakeWachMinuten,
        nachtSchutzStunde: cfg.wakeNachtSchutzStunde,
        minSchlafFruehstart: cfg.wakeMinSchlafFruehstart,
        fensterStunden: cfg.wakeFensterStunden,
        morgenEndeStunde: cfg.wakeMorgenEndeStunde,
        letzteChanceMinuten: cfg.wakeLetzteChanceMinuten,
        zeitzone: eingabe.zeitzone,
        spaetestensMin: eingabe.spaetestensMin,
      });
      if (r.neuerZustand) vorher = r.neuerZustand;
      if (r.bereit) {
        if (erster == null) {
          erster = m;
          mitDaten = sichtbar && eingabe.sleepHours != null;
        }
        letzter = m;
      }
    }
    return {
      ankunft: s.label,
      spanne: erster == null ? "GAR NICHT" : `${alsZeit(erster)} – ${alsZeit(letzter!)}`,
      vollstaendig: mitDaten,
    };
  });
}

// Ein Abschnitt in der Klartext-Sprache (wie auf /analytics): Haarlinie oben,
// Titel in Kapitaelchen, ein Satz darunter — keine Karte mit Rahmen. Die
// Signatur bleibt, damit keine der vielen Aufrufstellen angefasst werden muss.
/**
 * Ein Abschnitt der Admin-Seite: standardmaessig ZUGEKLAPPT, ein Klick auf
 * die Kopfzeile oeffnet ihn. Fuenfundzwanzig Abschnitte offen untereinander
 * waren die Seite, auf der man nichts fand (Wunsch vom 07.09.2026).
 *
 * `offen` gilt fuer GENAU EINEN Fall: die Seite kommt aus einer Aktion
 * zurueck (Formular gespeichert, Frage an die Memory Engine),
 * und die Rueckmeldung steht in diesem Abschnitt — zugeklappt saehe der Admin
 * eine unveraenderte Seite und wuesste nicht, ob etwas passiert ist. Gemerkt
 * wird sonst nichts: beim naechsten Laden ist alles wieder zu.
 *
 * Native <details>, kein Zustand: Formulare in einem offenen Abschnitt, die
 * nur revalidieren statt umzuleiten (Einladungen), lassen ihn offen, weil
 * React das open-Attribut nicht anfasst. Und Chrome klappt ein <details> von
 * selbst auf, wenn die Seitensuche (Ctrl+F) darin etwas findet.
 */
function Karte({
  titel,
  unter,
  children,
  id,
  offen,
}: {
  titel: string;
  unter?: string;
  children: React.ReactNode;
  id?: string;
  offen?: boolean;
}) {
  const anker = id ?? titel.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <details id={anker} data-abschnitt open={offen || undefined} className="group py-4">
      <summary className="flex cursor-pointer list-none items-start gap-3 [&::-webkit-details-marker]:hidden">
        <svg
          aria-hidden
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          className="mt-[3px] h-3 w-3 shrink-0 text-faint transition-transform duration-150 ease-out group-open:rotate-90"
        >
          <path d="M4 2l4 4-4 4" />
        </svg>
        <span className="min-w-0">
          <h2 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-muted transition-colors group-hover:text-ink">
            {titel}
          </h2>
          {unter ? (
            <p className="mt-1 line-clamp-1 max-w-[80ch] text-[13px] leading-snug text-muted group-open:line-clamp-none">{unter}</p>
          ) : null}
        </span>
      </summary>
      <div className="pt-4">{children}</div>
    </details>
  );
}

/**
 * Die Gesamtgrenze der Modellkosten — umstellbar ohne Deploy (Chlauslauf-Audit,
 * 01.12.2026). Erreichen alle Konten zusammen die Grenze, ruht der Coach fuer
 * alle bis zum Monatswechsel.
 */
function GesamtgrenzeKarte({
  lage,
  fehler,
  gespeichert,
  offen,
}: {
  lage: { ausgegebenUsd: number; grenzeUsd: number; quelle: GesamtgrenzeQuelle; anteil: number } | null;
  fehler: string | null;
  gespeichert: boolean;
  /** Am Aufruf berechnet, wie bei jeder Karte der Seite (tests/adminAufklapper). */
  offen: boolean;
}) {
  return (
    <Karte
      id="gesamtgrenze"
      offen={offen}
      titel="Gesamtgrenze der Modellkosten"
      unter="Erreichen alle Konten zusammen die Grenze, macht der Coach für ALLE keinen Modellaufruf mehr, bis der Monat wechselt. Hier ohne Deploy umstellbar; wirkt nach spätestens einer Minute."
    >
      {fehler ? <p className="mb-3 border-l-2 border-rose-500 pl-3 text-[13px] text-ink">Nicht gespeichert — {fehler}</p> : null}
      {gespeichert ? <p className="mb-3 text-[13px] text-emerald-700 dark:text-emerald-400">Gespeichert.</p> : null}
      {lage ? (
        <>
          <Zeile k="Verbraucht in diesem Monat" v={`${lage.ausgegebenUsd.toFixed(2)} $`} />
          <Zeile
            k="Grenze"
            v={`${lage.grenzeUsd} $ (${Math.round(lage.anteil * 100)} %)`}
            ton={lage.anteil >= 1 ? "schlecht" : lage.anteil >= 0.8 ? "warn" : undefined}
          />
          <Zeile k="Woher die Grenze kommt" v={gesamtgrenzeQuelleText(lage.quelle)} />
        </>
      ) : (
        <p className="text-[13px] text-muted">Die Kosten liessen sich gerade nicht lesen.</p>
      )}
      <form action={setzeGesamtgrenzeAction} className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="gesamtgrenze" className="mb-1 block text-[12.5px] font-medium">
            Neue Grenze in $ ({GESAMTGRENZE_MIN_USD}–{GESAMTGRENZE_MAX_USD}, leer = aus Vercel)
          </label>
          <input
            id="gesamtgrenze"
            name="gesamtgrenze"
            type="number"
            min={GESAMTGRENZE_MIN_USD}
            max={GESAMTGRENZE_MAX_USD}
            step={1}
            defaultValue={lage?.quelle === "einstellung" ? lage.grenzeUsd : ""}
            className="feld w-40"
          />
        </div>
        <button type="submit" className="knopf-zweit">
          Grenze speichern
        </button>
      </form>
    </Karte>
  );
}

function Zeile({ k, v, ton }: { k: string; v: string; ton?: "gut" | "warn" | "schlecht" }) {
  const farbe =
    ton === "gut"
      ? "text-emerald-700 dark:text-emerald-400"
      : ton === "warn"
        ? "text-amber-700 dark:text-amber-400"
        : ton === "schlecht"
          ? "text-rose-600 dark:text-rose-400"
          : "";
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 border-b border-hairline py-1.5 text-[13.5px] last:border-0">
      <span className="text-muted">{k}</span>
      <span className={`tnum text-right text-ink ${farbe}`}>{v}</span>
    </div>
  );
}

const HERKUNFT_TEXT: Record<string, string> = {
  capability_lock: "Sperre",
  user_override: "für diesen Athleten",
  global_default: "global",
  code_default: "Vorgabe aus dem Code",
  fallback: "Rückfall",
  budget: "Ausweichmodell, ab 80 % des Monatsbudgets",
};

export default async function AdminTechnikPage({
  searchParams,
}: {
  searchParams: Promise<{
    u?: string;
    frage?: string;
    nachricht?: string;
    fehler?: string;
    gespeichert?: string;
    probe?: string;
    alleVars?: string;
    grenzeFehler?: string;
    grenzeGespeichert?: string;
    messwerte?: string;
    // Die zwei Seiten des Vergleichs (lib/messgroessenBetriebLaden.ts vergleichAus).
    avon?: string;
    abis?: string;
    awer?: string;
    bvon?: string;
    bbis?: string;
    bwer?: string;
  }>;
}) {
  await requireAdmin();
  const { u, frage, nachricht, fehler, gespeichert, probe, alleVars, grenzeFehler, grenzeGespeichert, messwerte, avon, abis, awer, bvon, bbis, bwer } = await searchParams;
  // Die Gesamtgrenze der Modellkosten: Verbrauch, Grenze und woher sie kommt.
  const gesamtlageVersprochen = gesamtlage().catch(() => null);
  // Der einzige Stripe-Aufruf der Seite: frueh gestartet, damit er neben den
  // Datenbankabfragen laeuft statt danach. Wirft nie (leseKassenLage).
  const kassenLageVersprochen = leseKassenLage();

  const athleten = await listAthletes();
  const gesamtlageDaten = await gesamtlageVersprochen;
  const orAktiv = openrouterAktiv();
  const gewaehlt = athleten.find((a) => a.userId === u) ?? athleten[0];
  // Drei Ebenen getrennt laden: was der Athlet gesetzt hat, was global gilt,
  // und was daraus tatsaechlich folgt. Nur so kann die Karte den Unterschied
  // zeigen, statt eine geerbte Vorgabe wie eine eigene Wahl aussehen zu lassen.
  const [wahlAthlet, wahlGlobal, wahlEffektiv, wahlenAlle] = await Promise.all([
    ladeAthletenWahl(gewaehlt.userId),
    ladeGlobaleWahl(),
    ladeWahl(gewaehlt.userId),
    alleAthletenWahlen(),
  ]);
  // ── TROCKENLAUF: die Routing-Entscheidung fuer JEDEN Aufgabentyp ─────────
  //
  // Loest rein rechnerisch auf, welches Modell greifen WUERDE — ohne einen
  // einzigen API-Aufruf. Genau dafuer ist route() eine reine Funktion.
  //
  // Der Wert liegt in der Herkunft: "welches Modell gilt" liess sich vorher
  // schon ablesen, "warum" nicht. Eine Einstellung, die von einer Sperre
  // verworfen wird, sah dabei aus wie gar keine Einstellung.
  const wahlHerkunft = (await loeseWahlAuf(gewaehlt.userId)).herkunft;
  const budgetLage = await leseBudget(gewaehlt.userId).catch(() => undefined);

  // PROBE: eine noch nicht gespeicherte Wahl aus der Adresse. Damit laesst
  // sich vorher sehen, was eine Einstellung bewirken WUERDE.
  const probeWahl: ModellWahl | null = probe
    ? Object.fromEntries(
        probe
          .split(",")
          .map((teil) => teil.split(":"))
          .filter(([feld, wert]) => wert && (MODELL_FELDER as string[]).includes(feld)),
      )
    : null;
  // Eine Probe ersetzt die ATHLETEN-Ebene, nicht die globale — genau wie
  // beim Speichern. Sonst zeigte der Probelauf etwas anderes als das
  // spaetere Ergebnis.
  const laufWahl = probeWahl ? { ...wahlGlobal, ...probeWahl } : wahlEffektiv;
  const laufHerkunft = probeWahl
    ? Object.fromEntries(
        MODELL_FELDER.map((f) => [f, probeWahl[f] ? "user_override" : wahlGlobal[f] ? "global_default" : undefined]).filter(
          ([, v]) => v,
        ),
      )
    : wahlHerkunft;
  const trockenlauf = ALLE_TASK_TYPEN.map((t) => ({
    typ: t,
    r: route(t, budgetLage, { wahl: laufWahl, wahlHerkunft: laufHerkunft, fremdErlaubt: true }),
  }));
  /** Was fuer ein Feld tatsaechlich gilt — pro Aufgabe, die es bedient. */
  const feldWirkung = (feld: (typeof MODELL_FELDER)[number]) =>
    FELD_AUFGABEN[feld].map((t) => trockenlauf.find((x) => x.typ === t)!.r.entscheidung);

  const meta = await engineSettingsMeta();
  const ueberblick = await getBackendUeberblick();
  // Kraft je Kalenderwoche im Plan (Audit 10.11.2026, R-4). Eine Nebenrechnung: faellt sie
  // aus, bleibt die Seite, die Karte sagt es.
  const kraftJeWoche = await ladeKraftJeWoche(todayIsoZurich()).catch((err) => {
    console.error("Kraft je Woche:", err);
    return null;
  });
  // Woher die Schritte auf der Uhr kommen (R-135): aus dem Code oder noch vom Modell.
  const uhrSchritte = await ladeSchritteKpi(shiftIsoDate(todayIsoZurich(), -30)).catch((err) => {
    console.error("Uhr-Schritte:", err);
    return null;
  });
  const messStand =
    messwerte === "1"
      ? await ladeMessgroessen().catch((err) => {
          console.error("Messgroessen:", err);
          return null;
        })
      : null;
  const betrieb =
    messwerte === "betrieb" || avon || abis || awer || bvon || bbis || bwer
      ? await ladeBetrieb(vergleichAus({ avon, abis, awer, bvon, bbis, bwer }, todayIsoZurich())).catch((err) => {
          console.error("Betriebswerte:", err);
          return null;
        })
      : null;
  // Kostenprotokoll des gewaehlten Athleten (laufender Monat). Die Summe der
  // Installation und die Liste je Konto stehen auf dem Dashboard (/admin).
  const nutzung = gewaehlt ? await leseNutzungsReport(gewaehlt.userId) : null;
  // Beide Abrufe gehen nach draussen und haengen nicht voneinander ab —
  // nebeneinander kostet die Anmelde-Messung damit keine zusaetzliche
  // Wartezeit. Sie prueft, ob die Site URL des Supabase-Projekts zur
  // Adresse dieser Instanz passt; siehe lib/authDiagnose.ts.
  const [telegramGesichert, anmeldewege] = await Promise.all([
    webhookIstGesichert(),
    pruefeAnmeldewege(process.env.NEXT_PUBLIC_SUPABASE_URL ?? null),
  ]);
  // Was Telegram WIRKLICH hat — nicht nur, was wir zuletzt getan haben. Genau
  // diese Luecke hat einen Ausfall verdeckt: nach dem Domainwechsel zeigte die
  // registrierte Adresse weiter auf die alte, waehrend hier "gesichert ✓"
  // stand. holeWebhookInfo() faengt selbst ab und liefert im Zweifel null.
  const telegramErwartet = await webhookAdresse();
  const telegramInfo = await holeWebhookInfo();
  // Was der Hintergrund-Takt zuletzt bei den Anbieter-Registrierungen gesehen
  // hat (Telegram-Webhook, Strava-Subscription) — nur aus der eigenen
  // Aufzeichnung, kein Netzaufruf beim Seitenaufbau.
  const registrierungen = await registrierungsLage();
  const kasse = await kassenLageVersprochen;
  const kassenZeit = (d: Date) =>
    d.toLocaleString("de-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const SITZUNG_STATUS: Record<string, string> = { complete: "abgeschlossen", open: "offen", expired: "abgelaufen" };

  // Umgebungsvariablen: gelesen im laufenden Prozess, weil sie nur dort
  // existieren. Der Rechnername der Anfrage macht den entscheidenden
  // Querbezug moeglich — laeuft die Seite unter einer anderen Domain als der,
  // die APP_URL nach aussen traegt?
  const kopf = await headers();
  const hostAusAnfrage = kopf.get("x-forwarded-host") ?? kopf.get("host");
  const umgebung = pruefeUmgebung(process.env);
  const umgebungQuer = querbezuege(process.env, hostAusAnfrage);
  // Apple-Health-Ingest-Adresse ohne Token — schreibgeschuetzt, siehe die
  // Sync-App-Karte unten.
  const appleHealthAdresse = appleHealthAdresseOhneToken(publicAppUrl());

  if (!gewaehlt) {
    return <p className="text-[13.5px] text-muted">Noch keine Athleten registriert.</p>;
  }

  const state = await loadAthleteState(gewaehlt.userId);
  // Der HealthKit-Tresor der Sync-App (AUFTRAG-IOS-SYNC-APP.md, Phase 1):
  // Umfang, letzter Lauf, "zuletzt gesehen" je Typ. Letzteres ist die einzige
  // Diagnose fuer eine verweigerte Leseberechtigung — Apple verbirgt die vor
  // der App, ein nie gesehener Typ sieht von aussen aus wie "keine Daten".
  const [tresor, syncApp, syncZustand] = await Promise.all([
    tresorUebersicht(gewaehlt.userId).catch(() => null),
    getSyncAppSpur(gewaehlt.userId).catch(() => null),
    syncStateFuer(gewaehlt.userId).catch(() => []),
  ]);
  const syncAlterMin = syncApp?.alterMin ?? null;
  // Genau die Werte, mit denen dieser Zustand gerechnet wurde — nicht ein
  // zweiter Ladevorgang, der zwischendurch etwas anderes liefern könnte.
  const cfg = state.settings;
  const tageslage = entscheideTageslage(state);
  const benachrichtigungen = await getRecentNotifications(gewaehlt.userId, 15);
  const letzterTurn = await getCoachTurn(gewaehlt.userId);
  const letzterLauf = await getProactiveRun(gewaehlt.userId);
  const laufAlterMin = alterInMinuten(letzterLauf?.at);
  const garminSnap = ((await getLatestGarminSnapshot(gewaehlt.userId))?.payload ?? null) as GarminSnapshot | null;
  // Stand des einmaligen Prognose-Nachladens (lib/prognoseVerlauf.ts) — liegt
  // an der Garmin-Verbindung, nicht im Schnappschuss.
  const prognoseStand = lesePrognoseVerlaufStand(
    ((await getConnectionOhneToken(gewaehlt.userId, "garmin"))?.meta as Record<string, unknown> | null) ?? null,
  );

  // ── EXAKT dieselben Parameter wie der echte Sender ───────────────────────
  //
  // Vorher fehlten hier sleepEndAt, aktuelleMinute, wunschMinute und vier
  // Schwellen. Diese Seite ist die einzige, die erklaeren soll, warum keine
  // Morgennachricht kam — und sie rechnete anders als lib/proactive.ts. Sie
  // konnte also "Darf jetzt senden? ja" anzeigen, waehrend der Sender
  // blockierte, und schickte die Fehlersuche in die falsche Richtung.
  // Aus derselben Quelle wie der Sender: im Zustand fehlen die Werte einer unfertigen Nacht (R-143).
  const heutigerTag = await getHealthMetricForDate(gewaehlt.userId, todayIsoIn(state.profile.timezone));
  const wunsch = state.profile.morningBriefingTime?.trim()
    ? {
        stunde: Number(state.profile.morningBriefingTime.split(":")[0]),
        minute: Number(state.profile.morningBriefingTime.split(":")[1] ?? "0"),
      }
    : null;
  // IN DER ZONE DES ATHLETEN, nicht in Zuercher Zeit. lib/proactive.ts
  // entscheidet dort ebenfalls in seiner Zone; wer hier anders rechnet, zeigt
  // auf der Diagnoseflaeche ein anderes Urteil als der Sender getroffen hat.
  const athletenZone = state.profile.timezone;
  const jetztLokal = currentTimeIn(athletenZone);
  const heuteLokal = todayIsoIn(athletenZone);
  // Dieselbe Regel wie der Sender (lib/proactive.ts): nur ein Schlafwert der
  // letzten SCHLAF_TRACKING_TAGE zaehlt. Mit allen 60 Tagen zeigte die Seite
  // "wartet auf die Nacht", waehrend zur festen Uhrzeit gesendet wurde.
  const schlafSignal = state.healthDays.some((h) => h.sleepHours != null && h.date >= shiftIsoDate(heuteLokal, -SCHLAF_TRACKING_TAGE));
  const spaetestensZeit = /^(\d{1,2}):(\d{2})$/.exec(state.profile.morningBriefingLatest ?? "");
  const spaetestensMin = spaetestensZeit ? Number(spaetestensZeit[1]) * 60 + Number(spaetestensZeit[2]) : null;
  const wake = pruefeAufwachen({
    sleepHours: heutigerTag?.sleepHours ?? null,
    sleepStatus: heutigerTag?.sleepStatus ?? null,
    sleepEndAt: heutigerTag?.sleepEndAt ?? null,
    schlafVonHand: heutigerTag?.quellen.sleepHours === MANUAL_SOURCE,
    nachtAmStueck: heutigerTag?.quellen.sleepHours === APPLE_HEALTH_QUELLE,
    schlafNormStunden: schlafNorm(state.healthDays.filter((h) => h.date !== heuteLokal).map((h) => h.sleepHours)),
    spaetestensMin,
    aktivitaetHeute: aktivitaetAmMorgen(state.activities, heuteLokal, cfg.wakeNachtSchutzStunde),
    ohneUhr: heutigerTag?.nachtMeldung?.art === "ohne_uhr",
    vorher: state.profile.wakeState,
    todayIso: heuteLokal,
    aktuelleStunde: jetztLokal.hour,
    aktuelleMinute: jetztLokal.minute,
    wunschStunde: Number.isFinite(wunsch?.stunde) ? (wunsch?.stunde ?? null) : null,
    wunschMinute: Number.isFinite(wunsch?.minute) ? (wunsch?.minute ?? 0) : 0,
    schlafSignalMoeglich: schlafSignal,
    geduldStunden: cfg.wakeGeduldStunden,
    stabilMinuten: cfg.wakeStabilMinuten,
    fruehestensStunde: cfg.wakeFruehestensStunde,
    wachMinuten: cfg.wakeWachMinuten,
    nachtSchutzStunde: cfg.wakeNachtSchutzStunde,
    minSchlafFruehstart: cfg.wakeMinSchlafFruehstart,
    fensterStunden: cfg.wakeFensterStunden,
    morgenEndeStunde: cfg.wakeMorgenEndeStunde,
    letzteChanceMinuten: cfg.wakeLetzteChanceMinuten,
    zeitzone: state.profile.timezone,
  });

  const vorschau = morgenVorschau(
    {
      sleepHours: heutigerTag?.sleepHours ?? null,
      sleepStatus: heutigerTag?.sleepStatus ?? null,
      sleepEndAt: heutigerTag?.sleepEndAt ?? null,
      wunschStunde: Number.isFinite(wunsch?.stunde) ? (wunsch?.stunde ?? null) : null,
      wunschMinute: Number.isFinite(wunsch?.minute) ? (wunsch?.minute ?? 0) : 0,
      schlafSignalMoeglich: schlafSignal,
      zeitzone: athletenZone,
      todayIso: heuteLokal,
      spaetestensMin,
    },
    cfg,
  );

  // Dieselben zwei Teile wie im Chat: was immer dabei ist, und was zur Frage dazukommt.
  const memory = gespraechsGedaechtnis(state.memory);
  const memoryZurFrage = passendesGedaechtnis(state.memory, frage ?? "");

  // Was würde die letzte Einheit auslösen? Zeigt die Regel in Aktion.
  const letzte = state.activities[0];
  const trainingsUrteil = letzte
    ? entscheideNachTraining(
        state,
        {
          title: letzte.title,
          date: letzte.date,
          type: letzte.type,
          distanceKm: letzte.distanceKm,
          durationMin: letzte.durationMin,
          avgHr: letzte.avgHr,
          avgPaceMinPerKm: letzte.avgPaceMinPerKm,
        },
        {
          dauerFaktor: cfg.bemerkenswertDauerFaktor,
          distanzFaktor: cfg.bemerkenswertDistanzFaktor,
          tsbStarkErmuedet: cfg.tsbStarkErmuedet,
          langePauseTage: cfg.langePauseTage,
        },
      )
    : null;

  const modellNoetig = tageslage.some((d) => d.needsLlm);

  // ── DRITTE LAGE DER TAKT-UEBERWACHUNG ──────────────────────────────────────
  //
  // Braucht kein Cron-System, nur einen Seitenaufruf. Faellt der externe Dienst
  // aus UND schafft es der Watchdog nicht, die Meldung zuzustellen (etwa weil
  // kein Admin-Konto Telegram verknuepft hat), ist das hier die einzige Stelle,
  // an der es noch steht. Berechnet ausserhalb des Renderns, weil Date.now()
  // dort unrein ist.
  const taktPuls = await lesePuls("tick-extern");
  // Die Zahlen des letzten Laufs je Route — seit merkeLauf persistiert, vorher
  // standen sie nur im Antwortkoerper, den der Cron-Dienst wegwirft.
  const laeufe = await Promise.all(
    (["activity-check", "morning-briefing", "nutrition-check", "plan-review", "wochenplanung", "healthkit-compact"] as const).map(async (r) => ({
      route: r,
      puls: await lesePuls(`lauf-${r}` as never),
    })),
  );
  // Stravas Auslastung. Sie gehoert NEBEN die Lauf-Zahlen, weil beide zusammen
  // die Frage "vertraegt der Takt mehr Athleten?" beantworten und einzeln
  // nicht: die Lauf-Zahlen zeigen, ob WIR es zeitlich schaffen, diese Zeile
  // zeigt, ob STRAVA es zulaesst. Das Kontingent gilt fuer die ganze
  // Anwendung, nicht pro Athlet — es waechst also mit jedem Konto.
  const stravaKontingent = await lesePuls("kontingent-strava");
  // Die letzte "Passwort vergessen"-Anfrage. Das Formular antwortet aus
  // Prinzip immer dasselbe — hier steht, was tatsaechlich passiert ist.
  const resetAnfrage = await lesePuls("reset-anfrage");
  const recherche = await leseCacheUebersicht();
  // WELCHER COMMIT BEDIENT GERADE. Steht hier, weil es eine Frage gibt, die
  // sich ohne diese Angabe nicht beantworten laesst: darf eine Spalte schon
  // gedroppt werden? Beim Entfernen muss der Code ZUERST live sein — laeuft
  // beim Drop noch der alte, faellt jede Seite mit 42703 aus. Am 26.08. ist
  // genau das passiert und musste zurueckgerollt werden.
  const version = await lesePuls("version");
  // Dieselbe Rechnung wie die Warnzeile auf dem Dashboard (lib/adminUebersicht.ts).
  const taktLage = taktLageAus(alterMinuten(taktPuls), TAKT_GRENZE_MIN);

  // Was würde mit dieser eingehenden Nachricht passieren — Regel oder Modell?
  // Für den Test wird angenommen, der Coach hätte zuletzt nach dem Empfinden
  // gefragt; nur dann ist eine blanke Zahl überhaupt als RPE zu deuten.
  const schnell = nachricht
    ? schnellAntwort(nachricht, state, "Wie hat es sich angefühlt? Antworte mit einer Zahl von 1 bis 10.")
    : null;

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-9">
      <header className="rise rise-1 space-y-4">
        <p className="text-[12.5px] text-muted">
          <Link href="/admin" className="underline decoration-dotted underline-offset-4 hover:text-ink">
            ← Dashboard
          </Link>{" "}
          · Betrieb · nur für Admins
        </p>
        <h1 className="max-w-[28ch] font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:max-w-[36ch] sm:text-[40px]">
          <span className="text-brand underline decoration-dotted decoration-[color:var(--brand-line)] underline-offset-[6px]">Technik</span>
          <span className="text-muted">
            {" "}— was im Hintergrund entschieden wird, und wann überhaupt die KI gerufen wird. Alles auf dieser Seite
            ausser den Nachrichten selbst läuft ohne Modellaufruf.
          </span>
        </h1>
        {athleten.length > 1 && (
          <nav className="flex flex-wrap gap-2 pt-1" aria-label="Athlet">
            {athleten.map((a) => (
              <Link
                key={a.userId}
                href={`/admin/technik?u=${a.userId}`}
                aria-current={a.userId === gewaehlt.userId ? "page" : undefined}
                className={`inline-flex items-center rounded-full px-3.5 py-1.5 text-[13px] transition-transform duration-150 ease-out active:scale-[0.97] ${
                  a.userId === gewaehlt.userId
                    ? "border border-transparent bg-brand-tint font-semibold text-ink"
                    : "border border-hairline text-muted hover:border-rule hover:text-ink"
                }`}
              >
                {a.name}
                {rollenBeschriftung(a.role) ? ` ·  ${rollenBeschriftung(a.role)}` : ""}
              </Link>
            ))}
          </nav>
        )}
      </header>

      {taktLage && (
        <div
          className={
            taktLage.tot
              ? "border-l-2 border-rose-500 pl-3 text-[13.5px] leading-relaxed text-ink"
              : "border-l-2 border-emerald-500 pl-3 text-[13.5px] leading-relaxed text-ink"
          }
        >
          {taktLage.tot ? (
            <>
              <strong>⚠️ Der Hintergrund-Takt liefert nicht.</strong> {taktLage.text} Dadurch fallen Rückmeldung nach
              dem Training, geplante Erinnerungen, Alarme und der Uhr-Push aus. Der externe Cron-Dienst ist der
              wahrscheinlichste Grund — Gratis-Tarife schalten einen Job nach wiederholten Fehlschlägen selbst ab.
            </>
          ) : (
            <>
              <span className="text-emerald-700 dark:text-emerald-400">●</span> Hintergrund-Takt {taktLage.text}
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12.5px] text-muted">Alle Abschnitte sind zugeklappt — ein Klick auf die Kopfzeile öffnet einen.</p>
        <AlleAufklappen />
      </div>

      <div className="divide-y divide-hairline border-t border-hairline">
      <Karte
        titel="Hintergrund-Läufe"
        unter="Die Zahlen des jeweils LETZTEN Laufs. Werden Athleten vertagt, reicht ein Tick nicht mehr — dann ist Fan-out fällig, nicht vorher."
      >
        {/* Wie viele dieser Laeufe gleichzeitig moeglich waeren — das haengt
            allein an der Datenbank-Verbindung, und die war bisher nur durch
            Nachsehen in Vercels Umgebungsvariablen zu ermitteln. Jetzt sagt
            es die laufende Instanz selbst. */}
        {(() => {
          const v = verbindungsArt();
          const knapp = v.maxInvocations != null && v.maxInvocations < 20;
          return (
            <p className={`mb-3 text-[12.5px] ${tonKlasse(knapp ? "warn" : undefined)}`}>
              Datenbank: {v.host}:{v.port} ({v.art})
              {v.maxInvocations != null && (
                <> — erlaubt grob {v.maxInvocations} gleichzeitige Aufrufe bei 3 Verbindungen je Aufruf.</>
              )}
              {v.art === "session-pooler" && (
                <> Für Fan-out zu wenig: dafür bräuchte es den Transaction-Pooler (Port 6543).</>
              )}
            </p>
          );
        })()}
        {/* Die zweite Decke. Zeit ist nicht die einzige Grenze — Stravas
            Kontingent gilt fuer die GANZE Anwendung und waechst mit jedem
            Konto mit. Wer nur auf "vertagt=0" schaut, uebersieht sie. */}
        {(() => {
          // Dieselbe Funktion wie die Bremse im Verteiler (lib/fanout.ts).
          // Zwei Kopien derselben Regex waeren genau die Art Drift, bei der
          // die Anzeige gruen bleibt, waehrend die Bremse laengst greift.
          const prozent = kontingentProzent(stravaKontingent?.note);
          const ton = prozent == null ? undefined : prozent >= 80 ? "schlecht" : prozent >= 60 ? "warn" : undefined;
          return (
            <p className={`mb-3 text-[12.5px] ${tonKlasse(ton)}`}>
              Strava-Kontingent:{" "}
              {stravaKontingent?.note ? (
                <>
                  {stravaKontingent.note} — gemessen {alterText(alterInMinuten(stravaKontingent.at))}. Gilt für
                  die ganze Anwendung, nicht pro Athlet.
                </>
              ) : (
                <>noch nicht gemessen (es lief seit dem Deploy kein Strava-Abruf).</>
              )}
            </p>
          );
        })()}
        <p className="mb-3 text-[12.5px] text-muted">
          Live-Stand:{" "}
          {version?.note ? (
            <>
              <code>{version.note}</code> — gemeldet {alterText(alterInMinuten(version.at))}. Vor dem Entfernen
              einer Datenbank-Spalte muss hier der Commit stehen, der sie nicht mehr kennt.
            </>
          ) : (
            <>noch nicht gemeldet (seit dem Deploy lief kein Hintergrund-Lauf).</>
          )}
        </p>
        <ul className="space-y-1 text-[13.5px]">
          {laeufe.map(({ route, puls }) => {
            const alt = alterInMinuten(puls?.at);
            // Steht hier noch die STARTMARKE, ist das Ende nie angekommen —
            // Vercel hat die Function bei maxDuration hart beendet, und das
            // umgeht jedes catch und jedes finally.
            //
            // Frueher wurde das nur fuer activity-check erkannt, und zwar
            // indirekt ueber den Abstand zum Tick. Die drei anderen Routen
            // konnten gar nicht auffallen: ohne Startmarke sah ein Lauf, der
            // JEDES Mal abbricht, genauso aus wie eine Route, die es noch nie
            // gab. Genau so lag plan-review — es rollte nachweislich Plaene und
            // hatte trotzdem nie eine Zeile.
            //
            // Zwei Minuten Nachsicht, damit ein gerade laufender Tick nicht
            // als Abbruch gemeldet wird (maxDuration ist 60 Sekunden).
            const laeuftNoch = puls?.note?.startsWith("laeuft seit") ?? false;
            const abgeschnitten = laeuftNoch && alt != null && alt > 2;
            return (
              <li key={route} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium">{route}</span>
                {puls ? (
                  <>
                    <span className={tonKlasse(abgeschnitten ? "schlecht" : undefined)}>
                      {alterText(alt)}
                    </span>
                    <span className="text-[12.5px] text-muted">{puls.note ?? "ohne Zahlen"}</span>
                    {abgeschnitten && (
                      <span className="text-[12.5px] text-rose-600 dark:text-rose-400">
                        ⚠️ abgebrochen — der Lauf hat begonnen, aber nie sein Ende erreicht
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-[12.5px] text-muted">noch nie gestartet</span>
                )}
              </li>
            );
          })}
        </ul>
      </Karte>

      <Karte
        titel="Läuft es? — alle Athleten"
        unter="Eine Zeile pro Konto: bei wem klemmt gerade etwas. Für Details unten den Athleten oben auswählen; die Freischaltung steht auf dem Dashboard."
      >
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-[13.5px]">
            <thead>
              <tr className="border-b border-hairline text-left text-[12px] font-medium text-muted">
                <th className="py-2 pr-3 font-medium">Athlet</th>
                <th className="py-2 pr-3 font-medium">Morgennachricht</th>
                <th className="py-2 pr-3 font-medium">Hintergrund</th>
                <th className="py-2 font-medium">Quellen</th>
              </tr>
            </thead>
            <tbody>
              {ueberblick.map((a) => {
                // Das Briefing-Datum wird in der Zone des Athleten
                // geschrieben — gegen Zuercher Zeit verglichen zeigt die Zeile
                // bei abweichender Zone gelb "offen", obwohl die Nachricht
                // fuer SEINEN Tag laengst raus ist.
                const b = briefingLage({ aktiv: a.briefingAktiv, datum: a.briefingDatum, reserviertSeit: a.briefingReserviertSeit, lauf: a.letzterLauf }, todayIsoIn(a.zeitzone));
                // Probezeit (lib/probezeit.ts): die Lage rechnet immer, WIRKEN tut sie
                // nur mit COACH_PROBEZEIT_AKTIV=1 — deshalb steht der Schalterzustand
                // dabei, sonst liest man "abgelaufen" als Sperre.
                const pz = probezeitLage({
                  setupCompletedAt: a.setupCompletedAt,
                  registriertAm: a.registriertAm,
                  timezone: a.zeitzone,
                  freiBis: a.probezeitFreiBis,
                  freiDauerhaft: a.probezeitFreiDauerhaft,
                  bonusTage: a.probezeitBonusTage,
                  // Der Abo-Zustand aus Stripe (Kopie in athlete_profiles) — ein
                  // gueltiges Abo gewinnt vor Freischaltung und Probezeit.
                  abo: {
                    status: a.aboStatus,
                    bis: a.aboBis,
                    plan: a.aboPlan === "monat" || a.aboPlan === "jahr" ? a.aboPlan : null,
                    kuendigt: a.aboKuendigt,
                    pauseAb: a.aboPauseAb,
                    pauseBis: a.aboPauseBis,
                    subscriptionId: null,
                    customerId: null,
                  },
                });
                const l = laufLage(a);
                const q = quellenLage(a);
                return (
                  <tr key={a.userId} className="border-b border-hairline align-top last:border-0">
                    <td className="py-2 pr-3">
                      <Link href={`/admin/technik?u=${a.userId}`} className="hover:underline">
                        {a.name}
                      </Link>
                      {!a.eingerichtet && (
                        <div className="mt-0.5 text-[12.5px] text-amber-700 dark:text-amber-400">
                          {/* Der Trichter: ein Konto, das hier haengt, bekommt weder
                              Morgennachricht noch Plan — das ist kein Ausfall,
                              sondern ein Athlet, der die Einrichtung nicht zu Ende
                              gebracht hat. Die Zeile sagt, wo. */}
                          Einrichtung offen — {einrichtungsStand(a.setupSchritt)}
                        </div>
                      )}
                      {a.eingerichtet && (
                        <div className="mt-0.5 text-[12px] text-muted">
                          {probezeitText(pz)}
                          {probezeitAktiv() ? "" : " · Schalter aus, ohne Wirkung"}
                        </div>
                      )}
                      {/* Die Freischaltung setzt man seit dem 24.09.2026 auf dem Dashboard
                          (/admin, Zeile des Kontos) — eine Stelle, nicht zwei. */}
                      {a.planFehler && (
                        <div className="mt-0.5 text-[12.5px] text-rose-600 dark:text-rose-400">
                          {/* MIT Versuchsdatum: der Fehler betrifft einen
                              NEUAUFBAU — ein spaeterer (die Wochenplanung am
                              Sonntagabend) kann den Plan derweil laengst aktuell
                              halten. Ohne Datum war ein tagealter Fehler nicht von
                              einem akuten zu unterscheiden und die Zeile las sich
                              als "die Planung geht nicht". */}
                          Plan-Neuaufbau{a.planVersuchAm ? ` (Versuch ${a.planVersuchAm.slice(5, 10).split("-").reverse().join(".")}.)` : ""}: {a.planFehler.slice(0, 60)}
                        </div>
                      )}
                    </td>
                    <td className={`py-2 pr-3 text-[12.5px] ${tonKlasse(b.ton)}`}>{b.text}</td>
                    <td className={`py-2 pr-3 text-[12.5px] ${tonKlasse(l.ton)}`}>{l.text}</td>
                    <td className={`py-2 text-[12.5px] ${tonKlasse(q.ton)}`}>{q.text}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Karte>

      <Karte
        titel="Kraft je Woche — alle Athleten"
        unter={
          kraftJeWoche
            ? (() => {
                const z = wochenOhneKraft(kraftJeWoche);
                return `Kraftlose Wochen im Plan ab heute: ${z.ohne} von ${z.ausgeplant} ausgeplanten (nur Konten mit Kraft-Untergrenze). Gezaehlt wird der PLAN je Kalenderwoche Montag bis Sonntag, nicht die Aufzeichnung — die Kennzahl der Planerstellung, sie soll gegen null gehen.`;
              })()
            : "Die Rechnung ist ausgefallen — siehe die Server-Logs."
        }
      >
        {kraftJeWoche ? (
          <div className="-mx-1 overflow-x-auto">
            <table className="w-full min-w-[30rem] text-[13.5px]">
              <thead>
                <tr className="border-b border-hairline text-left text-[12px] font-medium text-muted">
                  <th className="py-2 pr-3 font-medium">Athlet</th>
                  <th className="py-2 pr-3 font-medium">Sportart</th>
                  <th className="py-2 font-medium">Krafttage je Woche (Montag)</th>
                </tr>
              </thead>
              <tbody>
                {kraftJeWoche.map((k) => (
                  <tr key={k.userId} className="border-b border-hairline align-top last:border-0">
                    <td className="py-2 pr-3">
                      <Link href={`/admin/technik?u=${k.userId}`} className="hover:underline">
                        {athleten.find((a) => a.userId === k.userId)?.name ?? k.userId.slice(0, 8)}
                      </Link>
                    </td>
                    <td className="py-2 pr-3 text-[12.5px] text-muted">{k.sport ?? "—"}{k.verlangt ? "" : " · keine Untergrenze"}</td>
                    <td className="tnum py-2 text-[12.5px]">
                      {k.wochen.map((w, i) => {
                        const ohne = k.verlangt && !w.vergangen && w.kraft === 0;
                        const offen = !w.vergangen && w.tage < 7;
                        return (
                          <span key={w.montag} className={ohne ? (offen ? "text-amber-700 dark:text-amber-400" : "text-rose-600 dark:text-rose-400") : "text-ink"}>
                            {i > 0 ? " · " : ""}
                            {w.montag.slice(8, 10)}.{w.montag.slice(5, 7)}.: {w.kraft}
                            {offen ? " (offen)" : ""}
                            {w.vergangen ? " (vorbei)" : ""}
                          </span>
                        );
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Karte>

      <Karte
        titel="Uhr-Schritte — alle Athleten"
        unter="Woher die Schritte auf der Uhr kommen, letzte 30 Tage und was schon geplant ist. Aus dem Code heisst: gelesen aus dem Text der Einheit, ohne KI. Nur was er nicht vollständig versteht, baut noch das Modell."
      >
        {uhrSchritte ? (
          <>
            <Zeile k="Aus dem Code" v={`${uhrSchritte.code}`} />
            <Zeile k="Vom Modell" v={`${uhrSchritte.modell}`} />
            <Zeile k="Vom Modell, vereinfacht als ein Block" v={`${uhrSchritte.vereinfacht}`} />
            <Zeile k="Ohne Angabe (vor der Umstellung gebaut)" v={`${uhrSchritte.ohneAngabe}`} />
            {uhrSchritte.vomModell.length > 0 ? (
              <ul className="mt-2 space-y-1 text-[12.5px] text-muted">
                {uhrSchritte.vomModell.map((z, i) => (
                  <li key={i}>
                    {z.date.slice(8, 10)}.{z.date.slice(5, 7)}. {z.title}: {z.grund}
                  </li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="text-[13px] text-muted">Die Rechnung ist ausgefallen — siehe die Server-Logs.</p>
        )}
      </Karte>

      <Karte
        id="messgroessen"
        offen={messwerte === "1"}
        titel="Messgrössen — Gespräch und Glaubwürdigkeit"
        unter="Je Kalenderwoche Montag bis Sonntag, alle Athleten zusammen. Gezählt wird, was hinausging, mit denselben Regeln, mit denen der Coach vor dem Senden prüft: was sie nicht erkennen, fehlt auch hier."
      >
        {messStand ? (
          <Messgroessen stand={messStand} namen={new Map(athleten.map((a) => [a.userId, a.name]))} />
        ) : messwerte === "1" ? (
          <p className="text-[13px] text-muted">Die Rechnung ist ausgefallen — siehe die Server-Logs.</p>
        ) : (
          <p className="text-[13px]">
            <Link
              href={{ pathname: "/admin/technik", query: { ...(u ? { u } : {}), messwerte: "1" }, hash: "messgroessen" }}
              className="text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink"
            >
              Jetzt rechnen
            </Link>
            <span className="text-muted"> — liest acht Wochen Nachrichten, das dauert ein paar Sekunden.</span>
          </p>
        )}
      </Karte>

      <Karte
        id="betriebswerte"
        offen={Boolean(messwerte === "betrieb" || avon || abis || awer || bvon || bbis || bwer)}
        titel="Messgrössen — Plan, Kosten, Betrieb"
        unter="Je Kalenderwoche Montag bis Sonntag, alle Konten zusammen, ohne Namen. Dazu der Vergleich zweier Zeiträume oder Gruppen und die Modellkosten je Konto und Aufruf-Art. Ein Strich heisst: für diese Woche nicht gemessen."
      >
        {betrieb ? (
          <Betriebswerte stand={betrieb} u={u} />
        ) : messwerte === "betrieb" ? (
          <p className="text-[13px] text-muted">Die Rechnung ist ausgefallen — siehe die Server-Logs.</p>
        ) : (
          <p className="text-[13px]">
            <Link
              href={{ pathname: "/admin/technik", query: { ...(u ? { u } : {}), messwerte: "betrieb" }, hash: "betriebswerte" }}
              className="text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink"
            >
              Jetzt rechnen
            </Link>
            <span className="text-muted"> — liest acht Wochen, das dauert ein paar Sekunden.</span>
          </p>
        )}
      </Karte>

      <Karte titel="Data Engine" unter="Der Tresor-Zustand, aus dem alle Entscheidungen entstehen. Reine Datenbank und Rechnung, 0 Tokens.">
        <Zeile k="Aktivitäten (zusammengeführt)" v={`${state.activities.length}`} />
        <Zeile k="davon mit Puls / mit Pace" v={`${state.activities.filter((a) => a.avgHr != null).length} / ${state.activities.filter((a) => a.avgPaceMinPerKm != null).length}`} />
        <Zeile k="Gesundheitstage" v={`${state.healthDays.length}`} />
        <Zeile k="Fitness / Ermüdung / Form" v={state.load ? `${state.load.ctl} / ${state.load.atl} / ${state.load.tsb}` : "—"} />
        <Zeile k="Load Ratio (ACWR)" v={state.acwr != null ? String(state.acwr) : "—"} />
        <Zeile
          k="Erholung (eigener Wert)"
          v={
            state.readiness.hasData
              ? `${state.readiness.score}/100 (${state.readiness.label}) aus ${state.readiness.signale} von 4 Signalen`
              : "keine Daten"
          }
        />
        {/*
          Die Ruhepuls-METHODE ist die Diagnose, die bei "Readiness 7" gefehlt
          hat: standen Garmins eigener Wert und unsere Naeherung nebeneinander,
          verglich die Z-Wert-Rechnung zwei verschiedene Groessen. Und wenn der
          Vergleich deshalb ganz ausfaellt, ist das von aussen unsichtbar — der
          Score sieht dann nur harmloser aus. Diese Zeile macht beides sichtbar,
          bevor jemand die Zahl fuer bare Muenze nimmt.
        */}
        <Zeile k="Ruhepuls-Methoden" v={rhrMethodenText(state.healthDays)} />
        <Zeile k="Plan-Einträge (genau / Vorschau)" v={`${state.plan.length} / ${state.roughPlan.length}`} />
        <Zeile k="Gedächtnis-Einträge" v={`${state.memory.length}`} />
        <Zeile k="Mahlzeiten heute" v={`${state.mealsToday.length}`} />
      </Karte>

      <Karte titel="Decision Engine" unter="Regeln entscheiden. Nur wo Modell steht, wird die KI gerufen — sonst kostet es nichts.">
        <div
          className={`mb-3 border-l-2 pl-3 text-[13.5px] leading-relaxed text-ink ${
            modellNoetig
              ? "border-amber-500"
              : "border-brand"
          }`}
        >
          {modellNoetig ? "Heute wäre ein Modellaufruf gerechtfertigt." : "Heute kein Modellaufruf nötig — alles im Rahmen."}
        </div>
        {tageslage.map((d) => (
          <div key={d.kind} className="border-b border-hairline py-2 last:border-0">
            <div className="flex items-center justify-between text-[13.5px]">
              <span className="font-medium">{d.kind}</span>
              <span className={d.needsLlm ? "text-amber-700 dark:text-amber-400" : "text-muted"}>
                {d.needsLlm ? "Modell" : "Regel"}
              </span>
            </div>
            {d.fakten.map((f, i) => (
              <p key={i} className="mt-1 text-[12.5px] text-muted">
                {f}
              </p>
            ))}
            {d.message && (
              <p className="mt-1 text-[12.5px] italic text-muted">
                Fertige Nachricht: &bdquo;{d.message}&ldquo;
              </p>
            )}
          </div>
        ))}
        {trainingsUrteil && (
          <div className="mt-3 border-t border-hairline pt-3">
            <p className="text-[12.5px] text-muted">Letzte Einheit ({letzte?.title}) würde auslösen:</p>
            <p className="mt-1 text-[13.5px]">
              <span className="font-medium">{trainingsUrteil.kind}</span> —{" "}
              {trainingsUrteil.needsLlm ? "Modellaufruf" : "Regel-Nachricht ohne Tokens"}
            </p>
            {trainingsUrteil.message && (
              <p className="mt-1 text-[12.5px] italic text-muted">&bdquo;{trainingsUrteil.message}&ldquo;</p>
            )}
          </div>
        )}
      </Karte>

      <Karte
        titel="Auffälligkeiten heute"
        unter="Gerechnet gegen die eigene Norm der letzten 60 Tage. Nur ein Alarm rechtfertigt eine ungefragte Nachricht — ein Hinweis wird nur mitgeführt."
      >
        {state.alerts.length === 0 ? (
          <p className="text-[13.5px] text-muted">
            Nichts ausserhalb der Norm{state.healthDays.length < 8 ? " (noch zu wenig Vergleichstage)" : ""}.
          </p>
        ) : (
          state.alerts.map((a) => (
            <div key={a.key} className="border-b border-hairline py-2 text-[13.5px] last:border-0">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{a.titel}</span>
                <span className={a.level === "alarm" ? "text-rose-600 dark:text-rose-400" : "text-amber-700 dark:text-amber-400"}>
                  {a.level === "alarm" ? "Alarm" : "Hinweis"}
                </span>
              </div>
              <p className="mt-0.5 text-[12.5px] text-muted">{a.detail}</p>
            </div>
          ))
        )}
        <p className="mt-3 text-[12.5px] text-muted">
          Überlastung: <span className="font-medium">{state.overload.level}</span>
          {state.overload.activeCount > 0 ? ` · ${state.overload.activeCount} Signal(e)` : ""} · Verletzungsrisiko{" "}
          {state.injuryRisk.score}/100 ({state.injuryRisk.label})
        </p>
      </Karte>

      <Karte titel="Aufwach-Erkennung" unter="Verhindert Nachrichten mitten in der Nacht und über halb geschriebene Schlafwerte.">
        <Zeile k="Darf jetzt senden?" v={wake.bereit ? "ja" : "nein"} ton={wake.bereit ? "gut" : "warn"} />
        <Zeile k="Begründung" v={wake.grund} />
        <Zeile k="Wunschzeit" v={state.profile.morningBriefingTime || "keine"} />
        <Zeile k="Spätestens" v={state.profile.morningBriefingLatest ?? `Vorgabe (${STARTWERTE.morgenbericht.spaetestens})`} />
        <Zeile k="Stand der Nacht" v={NACHT_TEXT[wake.nacht]} />
        <Zeile k="Beobachteter Schlafwert" v={state.profile.wakeState ? `${state.profile.wakeState.sleepHours ?? "—"} h (${state.profile.wakeState.date})` : "noch keiner"} />
        {/* Welches Gerät den Schlaf von heute geliefert hat: bei mehreren
            verbundenen Quellen kann das ein anderes sein als das führende,
            und genau daran hängt, ob der Athlet als "wach" gilt. */}
        <Zeile
          k="Schlaf von heute aus"
          v={heutigerTag?.quellen.sleepHours ?? "keine Zeile"}
        />
      </Karte>

      <Karte
        titel="Morgennachricht — Vorschau über den Tag"
        unter="Der echte Cron-Takt (alle 10 Min) durch die echte Prüfung, mit den echten Werten dieses Athleten. Beantwortet jetzt, was sonst erst morgen früh sichtbar wäre — auch für den Fall, dass die Schlafdaten später eintreffen."
      >
        {vorschau.map((v) => (
          <Zeile
            key={v.ankunft}
            k={`Schlafdaten ${v.ankunft}`}
            v={v.spanne === "GAR NICHT" ? v.spanne : `${v.spanne}${v.vollstaendig ? "" : " (ohne Schlafzahlen)"}`}
            ton={v.spanne === "GAR NICHT" ? "schlecht" : v.vollstaendig ? "gut" : "warn"}
          />
        ))}
        <p className="mt-3 text-[12.5px] text-muted">
          Die Spanne ist das Fenster, in dem ein Tick die Nachricht auslöst — nicht die Dauer. Gesendet wird beim
          ersten Tick darin, danach sperrt das Tagesdatum. &bdquo;Ohne Schlafzahlen&ldquo; heisst: die Notbremse
          greift, weil bis kurz vor Fensterende nichts Vollständiges vorlag.
        </p>
      </Karte>

      <Karte titel="Gedächtnis im Gespräch" unter="Was bei jeder Nachricht dabei ist, und was zu einer Frage dazukommt. Ziel: zusammen unter 5'000 Zeichen, ohne ein frisch hochgeladenes Dokument." offen={!!frage}>
        <form method="get" className="mb-3 flex gap-2">
          <input type="hidden" name="u" value={gewaehlt.userId} />
          <input
            name="frage"
            defaultValue={frage ?? ""}
            placeholder="Testfrage, z.B. mein Knie zwickt beim Laufen"
            className="feld-klein flex-1"
          />
          <button type="submit" className="knopf-zweit-klein">
            Auswahl prüfen
          </button>
        </form>
        <Zeile k="Immer dabei" v={`${memory.ausgewaehlt} von ${memory.gesamt}, ${memory.text.length} Zeichen`} />
        <Zeile k="Zur Testfrage dazu" v={frage ? `${memoryZurFrage.length} Zeichen` : "keine Frage"} />
        <Zeile k="Gilt nicht mehr (zu Ende, zu alt)" v={`${memory.abgelaufen}`} />
        <Zeile k="Als Wiederholung weggelassen" v={`${memory.entdoppelt}`} />
        <Zeile k="Alles zusammen wären" v={`${state.memory.reduce((s, m) => s + m.content.length, 0)} Zeichen`} />
        <details className="mt-2">
          <summary className="cursor-pointer text-[12.5px] text-brand">Ausgewählte Einträge ansehen</summary>
          <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-[10px] bg-surface-2 p-3 font-[family-name:var(--font-mono)] text-[12px] leading-relaxed text-ink">
            {memory.text}
            {memoryZurFrage ? `\n\nZur Frage dazu:\n${memoryZurFrage}` : ""}
          </pre>
        </details>
      </Karte>

      <Karte
        offen={!!nachricht}
        titel="Schnellantwort ohne KI"
        unter="Eingehende Nachrichten, die eindeutig aus Daten folgen, beantwortet der Coach ohne Modellaufruf. Für diesen Test wird angenommen, dass er zuletzt nach dem Empfinden gefragt hat."
      >
        <form method="get" className="mb-3 flex gap-2">
          <input type="hidden" name="u" value={gewaehlt.userId} />
          {frage && <input type="hidden" name="frage" value={frage} />}
          <input
            name="nachricht"
            defaultValue={nachricht ?? ""}
            placeholder="z.B. ok, danke, /status oder 7"
            className="feld-klein flex-1"
          />
          <button type="submit" className="knopf-zweit-klein">
            Prüfen
          </button>
        </form>
        {nachricht ? (
          schnell ? (
            <>
              <Zeile k="Ohne Modell beantwortbar" v={`ja (${schnell.art})`} ton="gut" />
              <pre className="mt-2 whitespace-pre-wrap rounded-[10px] bg-surface-2 p-3 text-[12.5px] leading-relaxed text-ink">{schnell.text}</pre>
              {schnell.rpe && (
                <p className="mt-1 text-[12.5px] text-muted">
                  Würde ausserdem RPE {schnell.rpe.wert} auf der Einheit {schnell.rpe.activityId.slice(0, 8)}… speichern.
                </p>
              )}
            </>
          ) : (
            <Zeile k="Ohne Modell beantwortbar" v="nein — geht an das Modell" ton="warn" />
          )
        ) : (
          <p className="text-[13.5px] text-muted">
            Greift bei: Quittungen (ok, danke, 👍), /plan, /status, /hilfe und einer blanken Zahl als Antwort auf die
            Frage nach dem Empfinden.
          </p>
        )}
      </Karte>

      <Karte titel="Ungefragt verschickt" unter="Jede Zeile ist eine reservierte Nachricht. Doppelte sind dadurch ausgeschlossen.">
        {benachrichtigungen.length === 0 ? (
          <p className="text-[13.5px] text-muted">Noch nichts verschickt.</p>
        ) : (
          benachrichtigungen.map((n) => (
            <Zeile
              key={n.id}
              k={`${n.kind} · ${n.dedupKey}`}
              v={new Date(n.createdAt).toLocaleString("de-CH", { timeZone: "Europe/Zurich" })}
            />
          ))
        )}
      </Karte>

      {/* Garmins eigene Werte — und vor allem, welche Abfragen geklappt haben.
          Die Diagnose-Felder des Schnappschusses waren bisher nirgends
          sichtbar; ein Geraet ohne Hill Score sah damit genauso aus wie ein
          kaputtes Feld-Mapping. */}
      <Karte titel="Garmin-Kennzahlen" unter="Direkt von der Uhr gemessen — getrennt von unserer eigenen Rechnung.">
        {!garminSnap ? (
          <p className="text-[13.5px] text-muted">Kein Garmin-Schnappschuss vorhanden (nicht verbunden oder noch nie synchronisiert).</p>
        ) : (
          <>
            <Zeile k="Stand" v={garminSnap.date} ton={garminSnap.date === heuteLokal ? "gut" : "warn"} />
            <Zeile k="Trainingsstatus" v={garminSnap.trainingStatus ?? "—"} />
            <Zeile k="VO2max Lauf / Rad" v={`${garminSnap.vo2maxRunning ?? "—"} / ${garminSnap.vo2maxCycling ?? "—"}`} />
            <Zeile k="Fitnessalter" v={garminSnap.fitnessAge != null ? String(garminSnap.fitnessAge) : "—"} />
            <Zeile
              k="Training Readiness"
              v={garminSnap.readinessScore != null ? `${garminSnap.readinessScore}/100 (${garminSnap.readinessLevel ?? "?"})` : "—"}
            />
            <Zeile k="Akute Last / Verhältnis" v={`${garminSnap.acuteLoad ?? "—"} / ${garminSnap.loadRatio ?? "—"}`} />
            <Zeile k="Ruhepuls (Garmin selbst)" v={garminSnap.restingHr != null ? `${garminSnap.restingHr} bpm` : "—"} />
            <Zeile
              k="Schwellen (LTHR / Pace / FTP)"
              v={`${garminSnap.lactateThresholdHr ?? "—"} / ${garminSnap.lactateThresholdPace ?? "—"} / ${garminSnap.ftpWatts ?? "—"}`}
            />
            <Zeile k="Gewicht" v={garminSnap.weightKg != null ? `${garminSnap.weightKg} kg` : "—"} />
            {/* NUR hier, nicht im Coach-Kontext und nicht auf /analytics: der
                Endpunkt ist undokumentiert, die Feldnamen sind geraten und die
                Einheit damit unbelegt. Deshalb stehen die tatsächlichen
                Schlüssel der Antwort daneben — daraus lässt sich der richtige
                Feldname belegen, statt ihn zu raten. Danach darf die Zeile
                zurück in die Anzeige. */}
            <Zeile
              k="Belastungsverträglichkeit (unbelegt)"
              v={
                garminSnap.runningToleranceKm != null || garminSnap.runningToleranceAktuellKm != null
                  ? `${garminSnap.runningToleranceAktuellKm ?? "?"} von ${garminSnap.runningToleranceKm ?? "?"} (Einheit unbestätigt)`
                  : "—"
              }
            />
            <Zeile
              k="↳ Rohschlüssel der Antwort"
              v={garminSnap.runningToleranceRoh ?? "—"}
            />
            {/* Die Rohwerte der Bestenliste: typeId, Sportart und Wert
                nebeneinander. Genau daraus lässt sich belegen, welche typeId
                eine ZEIT, eine DISTANZ oder eine LEISTUNG bezeichnet — solange
                das offen ist, führt der Snapshot jeden Rekord als "Einheit
                unbestätigt". Steht bewusst hier und nicht in der ohneWert-Liste:
                die schlägt nur an, wenn gar nichts gelesen wurde. */}
            <Zeile
              k="Bestleistungen roh (typeId=Wert)"
              v={garminSnap.bestleistungenRoh ?? "—"}
            />
            <Zeile
              k="Trinkmenge"
              v={garminSnap.hydrationMl != null ? `${Math.round(garminSnap.hydrationMl)} von ${garminSnap.hydrationZielMl != null ? Math.round(garminSnap.hydrationZielMl) : "?"} ml` : "—"}
            />
            <Zeile k="Abfragen mit Wert" v={`${garminSnap.erfolgreich.length}: ${garminSnap.erfolgreich.join(", ") || "keine"}`} />
            {/* Leer heisst: Garmin hat geantwortet, rechnet diese Kennzahl fuer
                dieses Geraet aber nicht — normal, kein Fehler. Vorher zaehlte
                das faelschlich als Erfolg (`[]` ist in JS truthy). */}
            <Zeile
              k="Abfragen ohne Daten"
              v={(garminSnap.leer ?? []).length ? (garminSnap.leer ?? []).join(", ") : "keine"}
            />
            {/* Das hier ist der Fall, der uns interessiert: Antwort mit Inhalt,
                aber kein Feld lesbar — also treffen unsere Feldnamen nicht.
                Die Schluessel daneben sagen, wie das Feld richtig heisst. */}
            <Zeile
              k="Antwort da, Feld nicht lesbar"
              v={(garminSnap.ohneWert ?? []).length ? (garminSnap.ohneWert ?? []).join(" | ") : "keine"}
              ton={(garminSnap.ohneWert ?? []).length ? "schlecht" : "gut"}
            />
            <Zeile
              k="Abfragen fehlgeschlagen"
              v={garminSnap.fehlgeschlagen.length ? garminSnap.fehlgeschlagen.join(" | ") : "keine"}
              ton={garminSnap.fehlgeschlagen.length ? "schlecht" : "gut"}
            />
            {/* Das einmalige Nachladen der Wettkampfprognose (Jahres-Endpunkt).
                "leer" ist bei aelteren Uhren normal: sie rechnen die Prognose
                nur auf der Uhr, Garmin Connect hat keine. "unlesbar" nennt
                die Form der Antwort, damit der Feldname belegt werden kann. */}
            <Zeile
              k="Prognose-Verlauf nachgeladen"
              v={
                prognoseStand
                  ? `${prognoseStand.ergebnis}${prognoseStand.tage != null ? ` (${prognoseStand.tage} Tage)` : ""} am ${zonenTeile(Date.parse(prognoseStand.am), athletenZone).iso}${prognoseStand.hattePrognose != null ? ` · Schnappschuss hatte ${prognoseStand.hattePrognose ? "eine" : "keine"} Prognose` : ""}${prognoseStand.form ? ` — ${prognoseStand.form}` : ""}${prognoseStand.fehler ? ` — ${prognoseStand.fehler}` : ""}`
                  : "noch nie versucht"
              }
              ton={prognoseStand?.ergebnis === "ok" ? "gut" : prognoseStand?.ergebnis === "leer" || !prognoseStand ? undefined : "schlecht"}
            />

            {/* Der Wochenblock laeuft in einem eigenen Takt (hoechstens einmal
                pro Tag) und hat deshalb eine EIGENE Diagnose. Ohne sie waere
                nicht unterscheidbar, ob z.B. die Schuhliste leer ist, weil der
                Athlet keine Ausruestung gepflegt hat, oder weil der Abruf
                fehlschlaegt. */}
            {garminSnap.wochenblock ? (
              <>
                <Zeile
                  k="Wochenblock geholt"
                  v={new Date(garminSnap.wochenblock.geholtAm).toLocaleString("de-CH")}
                />
                <Zeile
                  k="Schuhe / Geräte / Kalender"
                  v={`${garminSnap.wochenblock.schuhe.length} / ${garminSnap.wochenblock.geraete.length} / ${garminSnap.wochenblock.geplanteWorkouts.length}`}
                />
                <Zeile
                  k="Gewichtstrend / Schritte / Stress-Wochen"
                  v={`${garminSnap.wochenblock.gewichtsTrend.length} / ${garminSnap.wochenblock.schritte.length} / ${garminSnap.wochenblock.stressWochen.length} Datenpunkte`}
                />
                <Zeile
                  k="Garmin-Pläne / Ziele / Workouts"
                  v={`${garminSnap.wochenblock.plaene.length} / ${garminSnap.wochenblock.ziele.length} / ${garminSnap.wochenblock.workoutBestand.length}`}
                />
                <Zeile
                  k="Wochenblock fehlgeschlagen"
                  v={garminSnap.wochenblock.fehlgeschlagen.length ? garminSnap.wochenblock.fehlgeschlagen.join(" | ") : "keine"}
                  ton={garminSnap.wochenblock.fehlgeschlagen.length ? "schlecht" : "gut"}
                />
              </>
            ) : (
              <Zeile k="Wochenblock" v="noch nie geholt" ton="warn" />
            )}
          </>
        )}
      </Karte>

      {/* Alles, was Garmins Schnittstelle hergibt — nicht nur das, was wir
          bisher holen. Bis hierher liess sich nicht unterscheiden, ob ein Feld
          leer ist, weil Garmin nichts hat, oder weil wir an der falschen Stelle
          suchen. Hier steht beides nebeneinander: was der Wert bedeutet, ob wir
          ihn schon nutzen, und auf Klick die rohe Antwort von Garmin. */}
      <Karte
        titel="Garmin-Katalog"
        unter="Alle bekannten Abfragen mit Bedeutung und Status. Ein Abruf pro Klick — jeder geht live an Garmin."
      >
        <GarminKatalog katalog={GARMIN_KATALOG} userId={gewaehlt.userId} />
      </Karte>

      {/* Was EINE Athletennachricht tatsächlich ausgelöst hat. Ohne diese
          Karte war nur in der Anthropic-Console sichtbar, dass eine Frage
          mehrere Aufrufe erzeugt — und nicht, welcher davon woher kam. */}
      {/* Der wichtigste Diagnose-Block: warum kam (k)eine ungefragte Nachricht.
          Vorher stand die Antwort nur fluechtig im Speicher und war nach dem
          Lauf weg — ein Ausfall der Morgennachricht liess sich nur durch einen
          Widerspruch in zwei Tabellen erkennen, und das erst, wenn sich der
          Athlet beschwerte. */}
      <Karte
        titel="Letzter Hintergrund-Lauf"
        unter="Was die automatische Pruefung zuletzt getan hat — und wenn nichts, warum nicht."
      >
        {!letzterLauf ? (
          <p className="text-[13.5px] text-muted">
            Noch kein Lauf protokolliert. Erscheint, sobald der Hintergrund-Cron oder ein Seitenaufruf die
            Pruefung ausgeloest hat.
          </p>
        ) : (
          (() => {
            const l = letzterLauf;
            const alterMin = laufAlterMin ?? 0;
            return (
              <>
                <Zeile
                  k="Zeitpunkt"
                  v={`${new Date(l.at).toLocaleString("de-CH", { timeZone: "Europe/Zurich" })} (vor ${alterMin} Min)`}
                  ton={alterMin <= 30 ? "gut" : alterMin <= 120 ? "warn" : "schlecht"}
                />
                <Zeile
                  k="Morgennachricht"
                  v={l.briefing}
                  ton={l.briefing === "gesendet" || l.briefing === "schon-gesendet" ? "gut" : l.briefing === "fehler" ? "schlecht" : "warn"}
                />
                {l.briefingGrund && <Zeile k="→ Grund" v={l.briefingGrund} />}
                <Zeile
                  k="Gesundheits-Alarm"
                  v={l.alarm}
                  ton={l.alarm === "gesendet" || l.alarm === "kein-alarm" ? "gut" : "warn"}
                />
                <Zeile
                  k="Ernaehrungs-Hinweis"
                  v={l.ernaehrung}
                  ton={l.ernaehrung === "gesendet" || l.ernaehrung === "schon-gesendet" ? "gut" : "warn"}
                />
                {l.ernaehrungGrund && <Zeile k="→ Grund" v={l.ernaehrungGrund} />}
                {/* Nur gesetzt, wenn die Nacht ausschliesslich ueber die
                    Sync-App kommt und noch fehlt (lib/syncAnstoss.ts):
                    "wartet" nennt, woran es haengt (oft: kein Wach-Beleg). */}
                {l.syncAnstoss && (
                  <Zeile
                    k="Sync-Anstoss"
                    v={l.syncAnstoss}
                    ton={/^(gesendet|schon-gesendet)/.test(l.syncAnstoss) ? "gut" : /^fehler/.test(l.syncAnstoss) ? "schlecht" : "warn"}
                  />
                )}
                {/* Nur am Geburtstag des Athleten gesetzt (lib/geburtstagsgruss.ts).
                    "wartet" nennt die Uhrzeit, ab der er kommt, und woran
                    das Aufstehen erkannt wurde. */}
                {l.geburtstag && (
                  <Zeile
                    k="Geburtstagsgruss"
                    v={l.geburtstag}
                    ton={/^(gesendet|schon-gesendet|entfaellt)/.test(l.geburtstag) ? "gut" : /^(fehler|verpasst)/.test(l.geburtstag) ? "schlecht" : "warn"}
                  />
                )}
                {/* Die taegliche Musteranalyse der rohen 60-Tage-Serie
                    (lib/zweitmeinung.ts). "erstellt"/"schon-da" ist der
                    Normalfall; ein dauerhaftes "fehler" oder "budget" heisst,
                    der Coach arbeitet ohne die Analyse — sichtbar statt still. */}
                {l.zweitmeinung && (
                  <Zeile
                    k="KI-Zweitmeinung"
                    v={l.zweitmeinung}
                    ton={l.zweitmeinung.startsWith("erstellt") || l.zweitmeinung.startsWith("schon-da") ? "gut" : "warn"}
                  />
                )}
                {/* Die Mails zum Ende des freien Zugangs stehen NICHT hier:
                    sie laufen als eigener Durchgang im Cron, nicht im
                    Athleten-Lauf (lib/probezeitMail.ts). Sichtbar sind sie in
                    der Karte "Ungefragt verschickt" als probezeit-warnung
                    bzw. probezeit-ende, dieselben Anlaesse im Messenger
                    (lib/probezeitNachricht.ts) mit "-nachricht" dahinter. */}
                <Zeile k="Nachhol-Sync gelaufen" v={l.synced ? "ja" : "nein (war aktuell genug)"} />
                {/* Token-Verbrauch je proaktivem Pfad. WOZU: bis hierher war
                    "diese Pfade lesen nie aus dem Cache" eine RECHNUNG, keine
                    Messung — und genau darauf beruht die Entscheidung, den
                    Athletenkontext dort ohne cache_control zu schicken.
                    Erwartung: bei Morgengruss/Alarm/Ernaehrung steht "kein
                    Cache" (ein Aufruf pro Lauf, naechster erst am naechsten
                    Tag). Beim Post-Workout MUSS ein Cache-Anteil erscheinen —
                    dort laeuft eine Schleife, und nur deshalb behaelt er
                    seinen Breakpoint. Steht dort dauerhaft 0 %, ist auch
                    dieser Breakpoint verlorenes Geld. */}
                {l.tokens &&
                  Object.entries(l.tokens).map(([pfad, t]) => {
                    const gesamt = t.ein + t.cacheGelesen + t.cacheGeschrieben;
                    const anteil = gesamt > 0 ? Math.round((t.cacheGelesen / gesamt) * 100) : 0;
                    return (
                      <Zeile
                        key={pfad}
                        k={`Tokens ${pfad}`}
                        v={`${gesamt} rein / ${t.aus} raus · ${
                          t.cacheGelesen > 0 ? `${anteil} % aus dem Cache` : "kein Cache"
                        }${t.cacheGeschrieben > 0 ? ` · ${t.cacheGeschrieben} geschrieben` : ""}`}
                        ton={pfad === "post-workout" ? (t.cacheGelesen > 0 ? "gut" : "warn") : undefined}
                      />
                    );
                  })}
              </>
            );
          })()
        )}
      </Karte>

      {/* Der HealthKit-Tresor der iOS-Sync-App (AUFTRAG-IOS-SYNC-APP.md).
          Drei Fragen, die sonst nur eine Datenbank-Abfrage beantwortet:
          Liefert die App noch? Wie gross ist der Tresor? Welche Typen sieht
          sie NIE — also wo fehlt vermutlich die Leseberechtigung? */}
      <Karte
        titel="Sync-App (HealthKit-Tresor)"
        unter="Was die iOS-App zuletzt geliefert hat, wie viel im Tresor liegt und welche Typen nie ankommen."
      >
        {/* Schreibgeschuetzt: die Adresse, an die jede Apple-Health-Automation
            dieses Athleten schicken muss — ohne Token (nur sein Hash ist
            gespeichert) und ohne etwas zu rotieren. Zum Reparieren einer
            haengenden Automation reicht das; ein neues Token erzeugt nur der
            Athlet selbst auf /verbindungen. */}
        <p className="mb-3 text-[12.5px] text-muted">
          Ingest-Adresse (ohne Token, rotiert nichts):{" "}
          <span className="font-[family-name:var(--font-mono)] [overflow-wrap:anywhere]">{appleHealthAdresse.ingestUrl}</span>
        </p>
        {!syncApp && (!tresor || tresor.zeilen === 0) ? (
          <p className="text-[13.5px] text-muted">Noch nichts von der Sync-App — sie ist fuer dieses Konto nicht gekoppelt oder hat noch nie geliefert.</p>
        ) : (
          <>
            {syncApp && syncAlterMin != null && (
              <>
                <Zeile
                  k="Letzter Lauf"
                  v={`${new Date(syncApp.letzterLauf.at).toLocaleString("de-CH", { timeZone: "Europe/Zurich" })} (vor ${syncAlterMin} Min, ${syncApp.letzterLauf.trigger})`}
                  ton={syncAlterMin <= 360 ? "gut" : syncAlterMin <= 1440 ? "warn" : "schlecht"}
                />
                <Zeile
                  k="Letzter Batch"
                  v={`${syncApp.letzterLauf.samples} Werte · ${syncApp.letzterLauf.neu} neu, ${syncApp.letzterLauf.aktualisiert} aktualisiert, ${syncApp.letzterLauf.deleted} geloescht, ${syncApp.letzterLauf.rejected} abgelehnt · ${syncApp.letzterLauf.dauerMs} ms`}
                  ton={syncApp.letzterLauf.rejected > 0 ? "warn" : undefined}
                />
                <Zeile k="App" v={`${syncApp.letzterLauf.app}${syncApp.letzterLauf.ios ? ` · iOS ${syncApp.letzterLauf.ios}` : ""}${syncApp.letzterLauf.geraet ? ` · ${syncApp.letzterLauf.geraet}` : ""}`} />
                {syncApp.buildSeit && syncApp.ablaufTage != null && (
                  <Zeile
                    k="TestFlight-Build"
                    v={`im Einsatz seit ${new Date(syncApp.buildSeit).toLocaleDateString("de-CH", { timeZone: "Europe/Zurich" })} — läuft spätestens in ${syncApp.ablaufTage} Tagen ab (90 Tage ab Upload, hier ab erstem Kontakt gerechnet). Neu bauen: Actions → "Sync-App neu bauen" oder npm run build:prod in ios-sync/.`}
                    ton={syncApp.ablaufTage <= 14 ? "schlecht" : syncApp.ablaufTage <= 30 ? "warn" : "gut"}
                  />
                )}
              </>
            )}
            {tresor && (
              <>
                <Zeile
                  k="Tresor"
                  v={`${tresor.zeilen.toLocaleString("de-CH")} Zeilen · ${tresor.stunden.toLocaleString("de-CH")} Stundenwerte · ${tresor.typenGesehen} Typen gesehen${tresor.tabellenMb != null ? ` · ${tresor.tabellenMb} MB (alle Athleten)` : ""}`}
                />
                {Object.keys(tresor.jeKlasse).length > 0 && (
                  <Zeile
                    k="→ je Klasse"
                    v={Object.entries(tresor.jeKlasse)
                      .sort(([, a], [, b]) => b - a)
                      .map(([k, n]) => `${k} ${n.toLocaleString("de-CH")}`)
                      .join(" · ")}
                  />
                )}
                {tresor.aeltestes && tresor.juengstes && (
                  <Zeile
                    k="→ Zeitraum"
                    v={`${tresor.aeltestes.toLocaleDateString("de-CH", { timeZone: "Europe/Zurich" })} bis ${tresor.juengstes.toLocaleString("de-CH", { timeZone: "Europe/Zurich" })}`}
                  />
                )}
              </>
            )}
            {syncZustand.length > 0 &&
              (() => {
                const nie = syncZustand.filter((z) => !z.lastSeenAt);
                const gesehen = syncZustand.filter((z) => z.lastSeenAt);
                const wichtig = ["HKCategoryTypeIdentifierSleepAnalysis", "HKQuantityTypeIdentifierRestingHeartRate", "HKQuantityTypeIdentifierHeartRateVariabilitySDNN", "HKQuantityTypeIdentifierStepCount", "HKQuantityTypeIdentifierHeartRate", "HKWorkoutTypeIdentifier"];
                const kurz = (id: string) => id.replace(/^HK(Quantity|Category|Characteristic|Workout)TypeIdentifier/, "");
                return (
                  <>
                    <Zeile k="Typen gesehen / nie gesehen" v={`${gesehen.length} / ${nie.length}`} ton={nie.some((z) => wichtig.includes(z.type)) ? "warn" : "gut"} />
                    {wichtig
                      .map((id) => syncZustand.find((z) => z.type === id))
                      .filter((z): z is NonNullable<typeof z> => !!z)
                      .map((z) => (
                        <Zeile
                          key={z.type}
                          k={`→ ${kurz(z.type)}`}
                          v={z.lastSeenAt ? `zuletzt ${z.lastSeenAt.toLocaleString("de-CH", { timeZone: "Europe/Zurich" })} · ${z.count} Werte` : "NIE gesehen — Leseberechtigung in Health pruefen"}
                          ton={z.lastSeenAt ? "gut" : "warn"}
                        />
                      ))}
                    {nie.length > 0 && (
                      <p className="mt-2 text-[12.5px] text-muted">
                        Nie gesehen (Auszug): {nie.slice(0, 12).map((z) => kurz(z.type)).join(", ")}
                        {nie.length > 12 ? ` und ${nie.length - 12} weitere` : ""}. Ein Typ, den das Geraet nicht misst, steht hier zu Recht — ein Typ wie Schlaf oder Ruhepuls nicht.
                        {nie.some((z) => hkTyp(z.type)?.zyklus) ? " Zyklus-Typen erscheinen erst mit Einwilligung." : ""}
                      </p>
                    )}
                  </>
                );
              })()}
          </>
        )}
      </Karte>

      {nutzung && (
        <Karte
          titel="Kosten und Modellverteilung"
          unter={`Laufender Monat. Notbremse je Athlet bei ${formatUsd(NOTBREMSE_USD)} (${NOTBREMSE_FAKTOR}-faches von ${formatUsd(BUDGET_USD)}), fuer ALLE Konten. ${
            STARTWERTE.kosten.ausweichAn
              ? `Ab ${Math.round(STARTWERTE.kosten.ausweichAb * 100)} % des Budgets laeuft der Chat auf ${modellLabel(CHAT_AUSWEICH)}, sonst aendert sich nichts (R-137).`
              : `Das Modell wechselt bei keinem Budgetstand: Der Wechsel im Chat ab ${Math.round(STARTWERTE.kosten.ausweichAb * 100)} % (R-137) ist ausgeschaltet, bis du ihn freigibst.`
          }`}
        >
          {(() => {
            const lage = bewerte({ monatUsd: nutzung.monatUsd, tagUsd: nutzung.tagUsd, chatHeute: 0 });
            const prozent = Math.round(lage.anteil * 100);
            // Gelb ab 80 % der NOTBREMSE — nicht des Budgets: das Budget ist die
            // Bezugsgroesse der Anzeige, gesperrt wird erst beim Zehnfachen.
            const farbe = lage.erschoepft ? "bg-rose-500" : lage.anteil >= NOTBREMSE_FAKTOR * 0.8 ? "bg-amber-500" : "bg-emerald-500";
            return (
              <div className="space-y-4 text-[13.5px]">
                <div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-medium">
                      {formatUsd(nutzung.monatUsd)} <span className="text-muted">von {formatUsd(BUDGET_USD)}</span>
                    </span>
                    <span className="text-[12.5px] text-muted">heute {formatUsd(nutzung.tagUsd)} · {nutzung.aufrufe} Aufrufe</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                    <div className={`h-full ${farbe}`} style={{ width: `${Math.min(100, prozent)}%` }} />
                  </div>
                  <p className="mt-1 text-[12.5px] text-muted">
                    {prozent}% —{" "}
                    {lage.erschoepft
                      ? `Notbremse greift (ueber ${formatUsd(NOTBREMSE_USD)}): nur noch eine Antwort pro Tag, keine ungefragten Nachrichten.`
                      : lage.anteil >= NOTBREMSE_FAKTOR * 0.8
                        ? `nah an der Notbremse (${formatUsd(NOTBREMSE_USD)}).`
                        : STARTWERTE.kosten.ausweichAn && lage.anteil >= STARTWERTE.kosten.ausweichAb
                          ? `der Chat laeuft auf ${modellLabel(CHAT_AUSWEICH)}; Plan, Berichte und Alarm unveraendert.`
                          : `im normalen Bereich — Notbremse bei ${formatUsd(NOTBREMSE_USD)}.`}
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Nach Modell</p>
                    {nutzung.proModell.length === 0 ? (
                      <p className="text-[12.5px] text-faint">Noch keine Aufrufe diesen Monat.</p>
                    ) : (
                      <ul className="space-y-1">
                        {nutzung.proModell.map((m) => (
                          <li key={m.model} className="flex justify-between tnum">
                            <span>{modellKurz(m.model)}</span>
                            <span className="text-muted">
                              {m.aufrufe}× · {formatUsd(m.usd)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-muted">Nach Zweck</p>
                    {nutzung.proEtikett.length === 0 ? (
                      <p className="text-[12.5px] text-faint">—</p>
                    ) : (
                      <ul className="space-y-1">
                        {nutzung.proEtikett.slice(0, 6).map((e) => (
                          <li key={e.label} className="flex justify-between tnum">
                            <span>{e.label}</span>
                            <span className="text-muted">
                              {e.aufrufe}× · {formatUsd(e.usd)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-4 border-t border-hairline pt-3 text-[12.5px] text-muted">
                  <span>
                    Cache-Trefferquote:{" "}
                    <strong className="text-ink">
                      {nutzung.cacheTrefferQuote === null ? "—" : `${Math.round(nutzung.cacheTrefferQuote * 100)}%`}
                    </strong>
                  </span>
                  <span>
                    Ø Tokens pro Aufruf:{" "}
                    <strong className="text-ink">
                      {nutzung.tokensProAufruf === null ? "—" : Math.round(nutzung.tokensProAufruf).toLocaleString("de-CH")}
                    </strong>
                  </span>
                </div>

                {/* Rueckfall-Zaehler: ein Wechsel soll die AUSNAHME sein. */}
                {nutzung.rueckfaelle.length > 0 ? (
                  <div className="border-l-2 border-amber-500 pl-3 text-[12.5px] text-ink">
                    <p className="mb-1 font-medium text-amber-800 dark:text-amber-300">
                      Rückfälle auf einen anderen Anbieter ({nutzung.rueckfaelle.reduce((a, r) => a + r.anzahl, 0)} diesen Monat)
                    </p>
                    {nutzung.rueckfaelle.map((r) => (
                      <p key={`${r.von}|${r.nach}|${r.grund}`} className="text-amber-700 dark:text-amber-400">
                        {/* Das Ziel kommt GEMESSEN aus der Zeile (z.model), nicht aus der
                            heutigen Regel — Altzeilen mit Claude-Rueckfall und neue
                            Kreuz-Rueckfaelle liegen im selben Monatsfenster. */}
                        {modellLabel(r.von)} → {modellLabel(r.nach)} ·{" "}
                        {r.grund === "timeout" ? "Frist abgelaufen" : r.grund === "sperre" ? "Sperre (Bild)" : "Anbieter-Fehler"} · {r.anzahl}× ·{" "}
                        {r.usd.toFixed(4)} $
                      </p>
                    ))}
                  </div>
                ) : (
                  <p className="text-[12.5px] text-muted">Kein Rückfall auf einen anderen Anbieter diesen Monat.</p>
                )}

                {nutzung.letzte.length > 0 && (
                  <details className="text-[12.5px]">
                    <summary className="cursor-pointer text-muted hover:text-ink">Letzte {nutzung.letzte.length} Aufrufe</summary>
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full tnum">
                        <thead className="text-left text-faint">
                          <tr>
                            <th className="pr-3 font-normal">Zeit</th>
                            <th className="pr-3 font-normal">Modell</th>
                            <th className="pr-3 font-normal">Zweck</th>
                            <th className="pr-3 font-normal">ein / Cache-R / Cache-W / aus</th>
                            <th className="font-normal">Kosten</th>
                          </tr>
                        </thead>
                        <tbody>
                          {nutzung.letzte.map((z, i) => (
                            <tr key={i} className={z.usd > 0.1 ? "text-rose-600 dark:text-rose-400" : ""}>
                              <td className="pr-3">{z.at.toISOString().slice(5, 16).replace("T", " ")}</td>
                              <td className="pr-3">{modellKurz(z.model)}</td>
                              <td className="pr-3">{z.label}</td>
                              <td className="pr-3">
                                {z.ein} / {z.cacheR} / {z.cacheW} / {z.aus}
                              </td>
                              <td>{formatUsd(z.usd)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="mt-2 text-faint">Rot = teurer als 0.10 $ (steht auch als Warnung im Server-Log).</p>
                    </div>
                  </details>
                )}
              </div>
            );
          })()}
        </Karte>
      )}

      <Karte
        titel="Recherche-Speicher"
        unter={`Was der Coach online nachgeschlagen hat. Ergebnisse gelten ${GELTUNG_TAGE.wissenschaft} Tage (Fachliteratur) bzw. ${GELTUNG_TAGE.sache} Tag (Sachfragen); Fehlschlaege und persoenliche Fragen kommen gar nicht erst hinein.`}
      >
        {recherche.eintraege === 0 ? (
          <p className="text-[13.5px] text-muted">
            Noch nichts nachgeschlagen. Der Speicher fuellt sich, sobald der Coach das erste Mal
            <code className="mx-1 rounded-[4px] bg-surface-2 px-1 font-[family-name:var(--font-mono)] text-[12px]">consult_framework</code>
            mit einer Frage statt einer Abschnittsnummer aufruft.
          </p>
        ) : (
          <div className="space-y-3">
            <p className="text-[13.5px]">
              <strong>{recherche.eintraege}</strong> {recherche.eintraege === 1 ? "Eintrag" : "Eintraege"},{" "}
              <strong>{recherche.treffer}</strong>× wiederverwendet
              {recherche.treffer === 0 && (
                <span className="text-muted"> — noch keine Ersparnis, jede Frage kam bisher nur einmal</span>
              )}
              .
            </p>
            {/*
              Das Messtor aus Phase 5 (siehe AUFTRAG-RECHERCHE.md): ungefragte
              Recherche wurde geprueft und bewusst nicht gebaut, weil der
              Bedarf fehlt. Diese Zeile ist die Bedingung, unter der die
              Entscheidung neu zu treffen waere — sichtbar statt in einem
              Dokument vergraben.
            */}
            {recherche.eintraege < 10 && (
              <p className="text-[12.5px] text-muted">
                Ungefragte Recherche wurde geprüft und bewusst nicht gebaut (kein Bedarf, und sie würde das
                Zeitbudget des Morgengrusses sprengen). Neu zu bewerten wäre das erst ab <strong>10 Einträgen</strong>{" "}
                mit einer Trefferquote über 0 — also wenn Athleten wirklich regelmässig nachfragen.
              </p>
            )}
            <ul className="space-y-1 text-[13.5px]">
              {recherche.zeilen.map((z, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-2 border-b border-hairline pb-1">
                  <span className="text-[12.5px] text-muted">{z.art === "wissenschaft" ? "Lit." : "Web"}</span>
                  <span className="flex-1">{z.suchbegriff}</span>
                  <span className="text-[12.5px] text-muted">
                    {z.treffer > 0 ? `${z.treffer}× genutzt` : "noch nicht wiederverwendet"}
                    {z.alterTage > 0 && `, ${z.alterTage} T alt`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Karte>

      <Karte titel="Letzter Wortwechsel" unter="Was die letzte Nachricht dieses Athleten an Aufrufen und Tokens gekostet hat.">
        {!letzterTurn ? (
          <p className="text-[13.5px] text-muted">Noch kein Wortwechsel protokolliert.</p>
        ) : (
          (() => {
            const t = letzterTurn;
            const cacheAnteil =
              t.cacheRead != null && t.inputTokens != null && t.cacheRead + t.inputTokens + (t.cacheWrite ?? 0) > 0
                ? Math.round((t.cacheRead / (t.cacheRead + t.inputTokens + (t.cacheWrite ?? 0))) * 100)
                : null;
            return (
              <>
                <Zeile k="Zeitpunkt" v={new Date(t.at).toLocaleString("de-CH", { timeZone: "Europe/Zurich" })} />
                <Zeile k="Kanal" v={t.channel === "web" ? "Web-Chat" : "Messenger"} />
                <Zeile
                  k="Modell-Aufrufe"
                  v={`${t.calls ?? "?"}${t.closingUsed ? " (inkl. Abschluss ohne Werkzeuge)" : ""}`}
                  ton={t.calls == null ? undefined : t.calls > 2 ? "warn" : "gut"}
                />
                <Zeile k="Werkzeug-Runden" v={String(t.rounds)} />
                <Zeile k="Werkzeuge" v={t.tools.length ? t.tools.join(", ") : "keine"} />
                {/* Beim eingeschalteten Nachladen sind 13 der 14 Werkzeuge NUR
                    ueber die Suche erreichbar. Bleibt das hier dauerhaft bei
                    "nie gesucht", waehrend auch keine Werkzeuge laufen, findet
                    das Modell sie nicht — dann gehoert die Einstellung zurueck
                    auf aus. */}
                <Zeile
                  k="Werkzeug-Suche"
                  v={t.suchen ? `${t.suchen}x gesucht` : "nicht gesucht"}
                  ton={t.suchen ? "gut" : t.tools.length ? undefined : "warn"}
                />
                {t.nachgefasst && (
                  <Zeile k="Nachgefasst" v="ja — Plan-Absicht erkannt, aber ohne Werkzeug geantwortet" ton="warn" />
                )}
                <Zeile
                  k="Tokens (neu / Cache gelesen / Cache geschrieben)"
                  v={`${t.inputTokens ?? "?"} / ${t.cacheRead ?? "?"} / ${t.cacheWrite ?? "?"}`}
                />
                {cacheAnteil != null && (
                  <Zeile
                    k="Aus dem Cache"
                    v={`${cacheAnteil}% (kostet 10% des Normalpreises)`}
                    ton={cacheAnteil >= 60 ? "gut" : cacheAnteil >= 25 ? "warn" : "schlecht"}
                  />
                )}
                <Zeile k="Antwort" v={`${t.replyChars} Zeichen, ${t.outputTokens ?? "?"} Tokens`} />
                {t.stopReason && <Zeile k="Ende" v={t.stopReason} ton={t.stopReason === "max_tokens" ? "schlecht" : undefined} />}
                {t.error && <Zeile k="Fehler" v={t.error} ton="schlecht" />}
                {/* WAS DER COACH GESEHEN HAT.
                    Ohne diese Zeilen war bei "der Bot hat X behauptet" nicht zu
                    unterscheiden, ob X im Kontext stand oder erfunden war.
                    Bewusst nur Struktur — Abschnittsnamen und Längen, keine
                    Gesundheitsdaten. */}
                {t.kontext && (
                  <>
                    <Zeile
                      k="Kontext"
                      v={`${t.kontext.zeichen.toLocaleString("de-CH")} Zeichen in ${t.kontext.abschnitte.length} Abschnitten${
                        t.kontext.planTage != null ? `, ${t.kontext.planTage} Plan-Tage` : ""
                      }`}
                    />
                    <Zeile
                      k="Heutige Einheit im Kontext"
                      v={
                        t.kontext.heuteAufgezeichnet
                          ? "ja — sie stand als aufgezeichnet drin"
                          : "nein — der Kontext sagte, es sei noch keine aufgezeichnet"
                      }
                      ton={t.kontext.heuteAufgezeichnet ? "gut" : undefined}
                    />
                    <details className="mt-1">
                      <summary className="cursor-pointer text-[12.5px] text-muted hover:text-ink">
                        Abschnitte im Einzelnen
                      </summary>
                      <ul className="mt-1 space-y-0.5 text-[12.5px] text-muted">
                        {[...t.kontext.abschnitte]
                          .sort((a, b) => b.zeichen - a.zeichen)
                          .map((a) => (
                            <li key={a.name}>
                              {a.name} — {a.zeichen.toLocaleString("de-CH")} Zeichen
                            </li>
                          ))}
                      </ul>
                    </details>
                  </>
                )}
              </>
            );
          })()
        )}
      </Karte>

      <GesamtgrenzeKarte
        lage={gesamtlageDaten}
        fehler={gesamtgrenzeFehlerText(grenzeFehler)}
        gespeichert={grenzeGespeichert === "1"}
        // Offen nach einer Rueckmeldung (Fehler oder gespeichert) und ab 80 % der Grenze.
        offen={!!grenzeFehler || grenzeGespeichert === "1" || (gesamtlageDaten != null && gesamtlageDaten.anteil >= 0.8)}
      />

      <Karte
        id="modellwahl"
        offen={!!fehler || !!gespeichert || !!probe}
        titel="Modellwahl"
        unter={`Welches Modell für welche Aufgabe. Leer heisst: Vorgabe aus dem Code. ${
          orAktiv
            ? "OpenRouter ist scharfgeschaltet."
            : "OpenRouter ist NICHT scharfgeschaltet (ENABLE_OPENROUTER=1) — fremde Modelle lassen sich zwar speichern, wirken aber nicht."
        }`}
      >
        {fehler && (
          <p className="mb-3 border-l-2 border-rose-500 pl-3 text-[13px] text-ink">
            Nicht gespeichert — {fehler}
          </p>
        )}

        {/* ── TROCKENLAUF ────────────────────────────────────────────────── */}
        <div className="mb-4 border-y border-hairline py-3">
          <p className="mb-2 text-[13.5px] font-medium">
            {probeWahl ? "Probelauf — noch NICHT gespeichert" : "Was gilt gerade — Trockenlauf"}
          </p>
          <p className="mb-3 text-[12.5px] text-muted">
            Rein gerechnet, ohne einen einzigen Modellaufruf. Zeigt für jeden Aufgabentyp das
            tatsächlich aufgelöste Modell und woher die Entscheidung kommt.
            {probeWahl ? " Diese Ansicht rechnet mit den Werten aus dem Formular unten, nicht mit den gespeicherten." : ""}
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead className="text-muted">
                <tr>
                  <th className="py-1 pr-3 font-normal">Aufgabe</th>
                  <th className="py-1 pr-3 font-normal">Modell</th>
                  <th className="py-1 pr-3 font-normal">Anbieter</th>
                  <th className="py-1 pr-3 font-normal">Herkunft</th>
                  <th className="py-1 font-normal">Begruendung</th>
                </tr>
              </thead>
              <tbody>
                {trockenlauf.map(({ typ, r }) => (
                  <tr key={typ} className="border-t border-hairline">
                    <td className="py-1.5 pr-3 font-mono">{typ}</td>
                    <td className="py-1.5 pr-3">{modellLabel(r.entscheidung.modelKey)}</td>
                    <td className="py-1.5 pr-3 text-muted">{r.entscheidung.provider}</td>
                    <td className="py-1.5 pr-3">
                      <span
                        className={
                          r.entscheidung.herkunft === "capability_lock"
                            ? "rounded-[4px] bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:text-amber-400"
                            : r.entscheidung.herkunft === "code_default"
                              ? "text-muted"
                              : "rounded-[4px] bg-brand-tint px-1.5 py-0.5 font-semibold text-ink"
                        }
                      >
                        {r.entscheidung.herkunft}
                      </span>
                    </td>
                    <td className="py-1.5 text-muted">
                      {r.entscheidung.grund}
                      {r.entscheidung.verworfen && (
                        <span className="block text-amber-700 dark:text-amber-400">
                          {modellLabel(r.entscheidung.verworfen.modelKey)} verworfen: {r.entscheidung.verworfen.grund}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <p className="mb-3 text-[12.5px] text-muted">
          Ein Modell von einem anderen Anbieter wirkt bei allen fünf Feldern — seit Phase 3 auch bei Bildern
          und der PDF-Auswertung (GLM versteht Bilder; PDFs liest bei OpenRouter ein Parser vor dem Modell).
          Modelle ohne Bildverständnis (DeepSeek) sind für das Bild-Feld gesperrt — die Sperre greift auch
          dann, wenn man sie einträgt. Die <strong>Plan-Neuerstellung</strong> läuft als
          Vorgabe auf GLM 5.3 Flash: direkt, in Sekunden. Wählt man dort ein Anthropic-Modell, geht sie
          automatisch wieder über die Batch-Warteschlange (günstiger als dessen Direktpreis, dafür Minuten).
          Die Trainingsplan-Wahl gilt für jeden Neuaufbau — die Wochenplanung am Sonntagabend und den
          Neuaufbau nach einem Ereignis. Fällt ein OpenRouter-Modell aus, übernimmt automatisch das Gegenmodell
          (GLM&nbsp;↔&nbsp;Flash) — auf Anthropic wird <strong>nie</strong> automatisch gewechselt, das
          bleibt der manuelle Not-Schalter über diese Auswahl. In der Tabelle darüber steht pro Aufgabe,
          was tatsächlich gilt.
        </p>

        <form action={saveModelChoiceAction} className="space-y-3">
          <input type="hidden" name="userId" value={gewaehlt.userId} />
          <p className="text-[12.5px] font-medium">Für {gewaehlt.name}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {MODELL_FELDER.map((feld) => {
              const t = FELD_TEXTE[feld];
              const eigen = wahlAthlet[feld] ?? "";
              return (
                <div key={feld}>
                  <label className="mb-1 block text-[12.5px] font-medium" htmlFor={`modell_${feld}`}>
                    {t.label}
                  </label>
                  <select
                    id={`modell_${feld}`}
                    name={`modell_${feld}`}
                    defaultValue={eigen}
                    className="feld-klein"
                  >
                    <option value="">
                      {wahlGlobal[feld] ? `Global: ${modellLabel(wahlGlobal[feld]!)}` : "Vorgabe aus dem Code"}
                    </option>
                    {MODELLE.filter((m) => m.waehlbar !== false && (feld !== "bild" || m.bilder)).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-0.5 text-[11px] text-muted">{t.hilfe}</p>
                  {/* Das EFFEKTIV aufgelöste Modell samt Herkunft — vorher stand hier
                      nur der gespeicherte Wert, und ein leeres Feld sagte gar nichts. */}
                  {feldWirkung(feld).map((e) => (
                    <p key={e.taskTyp} className="mt-0.5 text-[11px]">
                      <span className="text-faint">{FELD_AUFGABEN[feld].length > 1 ? `${e.taskTyp}: ` : "gilt: "}</span>
                      <strong className="text-ink">{modellLabel(e.modelKey)}</strong>
                      <span className="text-muted"> — {HERKUNFT_TEXT[e.herkunft] ?? e.herkunft}</span>
                      {e.verworfen && (
                        <span className="block text-amber-700 dark:text-amber-400">
                          {modellLabel(e.verworfen.modelKey)} verworfen: {e.verworfen.grund}
                        </span>
                      )}
                    </p>
                  ))}
                </div>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SubmitButton
              pendingText="Wird gespeichert…"
              className="knopf-klein"
            >
              Für diesen Athleten speichern
            </SubmitButton>
            {/* Zweiter Knopf im SELBEN Formular: schickt dieselben Felder an eine
                andere Action, die nur rechnet und nichts speichert. */}
            <button
              type="submit"
              formAction={dryRunModelChoiceAction}
              className="knopf-zweit-klein"
            >
              Ohne zu speichern prüfen
            </button>
            {probe && (
              <a href={`/admin/technik?u=${gewaehlt.userId}`} className="text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink">
                Probe verwerfen
              </a>
            )}
          </div>
        </form>

        <form action={saveGlobalModelChoiceAction} className="mt-5 space-y-3 border-t border-hairline pt-4">
          <p className="text-[12.5px] font-medium">Globale Vorgabe — gilt für alle ohne eigenen Wert</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {MODELL_FELDER.map((feld) => (
              <div key={feld}>
                <label className="mb-1 block text-[12.5px] font-medium" htmlFor={`global_${feld}`}>
                  {FELD_TEXTE[feld].label}
                </label>
                <select
                  id={`global_${feld}`}
                  name={`global_${feld}`}
                  defaultValue={wahlGlobal[feld] ?? ""}
                  className="feld-klein"
                >
                  <option value="">Vorgabe aus dem Code</option>
                  {MODELLE.filter((m) => m.waehlbar !== false && (feld !== "bild" || m.bilder)).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <SubmitButton
            pendingText="Wird gespeichert…"
            className="knopf-zweit-klein"
          >
            Globale Vorgabe speichern
          </SubmitButton>
        </form>

        {wahlenAlle.size > 0 && (
          <div className="mt-5 border-t border-hairline pt-4">
            <p className="mb-2 text-[12.5px] font-medium">Hinterlegt für {wahlenAlle.size} Athleten</p>
            {athleten
              .filter((a) => wahlenAlle.has(a.userId))
              .map((a) => {
                const w = wahlenAlle.get(a.userId)!;
                const text = MODELL_FELDER.filter((f) => w[f])
                  .map((f) => `${FELD_TEXTE[f].label}: ${modellLabel(w[f]!)}`)
                  .join(" · ");
                return <Zeile key={a.userId} k={a.name} v={text || "—"} />;
              })}
          </div>
        )}

        <form action={resetAllModelsAction} className="mt-5 border-t border-hairline pt-4">
          <p className="mb-2 text-[12.5px] text-muted">
            Notausgang: setzt ALLE Athleten und die globale Vorgabe zurück auf die im Code hinterlegte Wahl.
          </p>
          <SubmitButton
            pendingText="Wird zurückgesetzt…"
            className="knopf-klein"
          >
            Alle zurück auf die Code-Vorgabe
          </SubmitButton>
        </form>
      </Karte>

      <Karte titel="Stellschrauben" unter="Gelten für alle Athleten. Leer lassen heisst: Vorgabe aus dem Code." offen={!!fehler || !!gespeichert}>
        {fehler && (
          <p className="mb-3 border-l-2 border-rose-500 pl-3 text-[13px] text-ink">
            Nicht gespeichert — {fehler}
          </p>
        )}
        {gespeichert && !fehler && (
          <p className="mb-3 border-l-2 border-emerald-500 pl-3 text-[13px] text-ink">
            Gespeichert. Gilt ab dem nächsten Hintergrund-Lauf.
          </p>
        )}
        <form action={saveEngineSettingsAction} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(STANDARD_ENGINE_SETTINGS) as (keyof EngineSettings)[]).map((key) => {
              const t = EINSTELLUNGS_TEXTE[key];
              const aktuell = cfg[key];
              const standard = STANDARD_ENGINE_SETTINGS[key];
              return (
                <div key={key}>
                  <label className="mb-1 block text-[12.5px] font-medium" htmlFor={key}>
                    {t.label} <span className="text-faint">({t.einheit})</span>
                  </label>
                  <input
                    id={key}
                    name={key}
                    type="number"
                    step="any"
                    defaultValue={aktuell}
                    className="feld-klein"
                  />
                  <p className="mt-0.5 text-[11px] text-muted">
                    {t.hilfe}
                    {aktuell !== standard ? ` · Vorgabe: ${standard}` : ""}
                  </p>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            <SubmitButton
              pendingText="Wird gespeichert…"
              className="knopf-klein"
            >
              Speichern
            </SubmitButton>
            <span className="text-[11px] text-muted">
              {meta.updatedAt
                ? `Zuletzt geändert: ${new Date(meta.updatedAt).toLocaleString("de-CH", { timeZone: "Europe/Zurich" })}`
                : "Noch nie geändert — es gelten die Vorgaben aus dem Code."}
            </span>
          </div>
        </form>
        <form action={resetEngineSettingsAction} className="mt-2">
          <button type="submit" className="text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink">
            Auf Vorgaben zurücksetzen
          </button>
        </form>
      </Karte>

      <Karte
        offen={alleVars === "1" || anmeldewege.stimmt === false}
        titel="Umgebungsvariablen"
        unter="Was gesetzt ist und ob die Form stimmt — Werte werden nie angezeigt."
      >
        {/* Die einzige Einstellung dieser Karte, die NICHT in Vercel steht,
            sondern im Supabase-Dashboard — und die einzige, die gemessen
            statt gelesen wird. Steht sie falsch, laeuft jede Google-Anmeldung
            auf eine fremde Domain und der Athlet sieht nur die Startseite. */}
        <div className="mb-4 border-b border-hairline pb-4">
          <p className="text-[12.5px] uppercase tracking-[0.06em] text-faint">Anmeldung gegen Supabase</p>
          <p
            className={`mt-1 text-[13px] ${tonKlasse(
              anmeldewege.stimmt === false ? "schlecht" : anmeldewege.stimmt === true ? "gut" : "warn",
            )}`}
          >
            {anmeldewege.text}
          </p>
          {anmeldewege.rat && <p className="mt-1 text-[12px] text-muted">{anmeldewege.rat}</p>}
        </div>
        <UmgebungPanel befunde={umgebung} quer={umgebungQuer} nurProbleme={alleVars !== "1"} />
        <p className="mt-3 text-[12px]">
          <Link
            href={{ pathname: "/admin/technik", query: { ...(u ? { u } : {}), ...(alleVars === "1" ? {} : { alleVars: "1" }) } }}
            className="text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink"
          >
            {alleVars === "1" ? "Nur Abweichungen zeigen" : "Alle Variablen zeigen"}
          </Link>
        </p>
      </Karte>

      <Karte
        titel="Telegram-Webhook"
        unter="Zwei Fragen: Weist die Route fremde Aufrufe ab? Und zeigt die bei Telegram registrierte Adresse überhaupt noch auf uns?"
      >
        <TelegramSichern
          gesichert={telegramGesichert}
          erwartet={telegramErwartet}
          registriert={telegramInfo?.url ?? null}
          wartend={telegramInfo?.pending_update_count ?? null}
          letzterFehler={telegramInfo?.last_error_message ?? null}
          erreichbar={telegramInfo !== null}
        />
      </Karte>

      <Karte
        titel="Registrierungen bei Anbietern"
        unter="Was beim Anbieter hinterlegt ist und auf uns zeigen muss — geprüft aus dem 10-Minuten-Takt, nicht erst beim nächsten eingehenden Aufruf. Hier steht, was der letzte Lauf gesehen hat."
      >
        <ul className="space-y-2 text-[13.5px]">
          {registrierungen.map((r) => (
            <li key={r.id} className="border-l-2 border-hairline pl-3">
              <p className="font-medium text-ink">{r.name}</p>
              <p className="text-[12.5px] text-muted">
                erwartet <span className="font-[family-name:var(--font-mono)] [overflow-wrap:anywhere]">{r.erwartet}</span>
              </p>
              {r.befund ? (
                <p
                  className={`text-[12.5px] ${
                    r.befund.art === "fehlgeschlagen" ? "text-rose-600 dark:text-rose-400" : "text-muted"
                  }`}
                >
                  {r.befund.text} — {alterText(alterInMinuten(new Date(r.befund.at)))}
                </p>
              ) : (
                <p className="text-[12.5px] text-faint">noch kein Befund — läuft mit dem nächsten Hintergrund-Tick.</p>
              )}
            </li>
          ))}
        </ul>
      </Karte>

      <Karte
        titel="Kasse und Zahlungsarten"
        unter="Was Stripe an der Kasse anbietet — direkt aus Stripe gelesen, nur lesend. Die letzten Sitzungen zeigen, was ein Athlet beim Abschluss wirklich zur Auswahl hatte."
      >
        {!kasse.ok ? (
          <Zeile k="Stripe" v={kasse.grund} ton="warn" />
        ) : (
          <div>
            <Zeile
              k="TWINT freigeschaltet"
              v={
                kasse.twintFreischaltung === "active"
                  ? "aktiv"
                  : kasse.twintFreischaltung === "pending"
                    ? "ausstehend — TWINT prüft die Website"
                    : kasse.twintFreischaltung === "inactive"
                      ? "nicht aktiv"
                      : "unbekannt"
              }
              ton={kasse.twintFreischaltung === "active" ? "gut" : kasse.twintFreischaltung === "inactive" ? "schlecht" : "warn"}
            />
            <Zeile
              k="TWINT eingeschaltet (Standard-Konfiguration)"
              v={kasse.twintEingeschaltet === null ? "keine Standard-Konfiguration gefunden" : kasse.twintEingeschaltet ? "ja" : "nein — Stripe → Einstellungen → Zahlungsmethoden"}
              ton={kasse.twintEingeschaltet ? "gut" : kasse.twintEingeschaltet === null ? "warn" : "schlecht"}
            />
            <Zeile k="Eingeschaltet" v={kasse.eingeschaltet.map(zahlungsartName).join(", ") || "nichts"} />
            {kasse.sitzungen.length === 0 ? (
              <Zeile k="Letzte Sitzungen" v="noch keine" />
            ) : (
              kasse.sitzungen.map((s) => (
                <Zeile
                  key={s.am.toISOString()}
                  k={`Kasse vom ${kassenZeit(s.am)}${s.status ? ` (${SITZUNG_STATUS[s.status] ?? s.status})` : ""}`}
                  v={s.angeboten.map(zahlungsartName).join(", ") || "—"}
                  ton={s.angeboten.includes("twint") ? "gut" : "warn"}
                />
              ))
            )}
          </div>
        )}
      </Karte>

      {gewaehlt && (
        <Karte
          titel="Passwort zurücksetzen"
          unter="Der Athlet kann sich den Link selbst schicken lassen (Knopf „Passwort vergessen?“ auf /login). Hier erzeugst du einen von Hand — für den Fall, dass keine Mail ankommt. Ein Passwort siehst du dabei nie."
        >
          {/* WAS BEI DER LETZTEN SELBSTBEDIENUNG PASSIERT IST.
              Das Formular auf /login antwortet immer „Wenn es zu dieser
              Adresse ein Konto gibt, ist die Mail unterwegs“ — richtig so,
              sonst wäre es ein Verzeichnis gültiger Konten. Für den Betreiber
              war damit aber auch nicht erkennbar, ob überhaupt etwas
              passiert ist. Am 08.09.2026 hat genau das eine Stunde gekostet:
              die eingegebene Adresse hatte kein Konto. Die Adresse selbst
              steht hier bewusst NICHT. */}
          <p className="mb-3 text-[12.5px] text-muted">
            Letzte Selbstbedienung:{" "}
            {resetAnfrage ? (
              <>
                vor {alterMinuten(resetAnfrage)} Min — <span className="text-ink">{resetAnfrage.note}</span>
              </>
            ) : (
              <span className="text-faint">seit dem Deploy noch keine Anfrage.</span>
            )}
          </p>
          <ResetLinkPanel userId={gewaehlt.userId} email={gewaehlt.email} />
        </Karte>
      )}

      </div>
    </div>
  );
}
