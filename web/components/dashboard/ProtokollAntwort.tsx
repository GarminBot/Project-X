"use client";

/**
 * Das Antwortfeld unter dem Protokoll.
 *
 * Geschrieben wird im Chat, nicht hier — was hier steht, ginge sonst durch
 * ein zweites Eingabefeld, das denselben Verlauf anders fuehrt. Das Feld
 * traegt den Text als Entwurf hinueber, und `senden=1` sagt dem Chat, dass er
 * ihn direkt abschicken darf: wer hier Enter drueckt, hat geschickt, nicht
 * "vorbereitet".
 */

import AutoTextarea from "@/components/AutoTextarea";

/**
 * Der Beleg, dass der Text HIER geschrieben wurde — siehe CoachChat.tsx.
 * Ein fremder Link mit ?senden=1 kann den Speicher nicht setzen.
 */
export const DIREKT_SENDEN_SCHLUESSEL = "coach-direkt-senden";

export default function ProtokollAntwort({ coachName }: { coachName: string }) {
  return (
    <form
      action="/coach"
      method="get"
      onSubmit={() => {
        try {
          // Mit Zeitstempel: der Beleg gilt nur Sekunden, nicht die ganze
          // Sitzung — ein spaeterer fremder Link findet ihn nicht mehr vor.
          sessionStorage.setItem(DIREKT_SENDEN_SCHLUESSEL, String(Date.now()));
        } catch {
          // Ohne Speicher (privater Modus, gesperrte Daten) bleibt der Text
          // im Chat vorbelegt und wird nicht automatisch geschickt.
        }
      }}
      className="mt-4 flex items-end gap-2 border-t border-hairline pt-4"
    >
      <input type="hidden" name="senden" value="1" />
      <label htmlFor="protokoll-antwort" className="sr-only">
        {coachName} schreiben
      </label>
      <AutoTextarea
        id="protokoll-antwort"
        name="prefill"
        placeholder={`${coachName} schreiben`}
        maxRows={5}
        className="min-w-0 flex-1 rounded-[18px] border border-hairline bg-surface px-3.5 py-2 text-[13px] text-ink placeholder:text-faint focus:border-brand focus:outline-none"
      />
      <button
        type="submit"
        aria-label="Abschicken"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink text-[color:var(--background)] transition-transform duration-150 ease-out active:scale-[0.94]"
      >
        <span aria-hidden="true">↑</span>
      </button>
    </form>
  );
}
