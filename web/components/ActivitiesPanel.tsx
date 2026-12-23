"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GarminActivityDetail, PerformanceSettings, StravaSegmentErgebnis } from "@/db/schema";
import { formatTempo } from "@/lib/analyticsShaping";
import { classifySport } from "@/lib/trainingLoad";
import { frequenzName } from "@/lib/einheitDetail";
import { berechneExecution } from "@/lib/execution";
import { ortszeitAusStempel } from "@/lib/time";
import { darfAufUhr, hatSpur, type Route } from "@/lib/route";
import FormatierterText from "@/components/FormatierterText";
import { RouteBild } from "@/components/RouteBild";
import { StreckeAufUhr } from "@/components/StreckeAufUhr";
import { sendeEinheitStreckeAction } from "@/lib/actions";
import GarminNennung from "@/components/GarminNennung";
import { ausGarminDaten, garminDerEinheit, gemeinsameNennung, quelleDerEinheit, quellenDerEinheiten } from "@/lib/garminNennung";
import { STRAVA_ORANGE, VIEW_ON_STRAVA, stravaAktivitaetUrl } from "@/lib/stravaMarke";
import StravaBeschreibungBlock from "@/components/StravaBeschreibungBlock";

/**
 * Was zu EINER Einheit gespeichert ist — und ab jetzt auch angezeigt wird.
 *
 * Die zweite Haelfte dieser Felder lag seit Monaten in der Datenbank und war
 * auf keiner Seite sichtbar: Startzeit (445 von 808 Zeilen), Leistung samt
 * Normalized Power (396), Garmins Detailansicht mit Zonenminuten und Runden
 * (411), Strava-Segmente (246), RPE und Empfinden (11, und die nur auf
 * /admin). Der Coach hat sie im Kontext, der Athlet sah sechs Felder.
 *
 * Alles davon ist optional, und das ist keine Nachlaessigkeit: was vorliegt,
 * haengt an Quelle, Geraet und Sportart. Fehlt ein Wert, faellt genau seine
 * Zeile weg — nie ein ganzer Block mit einem Platzhalter darin.
 */
type Activity = {
  id: string;
  date: string;
  title: string;
  type: string;
  distanceKm: number;
  durationMin: number;
  avgHr: number | null;
  avgPaceMinPerKm: number | null;
  source: string;
  /** Garmin-Aufzeichnungen derselben Einheit, die eine andere Zeile fuehrt (mergeDuplicateActivities). */
  garminDabei?: string[] | null;
  /** Kennung beim Anbieter; bei Strava die Aktivitaets-ID fuer "View on Strava". */
  externalId?: string | null;
  coachNote?: string | null;
  startedAt?: string | null;
  avgWatts?: number | null;
  maxWatts?: number | null;
  normalizedWatts?: number | null;
  deviceWatts?: boolean | null;
  calories?: number | null;
  rpe?: number | null;
  feeling?: string | null;
  manualFields?: string[] | null;
  garminDetail?: GarminActivityDetail | null;
  stravaSegments?: StravaSegmentErgebnis[] | null;
  route?: Route | null;
};

function weekdayShort(iso: string): string {
  return new Date(iso + "T12:00:00").toLocaleDateString("de-CH", { weekday: "short" }).slice(0, 2);
}

/**
 * Tempo lesbar — und in der Einheit, die zur Sportart passt.
 *
 * Vorher stand hier `toFixed(2) + " min/km"`: 6.49 min/km sind 6:29, wurden
 * aber als "6.49" gezeigt und von jedem Laeufer als 6:49 gelesen. Bei einer
 * Radfahrt kam "2.89 min/km" heraus statt 20.8 km/h — dieselbe Zahl, die
 * falsche Einheit. `formatPace` (lib/analyticsShaping.ts) existiert seit
 * langem genau dafuer, diese Stelle wurde nur nie umgestellt.
 */
function tempoText(a: Activity): string | null {
  const p = a.avgPaceMinPerKm;
  if (p == null || p <= 0) return null;
  // Jetzt ueber die gemeinsame Funktion: die eigene Rad-Weiche hier deckte
  // Schwimmen nicht ab und liess vor allem den Fall type='other' durch — in
  // Produktion liegt eine Radfahrt mit 28 km/h genau so vor, und die stand
  // hier als "2:08/km".
  return formatTempo(p, a.type);
}

// Kombiniert die "Belastung"-Grafik und die "Letzte Aktivitäten"-Liste in
// einer Client-Komponente, damit beide dasselbe Detail-Popup teilen können:
// ein Balken oder ein Listeneintrag anklicken zeigt alle wichtigen Daten zu
// dieser Einheit (oder allen Einheiten dieses Tages) und erlaubt, dem Coach
// direkt eine Frage dazu zu stellen (übergibt die Frage vorausgefüllt an
// /coach, damit der Athlet sie vor dem Senden noch anpassen kann).
export default function ActivitiesPanel({
  activities,
  last7Dates,
  performanceSettings = null,
  nurListe = false,
  streckeAufUhr = false,
}: {
  activities: Activity[];
  last7Dates: string[];
  performanceSettings?: PerformanceSettings | null;
  /**
   * Nur die Liste, ohne die Belastungsbalken. Das Dashboard zeigt die Last
   * seit dem Trainingsbogen als Wochenbalken dort — die Tagesbalken daneben
   * waeren dieselbe Groesse ein zweites Mal.
   */
  nurListe?: boolean;
  /** «Strecke auf die Uhr» anbieten (streckenMoeglich, lib/garminWeg.ts). */
  streckeAufUhr?: boolean;
}) {
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [detailActivity, setDetailActivity] = useState<Activity | null>(null);
  const [showAll, setShowAll] = useState(false);

  // Die Liste kommt SCHLANK vom Server (getActivities in lib/repo.ts): Runden,
  // Kraftsaetze, Segmente und die Coach-Einordnung tragen nur die neuesten
  // Zeilen. Fuer jede andere holt die Karte die EINE Zeile beim Oeffnen nach —
  // dieselbe Zeile aus derselben Tabelle, nur spaeter. `coachNote === undefined`
  // heisst "nicht geladen", null heisst "geladen, keine Notiz"; der Unterschied
  // ist der ganze Schalter. Bewusst im Klick statt in einem Effekt: ein
  // setState im Effekt loest den Kaskaden-Render aus, den der Linter meldet.
  function openDetail(a: Activity) {
    setDetailActivity(a);
    if (a.coachNote !== undefined) return;
    fetch(`/api/activities/${a.id}`)
      .then((r) => (r.ok ? (r.json() as Promise<Partial<Activity>>) : null))
      .then((voll) => {
        if (!voll) return;
        setDetailActivity((cur) => (cur && cur.id === a.id ? { ...cur, ...voll } : cur));
      })
      .catch(() => {});
  }

  // BELASTUNG IST DAUER, NICHT DISTANZ.
  //
  // Die Grafik summierte Kilometer und hiess trotzdem "Belastung". An echten
  // Daten fielen dadurch zwei Fussballmatches (90 + 45 Min) als Null-Balken
  // heraus, obwohl sie in der Wochenkachel darueber (Stunden) korrekt zaehlten
  // — die Seite widersprach sich also selbst. Distanz ist ueber Sportarten
  // hinweg ohnehin nicht vergleichbar; genau deshalb ist auch das Wochenziel
  // laengst in Stunden.
  const minByDate = new Map<string, number>();
  for (const a of activities) minByDate.set(a.date, (minByDate.get(a.date) ?? 0) + a.durationMin);
  const values = last7Dates.map((d) => minByDate.get(d) ?? 0);
  const max = Math.max(...values, 1);
  const min = Math.min(...values.filter((v) => v > 0), 0);
  const span = max - min || 1;
  const latest = values[values.length - 1];

  const visibleActivities = showAll ? activities : activities.slice(0, 3);
  const activitiesForSelectedDate = selectedDate ? activities.filter((a) => a.date === selectedDate) : [];
  // Kommt alles vom selben Garmin-Geraet, steht es einmal im Kopf; sonst nennt
  // jede Zeile ihre Quelle (lib/garminNennung.ts).
  const imKopf = gemeinsameNennung(visibleActivities);

  return (
    <>
      {!nurListe && (
      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-faint">Belastung · Trainingsdauer</span>
          <span className="tnum text-[12px] text-muted">{latest ? `${Math.round(latest)} Min` : "—"}</span>
        </div>
        <div className="mt-3 flex h-16 items-end gap-1">
          {last7Dates.map((d, i) => {
            const v = values[i];
            return (
              <button
                key={d}
                type="button"
                title={`${d}: ${Math.round(v)} Min — anklicken für Details`}
                onClick={() => v > 0 && setSelectedDate(d)}
                disabled={v === 0}
                className="flex h-full flex-1 items-end disabled:cursor-default"
              >
                <div
                  className={`w-full rounded-[2px] ${i === last7Dates.length - 1 ? "bg-brand" : "bg-brand/30"} ${v > 0 ? "hover:opacity-70" : ""}`}
                  style={{ height: v === 0 ? "2px" : `${15 + 85 * ((v - min) / span)}%` }}
                />
              </button>
            );
          })}
        </div>
        <div className="flex gap-1 border-t border-rule pt-1">
          {last7Dates.map((d) => (
            <span key={d} className="tnum flex-1 text-center text-[10px] text-faint">
              {weekdayShort(d)}
            </span>
          ))}
        </div>
      </div>
      )}

      <section className={nurListe ? "" : "md:col-span-2"}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="abschnitt-titel">Letzte Aktivitäten</h2>
            <GarminNennung text={imKopf} className="mt-0.5" />
          </div>
          {activities.length > 3 && (
            <button type="button" onClick={() => setShowAll((s) => !s)} className="text-xs text-brand hover:underline">
              {showAll ? "Weniger anzeigen" : `Alle anzeigen (${activities.length})`}
            </button>
          )}
        </div>
        {activities.length > 0 ? (
          <ul className="max-h-96 space-y-3 overflow-y-auto">
            {visibleActivities.map((a) => (
              <li key={a.id} className="border-b border-surface-border pb-3 last:border-0 last:pb-0">
                <button type="button" onClick={() => openDetail(a)} className="w-full text-left">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 font-medium hover:text-brand">{a.title}</span>
                    {imKopf ? null : <span className="max-w-[60%] shrink-0 text-right text-xs text-muted">{quelleDerEinheit(a)}</span>}
                  </div>
                  <div className="text-sm text-muted">
                    {a.date} · {a.distanceKm} km · {a.durationMin} Min{a.avgHr ? ` · Ø ${a.avgHr} bpm` : ""}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-sm text-faint">Noch keine Trainings erfasst.</div>
        )}
      </section>

      {selectedDate && !detailActivity && (
        <DayModal
          date={selectedDate}
          activities={activitiesForSelectedDate}
          onClose={() => setSelectedDate(null)}
          onSelectActivity={openDetail}
        />
      )}
      {detailActivity && (
        <ActivityDetailModal
          activity={detailActivity}
          settings={performanceSettings}
          streckeAufUhr={streckeAufUhr}
          onClose={() => {
            setDetailActivity(null);
            setSelectedDate(null);
          }}
        />
      )}
    </>
  );
}

function ModalShell({ title, nennung, onClose, children }: { title: string; /** Garmin als Quelle, direkt unter dem Titel (lib/garminNennung.ts). */ nennung?: string | null; onClose: () => void; children: React.ReactNode }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      role="presentation"
    >
      {/* RADIUS UND UEBERLAUF LIEGEN AUF ZWEI ELEMENTEN, und das ist der ganze
          Punkt: standen sie zusammen auf einem, zeichnete der Browser die
          Bildlaufleiste rechteckig in die Border-Box und schnitt damit die
          beiden rechten Ecken ab — die Karte war links rund und rechts eckig
          (gemeldet am 17.09.2026). Aussen rundet und beschneidet, innen
          scrollt; `min-h-0` erlaubt dem Flex-Kind zu schrumpfen, sonst waere
          der Inhalt abgeschnitten statt scrollbar.

          Der Innenabstand wandert mit nach innen: sonst laege die Leiste
          5 Pixel vom Rand entfernt mitten in der Flaeche. */}
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-surface shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-h-0 overflow-y-auto p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-[family-name:var(--font-display)] text-lg font-semibold">{title}</h3>
              <GarminNennung text={nennung} />
            </div>
            <button type="button" onClick={onClose} className="text-faint hover:text-ink" aria-label="Schliessen">
              ✕
            </button>
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

function DayModal({
  date,
  activities,
  onClose,
  onSelectActivity,
}: {
  date: string;
  activities: Activity[];
  onClose: () => void;
  onSelectActivity: (a: Activity) => void;
}) {
  const imKopf = gemeinsameNennung(activities);
  return (
    <ModalShell title={date} nennung={imKopf} onClose={onClose}>
      <ul className="space-y-2">
        {activities.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => onSelectActivity(a)}
              className="w-full rounded-2xl bg-surface border border-surface-border p-3 text-left text-sm hover:border-brand"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 font-medium">{a.title}</span>
                {imKopf ? null : <span className="max-w-[60%] shrink-0 text-right text-xs text-muted">{quelleDerEinheit(a)}</span>}
              </div>
              <div className="text-muted">
                {a.distanceKm} km · {a.durationMin} Min{a.avgHr ? ` · Ø ${a.avgHr} bpm` : ""}
              </div>
            </button>
          </li>
        ))}
      </ul>
    </ModalShell>
  );
}

/** Startuhrzeit fuer die Anzeige — die Zeitzonen-Falle steckt in lib/time.ts. */
function startZeitText(a: Activity): string | null {
  const zeit = ortszeitAusStempel(a.startedAt ?? a.garminDetail?.startZeit ?? null);
  return zeit ? `${zeit} Uhr` : null;
}

/** Sekunden lesbar: unter einer Stunde "2:48", darueber "1:04:12". */
function dauerText(sek: number): string {
  const s = Math.round(sek);
  const h = Math.floor(s / 3600);
  const min = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  const zwei = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${zwei(min)}:${zwei(rest)}` : `${min}:${zwei(rest)}`;
}

function Zeile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-faint">{label}</dt>
      <dd className="tnum">{children}</dd>
    </>
  );
}

function Block({ titel, nennung, children }: { titel: string; nennung?: string | null; children: React.ReactNode }) {
  return (
    <section className="mt-4 border-t border-surface-border pt-3">
      <h4 className="mb-2 text-[11px] font-medium uppercase tracking-[0.06em] text-faint">{titel}</h4>
      <GarminNennung text={nennung} className="-mt-1.5 mb-2" />
      {children}
    </section>
  );
}

/**
 * Zeit je Zone als Balken.
 *
 * DIE GRENZEN STEHEN DABEI, wo sie vorliegen. Eine nackte Zonennummer sagt
 * nur, wie das Geraet des Athleten eingeteilt ist — mit "Z2 · 120-140 bpm"
 * kann er sie gegen seine eigene Schwelle halten. Die Einheit ist Pflicht:
 * dieselbe Struktur traegt Puls- UND Leistungszonen.
 */
function Zonen({ zonen, einheitLabel }: { zonen: NonNullable<GarminActivityDetail["zonenMinuten"]>; einheitLabel: string }) {
  const gesamt = zonen.reduce((s, z) => s + (z.minuten || 0), 0);
  const max = Math.max(...zonen.map((z) => z.minuten || 0), 1);
  return (
    <div className="space-y-1.5">
      {zonen.map((z) => {
        const anteil = gesamt > 0 ? Math.round((z.minuten / gesamt) * 100) : 0;
        const grenzen = z.von != null && z.bis != null ? `${z.von}–${z.bis} ${z.einheit ?? ""}`.trim() : null;
        return (
          <div key={z.zone} className="flex items-center gap-2 text-xs">
            <span className="w-6 shrink-0 font-medium">Z{z.zone}</span>
            <div className="h-3 flex-1 overflow-hidden rounded bg-surface-2">
              <div className="h-full rounded bg-brand/70" style={{ width: `${Math.max(2, (z.minuten / max) * 100)}%` }} />
            </div>
            <span className="w-24 shrink-0 text-right tnum text-muted">
              {Math.round(z.minuten)} Min · {anteil}%
            </span>
            {grenzen && <span className="hidden w-24 shrink-0 text-right tnum text-faint sm:block">{grenzen}</span>}
          </div>
        );
      })}
      <p className="pt-1 text-[11px] text-faint">Zonen nach der Einteilung deines Geräts ({einheitLabel}).</p>
    </div>
  );
}

function ActivityDetailModal({
  activity,
  settings,
  streckeAufUhr,
  onClose,
}: {
  activity: Activity;
  settings: PerformanceSettings | null;
  streckeAufUhr: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [question, setQuestion] = useState("");

  function askCoach() {
    const q = question.trim();
    if (!q) return;
    const prefill = `Bezogen auf mein Training am ${activity.date} ("${activity.title}", ${activity.distanceKm} km, ${activity.durationMin} Min${activity.avgHr ? `, Ø Puls ${activity.avgHr}` : ""}): ${q}`;
    router.push(`/coach?prefill=${encodeURIComponent(prefill)}`);
  }

  const d = activity.garminDetail ?? null;
  const segmente = activity.stravaSegments ?? [];
  const runden = d?.runden ?? [];
  const kraft = d?.kraftSaetze ?? [];
  const zonen = d?.zonenMinuten?.filter((z) => z.minuten > 0) ?? [];
  const leistungsZonen = d?.leistungsZonenMinuten?.filter((z) => z.minuten > 0) ?? [];
  const start = startZeitText(activity);
  // Von Hand korrigierte Werte sind gegen den Sync geschuetzt (activities.
  // manualFields) — und muessen genau deshalb beschriftet sein: sonst sieht
  // ein bewusst ueberschriebener Wert aus wie eine Messung des Geraets, und
  // beim naechsten Blick fragt sich der Athlet, warum die Uhr etwas anderes
  // sagt als die App.
  const korrigiert = (feld: string) =>
    activity.manualFields?.includes(feld) ? <span className="ml-1 text-xs text-faint">(korrigiert)</span> : null;
  const exec = berechneExecution(
    {
      type: activity.type,
      durationMin: activity.durationMin,
      distanceKm: activity.distanceKm,
      avgHr: activity.avgHr,
      avgWatts: activity.avgWatts ?? null,
      normalizedWatts: activity.normalizedWatts ?? null,
      garminDetail: d,
    },
    settings,
  );
  const hatAusfuehrung =
    exec.intensityFactor != null || exec.variabilityIndex != null || exec.decouplingPct != null || exec.efficiencyFactor != null;
  // Die Spalte zuerst (quellen-agnostisch, seit Migration 0091), das jsonb als
  // Rueckfall fuer aeltere Garmin-Zeilen.
  const kcal = activity.calories ?? d?.kalorien ?? null;
  const stravaLink = stravaAktivitaetUrl(activity);
  const wetter = d?.wetter;
  const wetterText = wetter
    ? [
        wetter.tempC != null ? `${Math.round(wetter.tempC)} °C` : null,
        wetter.gefuehltC != null && wetter.tempC != null && Math.round(wetter.gefuehltC) !== Math.round(wetter.tempC)
          ? `gefühlt ${Math.round(wetter.gefuehltC)} °C`
          : null,
        wetter.wind || null,
        wetter.feuchte != null ? `${Math.round(wetter.feuchte)} % Luftfeuchte` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;

  // Die Quelle steht beim Titel, nicht als letzte Zeile der Tabelle: dort
  // sieht sie nur, wer nach unten rollt.
  const quelle = quelleDerEinheit(activity);
  const mitGarmin = garminDerEinheit(activity).length > 0;

  return (
    <ModalShell title={activity.title} nennung={mitGarmin ? quelle : null} onClose={onClose}>
      {/* Die Strecke ganz oben: sie beantwortet "welche Runde war das" auf
          einen Blick, wofuer man sonst Titel und Distanz zusammenreimen muss.
          `undefined` heisst "noch nicht nachgeladen" — dann steht hier nichts,
          statt faelschlich "keine Strecke" zu behaupten.

          hatSpur() statt einer blossen Vorhandensein-Pruefung: der Vermerk
          "geprueft, keine Spur" (leereRoute in lib/route.ts) ist eine gueltige
          Route mit null Punkten. RouteBild gibt dafuer korrekt null zurueck —
          der Rahmen drumherum wurde bis zum 17.09.2026 trotzdem gerendert, und
          jede Indoor-Einheit trug einen leeren grauen Kasten. */}
      {hatSpur(activity.route) ? (
        <div className="mb-4 overflow-hidden rounded-[10px] bg-surface-2 p-2">
          <RouteBild route={activity.route} aktivitaetId={activity.id} />
        </div>
      ) : null}
      {streckeAufUhr && darfAufUhr(activity.route) ? (
        <div className="-mt-2 mb-4">
          <StreckeAufUhr key={activity.id} senden={() => sendeEinheitStreckeAction(activity.id)} />
        </div>
      ) : null}
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Zeile label="Datum">
          {activity.date}
          {start ? ` · ${start}` : ""}
        </Zeile>
        <Zeile label="Typ">{activity.type}</Zeile>
        <Zeile label="Distanz">
          {activity.distanceKm} km
          {korrigiert("distanceKm")}
        </Zeile>
        <Zeile label="Dauer">
          {activity.durationMin} Min
          {korrigiert("durationMin")}
        </Zeile>
        {activity.avgHr != null && (
          <Zeile label="Ø Puls">
            {activity.avgHr} bpm
            {korrigiert("avgHr")}
          </Zeile>
        )}
        {d?.maxHr != null && <Zeile label="Max. Puls">{d.maxHr} bpm</Zeile>}
        {tempoText(activity) && (
          // km/h heisst Geschwindigkeit (wie tempoMitLabel), ein Lauf Pace, alles
          // andere Tempo — vorher hiess auch ein Schwimmtempo (/100m) "Ø Pace".
          <Zeile label={tempoText(activity)?.endsWith("km/h") ? "Ø Geschwindigkeit" : classifySport(activity.type) === "run" ? "Ø Pace" : "Ø Tempo"}>{tempoText(activity)}</Zeile>
        )}
        {activity.avgWatts != null && (
          <Zeile label="Ø Leistung">
            {activity.avgWatts} W
            {/* Geschaetzte Watt sind eine Modellrechnung aus Tempo, Steigung und
                Gewicht — sie gehoeren beschriftet, sonst liest sie der Athlet
                wie einen Messwert. Fehlt das Feld ganz, wird nichts behauptet. */}
            {activity.deviceWatts === false && <span className="ml-1 text-xs text-faint">(geschätzt)</span>}
            {activity.deviceWatts === true && <span className="ml-1 text-xs text-faint">(gemessen)</span>}
          </Zeile>
        )}
        {activity.normalizedWatts != null && <Zeile label="Normalisiert">{activity.normalizedWatts} W</Zeile>}
        {activity.maxWatts != null && <Zeile label="Max. Leistung">{activity.maxWatts} W</Zeile>}
        {d?.hoehenmeter != null && <Zeile label="Höhenmeter">{Math.round(d.hoehenmeter)} m</Zeile>}
        {d?.trittfrequenz != null && <Zeile label={`Ø ${frequenzName(activity.type)}`}>{Math.round(d.trittfrequenz)} /min</Zeile>}
        {kcal != null && <Zeile label="Kalorien">{Math.round(kcal)} kcal</Zeile>}
        {(d?.trainingseffektAerob != null || d?.trainingseffektAnaerob != null) && (
          <Zeile label="Trainingseffekt">
            {[
              d.trainingseffektAerob != null ? `aerob ${d.trainingseffektAerob.toFixed(1)}` : null,
              d.trainingseffektAnaerob != null ? `anaerob ${d.trainingseffektAnaerob.toFixed(1)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Zeile>
        )}
        {wetterText && <Zeile label="Wetter">{wetterText}</Zeile>}
        {mitGarmin ? null : <Zeile label="Quelle">{quelle}</Zeile>}
      </dl>
      {stravaLink && (
        // Stravas Markenrichtlinien: genau dieser Text, als Link erkennbar
        // (fett, unterstrichen, Strava-Orange) — lib/stravaMarke.ts.
        <p className="text-sm">
          <a href={stravaLink} target="_blank" rel="noopener noreferrer" className="font-semibold underline" style={{ color: STRAVA_ORANGE }}>
            {VIEW_ON_STRAVA}
          </a>
        </p>
      )}

      {(activity.rpe != null || activity.feeling) && (
        <Block titel="Deine Einschätzung">
          {activity.rpe != null && (
            <p className="text-sm">
              <span className="font-medium tnum">RPE {activity.rpe}/10</span>
              <span className="ml-2 text-faint">
                {activity.rpe <= 3 ? "sehr locker" : activity.rpe <= 5 ? "locker" : activity.rpe <= 7 ? "fordernd" : "hart"}
              </span>
            </p>
          )}
          {activity.feeling && <p className="mt-1 text-sm text-muted">{activity.feeling}</p>}
        </Block>
      )}

      {hatAusfuehrung && (
        // Diese Zahlen rechnen wir (lib/execution.ts) — aus Garmins Daten, nicht von Garmin.
        <Block titel="Ausführung" nennung={ausGarminDaten(quellenDerEinheiten([activity]))}>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {exec.intensityFactor != null && <Zeile label="Intensität (IF)">{exec.intensityFactor.toFixed(2)}</Zeile>}
            {exec.variabilityIndex != null && <Zeile label="Gleichmässigkeit (VI)">{exec.variabilityIndex.toFixed(2)}</Zeile>}
            {exec.efficiencyFactor != null && (
              <Zeile label="Effizienz (EF)">
                {exec.efBasis === "watt" ? `${exec.efficiencyFactor.toFixed(2)} W/Schlag` : exec.efficiencyFactor.toFixed(5)}
              </Zeile>
            )}
            {exec.decouplingPct != null && <Zeile label="Aerobe Drift">{exec.decouplingPct.toFixed(1)} %</Zeile>}
          </dl>
          {exec.hinweise.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-muted">
              {exec.hinweise.map((h) => (
                <li key={h}>· {h}</li>
              ))}
            </ul>
          )}
        </Block>
      )}

      {zonen.length > 0 && (
        <Block titel="Zeit in den Pulszonen">
          <Zonen zonen={zonen} einheitLabel="Puls" />
        </Block>
      )}

      {leistungsZonen.length > 0 && (
        <Block titel="Zeit in den Leistungszonen">
          <Zonen zonen={leistungsZonen} einheitLabel="Watt" />
        </Block>
      )}

      {runden.length > 1 && (
        <Block titel={`Runden (${runden.length})`}>
          <details>
            <summary className="cursor-pointer text-xs text-brand hover:underline">Runden anzeigen</summary>
            <table className="mt-2 w-full text-xs tnum">
              <thead className="text-faint">
                <tr>
                  <th className="py-1 text-left font-medium">#</th>
                  <th className="py-1 text-right font-medium">Distanz</th>
                  <th className="py-1 text-right font-medium">Zeit</th>
                  <th className="py-1 text-right font-medium">Tempo</th>
                  <th className="py-1 text-right font-medium">Puls</th>
                </tr>
              </thead>
              <tbody>
                {runden.map((r, i) => (
                  <tr key={i} className="border-t border-surface-border">
                    <td className="py-1">{i + 1}</td>
                    <td className="py-1 text-right">{r.distanzM != null ? `${(r.distanzM / 1000).toFixed(2)} km` : "—"}</td>
                    <td className="py-1 text-right">{r.sekunden != null ? dauerText(r.sekunden) : "—"}</td>
                    <td className="py-1 text-right">
                      {r.paceMinProKm != null ? formatTempo(r.paceMinProKm, activity.type) : "—"}
                    </td>
                    <td className="py-1 text-right">{r.puls != null ? `${r.puls}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </Block>
      )}

      {segmente.length > 0 && (
        <Block titel={`Strava-Segmente (${segmente.length})`}>
          <details>
            <summary className="cursor-pointer text-xs text-brand hover:underline">Segmente anzeigen</summary>
            <ul className="mt-2 space-y-2 text-xs">
              {segmente.map((s, i) => (
                <li key={`${s.name}-${i}`} className="border-t border-surface-border pt-2 first:border-0 first:pt-0">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{s.name}</span>
                    {s.prRang != null && s.prRang <= 3 && (
                      <span className="shrink-0 rounded-full bg-brand-tint px-2 py-0.5 text-[10px] font-semibold text-ink">
                        {s.prRang === 1 ? "Bestzeit" : `${s.prRang}. beste`}
                      </span>
                    )}
                  </div>
                  <div className="tnum text-muted">
                    {(s.distanzM / 1000).toFixed(2)} km · {dauerText(s.sekunden)}
                    {s.steigungProzent != null ? ` · ${s.steigungProzent.toFixed(1)} %` : ""}
                    {s.puls != null ? ` · ${s.puls} bpm` : ""}
                    {s.watt != null ? ` · ${s.watt} W` : ""}
                  </div>
                </li>
              ))}
            </ul>
            {/* Der Rang ist eine Momentaufnahme vom Upload, kein Live-Rang —
                Strava schreibt ihn beim Hochladen fest. Das gehoert dazu, sonst
                liest der Athlet "Bestzeit" als "ist es heute noch". */}
            <p className="mt-2 text-[11px] text-faint">Rang von Strava beim Hochladen berechnet.</p>
          </details>
        </Block>
      )}

      {kraft.length > 0 && (
        <Block titel={`Sätze (${kraft.length})`}>
          <details>
            <summary className="cursor-pointer text-xs text-brand hover:underline">Sätze anzeigen</summary>
            <ul className="mt-2 space-y-1 text-xs tnum">
              {kraft.map((s, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span>{s.uebung ?? `Satz ${i + 1}`}</span>
                  <span className="text-muted">
                    {[
                      s.wiederholungen != null ? `${s.wiederholungen}×` : null,
                      s.gewichtKg != null ? `${s.gewichtKg} kg` : null,
                      s.dauerSek != null ? dauerText(s.dauerSek) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </Block>
      )}

      {activity.coachNote && (
        <div className="mt-4 rounded-2xl border border-[color:var(--brand-line)] bg-brand-tint p-3 text-sm text-ink">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-[0.06em] text-brand">Rückmeldung vom Coach</p>
          <p className="whitespace-pre-wrap">
            <FormatierterText text={activity.coachNote} />
          </p>
        </div>
      )}

      {/* Was Sniixx in die Strava-Beschreibung geschrieben hat — laedt sich
          selbst und zeigt nichts, wenn die Einheit nicht auf Strava liegt.
          Den Link "View on Strava" nur, wenn die Karte ihn oben nicht schon
          traegt (dort nur fuer Zeilen, die selbst von Strava stammen). */}
      <StravaBeschreibungBlock key={activity.id} activityId={activity.id} zeigeLink={!stravaLink} />

      <div className="mt-4 border-t border-surface-border pt-4">
        <label className="mb-1 block text-xs text-faint">Frage zu dieser Einheit an den Coach</label>
        <div className="flex gap-2">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && askCoach()}
            placeholder="z.B. War das Tempo passend für meine Vorbereitung?"
            className="feld flex-1"
          />
          <button
            type="button"
            onClick={askCoach}
            disabled={!question.trim()}
            className="knopf"
          >
            Fragen
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
