"use client";

import { useActionState } from "react";
import {
  connectCalDavAction,
  connectIcsFeedAction,
  disconnectCalendarAction,
  setCalendarAccessAction,
  syncCalendarAction,
} from "@/lib/calendarActions";
import { tonKlasse } from "@/components/analytics/klartext/Rahmen";
import { Hinweis } from "@/components/dashboard/Bausteine";

/**
 * Die Kalender-Freigaben auf /verbindungen, in der Klartext-Sprache der App.
 *
 * Nur die Erscheinung ist neu: Haarlinien statt Karten, ein Wort als Status
 * statt eines farbigen Abzeichens, Schalter wie auf /profil. Die Freigabe-
 * Logik (Lesen, Titel, Wettkampfkalender, Schreibziel) und die Server-
 * Aktionen dahinter sind unveraendert — was hier steht, ist weiterhin genau
 * das, was der Coach zu sehen bekommt.
 *
 * 08.09.2026: die Erklaersaetze an den Schaltern auf je einen Halbsatz
 * gekuerzt und beide Hinzufuegen-Formulare (Abo, CalDAV) hinter EINEN
 * Aufklapper gelegt — die Seite war "sehr unuebersichtlich geworden mit viel
 * zu viel text". Die Aussage jedes Schalters ist geblieben, nur kuerzer.
 */

export type KalenderAnzeige = {
  id: string;
  provider: string;
  name: string;
  writable: boolean;
  readEnabled: boolean;
  includeTitles: boolean;
  writeTarget: boolean;
  raceSource: boolean;
  racePriority: string;
  /** Sportart der Termine dieses Kalenders, null = Hauptsportart. */
  raceSport: string | null;
  termine: number;
  /** Was der Coach von diesem Kalender liest — siehe Kommentar bei Termine(). */
  eintraege: { title: string | null; startDate: string; startTime: string | null; allDay: boolean; location: string | null }[];
  zuletzt: string | null;
  fehler: string | null;
};

// ── Die Klartext-Klassen, an einer Stelle ──────────────────────────────────
// Dieselben wie auf /profil und /analytics, damit ein Feld hier nicht anders
// aussieht als eines dort.
const FELD =
  "feld-klein";
const KNOPF_PRIMAER =
  "knopf";
const KNOPF_LEISE = "knopf-zweit-klein";
const TEXTLINK = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";
const FEHLER = "text-rose-600 dark:text-rose-400";
// Auswahl-Pillen (Prioritaet, Sportart): dieselbe Optik wie die Mehrfachwahl
// auf /profil — aktiv mit Akzent-Tint, sonst nur eine Haarlinie.
const PILLE_AN =
  "rounded-full border border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] px-3 py-1 text-[13px] font-medium text-ink disabled:opacity-60";
const PILLE_AUS = "rounded-full border border-hairline px-3 py-1 text-[13px] text-muted hover:border-rule disabled:opacity-60";
const AUFKLAPPER_KOPF =
  "cursor-pointer list-none text-[13.5px] font-medium text-ink [&::-webkit-details-marker]:hidden";
const CHEVRON = "mr-1.5 inline-block text-[11px] text-faint transition-transform group-open:rotate-90";

/**
 * Die Termine dieses Kalenders, wie der Coach sie bekommt.
 *
 * Der Sinn ist NICHT, einen zweiten Kalender zu bauen — dafuer hat der Athlet
 * seine App. Es geht um Nachpruefbarkeit: die Freigaben daneben entscheiden,
 * welche privaten Termine ein Sprachmodell zu sehen bekommt, und bis hierher
 * stand daneben nur eine Zahl. Ein Termin ohne Titel erscheint hier genauso
 * als "belegt" wie im Kontext — damit ist der Titel-Schalter nachpruefbar
 * statt Vertrauenssache.
 */
function Termine({ eintraege }: { eintraege: KalenderAnzeige["eintraege"] }) {
  const tag = (iso: string) =>
    new Date(iso + "T12:00:00").toLocaleDateString("de-CH", { weekday: "short", day: "2-digit", month: "2-digit" });
  return (
    <details className="mt-2">
      <summary className={`cursor-pointer ${TEXTLINK}`}>Termine anzeigen</summary>
      <ul className="mt-2 space-y-1 text-[12.5px] leading-snug">
        {eintraege.map((e, i) => (
          <li key={i} className="flex gap-2">
            <span className="tnum w-24 shrink-0 text-faint">{tag(e.startDate)}</span>
            <span className="tnum w-12 shrink-0 text-faint">{e.allDay ? "ganzt." : (e.startTime ?? "")}</span>
            <span className="min-w-0 flex-1 break-words text-muted">
              {e.title ?? <span className="text-faint">belegt (Titel nicht freigegeben)</span>}
              {e.location ? <span className="text-faint"> · {e.location}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

const ANBIETER_NAME: Record<string, string> = {
  google_calendar: "Google Kalender",
  microsoft_calendar: "Outlook / Microsoft 365",
  apple_calendar: "Apple Kalender (iCloud)",
  caldav: "CalDAV (Nextcloud, Fastmail, …)",
  ics_feed: "Kalender-Abos (.ics)",
};

/**
 * Ein Schalter — optisch das Kaestchen von /profil, technisch weiterhin ein
 * Formular mit Absende-Knopf: die Umschaltung ist eine Server-Aktion, kein
 * lokaler Zustand.
 */
function Schalter({
  calendarId,
  feld,
  an,
  label,
  hinweis,
  gesperrt,
}: {
  calendarId: string;
  feld: "read" | "titles" | "write" | "race";
  an: boolean;
  label: string;
  hinweis?: string;
  gesperrt?: string;
}) {
  // Der Zustand wurde bisher verworfen. Seit setCalendarAccess eine Umschaltung
  // ABLEHNEN kann (Wettkampfkalender ohne Titel-Freigabe), waere der Schalter
  // sonst einfach zurueckgesprungen, ohne zu sagen warum.
  const [state, action, pending] = useActionState(setCalendarAccessAction, null);
  return (
    <form action={action} className="flex items-start gap-2">
      <input type="hidden" name="calendarId" value={calendarId} />
      <input type="hidden" name="feld" value={feld} />
      <input type="hidden" name="wert" value={an ? "0" : "1"} />
      <button
        type="submit"
        role="switch"
        aria-checked={an}
        aria-label={label}
        disabled={pending || Boolean(gesperrt)}
        title={gesperrt}
        className={`flex size-5 shrink-0 items-center justify-center ${
          gesperrt ? "cursor-not-allowed opacity-40" : "disabled:opacity-60"
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex size-4 items-center justify-center rounded-[3px] border transition-colors ${
            an ? "border-brand-fill bg-brand-fill" : "border-rule bg-transparent"
          }`}
        >
          {an ? (
            <svg
              viewBox="0 0 16 16"
              className="size-3 text-[color:var(--brand-foreground)]"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3.5 8.5l3 3 6-7" />
            </svg>
          ) : null}
        </span>
      </button>
      <span className="min-w-0 text-[13.5px] leading-snug">
        <span className={an ? "text-ink" : "text-muted"}>{label}</span>
        {hinweis ? <span className="mt-0.5 block text-[12px] leading-snug text-faint">{hinweis}</span> : null}
        {gesperrt ? <span className="mt-0.5 block text-[12px] leading-snug text-faint">{gesperrt}</span> : null}
        {state && "error" in state && state.error ? (
          <span className={`mt-0.5 block text-[12px] leading-snug ${FEHLER}`}>{state.error}</span>
        ) : null}
      </span>
    </form>
  );
}

/**
 * Sportart der Termine eines Wettkampfkalenders.
 *
 * WARUM ES DAS BRAUCHT (gemessen, 14.08.2026): der Import schrieb hart die
 * Hauptsportart des Athleten. Ein Fussball-Vereinsabo legte damit 14 Matches
 * als "laufsport" an — die Sportart steuert aber Taper-Logik und die
 * Hybrid-/MX-Regeln.
 *
 * Zur Auswahl steht nur, was auch im Wettkampf-Formular auf /plan waehlbar
 * ist: Haupt- und Zweitsportarten. Wer hier Fussball braucht, traegt es
 * zuerst im Profil als Zweitsportart ein — sonst haette der Kalender mehr
 * Rechte als das eigene Formular.
 */
function SportWahl({
  calendarId,
  wert,
  sportarten,
}: {
  calendarId: string;
  wert: string | null;
  sportarten: { id: string; label: string }[];
}) {
  const [state, action, pending] = useActionState(setCalendarAccessAction, null);
  if (sportarten.length <= 1) return null;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 pl-7">
      <input type="hidden" name="calendarId" value={calendarId} />
      <input type="hidden" name="feld" value="sport" />
      <span className="text-[12.5px] text-muted">Sportart:</span>
      {sportarten.map((s) => (
        <button
          key={s.id}
          type="submit"
          name="sport"
          value={s.id}
          disabled={pending}
          className={(wert ?? sportarten[0]?.id) === s.id ? PILLE_AN : PILLE_AUS}
        >
          {s.label}
        </button>
      ))}
      {state && "error" in state && state.error ? (
        <span className={`w-full text-[12px] ${FEHLER}`}>{state.error}</span>
      ) : null}
    </form>
  );
}

/**
 * A/B/C-Vorgabe fuer einen Wettkampfkalender.
 *
 * Warum pro Kalender und nicht pro Termin: ein Vereinsabo enthaelt Woche fuer
 * Woche dieselbe Art von Spiel. Mit einer Vorgabe hier bleibt beim Uebernehmen
 * keine Rueckfrage offen — genau das war die Anforderung ("der bot sollte
 * direkt merken, dass es ein a, b, oder c match ist").
 */
function PrioWahl({ calendarId, wert }: { calendarId: string; wert: string }) {
  const [state, action, pending] = useActionState(setCalendarAccessAction, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 pl-7">
      <input type="hidden" name="calendarId" value={calendarId} />
      <input type="hidden" name="feld" value="prio" />
      <span className="text-[12.5px] text-muted">Priorität:</span>
      {(["A", "B", "C"] as const).map((p) => (
        <button key={p} type="submit" name="prio" value={p} disabled={pending} className={wert === p ? PILLE_AN : PILLE_AUS}>
          {p}
        </button>
      ))}
      <span className="text-[12px] text-muted">
        {wert === "A" ? "volles Taper" : wert === "B" ? "leichtes Taper" : "kein Taper"}
      </span>
      {state && "error" in state && state.error ? (
        <span className={`w-full text-[12px] ${FEHLER}`}>{state.error}</span>
      ) : null}
    </form>
  );
}

export default function CalendarAccessPanel({
  kalender,
  sportarten,
  offen = false,
}: {
  kalender: KalenderAnzeige[];
  /** Haupt- und Zweitsportarten des Athleten, mit Anzeigenamen. */
  sportarten: { id: string; label: string }[];
  /** Aufgeklappt statt zu — nur, wenn der Athlet genau hierher kommt (lib/verbindungenKlartext.ts, kalenderAufgeklappt). */
  offen?: boolean;
}) {
  const [feedState, feedAction, feedPending] = useActionState(connectIcsFeedAction, null);
  const [davState, davAction, davPending] = useActionState(connectCalDavAction, null);
  const [syncState, syncActionFn, syncPending] = useActionState(syncCalendarAction, null);
  const [, trennenAction] = useActionState(disconnectCalendarAction, null);
  const gruppen = [...new Set(kalender.map((k) => k.provider))];
  const freigegeben = kalender.filter((k) => k.readEnabled).length;

  // DER GANZE ABSCHNITT IST ZUGEKLAPPT (Fynn, 03.11.2026: „dieser ganze
  // kalender abschnitt soll eingeklappt sein“). Die Kopfzeile bleibt die
  // eines Abschnitts — Titel und wie viele Kalender freigegeben sind —, alles
  // andere steht dahinter. Die Gruppe hat einen Namen (group/kalender), sonst
  // drehte das Oeffnen auch den Pfeil von „Kalender hinzufügen“ darunter.
  return (
    <section aria-labelledby="kalender" className="abschnitt">
      <details open={offen || undefined} className="group/kalender">
        <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-4 gap-y-1 [&::-webkit-details-marker]:hidden">
          <h2 id="kalender" className="abschnitt-titel">
            Kalender
            <span aria-hidden="true" className="ml-2 inline-block text-[11px] text-faint transition-transform group-open/kalender:rotate-90">
              ›
            </span>
          </h2>
          {kalender.length > 0 ? (
            <span className="text-[11px] text-faint">
              {freigegeben} von {kalender.length} freigegeben
            </span>
          ) : null}
        </summary>
        <p className="mb-3 mt-3 max-w-[80ch] text-[13px] leading-snug text-muted">
          Der Coach plant in freie Fenster — er sieht nur, was du hier freigibst.
        </p>
        <div className="space-y-4">
          {/* EIN GESPERRTER KALENDER SIEHT AUS WIE EIN LEERER. Die Freigabe
              steht standardmaessig auf NEIN (bewusst, siehe db/schema.ts). */}
          {kalender.length > 0 && freigegeben === 0 ? (
            <Hinweis art="warnung">
              <strong className="font-medium text-ink">Alle Kalender sind noch gesperrt</strong> — das ist die
              Voreinstellung. Gib unten frei, was der Coach sehen soll.
            </Hinweis>
          ) : null}

          {/* Der Wahrheits-Hinweis, in einem Satz: ohne ihn behauptet die
              Oberflaeche eine Beschraenkung, die es beim Anbieter nicht gibt. */}
          {kalender.length > 0 ? (
            <p className="max-w-[80ch] text-[12.5px] leading-snug text-faint">
              Google und Microsoft geben technisch alle Kalender des Kontos frei — die Sperre hier gilt in dieser App:
              Gesperrtes wird nie abgerufen, seine Termine sofort gelöscht.
            </p>
          ) : null}

          {gruppen.map((provider) => {
            const liste = kalender.filter((k) => k.provider === provider);
            return (
              <div key={provider} className="border-t border-hairline pt-4">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <span className="text-[13.5px] font-medium text-ink">{ANBIETER_NAME[provider] ?? provider}</span>
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <form action={syncActionFn}>
                      <input type="hidden" name="provider" value={provider} />
                      <button type="submit" disabled={syncPending} className={KNOPF_LEISE}>
                        {syncPending ? "…" : "Jetzt abrufen"}
                      </button>
                    </form>
                    <form action={trennenAction}>
                      <input type="hidden" name="provider" value={provider} />
                      <button
                        type="submit"
                        className="text-[12.5px] text-faint hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        Trennen
                      </button>
                    </form>
                  </span>
                </div>

                {/* Jeder Kalender eine Zeile: links Name und Status, rechts die
                    Schalter. Auf dem Handy rutschen die Schalter unter den Namen —
                    die Zeile bricht um, statt zu quetschen. */}
                <div className="mt-2 divide-y divide-hairline">
                  {liste.map((k) => (
                    <div key={k.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 py-3">
                      <div className="min-w-0 grow basis-[14rem]">
                        {/* Ein Abo-Name kann eine Adresse sein — die bricht nur an
                            beliebiger Stelle. */}
                        <p className={`text-[13.5px] text-ink ${provider === "ics_feed" ? "break-all" : "break-words"}`}>
                          {k.name}
                        </p>
                        <p className="mt-0.5 text-[12px] text-muted">
                          {/* "0 Termine" liest sich wie ein Defekt. Ist der Kalender
                              freigegeben und trotzdem leer, liegt das fast immer am
                              21-Tage-Fenster — das gehoert dazugesagt. */}
                          {!k.readEnabled
                            ? "gesperrt — wird nicht abgerufen"
                            : k.termine === 0
                              ? k.zuletzt
                                ? "keine Termine in den nächsten 21 Tagen"
                                : "noch nicht abgerufen"
                              : `${k.termine} ${k.termine === 1 ? "Termin" : "Termine"}`}
                          {k.readEnabled && k.zuletzt ? ` · ${k.zuletzt}` : ""}
                          {k.raceSource ? " · Wettkampfkalender" : ""}
                        </p>
                        {k.fehler ? (
                          <div className="mt-2">
                            <Hinweis art="warnung">{k.fehler}</Hinweis>
                          </div>
                        ) : null}
                        {k.eintraege.length > 0 && <Termine eintraege={k.eintraege} />}
                      </div>

                      <div className="min-w-0 grow-[3] basis-[22rem] space-y-2">
                        <Schalter
                          calendarId={k.id}
                          feld="read"
                          an={k.readEnabled}
                          label="Der Coach darf diesen Kalender sehen"
                          hinweis={k.readEnabled ? undefined : "Wird nicht abgerufen."}
                        />
                        {k.readEnabled ? (
                          <Schalter
                            calendarId={k.id}
                            feld="titles"
                            an={k.includeTitles}
                            label="Auch Titel und Ort mitschicken"
                            hinweis={
                              k.includeTitles
                                ? provider === "ics_feed"
                                  ? "Gilt für alle Termine des Abos. Der Coach erkennt daran Wettkämpfe und fragt vor dem Eintragen."
                                  : "Nur bei eigenen Terminen — fremde Einladungen bleiben ohne Titel. Der Coach erkennt daran Wettkämpfe."
                                : "Aus: der Coach sieht nur, dass die Zeit belegt ist."
                            }
                          />
                        ) : null}
                        {k.readEnabled && k.includeTitles ? (
                          <>
                            <Schalter
                              calendarId={k.id}
                              feld="race"
                              an={k.raceSource}
                              label="Das ist ein Wettkampfkalender"
                              hinweis={
                                k.raceSource
                                  ? "Jeder Termin wird ein Wettkampf und wirkt auf Taper und Planung — verschwindet er, verschwindet der Wettkampf."
                                  : "Für Vereins- und Rennkalender-Abos."
                              }
                            />
                            {k.raceSource ? (
                              <>
                                <PrioWahl calendarId={k.id} wert={k.racePriority} />
                                <SportWahl calendarId={k.id} wert={k.raceSport} sportarten={sportarten} />
                              </>
                            ) : null}
                          </>
                        ) : null}
                        <Schalter
                          calendarId={k.id}
                          feld="write"
                          an={k.writeTarget}
                          label="Trainings hierhin schreiben"
                          gesperrt={k.writable ? undefined : "Der Anbieter lässt hier kein Schreiben zu."}
                          hinweis={k.writeTarget ? "Geplante Einheiten erscheinen in diesem Kalender." : undefined}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {syncState?.error ? <p className={`text-[12.5px] ${FEHLER}`}>{syncState.error}</p> : null}
          {syncState?.ok ? <p className={`text-[12.5px] ${tonKlasse("gut")}`}>{syncState.ok}</p> : null}

          {/* Beide Wege ohne Anbieter-Login hinter EINEM Aufklapper: das Abo
              (nur lesen, braucht weder Konto noch Passwort) und Apple/CalDAV
              (der einzige Weg, in den der Coach auch SCHREIBEN kann). Zugeklappt,
              weil die meisten Athleten hier nur nachsehen, nicht hinzufuegen —
              offen, sobald es noch keinen Kalender gibt. */}
          <details open={kalender.length === 0 || undefined} className="group border-t border-hairline pt-4">
            <summary className={AUFKLAPPER_KOPF}>
              <span aria-hidden="true" className={CHEVRON}>
                ›
              </span>
              Kalender hinzufügen
            </summary>
            <div className="mt-3 space-y-5">
              <div>
                <p className="text-[13.5px] text-ink">Per Abo-Adresse (iCal) — ohne Konto und Passwort, nur lesen.</p>
                <p className="mt-0.5 max-w-[80ch] text-[12px] leading-snug text-faint">
                  Google: Kalendereinstellungen → &bdquo;Geheime Adresse im iCal-Format&ldquo;. iCloud: Kalender freigeben →
                  &bdquo;Öffentlicher Kalender&ldquo;. Outlook: &bdquo;Kalender veröffentlichen&ldquo;.
                </p>
                <form action={feedAction} className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input name="feedUrl" placeholder="https://… oder webcal://…" className={`min-w-0 flex-1 ${FELD}`} />
                  <button type="submit" disabled={feedPending} className={`${KNOPF_PRIMAER} justify-center sm:shrink-0`}>
                    {feedPending ? "Prüfe…" : "Hinzufügen"}
                  </button>
                </form>
                {feedState?.error ? <p className={`mt-2 text-[12.5px] ${FEHLER}`}>{feedState.error}</p> : null}
                {feedState?.ok ? <p className={`mt-2 text-[12.5px] ${tonKlasse("gut")}`}>{feedState.ok}</p> : null}
              </div>

              <div>
                <p className="text-[13.5px] text-ink">
                  Apple iCloud oder CalDAV — der einzige Weg, in den der Coach auch{" "}
                  <strong className="font-medium">schreiben</strong> kann.
                </p>
                <p className="mt-0.5 max-w-[80ch] text-[12px] leading-snug text-faint">
                  Bei iCloud ein app-spezifisches Passwort von account.apple.com (Anmeldung &amp; Sicherheit). Dein echtes
                  Passwort wird nie gespeichert.
                </p>
                <form action={davAction} className="mt-2 grid gap-2 sm:grid-cols-2">
                  <select name="art" className={`${FELD} sm:col-span-2`}>
                    <option value="icloud">Apple iCloud</option>
                    <option value="fastmail">Fastmail</option>
                    <option value="mailbox">mailbox.org</option>
                    <option value="custom">Anderer CalDAV-Server (Nextcloud, Synology …)</option>
                  </select>
                  <input name="benutzer" autoComplete="username" placeholder="Apple-ID / Benutzername" className={`min-w-0 ${FELD}`} />
                  <input
                    name="passwort"
                    type="password"
                    autoComplete="current-password"
                    placeholder="App-spezifisches Passwort"
                    className={`min-w-0 ${FELD}`}
                  />
                  <input
                    name="serverUrl"
                    placeholder="Server-Adresse (nur bei „Anderer CalDAV-Server“)"
                    className={`min-w-0 ${FELD} sm:col-span-2`}
                  />
                  <button type="submit" disabled={davPending} className={`${KNOPF_PRIMAER} justify-self-start sm:col-span-2`}>
                    {davPending ? "Prüfe Zugang…" : "Verbinden"}
                  </button>
                </form>
                {davState?.error ? <p className={`mt-2 text-[12.5px] ${FEHLER}`}>{davState.error}</p> : null}
                {davState?.ok ? <p className={`mt-2 text-[12.5px] ${tonKlasse("gut")}`}>{davState.ok}</p> : null}
              </div>
            </div>
          </details>
        </div>
      </details>
    </section>
  );
}
