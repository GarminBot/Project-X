/**
 * /abo — Probezeit-Stand, die zwei Abos, der Weg zu Stripe und zurueck.
 *
 * Die Seite ENTSCHEIDET nichts ueber das Abo: sie zeigt die Lage aus
 * athlete_profiles (lib/probezeit.ts, lib/abo.ts), schickt den Athleten per
 * Server Action zu Stripe (lib/aboActions.ts) und liest danach wieder nur die
 * Datenbank. Ob bezahlt wurde, weiss allein der Webhook.
 *
 * Eine Ausnahme, bewusst: direkt nach dem Checkout (?erfolg=1), nach der
 * Rueckkehr aus dem Kundenportal (?portal=1) oder wenn der gespeicherte
 * Zustand offensichtlich veraltet ist (aktiv laut Status, aber ueber der
 * Kulanz), holt die Seite die neueste Subscription des Kunden bei Stripe und
 * schreibt sie ueber denselben Pfad wie der Webhook (lib/aboAbgleich.ts).
 * Sonst saehe der Athlet nach dem Bezahlen "Probezeit abgelaufen" und nach
 * dem Kuendigen "verlängert sich", bis das Ereignis eintrifft — und Stripe
 * garantiert dafuer keinen Zeitpunkt.
 */

import Link from "next/link";
import { requireExistingUser } from "@/lib/auth";
import { leseProbezeitAnker } from "@/lib/repo";
import { probezeitAktiv, probezeitLage, probezeitTageFuer, probezeitText } from "@/lib/probezeit";
import { JAHR_ERSPARNIS_CHF, LEERES_ABO, PREISE, type AboPlan } from "@/lib/abo";
import { gleicheAboAb } from "@/lib/aboAbgleich";
import { zeitzoneOderZurich } from "@/lib/time";
import { AboPauseAbschnitt, type PauseSuche } from "@/components/AboPauseAbschnitt";
import { stripeKonfiguriert } from "@/lib/stripe";
import { fordereEmpfehlungsCodeAction, oeffnePortalAction, starteCheckoutAction, type AboFehler } from "@/lib/aboActions";
import {
  BELOHNUNG_RAPPEN,
  BONUS_TAGE,
  einladungsTage,
  chfText,
  HALTEFRIST_TAGE,
  MAX_OFFENE_CODES,
  SPEZIAL_BELOHNUNG_RAPPEN,
  SPEZIAL_WERBER_TAGE,
  uebersicht,
  WERBER_TAGE,
} from "@/lib/empfehlungen";
import { publicAppUrl } from "@/lib/appUrl";
import { EmpfehlungsBlock, SpezialcodeBlock } from "@/components/EmpfehlungsBlock";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { vorname } from "@/lib/vorname";
import SubmitButton from "@/components/SubmitButton";
import { doppeltBezahlt, mcpHaeltSyncWach } from "@/lib/mcp/zugang";
import { leseMcpKonto } from "@/lib/mcp/kontoRepo";

export const metadata = { title: "Abo" };

const FEHLER_TEXT: Record<AboFehler, string> = {
  plan: "Bitte wähl eines der zwei Abos.",
  agb: "Bitte bestätige die AGB und den sofortigen Beginn, bevor es zur Zahlung geht.",
  konfiguration: "Die Zahlung ist noch nicht eingerichtet — der Betreiber muss Stripe zuerst freischalten. Dein Zugang bleibt unverändert.",
  zuoft: "Du hast das in der letzten Stunde sehr oft versucht. Bitte in einer Stunde nochmals.",
  stripe: "Stripe hat gerade nicht geantwortet. Nichts wurde belastet — bitte in ein paar Minuten nochmals versuchen.",
  "kein-kunde": "Zu deinem Konto gibt es noch kein Abo, also auch kein Kundenportal. Schliess zuerst ein Abo ab.",
  "schon-aktiv":
    "Du hast bereits ein laufendes Abo — ein zweites würde doppelt abgebucht. Plan wechseln oder kündigen kannst du im Kundenportal.",
};

const PRIMAER =
  "knopf";
const SEKUNDAER = "knopf-zweit";

export default async function AboSeite({
  searchParams,
}: {
  searchParams: Promise<{ erfolg?: string; abbruch?: string; fehler?: string; codeFehler?: string; neuerCode?: string; portal?: string } & PauseSuche>;
}) {
  const user = await requireExistingUser();
  const suche = await searchParams;
  const { erfolg, abbruch, fehler, codeFehler, neuerCode } = suche;
  const anker = await leseProbezeitAnker(user.sub);
  const empfehlung = await uebersicht(user.sub);
  // Gerade bezahlt oder gerade aus dem Kundenportal zurueck: frisch von Stripe.
  const abo = await gleicheAboAb(user.sub, anker?.abo ?? LEERES_ABO, erfolg === "1" || suche.portal === "1");
  const lageAnker = {
    setupCompletedAt: anker?.setupCompletedAt ?? null,
    registriertAm: anker?.registriertAm ?? null,
    timezone: anker?.timezone ?? null,
    freiBis: anker?.freiBis ?? null,
    freiDauerhaft: anker?.freiDauerhaft ?? false,
    bonusTage: anker?.bonusTage ?? 0,
    abo,
  };
  const lage = probezeitLage(lageAnker);
  // Die eigene Probezeit, nicht die von heute: ein Konto von vor dem
  // 05.11.2026 hat 30 Tage, mit Einladung mehr (lib/probezeit.ts) — sonst
  // stuende hier "14 Tage" ueber "Tag 18 von 30".
  const eigeneTage = probezeitTageFuer(lageAnker);
  const konfiguration = stripeKonfiguriert();
  const scharf = probezeitAktiv();
  const fehlerText = fehler && fehler in FEHLER_TEXT ? FEHLER_TEXT[fehler as AboFehler] : null;
  // Ein pausiertes Abo ist ein Abo: nichts zu kaufen, das Kundenportal bleibt.
  const abgeschlossen = lage.status === "abo" || lage.status === "pausiert";
  const brauchtKeins = lage.status === "freigeschaltet" && lage.bis == null;
  // Kam der Athlet ueber eine Einladung, bekommt er nach seiner ersten Zahlung
  // Tage dazu (seit 28.11.2026) — dieselbe Funktion wie der Webhook, der sie
  // anhaengt (lib/empfehlungen.ts gewaehreEinladungsTage).
  const einladungsBonus = !abgeschlossen && !brauchtKeins ? await einladungsTage(user.sub) : null;
  // Ein eigenes Abo fuer KI-Apps neben dem Coach, der es einschliesst: der
  // Athlet zahlt doppelt, bis er es kuendigt (lib/mcp/zugang.ts doppeltBezahlt).
  const doppelt = doppeltBezahlt(lage, await leseMcpKonto(user.sub));
  // Haelt ein Abo fuer KI-Apps den Sync am Leben, ruht er nicht (lib/mcp/zugang.ts).
  const syncFuerKiApps = lage.status === "abgelaufen" && !lage.syncLaeuft && (await mcpHaeltSyncWach(user.sub));

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-9">
      <header className="rise rise-1 space-y-4">
        <p className="text-[12.5px] text-muted">Sniixx · Konto</p>
        <h1 className="max-w-[24ch] font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">
          Abo
        </h1>
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-muted">
          {eigeneTage} Tage Probezeit ohne Karte. Danach {PREISE.monat.chf} CHF im Monat oder {PREISE.jahr.chf} CHF im Jahr — kündbar
          jederzeit zum Ende der Laufzeit, bezahlt mit TWINT oder Kreditkarte.
        </p>
      </header>

      {(erfolg === "1" || abbruch === "1" || fehlerText) && (
        <section className="rise rise-2 space-y-2">
          {erfolg === "1" && (
            <Hinweis art={abgeschlossen ? "info" : "warnung"}>
              {abgeschlossen
                ? "Danke — dein Abo ist aktiv. Der Coach läuft weiter, als wäre nichts gewesen."
                : "Die Zahlung ist bei Stripe angekommen, die Bestätigung braucht noch einen Moment. Lad die Seite in einer Minute neu — dein Zugang wird nicht unterbrochen."}
            </Hinweis>
          )}
          {abbruch === "1" && <Hinweis>Abgebrochen — es wurde nichts belastet.</Hinweis>}
          {fehlerText && <Hinweis art="warnung">{fehlerText}</Hinweis>}
        </section>
      )}

      <section className="rise rise-2 space-y-3 border-t border-hairline pt-6">
        <h2 className="abschnitt-titel">Dein Stand</h2>
        <p className="text-[15px] leading-relaxed text-ink">{probezeitText(lage, { syncFuerKiApps })}</p>
        {!scharf && (lage.status === "laeuft" || lage.status === "abgelaufen") && (
          <p className="text-[13px] text-muted">
            Die Probezeit ist noch nicht scharf geschaltet — dein Zugang läuft bis dahin unverändert weiter.
          </p>
        )}
        {abgeschlossen && (
          <form action={oeffnePortalAction} className="pt-1">
            <SubmitButton className={SEKUNDAER} pendingText="Kundenportal wird geöffnet…">
              Abo verwalten
            </SubmitButton>
            <p className="mt-2 text-[13px] text-muted">
              Kündigen, Zahlungsmittel ändern, Rechnungen herunterladen — alles im Kundenportal von Stripe.
            </p>
          </form>
        )}
        {doppelt && (
          <div className="space-y-3 pt-1">
            <Hinweis art="warnung">
              Dein Abo für{" "}
              <Link href="/ki" className="underline decoration-dotted underline-offset-4 hover:text-brand">
                KI-Apps
              </Link>{" "}
              läuft noch und wird weiter belastet. Im Coach ist es inbegriffen: kündige es im Kundenportal, dann endet es mit der
              bezahlten Zeit.
            </Hinweis>
            {/* Mit Coach-Abo steht «Abo verwalten» schon oben; das Portal zeigt beide Abos. */}
            {!abgeschlossen && (
              <form action={oeffnePortalAction}>
                <SubmitButton className={SEKUNDAER} pendingText="Kundenportal wird geöffnet…">
                  Abo verwalten
                </SubmitButton>
              </form>
            )}
          </div>
        )}
      </section>

      {/* Pausieren nur mit scharfer Bezahlschranke: ohne sie ruht der Coach in
          der Pause nicht (lib/probezeit.ts modellRuht), es wuerde nur die
          Zahlung ausgesetzt. */}
      {scharf && konfiguration.ok && (
        <AboPauseAbschnitt abo={abo} zone={zeitzoneOderZurich(anker?.timezone)} jetzt={new Date()} suche={suche} />
      )}

      {!abgeschlossen && !brauchtKeins && (
        <section className="rise rise-3 space-y-5 border-t border-hairline pt-6">
          <h2 className="abschnitt-titel">Abo abschliessen</h2>

          {!konfiguration.ok && (
            <Hinweis art="warnung">
              Die Zahlung ist noch nicht eingerichtet — der Betreiber muss Stripe zuerst freischalten. Bis dahin ändert sich an deinem Zugang nichts.
            </Hinweis>
          )}

          {einladungsBonus && einladungsBonus.tage > 0 && (
            <Hinweis>
              Du kommst über eine Einladung{einladungsBonus.werberName ? ` von ${vorname(einladungsBonus.werberName)}` : ""}: nach deiner
              ersten Zahlung bekommst du {einladungsBonus.tage} Tage gratis dazu — die nächste Zahlung kommt {einladungsBonus.tage} Tage
              später, beim Monatsabo nach {30 + einladungsBonus.tage} statt 30 Tagen.
            </Hinweis>
          )}

          <form action={starteCheckoutAction} className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              {(["monat", "jahr"] as AboPlan[]).map((plan) => {
                const p = PREISE[plan];
                return (
                  <label
                    key={plan}
                    className="flex cursor-pointer flex-col gap-2 rounded-2xl border border-hairline bg-surface p-4 transition-colors hover:border-rule has-[:checked]:border-brand has-[:checked]:shadow-[inset_0_0_0_1px_var(--brand)]"
                  >
                    <span className="flex items-center gap-2">
                      {/*
                        Vorausgewaehlt ist das MONATSABO, nicht das teurere
                        Jahresabo: die Vorauswahl ist eine Empfehlung, und wer
                        gerade aus der Probezeit kommt, soll sich nicht
                        versehentlich fuer ein Jahr binden. Das Jahresabo steht
                        gleichberechtigt daneben und nennt seinen Vorteil selbst.
                      */}
                      <input type="radio" name="plan" value={plan} defaultChecked={plan === "monat"} className="accent-brand-fill" />
                      <span className="text-[14px] font-medium text-ink">{p.name}</span>
                    </span>
                    <span className="font-[family-name:var(--font-display)] text-[28px] font-extrabold leading-none tracking-[-0.03em] text-ink">
                      {p.chf} CHF
                      <span className="ml-1 text-[13px] font-normal text-muted">{p.laufzeit}</span>
                    </span>
                    <span className="text-[13px] text-muted">
                      {plan === "jahr"
                        ? `Entspricht ${p.jeMonat.toFixed(2)} CHF im Monat — ${JAHR_ERSPARNIS_CHF} CHF weniger als zwölf Monate einzeln.`
                        : "Verlängert sich monatlich, jederzeit zum Monatsende kündbar."}
                    </span>
                  </label>
                );
              })}
            </div>

            <label className="flex items-start gap-2 text-[13.5px] leading-relaxed text-muted">
              <input type="checkbox" name="agb" className="accent-brand-fill mt-1" required />
              <span>
                Ich habe die{" "}
                <Link href="/agb" className="text-ink underline decoration-dotted underline-offset-4">
                  AGB
                </Link>{" "}
                und die{" "}
                <Link href="/datenschutz" className="text-ink underline decoration-dotted underline-offset-4">
                  Datenschutzerklärung
                </Link>{" "}
                gelesen und bin einverstanden. Sniixx ist keine medizinische Beratung.
              </span>
            </label>

            {/*
              Der ausdrueckliche Wunsch nach sofortigem Beginn (AGB §7): fuer
              Kundinnen und Kunden in der EU laeuft ein Widerrufsrecht von 14
              Tagen, und die Leistung beginnt, bevor es abgelaufen ist. Das
              verlangt eine eigene Erklaerung, nicht nur das AGB-Haekchen.
              Gespeichert mit Zeitpunkt und AGB-Fassung (lib/aboActions.ts).
            */}
            <label className="flex items-start gap-2 text-[13.5px] leading-relaxed text-muted">
              <input type="checkbox" name="sofortbeginn" className="accent-brand-fill mt-1" required />
              <span>
                Ich verlange ausdrücklich, dass Sniixx sofort mit der Leistung beginnt. Wohne ich in der EU und widerrufe
                innert 14 Tagen, bezahle ich den Anteil bis dahin (
                <Link href="/agb#7-widerrufsrecht" className="text-ink underline decoration-dotted underline-offset-4">
                  AGB §7
                </Link>
                ).
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-3">
              {/* Pending-Zustand statt rohem Knopf: waehrend Kunde anlegen und
                  Checkout-Sitzung bei Stripe (ein Roundtrip) sah der Athlet
                  nichts — und ein zweiter Klick startete eine zweite Sitzung. */}
              <SubmitButton className={PRIMAER} disabled={!konfiguration.ok} pendingText="Es geht zu Stripe…">
                Weiter zur Zahlung
              </SubmitButton>
              {/* TWINT sichtbar am Knopf (Wunsch 18.10.2026) — der Athlet soll vor Stripe wissen, dass es geht. */}
              <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                <span className="chip">TWINT</span>
                <span className="chip">Karte</span>
                Es geht zu Stripe. Sniixx sieht deine Zahlungsdaten nicht.
              </span>
            </div>
          </form>

          {abo.customerId && (
            <form action={oeffnePortalAction}>
              <SubmitButton className={SEKUNDAER} pendingText="Kundenportal wird geöffnet…">
                Frühere Rechnungen ansehen
              </SubmitButton>
            </form>
          )}
        </section>
      )}

      {brauchtKeins && (
        <section className="rise rise-3 border-t border-hairline pt-6">
          <p className="text-[14px] leading-relaxed text-muted">Du brauchst kein Abo — dein Konto ist dauerhaft freigeschaltet.</p>
        </section>
      )}

      <section className="rise rise-4 space-y-4 border-t border-hairline pt-6">
        {/* Ein Spezialcode (lib/invites.ts) ersetzt die einmaligen Einladungen:
            er gilt mehrfach und bringt dem Werber mehr — daneben hiesse
            „Einladung erzeugen“ nur, schlechtere Bedingungen anzubieten. */}
        {empfehlung.spezialcodes.length > 0 ? (
          <>
            <div>
              <h2 className="abschnitt-titel">Dein persönlicher Code</h2>
              <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
                Er gilt für beliebig viele. Wer sich damit registriert und ein Abo abschliesst, bekommt nach der ersten Zahlung{" "}
                {BONUS_TAGE} Tage gratis dazu. Für jeden, der bezahlt und sein Abo {HALTEFRIST_TAGE} Tage behält, bekommst du {SPEZIAL_WERBER_TAGE} Tage
                gratis: {chfText(SPEZIAL_BELOHNUNG_RAPPEN)} CHF Guthaben, verrechnet mit deiner nächsten Rechnung.
              </p>
            </div>
            <SpezialcodeBlock codes={empfehlung.spezialcodes} basisUrl={publicAppUrl().replace(/\/+$/, "")} />
          </>
        ) : (
          <div>
            <h2 className="abschnitt-titel">Freunde einladen</h2>
            <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
              Wer über deine Einladung kommt und ein Abo abschliesst, bekommt nach seiner ersten Zahlung {BONUS_TAGE} Tage gratis
              dazu — und du {WERBER_TAGE} Tage gratis, wenn er sein Abo {HALTEFRIST_TAGE} Tage behält.
            </p>
          </div>
        )}
        {codeFehler && <Hinweis art="warnung">{codeFehler}</Hinweis>}
        {neuerCode === "1" && <Hinweis>Neue Einladung erzeugt — teil den Link mit deinem Freund.</Hinweis>}
        {empfehlung.guthabenRappen > 0 && (
          <Hinweis>
            Du hast {(empfehlung.guthabenRappen / 100).toFixed(2)} CHF Guthaben. Es wird verrechnet, sobald du
            ein Abo abschliesst.
          </Hinweis>
        )}
        {empfehlung.spezialcodes.length === 0 && (
          <>
            <EmpfehlungsBlock
              codes={empfehlung.offeneCodes}
              basisUrl={publicAppUrl().replace(/\/+$/, "")}
              bonusTage={BONUS_TAGE}
              werberTage={WERBER_TAGE}
              praemieChf={chfText(BELOHNUNG_RAPPEN)}
              haltefristTage={HALTEFRIST_TAGE}
              maxOffen={MAX_OFFENE_CODES}
              darfAnfordern={empfehlung.darfCodeAnfordern}
              anfordern={fordereEmpfehlungsCodeAction}
            />
            {(empfehlung.eingeloest > 0 || empfehlung.ausgeschuettet > 0) && (
              <p className="text-[13px] text-muted">
                {empfehlung.eingeloest} eingelöst · {empfehlung.ausgeschuettet} Prämie(n) gutgeschrieben
                {empfehlung.wartend > 0 ? ` · ${empfehlung.wartend} in Wartezeit` : ""}
              </p>
            )}
          </>
        )}
      </section>

      <div className="rise rise-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-hairline pt-6 text-[13.5px]">
        <Link href="/agb" className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
          AGB
        </Link>
        <Link href="/impressum" className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
          Impressum
        </Link>
        <Link href="/datenschutz" className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
          Datenschutz
        </Link>
        <Link href="/" className="text-muted underline decoration-dotted underline-offset-4 hover:text-ink">
          Zurück zum Dashboard
        </Link>
      </div>
    </div>
  );
}
