"use client";

import { useActionState, useState, useSyncExternalStore, type ReactNode } from "react";
import { connectAppleHealthAction } from "@/lib/actions";
import { HAE_AUTOMATIONEN, haeDeepLink } from "@/lib/healthAutoExportLink";
import { APPLE_SHORTCUT_NAME, shortcutEinrichtenLink } from "@/lib/appleShortcutLink";
import { TOKEN_PLATZHALTER } from "@/lib/appleHealthAdresse";
import { SYNC_APP_NAME } from "@/lib/syncAppLink";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { tonKlasse } from "@/components/analytics/klartext/Rahmen";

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
//
// ── ERSCHEINUNG: KLARTEXT ────────────────────────────────────────────────────
// Dieselbe Sprache wie /profil und das Dashboard: Haarlinien statt Karten,
// Beschriftungen in Kapitaelchen, Pillen-Knoepfe, Adressen in Mono mit
// Haarlinien-Rahmen. Warnungen laufen ueber `Hinweis` (ein Steg links, keine
// Farbflaeche), Erfolg ist nur eine Textfarbe (tonKlasse "gut"). Jede Zeile
// aus Text und Aktion darf auf dem Handy umbrechen — nichts erzwingt ein
// Nebeneinander.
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

// ── DIE BAUSTEINE DER ERSCHEINUNG ───────────────────────────────────────────
const EYEBROW = "text-[11px] font-medium uppercase tracking-[0.11em] text-faint";
const KNOPF_VOLL =
  "inline-flex items-center rounded-full bg-brand px-4 py-2 text-[13px] font-medium text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out hover:opacity-90 active:scale-[0.97] disabled:opacity-60";
const KNOPF_LEISE =
  "inline-flex items-center rounded-full border border-hairline px-4 py-1.5 text-[13px] text-ink hover:border-rule disabled:opacity-60";
const CODE_INLINE = "rounded-[4px] border border-hairline px-1 py-px font-mono text-[11.5px] text-ink";
const ADRESSE = "block break-all rounded-[6px] border border-hairline px-2.5 py-1.5 font-mono text-[12px] text-ink";
const LISTE = "list-decimal pl-5 marker:text-faint";
/** Eine Zeile aus Aktion(en) unter einem Text: die Knoepfe brechen auf dem Handy um, statt zu quetschen. */
const AKTIONEN = "mt-2 flex flex-wrap items-center gap-x-3 gap-y-2";
/** Ein Abschnitt unter dem vorigen — Haarlinie statt Karte. */
const ABSCHNITT = "mt-4 border-t border-hairline pt-4";

function SyncAppStatus({ syncApp }: { syncApp: SyncAppStand }) {
  if (!syncApp) return null;
  const text: ReactNode = (
    <>
      Sync-App: letzter Lauf <strong>{syncApp.wann}</strong> ({syncApp.trigger}), {syncApp.samples}{" "}
      {syncApp.samples === 1 ? "Wert" : "Werte"} · Version {syncApp.app}
      {syncApp.veraltetMin > SYNC_APP_ROT_MIN
        ? " — seit über einem Tag nichts. Öffne die App einmal: wurde sie im App-Switcher weggewischt, läuft der Hintergrund-Sync erst danach wieder."
        : syncApp.veraltetMin > SYNC_APP_GELB_MIN
          ? " — schon eine Weile her; beim nächsten Entsperren oder Öffnen liefert sie nach."
          : ""}
    </>
  );
  // Frisch = nur eine Textfarbe. Erst wenn die Spur abreisst, kommt der Steg.
  if (syncApp.veraltetMin <= SYNC_APP_GELB_MIN) {
    return <p className={`mt-2 text-[13px] leading-snug ${tonKlasse("gut")}`}>{text}</p>;
  }
  return (
    <div className="mt-2">
      <Hinweis art={syncApp.veraltetMin <= SYNC_APP_ROT_MIN ? "warnung" : "gefahr"}>{text}</Hinweis>
    </div>
  );
}

function EingangsStatus({ eingang, syncApp = null }: { eingang: Eingang; syncApp?: SyncAppStand }) {
  if (!eingang) {
    return (
      <>
        <SyncAppStatus syncApp={syncApp} />
        {!syncApp ? (
          <div className="mt-2">
            <Hinweis art="warnung">
              Bisher ist hier noch <strong>nichts angekommen</strong>. Läuft die Automatisierung laut App
              bereits, stimmt vermutlich das Token nicht — dann oben neu einrichten. Ein Aufruf mit falschem
              Token lässt sich keinem Konto zuordnen und taucht deshalb auch hier nicht auf.
            </Hinweis>
          </div>
        ) : null}
      </>
    );
  }
  // Die Zeitspanne kommt fertig vom Server: Date.now() waehrend des Renderns
  // ist unrein und liefert bei jedem erneuten Rendern etwas anderes.
  const { wann, ignoriert, jeErkannt, erfolgWann, erfolgAnzahl } = eingang;
  const frisch = (eingang.veraltetMin ?? 0) <= VERALTET_MIN;
  const gut = eingang.ergebnis === "gespeichert" && frisch;

  const zeile: ReactNode = (
    <>
      Letzter Eingang <strong>{wann}</strong>:{" "}
      {eingang.ergebnis === "gespeichert"
        ? `${eingang.gespeichert ?? 0} ${eingang.gespeichert === 1 ? "Eintrag" : "Einträge"} gespeichert`
        : eingang.ergebnis === "ohne werte"
          ? "kam an, enthielt aber nichts, was wir auswerten"
          : "kam an, war aber nicht lesbar"}
      {!frisch ? " — seither ist nichts mehr gekommen." : ""}
    </>
  );

  // Die Zusaetze unter der Hauptzeile — dieselben in beiden Stimmungen.
  const zusaetze: { key: string; node: ReactNode }[] = [];
  // Der letzte ERFOLG getrennt vom letzten Eingang. Wer zwei
  // Automatisierungen hat (z.B. stuendlich Schritte, taeglich Ernaehrung),
  // sah vorher immer nur die haeufige — und damit dauerhaft "ohne Werte",
  // obwohl die andere sauber lieferte.
  if (erfolgWann && eingang.ergebnis !== "gespeichert") {
    zusaetze.push({
      key: "erfolg",
      node: (
        <>
          Zuletzt wirklich gespeichert: <strong>{erfolgWann}</strong>
          {erfolgAnzahl != null ? ` (${erfolgAnzahl})` : ""}.
        </>
      ),
    });
  }
  // Was ankam, aber ungenutzt blieb. Das ist meistens die Erklaerung:
  // die Automatisierung schickt Schritte und Kalorien statt Schlaf,
  // Ruhepuls und HRV.
  if (ignoriert?.length) {
    zusaetze.push({
      key: "ignoriert",
      node: (
        <>
          Nicht verwertet: {ignoriert.slice(0, 8).join(", ")}
          {ignoriert.length > 8 ? ` und ${ignoriert.length - 8} weitere` : ""}. Die Verbindung
          funktioniert also — es sind nur die falschen Metriken ausgewählt. In der App die
          Automatisierung öffnen → &bdquo;Select Health Metrics&ldquo; → genau diese anhaken:{" "}
          <strong>Sleep Analysis, Resting Heart Rate, Heart Rate Variability, Weight/Body Mass</strong>
          {" "}(für Ernährung zusätzlich Dietary Energy, Carbohydrates, Protein, Total Fat) — danach
          einmal manuell exportieren, dann wird diese Zeile grün.
        </>
      ),
    });
  }
  if (jeErkannt?.length) {
    zusaetze.push({ key: "erkannt", node: <>Bisher erkannt: {jeErkannt.slice(0, 8).join(", ")}.</> });
  }

  if (gut) {
    return (
      <>
        <SyncAppStatus syncApp={syncApp} />
        <div className="mt-2 space-y-1 text-[13px] leading-snug">
          <p className={tonKlasse("gut")}>{zeile}</p>
          {zusaetze.map((z) => (
            <p key={z.key} className="text-muted">
              {z.node}
            </p>
          ))}
        </div>
      </>
    );
  }
  return (
    <>
      <SyncAppStatus syncApp={syncApp} />
      <div className="mt-2">
        <Hinweis art="warnung">
          <span className="block">{zeile}</span>
          {zusaetze.map((z) => (
            <span key={z.key} className="mt-1 block">
              {z.node}
            </span>
          ))}
        </Hinweis>
      </div>
    </>
  );
}

export default function AppleHealthConnect({
  connected,
  eingang = null,
  syncApp = null,
  istAdmin = false,
  adresse = null,
}: {
  connected: boolean;
  eingang?: Eingang;
  /** Letzter Lauf der iOS-Sync-App, vom Server fertig gerechnet. */
  syncApp?: SyncAppStand;
  /** Nur der Betreiber sieht, WELCHE Variable fehlt — siehe /verbindungen. */
  istAdmin?: boolean;
  /**
   * Die Ingest-Adresse OHNE Token, vom Server gerechnet
   * (lib/appleHealthAdresse.ts). Fuer die schreibgeschuetzte Ansicht: zeigt,
   * wohin eine bestehende Automation schicken muss, ohne etwas zu rotieren.
   */
  adresse?: { ingestUrl: string; vorlage: string } | null;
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
      <section className={ABSCHNITT}>
        <p className={EYEBROW}>Sync-App</p>
        <p className="mt-1 text-[13.5px] text-ink">
          &bdquo;{SYNC_APP_NAME}&ldquo; — alles aus Apple Health, auch im Hintergrund
        </p>
        <p className="mt-1 max-w-[80ch]">
          Liest alles, was in Apple Health steht (Apple Watch, Oura, Cronometer, Zyklus-Apps …), und
          schickt es von selbst hierher: sofort bei neuen Daten, solange das iPhone entsperrt ist, und
          sicher bei jedem Öffnen. Kein Kurzbefehl, keine Export-App.
        </p>
        <ol className={`mt-3 space-y-3 ${LISTE}`}>
          <li>
            <strong>App installieren</strong>
            {result.testflightUrl ? (
              <div className={AKTIONEN}>
                <a href={result.testflightUrl} className={KNOPF_VOLL}>
                  Über TestFlight installieren
                </a>
              </div>
            ) : (
              <span> — der TestFlight-Link folgt, sobald die App bereitsteht (Phase 5).</span>
            )}
          </li>
          <li>
            <strong>Koppeln</strong> — mit Token und Adresse, nichts abtippen.
            {istApple ? (
              <div className={AKTIONEN}>
                <a href={result.pairLink} className={KNOPF_VOLL}>
                  Auf diesem iPhone koppeln
                </a>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-3">
                {/* Der QR-Code bringt seinen weissen Grund selbst mit
                    (lib/syncAppQr.ts zeichnet ihn ins SVG) — kein Rahmen,
                    keine Flaeche darum. */}
                <div
                  role="img"
                  className="shrink-0 [&>svg]:h-[140px] [&>svg]:w-[140px]"
                  aria-label="QR-Code zum Koppeln der Sync-App"
                  // Das SVG stammt aus unserer eigenen Erzeugung (lib/syncAppQr.ts),
                  // nicht aus Nutzereingaben — kein fremdes Markup.
                  dangerouslySetInnerHTML={{ __html: result.qrSvg }}
                />
                <div className="min-w-0 flex-1 basis-[14rem]">
                  <p>
                    Mit der Kamera des iPhones scannen — die App öffnet sich gekoppelt. Oder den Link
                    kopieren und am iPhone öffnen.
                  </p>
                  <div className={AKTIONEN}>
                    <button type="button" onClick={() => copy(result.pairLink, "pair")} className={KNOPF_LEISE}>
                      {copiedLink === "pair" ? "Kopiert ✓" : "Kopplungs-Link kopieren"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </li>
          <li>
            In der App die Berechtigungen erteilen (<strong>Alle aktivieren</strong>). Danach zeigt die
            App unter <strong>Status</strong>, wann sie zuletzt geliefert hat — und hier steht es unter
            &bdquo;Letzter Eingang&ldquo;.
          </li>
        </ol>
        <p className="mt-3 max-w-[80ch]">
          Wischst du die App im App-Switcher weg, hört der Hintergrund-Sync auf, bis du sie wieder
          öffnest — das ist eine Regel von iOS, keine der App.
        </p>
      </section>
    );

    const kurzbefehlWeg = (
      <section className={ABSCHNITT}>
        <p className={EYEBROW}>{kurzbefehlBereit ? "Weg A" : "Weg B"} · Per Kurzbefehl</p>
        <p className="mt-1 text-[13.5px] text-ink">Kostenlos, ohne Zusatz-App</p>
        {kurzbefehlBereit ? (
          <>
            <ol className={`mt-3 space-y-3 ${LISTE}`}>
              <li>
                <strong>Kurzbefehl hinzufügen</strong> — öffnet Apples Kurzbefehle-App, dort einmal{" "}
                <strong>&bdquo;Kurzbefehl hinzufügen&ldquo;</strong> antippen. Fertig gebaut, nichts
                einzustellen.
                <div className={AKTIONEN}>
                  {istApple ? (
                    <a href={result.shortcutUrl ?? "#"} className={KNOPF_VOLL}>
                      &bdquo;{APPLE_SHORTCUT_NAME}&ldquo; hinzufügen
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => copy(result.shortcutUrl ?? "", "sc-add")}
                      className={KNOPF_LEISE}
                    >
                      {copiedLink === "sc-add" ? "Kopiert ✓" : "Link zum Kurzbefehl kopieren"}
                    </button>
                  )}
                </div>
              </li>
              <li>
                <strong>Mit deinem Konto verbinden</strong> — führt den Kurzbefehl einmal aus und
                übergibt ihm deine persönliche Adresse. Nichts abtippen; er meldet sich mit
                &bdquo;verbunden&ldquo;.
                <div className={AKTIONEN}>
                  {istApple ? (
                    <a href={einrichtenLink} className={KNOPF_VOLL}>
                      Verbinden (1 Tipp)
                    </a>
                  ) : (
                    <button type="button" onClick={() => copy(einrichtenLink, "sc-setup")} className={KNOPF_LEISE}>
                      {copiedLink === "sc-setup" ? "Kopiert ✓" : "Verbinden-Link kopieren"}
                    </button>
                  )}
                </div>
              </li>
              <li>
                <strong>Täglich automatisch:</strong> Kurzbefehle-App → Tab{" "}
                <strong>Automation</strong> → <strong>+</strong> → <strong>Tageszeit</strong> (z.B.
                08:00, täglich) → <strong>&bdquo;Sofort ausführen&ldquo;</strong> → Kurzbefehl
                &bdquo;{APPLE_SHORTCUT_NAME}&ldquo; wählen.{" "}
                <span className="text-faint">
                  Dieser eine Schritt (~30 Sekunden) bleibt Handarbeit — Apple lässt Automationen
                  weder teilen noch per Link anlegen.
                </span>
              </li>
            </ol>
            {!istApple ? (
              <div className="mt-3">
                <Hinweis art="warnung">
                  Du bist gerade am Rechner. Die Knöpfe wirken nur auf dem iPhone — öffne diese Seite
                  dort, oder kopiere die zwei Links und schick sie dir selbst.
                </Hinweis>
              </div>
            ) : null}
          </>
        ) : (
          <>
            {istAdmin ? (
              <div className="mt-2">
                <Hinweis art="warnung">
                  Der fertige &bdquo;{APPLE_SHORTCUT_NAME}&ldquo;-Kurzbefehl ist auf diesem Server noch
                  nicht hinterlegt. Sobald du ihn einmal erstellst und den iCloud-Link als{" "}
                  <code className={CODE_INLINE}>APPLE_HEALTH_SHORTCUT_URL</code> einträgst
                  (DEPLOYMENT.md Schritt 11), steht hier der Hinzufügen-Knopf für alle.
                </Hinweis>
              </div>
            ) : (
              // Fuer den Athleten zaehlt nur, WAS er tun kann — nicht, welche
              // Umgebungsvariable dem Betreiber fehlt.
              <p className="mt-2 max-w-[80ch]">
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
            <p className="mt-2 max-w-[80ch]">
              Hast du den Kurzbefehl &bdquo;{APPLE_SHORTCUT_NAME}&ldquo; bereits auf deinem iPhone
              (selbst gebaut oder hinzugefügt), verbindet ihn dieser Knopf mit deinem Konto — er
              übergibt deine persönliche Adresse, nichts abtippen:
            </p>
            <div className={AKTIONEN}>
              {istApple ? (
                <a href={einrichtenLink} className={KNOPF_VOLL}>
                  Verbinden (1 Tipp)
                </a>
              ) : (
                <button type="button" onClick={() => copy(einrichtenLink, "sc-setup")} className={KNOPF_LEISE}>
                  {copiedLink === "sc-setup" ? "Kopiert ✓" : "Verbinden-Link kopieren (am iPhone öffnen)"}
                </button>
              )}
            </div>
          </>
        )}
        <details className="mt-3 border-t border-hairline pt-3">
          <summary className="cursor-pointer text-[13px] font-medium text-ink">
            Selbst bauen (ohne den fertigen Kurzbefehl)
          </summary>
          <p className="mt-2">Deine Adresse, mit Platzhaltern zum Ersetzen:</p>
          <code className={`mt-1 ${ADRESSE}`}>{result.readyUrl}</code>
          <div className={AKTIONEN}>
            <button type="button" onClick={() => copy(result.readyUrl, "kurz")} className={KNOPF_LEISE}>
              {copied ? "Kopiert ✓" : "Adresse kopieren"}
            </button>
          </div>
          <ol className={`mt-3 space-y-1.5 ${LISTE}`}>
            <li>
              Kurzbefehle-App → neuer Kurzbefehl → Aktion{" "}
              <strong>&quot;Inhalte von URL abrufen&quot;</strong>, Adresse einsetzen und{" "}
              <strong>ohne Änderung ausführen</strong>. Es muss{" "}
              <code className={CODE_INLINE}>&quot;ok&quot;: true</code> zurückkommen.
            </li>
            <li>
              Dann pro Wert eine Aktion <strong>&quot;Gesundheitsdaten suchen&quot;</strong> davorsetzen
              (Typ wählen, Zeitraum &quot;heute&quot;) plus{" "}
              <strong>&quot;Statistik berechnen&quot;</strong> (Summe für Schlaf und Nährwerte,
              Durchschnitt für Ruhepuls/HRV).
            </li>
            <li>
              Die Platzhalter <code className={CODE_INLINE}>SCHLAF</code>,{" "}
              <code className={CODE_INLINE}>RUHEPULS</code>,{" "}
              <code className={CODE_INLINE}>HRV</code>,{" "}
              <code className={CODE_INLINE}>GEWICHT</code>,{" "}
              <code className={CODE_INLINE}>SCHRITTE</code>,{" "}
              <code className={CODE_INLINE}>VO2MAX</code>,{" "}
              <code className={CODE_INLINE}>KALORIEN</code>,{" "}
              <code className={CODE_INLINE}>KOHLENHYDRATE</code>,{" "}
              <code className={CODE_INLINE}>PROTEIN</code>,{" "}
              <code className={CODE_INLINE}>FETT</code> durch die jeweilige Variable
              ersetzen. Nicht benötigte einfach löschen.
            </li>
            <li>Unter Automation → &quot;Tageszeit&quot; einplanen, ohne Nachfrage ausführen.</li>
          </ol>
          <div className="mt-2">
            <Hinweis art="warnung">
              Meldet der Kurzbefehl <em>&quot;keine Variable ausgewählt&quot;</em>, liegt es nicht an der
              Adresse: eine Gesundheits-Aktion hat dann noch keinen Datentyp gesetzt.
            </Hinweis>
          </div>
        </details>
      </section>
    );

    const exportAppWeg = (
      <section className={ABSCHNITT}>
        <p className={EYEBROW}>{kurzbefehlBereit ? "Weg B" : "Weg A"} · Per Export-App</p>
        <p className="mt-1 text-[13.5px] text-ink">Bequemer, aber kostenpflichtig</p>
        {/* Ehrlich, weil die Uebertragung nach dem Testzeitraum KOMMENTARLOS
            aufhoert — von aussen sieht das wie ein Defekt aus. Preisstand
            27.08.2026, help.healthyapps.dev/en/health-auto-export/faq. */}
        <p className="mt-1 max-w-[80ch]">
          Die REST-Übertragung ist in &bdquo;Health Auto Export&ldquo; eine Premium-Funktion: 7 Tage
          kostenlos testen, danach einmalig 24.99&nbsp;$ (Lifetime, kein Abo). Nach Ablauf des Tests
          hört die Übertragung kommentarlos auf — der Kurzbefehl-Weg ist davon unabhängig.
        </p>
        <ol className={`mt-3 space-y-3 ${LISTE}`}>
          <li>
            <strong>Health Auto Export</strong> aus dem App Store laden und beim ersten Start den Zugriff
            auf Apple Health erlauben (oben rechts <strong>&quot;Alle aktivieren&quot;</strong> — sonst
            kommen später einzelne Werte nicht an).
            <div className={AKTIONEN}>
              <a
                href="https://apps.apple.com/app/id1115567069"
                target="_blank"
                rel="noreferrer"
                className={KNOPF_LEISE}
              >
                Im App Store öffnen
              </a>
            </div>
          </li>
          <li>
            Diese beiden Knöpfe antippen — sie legen die Automatisierungen fertig eingerichtet an, mit
            deiner Adresse und deinem Token. Du musst nichts abtippen.
            {istApple ? (
              <div className="mt-2 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {HAE_AUTOMATIONEN.map((a) => (
                    <a key={a.datatype} href={haeDeepLink(appUrl, a)} className={KNOPF_VOLL}>
                      {a.datatype === "healthMetrics"
                        ? "1 · Gesundheitsdaten einrichten"
                        : "2 · Trainings einrichten"}
                    </a>
                  ))}
                </div>
                <p>Öffnet sich nichts, ist die App noch nicht installiert — dann Schritt 1 zuerst.</p>
                {/* Der eigentliche Stolperstein, und bisher stand er nirgends:
                    die Automatisierung wird zwar fertig angelegt, welche
                    Metriken sie schickt, entscheidet aber die App-Auswahl. In
                    Produktion kamen dadurch monatelang nur Schritte und
                    Gehanalyse an — der Kanal lief, nur ohne alles, was ein
                    Trainingscoach braucht. */}
                <Hinweis art="info">
                  Danach in der Automatisierung noch <strong>Select Health Metrics</strong> öffnen und{" "}
                  <strong>Sleep Analysis, Resting Heart Rate, Heart Rate Variability</strong> auswählen
                  (plus die Nährwerte, falls Cronometer nach Apple Health exportiert). Ohne das schickt
                  die App nur Schritte und Kalorien — die nutzen wir nicht. Was tatsächlich ankommt,
                  steht danach unten bei „Letzter Eingang“.
                </Hinweis>
              </div>
            ) : (
              <div className="mt-2 space-y-2">
                <Hinweis art="warnung">
                  Du bist gerade am Rechner. Die Knöpfe funktionieren nur auf dem iPhone — öffne diese
                  Seite dort, oder kopiere die zwei Links und schick sie dir selbst.
                </Hinweis>
                <div className="flex flex-wrap gap-2">
                  {HAE_AUTOMATIONEN.map((a) => (
                    <button
                      key={a.datatype}
                      type="button"
                      onClick={() => copy(haeDeepLink(appUrl, a), a.datatype)}
                      className={KNOPF_LEISE}
                    >
                      {copiedLink === a.datatype
                        ? "Kopiert ✓"
                        : a.datatype === "healthMetrics"
                          ? "Link Gesundheitsdaten kopieren"
                          : "Link Trainings kopieren"}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </li>
        </ol>

        <p className="mt-3 max-w-[80ch]">
          Danach in der App bei jeder Automatisierung einmal <strong>Run Now</strong> antippen. Kommt{" "}
          <code className={CODE_INLINE}>&quot;ok&quot;: true</code> zurück, steht die
          Verbindung — die Antwort listet unter <em>erkannt</em> auf, welche Werte angekommen sind, und
          unter <em>ignoriert</em>, was die App zwar schickt, wir aber nicht verwenden.
        </p>

        <details className="mt-3 border-t border-hairline pt-3">
          <summary className="cursor-pointer text-[13px] font-medium text-ink">
            Von Hand einrichten, falls die Knöpfe nichts tun
          </summary>
          <p className="mt-2 text-ink">Deine persönliche Adresse:</p>
          <code className={`mt-1 ${ADRESSE}`}>{appUrl}</code>
          <div className={AKTIONEN}>
            <button type="button" onClick={() => copy(appUrl, "app")} className={KNOPF_LEISE}>
              {copiedApp ? "Kopiert ✓" : "Adresse kopieren"}
            </button>
          </div>
          <ol className={`mt-3 space-y-1.5 ${LISTE}`}>
            <li>
              In der App unten auf <strong>Automations</strong>, dann oben rechts auf das{" "}
              <strong>+</strong>.
            </li>
            <li>
              Als Typ <strong>REST API</strong> wählen, Name frei (z.B. &quot;Sniixx&quot;).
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
      // min-w-0, damit die Mono-Adressen (break-all) den Kasten des
      // Anbieters nicht sprengen; [&_strong] setzt die Hervorhebung einmal
      // fuer alle Abschnitte, statt sie an jeder Stelle zu wiederholen.
      <div className="mt-3 min-w-0 text-[13px] leading-snug text-muted [&_strong]:font-medium [&_strong]:text-ink">
        <p className={`text-[13.5px] font-medium ${tonKlasse("gut")}`}>
          Verbunden — jetzt den Weg aufs iPhone wählen
        </p>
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

        <section className={ABSCHNITT}>
          <p className={EYEBROW}>Ernährung aus Cronometer</p>
          <p className="mt-2 max-w-[80ch]">
            Cronometer schreibt seine Tageswerte nach Apple Health und kommt darüber automatisch hier an —
            du erfasst also nichts doppelt. In Cronometer:{" "}
            <strong>Mehr → Apps &amp; Geräte verbinden → Apple Health</strong> aktivieren. Danach in Health
            Auto Export zusätzlich <strong>Dietary Energy</strong>, <strong>Carbohydrates</strong>,{" "}
            <strong>Protein</strong> und <strong>Total Fat</strong> auswählen.
          </p>
          <p className="mt-1 max-w-[80ch]">
            Kommen Werte aus Cronometer, gelten für diesen Tag NUR sie — deine Essensfotos werden dann
            nicht zusätzlich gezählt, sonst stünde alles doppelt in der Bilanz.
          </p>
        </section>

        <p className={`${ABSCHNITT} max-w-[80ch] text-[12.5px] text-faint`}>
          Wer Garmin, Polar oder Whoop verbunden hat, braucht das hier meist gar nicht — die liefern
          Schlaf, Ruhepuls und HRV bereits. Die Adresse ist wie ein Passwort: nicht weitergeben.
          Verloren? Neu erzeugen, die alte wird dabei ungültig.
        </p>
      </div>
    );
  }

  return (
    // Ohne Verbindung steht hier nur der Knopf; min-w-0 erst, wenn Text dazu
    // kommt (sonst duerfte der Kasten den Knopf selbst abschneiden).
    <div className={connected ? "min-w-0" : undefined}>
      {connected && <EingangsStatus eingang={eingang} syncApp={syncApp} />}
      {/* SCHREIBGESCHUETZT: zeigt die Adresse, rotiert nichts. Bis hierher
          war "Neu einrichten" der einzige Weg, die Adresse zu sehen — und der
          macht das bestehende Token ungueltig. Wer eine haengende Automation
          pruefen will, braucht die Adresse OHNE diesen Nebeneffekt. Das Token
          selbst ist nirgends mehr lesbar (nur sein Hash ist gespeichert),
          deshalb steht an seiner Stelle ein Platzhalter. */}
      {connected && adresse && (
        <details className="mt-2">
          <summary className="cursor-pointer text-[13px] text-muted hover:text-ink">Adresse anzeigen (ohne Token)</summary>
          <p className="mt-2 max-w-[80ch] text-[12.5px] text-muted">
            Dahin muss deine Automation schicken — Kurzbefehl, Export-App oder Sync-App. Das Token steht nur in
            deiner Automation; hier ist es nicht mehr abrufbar, weil nur sein Fingerabdruck gespeichert ist.
            Diese Ansicht ändert nichts: dein bestehendes Token bleibt gültig.
          </p>
          <p className="mt-2 text-[12px] text-faint">Endpunkt</p>
          <code className={`mt-1 ${ADRESSE}`}>{adresse.ingestUrl}</code>
          <p className="mt-2 text-[12px] text-faint">Kurzbefehl-Vorlage (Platzhalter ersetzen, {TOKEN_PLATZHALTER} ist dein Token)</p>
          <code className={`mt-1 ${ADRESSE}`}>{adresse.vorlage}</code>
          <div className={AKTIONEN}>
            <button type="button" onClick={() => copy(adresse.ingestUrl, "adresse")} className={KNOPF_LEISE}>
              {copiedLink === "adresse" ? "Kopiert ✓" : "Endpunkt kopieren"}
            </button>
          </div>
          <p className="mt-2 max-w-[80ch] text-[12px] text-faint">
            Token verloren? Dann — und nur dann — unten &bdquo;Neu einrichten&ldquo;: das erzeugt ein neues und macht
            das alte ungültig.
          </p>
        </details>
      )}
      <form action={formAction} className="mt-2">
        {/* "Verbinden" ist die eine Handlung, die es hier gibt — primaer.
            "Neu einrichten" macht die alte Adresse ungueltig und ist der
            seltene Fall: leise, damit der Knopf nicht dazu einlaedt. */}
        <button type="submit" disabled={pending} className={connected ? KNOPF_LEISE : KNOPF_VOLL}>
          {pending ? "..." : connected ? "Neu einrichten" : "Verbinden"}
        </button>
      </form>
    </div>
  );
}
