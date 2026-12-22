import Bild from "@/components/Bild";
import Knopf from "@/components/Knopf";
import { inhalt } from "@/lib/inhalte";
import { saetze } from "@/lib/saetze";

/**
 * „Das Leben kommt dazwischen": links der Satz, rechts der echte Chat aus dem
 * Demo-Konto, gekippt ueber der roten Kante (globals.css, .tafel und .umbau).
 */
export default function Umbau() {
  const { kopf, text } = inhalt("start/umbau.md");
  return (
    <section aria-labelledby="umbau-titel" className="mx-auto max-w-[1600px] pt-16 lg:pt-24">
      <div className="tafel umbau">
        <div>
          <h2 id="umbau-titel" className="titel-gross">
            {saetze(kopf.titel).map((s) => (
              <span key={s} className="block text-balance">
                {s}{" "}
              </span>
            ))}
          </h2>
          <p className="mb-8 mt-5 max-w-[460px] text-[16px] leading-[1.55] text-[#c4c4c4] lg:text-[18px]">{text}</p>
          <Knopf href="#so-funktioniert-es" art="leise" className="ml-1.5">
            {kopf.link}
          </Knopf>
        </div>
        <Bild
          name="coach-chat"
          alt="Der Chat: das Turnier am Samstag wird eingetragen, die Radtour verschoben, danach die Frage nach dem Tempo beim Longrun und die Antwort mit dem Schnitt der letzten acht Wochen"
          rahmen="keiner"
          schwebt
          className="umbau-chat"
        />
      </div>
    </section>
  );
}
