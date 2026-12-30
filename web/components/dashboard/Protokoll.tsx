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
 *
 * Geschrieben und gelesen wird HIER (ProtokollChat): dieselbe API wie /coach,
 * derselbe Verlauf — nur ohne Seitenwechsel.
 */

import Link from "next/link";
import type { ProtokollEintrag } from "@/lib/protokoll";
import { uhrzeit } from "@/lib/zeitformat";
import { entferneFormat } from "@/lib/textFormat";
import FormatierterText from "@/components/FormatierterText";
import GarminNennung from "@/components/GarminNennung";
import LiveUhr from "@/components/LiveUhr";
import ProtokollChat from "./ProtokollChat";

export default function Protokoll({
  eintraege,
  verbunden,
  coachName,
  zeitzone,
  stand,
  nennung,
}: {
  eintraege: ProtokollEintrag[];
  /** Welche Geraete den Tag beliefern — die zweite Kopfzeile. */
  verbunden: string[];
  /** Der Name, den der Coach traegt (Kai, Ruben, Mila — lib/coachStil.ts). */
  coachName: string;
  zeitzone?: string | null;
  /** Serverstand dieses Renderns — siehe ProtokollChat. */
  stand: string;
  /** Woher die Messwerte in seinen Nachrichten kommen, wie im Kopf von /coach. */
  nennung: string | null;
}) {
  return (
    /* GENAU SO HOCH WIE DIE LINKE SPALTE. Auf dem Desktop fuellt die Sektion
       ihre Rasterzelle absolut aus — die Zelle ist so hoch wie Urteil,
       Bereitschaft und Achse zusammen, weil nur die linke Spalte die Zeile
       traegt. Auf dem Handy eine feste Hoehe, innen gescrollt. */
    <section
      aria-labelledby="protokoll-titel"
      // Unter lg ist der Kasten so hoch wie das Gespraech (bis 26rem, dann
      // rollt er) — OHNE Mindesthoehe. Die 12rem, die hier bis zum 05.09.2026
      // standen, waren auf dem Handy an einem Tag ohne Nachrichten 190 px
      // Leerraum zwischen Kopfzeile und Eingabefeld.
      className="flex max-h-[26rem] flex-col lg:absolute lg:inset-y-0 lg:left-8 lg:right-0 lg:h-auto lg:max-h-none"
    >
      <div className="border-l-2 border-brand pl-3">
        <h2 id="protokoll-titel" className="text-[14px] font-medium leading-tight text-ink">
          {coachName}
        </h2>
        <p className="text-[11.5px] leading-tight text-muted">
          Dein Coach{verbunden.length > 0 ? ` · verbunden mit ${verbunden.join(", ")}` : " · noch kein Gerät verbunden"}
        </p>
        <GarminNennung text={nennung} />
      </div>

      <ProtokollChat coachName={coachName} stand={stand} zeitzone={zeitzone}>
        {eintraege.length === 0 ? (
          <li className="text-[13px] text-muted">
            Heute war noch nichts. Sobald deine Uhr synchronisiert oder {coachName} sich meldet, steht es hier.
          </li>
        ) : (
          <>
            {/* Die Zeitachse selbst. Sie traegt keine Auskunft — jede Uhrzeit
                steht als Text daneben. */}
            <li aria-hidden="true" className="pointer-events-none absolute bottom-1 left-[3.1rem] top-1 w-px bg-hairline" />

            {eintraege.map((e, i) => {
              const zeit =
                e.typ === "jetzt" ? (
                  <span className="tnum block text-[10.5px] font-medium leading-tight text-ink">
                    jetzt
                    <br />
                    <LiveUhr initial={uhrzeit(e.zeit)} zeitzone={zeitzone} />
                  </span>
                ) : e.zeit == null || (e.typ === "einheit" && e.unscharf) ? (
                  <span aria-hidden="true" />
                ) : (
                  <span className="tnum block text-[10.5px] leading-tight text-faint">{uhrzeit(e.zeit)}</span>
                );

              // Auf dem Handy steht der Tag direkt darueber schon als Liste,
              // samt "jetzt". Alles, was ihn hier wiederholt, wird dort
              // ausgeblendet — im DOM bleibt es, wer die Seite als Text liest,
              // bekommt weiterhin alles. Unter lg bleiben nur die Nachrichten:
              // das hier ist dann der Chat, nicht das Protokoll.
              const nurGross = e.typ !== "nachricht";

              return (
                <li
                  key={i}
                  data-jetzt={e.typ === "jetzt" ? "" : undefined}
                  className={`relative flex gap-3 ${nurGross ? "max-lg:hidden" : ""}`}
                >
                  <span className="w-[2.6rem] shrink-0 pt-[3px] text-right">{zeit}</span>
                  <span className="min-w-0 flex-1 pl-2">
                    <Inhalt e={e} coachName={coachName} />
                  </span>
                </li>
              );
            })}
          </>
        )}
      </ProtokollChat>
    </section>
  );
}

function Inhalt({ e, coachName }: { e: ProtokollEintrag; coachName: string }) {
  if (e.typ === "jetzt") {
    return (
      <span className="flex items-center gap-2 pt-[3px]">
        <span aria-hidden="true" className="h-[6px] w-[6px] shrink-0 rounded-full bg-ink" />
        <span className="text-[12px] text-muted">Hier stehst du gerade.</span>
      </span>
    );
  }

  if (e.typ === "notiz") {
    return <span className="tnum block text-[11px] leading-relaxed text-faint">{e.text}</span>;
  }

  if (e.typ === "luecke") {
    return (
      <span className="block">
        <span className="tnum block text-[11px] uppercase tracking-[0.06em] text-faint">{e.label}</span>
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
  // Seite als Text liest, bekommt ihn ganz. Der Link fuehrt zum ganzen
  // Verlauf ueber mehrere Tage.
  const eigen = e.von === "du";
  return (
    <Link
      href="/coach"
      aria-label={`${eigen ? "Du" : coachName}: ${eigen ? e.text : entferneFormat(e.text)}`}
      className={[
        "line-clamp-5 block rounded-[10px] px-3 py-2 text-[12.5px] leading-relaxed",
        eigen ? "bg-brand/12 text-ink" : "bg-surface-2 text-ink",
      ].join(" ")}
    >
      {eigen ? e.text : <FormatierterText text={e.text} />}
    </Link>
  );
}
