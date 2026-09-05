"use client";

// Die Verbindungs-Karte im Chat. Erscheint, wenn der Coach [[verbinden]]
// gesetzt hat (siehe lib/chatMarker.ts).
//
// WARUM NICHT ALLES HIER: die Anbieter zerfallen in zwei Gruppen.
//
// OAuth (Strava, Whoop, Oura, Polar, Suunto, Google-/Outlook-Kalender) ist ein
// reiner Link — der Athlet klickt, gibt beim Anbieter frei und landet dank
// lib/oauthReturn.ts wieder hier im Chat. Das geht vollstaendig aus der Karte.
//
// Garmin, Apple Health und iCloud brauchen ein Passwort, ein Geraete-Token
// oder eine Anleitung. Die springen bewusst nach /verbindungen: ein
// Passwortfeld in einer Chat-Blase ist genau die Stelle, an der ein Tester zu
// Recht misstrauisch wird — und der zweite Schritt bei Garmin (2FA-Code)
// braucht ohnehin einen eigenen Zustand.
//
// Der Rueckweg dorthin ist echt: /verbindungen liest ?zurueck, zeigt oben
// einen "Zurueck zum Coach"-Knopf und springt zur markierten Karte (?fokus).
// Bei Garmin traegt das Formular den Rueckweg durch beide Schritte, sodass
// ein erfolgreicher Login direkt im Gespraech landet.
//
// Telegram und WhatsApp laufen ueber einen Verknuepfungs-Code, den der Server
// erzeugt. Der Code kommt als Suchparameter zurueck und wird hier angezeigt.

import Link from "next/link";
import { generateLinkCode } from "@/lib/actions";
import { kanalVerbindbar } from "@/lib/messengerKanaele";

type Status = { verbunden: boolean; konfiguriert: boolean };

export type VerbindungsStatus = Record<string, Status>;

// Ein Klick, direkt aus dem Chat. `zurueck` bringt den Athleten hierher zurueck.
const OAUTH = [
  { id: "strava", name: "Strava", pfad: "strava", was: "Aktivitäten" },
  { id: "whoop", name: "Whoop", pfad: "whoop", was: "Schlaf, Erholung, Trainings" },
  { id: "oura", name: "Oura Ring", pfad: "oura", was: "Schlaf, Ruhepuls, HRV" },
  { id: "polar", name: "Polar Flow", pfad: "polar", was: "Trainings, Schlaf" },
  { id: "suunto", name: "Suunto", pfad: "suunto", was: "Trainings, Schlaf" },
  { id: "wahoo", name: "Wahoo", pfad: "wahoo", was: "Trainings von ELEMNT und KICKR" },
  { id: "google_calendar", name: "Google Kalender", pfad: "google-calendar", was: "Termine" },
  { id: "microsoft_calendar", name: "Outlook Kalender", pfad: "microsoft-calendar", was: "Termine" },
] as const;

// Brauchen einen eigenen Schritt auf /verbindungen.
const MIT_UMWEG = [
  { id: "garmin", name: "Garmin Connect", was: "Trainings, Schlaf, HRV, Body Battery — und Trainings auf die Uhr" },
  { id: "apple_health", name: "Apple Health", was: "Schlaf, Puls, Gewicht, Cronometer-Nährwerte" },
  { id: "apple_calendar", name: "iCloud Kalender", was: "Termine" },
  // Indoor-Plattformen: Passwort-Login, deshalb hier und nicht bei den
  // OAuth-Anbietern. Der Zusatz sagt, was der Athlet wissen muss, BEVOR er
  // klickt — beide Plattformen laden ohnehin zu Strava hoch.
  { id: "zwift", name: "Zwift", was: "Indoor-Fahrten mit Watt (kommen meist schon ueber Strava)" },
  { id: "mywhoosh", name: "MyWhoosh", was: "Indoor-Fahrten mit Watt (kommen meist schon ueber Strava)" },
] as const;

const MESSENGER = [
  { id: "telegram", name: "Telegram", was: "Nachrichten vom Coach, Fotos schicken" },
  { id: "whatsapp", name: "WhatsApp", was: "Nachrichten vom Coach" },
] as const;

function Zeile({
  name,
  was,
  verbunden,
  children,
}: {
  name: string;
  was: string;
  verbunden: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-zinc-200 py-2 last:border-0 dark:border-zinc-800">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium">{name}</span>
          {verbunden && (
            <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-400">
              verbunden
            </span>
          )}
        </div>
        <p className="truncate text-[11px] text-zinc-500">{was}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const KNOPF =
  "rounded-full border border-zinc-300 px-3 py-1 text-xs text-zinc-600 hover:border-emerald-500 hover:text-emerald-600 dark:border-zinc-700 dark:text-zinc-400";

export default function ChatVerbindungen({
  status,
  code,
  codeKanal,
  botUsername,
  whatsappNumber,
  onFertig,
  zurueck = "/coach",
}: {
  status: VerbindungsStatus;
  code?: string;
  codeKanal?: string;
  botUsername?: string;
  whatsappNumber?: string;
  /** Verbinden abschliessen und im Gespraech weitermachen. */
  onFertig?: () => void;
  /** Wohin es nach dem Verbinden zurueckgeht — der Chat oder die Einrichtung. */
  zurueck?: string;
}) {
  const st = (id: string): Status => status[id] ?? { verbunden: false, konfiguriert: true };
  // generateLinkCode haengt seine Parameter mit "?" an — ein Rueckweg mit
  // eigener Query wuerde dort zu "?a=b?linked=…". Deshalb nur der Pfad.
  const zurueckOhneQuery = zurueck.split("?")[0] || "/coach";

  return (
    <div className="mt-2 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="mb-1 text-xs font-medium text-zinc-500">Geräte und Apps verbinden</p>

      {OAUTH.map((p) => {
        const { verbunden, konfiguriert } = st(p.id);
        return (
          <Zeile key={p.id} name={p.name} was={p.was} verbunden={verbunden}>
            {!konfiguriert ? (
              <span className="text-[11px] text-zinc-400">nicht eingerichtet</span>
            ) : (
              <a href={`/api/connections/${p.pfad}/authorize?zurueck=${encodeURIComponent(zurueck)}`} className={KNOPF}>
                {verbunden ? "Neu verbinden" : "Verbinden"}
              </a>
            )}
          </Zeile>
        );
      })}

      {MIT_UMWEG.map((p) => (
        <Zeile key={p.id} name={p.name} was={p.was} verbunden={st(p.id).verbunden}>
          <Link href={`/verbindungen?fokus=${p.id}&zurueck=${encodeURIComponent(zurueck)}`} className={KNOPF}>
            {st(p.id).verbunden ? "Ändern" : "Einrichten"}
          </Link>
        </Zeile>
      ))}

      {/* Ein abgeschalteter Kanal verschwindet, ausser er ist schon verknüpft
          — dann bleibt er sichtbar, damit der Athlet weiss, woher seine
          Nachrichten kommen. Der eigentliche Riegel sitzt in der Server
          Action (lib/actions.ts generateLinkCode), nicht hier. */}
      {MESSENGER.filter((p) => kanalVerbindbar(p.id) || st(p.id).verbunden).map((p) => {
        const { verbunden, konfiguriert } = st(p.id);
        return (
          <Zeile key={p.id} name={p.name} was={p.was} verbunden={verbunden}>
            {!kanalVerbindbar(p.id) ? (
              <span className="text-[11px] text-zinc-400">vorerst nicht verfügbar</span>
            ) : !konfiguriert ? (
              <span className="text-[11px] text-zinc-400">nicht eingerichtet</span>
            ) : (
              <form action={generateLinkCode.bind(null, p.id as "telegram" | "whatsapp", zurueckOhneQuery)}>
                <button type="submit" className={KNOPF}>
                  {verbunden ? "Neu verknüpfen" : "Verknüpfen"}
                </button>
              </form>
            )}
          </Zeile>
        );
      })}

      {code && codeKanal === "telegram" && (
        <div className="mt-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Dein Code: <span className="font-mono font-semibold">{code}</span> — 15 Minuten gültig.
          </p>
          {botUsername ? (
            <a
              href={`https://t.me/${botUsername}?start=${code}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex rounded-full bg-[#26A5E4] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
            >
              Telegram öffnen
            </a>
          ) : (
            <p className="mt-1 text-[11px] text-zinc-500">Schick dem Bot: LINK {code}</p>
          )}
        </div>
      )}

      {code && codeKanal === "whatsapp" && (
        <div className="mt-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Dein Code: <span className="font-mono font-semibold">{code}</span> — 15 Minuten gültig.
          </p>
          {whatsappNumber ? (
            <a
              href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`LINK ${code}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex rounded-full bg-[#25D366] px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
            >
              WhatsApp öffnen
            </a>
          ) : (
            <p className="mt-1 text-[11px] text-zinc-500">Schick der Bot-Nummer: LINK {code}</p>
          )}
        </div>
      )}

      {/* DER AUSGANG AUS DER KARTE.
          Ohne ihn endete das Kennenlernen hier: die Karte steht da, der Athlet
          hat verbunden — und muss selbst darauf kommen, etwas zu tippen, damit
          es weitergeht. Genau das hat er gemeldet ("es braucht noch einen
          Button, um diesen Prozess abzuschliessen und mit der nächsten Frage
          weiterzumachen"). */}
      {onFertig ? (
        <button
          type="button"
          onClick={onFertig}
          className="mt-3 w-full rounded-full bg-brand px-4 py-2 text-sm font-medium text-brand-foreground hover:opacity-90"
        >
          Fertig — weiter geht&rsquo;s
        </button>
      ) : null}

      <p className="mt-3 text-[11px] leading-snug text-zinc-500">
        Du musst nichts davon verbinden — der Coach funktioniert auch ohne, du erzählst ihm dann einfach selbst von
        deinen Einheiten. Alles lässt sich jederzeit unter{" "}
        <Link href="/verbindungen" className="underline">
          Verbindungen
        </Link>{" "}
        ändern.
      </p>
    </div>
  );
}
