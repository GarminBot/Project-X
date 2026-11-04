/**
 * Der Abschnitt „Pause“ auf /abo (03.11.2026, lib/aboPause.ts).
 *
 * Jede Aenderung geht ueber eine VORSCHAU: das Formular schickt die Daten per
 * GET an die Seite zurueck, die Seite rechnet mit denselben Regeln, die
 * spaeter ausgefuehrt werden (planePause, planePauseEnde, planeReaktivierung),
 * und erst der Knopf darunter fasst Stripe an. Der Athlet sieht also vor dem
 * Bestaetigen genau die Daten und den Betrag, die danach gelten.
 */

import Link from "next/link";
import { aboEndeSatz, aboPausiert, aboPauseGeplant, datumText, PREISE, type AboZustand } from "@/lib/abo";
import {
  PAUSE_ABLEHNUNG_TEXT,
  PAUSE_MAX_MONATE,
  PAUSE_MIN_TAGE,
  pauseRahmen,
  pauseZusammenfassung,
  planePause,
  planePauseEnde,
  planeReaktivierung,
  plusMonate,
  reaktivierungsText,
} from "@/lib/aboPause";
import { pauseFehlerText } from "@/lib/aboPauseAblauf";
import { bestaetigePauseAction, reaktiviereAboAction, verschiebePauseEndeAction } from "@/lib/aboActions";
import { shiftIsoDate, zonenTeile } from "@/lib/time";
import { Hinweis } from "@/components/dashboard/Bausteine";
import SubmitButton from "@/components/SubmitButton";

export type PauseSuche = {
  pause?: string;
  ende?: string;
  ab?: string;
  bis?: string;
  aktivieren?: string;
  pausiert?: string;
  verschoben?: string;
  aktiviert?: string;
  pauseFehler?: string;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const iso = (wert: string | undefined): string | null => (wert && ISO.test(wert) ? wert : null);
const LINK = "text-ink underline decoration-dotted underline-offset-4";

function Vorschau({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <div className="space-y-3 rounded-2xl border border-hairline bg-surface p-4">
      <p className="text-[14px] leading-relaxed text-ink">{text}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export function AboPauseAbschnitt({ abo, zone, jetzt, suche }: { abo: AboZustand; zone: string; jetzt: Date; suche: PauseSuche }) {
  const laeuft = aboPausiert(abo, jetzt);
  const geplant = aboPauseGeplant(abo, jetzt);
  const rahmen = pauseRahmen(abo, zone, jetzt);
  const fehler = pauseFehlerText(suche.pauseFehler);
  const meldung =
    suche.aktiviert === "1"
      ? "Dein Abo läuft wieder. Der Coach stellt dir einen neuen Plan zusammen."
      : suche.pausiert === "1"
        ? "Pause vereinbart."
        : suche.verschoben === "1"
          ? "Das Ende der Pause ist verschoben."
          : null;
  if (!laeuft && !geplant && !rahmen.ok && !meldung && !fehler) return null;

  const heute = zonenTeile(jetzt, zone).iso;
  const betrag = abo.plan ? `${PREISE[abo.plan].chf} CHF` : "der Abo-Betrag";
  const zahlungIso = abo.bis ? zonenTeile(new Date(abo.bis), zone).iso : null;

  return (
    <section id="pause" className="rise rise-3 scroll-mt-24 space-y-4 border-t border-hairline pt-6">
      <h2 className="abschnitt-titel">Pause</h2>
      {meldung && <Hinweis>{meldung}</Hinweis>}
      {fehler && <Hinweis art="warnung">{fehler}</Hinweis>}

      {laeuft || geplant ? (
        <LaufendePause abo={abo} zone={zone} jetzt={jetzt} heute={heute} laeuft={laeuft} suche={suche} betrag={betrag} zahlungIso={zahlungIso} />
      ) : rahmen.ok ? (
        <NeuePause abo={abo} zone={zone} jetzt={jetzt} heute={rahmen.rahmen.heute} spaetestens={rahmen.rahmen.spaetestens} suche={suche} />
      ) : null}
    </section>
  );
}

function NeuePause({
  abo,
  zone,
  jetzt,
  heute,
  spaetestens,
  suche,
}: {
  abo: AboZustand;
  zone: string;
  jetzt: Date;
  heute: string;
  spaetestens: string;
  suche: PauseSuche;
}) {
  const ab = iso(suche.ab) ?? heute;
  const bis = iso(suche.bis) ?? plusMonate(ab, 3);
  const vorschau = suche.pause === "vorschau" ? planePause({ abo, abIso: ab, bisIso: bis, zone, jetzt }) : null;
  return (
    <div className="space-y-4">
      <p className="max-w-[68ch] text-[14px] leading-relaxed text-muted">
        Über den Winter oder wenn du länger nicht trainierst: In der Pause ruht der Coach, deine Trainings werden weiter
        synchronisiert, und es wird nichts belastet. Die bezahlten Tage, die du dabei nicht nutzt, hängen wir hinten an — deine
        nächste Zahlung verschiebt sich um die Pause. Mindestens {PAUSE_MIN_TAGE} Tage, höchstens {PAUSE_MAX_MONATE} Monate.
      </p>
      {vorschau?.ok && (
        <Vorschau text={pauseZusammenfassung(vorschau.plan, abo)}>
          <form action={bestaetigePauseAction}>
            <input type="hidden" name="ab" value={vorschau.plan.abIso} />
            <input type="hidden" name="bis" value={vorschau.plan.bisIso} />
            <SubmitButton className="knopf" pendingText="Pause wird eingetragen…">
              Pause bestätigen
            </SubmitButton>
          </form>
          <Link href="/abo#pause" className={`${LINK} text-[13.5px]`}>
            Abbrechen
          </Link>
        </Vorschau>
      )}
      {vorschau && !vorschau.ok && <Hinweis art="warnung">{PAUSE_ABLEHNUNG_TEXT[vorschau.grund]}</Hinweis>}
      {!vorschau?.ok && (
        <form method="get" action="/abo#pause" className="space-y-3">
          <input type="hidden" name="pause" value="vorschau" />
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-[13px] text-muted">
              Pause ab
              <input type="date" name="ab" required min={heute} max={spaetestens} defaultValue={ab} className="feld mt-1 block w-full" />
            </label>
            <label className="block text-[13px] text-muted">
              Coach zurück am
              <input
                type="date"
                name="bis"
                required
                min={shiftIsoDate(heute, PAUSE_MIN_TAGE)}
                max={plusMonate(spaetestens, PAUSE_MAX_MONATE)}
                defaultValue={bis}
                className="feld mt-1 block w-full"
              />
            </label>
          </div>
          <button type="submit" className="knopf-zweit">
            Pause berechnen
          </button>
        </form>
      )}
    </div>
  );
}

function LaufendePause({
  abo,
  zone,
  jetzt,
  heute,
  laeuft,
  suche,
  betrag,
  zahlungIso,
}: {
  abo: AboZustand;
  zone: string;
  jetzt: Date;
  heute: string;
  laeuft: boolean;
  suche: PauseSuche;
  betrag: string;
  zahlungIso: string | null;
}) {
  const abIso = zonenTeile(new Date(abo.pauseAb!), zone).iso;
  const bisIso = zonenTeile(new Date(abo.pauseBis!), zone).iso;
  const reaktivierung = suche.aktivieren === "1" ? planeReaktivierung({ abo, zone, jetzt }) : null;
  const neuesEnde = suche.ende === "vorschau" && iso(suche.bis) ? planePauseEnde({ abo, bisIso: suche.bis!, zone, jetzt }) : null;
  const knopf = laeuft ? "Abo wieder aktivieren" : "Pause zurücknehmen";
  const minEnde = [shiftIsoDate(abIso, PAUSE_MIN_TAGE), shiftIsoDate(heute, 1)].sort().pop()!;
  return (
    <div className="space-y-4">
      <p className="text-[15px] leading-relaxed text-ink">
        {laeuft
          ? `Pausiert bis ${datumText(bisIso)}. Der Coach ruht, deine Trainings werden weiter synchronisiert.`
          : `Pause vom ${datumText(abIso)} bis ${datumText(bisIso)} vereinbart. Bis dahin läuft alles normal.`}
        {zahlungIso ? ` ${abo.kuendigt ? aboEndeSatz(zahlungIso) : `Nächste Zahlung am ${datumText(zahlungIso)} (${betrag}).`}` : ""}
      </p>

      {/* Abgelehnt (gekuendigt, nichts mehr bezahlt): der Satz sagt, was zu tun
          ist — ein zweiter Knopf daneben fuehrte nur wieder hierher. */}
      {reaktivierung && !reaktivierung.ok ? (
        <Hinweis art="warnung">{PAUSE_ABLEHNUNG_TEXT[reaktivierung.grund]}</Hinweis>
      ) : reaktivierung?.ok ? (
        <Vorschau text={reaktivierungsText(reaktivierung.plan, abo)}>
          <form action={reaktiviereAboAction}>
            <SubmitButton className="knopf" pendingText="Einen Moment…">
              {laeuft ? "Ja, aktivieren" : "Ja, Pause zurücknehmen"}
            </SubmitButton>
          </form>
          <Link href="/abo#pause" className={`${LINK} text-[13.5px]`}>
            Abbrechen
          </Link>
        </Vorschau>
      ) : (
        <Link href="/abo?aktivieren=1#pause" className="knopf inline-flex">
          {knopf}
        </Link>
      )}

      {neuesEnde?.ok && (
        <Vorschau text={pauseZusammenfassung(neuesEnde.plan, abo)}>
          <form action={verschiebePauseEndeAction}>
            <input type="hidden" name="bis" value={neuesEnde.plan.bisIso} />
            <SubmitButton className="knopf-zweit" pendingText="Wird verschoben…">
              Neues Ende bestätigen
            </SubmitButton>
          </form>
          <Link href="/abo#pause" className={`${LINK} text-[13.5px]`}>
            Abbrechen
          </Link>
        </Vorschau>
      )}
      {neuesEnde && !neuesEnde.ok && <Hinweis art="warnung">{PAUSE_ABLEHNUNG_TEXT[neuesEnde.grund]}</Hinweis>}
      {!neuesEnde?.ok && (
        <form method="get" action="/abo#pause" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="ende" value="vorschau" />
          <label className="block text-[13px] text-muted">
            Ende verschieben — Coach zurück am
            <input
              type="date"
              name="bis"
              required
              min={minEnde}
              max={plusMonate(abIso, PAUSE_MAX_MONATE)}
              defaultValue={iso(suche.bis) ?? bisIso}
              className="feld mt-1 block w-full"
            />
          </label>
          <button type="submit" className="knopf-zweit">
            Berechnen
          </button>
        </form>
      )}
    </div>
  );
}
