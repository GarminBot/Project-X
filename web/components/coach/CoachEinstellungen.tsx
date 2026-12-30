/**
 * Das Einstellungs-Panel im Coach-Chat: Telegram, Auftreten, Morgennachricht,
 * und seit dem 01.11.2026, wann er Essen und Trinken von sich aus anspricht.
 *
 * Bis zum 15.09.2026 lag das an drei Orten — Telegram auf /verbindungen (bei
 * den Uhren und Apps, obwohl es keine Daten liefert), Auftreten und
 * Morgennachricht auf /profil (bei Groesse, Geburtsjahr und Sportart). Alles
 * drei betrifft aber genau EINE Sache: wie und wo der Coach mit dem Athleten
 * spricht. Das gehoert dorthin, wo er mit ihm spricht.
 *
 * Server-Komponente: sie bekommt fertige Werte und rendert die bestehenden
 * Bausteine von /profil (AutoWahl, AutoText, MorgenSchalter) — dieselben
 * Felder, dieselbe Server Action (patchProfil), keine zweite Fassung. Wer
 * hier den Charakter wechselt, wechselt ihn fuer jeden Kanal.
 *
 * BEWUSST NICHT HIER: "Wie hart du trainieren willst" (trainingApproach).
 * Das steuert das Training, nicht den Bot, und bleibt auf /profil.
 */

import Link from "next/link";
import { disconnectProviderAction, generateLinkCode } from "@/lib/actions";
import { COACH_STIL_ANZEIGE, REPLY_LENGTH_ANZEIGE } from "@/lib/coachStil";
import { ESSEN_HINWEISE_ANZEIGE } from "@/lib/essensvorschlag";
import { TEXT_VORLIEBE_NAME, TEXT_VORLIEBEN } from "@/lib/textVorlieben";
import { tonKlasse, type Lage } from "@/lib/briefingLage";
import { AutoMehrfach, AutoText, AutoWahl } from "@/components/profil/Auto";
import { MorgenSchalter } from "@/components/profil/Schalter";
import { STARTWERTE } from "@/lib/startwerte";

export type MessengerZeile = {
  /** Verknuepft — dann steht "seit" und der Trennen-Knopf. */
  seit: string | null;
  /** Serverseitig eingerichtet (Bot-Token vorhanden). Sonst waere der Knopf eine Sackgasse. */
  konfiguriert: boolean;
  /**
   * Darf man sich NEU verknuepfen? Fuer WhatsApp entscheidet das
   * lib/messengerKanaele.ts (eingerichtet und freigegeben, oder Admin) — die
   * Seite rechnet es aus und gibt es hier herein. Fehlt es, gilt ja.
   */
  verbindbar?: boolean;
};

const KNOPF =
  "knopf-klein";
const KNOPF_LEISE = "knopf-zweit-klein";
const TEXTLINK = "text-[12.5px] text-muted underline decoration-hairline underline-offset-[3px] hover:text-ink";
const TITEL = "abschnitt-titel";

export default function CoachEinstellungen({
  coachName,
  telegram,
  whatsapp,
  code,
  codeKanal,
  botUsername,
  whatsappNumber,
  coachStyle,
  replyLength,
  essenHinweise,
  textVorlieben,
  methodologyPreference,
  morgenAktiv,
  morgenZeit,
  morgenSpaetestens,
  morgenLage,
  anweisungBeispiel,
}: {
  /** Beispiel fuer die Anweisungen an den Coach, je Sportart (lib/sportBeispiele.ts). */
  anweisungBeispiel: string;
  coachName: string;
  telegram: MessengerZeile;
  /** Sichtbar, wenn verknuepft oder verknuepfbar (lib/messengerKanaele.ts). */
  whatsapp: MessengerZeile;
  /** Frisch erzeugter Verknuepfungs-Code (kommt als ?code= zurueck). */
  code?: string;
  codeKanal?: string;
  botUsername?: string;
  whatsappNumber?: string;
  coachStyle: string;
  replyLength: string;
  /** Wann er Essen und Trinken von sich aus anspricht (lib/essensvorschlag.ts). */
  essenHinweise: string;
  /** Was er in keinem Text lesen will (lib/textVorlieben.ts). */
  textVorlieben: string[];
  methodologyPreference: string;
  morgenAktiv: boolean;
  morgenZeit: string;
  /** Spätester Zeitpunkt, "" = Vorgabe. */
  morgenSpaetestens: string;
  morgenLage: Lage;
}) {
  // Der WhatsApp-Eintrag erscheint, sobald man sich verknuepfen darf — und
  // immer, solange etwas verknuepft ist: ohne ihn waere eine bestehende Nummer
  // nicht mehr loesbar. Der Riegel selbst sitzt in generateLinkCode.
  const zeigeWhatsapp = whatsapp.seit != null || whatsapp.verbindbar === true;

  return (
    <div className="space-y-6">
      {/* ── TELEGRAM ──────────────────────────────────────────────────── */}
      <section aria-labelledby="coach-telegram">
        <h2 id="coach-telegram" className={TITEL}>
          {zeigeWhatsapp ? "Telegram und WhatsApp" : "Telegram"}
        </h2>
        <p className="mt-1 max-w-[70ch] text-[13px] leading-snug text-muted">
          {telegram.seit || whatsapp.seit
            ? `${coachName} schreibt dir dort — Morgennachricht, Rückmeldung nach dem Training, und du kannst ihm Fotos und Sprachnachrichten schicken.`
            : `Verknüpft, schreibt ${coachName} dir dort von sich aus — Morgennachricht, Rückmeldung nach dem Training. Ohne ${zeigeWhatsapp ? "Messenger" : "Telegram"} stehen die Nachrichten nur hier im Chat.`}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          {telegram.seit ? (
            <>
              <span className={`text-[13px] ${tonKlasse("gut")}`}>verknüpft seit {telegram.seit}</span>
              <form action={disconnectProviderAction.bind(null, "telegram")}>
                <button type="submit" className={TEXTLINK}>
                  Trennen
                </button>
              </form>
            </>
          ) : !telegram.konfiguriert ? (
            <span className="text-[12.5px] text-faint">noch nicht eingerichtet</span>
          ) : (
            <form action={generateLinkCode.bind(null, "telegram", "/coach")}>
              <button type="submit" className={KNOPF}>
                Telegram verknüpfen
              </button>
            </form>
          )}
        </div>

        {code && codeKanal === "telegram" && (
          <div className="mt-3 rounded-[10px] border border-hairline bg-surface p-3">
            {botUsername ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <a
                  href={`https://t.me/${botUsername}?start=${code}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="knopf"
                >
                  In Telegram öffnen →
                </a>
                <p className="text-[13px] text-muted">Dann im Chat auf „Start“ tippen — {coachName} meldet sich sofort.</p>
              </div>
            ) : (
              <p className="text-[13px] text-muted">
                Öffne den Bot in Telegram und schick ihm:{" "}
                <code className="rounded-[10px] border border-hairline px-2 py-0.5 font-mono text-[13px] text-ink">/link {code}</code>
              </p>
            )}
            <p className="mt-2 text-[11.5px] text-faint">Der Code ist 15 Minuten gültig.</p>
          </div>
        )}

        {zeigeWhatsapp && (
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-hairline pt-3">
            <span className="text-[13px] text-ink">WhatsApp</span>
            {whatsapp.seit ? (
              <>
                <span className={`text-[13px] ${tonKlasse("gut")}`}>verknüpft seit {whatsapp.seit}</span>
                <form action={disconnectProviderAction.bind(null, "whatsapp")}>
                  <button type="submit" className={TEXTLINK}>
                    Trennen
                  </button>
                </form>
              </>
            ) : whatsapp.verbindbar ? (
              <form action={generateLinkCode.bind(null, "whatsapp", "/coach")}>
                <button type="submit" className={KNOPF_LEISE}>
                  WhatsApp verknüpfen
                </button>
              </form>
            ) : (
              <span className="text-[12.5px] text-faint">vorerst nicht verfügbar</span>
            )}
          </div>
        )}

        {code && codeKanal === "whatsapp" && (
          <div className="mt-3 rounded-[10px] border border-hairline bg-surface p-3">
            {whatsappNumber ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <a
                  href={`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(`LINK ${code}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="knopf"
                >
                  In WhatsApp öffnen →
                </a>
                <p className="text-[13px] text-muted">Die Nachricht «LINK {code}» steht schon da — nur noch abschicken.</p>
              </div>
            ) : (
              <p className="text-[13px] text-muted">
                Schick der Coach-Nummer auf WhatsApp:{" "}
                <code className="rounded-[10px] border border-hairline px-2 py-0.5 font-mono text-[13px] text-ink">LINK {code}</code>
              </p>
            )}
            <p className="mt-2 text-[11.5px] text-faint">Der Code ist 15 Minuten gültig.</p>
          </div>
        )}
      </section>

      {/* ── AUFTRETEN ─────────────────────────────────────────────────── */}
      <section aria-labelledby="coach-auftreten" className="abschnitt">
        <h2 id="coach-auftreten" className={TITEL}>
          Wie {coachName} auftritt
        </h2>
        <p className="mt-1 max-w-[70ch] text-[13px] leading-snug text-muted">
          Ton und Länge ändern nur das Wie. Bei denselben Daten bekommst du dieselbe Empfehlung — in jedem Kanal.
        </p>
        <div className="mt-3 space-y-5">
          {/* Eine Spalte: die drei Karten tragen je eine Beschreibung, und die
              Seitenspalte ist 22rem breit — zu dritt nebeneinander bliebe
              jeder Karte rund 100px, die Beschreibung wuerde zerhackt. */}
          <AutoWahl
            feld="coachStyle"
            label="Wer dich begleitet"
            spalten={1}
            wert={coachStyle}
            optionen={COACH_STIL_ANZEIGE.map((s) => ({ id: s.id, name: s.name, beschreibung: s.beschreibung }))}
            hinweis="Das ändert nur den Ton — bei denselben Daten bekommst du dieselbe Empfehlung. Der Name gilt auch in Telegram, dort stellt er sich so vor."
          />
          <AutoWahl
            feld="replyLength"
            label="Wie ausführlich"
            spalten={3}
            wert={replyLength}
            optionen={REPLY_LENGTH_ANZEIGE.map((l) => ({ id: l.id, name: l.name }))}
            hinweis="Gilt auch für die Nachrichten, die er von sich aus schickt. „Fass dich kürzer“ im Chat reicht ebenfalls."
          />
          <AutoMehrfach
            feld="textVorlieben"
            label={`Was ${coachName} nicht schreiben soll`}
            optionen={TEXT_VORLIEBEN.map((v) => ({ id: v, name: TEXT_VORLIEBE_NAME[v] }))}
            wert={textVorlieben}
            hinweis="Gilt für Nachrichten, Plan und Essensplan. Fragst du selbst nach einer Trinkmenge, bekommst du eine Zahl."
          />
          <AutoText
            feld="methodologyPreference"
            label="Anweisungen an den Coach"
            zeilen={3}
            wert={methodologyPreference}
            platzhalter={`z.B. ${anweisungBeispiel}`}
            hinweis="Hat Vorrang vor dem eingestellten Auftreten — es ist die konkretere Anweisung. Eine Änderung löst eine neue Planung aus."
          />
        </div>
      </section>

      {/* ── MORGENNACHRICHT ───────────────────────────────────────────── */}
      <section aria-labelledby="coach-morgen" className="abschnitt">
        <h2 id="coach-morgen" className={TITEL}>
          Wann er sich meldet
        </h2>
        <p className="mt-1 max-w-[70ch] text-[13px] leading-snug text-muted">
          Die Morgennachricht geht raus, sobald deine Uhr die Nacht fertig gemeldet hat — du also sicher wach bist.
          Die Uhrzeit ist eine Untergrenze, kein Termin. Ohne Uhrzeit meldet er sich direkt nach dem Aufstehen.
          {!telegram.seit && !whatsapp.seit ? " Ohne Telegram steht sie nur hier im Coach-Chat." : null}
        </p>
        <div className="mt-3">
          <MorgenSchalter
            aktiv={morgenAktiv}
            zeit={morgenZeit}
            spaetestens={morgenSpaetestens}
            vorgabe={STARTWERTE.morgenbericht.spaetestens}
          />
        </div>
        <p className="mt-3 border-t border-hairline pt-3 text-[13px]">
          <span className="text-muted">Heute: </span>
          <span className={tonKlasse(morgenLage.ton)}>{morgenLage.text}</span>
        </p>
      </section>

      {/* ── ESSEN UND TRINKEN (01.11.2026) ────────────────────────────────
          Eine Wahl mit drei Stufen, aus drei Entwuerfen gewaehlt. Die Regel
          dahinter steht in lib/essensvorschlag.ts; hier nur die Auswahl. */}
      <section aria-labelledby="coach-essen" className="abschnitt">
        <h2 id="coach-essen" className={TITEL}>
          Essen und Trinken
        </h2>
        <p className="mt-1 max-w-[70ch] text-[13px] leading-snug text-muted">
          Ob {coachName} dir von sich aus sagt, was du essen und trinken kannst. Auch eingeschaltet nur an Tagen, an denen es
          etwas ändert: eine lange oder harte Einheit, ein Spiel, zwei Einheiten.
        </p>
        <div className="mt-3">
          <AutoWahl
            feld="essenHinweise"
            label="Wann er es von sich aus anspricht"
            spalten={1}
            wert={essenHinweise}
            optionen={ESSEN_HINWEISE_ANZEIGE.map((s) => ({ id: s.id, name: s.name, beschreibung: s.beschreibung }))}
            hinweis="Fragen kannst du ihn immer. Eine Warnung bei zu wenig Energie kommt in jeder Stufe. Der Essplan für die Woche und Erinnerungen, die ihr abgemacht habt, bleiben, wie sie sind."
          />
        </div>
      </section>

      <p className="border-t border-hairline pt-3 text-[11.5px] text-faint">
        Wie hart du trainieren willst, deine Daten und dein Ziel stellst du weiterhin im{" "}
        <Link href="/profil" className="underline decoration-hairline underline-offset-[3px] hover:text-ink">
          Profil
        </Link>{" "}
        ein.
      </p>
    </div>
  );
}
