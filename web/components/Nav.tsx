"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import AbmeldenKnopf from "./AbmeldenKnopf";
import MehrMenue, { mehrEintraege } from "./MehrMenue";
import NavSymbol from "./NavSymbol";
import ThemeSchalter from "./ThemeSchalter";
import Wortmarke from "./Wortmarke";
import Zeichen from "./Zeichen";
import { LEISTE, MEHR } from "@/lib/appMenue";

/**
 * Kopfzeile und Leiste — EINE Liste, kein Menü.
 *
 * Bis zum 02.12.2026 stand oben rechts ein Knopf „Menü“, dahinter elf Seiten,
 * Darstellung und Abmelden. Fynn: „Ich will den menü button "entfernen" und
 * die wichtigsten punkte wie bei tiktok lder insta unten in eine leiste
 * packen“. Seither:
 *
 *   - Fünf Plätze in einer Leiste: auf dem Handy unten, ab md (768 px, Tablet
 *     und Rechner) rechtsbuendig oben in der Kopfzeile, neben dem Mond (Fynn:
 *     „Auf tablet laptop etc soll es rechts bündig sein oben in der
 *     kopfzeile... also das ganze menüband“). Vier Seiten aus LEISTE
 *     (lib/appMenue.ts), ganz rechts der Knopf «Mehr» (☰).
 *   - «Mehr» oeffnet eine Liste mit allem anderen (components/MehrMenue.tsx):
 *     ueber der Leiste, rechtsbuendig ueber dem Knopf, ab md unter «Mehr» in
 *     der Kopfzeile. Fynn am selben Abend, mit eingezeichnetem Rahmen: „wenn
 *     ich auf mehr klicke soll wie ein drop up menü kommen“. Davor fuehrte der
 *     Punkt («Profil», dann «Mehr») auf /profil mit Kacheln — dort suchte
 *     niemand Freunde oder Admin.
 *   - Der Coach steht in der Mitte auf Signalrot, wie das „+“ bei TikTok — die
 *     eine Hauptaktion. Die aktive Seite zeigt ihr Symbol gefuellt und den
 *     Namen in Tinte, nie in Rot.
 *
 * Die Vorgeschichte, die hier nicht wiederkommen darf: es gab einmal vier
 * Navigationsflaechen mit drei Link-Listen und verschiedenen Namen fuer
 * dieselben Ziele („Heute“ vs „Dashboard“) — eine neue Seite musste an zwei
 * Stellen eingetragen werden, sonst war sie je nach Fensterbreite
 * unerreichbar. Deshalb steht hier KEINE eigene Liste und KEIN eigener Name.
 */

/**
 * Wo die Leiste nichts zu suchen hat: Anmeldung und Einrichtung. Dort fuehrte
 * jeder Punkt zurueck in den Ablauf (ohne Einwilligung leitet „Heute“ auf
 * /einwilligung um). Statt der Leiste steht dort „Abmelden“ in der Kopfzeile —
 * wer mittendrin das falsche Konto merkt, muss hinauskommen.
 */
const OHNE_LEISTE = ["/login", "/passwort-neu", "/willkommen", "/einwilligung", "/einrichten", "/kennenlernen"];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function ohneLeiste(pathname: string) {
  return OHNE_LEISTE.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Ein Eingabefeld, das die Bildschirmtastatur oeffnet. Kaestchen, Knoepfe und
 * Schieber nicht — die oeffnen keine.
 */
const TIPPFELD =
  'textarea, select, input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="range"]):not([type="color"]):not([type="file"]):not([type="hidden"]), [contenteditable=""], [contenteditable="true"]';

function istTippfeld(el: EventTarget | null): boolean {
  return el instanceof HTMLElement && !(el as HTMLInputElement).disabled && el.matches(TIPPFELD);
}

/**
 * Tippt er gerade (Finger, Feld mit Fokus)? Dann weicht die Leiste — wie bei
 * WhatsApp und Instagram im Chat. Sonst stuende sie auf Android ueber der
 * Tastatur und naehme der Eingabe des Coach-Chats den Platz, und auf dem
 * iPhone sprang sie beim Rollen hinter der Tastatur hervor.
 *
 * Nur bei einem Finger als Zeiger: am Rechner mit schmalem Fenster gibt es
 * keine Bildschirmtastatur, dort bleibt die Leiste stehen. Die Groesse des
 * sichtbaren Bereichs (visualViewport) prueft nach: schliesst die Tastatur,
 * ohne dass ein focusout kommt (das Feld verschwindet mit dem Seitenwechsel),
 * kommt die Leiste trotzdem zurueck.
 */
function useTippt(): boolean {
  const [tippt, setTippt] = useState(false);
  useEffect(() => {
    const finger = window.matchMedia("(pointer: coarse)");
    const pruefe = () => setTippt(finger.matches && istTippfeld(document.activeElement));
    const rein = (e: FocusEvent) => {
      if (finger.matches && istTippfeld(e.target)) setTippt(true);
    };
    // Beim Wechsel von Feld zu Feld bleibt sie weg (relatedTarget ist das neue Feld).
    const raus = (e: FocusEvent) => {
      if (!istTippfeld(e.relatedTarget)) setTippt(false);
    };
    document.addEventListener("focusin", rein);
    document.addEventListener("focusout", raus);
    window.visualViewport?.addEventListener("resize", pruefe);
    return () => {
      document.removeEventListener("focusin", rein);
      document.removeEventListener("focusout", raus);
      window.visualViewport?.removeEventListener("resize", pruefe);
    };
  }, []);
  return tippt;
}

/** Was Kopfzeile und Leiste zum Knopf «Mehr» wissen muessen. */
type MehrLage = {
  admin: boolean;
  offen: boolean;
  /** Die Liste ist offen, oder man steht auf einer ihrer Seiten (Profil, Freunde, Abo …). */
  leuchtet: boolean;
  aufZu: () => void;
  schliessen: () => void;
  istHier: (href: string) => boolean;
};

export default function Nav({ angemeldet, admin = false }: { angemeldet: boolean; admin?: boolean }) {
  const pathname = usePathname() ?? "";
  const mitLeiste = angemeldet && !ohneLeiste(pathname);

  // Offen heisst: offen AUF DIESER SEITE. Wechselt die Seite — ein Eintrag,
  // ein Punkt der Leiste, Abmelden, der Zurueck-Knopf —, ist die Liste zu,
  // ohne setState in einem Effect (das loest eine Render-Kaskade aus).
  const [offenAuf, setOffenAuf] = useState<string | null>(null);
  const offen = offenAuf === pathname;
  const istHier = (href: string) => isActive(pathname, href);
  const mehr: MehrLage = {
    admin,
    offen,
    leuchtet: offen || mehrEintraege(admin).some((e) => istHier(e.href)),
    aufZu: () => setOffenAuf((v) => (v === pathname ? null : pathname)),
    schliessen: () => setOffenAuf(null),
    istHier,
  };

  // Escape schliesst und gibt den Fokus an den Knopf zurueck — sonst haengt
  // die Tastatur in einer Liste, die optisch schon zu ist.
  useEffect(() => {
    if (!offen) return;
    const ab = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOffenAuf(null);
      // Der sichtbare der beiden Knoepfe: unten in der Leiste oder in der Kopfzeile.
      const knopf = [...document.querySelectorAll<HTMLButtonElement>("[data-mehr-knopf]")].find((k) => k.offsetParent !== null);
      knopf?.focus();
    };
    document.addEventListener("keydown", ab);
    return () => document.removeEventListener("keydown", ab);
  }, [offen]);

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-surface-border bg-background/85 backdrop-blur">
        {/* Volle Breite wie der Inhalt darunter — sonst bricht die Flucht
            zwischen Kopfzeile und Seite. Das Polster waechst mit, damit auf
            einem breiten Monitor nichts am Fensterrand klebt. */}
        <div className="flex h-14 items-center gap-2 px-4 sm:px-6 lg:px-8">
          {/* Ohne Sitzung fuehrt "/" auf die Anmeldemaske — fuer einen Besucher
              der oeffentlichen Seite waere das ein Sprung ins Formular statt
              zurueck zum Anfang. */}
          <Link href={angemeldet ? "/" : "/start"} className="flex shrink-0 items-center gap-2 text-ink">
            {/* Zeichen und Wortmarke wie in der Vorlage nebeneinander; die
                Wortmarke ist knapp so hoch wie das Zeichen (53 zu 60). */}
            <Zeichen className="h-7 w-7 shrink-0" />
            <Wortmarke className="h-6 w-auto shrink-0" />
          </Link>

          <div className="ml-auto flex shrink-0 items-center gap-1">
            {/* Ab md die Leiste, als ganzes Band rechtsbuendig vor dem Mond. */}
            {mitLeiste && <KopfReiter pathname={pathname} mehr={mehr} />}
            {/* Der schnelle Wechsel hell/dunkel; die volle Wahl mit „System“
                steht auf /profil unter «Darstellung». Ohne Sitzung ist er der
                einzige Weg an die dunkle Fassung. */}
            <ThemeSchalter />
            {!angemeldet && (
              <Link href="/login" className="knopf-zweit-klein">
                Anmelden
              </Link>
            )}
            {angemeldet && !mitLeiste && <AbmeldenKnopf art="klein" />}
          </div>
        </div>
      </header>

      {/* Daneben tippen schliesst die Liste. Unter Kopfzeile (z-20) und Leiste
          (z-30), damit ein Tipp auf einen anderen Punkt gleich dorthin fuehrt
          statt erst nur zu schliessen. Nicht in der Tab-Folge: mit der
          Tastatur schliesst Escape. */}
      {mitLeiste && offen && (
        <button type="button" tabIndex={-1} aria-label="Mehr schliessen" onClick={mehr.schliessen} className="fixed inset-0 z-[19] cursor-default" />
      )}

      {mitLeiste && <UntereLeiste pathname={pathname} mehr={mehr} />}
    </>
  );
}

/** Ab md: dieselben Plaetze rechtsbuendig in der Kopfzeile, Symbol und Name nebeneinander. */
function KopfReiter({ pathname, mehr }: { pathname: string; mehr: MehrLage }) {
  return (
    <nav aria-label="Hauptnavigation" className="mr-2 hidden items-center gap-1 md:flex">
      {LEISTE.map((m) => {
        const aktiv = isActive(pathname, m.href);
        const seite = aktiv ? "page" : undefined;
        if (m.href === "/coach") {
          return (
            <Link key={m.href} href={m.href} aria-current={seite} onClick={mehr.schliessen} className="knopf-klein mx-1 gap-1.5 px-3.5">
              <NavSymbol href={m.href} className="h-[17px] w-[17px]" />
              {m.label}
            </Link>
          );
        }
        return (
          <Link
            key={m.href}
            href={m.href}
            aria-current={seite}
            onClick={mehr.schliessen}
            // Toenung und Tinte wie der Chip der Vorlage — Signalrot als
            // Schrift auf der Toenung haette nur 4.0:1.
            className={`${CHIP} ${aktiv ? CHIP_AKTIV : CHIP_RUHIG}`}
          >
            <NavSymbol href={m.href} gefuellt={aktiv} className="h-[18px] w-[18px]" />
            {m.label}
          </Link>
        );
      })}
      <span className="relative">
        <button
          type="button"
          data-mehr-knopf=""
          aria-expanded={mehr.offen}
          aria-controls={mehr.offen ? "mehr-oben" : undefined}
          onClick={mehr.aufZu}
          className={`${CHIP} ${mehr.leuchtet ? CHIP_AKTIV : CHIP_RUHIG}`}
        >
          <NavSymbol href="mehr" gefuellt={mehr.leuchtet} className="h-[18px] w-[18px]" />
          {MEHR}
        </button>
        {mehr.offen && <MehrMenue id="mehr-oben" richtung="runter" admin={mehr.admin} aktiv={mehr.istHier} schliessen={mehr.schliessen} />}
      </span>
    </nav>
  );
}

const CHIP = "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13.5px] transition-colors duration-150";
const CHIP_AKTIV = "bg-brand-tint font-semibold text-ink";
const CHIP_RUHIG = "text-muted hover:bg-surface-2 hover:text-ink";

/**
 * Unter md (Handy): die Leiste am unteren Rand. data-leiste setzt --leiste-hoehe
 * (app/globals.css): um so viel ist die Seite unten gepolstert, und so viel
 * zieht der Coach-Chat von seiner Hoehe ab. Beim Tippen bleibt das Element
 * im Dokument und wird nur ausgeblendet — die Seite springt dann nicht.
 */
function UntereLeiste({ pathname, mehr }: { pathname: string; mehr: MehrLage }) {
  const tippt = useTippt();
  return (
    <nav
      aria-label="Hauptnavigation"
      data-leiste=""
      className={`fixed inset-x-0 bottom-0 z-30 border-t border-surface-border bg-background/95 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] backdrop-blur md:hidden ${
        tippt ? "invisible" : ""
      }`}
    >
      <ul className="mx-auto grid h-14 max-w-lg grid-cols-5">
        {LEISTE.map((m) => {
          const aktiv = isActive(pathname, m.href);
          const coach = m.href === "/coach";
          return (
            <li key={m.href}>
              <Link
                href={m.href}
                aria-current={aktiv ? "page" : undefined}
                onClick={mehr.schliessen}
                className={PLATZ}
              >
                {coach ? (
                  // Weiss nur auf bg-brand-fill (Signalrot-Regel).
                  <span className="grid h-7 w-11 place-items-center rounded-[10px] bg-brand-fill text-[color:var(--brand-foreground)]">
                    <NavSymbol href={m.href} className="h-[19px] w-[19px]" />
                  </span>
                ) : (
                  <span className="grid h-7 place-items-center">
                    <NavSymbol href={m.href} gefuellt={aktiv} className={`h-6 w-6 ${aktiv ? "text-ink" : "text-muted"}`} />
                  </span>
                )}
                <span className={`text-[11px] leading-none ${aktiv ? "font-semibold text-ink" : "font-medium text-muted"}`}>{m.label}</span>
              </Link>
            </li>
          );
        })}
        {/* Der fuenfte Platz: kein Ziel, sondern der Knopf zur Liste. Sie
            klappt rechtsbuendig ueber ihm auf (relative: daran haengt sie). */}
        <li className="relative">
          <button
            type="button"
            data-mehr-knopf=""
            aria-expanded={mehr.offen}
            aria-controls={mehr.offen ? "mehr-unten" : undefined}
            onClick={mehr.aufZu}
            className={`${PLATZ} w-full`}
          >
            <span className="grid h-7 place-items-center">
              <NavSymbol href="mehr" gefuellt={mehr.leuchtet} className={`h-6 w-6 ${mehr.leuchtet ? "text-ink" : "text-muted"}`} />
            </span>
            <span className={`text-[11px] leading-none ${mehr.leuchtet ? "font-semibold text-ink" : "font-medium text-muted"}`}>{MEHR}</span>
          </button>
          {mehr.offen && <MehrMenue id="mehr-unten" richtung="hoch" admin={mehr.admin} aktiv={mehr.istHier} schliessen={mehr.schliessen} />}
        </li>
      </ul>
    </nav>
  );
}

const PLATZ = "flex h-full flex-col items-center justify-center gap-[3px] transition-transform duration-150 ease-out active:scale-[0.94]";
