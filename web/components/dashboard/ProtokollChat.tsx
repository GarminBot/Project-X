"use client";

/**
 * Das Protokoll als Gespraech: die serverseitig gerenderten Eintraege des
 * Tages, darunter das, was GERADE geschrieben wird — und das Antwortfeld.
 *
 * VORHER trug das Feld den Text als Entwurf nach /coach hinueber, und der
 * Athlet las die Antwort auf einer anderen Seite. Jetzt geht die Nachricht
 * von hier an dieselbe API wie der Chat (/api/coach), die Antwort erscheint
 * als Blase im Protokoll, und der Verlauf bleibt derselbe: die API speichert
 * beides in coach_messages, /coach zeigt es genauso.
 *
 * NACH DEM SENDEN wird die Seite neu geladen (router.refresh): der Server
 * rendert dann die gespeicherten Nachrichten an ihrer Stelle im Tag. Damit
 * die eigene Blase nicht doppelt dasteht, traegt jede lokale Nachricht den
 * `stand` des Servers, mit dem sie entstanden ist — kommt ein neuer Stand,
 * sind die lokalen Blasen weg, ohne Effekt und ohne Abgleich. Waehrend eine
 * Antwort noch laeuft, bleiben sie in jedem Fall stehen.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import AutoTextarea from "@/components/AutoTextarea";
import SprachAufnahme from "@/components/SprachAufnahme";
import { SPRACH_MARKER } from "@/lib/telegramDatei";
import FormatierterText from "@/components/FormatierterText";
import { leseMarker } from "@/lib/chatMarker";
import { minutenAlsUhr, minutenJetzt } from "@/components/useOrtszeit";

type Live = { id: number; von: "du" | "coach"; text: string; zeit: string; stand: string };

/** Stand einer Fehlerblase: ueberlebt den Refresh, faellt beim naechsten Versuch. */
const FEHLER = "fehler";

export default function ProtokollChat({
  children,
  coachName,
  stand,
  zeitzone,
}: {
  children: ReactNode;
  coachName: string;
  /** Vom Server bei jedem Rendern neu — der Beleg, welcher Stand gerade dasteht. */
  stand: string;
  zeitzone?: string | null;
}) {
  const router = useRouter();
  const ol = useRef<HTMLOListElement>(null);
  const [live, setLive] = useState<Live[]>([]);
  const [eingabe, setEingabe] = useState("");
  const [busy, setBusy] = useState(false);
  const naechsteId = useRef(1);

  // NUR beim Einhaengen zu "jetzt" springen: die Seite laedt sich alle fuenf
  // Minuten neu, und ein Effekt ohne Abhaengigkeiten haette dann jedes Mal
  // die Scrollposition verworfen.
  useEffect(() => {
    const el = ol.current;
    if (!el) return;
    const jetzt = el.querySelector<HTMLElement>("[data-jetzt]");
    el.scrollTop = jetzt ? Math.max(0, jetzt.offsetTop - el.clientHeight * 0.62) : el.scrollHeight;
  }, []);

  const nachUnten = () => {
    const el = ol.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  /** Eine Fehlerblase ohne eigene Nachricht davor — fuer die Sprachaufnahme. */
  const zeigeFehler = (text: string) => {
    const zeit = minutenAlsUhr(minutenJetzt(zeitzone || "Europe/Zurich"));
    setLive((l) => [...l.filter((m) => m.stand !== FEHLER), { id: naechsteId.current++, von: "coach", text, zeit, stand: FEHLER }]);
    requestAnimationFrame(nachUnten);
  };

  async function senden(vorgabe?: string) {
    // `vorgabe` kommt von der Sprachaufnahme — der Text steht dann nie im Feld.
    const text = (vorgabe ?? eingabe).trim();
    if (!text || busy) return;
    const zeit = minutenAlsUhr(minutenJetzt(zeitzone || "Europe/Zurich"));
    const meineId = naechsteId.current++;
    const antwortId = naechsteId.current++;
    setEingabe("");
    setBusy(true);
    setLive((l) => [
      ...l.filter((m) => m.stand !== FEHLER),
      { id: meineId, von: "du", text, zeit, stand },
      { id: antwortId, von: "coach", text: "", zeit, stand },
    ]);
    requestAnimationFrame(nachUnten);

    const abbruch = new AbortController();
    const timer = setTimeout(() => abbruch.abort(), 290_000);
    const setzeAntwort = (t: string) => setLive((l) => l.map((m) => (m.id === antwortId ? { ...m, text: t } : m)));
    try {
      const res = await fetch("/api/coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "user", content: text, attachments: [] }] }),
        signal: abbruch.signal,
      });
      if (!res.ok) throw new Error(await res.text());
      if (!res.body) throw new Error("Keine Antwort erhalten");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setzeAntwort(acc);
        nachUnten();
      }
      if (!acc.trim()) {
        setzeAntwort("Da kam keine Antwort zurück — schick es einfach nochmal.");
        setEingabe(text);
      }
    } catch (err) {
      // Die Fehlerblase bekommt den Stand FEHLER: sie ueberlebt den Refresh
      // unten (die eigene Nachricht steht danach im Tag, weil der Server sie
      // schon gespeichert hat — die Erklaerung, warum keine Antwort kam,
      // steht nur hier) und verschwindet erst mit dem naechsten Versuch.
      const grund = abbruch.signal.aborted
        ? "Das hat zu lange gedauert — deine Nachricht steht wieder im Feld."
        : `Da ist etwas schiefgelaufen: ${err instanceof Error ? err.message : "unbekannter Fehler"}`;
      setLive((l) => l.map((m) => (m.id === antwortId ? { ...m, text: grund, stand: FEHLER } : m)));
      setEingabe(text);
    } finally {
      clearTimeout(timer);
      setBusy(false);
      // Der Server kennt die Nachrichten jetzt — ab dem naechsten Stand
      // stehen sie an ihrer Stelle im Tag, und die lokalen Blasen weichen.
      router.refresh();
    }
  }

  // Waehrend eine Antwort laeuft bleiben alle lokalen Blasen — sonst
  // koennte ein Refresh mittendrin (LiveAktualisierung) sie wegnehmen.
  const sichtbar = busy ? live : live.filter((m) => m.stand === stand || m.stand === FEHLER);

  return (
    <>
      <ol ref={ol} className="protokoll-scroll relative mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-2">
        {children}
        {sichtbar.map((m) => {
          const anzeige = m.von === "coach" ? leseMarker(m.text, busy).text : m.text;
          return (
            <li key={`live-${m.id}`} className="relative flex gap-3">
              <span className="w-[2.6rem] shrink-0 pt-[3px] text-right">
                <span className="tnum block text-[10.5px] leading-tight text-faint">{m.zeit}</span>
              </span>
              <span className="min-w-0 flex-1 pl-2">
                <span
                  className={[
                    "block rounded-[10px] px-3 py-2 text-[12.5px] leading-relaxed",
                    m.von === "du" ? "bg-brand/12 text-ink" : "bg-surface-2 text-ink",
                  ].join(" ")}
                  aria-label={`${m.von === "du" ? "Du" : coachName}: ${anzeige || "…"}`}
                >
                  {m.von === "coach" ? (
                    anzeige ? (
                      <FormatierterText text={anzeige} />
                    ) : (
                      <span className="animate-pulse text-muted">{coachName} denkt nach…</span>
                    )
                  ) : (
                    anzeige
                  )}
                </span>
              </span>
            </li>
          );
        })}
      </ol>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void senden();
        }}
        className="mt-4 flex items-end gap-2 border-t border-hairline pt-4"
      >
        <label htmlFor="protokoll-antwort" className="sr-only">
          {coachName} schreiben
        </label>
        <AutoTextarea
          id="protokoll-antwort"
          value={eingabe}
          onChange={setEingabe}
          onSubmit={() => void senden()}
          placeholder={`${coachName} schreiben`}
          maxRows={5}
          disabled={busy}
          className="min-w-0 flex-1 rounded-[10px] border border-rule bg-surface px-3.5 py-[9px] text-[16px] text-ink placeholder:text-faint focus:border-ink focus:shadow-[0_0_0_3px_var(--brand-tint)] focus:outline-none disabled:opacity-60"
        />
        <SprachAufnahme
          disabled={busy}
          onText={(t) => void senden(`${SPRACH_MARKER}${t}`)}
          onFehler={zeigeFehler}
          kompakt
          className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] border border-rule bg-surface text-[15px] text-muted transition-colors hover:border-ink hover:text-ink disabled:opacity-40"
        />
        <button
          type="submit"
          disabled={busy || !eingabe.trim()}
          aria-label="Abschicken"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-fill text-[17px] font-semibold text-[color:var(--brand-foreground)] transition-transform duration-150 ease-out active:scale-[0.94] disabled:opacity-40"
        >
          <span aria-hidden="true">↑</span>
        </button>
      </form>
    </>
  );
}
