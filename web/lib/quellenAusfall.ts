// Eine tote Datenquelle wird dem Athleten GEMELDET — nicht nur angezeigt.
//
// ── DER BEFUND ─────────────────────────────────────────────────────────────
// Laeuft die Garmin-Sitzung ab, schreibt der Sync bei jedem Tick eine
// Fehlerspur, /verbindungen zeigt "letzter Abruf fehlgeschlagen", und der
// Coach plant wochenlang blind weiter — ohne Trainings, ohne Schlaf, ohne
// Ruhepuls. Sichtbar war das nur fuer den, der die Seite oeffnete. Der Athlet,
// der den Coach ueber Telegram benutzt (der beworbene Normalfall), erfuhr es
// nie. Als eigene Runde vorgemerkt am 15.09.2026, gebaut am 21.09.2026.
//
// ── DIE REGEL ──────────────────────────────────────────────────────────────
// Gemeldet wird, wenn der Ausfall ALT genug ist, nicht wenn er beginnt: ein
// einzelner 502 von Strava ist keine Nachricht wert, ein Tag ohne jeden
// gelungenen Abruf schon. Die Dauer kommt aus `meta.fehlerSeit` — gesetzt von
// merkeSyncSpur beim ersten Lauf, in dem KEIN Teil etwas lieferte, geloescht
// vom ersten gelungenen Teil. Bei Apple Health gibt es keinen Abruf, den man
// scheitern sehen koennte; dort zaehlt die Stille der Sync-App.
//
// Einmal je Ausfall: der Dedup-Schluessel ist der Beginn des Ausfalls. Wird
// die Quelle neu verbunden und faellt spaeter erneut aus, entsteht ein neuer
// Stempel und damit zu Recht eine neue Meldung.
//
// Nur reine Importe, damit die Regel ohne Datenbank pruefbar
// ist; der Versand haengt unten in `pruefeQuellenAusfall`.

import { anbieterDerQuelle } from "./auswertungReif";
import type { ConnectionProvider } from "./repo";
import type { ProbezeitLage } from "./probezeit";
import { SYNC_APP_NAME } from "./syncAppLink";
import { zeitspanne } from "./syncAppStand";
import { shiftIsoDate } from "./time";
import { aufzaehlung } from "./verbindungenKlartext";

/** Ab wann ein durchgehend scheiternder Abruf gemeldet wird. */
export const AUSFALL_STUNDEN = 24;
/** Ab wann die Stille der Sync-App gemeldet wird — grosszuegiger: das Telefon war vielleicht nur aus. */
export const SYNC_APP_STILL_STUNDEN = 48;
/** Nur tagsueber in der Ortszeit des Athleten — dringend ist es nicht, und um drei Uhr weckt es. */
export const MELDUNG_FRUEHESTENS_STUNDE = 8;
export const MELDUNG_SPAETESTENS_STUNDE = 21;

/** Quellen, die per Abruf kommen und deren Fehlerspur ein Ausfall ist. */
export const ABRUF_QUELLEN = new Set<string>(["garmin", "strava", "whoop", "oura", "polar", "suunto", "wahoo", "coros", "google_health", "zwift", "mywhoosh"]);

const NAME: Record<string, string> = {
  garmin: "Garmin",
  strava: "Strava",
  whoop: "WHOOP",
  oura: "Oura",
  polar: "Polar",
  suunto: "Suunto",
  wahoo: "Wahoo",
  coros: "COROS",
  google_health: "Google Health",
  zwift: "Zwift",
  mywhoosh: "MyWhoosh",
  apple_health: "Apple Health",
  health_connect: "Health Connect",
};

/** Die beiden Sync-Apps: sie schicken, wir holen nichts ab — ihre Stille ist der Ausfall. */
const SYNC_APP_QUELLEN = new Set<string>(["apple_health", "health_connect"]);

/**
 * Was der Athlet bei einer stummen Sync-App tun kann — je Plattform. Auf
 * dem iPhone ist es das Wegwischen oder die abgelaufene TestFlight-Version,
 * auf Android die Akku-Optimierung oder eine entzogene Freigabe in Health
 * Connect; eine TestFlight-Frist gibt es dort nicht.
 *
 * Die App steht mit Namen da: auf «Öffne die App einmal» oeffnete ein Athlet
 * am 26.12.2026 Apple Health.
 */
function syncAppRat(provider: string): string {
  return provider === "health_connect"
    ? "Öffne die Sync-App einmal. Hat Android sie im Hintergrund eingeschränkt (Akku-Optimierung), läuft der Hintergrund-Sync erst danach wieder. Und schau in Health Connect unter App-Berechtigungen nach, ob Sniixx Sync noch lesen darf."
    : `Öffne die App ${SYNC_APP_NAME} einmal, nicht Apple Health — wurde sie im App-Switcher weggewischt, läuft der Hintergrund-Sync erst danach wieder. Startet sie gar nicht mehr, ist ihre TestFlight-Version abgelaufen; dann sag mir kurz Bescheid, das kann nur der Betreiber beheben.`;
}

/** Was der Coach trotz stummer Sync-App weiter bekommt, und von welchen Geraeten. */
export type Weiterhin = { trainings: boolean; schlaf: boolean; ruhepuls: boolean; von: string[] };

/**
 * Der Satz zum Plan, wenn die Sync-App schweigt: er nennt nur, was wirklich fehlt. Am 26.12.2026 stand da
 * «Ich plane derweil ohne deine neuen Trainings, deinen Schlaf und deinen Ruhepuls», obwohl die verbundene
 * Uhr alles geliefert hatte.
 */
function planOhneSyncApp(w: Weiterhin | null | undefined): string {
  const fehlt = [!w?.trainings && "deine neuen Trainings", !w?.schlaf && "deinen Schlaf", !w?.ruhepuls && "deinen Ruhepuls"].filter((x): x is string => Boolean(x));
  if (w && fehlt.length === 0) return ` Am Plan ändert das nichts: Trainings, Schlaf und Ruhepuls kommen weiter von ${aufzaehlung(w.von)}.`;
  return ` Ich plane derweil ohne ${aufzaehlung(fehlt)}.`;
}

export function quellenName(provider: string): string {
  return NAME[provider] ?? provider;
}

export type Ausfall = {
  provider: string;
  name: string;
  /** Beginn des Ausfalls (ISO) — zugleich der Dedup-Schluessel. */
  seit: string;
  /** "gestern", "vor 3 Tagen" — fuer den Text. */
  seitText: string;
  /** Der letzte Fehlertext, falls es einen gibt (bei Apple Health keiner). */
  fehler: string | null;
  art: "abruf" | "sync-app";
};

type Spur = { at?: string; teile?: { name?: string; ergebnis?: string; fehler?: boolean }[] } | undefined;

/**
 * Ist diese Verbindung ausgefallen — und lange genug, um es zu sagen?
 *
 * @param jetzt Millisekunden; Parameter, damit der Test die Uhr stellt.
 */
export function quellenAusfall(provider: string, meta: Record<string, unknown> | null, jetzt: number = Date.now()): Ausfall | null {
  const name = quellenName(provider);

  if (SYNC_APP_QUELLEN.has(provider)) {
    const lauf = (meta?.syncApp as { letzterLauf?: { at?: string } } | undefined)?.letzterLauf;
    const at = typeof lauf?.at === "string" ? Date.parse(lauf.at) : NaN;
    // Nie ein Paket: die Einrichtung ist nicht fertig, das ist kein Ausfall.
    if (!Number.isFinite(at)) return null;
    const stunden = (jetzt - at) / 3_600_000;
    if (stunden < SYNC_APP_STILL_STUNDEN) return null;
    return { provider, name, seit: lauf!.at!, seitText: seitText(stunden), fehler: null, art: "sync-app" };
  }

  if (!ABRUF_QUELLEN.has(provider)) return null;
  const seit = meta?.fehlerSeit;
  const seitMs = typeof seit === "string" ? Date.parse(seit) : NaN;
  if (!Number.isFinite(seitMs)) return null;
  const stunden = (jetzt - seitMs) / 3_600_000;
  if (stunden < AUSFALL_STUNDEN) return null;
  const spur = meta?.letzterSync as Spur;
  const fehlerTeil = spur?.teile?.find((t) => t.fehler && t.ergebnis);
  return { provider, name, seit: seit as string, seitText: seitText(stunden), fehler: fehlerTeil?.ergebnis?.slice(0, 200) ?? null, art: "abruf" };
}

function seitText(stunden: number): string {
  const tage = Math.floor(stunden / 24);
  if (tage <= 1) return "gestern";
  return zeitspanne(Math.round(stunden * 60)).replace(/^vor /, "seit ");
}

/** "Seit gestern" / "Seit 3 Tagen" — am Satzanfang. */
function seitSatz(a: Ausfall): string {
  return a.seitText === "gestern" ? "Seit gestern" : a.seitText.replace(/^seit/, "Seit");
}

/**
 * Welche Meldung zur Lage des Kontos passt (Entscheid 17.11.2026, ueber die Koordination).
 *
 * - "voll": der Coach plant, also sagt die Meldung, dass er derweil ohne die Werte plant.
 * - "ohne-planung": nach dem Ende der Probezeit (und in einer Abo-Pause) laeuft der Sync
 *   noch, aber der Coach plant nicht. «Ich plane derweil» waere falsch, der Rest stimmt:
 *   was jetzt nicht ankommt, fehlt ihm, wenn er zurueckkommt.
 * - "keine": der Sync ruht auch (14 Tage nach dem Ende der Probezeit). Dann holt niemand
 *   etwas ab, und neu zu verbinden aendert nichts.
 *
 * `lage` null heisst: Schalter aus oder Anker nicht lesbar, der Coach plant wie bisher.
 */
export type AusfallMeldungArt = "voll" | "ohne-planung" | "keine";
export function ausfallMeldungFuer(lage: ProbezeitLage | null, ruht: { syncRuht: boolean; modellRuht: boolean }): AusfallMeldungArt {
  if (!lage) return "voll";
  if (ruht.syncRuht) return "keine";
  return ruht.modellRuht ? "ohne-planung" : "voll";
}

/** Der Text fuer Telegram und den Chat — in der Stimme des Coachs. */
export function ausfallText(a: Ausfall, verbindungenUrl: string, opts: { coachPlant?: boolean; weiterhin?: Weiterhin | null } = {}): string {
  let plant = opts.coachPlant ?? true;
  if (a.art === "sync-app") {
    return (
      `⚠️ ${seitSatz(a)} hat mir die Sync-App keine Werte von ${a.name} mehr geschickt.` +
      (plant ? planOhneSyncApp(opts.weiterhin) : "") +
      `\n\n${syncAppRat(a.provider)}\n\n` +
      `Stand: ${verbindungenUrl}`
    );
  }
  // Strava liefert dem Coach nichts (lib/stravaGrenze.ts): er plant also nicht «ohne» etwas.
  if (a.provider === "strava") plant = false;
  const grund = a.fehler ? `\n\nWoran es liegt: „${a.fehler}"` : "";
  return (
    `⚠️ ${seitSatz(a)} kommt von **${a.name}** nichts mehr an — jeder Abruf ist gescheitert.${grund}\n\n` +
    (plant ? `Ich plane derweil ohne deine neuen Trainings und Gesundheitswerte. ` : "") +
    `Bitte verbinde ${a.name} neu: ${verbindungenUrl}`
  );
}

// ── Der Durchgang je Athlet ────────────────────────────────────────────────

export type QuellenMeldung = { provider: string; status: string; grund: string };

/**
 * Was andere Geraete seit der Stille der Sync-App geliefert haben. Schlaf und Ruhepuls zaehlen ab dem Tag
 * nach dem letzten Paket, Trainings aus den vier Wochen davor (nicht jeder trainiert taeglich). Eine Quelle,
 * deren Abruf gerade selbst scheitert, zaehlt nicht.
 */
async function weiterhinVon(userId: string, a: Ausfall, verbindungen: readonly { provider: string; meta: unknown }[]): Promise<Weiterhin> {
  const { lieferungJeQuelle } = await import("./repo");
  const liefert = new Set(
    verbindungen.filter((v) => ABRUF_QUELLEN.has(v.provider) && (v.meta as { fehlerSeit?: unknown } | null)?.fehlerSeit == null).map((v) => v.provider),
  );
  const tag = a.seit.slice(0, 10);
  const da = (await lieferungJeQuelle(userId, { werteAb: shiftIsoDate(tag, 1), trainingsAb: shiftIsoDate(tag, -28) }))
    .map((q) => ({ ...q, provider: anbieterDerQuelle(q.quelle) }))
    .filter((q) => liefert.has(q.provider));
  return {
    trainings: da.some((q) => q.trainings),
    schlaf: da.some((q) => q.schlaf),
    ruhepuls: da.some((q) => q.ruhepuls),
    von: da.map((q) => quellenName(q.provider)),
  };
}

/**
 * Prueft alle Verbindungen eines Athleten und meldet, was ausgefallen ist.
 *
 * Laeuft im Athleten-Tick NACH dem Sync (lib/athletenTick.ts), damit die
 * Spur dieses Laufs schon geschrieben ist. Bewusst NICHT im proaktiven Lauf:
 * dessen Sperren (Probezeit, Nachtschutz je Charakter, Einrichtung) gelten
 * fuer Modell-Nachrichten; hier reicht das Tagesfenster und die Einrichtung.
 * Die Probezeit zaehlt nur fuer den Wortlaut und fuer den ruhenden Sync
 * (`ausfallMeldungFuer`, seit dem 17.11.2026): bis dahin sagte die Meldung
 * nach dem Ende der Probezeit «ich plane derweil ohne …», obwohl niemand plante.
 *
 * Wirft nie.
 */
export async function pruefeQuellenAusfall(p: {
  userId: string;
  stunde: number;
  einrichtungFertig: boolean;
  jetzt?: number;
  /** Nur fuer Tests: die Lage der Probezeit statt der gelesenen, samt Schalter. */
  probezeit?: { lage: ProbezeitLage | null; env: NodeJS.ProcessEnv };
}): Promise<QuellenMeldung[]> {
  if (!p.einrichtungFertig) return [];
  if (p.stunde < MELDUNG_FRUEHESTENS_STUNDE || p.stunde > MELDUNG_SPAETESTENS_STUNDE) return [];

  const meldungen: QuellenMeldung[] = [];
  try {
    const { getConnectionsOhneToken } = await import("./repo");
    const { meldeAthleten } = await import("./athletenMeldung");
    const { publicAppUrl } = await import("./appUrl");
    const { baueMail, anrede } = await import("./mailLayout");
    const { probezeitFuer, syncRuhtBei, modellRuht } = await import("./probezeit");
    const url = `${publicAppUrl().replace(/\/+$/, "")}/verbindungen`;

    const env = p.probezeit?.env ?? process.env;
    const lage = p.probezeit ? p.probezeit.lage : await probezeitFuer(p.userId, env);
    // Ob der Sync ruht, mit Sniixx in KI-Apps (syncRuhtBei): deren Abo haelt ihn wach,
    // und dann braucht der Athlet die Meldung, auch wenn der Coach nicht plant.
    const art = ausfallMeldungFuer(lage, { syncRuht: await syncRuhtBei(p.userId, lage, env), modellRuht: lage != null && modellRuht(lage, env) });
    if (art === "keine") return [];
    const plant = art === "voll";

    const verbindungen = await getConnectionsOhneToken(p.userId);
    for (const v of verbindungen) {
      const meta = (v.meta as Record<string, unknown> | null) ?? null;
      const a = quellenAusfall(v.provider as ConnectionProvider, meta, p.jetzt);
      if (!a) continue;
      const weiterhin = a.art === "sync-app" && plant ? await weiterhinVon(p.userId, a, verbindungen) : null;
      const text = ausfallText(a, url, { coachPlant: plant, weiterhin });
      const r = await meldeAthleten(p.userId, {
        kind: "quelle-ausfall",
        dedupKey: `${a.provider}:${a.seit}`,
        text,
        mail: (name) => ({
          betreff: a.art === "sync-app" ? "Die Sync-App schickt nichts mehr" : `${a.name} liefert keine Daten mehr`,
          ...baueMail({
            titel: a.art === "sync-app" ? `${a.name} ist verstummt` : `${a.name} ist ausgefallen`,
            vorschau:
              a.art === "sync-app"
                ? "Seit zwei Tagen kommen keine Werte mehr an."
                : plant
                  ? `Jeder Abruf bei ${a.name} scheitert — ich plane derweil blind.`
                  : `Jeder Abruf bei ${a.name} scheitert.`,
            bloecke: [
              { art: "text", inhalt: `${anrede(name)} — ${text.replace(/^⚠️ /, "").split("\n\n")[0]}` },
              ...(a.fehler ? [{ art: "kasten" as const, inhalt: `Woran es liegt: „${a.fehler}"` }] : []),
              {
                art: "text",
                inhalt:
                  a.art === "sync-app"
                    ? syncAppRat(a.provider)
                    : plant
                      ? "Ich plane derweil ohne deine neuen Trainings und Gesundheitswerte. Zwei Minuten, und es läuft wieder:"
                      : "Zwei Minuten, und es läuft wieder:",
              },
              { art: "knopf", text: a.art === "sync-app" ? "Stand ansehen" : `${a.name} neu verbinden`, href: url },
              { art: "klein", inhalt: "— dein Coach bei Sniixx" },
            ],
            fussnote: "Du bekommst diese Mail, weil eine deiner verbundenen Datenquellen seit über einem Tag nichts mehr liefert. Sie kommt einmal je Ausfall.",
          }),
        }),
      });
      if (r.status !== "schon-gesendet") meldungen.push({ provider: a.provider, status: r.status, grund: r.grund });
      if (r.status === "gesendet" || r.status === "nur-chat") console.log(`[Quellen-Ausfall] ${a.name} fuer ${p.userId}: ${r.status}${r.kanal ? ` (${r.kanal})` : ""}`);
    }
  } catch (err) {
    console.error(`[Quellen-Ausfall] Pruefung fuer ${p.userId} fehlgeschlagen:`, err);
  }
  return meldungen;
}
