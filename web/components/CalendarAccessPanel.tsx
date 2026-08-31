"use client";

import { useActionState } from "react";
import {
  connectCalDavAction,
  connectIcsFeedAction,
  disconnectCalendarAction,
  setCalendarAccessAction,
  syncCalendarAction,
} from "@/lib/calendarActions";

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

/**
 * Die Termine dieses Kalenders, wie der Coach sie bekommt.
 *
 * Der Sinn ist NICHT, einen zweiten Kalender zu bauen — dafuer hat der Athlet
 * seine App. Es geht um Nachpruefbarkeit: die Freigaben darunter entscheiden,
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
      <summary className="cursor-pointer text-xs text-brand hover:underline">Termine anzeigen</summary>
      <ul className="mt-2 space-y-1 text-xs">
        {eintraege.map((e, i) => (
          <li key={i} className="flex gap-2">
            <span className="w-24 shrink-0 tabular-nums text-zinc-500">{tag(e.startDate)}</span>
            <span className="w-12 shrink-0 tabular-nums text-zinc-500">{e.allDay ? "ganzt." : (e.startTime ?? "")}</span>
            <span className="min-w-0 flex-1">
              {e.title ?? <span className="text-zinc-400">belegt (Titel nicht freigegeben)</span>}
              {e.location ? <span className="text-zinc-400"> · {e.location}</span> : null}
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
        disabled={pending || Boolean(gesperrt)}
        title={gesperrt}
        className={`mt-0.5 h-5 w-9 shrink-0 rounded-full transition ${
          an ? "bg-brand" : "bg-zinc-300 dark:bg-zinc-700"
        } ${gesperrt ? "cursor-not-allowed opacity-40" : ""}`}
      >
        <span className={`block h-4 w-4 rounded-full bg-white transition ${an ? "ml-4" : "ml-0.5"}`} />
      </button>
      <span className="text-xs">
        <span className={an ? "font-medium" : "text-zinc-500"}>{label}</span>
        {hinweis ? <span className="block text-zinc-500">{hinweis}</span> : null}
        {gesperrt ? <span className="block text-zinc-500">{gesperrt}</span> : null}
        {state && "error" in state && state.error ? (
          <span className="block text-amber-700 dark:text-amber-500">{state.error}</span>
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
    <form action={action} className="flex flex-wrap items-center gap-2 pl-11 text-xs">
      <input type="hidden" name="calendarId" value={calendarId} />
      <input type="hidden" name="feld" value="sport" />
      <span className="text-zinc-500">Sportart:</span>
      {sportarten.map((s) => (
        <button
          key={s.id}
          type="submit"
          name="sport"
          value={s.id}
          disabled={pending}
          className={`rounded-md px-2 py-1 ${
            (wert ?? sportarten[0]?.id) === s.id
              ? "bg-brand text-brand-foreground"
              : "bg-surface-2 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          } disabled:opacity-60`}
        >
          {s.label}
        </button>
      ))}
      {state && "error" in state && state.error ? <span className="text-rose-600">{state.error}</span> : null}
    </form>
  );
}

function PrioWahl({ calendarId, wert }: { calendarId: string; wert: string }) {
  const [state, action, pending] = useActionState(setCalendarAccessAction, null);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2 pl-11 text-xs">
      <input type="hidden" name="calendarId" value={calendarId} />
      <input type="hidden" name="feld" value="prio" />
      <span className="text-zinc-500">Standard-Priorität:</span>
      {(["A", "B", "C"] as const).map((p) => (
        <button
          key={p}
          type="submit"
          name="prio"
          value={p}
          disabled={pending}
          className={`rounded-md px-2 py-1 ${
            wert === p ? "bg-brand text-brand-foreground" : "bg-surface-2 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          } disabled:opacity-60`}
        >
          {p}
        </button>
      ))}
      <span className="text-zinc-500">
        {wert === "A"
          ? "volles Taper (7-21 Tage)"
          : wert === "B"
            ? "leichtes Taper (3-5 Tage)"
            : "aus dem Training heraus, kein Taper"}
      </span>
      {state && "error" in state && state.error ? (
        <span className="w-full text-amber-700 dark:text-amber-500">{state.error}</span>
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
    <section className="rounded-2xl border border-surface-border bg-surface p-4">
      <h2 className="font-medium">Kalender</h2>
      <p className="mt-1 text-xs text-zinc-500">
        Der Coach plant deine Einheiten in freie Fenster, statt sie auf einen Tag zu legen, an dem du
        ganztägig belegt bist. {kalender.length > 0 ? `${freigegeben} von ${kalender.length} Kalendern freigegeben.` : ""}
      </p>

      {/* EIN GESPERRTER KALENDER SIEHT AUS WIE EIN LEERER.
          Die Freigabe steht standardmäßig auf NEIN (bewusst, siehe
          db/schema.ts). Wer den Kalender verbindet und nichts weiter tut, hat
          eine Verbindung, die nichts liefert — und die einzige Rückmeldung war
          bisher eine graue Zeile mit „0 von 4 freigegeben“. */}
      {kalender.length > 0 && freigegeben === 0 ? (
        <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-500">
          <strong>Der Coach sieht von deinen Kalendern derzeit nichts.</strong> Verbunden ist alles, aber jeder
          Kalender ist noch gesperrt — das ist die Voreinstellung. Gib unten die frei, die er kennen soll.
        </p>
      ) : null}

      {/* Der Wahrheits-Hinweis. Ohne ihn behauptet die Oberfläche eine
          Beschränkung, die es beim Anbieter nicht gibt — und genau das wäre
          bei so sensiblen Daten das Schlimmste. */}
      {kalender.length > 0 ? (
        <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-500">
          Ehrlich dazu: Google und Microsoft erteilen den Zugriff technisch für <strong>alle</strong> Kalender
          des Kontos auf einmal. Die Auswahl hier ist eine Sperre in dieser App — gesperrte Kalender werden
          nie abgerufen und ihre Termine sofort gelöscht, aber der Anbieter selbst unterscheidet nicht.
        </p>
      ) : null}

      {gruppen.map((provider) => {
        const liste = kalender.filter((k) => k.provider === provider);
        return (
          <div key={provider} className="mt-4 border-t border-surface-border pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium">{ANBIETER_NAME[provider] ?? provider}</span>
              <span className="flex gap-2">
                <form action={syncActionFn}>
                  <input type="hidden" name="provider" value={provider} />
                  <button type="submit" disabled={syncPending} className="text-xs text-brand hover:underline">
                    {syncPending ? "…" : "Jetzt abrufen"}
                  </button>
                </form>
                <form action={trennenAction}>
                  <input type="hidden" name="provider" value={provider} />
                  <button type="submit" className="text-xs text-zinc-500 hover:underline">
                    Trennen
                  </button>
                </form>
              </span>
            </div>

            {liste.map((k) => (
              <div key={k.id} className="mt-3 rounded-lg bg-surface p-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-medium">{k.name}</span>
                  <span className="text-xs text-zinc-500">
                    {/* "0 Termine" liest sich wie ein Defekt. Ist der Kalender
                        freigegeben und trotzdem leer, liegt das fast immer am
                        21-Tage-Fenster — das gehört dazugesagt. */}
                    {!k.readEnabled
                      ? "gesperrt — wird nicht abgerufen"
                      : k.termine === 0
                        ? k.zuletzt
                          ? "keine Termine in den nächsten 21 Tagen"
                          : "noch nicht abgerufen"
                        : `${k.termine} ${k.termine === 1 ? "Termin" : "Termine"}`}
                    {k.readEnabled && k.zuletzt ? ` · ${k.zuletzt}` : ""}
                    {k.raceSource ? " · Wettkampfkalender" : ""}
                  </span>
                </div>
                {k.fehler ? (
                  <p className="mt-1 text-xs text-amber-700 dark:text-amber-500">⚠️ {k.fehler}</p>
                ) : null}
                {k.eintraege.length > 0 && <Termine eintraege={k.eintraege} />}
                <div className="mt-2 space-y-2">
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
        );
      })}

      {syncState?.error ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-500">{syncState.error}</p> : null}
      {syncState?.ok ? <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">{syncState.ok}</p> : null}

      {/* Kalender-Abo: der einzige Weg ohne Registrierung und ohne Passwort. */}
      <div className="mt-4 border-t border-surface-border pt-3">
        <p className="text-sm font-medium">Kalender-Abo hinzufügen</p>
        <p className="mt-1 text-xs text-zinc-500">
          Funktioniert mit jedem Anbieter und braucht weder Konto noch Passwort — nur die iCal-Adresse.
          Google: Kalendereinstellungen → &bdquo;Geheime Adresse im iCal-Format&ldquo;. iCloud: Kalender freigeben →
          &bdquo;Öffentlicher Kalender&ldquo;. Outlook: &bdquo;Kalender veröffentlichen&ldquo; → ICS-Link. <strong>Nur lesen.</strong>
        </p>
        <form action={feedAction} className="mt-2 flex flex-col gap-2 sm:flex-row">
          <input
            name="feedUrl"
            placeholder="https://… oder webcal://…"
            className="min-w-0 flex-1 rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={feedPending}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-foreground disabled:opacity-60"
          >
            {feedPending ? "Prüfe…" : "Hinzufügen"}
          </button>
        </form>
        {feedState?.error ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-500">{feedState.error}</p> : null}
        {feedState?.ok ? <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">{feedState.ok}</p> : null}
      </div>

      {/* Apple/CalDAV: der einzige Weg, der auch SCHREIBEN kann. Bewusst als
          eigenes Formular und nicht als normale Anbieter-Karte — CalDAV kennt
          kein OAuth, es braucht Benutzername, Passwort und je nach Anbieter
          eine Server-Adresse. */}
      <details className="mt-4 border-t border-surface-border pt-3">
        <summary className="cursor-pointer text-sm font-medium">
          Apple iCloud oder anderen CalDAV-Kalender verbinden
        </summary>
        <p className="mt-2 text-xs text-zinc-500">
          Der einzige Zugang, in den der Coach auch Trainings <strong>schreiben</strong> kann. Bei iCloud brauchst du
          ein <strong>app-spezifisches Passwort</strong> von account.apple.com (Anmeldung &amp; Sicherheit →
          &bdquo;App-spezifische Passwörter&ldquo;) — dein normales Kennwort funktioniert mit Zwei-Faktor-Anmeldung
          nicht. Dein echtes Passwort wird nie gespeichert.
        </p>
        <form action={davAction} className="mt-2 grid gap-2 sm:grid-cols-2">
          <select
            name="art"
            className="rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm sm:col-span-2"
          >
            <option value="icloud">Apple iCloud</option>
            <option value="fastmail">Fastmail</option>
            <option value="mailbox">mailbox.org</option>
            <option value="custom">Anderer CalDAV-Server (Nextcloud, Synology …)</option>
          </select>
          <input
            name="benutzer"
            autoComplete="username"
            placeholder="Apple-ID / Benutzername"
            className="min-w-0 rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm"
          />
          <input
            name="passwort"
            type="password"
            autoComplete="current-password"
            placeholder="App-spezifisches Passwort"
            className="min-w-0 rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm"
          />
          <input
            name="serverUrl"
            placeholder="Server-Adresse (nur bei „Anderer CalDAV-Server“)"
            className="min-w-0 rounded-lg border border-surface-border bg-surface px-3 py-2 text-sm sm:col-span-2"
          />
          <button
            type="submit"
            disabled={davPending}
            className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-brand-foreground disabled:opacity-60 sm:col-span-2"
          >
            {davPending ? "Prüfe Zugang…" : "Verbinden"}
          </button>
        </form>
        {davState?.error ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-500">{davState.error}</p> : null}
        {davState?.ok ? <p className="mt-2 text-xs text-emerald-700 dark:text-emerald-400">{davState.ok}</p> : null}
      </details>
    </section>
  );
}
