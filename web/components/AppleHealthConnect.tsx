"use client";

import { useActionState, useState, useSyncExternalStore } from "react";
import { connectAppleHealthAction } from "@/lib/actions";
import { HAE_AUTOMATIONEN, haeDeepLink } from "@/lib/healthAutoExportLink";
import { APPLE_SHORTCUT_NAME, shortcutEinrichtenLink } from "@/lib/appleShortcutLink";
import { SYNC_APP_NAME } from "@/lib/syncAppLink";

// Apple/HealthKit bietet KEINE Web-OAuth-Schnittstelle und keinen
// serverseitigen Zugriff (developer.apple.com/documentation/healthkit):
// Gesundheitsdaten verlassen das iPhone ausschliesslich, wenn eine App AUF DEM
// GERAET sie verschickt. Ein "Verbinden"-Button, der wie bei Strava einen
// Server-zu-Server-Zugang herstellt, ist deshalb prinzipiell unmoeglich.
//
// ZWEI WEGE aufs iPhone, beide so weit vorgebaut, wie Apple es zulaesst:
//
// - KURZBEFEHL (kostenlos, fuer immer): der Betreiber erstellt den Kurzbefehl
//   EINMAL und teilt ihn als iCloud-Link (APPLE_HEALTH_SHORTCUT_URL,
//   DEPLOYMENT.md Schritt 11). Der Athlet tippt "Hinzufuegen", dann
//   "Verbinden" (shortcuts://run-shortcut uebergibt die persoenliche Adresse
//   als Eingabe — nichts abtippen), und legt zuletzt die taegliche Automation
//   an. Der letzte Schritt bleibt Handarbeit: Automationen lassen sich weder
//   teilen noch programmatisch anlegen (Apple-Grenze, lib/appleShortcutLink.ts).
//
// - HEALTH AUTO EXPORT (bequemer, aber kostenpflichtig): das Deep-Link-Schema
//   der App legt die REST-Automatisierung fertig an
//   (lib/healthAutoExportLink.ts). Die REST-Funktion ist dort Premium — nach
//   7 Tagen Test einmalig 24.99 $ (kein Abo). Das steht ehrlich dabei, weil
//   die Uebertragung nach Ablauf des Tests KOMMENTARLOS aufhoert und das von
//   aussen wie ein Defekt aussieht.
//
// AUF DEM RECHNER TUN DIE LINKS NICHTS. Ein iOS-Schema laesst sich am Desktop
// nicht oeffnen, und ein Button, der wortlos nichts macht, ist schlimmer als
// keiner. Deshalb wird das Geraet erkannt und am Desktop stattdessen der Weg
// aufs iPhone gezeigt.
/**
 * Was zuletzt am Ingest-Endpunkt ankam (lib/repo.ts merkeAppleHealthEingang).
 * Ohne diese Anzeige liess sich "hat es funktioniert?" nur durch eine
 * Datenbank-Abfrage beantworten — eine Anfrage ohne verwertbaren Wert
 * hinterliess vorher gar keine Spur.
 */
type Eingang = {
  wann: string;
  ergebnis: string;
  gespeichert?: number;
  erkannt?: string[];
  /** Metriken, die ankamen, die wir aber nicht auswerten. */
  ignoriert?: string[];
  /** Alles, was ueber die Zeit je erkannt wurde — ueberlebt eine leere Lieferung. */
  jeErkannt?: string[];
  /** Der letzte Eingang, bei dem wirklich etwas gespeichert wurde. */
  erfolgWann?: string | null;
  erfolgAnzahl?: number;
  veraltetMin?: number;
} | null;

// Ab wann eine Verbindung als eingeschlafen gilt. Die App liefert im
// Normalfall mindestens taeglich; zwei Tage Stille sind ein Signal.
const VERALTET_MIN = 60 * 48;

/**
 * Letzter Lauf der iOS-Sync-App (connections.meta.syncApp, lib/healthkit/
 * verarbeite.ts). Getrennt vom Kurzbefehl-Eingang: die App schreibt ihre
 * eigene Spur, und "nichts angekommen" darf nicht dastehen, wenn die App
 * laengst liefert.
 */
type SyncAppStand = {
  wann: string;
  trigger: string;
  samples: number;
  app: string;
  veraltetMin: number;
} | null;

/** Ab wann die Sync-App als abgerissen gilt — 6 h gelb, 24 h rot (AUFTRAG-IOS-SYNC-APP.md 3.2). */
const SYNC_APP_GELB_MIN = 6 * 60;
const SYNC_APP_ROT_MIN = 24 * 60;

function SyncAppStatus({ syncApp }: { syncApp: SyncAppStand }) {
  if (!syncApp) return null;
  const ton =
    syncApp.veraltetMin <= SYNC_APP_GELB_MIN
      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
      : syncApp.veraltetMin <= SYNC_APP_ROT_MIN
        ? "bg-amber-500/10 text-amber-700 dark:text-amber-500"
        : "bg-rose-500/10 text-rose-700 dark:text-rose-400";
  return (
    <div className={`mt-2 rounded-lg p-2 text-xs ${ton}`}>
      <p>
        Sync-App: letzter Lauf <strong>{syncApp.wann}</strong> ({syncApp.trigger}), {syncApp.samples}{" "}
        {syncApp.samples === 1 ? "Wert" : "Werte"} · Version {syncApp.app}
        {syncApp.veraltetMin > SYNC_APP_ROT_MIN
          ? " — seit über einem Tag nichts. Öffne die App einmal: wurde sie im App-Switcher weggewischt, läuft der Hintergrund-Sync erst danach wieder."
          : syncApp.veraltetMin > SYNC_APP_GELB_MIN
            ? " — schon eine Weile her; beim nächsten Entsperren oder Öffnen liefert sie nach."
            : ""}
      </p>
    </div>
  );
}

function EingangsStatus({ eingang, syncApp = null }: { eingang: Eingang; syncApp?: SyncAppStand }) {
  if (!eingang) {
    return (
      <>
        <SyncAppStatus syncApp={syncApp} />
        {!syncApp ? (
          <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-500">
            Bisher ist hier noch <strong>nichts angekommen</strong>. Läuft die Automatisierung laut App
            bereits, stimmt vermutlich das Token nicht — dann oben neu einrichten. Ein Aufruf mit falschem
            Token lässt sich keinem Konto zuordnen und taucht deshalb auch hier nicht auf.
          </p>
        ) : null}
      </>
    );
  }
  // Die Zeitspanne kommt fertig vom Server: Date.now() waehrend des Renderns
  // ist unrein und liefert bei jedem erneuten Rendern etwas anderes.
  const { wann, ignoriert, jeErkannt, erfolgWann, erfolgAnzahl } = eingang;
  const frisch = (eingang.veraltetMin ?? 0) <= VERALTET_MIN;
  const gut = eingang.ergebnis === "gespeichert" && frisch;
  return (
    <>
    <SyncAppStatus syncApp={syncApp} />
    <div
      className={`mt-2 space-y-1 rounded-lg p-2 text-xs ${
        gut
          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
          : "bg-amber-500/10 text-amber-700 dark:text-amber-500"
      }`}
    >
      <p>
        Letzter Eingang <strong>{wann}</strong>:{" "}
        {eingang.ergebnis === "gespeichert"
          ? `${eingang.gespeichert ?? 0} ${eingang.gespeichert === 1 ? "Eintrag" : "Einträge"} gespeichert`
          : eingang.ergebnis === "ohne werte"
            ? "kam an, enthielt aber nichts, was wir auswerten"
            : "kam an, war aber nicht lesbar"}
        {!frisch ? " — seither ist nichts mehr gekommen." : ""}
      </p>
      {/* Der letzte ERFOLG getrennt vom letzten Eingang. Wer zwei
          Automatisierungen hat (z.B. stündlich Schritte, täglich Ernährung),
          sah vorher immer nur die häufige — und damit dauerhaft "ohne Werte",
          obwohl die andere sauber lieferte. */}
      {erfolgWann && eingang.ergebnis !== "gespeichert" ? (
        <p>
          Zuletzt wirklich gespeichert: <strong>{erfolgWann}</strong>
          {erfolgAnzahl != null ? ` (${erfolgAnzahl})` : ""}.
        </p>
      ) : null}
      {/* Was ankam, aber ungenutzt blieb. Das ist meistens die Erklärung:
          die Automatisierung schickt Schritte und Kalorien statt Schlaf,
          Ruhepuls und HRV. */}
      {ignoriert?.length ? (
        <p>
          Nicht verwertet: {ignoriert.slice(0, 8).join(", ")}
          {ignoriert.length > 8 ? ` und ${ignoriert.length - 8} weitere` : ""}. Die Verbindung
          funktioniert also — es sind nur die falschen Metriken ausgewählt. In der App die
          Automatisierung öffnen → &bdquo;Select Health Metrics&ldquo; → genau diese anhaken:{" "}
          <strong>Sleep Analysis, Resting Heart Rate, Heart Rate Variability, Weight/Body Mass</strong>
          {" "}(für Ernährung zusätzlich Dietary Energy, Carbohydrates, Protein, Total Fat) — danach
          einmal manuell exportieren, dann wird diese Zeile grün.
        </p>
      ) : null}
      {jeErkannt?.length ? <p>Bisher erkannt: {jeErkannt.slice(0, 8).join(", ")}.</p> : null}
    </div>
    </>
  );
}

const KNOPF_VOLL =
  "mt-2 block rounded-full bg-brand px-4 py-2 text-center text-sm font-medium text-brand-foreground hover:opacity-90";
const KNOPF_RAND = "mt-1 mr-1 rounded-full border border-brand/40 px-3 py-1 font-medium text-brand hover:bg-brand/10";

export default function AppleHealthConnect({
  connected,
  eingang = null,
  syncApp = null,
  istAdmin = false,
}: {
  connected: boolean;
  eingang?: Eingang;
  /** Letzter Lauf der iOS-Sync-App, vom Server fertig gerechnet. */
  syncApp?: SyncAppStand;
  /** Nur der Betreiber sieht, WELCHE Variable fehlt — siehe /verbindungen. */
  istAdmin?: boolean;
}) {
  const [result, formAction, pending] = useActionState(connectAppleHealthAction, null);
  const [copied, setCopied] = useState(false);
  const [copiedApp, setCopiedApp] = useState(false);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  // Geraeteerkennung ohne Effekt: der Server kennt das Geraet nicht, und ein
  // setState im Effekt loest einen zweiten Render aus (React beanstandet das
  // zu Recht). useSyncExternalStore ist genau dafuer da — mit `false` als
  // Server-Antwort, damit die erste Ausgabe auf beiden Seiten gleich ist.
  const istApple = useSyncExternalStore(
    () => () => {}, // Das Geraet wechselt waehrend der Sitzung nicht.
    () => {
      const ua = navigator.userAgent;
      // iPadOS meldet sich seit Version 13 als "Macintosh" — ohne die
      // Touch-Pruefung faellt jedes iPad durch.
      return /iPhone|iPod|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    },
    () => false,
  );

  async function copy(text: string, welche: "kurz" | "app" | string) {
    try {
      await navigator.clipboard.writeText(text);
      if (welche === "kurz") setCopied(true);
      else if (welche === "app") setCopiedApp(true);
      else setCopiedLink(welche);
      setTimeout(() => {
        setCopied(false);
        setCopiedApp(false);
        setCopiedLink(null);
      }, 2000);
    } catch {
      /* Zwischenablage gesperrt — die Adresse steht ohnehin sichtbar da. */
    }
  }

  if (result) {
    // Für die Export-App und den fertigen Kurzbefehl genügt Adresse + Token —
    // beide schicken die Werte selbst mit. Die Platzhalter der
    // Selbstbau-Variante stören dort nur.
    const appUrl = `${result.ingestUrl}?token=${result.readyUrl.split("token=")[1]?.split("&")[0] ?? ""}`;
    const einrichtenLink = shortcutEinrichtenLink(appUrl);
    // Ohne den einmal vom Betreiber geteilten Kurzbefehl gibt es keinen
    // Ein-Tipp-Weg — dann steht die Export-App vorn und der Kurzbefehl ehrlich
    // als "noch nicht hinterlegt" dahinter, statt eine tote Anleitung zu zeigen.
    const kurzbefehlBereit = Boolean(result.shortcutUrl);

    // Die iOS-Sync-App (AUFTRAG-IOS-SYNC-APP.md, 2.2) — zwei Wege zum selben
    // Token: QR-Code fuer den Fall, dass die Seite am Laptop offen ist, und
    // ein Knopf, der die App auf DIESEM iPhone direkt oeffnet. Der Knopf tut
    // ohne installierte App nichts, deshalb steht die Reihenfolge dabei.
    const syncAppWeg = (
      <section className="mt-3 rounded-lg border border-brand/40 p-2.5">
        <p className="font-medium">
          Sync-App &bdquo;{SYNC_APP_NAME}&ldquo; — alles aus Apple Health, auch im Hintergrund
        </p>
        <p className="mt-1 text-zinc-500">
          Liest alles, was in Apple Health steht (Apple Watch, Oura, Cronometer, Zyklus-Apps …), und
          schickt es von selbst hierher: sofort bei neuen Daten, solange das iPhone entsperrt ist, und
          sicher bei jedem Öffnen. Kein Kurzbefehl, keine Export-App.
        </p>
        <ol className="ml-4 mt-2 list-decimal space-y-2">
          <li>
            <strong>App installieren</strong>
            {result.testflightUrl ? (
              <a href={result.testflightUrl} className={`${KNOPF_VOLL} w-fit`}>
                Über TestFlight installieren
              </a>
            ) : (
              <span className="text-zinc-500"> — der TestFlight-Link folgt, sobald die App bereitsteht (Phase 5).</span>
            )}
          </li>
          <li>
            <strong>Koppeln</strong> — mit Token und Adresse, nichts abtippen.
            {istApple ? (
              <a href={result.pairLink} className={`${KNOPF_VOLL} w-fit`}>
                Auf diesem iPhone koppeln
              </a>
            ) : (
              <div className="mt-2 flex flex-wrap items-start gap-3">
                <div
                  className="shrink-0 rounded-lg bg-white p-1 [&>svg]:h-[140px] [&>svg]:w-[140px]"
                  aria-label="QR-Code zum Koppeln der Sync-App"
                  // Das SVG stammt aus unserer eigenen Erzeugung (lib/syncAppQr.ts),
                  // nicht aus Nutzereingaben — kein fremdes Markup.
                  dangerouslySetInnerHTML={{ __html: result.qrSvg }}
                />
                <p className="text-zinc-500">
                  Mit der Kamera des iPhones scannen — die App öffnet sich gekoppelt. Oder den Link
                  kopieren und am iPhone öffnen.
                  <button type="button" onClick={() => copy(result.pairLink, "pair")} className={`${KNOPF_RAND} block`}>
                    {copiedLink === "pair" ? "Kopiert ✓" : "Kopplungs-Link kopieren"}
                  </button>
                </p>
              </div>
            )}
          </li>
          <li>
            In der App die Berechtigungen erteilen (<strong>Alle aktivieren</strong>). Danach zeigt die
            App unter <strong>Status</strong>, wann sie zuletzt geliefert hat — und hier steht es unter
            &bdquo;Letzter Eingang&ldquo;.
          </li>
        </ol>
        <p className="mt-2 text-zinc-500">
          Wischst du die App im App-Switcher weg, hört der Hintergrund-Sync auf, bis du sie wieder
          öffnest — das ist eine Regel von iOS, keine der App.
        </p>
      </section>
    );

    const kurzbefehlWeg = (
      <section className="mt-3 rounded-lg border border-brand/20 p-2.5">
        <p className="font-medium">
          {kurzbefehlBereit ? "Weg A" : "Weg B"} · Per Kurzbefehl — kostenlos, ohne Zusatz-App
        </p>
        {kurzbefehlBereit ? (
          <>
            <ol className="ml-4 mt-2 list-decimal space-y-3">
              <li>
                <strong>Kurzbefehl hinzufügen</strong> — öffnet Apples Kurzbefehle-App, dort einmal{" "}
                <strong>&bdquo;Kurzbefehl hinzufügen&ldquo;</strong> antippen. Fertig gebaut, nichts
                einzustellen.
                {istApple ? (
                  <a href={result.shortcutUrl ?? "#"} className={`${KNOPF_VOLL} w-fit`}>
                    &bdquo;{APPLE_SHORTCUT_NAME}&ldquo; hinzufügen
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => copy(result.shortcutUrl ?? "", "sc-add")}
                    className={KNOPF_RAND}
                  >
                    {copiedLink === "sc-add" ? "Kopiert ✓" : "Link zum Kurzbefehl kopieren"}
                  </button>
                )}
              </li>
              <li>
                <strong>Mit deinem Konto verbinden</strong> — führt den Kurzbefehl einmal aus und
                übergibt ihm deine persönliche Adresse. Nichts abtippen; er meldet sich mit
                &bdquo;verbunden&ldquo;.
                {istApple ? (
                  <a href={einrichtenLink} className={`${KNOPF_VOLL} w-fit`}>
                    Verbinden (1 Tipp)
                  </a>
                ) : (
                  <button type="button" onClick={() => copy(einrichtenLink, "sc-setup")} className={KNOPF_RAND}>
                    {copiedLink === "sc-setup" ? "Kopiert ✓" : "Verbinden-Link kopieren"}
                  </button>
                )}
              </li>
              <li>
                <strong>Täglich automatisch:</strong> Kurzbefehle-App → Tab{" "}
                <strong>Automation</strong> → <strong>+</strong> → <strong>Tageszeit</strong> (z.B.
                08:00, täglich) → <strong>&bdquo;Sofort ausführen&ldquo;</strong> → Kurzbefehl
                &bdquo;{APPLE_SHORTCUT_NAME}&ldquo; wählen.{" "}
                <span className="text-zinc-500">
                  Dieser eine Schritt (~30 Sekunden) bleibt Handarbeit — Apple lässt Automationen
                  weder teilen noch per Link anlegen.
                </span>
              </li>
            </ol>
            {!istApple ? (
              <p className="mt-2 rounded-lg bg-surface p-2 text-amber-700 dark:text-amber-500">
                Du bist gerade am Rechner. Die Knöpfe wirken nur auf dem iPhone — öffne diese Seite
                dort, oder kopiere die zwei Links und schick sie dir selbst.
              </p>
            ) : null}
          </>
        ) : (
          <>
            {istAdmin ? (
              <p className="mt-1 rounded-lg bg-amber-500/10 p-2 text-amber-700 dark:text-amber-500">
                Der fertige &bdquo;{APPLE_SHORTCUT_NAME}&ldquo;-Kurzbefehl ist auf diesem Server noch
                nicht hinterlegt. Sobald du ihn einmal erstellst und den iCloud-Link als{" "}
                <code className="rounded bg-surface px-1">APPLE_HEALTH_SHORTCUT_URL</code> einträgst
                (DEPLOYMENT.md Schritt 11), steht hier der Hinzufügen-Knopf für alle.
              </p>
            ) : (
              // Fuer den Athleten zaehlt nur, WAS er tun kann — nicht, welche
              // Umgebungsvariable dem Betreiber fehlt.
              <p className="mt-1 rounded-lg bg-surface p-2 text-zinc-600 dark:text-zinc-400">
                Der fertige Kurzbefehl steht hier noch nicht bereit. Bau ihn dir unten in ein paar
                Minuten selbst — oder nimm die Export-App.
              </p>
            )}
            {/* Der Verbinden-Knopf braucht den iCloud-Link NICHT — er ruft den
                Kurzbefehl nur ueber seinen Namen auf. Ihn hinter der
                Betreiber-Variable zu verstecken war ein Henne-Ei-Fehler: genau
                beim EINMALIGEN BAUEN (DEPLOYMENT.md Schritt 11, Testen) muss
                man den Kurzbefehl mit dem Konto verbinden, BEVOR es den
                iCloud-Link gibt. */}
            <p className="mt-2">
              Hast du den Kurzbefehl &bdquo;{APPLE_SHORTCUT_NAME}&ldquo; bereits auf deinem iPhone
              (selbst gebaut oder hinzugefügt), verbindet ihn dieser Knopf mit deinem Konto — er
              übergibt deine persönliche Adresse, nichts abtippen:
            </p>
            {istApple ? (
              <a href={einrichtenLink} className={`${KNOPF_VOLL} w-fit`}>
                Verbinden (1 Tipp)
              </a>
            ) : (
              <button type="button" onClick={() => copy(einrichtenLink, "sc-setup")} className={KNOPF_RAND}>
                {copiedLink === "sc-setup" ? "Kopiert ✓" : "Verbinden-Link kopieren (am iPhone öffnen)"}
              </button>
            )}
          </>
        )}
        <details className="mt-3">
          <summary className="cursor-pointer font-medium">
            Selbst bauen (ohne den fertigen Kurzbefehl)
          </summary>
          <p className="mt-1">Deine Adresse, mit Platzhaltern zum Ersetzen:</p>
          <code className="mt-1 block overflow-x-auto rounded-lg bg-surface px-2 py-1.5 font-mono break-all">
            {result.readyUrl}
          </code>
          <button type="button" onClick={() => copy(result.readyUrl, "kurz")} className={KNOPF_RAND}>
            {copied ? "Kopiert ✓" : "Adresse kopieren"}
          </button>
          <ol className="ml-4 mt-2 list-decimal space-y-1">
            <li>
              Kurzbefehle-App → neuer Kurzbefehl → Aktion{" "}
              <strong>&quot;Inhalte von URL abrufen&quot;</strong>, Adresse einsetzen und{" "}
              <strong>ohne Änderung ausführen</strong>. Es muss{" "}
              <code className="rounded bg-surface px-1">&quot;ok&quot;: true</code> zurückkommen.
            </li>
            <li>
              Dann pro Wert eine Aktion <strong>&quot;Gesundheitsdaten suchen&quot;</strong> davorsetzen
              (Typ wählen, Zeitraum &quot;heute&quot;) plus{" "}
              <strong>&quot;Statistik berechnen&quot;</strong> (Summe für Schlaf und Nährwerte,
              Durchschnitt für Ruhepuls/HRV).
            </li>
            <li>
              Die Platzhalter <code className="rounded bg-surface px-1">SCHLAF</code>,{" "}
              <code className="rounded bg-surface px-1">RUHEPULS</code>,{" "}
              <code className="rounded bg-surface px-1">HRV</code>,{" "}
              <code className="rounded bg-surface px-1">GEWICHT</code>,{" "}
              <code className="rounded bg-surface px-1">SCHRITTE</code>,{" "}
              <code className="rounded bg-surface px-1">VO2MAX</code>,{" "}
              <code className="rounded bg-surface px-1">KALORIEN</code>,{" "}
              <code className="rounded bg-surface px-1">KOHLENHYDRATE</code>,{" "}
              <code className="rounded bg-surface px-1">PROTEIN</code>,{" "}
              <code className="rounded bg-surface px-1">FETT</code> durch die jeweilige Variable
              ersetzen. Nicht benötigte einfach löschen.
            </li>
            <li>Unter Automation → &quot;Tageszeit&quot; einplanen, ohne Nachfrage ausführen.</li>
          </ol>
          <p className="mt-2 text-amber-700 dark:text-amber-500">
            Meldet der Kurzbefehl <em>&quot;keine Variable ausgewählt&quot;</em>, liegt es nicht an der
            Adresse: eine Gesundheits-Aktion hat dann noch keinen Datentyp gesetzt.
          </p>
        </details>
      </section>
    );

    const exportAppWeg = (
      <section className="mt-3 rounded-lg border border-brand/20 p-2.5">
        <p className="font-medium">
          {kurzbefehlBereit ? "Weg B" : "Weg A"} · Per Export-App — bequemer, aber kostenpflichtig
        </p>
        {/* Ehrlich, weil die Uebertragung nach dem Testzeitraum KOMMENTARLOS
            aufhoert — von aussen sieht das wie ein Defekt aus. Preisstand
            27.08.2026, help.healthyapps.dev/en/health-auto-export/faq. */}
        <p className="mt-1 text-zinc-500">
          Die REST-Übertragung ist in &bdquo;Health Auto Export&ldquo; eine Premium-Funktion: 7 Tage
          kostenlos testen, danach einmalig 24.99&nbsp;$ (Lifetime, kein Abo). Nach Ablauf des Tests
          hört die Übertragung kommentarlos auf — der Kurzbefehl-Weg ist davon unabhängig.
        </p>
        <ol className="ml-4 mt-2 list-decimal space-y-3">
          <li>
            <strong>Health Auto Export</strong> aus dem App Store laden und beim ersten Start den Zugriff
            auf Apple Health erlauben (oben rechts <strong>&quot;Alle aktivieren&quot;</strong> — sonst
            kommen später einzelne Werte nicht an).
            <a
              href="https://apps.apple.com/app/id1115567069"
              target="_blank"
              rel="noreferrer"
              className="mt-1 block w-fit rounded-full border border-brand/40 px-3 py-1 font-medium text-brand hover:bg-brand/10"
            >
              Im App Store öffnen
            </a>
          </li>
          <li>
            Diese beiden Knöpfe antippen — sie legen die Automatisierungen fertig eingerichtet an, mit
            deiner Adresse und deinem Token. Du musst nichts abtippen.
            {istApple ? (
              <div className="mt-2 space-y-2">
                {HAE_AUTOMATIONEN.map((a) => (
                  <a key={a.datatype} href={haeDeepLink(appUrl, a)} className={KNOPF_VOLL}>
                    {a.datatype === "healthMetrics"
                      ? "1 · Gesundheitsdaten einrichten"
                      : "2 · Trainings einrichten"}
                  </a>
                ))}
                <p className="text-zinc-500">
                  Öffnet sich nichts, ist die App noch nicht installiert — dann Schritt 1 zuerst.
                </p>
                {/* Der eigentliche Stolperstein, und bisher stand er nirgends:
                    die Automatisierung wird zwar fertig angelegt, welche
                    Metriken sie schickt, entscheidet aber die App-Auswahl. In
                    Produktion kamen dadurch monatelang nur Schritte und
                    Gehanalyse an — der Kanal lief, nur ohne alles, was ein
                    Trainingscoach braucht. */}
                <p className="rounded-lg bg-surface p-2 text-zinc-500">
                  Danach in der Automatisierung noch <strong>Select Health Metrics</strong> öffnen und{" "}
                  <strong>Sleep Analysis, Resting Heart Rate, Heart Rate Variability</strong> auswählen
                  (plus die Nährwerte, falls Cronometer nach Apple Health exportiert). Ohne das schickt
                  die App nur Schritte und Kalorien — die nutzen wir nicht. Was tatsächlich ankommt,
                  steht danach unten bei „Letzter Eingang“.
                </p>
              </div>
            ) : (
              <div className="mt-2 rounded-lg bg-surface p-2">
                <p className="text-amber-700 dark:text-amber-500">
                  Du bist gerade am Rechner. Die Knöpfe funktionieren nur auf dem iPhone — öffne diese
                  Seite dort, oder kopiere die zwei Links und schick sie dir selbst.
                </p>
                {HAE_AUTOMATIONEN.map((a) => (
                  <button
                    key={a.datatype}
                    type="button"
                    onClick={() => copy(haeDeepLink(appUrl, a), a.datatype)}
                    className={KNOPF_RAND}
                  >
                    {copiedLink === a.datatype
                      ? "Kopiert ✓"
                      : a.datatype === "healthMetrics"
                        ? "Link Gesundheitsdaten kopieren"
                        : "Link Trainings kopieren"}
                  </button>
                ))}
              </div>
            )}
          </li>
        </ol>

        <p className="mt-3">
          Danach in der App bei jeder Automatisierung einmal <strong>Run Now</strong> antippen. Kommt{" "}
          <code className="rounded bg-surface px-1">&quot;ok&quot;: true</code> zurück, steht die
          Verbindung — die Antwort listet unter <em>erkannt</em> auf, welche Werte angekommen sind, und
          unter <em>ignoriert</em>, was die App zwar schickt, wir aber nicht verwenden.
        </p>

        <details className="mt-3">
          <summary className="cursor-pointer font-medium">Von Hand einrichten, falls die Knöpfe nichts tun</summary>
          <p className="mt-1 font-medium text-brand">Deine persönliche Adresse:</p>
          <code className="mt-1 block overflow-x-auto rounded-lg bg-surface px-2 py-1.5 font-mono break-all">
            {appUrl}
          </code>
          <button type="button" onClick={() => copy(appUrl, "app")} className={KNOPF_RAND}>
            {copiedApp ? "Kopiert ✓" : "Adresse kopieren"}
          </button>
          <ol className="ml-4 mt-2 list-decimal space-y-1">
            <li>
              In der App unten auf <strong>Automations</strong>, dann oben rechts auf das{" "}
              <strong>+</strong>.
            </li>
            <li>
              Als Typ <strong>REST API</strong> wählen, Name frei (z.B. &quot;AI-Coach&quot;).
            </li>
            <li>
              Bei <strong>URL</strong> die Adresse von oben einsetzen. Sie enthält dein Token — ein
              Header ist nicht nötig, das Feld bleibt leer.
            </li>
            <li>
              <strong>Format: JSON</strong>. Bei <strong>Data Type</strong>{" "}
              <strong>Health Metrics</strong>, bei <strong>Period</strong> <strong>Today</strong>, bei
              der Häufigkeit z.B. jede Stunde.
            </li>
            <li>
              Mindestens <strong>Sleep Analysis</strong>, <strong>Resting Heart Rate</strong> und{" "}
              <strong>Heart Rate Variability</strong> auswählen.
            </li>
            <li>
              Das Ganze ein zweites Mal anlegen, diesmal mit <strong>Data Type: Workouts</strong> — dann
              kommen auch deine Apple-Watch-Einheiten an.
            </li>
          </ol>
        </details>
      </section>
    );

    return (
      <div className="mt-3 rounded-xl border border-brand/30 bg-brand/5 p-3 text-xs">
        <p className="font-medium text-brand">Verbunden — jetzt den Weg aufs iPhone wählen</p>
        {/* Die Sync-App zuerst: sie ist der Weg, der Kurzbefehl und Export-App
            ersetzt (AUFTRAG-IOS-SYNC-APP.md). Die beiden anderen bleiben als
            Rueckfall. Danach Reihenfolge nach Verfuegbarkeit: der kostenlose
            Zwei-Tipp-Weg vor der Export-App, sobald der geteilte Kurzbefehl
            hinterlegt ist. */}
        {syncAppWeg}
        {kurzbefehlBereit ? (
          <>
            {kurzbefehlWeg}
            {exportAppWeg}
          </>
        ) : (
          <>
            {exportAppWeg}
            {kurzbefehlWeg}
          </>
        )}

        <p className="mt-3 font-medium">Ernährung aus Cronometer</p>
        <p className="mt-1">
          Cronometer schreibt seine Tageswerte nach Apple Health und kommt darüber automatisch hier an —
          du erfasst also nichts doppelt. In Cronometer:{" "}
          <strong>Mehr → Apps &amp; Geräte verbinden → Apple Health</strong> aktivieren. Danach in Health
          Auto Export zusätzlich <strong>Dietary Energy</strong>, <strong>Carbohydrates</strong>,{" "}
          <strong>Protein</strong> und <strong>Total Fat</strong> auswählen.
        </p>
        <p className="mt-1 text-zinc-500">
          Kommen Werte aus Cronometer, gelten für diesen Tag NUR sie — deine Essensfotos werden dann
          nicht zusätzlich gezählt, sonst stünde alles doppelt in der Bilanz.
        </p>

        <p className="mt-3 text-zinc-500">
          Wer Garmin, Polar oder Whoop verbunden hat, braucht das hier meist gar nicht — die liefern
          Schlaf, Ruhepuls und HRV bereits. Die Adresse ist wie ein Passwort: nicht weitergeben.
          Verloren? Neu erzeugen, die alte wird dabei ungültig.
        </p>
      </div>
    );
  }

  return (
    <div>
      {connected && <EingangsStatus eingang={eingang} syncApp={syncApp} />}
      <form action={formAction} className="mt-2">
      <button
        type="submit"
        disabled={pending}
        className="shrink-0 rounded-full bg-brand px-4 py-1.5 text-sm font-medium text-brand-foreground hover:opacity-90 disabled:opacity-50"
      >
        {pending ? "..." : connected ? "Neu einrichten" : "Verbinden"}
      </button>
      </form>
    </div>
  );
}
