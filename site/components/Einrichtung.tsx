import Knopf from "@/components/Knopf";
import Markdown from "@/components/Markdown";
import { inhalt } from "@/lib/inhalte";

/**
 * Die persoenliche Einrichtung: wer nicht allein einrichten will, fragt ein
 * Gespraech an (Wunsch des Inhabers, 18.10.2026). Die Anfrage ist eine Mail an
 * die Kontaktadresse (content/kontakt.md) mit festem Betreff — kein Formular,
 * kein Skript, kein Dienst eines Dritten.
 */
export function einrichtungAdresse(): string {
  const mail = inhalt("kontakt.md").kopf.mail?.trim();
  const betreff = inhalt("start/einrichtung.md").kopf.betreff?.trim();
  if (!mail || !betreff) throw new Error("Persönliche Einrichtung: Mail (content/kontakt.md) oder Betreff (content/start/einrichtung.md) fehlt.");
  return `mailto:${mail}?subject=${encodeURIComponent(betreff)}`;
}

export default function Einrichtung({ className = "", zeile = false }: { className?: string; zeile?: boolean }) {
  const { kopf, text } = inhalt("start/einrichtung.md");
  // Auf der Startseite EINE Zeile mit Knopf (01.12.2026), die Langfassung steht auf /ueber.
  if (zeile) {
    return (
      <div id="einrichtung" className={`breit hebe einrichtung ${className}`}>
        <p>
          <strong>{kopf.titel}</strong> {kopf.kurz}
        </p>
        <Knopf href={einrichtungAdresse()} art="leise">
          {kopf.knopf || "Gespräch anfragen"}
        </Knopf>
      </div>
    );
  }
  return (
    <section id="einrichtung" className={`reihe ${className}`}>
      <h2 className="hebe titel-reihe">{kopf.titel}</h2>
      <div className="hebe">
        <Markdown text={text} />
        <Knopf href={einrichtungAdresse()} art="leise" className="ml-[6px] mt-6">
          {kopf.knopf || "Gespräch anfragen"}
        </Knopf>
      </div>
    </section>
  );
}
