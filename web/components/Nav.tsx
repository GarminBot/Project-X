"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import InstallMenueEintrag from "./InstallMenueEintrag";
import ThemeSchalter from "./ThemeSchalter";
import { darfRunclubsSehen } from "@/lib/runclubSichtbarkeit";

/**
 * EINE Navigationsflaeche, nicht vier.
 *
 * Vorher gab es nebeneinander: eine Pillen-Leiste ab 1280px, ein Dropdown fuer
 * alles darunter, eine untere Reiterleiste unter 640px und darueber einen
 * "Mehr"-Aufklapper. Dazu drei getrennte Link-Listen mit verschiedenen
 * Beschriftungen fuer dieselben Ziele ("Heute" vs "Dashboard", "Geräte" vs
 * "Verbindungen") — eine neue Seite musste an zwei Stellen eingetragen
 * werden, sonst war sie je nach Fensterbreite unerreichbar.
 *
 * Jetzt: eine Liste, ein Knopf, ein Menue. Bei jeder Breite dasselbe.
 */
const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/coach", label: "Coach" },
  { href: "/plan", label: "Trainingsplan" },
  // Trainingspartner und Runclubs (AUFTRAG-TRAININGSPARTNER.md): der groesste
  // Hebel auf "wird trainiert" ist sozial, nicht analytisch.
  { href: "/freunde", label: "Freunde" },
  { href: "/analytics", label: "Analyse" },
  { href: "/ernaehrung", label: "Ernährung" },
  { href: "/verbindungen", label: "Verbindungen" },
  { href: "/profil", label: "Profil" },
  // Die AGB versprechen die Kuendigung "ueber die Abo-Seite in der App". Bis
  // zum 08.09.2026 gab es die Seite nur per getippter Adresse und ueber einen
  // Dashboard-Hinweis, der bei einem AKTIVEN Abo gar nicht erscheint — wer
  // bezahlen oder kuendigen wollte, fand den Weg nicht (Audit).
  { href: "/abo", label: "Abo" },
  { href: "/tools", label: "Tools" },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export default function Nav({
  user,
  isAdmin = false,
}: {
  user: { name: string; email: string } | null;
  isAdmin?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [offen, setOffen] = useState(false);
  const knopf = useRef<HTMLButtonElement>(null);

  // Der Engine-Eintrag erscheint nur für Admins. Die Seite selbst prüft die
  // Rolle noch einmal serverseitig (requireAdmin) — das hier ist reine
  // Anzeige, keine Absicherung.
  // Runclubs: ein Angebot (Laeufe, in die man sich eintraegt), kein Freund —
  // eigener Eintrag. Vorerst nur fuer den Betreiber sichtbar
  // (lib/runclubSichtbarkeit.ts); die Seiten pruefen das selbst noch einmal.
  const links = [
    ...LINKS,
    ...(darfRunclubsSehen(isAdmin) ? [{ href: "/runclubs", label: "Runclubs" }] : []),
    ...(isAdmin ? [{ href: "/admin", label: "Engines" }] : []),
  ];

  // Escape schliesst und gibt den Fokus zurueck — sonst haengt die Tastatur
  // in einem Menue fest, das optisch schon zu ist.
  useEffect(() => {
    if (!offen) return;
    const ab = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOffen(false);
        knopf.current?.focus();
      }
    };
    document.addEventListener("keydown", ab);
    return () => document.removeEventListener("keydown", ab);
  }, [offen]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-20 border-b border-surface-border bg-background/85 backdrop-blur">
      {/* Volle Breite wie der Inhalt darunter — sonst bricht die Flucht
          zwischen Kopfzeile und Seite. Das Polster waechst mit, damit auf
          einem breiten Monitor nichts am Fensterrand klebt. */}
      <div className="flex h-14 items-center gap-2 px-4 sm:px-6 lg:px-8">
        {/* Ohne Sitzung fuehrt "/" auf die Anmeldemaske — fuer einen Besucher
            der oeffentlichen Seite waere das ein Sprung ins Formular statt
            zurueck zum Anfang. */}
        <Link href={user ? "/" : "/start"} className="flex shrink-0 items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand text-[13px] font-bold text-[color:var(--brand-foreground)]">
            S
          </span>
          <span className="font-[family-name:var(--font-display)] text-[15px] font-semibold tracking-tight">
            Sniixx
          </span>
        </Link>

        {!user && (
          // Ohne Sitzung stand hier bisher NICHTS ausser der Wortmarke — auf
          // der oeffentlichen Startseite waere die Kopfzeile damit eine
          // Sackgasse. Der Theme-Schalter gehoert dazu: die Seite kennt eine
          // helle und eine dunkle Fassung, und wer nicht angemeldet ist, kam
          // an den Umschalter bisher nicht heran.
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <ThemeSchalter />
            <Link
              href="/login"
              className="rounded-full border border-surface-border px-3 py-1.5 text-[13px] font-medium text-ink transition-transform duration-150 ease-out hover:border-brand hover:text-brand active:scale-[0.97]"
            >
              Anmelden
            </Link>
          </div>
        )}

        {user && (
          <div className="relative ml-auto flex shrink-0 items-center gap-1">
            <ThemeSchalter />

            {/* BEWUSST OHNE responsive Klasse: dieser Knopf darf bei keiner
                Fensterbreite, keinem Zoomfaktor und auch bei kaputtem CSS
                verschwinden. Er ist der einzige Weg von jeder Seite auf jede
                andere. */}
            <button
              ref={knopf}
              onClick={() => setOffen((v) => !v)}
              aria-expanded={offen}
              aria-haspopup="menu"
              className="flex items-center gap-1.5 rounded-full border border-surface-border px-3 py-1.5 text-[13px] font-medium text-ink transition-transform duration-150 ease-out hover:border-brand hover:text-brand active:scale-[0.97]"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
              Menü
            </button>

            {offen && (
              <>
                {/* Klick daneben schliesst — ohne das bleibt das Menü offen
                    hängen, sobald man woanders hinklickt. */}
                <button
                  aria-label="Menü schliessen"
                  onClick={() => setOffen(false)}
                  className="fixed inset-0 z-30 cursor-default"
                />
                <nav
                  aria-label="Hauptmenü"
                  className="absolute right-0 top-full z-40 mt-2 w-60 overflow-hidden rounded-2xl border border-surface-border bg-surface py-1 shadow-[0_8px_28px_rgba(0,0,0,0.12)]"
                >
                  <div className="border-b border-hairline px-3 pb-2 pt-1.5">
                    <p className="truncate text-[13px] font-medium text-ink">{user.name}</p>
                    <p className="truncate text-[11.5px] text-faint">{user.email}</p>
                  </div>

                  {links.map((l) => {
                    const aktiv = isActive(pathname, l.href);
                    return (
                      <Link
                        key={l.href}
                        href={l.href}
                        aria-current={aktiv ? "page" : undefined}
                        // Beim Klick schliessen, nicht per Effect auf den
                        // Pfadwechsel: der feuert bei einem Klick auf die
                        // SELBE Seite gar nicht — dann bliebe das Menue offen
                        // stehen. Und ein setState im Effect loest eine
                        // Render-Kaskade aus.
                        onClick={() => setOffen(false)}
                        className={`block px-3 py-2 text-[13.5px] ${
                          aktiv ? "bg-brand/10 font-medium text-brand" : "text-ink hover:bg-surface-2"
                        }`}
                      >
                        {l.label}
                      </Link>
                    );
                  })}

                  {/* Erscheint nur, wenn es etwas zu tun gibt: Install-Dialog
                      (Chrome/Edge) oder die Anleitung auf /profil (iPhone,
                      Mac-Safari). Laeuft Sniixx schon als App: nichts. */}
                  <InstallMenueEintrag schliessen={() => setOffen(false)} />

                  <ThemeSchalter imMenue />

                  <button
                    onClick={logout}
                    className="mt-1 block w-full border-t border-hairline px-3 py-2 text-left text-[13.5px] text-muted hover:bg-surface-2 hover:text-ink"
                  >
                    Abmelden
                  </button>
                </nav>
              </>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
