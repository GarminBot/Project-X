"use client";

import { useActionState } from "react";
import {
  connectCalDavAction,
  connectIcsFeedAction,
  disconnectCalendarAction,
  setCalendarAccessAction,
  syncCalendarAction,
} from "@/lib/calendarActions";
import { Abschnitt, tonKlasse } from "@/components/analytics/klartext/Rahmen";
import { Hinweis } from "@/components/dashboard/Bausteine";

/**
 * Die Kalender-Freigaben auf /verbindungen, in der Klartext-Sprache der App.
 *
 * Nur die Erscheinung ist neu: Haarlinien statt Karten, ein Wort als Status
 * statt eines farbigen Abzeichens, Schalter wie auf /profil. Die Freigabe-
 * Logik (Lesen, Titel, Wettkampfkalender, Schreibziel) und die Server-
 * Aktionen dahinter sind unveraendert — was hier steht, ist weiterhin genau
 * das, was der Coach zu sehen bekommt.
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
  "w-full rounded-[6px] border border-hairline bg-transparent px-3 py-2 text-[13.5px] text-ink placeholder:text-faint focus:border-ink focus:outline-none";
const KNOPF_PRIMAER =
  "inline-flex items-center rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const KNOPF_LEISE = "rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink hover:border-rule disabled:opacity-60";
const TEXTLINK = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";
const FEHLER = "text-rose-600 dark:text-rose-400";
// Auswahl-Pillen (Prioritaet, Sportart): dieselbe Optik wie die Mehrfachwahl
// auf /profil — aktiv mit Akzent-Tint, sonst nur eine Haarlinie.
const PILLE_AN =
  "rounded-full border border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] px-3 py-1 text-[13px] font-medium text-ink disabled:opacity-60";
const PILLE_AUS = "rounded-full border border-hairline px-3 py-1 text-[13px] text-muted hover:border-rule disabled:opacity-60";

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
            an ? "border-brand bg-brand" : "border-rule bg-transparent"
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
 * A/B/C-Vorgabe fuer einen Wettkampfkalender.
 *
 * Warum pro Kalender und nicht pro Termin: ein Vereinsabo enthaelt Woche fuer
 * Woche dieselbe Art von Spiel. Mit einer Vorgabe hier bleibt beim Uebernehmen
 * keine Rueckfrage offen — genau das war die Anforderung ("der bot sollte
 * direkt merken, dass es ein a, b, oder c match ist").
 */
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

function PrioWahl({ calendarId, wert }: { calendarId: string; wert: string }) {
  const [state, action, pending] = useActionState(setCalendarAccessAction, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 pl-7">
      <input type="hidden" name="calendarId" value={calendarId} />
      <input type="hidden" name="feld" value="prio" />
      <span className="text-[12.5px] text-muted">Standard-Priorität:</span>
      {(["A", "B", "C"] as const).map((p) => (
        <button key={p} type="submit" name="prio" value={p} disabled={pending} className={wert === p ? PILLE_AN : PILLE_AUS}>
          {p}
        </button>
      ))}
      <span className="text-[12px] text-muted">
        {wert === "A"
          ? "volles Taper (7-21 Tage)"
          : wert === "B"
            ? "leichtes Taper (3-5 Tage)"
            : "aus dem Training heraus, kein Taper"}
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
}: {
  kalender: KalenderAnzeige[];
  /** Haupt- und Zweitsportarten des Athleten, mit Anzeigenamen. */
  sportarten: { id: string; label: string }[];
}) {
  const [feedState, feedAction, feedPending] = useActionState(connectIcsFeedAction, null);
  const [davState, davAction, davPending] = useActionState(connectCalDavAction, null);
  const [syncState, syncActionFn, syncPending] = useActionState(syncCalendarAction, null);
  const [, trennenAction] = useActionState(disconnectCalendarAction, null);
  const gruppen = [...new Set(kalender.map((k) => k.provider))];
  const freigegeben = kalender.filter((k) => k.readEnabled).length;

  return (
    <Abschnitt
      id="kalender"
      titel="Kalender"
      meta={kalender.length > 0 ? `${freigegeben} von ${kalender.length} Kalendern freigegeben` : undefined}
      satz="Der Coach plant deine Einheiten in freie Fenster, statt sie auf einen Tag zu legen, an dem du ganztägig belegt bist."
    >
      <div className="space-y-4">
        {/* EIN GESPERRTER KALENDER SIEHT AUS WIE EIN LEERER.
            Die Freigabe steht standardmaessig auf NEIN (bewusst, siehe
            db/schema.ts). Wer den Kalender verbindet und nichts weiter tut, hat
            eine Verbindung, die nichts liefert — und die einzige Rueckmeldung
            war bisher eine graue Zeile mit "0 von 4 freigegeben". */}
        {kalender.length > 0 && freigegeben === 0 ? (
          <Hinweis art="warnung">
            <strong className="font-medium text-ink">Der Coach sieht von deinen Kalendern derzeit nichts.</strong>{" "}
            Verbunden ist alles, aber jeder Kalender ist noch gesperrt — das ist die Voreinstellung. Gib unten die
            frei, die er kennen soll.
          </Hinweis>
        ) : null}

        {/* Der Wahrheits-Hinweis. Ohne ihn behauptet die Oberflaeche eine
            Beschraenkung, die es beim Anbieter nicht gibt — und genau das
            waere bei so sensiblen Daten das Schlimmste. */}
        {kalender.length > 0 ? (
          <Hinweis art="info">
            Ehrlich dazu: Google und Microsoft erteilen den Zugriff technisch für{" "}
            <strong className="font-medium text-ink">alle</strong> Kalender des Kontos auf einmal. Die Auswahl hier
            ist eine Sperre in dieser App — gesperrte Kalender werden nie abgerufen und ihre Termine sofort gelöscht,
            aber der Anbieter selbst unterscheidet nicht.
          </Hinweis>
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
                        hinweis={k.readEnabled ? undefined : "Wird nicht abgerufen, nichts gespeichert."}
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
                                ? "Bei einem Abo gilt das für alle Termine — du hast die Adresse selbst eingetragen. Der Coach sucht damit auch nach Wettkämpfen (bis ein Jahr voraus) und fragt nach, bevor er einen einträgt."
                                : "Nur bei Terminen, die du selbst angelegt hast — fremde Einladungen bleiben ohne Titel. Der Coach sucht damit auch nach Wettkämpfen (bis ein Jahr voraus) und fragt nach, bevor er einen einträgt."
                              : "Aus: der Coach sieht nur, DASS die Zeit belegt ist — und kann deshalb auch keine Wettkämpfe im Kalender erkennen."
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
                                ? "JEDER Termin darin wird als Wettkampf übernommen und wirkt sofort auf Taper und Planung. Verschwindet ein Termin, verschwindet der Wettkampf wieder."
                                : "Für ein Vereins- oder Rennkalender-Abo: dann muss der Coach nicht raten, was ein Wettkampf ist — Titel wie „FC Tägerig – FC Wohlen“ erkennt keine Stichwortsuche."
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

        {/* Kalender-Abo: der einzige Weg ohne Registrierung und ohne Passwort. */}
        <div className="border-t border-hairline pt-4">
          <p className="text-[13.5px] font-medium text-ink">Kalender-Abo hinzufügen</p>
          <p className="mt-1 max-w-[80ch] text-[13px] leading-snug text-muted">
            Funktioniert mit jedem Anbieter und braucht weder Konto noch Passwort — nur die iCal-Adresse. Google:
            Kalendereinstellungen → &bdquo;Geheime Adresse im iCal-Format&ldquo;. iCloud: Kalender freigeben →
            &bdquo;Öffentlicher Kalender&ldquo;. Outlook: &bdquo;Kalender veröffentlichen&ldquo; → ICS-Link.{" "}
            <strong className="font-medium text-ink">Nur lesen.</strong>
          </p>
          <form action={feedAction} className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input name="feedUrl" placeholder="https://… oder webcal://…" className={`min-w-0 flex-1 ${FELD}`} />
            <button type="submit" disabled={feedPending} className={`${KNOPF_PRIMAER} justify-center sm:shrink-0`}>
              {feedPending ? "Prüfe…" : "Hinzufügen"}
            </button>
          </form>
          {feedState?.error ? <p className={`mt-2 text-[12.5px] ${FEHLER}`}>{feedState.error}</p> : null}
          {feedState?.ok ? <p className={`mt-2 text-[12.5px] ${tonKlasse("gut")}`}>{feedState.ok}</p> : null}
        </div>

        {/* Apple/CalDAV: der einzige Weg, der auch SCHREIBEN kann. Bewusst als
            eigenes Formular und nicht als normale Anbieter-Zeile — CalDAV kennt
            kein OAuth, es braucht Benutzername, Passwort und je nach Anbieter
            eine Server-Adresse. */}
        <details className="border-t border-hairline pt-4">
          <summary className="cursor-pointer text-[13.5px] font-medium text-ink">
            Apple iCloud oder anderen CalDAV-Kalender verbinden
          </summary>
          <p className="mt-2 max-w-[80ch] text-[13px] leading-snug text-muted">
            Der einzige Zugang, in den der Coach auch Trainings{" "}
            <strong className="font-medium text-ink">schreiben</strong> kann. Bei iCloud brauchst du ein{" "}
            <strong className="font-medium text-ink">app-spezifisches Passwort</strong> von account.apple.com
            (Anmeldung &amp; Sicherheit → &bdquo;App-spezifische Passwörter&ldquo;) — dein normales Kennwort
            funktioniert mit Zwei-Faktor-Anmeldung nicht. Dein echtes Passwort wird nie gespeichert.
          </p>
          <form action={davAction} className="mt-3 grid gap-2 sm:grid-cols-2">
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
        </details>
      </div>
    </Abschnitt>
  );
}
