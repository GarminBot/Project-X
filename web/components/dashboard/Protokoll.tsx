/**
 * Der Tag stehend: dieselben Stunden wie die Achse, um 90 Grad gedreht.
 *
 * WARUM ZWEIMAL DERSELBE TAG: liegend beantwortet die Frage "wann habe ich
 * Platz", stehend die Frage "wer hat wann gehandelt". Es sind dieselben drei
 * Arten von Zeit — belegt, ruhig, geplant — in derselben Schreibweise, damit
 * dieselbe Groesse nicht in zwei Sprachen dasteht.
 *
 * MASCHINENLESBAR: alles hier ist Text in einer geordneten Liste. Der einzige
 * grafische Anteil ist die Linie links, und die ist aria-hidden.
 */

import Link from "next/link";
import type { ProtokollEintrag } from "@/lib/protokoll";
import { uhrzeit } from "./TagesAchse";

export default function Protokoll({
  eintraege,
  verbunden,
}: {
  eintraege: ProtokollEintrag[];
  /** Welche Geraete den Tag beliefern — die zweite Kopfzeile. */
  verbunden: string[];
}) {
  return (
    /* FESTE HOEHE, innen gescrollt. Vorher wuchs die Spalte mit dem Inhalt:
       an einem gespraechigen Tag schob sie die ganze Seite auseinander, an
       einem stillen stand sie fast leer da. Eine feste Hoehe macht beides
       gleich — und der Rest der Seite bleibt, wo er ist.

       Die Obergrenze haengt am Fenster (calc), damit auf einem flachen
       Laptop-Bildschirm nicht unten etwas abgeschnitten wird; die feste Zahl
       daneben verhindert, dass die Spalte auf einem hohen Monitor ins
       Uferlose waechst. */
    <section
      aria-labelledby="protokoll-titel"
      className="rise rise-2 flex h-[26rem] min-h-0 flex-col lg:h-[min(40rem,calc(100vh-8.5rem))]"
    >
      <div className="border-l-2 border-brand pl-3">
        <h2 id="protokoll-titel" className="text-[14px] font-medium leading-tight text-ink">
          Dein Coach
        </h2>
        <p className="text-[11.5px] leading-tight text-muted">
          {verbunden.length > 0 ? `Verbunden mit ${verbunden.join(", ")}` : "Noch kein Gerät verbunden"}
        </p>
      </div>

      {eintraege.length === 0 ? (
        <p className="mt-4 flex-1 text-[13px] text-muted">
          Heute war noch nichts. Sobald deine Uhr synchronisiert oder der Coach sich meldet, steht es hier.
        </p>
      ) : (
        <ol className="relative mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1">
          {/* Die Zeitachse selbst. Sie traegt keine Auskunft — jede Uhrzeit
              steht als Text daneben. */}
          <li aria-hidden="true" className="pointer-events-none absolute bottom-1 left-[3.1rem] top-1 w-px bg-hairline" />

          {eintraege.map((e, i) => {
            const zeit =
              e.typ === "jetzt" ? (
                <span className="tnum block font-mono text-[10.5px] font-medium leading-tight text-ink">
                  jetzt
                  <br />
                  {uhrzeit(e.zeit)}
                </span>
              ) : e.zeit == null || (e.typ === "einheit" && e.unscharf) ? (
                <span aria-hidden="true" />
              ) : (
                <span className="tnum block font-mono text-[10.5px] leading-tight text-faint">{uhrzeit(e.zeit)}</span>
              );

            // Auf dem Handy steht der Tag direkt darueber schon als
            // senkrechte Schiene. Alles, was ihn hier wiederholt, wird dort
            // ausgeblendet — im DOM bleibt es, wer die Seite als Text liest,
            // bekommt weiterhin alles.
            const nurGross = e.typ !== "nachricht" && e.typ !== "jetzt";

            return (
              <li key={i} className={`relative flex gap-3 ${nurGross ? "max-lg:hidden" : ""}`}>
                <span className="w-[2.6rem] shrink-0 pt-[3px] text-right">{zeit}</span>
                <span className="min-w-0 flex-1 pl-2">
                  <Inhalt e={e} />
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {/* Geschrieben wird im Chat, nicht hier: was hier steht, ginge sonst
          durch ein zweites Eingabefeld, das denselben Verlauf anders fuehrt.
          Das Feld traegt den Text als Entwurf hinueber. */}
      <form action="/coach" method="get" className="mt-4 flex items-center gap-2 border-t border-hairline pt-4">
        <label htmlFor="protokoll-antwort" className="sr-only">
          Antwort an den Coach schreiben
        </label>
        <input
          id="protokoll-antwort"
          name="prefill"
          placeholder="Antwort schreiben"
          className="min-w-0 flex-1 rounded-full border border-hairline bg-surface px-3.5 py-2 text-[13px] text-ink placeholder:text-faint focus:border-brand focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Zum Coach"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-[color:var(--background)] transition-transform duration-150 ease-out active:scale-[0.94]"
        >
          <span aria-hidden="true">↑</span>
        </button>
      </form>
    </section>
  );
}

function Inhalt({ e }: { e: ProtokollEintrag }) {
  if (e.typ === "jetzt") {
    return (
      <span className="flex items-center gap-2 pt-[3px]">
        <span aria-hidden="true" className="h-[6px] w-[6px] shrink-0 rounded-full bg-ink" />
        <span className="text-[12px] text-muted">Hier stehst du gerade.</span>
      </span>
    );
  }

  if (e.typ === "notiz") {
    return <span className="tnum block font-mono text-[11px] leading-relaxed text-faint">{e.text}</span>;
  }

  if (e.typ === "luecke") {
    return (
      <span className="block">
        <span className="tnum block font-mono text-[11px] uppercase tracking-[0.05em] text-faint">{e.label}</span>
        {e.text && <span className="mt-[1px] block truncate text-[12px] text-muted">{e.text}</span>}
      </span>
    );
  }

  if (e.typ === "einheit") {
    return (
      <span className={`block border-l-2 pl-2.5 ${e.offen ? "border-brand" : "border-tick"}`}>
        <span className="block text-[12.5px] font-medium leading-snug text-ink">{e.titel}</span>
        <span className="block text-[11.5px] text-muted">{e.zeile}</span>
      </span>
    );
  }

  // Nachrichten. Der volle Text bleibt im DOM — die Zeilenbegrenzung ist rein
  // optisch, damit ein Morgenbericht die Spalte nicht allein fuellt. Wer die
  // Seite als Text liest, bekommt ihn ganz.
  const eigen = e.von === "du";
  return (
    <Link
      href="/coach"
      className={[
        "line-clamp-5 block rounded-[10px] px-3 py-2 text-[12.5px] leading-relaxed",
        eigen ? "bg-brand/12 text-ink" : "bg-surface-2 text-ink",
      ].join(" ")}
    >
      {e.text}
    </Link>
  );
}
