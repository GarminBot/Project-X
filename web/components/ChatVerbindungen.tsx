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
//
// Gestalt: eine Systemblase im Gespraech (derselbe Grund wie die Blasen des
// Coachs), Zeilen mit Haarlinien, Pillen-Knoepfe — dieselben Bausteine wie
// /verbindungen, nur in der Dichte einer Karte.

import Link from "next/link";
import { generateLinkCode } from "@/lib/actions";
import { aufzaehlung } from "@/lib/verbindungenKlartext";

/**
 * `verbindbar`: darf man sich NEU verknuepfen? Kommt fertig vom Server
 * (lib/verbindungsStatus.ts → lib/messengerKanaele.ts) — diese Karte laeuft
 * im Browser und kennt die Umgebungsvariablen nicht. Fehlt es, gilt ja.
 */
type Status = {
  verbunden: boolean;
  konfiguriert: boolean;
  verbindbar?: boolean;
  /**
   * Verfuegbar laut lib/geraeteStand.ts, vom Server gerechnet
   * (lib/verbindungsStatus.ts). Die Karte importiert die Liste nicht selbst:
   * sie laeuft im Browser, und die Belege gehoeren nicht ins JavaScript
   * jedes Athleten. Fehlt es, gilt nein.
   */
  verfuegbar?: boolean;
  /**
   * Der Anbieter nimmt gerade niemanden mehr an (Strava ohne Review: zehn
   * Plaetze, lib/stravaKapazitaet.ts). Statt eines Knopfs, an dessen Ende
   * eine Ablehnung steht, sagt die Zeile das.
   */
  voll?: boolean;
};

export type VerbindungsStatus = Record<string, Status>;

// Ein Klick, direkt aus dem Chat. `zurueck` bringt den Athleten hierher zurueck.
const OAUTH = [
  { id: "strava", name: "Strava", pfad: "strava", was: "zum Ansehen in der Analyse, nicht für den Coach" },
  { id: "whoop", name: "WHOOP", pfad: "whoop", was: "Schlaf, Erholung, Trainings" },
  { id: "oura", name: "Oura Ring", pfad: "oura", was: "Schlaf, Ruhepuls, HRV" },
  { id: "polar", name: "Polar Flow", pfad: "polar", was: "Trainings, Schlaf" },
  { id: "suunto", name: "Suunto", pfad: "suunto", was: "Trainings, Schlaf" },
  { id: "wahoo", name: "Wahoo", pfad: "wahoo", was: "Trainings von ELEMNT und KICKR" },
  { id: "google_health", name: "Google Health", pfad: "google-health", was: "Fitbit, Pixel Watch — und Zepp, Samsung, Xiaomi über die Google-Health-App" },
  { id: "google_calendar", name: "Google Kalender", pfad: "google-calendar", was: "Termine" },
  { id: "microsoft_calendar", name: "Outlook Kalender", pfad: "microsoft-calendar", was: "Termine" },
] as const;

// Brauchen einen eigenen Schritt auf /verbindungen.
const MIT_UMWEG = [
  { id: "garmin", name: "Garmin Connect", was: "Trainings, Schlaf, HRV, Body Battery — und Trainings auf die Uhr" },
  { id: "apple_health", name: "Apple Health", was: "Schlaf, Puls, Gewicht, Nährwerte aus Cronometer oder MyFitnessPal" },
  { id: "health_connect", name: "Android (Health Connect)", was: "Samsung, Zepp, Xiaomi, Fitbit: Schlaf, Puls, Trainings über die Sync-App" },
  { id: "apple_calendar", name: "iCloud Kalender", was: "Termine" },
  // Indoor-Plattformen: Passwort-Login, deshalb hier und nicht bei den
  // OAuth-Anbietern. Der Zusatz sagt, was der Athlet wissen muss, BEVOR er
  // klickt — beide Plattformen laden ihre Fahrten auch zu Garmin hoch.
  { id: "zwift", name: "Zwift", was: "Indoor-Fahrten mit Watt (kommen oft schon über Garmin)" },
  { id: "mywhoosh", name: "MyWhoosh", was: "Indoor-Fahrten mit Watt (kommen oft schon über Garmin)" },
] as const;

const MESSENGER = [
  { id: "telegram", name: "Telegram", was: "Nachrichten vom Coach, Fotos schicken" },
  { id: "whatsapp", name: "WhatsApp", was: "Nachrichten vom Coach, Fotos schicken" },
] as const;

const KNOPF =
  "knopf-zweit-klein shrink-0";
const KNOPF_PRIMAER =
  "knopf-klein";
const LEISE = "shrink-0 text-[11.5px] text-faint";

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
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="flex items-baseline gap-2 text-[13px] text-ink">
          <span className="truncate">{name}</span>
          {verbunden && <span className="shrink-0 text-[11px] text-emerald-700 dark:text-emerald-400">verbunden</span>}
        </p>
        <p className="truncate text-[11.5px] text-muted">{was}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function CodeBox({ code, oeffnen, hinweis }: { code: string; oeffnen: { href: string; label: string } | null; hinweis: string }) {
  return (
    <div className="mt-3 rounded-[10px] border border-hairline bg-surface p-3">
      <p className="text-[12.5px] text-muted">
        Dein Code: <span className="font-[family-name:var(--font-mono)] text-[13px] font-medium text-ink">{code}</span> — 15 Minuten gültig.
      </p>
      {oeffnen ? (
        <a href={oeffnen.href} target="_blank" rel="noopener noreferrer" className={`mt-2 ${KNOPF_PRIMAER}`}>
          {oeffnen.label}
        </a>
      ) : (
        <p className="mt-1 text-[11.5px] text-faint">{hinweis}</p>
      )}
    </div>
  );
}

export default function ChatVerbindungen({
  status,
  code,
  codeKanal,
  botUsername,
  whatsappNumber,
  zurueck = "/coach",
  bald = [],
}: {
  status: VerbindungsStatus;
  code?: string;
  codeKanal?: string;
  botUsername?: string;
  whatsappNumber?: string;
  /** Wohin es nach dem Verbinden zurueckgeht — der Chat oder die Einrichtung. */
  zurueck?: string;
  /** Die Geraete unter "Bald" ohne die schon verbundenen — vom Server (lib/verbindungsStatus.ts baldFuerKarte). */
  bald?: string[];
}) {
  const st = (id: string): Status => status[id] ?? { verbunden: false, konfiguriert: true };
  // Angeboten wird nur, was verfuegbar ist UND eingerichtet (wie /verbindungen,
  // lib/geraeteStand.ts teileAnbieter) — und was der Athlet schon verbunden
  // hat, damit er es neu verbinden kann. Was sich noch nicht verbinden laesst, steht als
  // eine Zeile "Bald" darunter statt mit "nicht eingerichtet".
  const angeboten = (id: string) => (st(id).verfuegbar === true && st(id).konfiguriert) || st(id).verbunden;
  // generateLinkCode haengt seine Parameter mit "?" an — ein Rueckweg mit
  // eigener Query wuerde dort zu "?a=b?linked=…". Deshalb nur der Pfad.
  const zurueckOhneQuery = zurueck.split("?")[0] || "/coach";

  return (
    <div className="mt-2 max-w-[92%] rounded-[12px] bg-surface-2 px-3.5 py-3 sm:max-w-[85%]">
      <p className="text-[12.5px] text-muted">Geräte und Apps verbinden</p>

      <div className="mt-1 divide-y divide-hairline">
        {OAUTH.filter((p) => angeboten(p.id)).map((p) => {
          const { verbunden, konfiguriert, voll } = st(p.id);
          return (
            <Zeile key={p.id} name={p.name} was={p.was} verbunden={verbunden}>
              {!konfiguriert ? (
                <span className={LEISE}>nicht eingerichtet</span>
              ) : voll && !verbunden ? (
                <span className={LEISE}>gerade voll</span>
              ) : (
                <a href={`/api/connections/${p.pfad}/authorize?zurueck=${encodeURIComponent(zurueck)}`} className={KNOPF}>
                  {verbunden ? "Neu verbinden" : "Verbinden"}
                </a>
              )}
            </Zeile>
          );
        })}

        {MIT_UMWEG.filter((p) => angeboten(p.id)).map((p) => (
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
        {MESSENGER.filter((p) => st(p.id).verbindbar !== false || st(p.id).verbunden).map((p) => {
          const { verbunden, konfiguriert, verbindbar } = st(p.id);
          return (
            <Zeile key={p.id} name={p.name} was={p.was} verbunden={verbunden}>
              {verbindbar === false ? (
                <span className={LEISE}>vorerst nicht verfügbar</span>
              ) : !konfiguriert ? (
                <span className={LEISE}>nicht eingerichtet</span>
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
      </div>

      {code && codeKanal === "telegram" && (
        <CodeBox
          code={code}
          oeffnen={botUsername ? { href: `https://t.me/${botUsername}?start=${code}`, label: "Telegram öffnen" } : null}
          hinweis={`Schick dem Bot: LINK ${code}`}
        />
      )}

      {code && codeKanal === "whatsapp" && (
        <CodeBox
          code={code}
          oeffnen={
            whatsappNumber
              ? { href: `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`LINK ${code}`)}`, label: "WhatsApp öffnen" }
              : null
          }
          hinweis={`Schick der Bot-Nummer: LINK ${code}`}
        />
      )}

      {bald.length > 0 && <p className="mt-2 text-[11.5px] leading-snug text-muted">Bald: {aufzaehlung(bald)}.</p>}

      <p className="mt-3 text-[11.5px] leading-snug text-faint">
        Du musst nichts davon verbinden — der Coach funktioniert auch ohne, du erzählst ihm dann einfach selbst von
        deinen Einheiten. Alles lässt sich jederzeit unter{" "}
        <Link href="/verbindungen" className="underline decoration-hairline underline-offset-[3px] hover:text-ink">
          Verbindungen
        </Link>{" "}
        ändern.
      </p>
    </div>
  );
}
