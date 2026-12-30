/**
 * Die Ernaehrungsseite in der Klartext-Sprache des Dashboards.
 *
 * Eine Schlagzeile, die sagt, wo der Athlet heute steht; dann die Bilanz
 * des Tages gegen den Bedarf, die Eintraege dahinter, das Erfassen, die
 * letzten sieben Tage, und ganz unten, woher der Bedarf kommt. Keine Reiter
 * mehr (Foto / Speicher, Heute / 7 Tage) — alles steht untereinander, in der
 * Reihenfolge, in der man es braucht.
 *
 * DIE DATEN KOMMEN VON EINER STELLE: getNutritionSummary (lib/nutritionStore.ts)
 * — dieselbe Aggregation, die auch der Coach und der abendliche Naehrstoff-
 * Check sehen. Die Seite rechnet nichts nach; die Schlagzeile ordnet nur
 * (lib/ernaehrungKlartext.ts, ohne Datenbank testbar).
 */

import { redirect } from "next/navigation";
import { deriveNutritionTargetsAction } from "@/lib/actions";
import Erklaerung from "@/components/Erklaerung";
import GarminNennung from "@/components/GarminNennung";
import { ERKLAERUNG } from "@/lib/erklaerungen";
import { requireExistingUser } from "@/lib/auth";
import { zielOhneEinrichtung } from "@/lib/mcp/einstieg";
import { bedarfKoerperQuellen, getNutritionSummary, type NutritionSummary } from "@/lib/nutritionStore";
import { EIGENE_ANGABEN, KEINE_QUELLEN, ausGarminDaten, quellenAusNamen, vereineQuellen } from "@/lib/garminNennung";
import { getAthleteProfile } from "@/lib/repo";
import { todayIsoIn } from "@/lib/time";
import { ernaehrungSchlagzeile, tausender } from "@/lib/ernaehrungKlartext";
import { Abschnitt, Kennzahlen, Leer } from "@/components/analytics/klartext/Rahmen";
import { Hinweis } from "@/components/dashboard/Bausteine";
import SubmitButton from "@/components/SubmitButton";
import FotoErfassung from "@/components/ernaehrung/FotoErfassung";
import BedarfNachziehen from "@/components/ernaehrung/BedarfNachziehen";
import { SichtHinweis } from "@/components/SichtHinweis";
import { ladeSicht } from "@/lib/sichtgrenze";
import Wochenplan from "@/components/ernaehrung/Wochenplan";
import EssplanAngaben from "@/components/ernaehrung/EssplanAngaben";
import EssplanErstellen from "@/components/ernaehrung/EssplanErstellen";
import { ladeAktuellenEssplan } from "@/lib/essplanRepo";
import {
  datumKurz,
  hatVorlieben,
  KEIN_PLAN,
  laeuftGerade,
  lesePersonen,
  leseVersandtag,
  VERSAND_AB_STUNDE,
  VERSANDTAG_NAMEN,
  vorliebenZeile,
  zeitraumText,
} from "@/lib/essplan";

export const metadata = { title: "Ernährung" };
// Der Knopf "Wochenplan erstellen" stoesst im Hintergrund an. Nur ohne
// Hintergrund-Weg (lokal ohne Geheimnis) laeuft der Plan direkt in der
// Server-Aktion — dann unter DIESER Frist (bis zu zwei Modellaufrufe mit
// sieben Tagen Ausgabe).
export const maxDuration = 300;

const knopfPrimaer =
  "knopf";
const knopfLeise = "knopf-zweit";

/**
 * "Samstag, 5. September" fuer den Kopf, "Sa 05.09." fuer die Tagesliste.
 * Die Kurzform bewusst ohne Komma und Punkt hinter dem Wochentag: "So., 30.08."
 * brach in der 4.6-rem-Spalte auf dem Handy um.
 */
function tagText(iso: string, lang = false): string {
  const [y, m, d] = iso.split("-").map(Number);
  const datum = new Date(Date.UTC(y, m - 1, d));
  if (lang) return datum.toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const wochentag = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][datum.getUTCDay()];
  return `${wochentag} ${String(d).padStart(2, "0")}.${String(m).padStart(2, "0")}.`;
}

export default async function ErnaehrungPage() {
  const user = await requireExistingUser();
  // Ohne Coach der Stand bis zum Ende des Syncs (lib/sichtgrenze.ts): kein
  // Tagesbedarf aus dem Training von heute, und keiner wird nachgezogen.
  const sicht = await ladeSicht(user.sub);
  const [summary, profile, quellenKoerper] = await Promise.all([
    getNutritionSummary(user.sub, { sicht }),
    getAthleteProfile(user.sub),
    bedarfKoerperQuellen(user.sub, sicht),
  ]);
  // Wie Dashboard, /plan und /analytics: vor dem Abschluss der Einrichtung gibt
  // es hier nichts — auch nicht für ein Konto, das nur Sniixx in KI-Apps nutzt.
  if (!profile.coachIntroCompleted) redirect(await zielOhneEinrichtung(user.sub, profile));
  const heuteIso = todayIsoIn(profile.timezone);
  // Der Plan, der heute gilt — dieselbe Abfrage wie der Coach-Kontext
  // (ladeAktuellenEssplan), damit Seite und Chat denselben Plan meinen.
  const essplan = await ladeAktuellenEssplan(user.sub, heuteIso).catch(() => null);
  const versandtag = leseVersandtag(profile.essplanVersandtag);
  const spur = profile.essplanSpur;
  const planFehler = spur?.status === "fehler" && spur.start && (!essplan || essplan.start < spur.start) ? spur : null;
  const laeuft = laeuftGerade(spur);
  const bedarf = summary.todayTarget;
  const kopf = ernaehrungSchlagzeile({ heute: summary.today, bedarf });
  const heuteEintraege = summary.days.length > 0 ? summary.days[summary.days.length - 1].eintraege : [];
  const quellen = [...new Set(heuteEintraege.map((e) => e.quelle))];
  // Im Bedarf stecken Gewicht, Schritte und die Einheiten von heute: kommen sie
  // von einer Garmin-Uhr, steht das bei der Zahl (lib/garminNennung.ts). Einmal
  // unter der Schlagzeile fuer die ganze Seite, denn schon sie nennt den Bedarf —
  // und unten noch einmal bei "Dein Bedarf".
  const nennungBedarf = ausGarminDaten(vereineQuellen(EIGENE_ANGABEN, quellenKoerper, bedarf ? summary.quellenHeute : KEINE_QUELLEN));

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-9">
      {/* ── KOPF ─────────────────────────────────────────────────────────── */}
      <header className="rise rise-1">
        <p className="mb-2 text-[12.5px] text-muted">
          {tagText(heuteIso, true)} · {summary.today.entries} {summary.today.entries === 1 ? "Mahlzeit" : "Mahlzeiten"}
          {quellen.length > 0 ? ` · aus ${quellen.join(", ")}` : ""}
        </p>
        <h1 className="font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">
          <span className="text-brand [text-decoration-color:color-mix(in_srgb,var(--brand)_45%,transparent)] [text-decoration-line:underline] [text-decoration-style:dotted] [text-decoration-thickness:2px] [text-underline-offset:7px]">
            {kopf.kopf}
          </span>{" "}
          {kopf.rest}
        </h1>
        <GarminNennung text={bedarf || summary.baseTargets ? nennungBedarf : null} className="mt-2" />
        <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted">
          Fotografiere dein Essen, erzähl es dem Coach oder lass Cronometer liefern — alles landet hier, und der Bedarf
          richtet sich nach dem, was du heute trainierst.
        </p>
      </header>

      {/* Ohne diesen Satz sieht der Athlet eine Summe, die zu seinen eigenen
          Eintraegen nicht passt, und haelt das Loggen fuer kaputt — genau der
          gemeldete Fall vom 29.08. (594-kcal-Teilbilanz aus Cronometer). */}
      {summary.bilanzHinweisHeute && (
        <div className="rise rise-1">
          <Hinweis art="warnung">{summary.bilanzHinweisHeute}</Hinweis>
        </div>
      )}
      {sicht.bis && (
        <div className="rise rise-1">
          <SichtHinweis sicht={sicht} />
        </div>
      )}

      {/* ── HEUTE ────────────────────────────────────────────────────────── */}
      <div className="rise rise-2">
        <Abschnitt
          id="heute"
          titel="Heute"
          meta={bedarf ? `Bedarf ${tausender(bedarf.calories)} kcal` : summary.baseTargets && !sicht.bis ? "Bedarf wird berechnet" : "kein Tagesziel"}
          satz={
            bedarf
              ? `Gegessen gegen den Bedarf für heute — ${bedarf.trainingSummary.replace(/\n/g, " ")}`
              : "Gegessen heute. Ein Bedarf steht erst, wenn dein Coach Tagesziele abgeleitet hat — ganz unten."
          }
        >
          <BedarfNachziehen stale={summary.todayTargetStale && !sicht.bis} />
          {summary.today.entries === 0 ? (
            <Leer text="Heute noch nichts erfasst. Jede fotografierte oder im Chat erwähnte Mahlzeit steht dann hier." />
          ) : (
            <>
              <Bilanz heute={summary.today} bedarf={bedarf} rest={summary.remainingToday} />
              <EintragsListe eintraege={heuteEintraege} />
            </>
          )}
        </Abschnitt>
      </div>

      {/* ── WOCHENPLAN ───────────────────────────────────────────────────── */}
      {/* Der Plan fuer die sieben Tage ab dem Versandtag (lib/essplan.ts).
          Darunter, was er isst und wann der Plan kommt — dieselben Felder wie
          im Schritt "Ueber dich" der Einrichtung. */}
      <div className="rise rise-2">
        <Abschnitt
          id="wochenplan"
          titel="Wochenplan"
          meta={essplan ? zeitraumText(essplan.start) : undefined}
          nennung={ausGarminDaten(vereineQuellen(EIGENE_ANGABEN, essplan?.grundlage.quellen ?? KEINE_QUELLEN))}
          satz={
            essplan
              ? `Sieben Tage, abgestimmt auf dein Training${essplan.grundlage.proteinZielG != null ? ` — Proteinziel ${essplan.grundlage.proteinZielG} g pro Tag (${essplan.grundlage.proteinHerkunft})` : ""}. Energie und Trinkmenge sind aus den Einheiten jedes Tages gerechnet.`
              : versandtag && versandtag !== KEIN_PLAN
                ? `Kommt jeden ${VERSANDTAG_NAMEN[versandtag]} ab ${VERSAND_AB_STUNDE} Uhr und gilt für die sieben Tage ab dann — oder du erstellst ihn jetzt.`
                : "Einmal pro Woche ein Essplan für die nächsten sieben Tage, abgestimmt auf dein Training — mit Portionen, Proteinziel, Trinkmenge und Einkaufsliste."
          }
        >
          {planFehler ? (
            <div className="mb-4">
              <Hinweis art="warnung">
                Der Plan ab {datumKurz(planFehler.start!)} konnte nicht erstellt werden: {planFehler.grund ?? "ohne Grund"}
              </Hinweis>
            </div>
          ) : null}
          {essplan ? (
            <Wochenplan plan={essplan} heute={heuteIso} personenEingestellt={lesePersonen(profile.ernaehrungVorlieben?.personen) ?? 1} />
          ) : (
            <Leer text="Noch kein Plan für diese Woche." />
          )}
          <EssplanErstellen hatPlan={Boolean(essplan)} laeuft={laeuft} />
          <details className="group mt-6 border-t border-hairline pt-4" open={!hatVorlieben(profile.ernaehrungVorlieben) || versandtag == null}>
            <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-4 gap-y-1 [&::-webkit-details-marker]:hidden">
              <span className="text-[13.5px] font-medium text-ink">Was du isst und wann der Plan kommt</span>
              <span className="text-[12px] text-muted">
                {vorliebenZeile(profile.ernaehrungVorlieben)}
                {versandtag && versandtag !== KEIN_PLAN ? ` · jeden ${VERSANDTAG_NAMEN[versandtag]}` : versandtag === KEIN_PLAN ? " · kein Wochenplan" : ""}
              </span>
            </summary>
            <div className="mt-4">
              <EssplanAngaben versandtag={profile.essplanVersandtag} vorlieben={profile.ernaehrungVorlieben} />
            </div>
          </details>
        </Abschnitt>
      </div>

      {/* ── ERFASSEN ─────────────────────────────────────────────────────── */}
      <div className="rise rise-2">
        <Abschnitt
          id="erfassen"
          titel="Erfassen"
          satz="Ein Foto reicht — Portion und Nährwerte schätzt der Coach, gewogene Zutaten kommen aus der Nährwertdatenbank. Oder du sagst es ihm im Chat: „zwei Teller Spaghetti“ genügt."
        >
          <FotoErfassung />
        </Abschnitt>
      </div>

      {/* ── DIE LETZTEN 7 TAGE ───────────────────────────────────────────── */}
      <div className="rise rise-3">
        <Abschnitt
          id="woche"
          titel="Die letzten 7 Tage"
          info={ERKLAERUNG.wocheKalorien()}
          meta={
            summary.week.entries > 0
              ? `${tausender(summary.week.calories)} kcal · ${summary.week.entries} ${summary.week.entries === 1 ? "Mahlzeit" : "Mahlzeiten"}`
              : undefined
          }
          satz={
            summary.baseTargets?.calories
              ? `Kalender-Tage in deiner Zeitzone. Als Massstab der Balken gilt dein ruhiger Tag (${tausender(summary.baseTargets.calories)} kcal) — an Trainingstagen darf es darüber liegen.`
              : "Kalender-Tage in deiner Zeitzone. Ein Tag klappt auf, wenn etwas erfasst ist."
          }
          // Die Zeilen zeigen nur Summen: wessen Tagesbilanz darin steckt, saehe man erst aufgeklappt.
          nennung={ausGarminDaten(quellenAusNamen(summary.days.flatMap((d) => d.eintraege.map((e) => e.quelle))), "Garmin Connect")}
        >
          {summary.week.entries === 0 ? (
            <Leer text="In den letzten 7 Tagen wurde nichts erfasst." />
          ) : (
            <WochenTage days={summary.days} massstab={summary.baseTargets?.calories ?? null} />
          )}
        </Abschnitt>
      </div>

      {/* ── DEIN BEDARF ──────────────────────────────────────────────────── */}
      <div className="rise rise-4">
        <Abschnitt
          id="bedarf"
          titel="Dein Bedarf"
          meta={summary.baseTargets ? "vom Coach abgeleitet" : undefined}
          nennung={summary.baseTargets ? nennungBedarf : null}
          satz="Ein Basiswert für einen ruhigen Tag, und daraus jeden Tag neu der Bedarf für genau dieses Training — mit Gewicht, Grösse und Alter aus deinem Profil gerechnet, ohne sie geschätzt."
        >
          {summary.baseTargets ? (
            <div className="space-y-4">
              <Kennzahlen
                klein
                zellen={[
                  {
                    label: "Ruhiger Tag",
                    info: ERKLAERUNG.bedarfRuhig(),
                    wert: summary.baseTargets.calories != null ? tausender(summary.baseTargets.calories) : null,
                    einheit: "kcal",
                    notiz: makroZeile(summary.baseTargets),
                    leerGrund: "Noch nicht berechnet",
                  },
                  {
                    label: "Heute",
                    info: ERKLAERUNG.bedarfHeute(),
                    wert: bedarf ? tausender(bedarf.calories) : null,
                    einheit: "kcal",
                    notiz: bedarf ? makroZeile(bedarf) : null,
                    leerGrund: "Wird berechnet",
                  },
                ]}
              />
              {bedarf?.rationale && <p className="max-w-[80ch] text-[13px] leading-snug text-muted">{bedarf.rationale}</p>}
              {summary.baseTargets.rationale && (
                <p className="max-w-[80ch] text-[12px] leading-snug text-faint">Basiswert: {summary.baseTargets.rationale}</p>
              )}
              <form action={deriveNutritionTargetsAction}>
                <SubmitButton pendingText="Coach rechnet…" className={knopfLeise}>
                  Ziele neu berechnen
                </SubmitButton>
              </form>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="max-w-[80ch] text-[13.5px] leading-relaxed text-muted">
                Noch keine Tagesziele. Dein Coach leitet Richtwerte für Kalorien und Makronährstoffe aus Sportart, Umfang
                und Saisonziel ab — ohne Ziele zeigt diese Seite nur die Summen.
              </p>
              <form action={deriveNutritionTargetsAction}>
                <SubmitButton pendingText="Coach rechnet…" className={knopfPrimaer}>
                  Tagesziele ableiten lassen
                </SubmitButton>
              </form>
            </div>
          )}
        </Abschnitt>
      </div>
    </div>
  );
}

function makroZeile(m: { carbs?: number | null; protein?: number | null; fat?: number | null }): string {
  return `${m.carbs ?? "–"} g KH · ${m.protein ?? "–"} g Protein · ${m.fat ?? "–"} g Fett`;
}

/**
 * Die Tagesbilanz: vier Zellen, jede mit grosser Zahl, dem Ziel daneben und
 * einem duennen Balken darunter. Ueber 115 % wird der Balken zur Warnfarbe —
 * ein Tag ueber dem Bedarf ist eine Aussage, kein Alarm.
 */
function Bilanz({
  heute,
  bedarf,
  rest,
}: {
  heute: NutritionSummary["today"];
  bedarf: NutritionSummary["todayTarget"];
  rest: NutritionSummary["remainingToday"];
}) {
  const zellen: { label: string; wert: number; ziel: number | null; einheit: string; fehlt: number | null }[] = [
    { label: "Kalorien", wert: heute.calories, ziel: bedarf?.calories ?? null, einheit: "kcal", fehlt: rest?.calories ?? null },
    { label: "Kohlenhydrate", wert: heute.carbs, ziel: bedarf?.carbs ?? null, einheit: "g", fehlt: rest?.carbs ?? null },
    { label: "Protein", wert: heute.protein, ziel: bedarf?.protein ?? null, einheit: "g", fehlt: rest?.protein ?? null },
    { label: "Fett", wert: heute.fat, ziel: bedarf?.fat ?? null, einheit: "g", fehlt: rest?.fat ?? null },
  ];
  return (
    <dl className="mb-4 grid grid-cols-2 gap-x-5 gap-y-5 sm:grid-cols-4 sm:gap-x-0">
      {zellen.map((z, i) => {
        const anteil = z.ziel && z.ziel > 0 ? z.wert / z.ziel : null;
        const ueber = anteil != null && anteil >= 1.15;
        return (
          <div key={z.label} className={i > 0 ? "sm:border-l sm:border-hairline sm:pl-5" : "sm:pr-5"}>
            <dt className="mb-1 text-[12.5px] text-muted">
              {z.label}
              {i === 0 ? <Erklaerung zu="Gegessen heute" {...ERKLAERUNG.kalorienHeute()} /> : null}
            </dt>
            <dd>
              <span className="flex items-baseline gap-1">
                <span className="tnum font-[family-name:var(--font-display)] text-[26px] font-bold leading-none text-ink">
                  {z.einheit === "kcal" ? tausender(z.wert) : z.wert}
                </span>
                <span className="text-[12.5px] text-muted">
                  {z.ziel != null ? `/ ${z.einheit === "kcal" ? tausender(z.ziel) : z.ziel} ` : ""}
                  {z.einheit}
                </span>
              </span>
              {anteil != null && (
                <span aria-hidden="true" className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <span
                    className={`block h-full rounded-full ${ueber ? "bg-amber-500" : "bg-ink"}`}
                    style={{ width: `${Math.min(100, anteil * 100)}%` }}
                  />
                </span>
              )}
              {z.fehlt != null && (
                <span className="mt-1.5 block text-[12px] leading-snug text-muted">
                  {z.fehlt > 0 ? `noch ${z.einheit === "kcal" ? tausender(z.fehlt) : z.fehlt} ${z.einheit}` : ueber ? "über dem Bedarf" : "gedeckt"}
                </span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * Die einzelnen Eintraege des Tages. Die Quelle steht dabei, weil sie
 * erklaert, wie genau die Zahl ist: "Foto" und "Chat" sind Schaetzungen des
 * Coachs aus Bild bzw. Beschreibung, "Cronometer" ist eine gewogene
 * Tagessumme. Ohne diesen Unterschied wirken alle drei gleich verbindlich.
 */
function EintragsListe({ eintraege }: { eintraege: NutritionSummary["days"][number]["eintraege"] }) {
  if (eintraege.length === 0) return null;
  return (
    <div className="border-t border-hairline pt-1">
      <ul className="divide-y divide-hairline">
        {eintraege.map((e) => (
          <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2">
            <span className="min-w-0 flex-1 basis-[12rem]">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="tnum text-[11.5px] text-faint">{e.zeit}</span>
                <span className="text-[13.5px] text-ink">{e.gericht}</span>
                <span className="text-[10.5px] uppercase tracking-[0.06em] text-faint">{e.quelle}</span>
              </span>
              <span className="tnum block text-[12px] text-muted">
                {e.carbs} g KH · {e.protein} g Protein · {e.fat} g Fett
              </span>
              {e.naehrstoffe ? <span className="tnum block text-[12px] text-faint">{e.naehrstoffe}</span> : null}
            </span>
            <span className="tnum shrink-0 text-[13.5px] text-ink">{e.calories} kcal</span>
          </li>
        ))}
      </ul>
      <p className="pt-2 text-[12px] text-faint">Stimmt etwas nicht? Sag es dem Coach im Chat — er korrigiert oder löscht den Eintrag.</p>
    </div>
  );
}

/** Ein Tag je Zeile, der Balken gegen den ruhigen Tag; ein Tipp klappt die Eintraege auf. */
function WochenTage({ days, massstab }: { days: NutritionSummary["days"]; massstab: number | null }) {
  const max = Math.max(massstab ?? 0, 1, ...days.map((d) => d.totals.calories));
  return (
    <ol className="divide-y divide-hairline">
      {days.map((d) => (
        <li key={d.date}>
          <details className="group">
            <summary
              className={[
                "flex list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden",
                d.eintraege.length > 0 ? "cursor-pointer" : "cursor-default",
              ].join(" ")}
            >
              <span className="tnum w-[4.6rem] shrink-0 text-[11.5px] text-faint">{tagText(d.date)}</span>
              <span aria-hidden="true" className="relative block h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-2">
                <span className="block h-full rounded-full bg-brand" style={{ width: `${(d.totals.calories / max) * 100}%` }} />
                {massstab != null && massstab < max && (
                  <span className="absolute inset-y-0 w-px bg-ink/40" style={{ left: `${(massstab / max) * 100}%` }} />
                )}
              </span>
              <span className="tnum w-[5.2rem] shrink-0 text-right text-[13px] text-ink">
                {d.totals.entries === 0 ? <span className="text-faint">—</span> : `${tausender(d.totals.calories)} kcal`}
              </span>
              {d.eintraege.length > 0 && (
                <span aria-hidden="true" className="shrink-0 text-[11px] text-faint transition-transform group-open:rotate-90">
                  ›
                </span>
              )}
            </summary>
            {d.eintraege.length > 0 && (
              <ul className="mb-2 space-y-0.5 pl-[5.35rem] text-[12px] text-muted">
                {d.eintraege.map((e) => (
                  <li key={e.id} className="flex justify-between gap-3">
                    <span className="min-w-0 truncate">
                      <span className="tnum text-[11px] text-faint">{e.zeit}</span> {e.gericht}
                    </span>
                    <span className="tnum shrink-0">{e.calories} kcal</span>
                  </li>
                ))}
              </ul>
            )}
          </details>
        </li>
      ))}
    </ol>
  );
}
