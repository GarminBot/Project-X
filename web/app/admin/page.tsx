// /admin — das Dashboard des Betreibers.
//
// Bis zum 24.09.2026 stand hier die ganze Engine- und Betriebsansicht:
// siebenundzwanzig Abschnitte untereinander, die Kosten nur für den oben
// gewählten Athleten. Wunsch des Betreibers: "90% brauche ich nicht … es soll
// eher wie ein dashboard sein nicht wie jetzt so ein text nach dem anderen."
// Gewählt aus drei Entwürfen: Kennzahlen oben, darunter eine Zeile je Konto,
// dann die Kacheln für Runclubs, Übungsvideos, Einladungen und Gefahrenzone.
//
// Alles andere steht unverändert auf /admin/technik (Link oben rechts). Die
// Rechnung hinter den Zahlen liegt in lib/adminUebersicht.ts, damit ein Test
// sie ohne Datenbank prüfen kann.

import Link from "next/link";
import type { ReactNode } from "react";
import { requireAdmin } from "@/lib/auth";
import { hatAdminZugang, rollenBeschriftung } from "@/lib/rollen";
import { TAKT_GRENZE_MIN, alterMinuten, lesePuls } from "@/lib/heartbeat";
import { ladeKontenFuerAdmin } from "@/lib/repo";
import { leseKostenJeKonto, leseVormonatsKosten, monatsStart } from "@/lib/usage";
import { gesamtlage, NOTBREMSE_USD } from "@/lib/budget";
import { probezeitAktiv, probezeitLage, probezeitText } from "@/lib/probezeit";
import { einrichtungsStand } from "@/lib/einrichten";
import { listeEinladungen, SPEZIAL_ART } from "@/lib/invites";
import { BONUS_TAGE, chfText, HALTEFRIST_TAGE, SPEZIAL_BELOHNUNG_RAPPEN, SPEZIAL_WERBER_TAGE, spezialcodeStand } from "@/lib/empfehlungen";
import { AKTIONSCODES, gueltigBisText } from "@/lib/aktionscodes";
import { zaehleAktionscodeAnmeldungen } from "@/lib/codeEinloesen";
import { ladeNaechsteClubLaeufe, ladeRunclubsFuerAdmin } from "@/lib/runclubRepo";
import { zaehleVideoAenderungen } from "@/lib/uebungVideoRepo";
import { todayIsoIn, todayIsoZurich } from "@/lib/time";
import { freischaltungNachricht, vorschlagBis } from "@/lib/freischaltung";
import { vorname } from "@/lib/vorname";
import { publicAppUrl } from "@/lib/appUrl";
import {
  beendeSpezialcodeAction,
  deleteAthleteAction,
  erzeugeEinladungAction,
  erzeugeSpezialcodeAction,
  setzeFreischaltungAction,
  widerrufeEinladungAction,
} from "@/lib/adminActions";
import {
  KONTO_FILTER,
  betrag,
  kontoGruppe,
  kostenZeilen,
  kurzStatus,
  laufText,
  mitZusatz,
  monatsName,
  prognoseMonatsende,
  startFilter,
  taktLage,
  ungefaehr,
  vormonatsStart,
  warnungen,
  zaehleGruppen,
  type StatusTon,
} from "@/lib/adminUebersicht";
import SubmitButton from "@/components/SubmitButton";
import FreischaltungBis from "@/components/admin/FreischaltungBis";
import KontenFilter from "@/components/admin/KontenFilter";
import { Hinweis } from "@/components/dashboard/Bausteine";

export const metadata = { title: "Admin" };

const KARTE = "min-w-0 rounded-[10px] border border-hairline bg-surface px-4 py-3.5 sm:px-5";
const KARTEN_TITEL = "text-[14px] font-medium text-ink";
const TEXTLINK = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";
const EINGABE =
  "feld-klein";
const KNOPF_PRIMAER =
  "knopf-klein";
const KNOPF_KLEIN =
  "inline-flex h-7 items-center rounded-[8px] border border-rule bg-surface px-2.5 text-[12px] font-semibold text-ink transition-colors hover:border-ink";

const TON_KLASSE: Record<StatusTon, string> = {
  gut: "text-emerald-700 dark:text-emerald-400",
  neutral: "text-muted",
  warn: "text-amber-700 dark:text-amber-400",
  schlecht: "text-rose-700 dark:text-rose-400",
};

/** Eine Kennzahl oben: Beschriftung, Zahl, eine Zeile Zusammenhang — optional ein Messbalken. */
function Kachel({ label, wert, unter, meter }: { label: string; wert: string; unter: string; meter?: number }) {
  const farbe = meter == null ? "" : meter >= 1 ? "bg-rose-500" : meter >= 0.8 ? "bg-amber-500" : "bg-emerald-500";
  return (
    <div className="min-w-0 rounded-[10px] bg-surface-2 px-3.5 py-3">
      <p className="text-[12px] leading-snug text-muted">{label}</p>
      <p className="tnum mt-0.5 truncate font-[family-name:var(--font-display)] text-[24px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[26px]">
        {wert}
      </p>
      {meter != null && (
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-brand/15" aria-hidden>
          <div className={`h-full rounded-full ${farbe}`} style={{ width: `${Math.max(1, Math.min(100, Math.round(meter * 100)))}%` }} />
        </div>
      )}
      <p className="mt-1 truncate text-[12px] text-faint">{unter}</p>
    </div>
  );
}

function KartenKopf({ titel, rechts, id }: { titel: ReactNode; rechts?: ReactNode; id: string }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id={id} className={KARTEN_TITEL}>
        {titel}
      </h2>
      {rechts}
    </div>
  );
}

export default async function AdminDashboard({
  searchParams,
}: {
  searchParams: Promise<{
    u?: string;
    gespeichert?: string;
    fehler?: string;
    geloescht?: string;
    loeschFehler?: string;
    einladung?: string;
    freischaltung?: string;
  }>;
}) {
  const admin = await requireAdmin();
  const { u, gespeichert, fehler, geloescht, loeschFehler, einladung, freischaltung } = await searchParams;
  // Fuer den Vorschlag der Freischaltungs-Nachricht (lib/freischaltung.ts).
  const appHost = new URL(publicAppUrl()).host;

  const heute = todayIsoZurich();
  const start = monatsStart();
  const [konten, kostenJeKonto, gesamt, vormonat, einladungen, clubs, taktPuls, videos, aktionsAnmeldungen, spezialcodes] = await Promise.all([
    ladeKontenFuerAdmin(),
    leseKostenJeKonto(),
    gesamtlage(),
    leseVormonatsKosten(),
    listeEinladungen(),
    ladeRunclubsFuerAdmin(),
    lesePuls("tick-extern"),
    // Scheitert die Zaehlung, bleibt die Seite stehen und die Kachel sagt es.
    zaehleVideoAenderungen().catch(() => null),
    zaehleAktionscodeAnmeldungen().catch(() => null),
    spezialcodeStand().catch(() => null),
  ]);
  const naechsteLaeufe = await ladeNaechsteClubLaeufe(
    clubs.map((c) => c.id),
    heute,
  );

  // ── Rechnung (lib/adminUebersicht.ts) ────────────────────────────────────
  const monat = monatsName(start);
  const vormonatName = monatsName(vormonatsStart(start));
  const prognose = prognoseMonatsende(gesamt.ausgegebenUsd, start, new Date());
  const zeilen = kostenZeilen(mitZusatz(konten), kostenJeKonto);
  const schnitt = konten.length > 0 ? gesamt.ausgegebenUsd / konten.length : 0;
  const mitglieder = clubs.reduce((s, c) => s + c.mitglieder, 0);
  const takt = taktLage(alterMinuten(taktPuls), TAKT_GRENZE_MIN);
  const warn = warnungen({
    takt,
    gesamtUsd: gesamt.ausgegebenUsd,
    gesamtGrenzeUsd: gesamt.grenzeUsd,
    notbremseUsd: NOTBREMSE_USD,
    kontenUeberNotbremse: zeilen.filter((z) => z.usd >= NOTBREMSE_USD).map((z) => z.name),
  });
  // Kein Konto mit Zugang zum Admin-Bereich: weder das eigene noch das des
  // anderen Admins (lib/rollen.ts) — deleteAthleteAction prueft dasselbe.
  const loeschbar = zeilen.filter((z) => !hatAdminZugang(z.role)).sort((a, b) => a.name.localeCompare(b.name, "de"));
  // Spezialcodes stehen fuer sich (unten in der Kachel): bei ihnen heisst
  // usedAt „beendet“, nicht „eingeloest“, und zurueckziehen laesst sich keiner.
  const offeneCodes = einladungen.filter((e) => !e.usedAt && e.art !== SPEZIAL_ART);
  const eingeloest = einladungen.filter((e) => e.usedAt && e.art !== SPEZIAL_ART);
  const kontenNachName = [...zeilen].sort((a, b) => a.name.localeCompare(b.name, "de"));

  // ── Rückmeldung einer Aktion ─────────────────────────────────────────────
  // Oben, nicht in der Kachel: nach dem Absenden landet die Seite oben, und
  // eine Meldung ganz unten in der Gefahrenzone sähe niemand.
  const gespeichertFuer = gespeichert && u ? zeilen.find((z) => z.userId === u)?.name : null;
  const rueckmeldungen: { art: "info" | "warnung" | "gefahr"; text: string }[] = [];
  if (geloescht) rueckmeldungen.push({ art: "info", text: `Konto ${geloescht} wurde komplett gelöscht.` });
  if (loeschFehler) rueckmeldungen.push({ art: "gefahr", text: `Nicht gelöscht — ${loeschFehler}` });
  if (einladung) rueckmeldungen.push({ art: /NICHT/.test(einladung) ? "gefahr" : "info", text: einladung });
  if (gespeichert) rueckmeldungen.push({ art: "info", text: gespeichertFuer ? `Freischaltung für ${gespeichertFuer} gespeichert.` : "Gespeichert." });
  // Wie beim Einladungscode: "NICHT" heisst, die Nachricht kam nicht an (lib/freischaltungAblauf.ts).
  if (freischaltung) rueckmeldungen.push({ art: /NICHT/.test(freischaltung) ? "gefahr" : "info", text: freischaltung });
  if (fehler) rueckmeldungen.push({ art: "gefahr", text: fehler });
  // Nach einer Aenderung kommt die Seite mit ?u= zurueck, und die Zeile dieses
  // Kontos ist offen — auch nach einem Fehler, damit das Formular dasteht.
  const zeileOffen = (userId: string) => u === userId && Boolean(gespeichert || freischaltung || fehler);

  // ── Kontenliste: Lage, Kurzstatus und Gruppe je Konto, einmal gerechnet ──
  const kontoZeilen = zeilen.map((z) => {
    // Probezeit (lib/probezeit.ts): die Lage rechnet immer, WIRKEN tut sie
    // nur mit COACH_PROBEZEIT_AKTIV=1 — deshalb steht der Schalter unten.
    const pz = probezeitLage({
      setupCompletedAt: z.setupCompletedAt,
      registriertAm: z.registriertAm,
      timezone: z.zeitzone,
      freiBis: z.probezeitFreiBis,
      freiDauerhaft: z.probezeitFreiDauerhaft,
      bonusTage: z.probezeitBonusTage,
      // Der Abo-Zustand aus Stripe (Kopie in athlete_profiles) — ein
      // gueltiges Abo gewinnt vor Freischaltung und Probezeit.
      abo: {
        status: z.aboStatus,
        bis: z.aboBis,
        plan: z.aboPlan === "monat" || z.aboPlan === "jahr" ? z.aboPlan : null,
        kuendigt: z.aboKuendigt,
        pauseAb: z.aboPauseAb,
        pauseBis: z.aboPauseBis,
        subscriptionId: null,
        customerId: null,
      },
    });
    return { z, pz, status: kurzStatus(pz, z.eingerichtet), gruppe: kontoGruppe(pz, z.eingerichtet) };
  });
  // Der Filter darüber (components/admin/KontenFilter.tsx): Standard Probezeit,
  // nach einer Änderung die Gruppe der Zeile, die wieder offen ist.
  const anzahlJeFilter = zaehleGruppen(kontoZeilen.map((k) => k.gruppe));
  const offeneGruppe = kontoZeilen.find((k) => zeileOffen(k.z.userId))?.gruppe;

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-5">
      <header className="rise rise-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-[family-name:var(--font-display)] text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink sm:text-[32px]">
            Admin
          </h1>
          {warn.length === 0 ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-tint px-2.5 py-1 text-[12px] font-semibold text-ink"
              title={`Hintergrund-Takt ${takt.text}; Kosten bei ${Math.round(gesamt.anteil * 100)} % der Gesamtgrenze; keine Notbremse aktiv.`}
            >
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />
              Alles läuft
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-2.5 py-1 text-[12px] text-rose-700 dark:text-rose-300">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              {warn.length === 1 ? "1 Warnung" : `${warn.length} Warnungen`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-4">
          {/* Alle Einnahmen und Kosten (lib/finanzen.ts); Kurse und Konten unter /admin/einstellungen. */}
          <Link href="/admin/finanzen" className="text-[13px] text-muted transition-colors hover:text-ink">
            Finanzen
          </Link>
          <Link href="/admin/einstellungen" className="text-[13px] text-muted transition-colors hover:text-ink">
            Einstellungen
          </Link>
          {/* Die Einrichtung von WhatsApp (ANLEITUNG-WHATSAPP.md, Schritte 10-13). */}
          <Link href="/admin/whatsapp" className="text-[13px] text-muted transition-colors hover:text-ink">
            WhatsApp
          </Link>
          <Link href="/admin/technik" className="inline-flex items-center gap-1.5 text-[13px] text-muted transition-colors hover:text-ink">
            <svg aria-hidden viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} className="h-3.5 w-3.5">
              <path d="M9.5 2.5a3.5 3.5 0 0 0-3.2 4.9L2.5 11.2v2.3h2.3l3.8-3.8a3.5 3.5 0 0 0 4.9-3.2l-1.9 1.9-2.3-.6-.6-2.3z" strokeLinejoin="round" />
            </svg>
            Technik
          </Link>
        </div>
      </header>

      {/* Die Warnzeile: nur, was sofort Handeln verlangt (Takt, Gesamtgrenze, Notbremse). */}
      {warn.length > 0 && (
        <section aria-label="Warnungen" className="space-y-2">
          {warn.map((w) => (
            <Hinweis key={w.text} art={w.art}>
              {w.text}{" "}
              <Link href="/admin/technik" className="underline decoration-hairline underline-offset-[3px] hover:text-ink">
                Technik
              </Link>
            </Hinweis>
          ))}
        </section>
      )}

      {rueckmeldungen.length > 0 && (
        <section aria-label="Rückmeldung" className="space-y-2">
          {rueckmeldungen.map((r) => (
            <Hinweis key={r.text} art={r.art}>
              {r.text}
            </Hinweis>
          ))}
        </section>
      )}

      {/* ── KENNZAHLEN ─────────────────────────────────────────────────── */}
      <section aria-label="Kennzahlen" className="rise rise-2 grid grid-cols-2 gap-2.5 md:grid-cols-4">
        <Kachel
          label={`Modellkosten ${monat}`}
          wert={betrag(gesamt.ausgegebenUsd)}
          meter={gesamt.anteil}
          unter={`${Math.round(gesamt.anteil * 100)} % von ${betrag(gesamt.grenzeUsd)}`}
        />
        <Kachel
          label="Prognose Monatsende"
          wert={prognose == null ? "—" : ungefaehr(prognose)}
          unter={`${vormonatName}: ${betrag(vormonat)}`}
        />
        <Kachel label="Pro Athlet" wert={betrag(schnitt)} unter={`Ø über ${konten.length} ${konten.length === 1 ? "Konto" : "Konten"}`} />
        <Kachel
          label="Runclubs"
          wert={String(clubs.length)}
          unter={clubs.length === 0 ? "noch keiner" : `${mitglieder} ${mitglieder === 1 ? "Mitglied" : "Mitglieder"}`}
        />
      </section>

      {/* ── KOSTEN JE KONTO, MIT FREISCHALTUNG ─────────────────────────── */}
      <section aria-labelledby="kosten-je-konto" className={`rise rise-3 ${KARTE}`}>
        <KartenKopf
          id="kosten-je-konto"
          titel={`Kosten pro Athlet · ${monat}`}
          rechts={<span className="hidden text-[12px] text-faint sm:inline">Aufrufe</span>}
        />
        <KontenFilter
          start={startFilter(offeneGruppe)}
          knoepfe={KONTO_FILTER.map((f) => ({ ...f, anzahl: anzahlJeFilter[f.wert] }))}
          zeilen={kontoZeilen.map(({ z, pz, status, gruppe }) => {
            const chatAnteil = z.usd > 0 ? Math.round((z.chatUsd / z.usd) * 100) : 0;
            return {
              id: z.userId,
              gruppe,
              // Die ganze Zeile klappt die Freischaltung auf — nach einer
              // Aenderung kommt die Seite mit ?u= zurueck und die Zeile ist offen.
              inhalt: (
                <details open={zeileOffen(z.userId) ? true : undefined} className="group">
                  <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1.5 py-2.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_4.75rem_3.25rem_1rem] [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0">
                      <span className="flex min-w-0 items-baseline gap-1.5">
                        <span className="truncate text-[14px] text-ink">{z.name}</span>
                        {rollenBeschriftung(z.role) && <span className="shrink-0 text-[11.5px] text-faint">{rollenBeschriftung(z.role)}</span>}
                      </span>
                      {z.zusatz && <span className="block truncate text-[11.5px] text-faint">{z.zusatz}</span>}
                      <span className={`block truncate text-[12px] ${TON_KLASSE[status.ton]}`} title={probezeitText(pz)}>
                        {status.text}
                      </span>
                    </span>
                    <span
                      className="order-last col-span-3 h-2 overflow-hidden rounded-full bg-brand/15 sm:order-none sm:col-span-1"
                      title={`${z.name}: ${betrag(z.usd)} im ${monat}, ${z.aufrufe} Aufrufe${z.usd > 0 ? `, davon Chat ${chatAnteil} %` : ""}`}
                    >
                      <span className="block h-full rounded-full bg-brand" style={{ width: `${z.usd > 0 ? Math.max(2, Math.round(z.anteil * 100)) : 0}%` }} />
                    </span>
                    <span className="tnum text-right text-[13.5px] text-ink">{betrag(z.usd)}</span>
                    <span className="tnum hidden text-right text-[12px] text-faint sm:block">{z.aufrufe}</span>
                    <svg
                      aria-hidden
                      viewBox="0 0 12 12"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.5}
                      className="h-3 w-3 justify-self-end text-faint transition-transform duration-150 ease-out group-open:rotate-90"
                    >
                      <path d="M4 2l4 4-4 4" />
                    </svg>
                  </summary>
                  <div className="mb-2.5 space-y-2 rounded-[10px] bg-surface-2 px-3 py-2.5 text-[12.5px]">
                    <p className="text-muted">
                      {z.eingerichtet ? probezeitText(pz) : `Einrichtung offen — ${einrichtungsStand(z.setupSchritt)}.`}
                    </p>
                    {z.usd > 0 && (
                      <p className="tnum text-muted">
                        {z.aufrufe} Aufrufe im {monat}, davon Chat {betrag(z.chatUsd)}.
                      </p>
                    )}
                    {/* Freischaltung vom Abo-Modell (lib/probezeit.ts) — nur hier, nie von der
                        App selbst. Dauerhaft (Familie, Team) und der Rueckweg als Knoepfe; bis
                        zu einem Datum mit Nachricht an den Athleten darunter (seit 09.11.2026,
                        vorher ein fester Knopf "60 Tage" ohne Nachricht). */}
                    <form action={setzeFreischaltungAction} className="flex flex-wrap items-center gap-1.5">
                      <input type="hidden" name="userId" value={z.userId} />
                      <span className="text-faint">Freischaltung:</span>
                      <button name="art" value="dauerhaft" className={KNOPF_KLEIN}>
                        dauerhaft
                      </button>
                      {pz.status === "freigeschaltet" && (
                        <button name="art" value="aufheben" className={KNOPF_KLEIN}>
                          aufheben
                        </button>
                      )}
                      <Link href={`/admin/technik?u=${z.userId}`} className={`ml-auto ${TEXTLINK}`}>
                        Details auf Technik
                      </Link>
                    </form>
                    {/* Ein laufendes oder pausiertes Abo gewinnt vor jeder Freischaltung, und
                        Stripe bucht weiter ab — die Aktion lehnt es ab, das Formular fehlt hier. */}
                    {pz.status === "abo" || pz.status === "pausiert" ? (
                      <p className="border-t border-hairline pt-2.5 text-faint">
                        Bis zu einem Datum freischalten geht nur ohne laufendes Abo: das Abo gewinnt, und Stripe bucht weiter ab.
                      </p>
                    ) : (
                      <FreischaltungBis
                        userId={z.userId}
                        vorname={vorname(z.name)}
                        heuteIso={todayIsoIn(z.zeitzone)}
                        vorschlagIso={vorschlagBis(todayIsoIn(z.zeitzone))}
                        vorschlagText={freischaltungNachricht({
                          name: z.name,
                          bisIso: vorschlagBis(todayIsoIn(z.zeitzone)),
                          appHost,
                          absender: admin.name,
                        })}
                      />
                    )}
                  </div>
                </details>
              ),
            };
          })}
        />
        <p className="mt-2 text-[12px] leading-relaxed text-faint">
          Nur Modellkosten (OpenRouter, Anthropic), gemessen je Aufruf. Probezeit-Schalter{" "}
          {probezeitAktiv() ? "an." : "aus — die Probezeit wird gerechnet und gezeigt, sperrt aber nichts."} Eine Zeile anklicken für
          die Freischaltung.
        </p>
      </section>

      {/* ── RUNCLUBS UND ÜBUNGSVIDEOS ──────────────────────────────────── */}
      <div className="grid gap-3 md:grid-cols-2">
        <section aria-labelledby="runclubs" className={KARTE}>
          <KartenKopf
            id="runclubs"
            titel="Runclubs"
            rechts={
              <Link href="/admin/runclubs" className={TEXTLINK}>
                Verwalten
              </Link>
            }
          />
          {clubs.length === 0 ? (
            <div className="py-3 text-center">
              <p className="text-[14px] text-ink">Noch kein Club</p>
              <p className="mx-auto mt-1 max-w-[34ch] text-[12.5px] leading-relaxed text-muted">
                Ein Club steht allen Athleten unter /runclubs offen. Hier siehst du dann je Club die Mitglieder und den nächsten Lauf.
              </p>
              <Link href="/admin/runclubs" className={`mt-3 ${KNOPF_PRIMAER}`}>
                Club anlegen
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-hairline">
              {clubs.map((c) => {
                const lauf = naechsteLaeufe.get(c.id);
                return (
                  <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2">
                    <Link href={`/admin/runclubs/${c.id}`} className="min-w-0 truncate text-[14px] text-ink hover:underline">
                      {c.name}
                      {!c.aktiv && <span className="text-[12px] text-faint"> · inaktiv</span>}
                    </Link>
                    <span className="tnum text-[12.5px] text-muted">
                      {c.mitglieder} {c.mitglieder === 1 ? "Mitglied" : "Mitglieder"} ·{" "}
                      {lauf ? laufText(lauf.datum, lauf.startTime, heute) : "kein Lauf in 14 Tagen"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="uebungsvideos" className={KARTE}>
          <KartenKopf
            id="uebungsvideos"
            titel="Übungsvideos"
            rechts={
              <Link href="/admin/videos" className={TEXTLINK}>
                Verwalten
              </Link>
            }
          />
          {videos ? (
            <>
              <dl className="grid grid-cols-2 gap-2.5">
                <div className="rounded-[10px] bg-surface-2 px-3 py-2">
                  <dt className="text-[12px] text-muted">gesperrt</dt>
                  <dd className="tnum font-[family-name:var(--font-display)] text-[22px] font-bold leading-tight text-ink">{videos.gesperrt}</dd>
                </div>
                <div className="rounded-[10px] bg-surface-2 px-3 py-2">
                  <dt className="text-[12px] text-muted">von Athleten gewählt</dt>
                  <dd className="tnum font-[family-name:var(--font-display)] text-[22px] font-bold leading-tight text-ink">{videos.gewaehlt}</dd>
                </div>
              </dl>
              <p className="mt-2 text-[12.5px] leading-relaxed text-muted">
                Die Athleten wählen die Videos gemeinsam. Eine fremde Sperre heben nur du auf, eine schlechte Wahl sperrst du selbst.
              </p>
            </>
          ) : (
            <p className="text-[12.5px] text-muted">Die Übersicht liess sich gerade nicht laden — die Liste steht unter Verwalten.</p>
          )}
        </section>
      </div>

      {/* ── EINLADUNGEN UND GEFAHRENZONE ──────────────────────────────── */}
      <div className="grid gap-3 md:grid-cols-2">
        <section aria-labelledby="einladungen" className={KARTE}>
          <KartenKopf id="einladungen" titel="Einladungscodes" />
          <p className="mb-2.5 text-[12.5px] leading-relaxed text-muted">
            Die Registrierung ist offen — ein Code bringt dem Geworbenen nach seiner ersten Zahlung {BONUS_TAGE} Tage gratis und gilt
            genau einmal.
          </p>
          <form action={erzeugeEinladungAction} className="space-y-2">
            <input name="notiz" placeholder="Für wen? (nur zur Orientierung)" className={EINGABE} />
            <div className="flex flex-wrap gap-2">
              <input name="email" type="email" placeholder="E-Mail (optional)" className={`${EINGABE} flex-1 basis-[12rem]`} />
              <SubmitButton pendingText="Erzeuge…" className={KNOPF_PRIMAER}>
                Code erzeugen
              </SubmitButton>
            </div>
            <p className="text-[12px] text-faint">Mit Adresse geht der Code per Mail raus, sonst gibst du ihn selbst weiter.</p>
          </form>
          {offeneCodes.length > 0 && (
            <ul className="mt-3 divide-y divide-hairline">
              {offeneCodes.map((e) => (
                <li key={e.code} className="flex items-center justify-between gap-3 py-1.5 text-[12.5px]">
                  <span className="font-[family-name:var(--font-mono)] font-medium text-ink">{e.code}</span>
                  <span className="min-w-0 flex-1 truncate text-muted">{e.notiz ?? ""}</span>
                  <form action={widerrufeEinladungAction}>
                    <input type="hidden" name="code" value={e.code} />
                    <button className="text-[12.5px] text-rose-700 underline decoration-hairline underline-offset-[3px] dark:text-rose-400">
                      zurückziehen
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
          {eingeloest.length > 0 && (
            <details className="mt-2 text-[12.5px]">
              <summary className="cursor-pointer text-muted hover:text-ink">{eingeloest.length} eingelöst</summary>
              <ul className="mt-1 space-y-0.5">
                {eingeloest.map((e) => (
                  <li key={e.code} className="flex gap-3 text-faint">
                    <span className="font-[family-name:var(--font-mono)] line-through">{e.code}</span>
                    <span className="min-w-0 truncate">{e.notiz ?? ""}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {/* Aktionscodes (lib/aktionscodes.ts): einer für viele, auf einem
              Flyer. Gezählt wird, wer den Code eingelöst hat (auch nach einer
              Google-Suche) oder über die Kampagne kam — auch wer den QR-Code
              scannt und den Code dann löscht, zählt mit. */}
          {AKTIONSCODES.length > 0 && (
            <div className="mt-3 border-t border-hairline pt-2.5">
              <p className="text-[12.5px] font-semibold text-ink">Aktionscodes</p>
              <ul className="mt-1 space-y-0.5">
                {AKTIONSCODES.map((a) => (
                  <li key={a.code} className="flex flex-wrap items-baseline gap-x-3 text-[12.5px]">
                    <span className="font-[family-name:var(--font-mono)] font-medium text-ink">{a.code}</span>
                    <span className="text-muted">
                      {a.gesamtTage} Tage, gültig bis {gueltigBisText(a)}
                    </span>
                    <span className="text-muted">
                      {aktionsAnmeldungen ? `${aktionsAnmeldungen.get(a.code) ?? 0} Anmeldungen mit dem Code oder über den Flyer` : "Anmeldungen nicht lesbar"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {/* Spezialcodes (lib/invites.ts, lib/empfehlungen.ts): einem Konto
              gegeben, mehrfach gültig, seit dem 28.11.2026 (Kjetil). Gezählt
              über die Empfehlungen, die mit dem Code entstanden sind. */}
          <div className="mt-3 border-t border-hairline pt-2.5">
            <p className="text-[12.5px] font-semibold text-ink">Spezialcodes</p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-faint">
              Gehört einem Konto und gilt mehrfach. Wer sich damit registriert, bekommt nach der ersten Zahlung {BONUS_TAGE} Tage gratis dazu. Das Konto
              bekommt für jedes Abo, das {HALTEFRIST_TAGE} Tage hält, {SPEZIAL_WERBER_TAGE} Tage ({chfText(SPEZIAL_BELOHNUNG_RAPPEN)} CHF
              Guthaben), ohne Jahresgrenze.
            </p>
            {spezialcodes === null ? (
              <p className="mt-1 text-[12.5px] text-muted">Spezialcodes nicht lesbar.</p>
            ) : (
              spezialcodes.length > 0 && (
                <ul className="mt-1 space-y-0.5">
                  {spezialcodes.map((c) => (
                    <li key={c.code} className="flex flex-wrap items-baseline gap-x-3 text-[12.5px]">
                      <span className={`font-[family-name:var(--font-mono)] font-medium ${c.aktiv ? "text-ink" : "text-faint line-through"}`}>
                        {c.code}
                      </span>
                      <span className="text-muted">{c.werberName ?? "Konto gelöscht"}</span>
                      <span className="text-muted">
                        {c.anmeldungen} Anmeldungen · {c.bezahlt} mit Abo · {c.gutgeschrieben} gutgeschrieben
                      </span>
                      {c.aktiv ? (
                        <form action={beendeSpezialcodeAction}>
                          <input type="hidden" name="code" value={c.code} />
                          <button className="text-[12.5px] text-rose-700 underline decoration-hairline underline-offset-[3px] dark:text-rose-400">
                            beenden
                          </button>
                        </form>
                      ) : (
                        <span className="text-faint">beendet</span>
                      )}
                    </li>
                  ))}
                </ul>
              )
            )}
            <form action={erzeugeSpezialcodeAction} className="mt-2 flex flex-wrap gap-2">
              <select name="userId" required defaultValue="" className={`${EINGABE} flex-1 basis-[12rem]`} aria-label="Konto für den Spezialcode">
                <option value="" disabled>
                  Konto wählen …
                </option>
                {kontenNachName.map((k) => (
                  <option key={k.userId} value={k.userId}>
                    {k.name} — {k.email}
                  </option>
                ))}
              </select>
              <input
                name="code"
                required
                placeholder="Code, z. B. kjetil_250"
                autoComplete="off"
                spellCheck={false}
                aria-label="Spezialcode"
                className={`${EINGABE} flex-1 basis-[9rem]`}
              />
              <SubmitButton pendingText="Lege an…" className={KNOPF_PRIMAER}>
                Spezialcode anlegen
              </SubmitButton>
            </form>
          </div>
        </section>

        <section aria-labelledby="gefahrenzone" className="min-w-0 rounded-[10px] border border-rose-500/40 bg-surface px-4 py-3.5 sm:px-5">
          <KartenKopf id="gefahrenzone" titel={<span className="text-rose-700 dark:text-rose-400">Gefahrenzone</span>} />
          <p className="mb-2.5 text-[12.5px] leading-relaxed text-muted">
            Löscht ein Konto komplett und unwiderruflich — Profil, Verbindungen samt Tokens, Aktivitäten, Gesundheitsdaten, Pläne,
            Chat-Verlauf, Mahlzeiten, Gedächtnis, Wettkämpfe. Zur Bestätigung die E-Mail-Adresse des Kontos exakt eintippen.
          </p>
          {loeschbar.length === 0 ? (
            <p className="text-[12.5px] text-faint">Kein Konto zum Löschen — Admin-Konten lassen sich hier nicht löschen.</p>
          ) : (
            <form action={deleteAthleteAction} className="space-y-2">
              <select
                name="userId"
                required
                defaultValue={u && loeschbar.some((k) => k.userId === u) ? u : ""}
                className={EINGABE}
                aria-label="Konto"
              >
                <option value="" disabled>
                  Konto wählen …
                </option>
                {loeschbar.map((k) => (
                  <option key={k.userId} value={k.userId}>
                    {k.name} — {k.email}
                  </option>
                ))}
              </select>
              <input
                name="confirmEmail"
                placeholder="E-Mail des Kontos zur Bestätigung"
                autoComplete="off"
                aria-label="E-Mail zur Bestätigung"
                className={`${EINGABE} border-rose-500/50 focus:border-rose-500`}
              />
              <button
                type="submit"
                className="knopf w-full"
              >
                Konto endgültig löschen
              </button>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
