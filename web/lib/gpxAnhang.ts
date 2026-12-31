// Phase 9.3: eine GPX-Datei ueber Telegram hinterlegen.
//
// WARUM NICHT EINFACH IM CHAT HOCHLADEN. Eine Marathon-GPX ist rund 3.5 MB
// und liegt damit an Vercels nicht konfigurierbarer Grenze fuer
// Anfragekoerper (~4.5 MB). Deshalb liest der Browser sie selbst und schickt
// nur die ausgeduennte Punktfolge (components/CourseUpload.tsx).
//
// Ueber Telegram gilt das nicht: dort laedt der SERVER die Datei bei Telegram
// herunter, die Grenze greift also gar nicht. Damit ist die Luecke
// geschlossen, ohne die Beschraenkung zu umgehen — im Web-Chat bleibt der
// Verweis auf den Upload.
//
// WELCHEM WETTKAMPF DIE STRECKE GEHOERT, wird nicht geraten: zuerst zaehlt,
// was in der Bildunterschrift steht, dann der einzige kuenftige Wettkampf,
// erst zuletzt der naechste — und dann wird es ausdruecklich gesagt.

import { baueStreckenprofil, parseGpxPunkte } from "./gpx";
import { imGespraech } from "./planProtokoll";
import { getRaces, setRaceCourse } from "./repo";
import { todayIsoIn, zeitzoneOderZurich } from "./time";
import { getAthleteProfile } from "./repo";

export type GpxAnhangErgebnis = { ok: boolean; text: string };

/** Wie viele Punkte hier noch verarbeitet werden. Deckt einen Ironman ab. */
const MAX_PUNKTE_SERVER = 200_000;

function passtZurBildunterschrift(name: string, caption: string): boolean {
  const c = caption.toLowerCase();
  if (c.length < 3) return false;
  // Beide Richtungen: die Unterschrift kann den Namen enthalten ("Strecke fuer
  // den Zuerich Marathon") oder umgekehrt eine Kurzform sein ("Zuerich").
  const n = name.toLowerCase();
  return c.includes(n) || n.split(/\s+/).some((wort) => wort.length >= 4 && c.includes(wort));
}

/**
 * GPX lesen, Profil bauen, an einen Wettkampf haengen.
 *
 * Gibt IMMER einen Text zurueck, der dem Athleten direkt geschickt werden
 * kann — auch im Fehlerfall. Eine Datei, die spurlos verschwindet, ist genau
 * das, was der Dokument-Zweig in Telegram schon einmal getan hat.
 */
export async function verarbeiteGpxAnhang(
  userId: string,
  dateiname: string,
  rohtext: string,
  caption: string,
): Promise<GpxAnhangErgebnis> {
  const gelesen = parseGpxPunkte(rohtext);
  if (!gelesen.ok) return { ok: false, text: `${dateiname} konnte ich nicht lesen: ${gelesen.text}` };
  if (gelesen.punkte.length > MAX_PUNKTE_SERVER) {
    return { ok: false, text: `${dateiname} hat zu viele Punkte — bitte eine vereinfachte Streckendatei.` };
  }

  const profil = baueStreckenprofil(gelesen.punkte, {
    dateiname: dateiname.slice(0, 120),
    quelle: gelesen.quelle,
    hinweise: gelesen.hinweise,
  });
  if (!profil) return { ok: false, text: `Aus ${dateiname} liess sich kein Streckenprofil ableiten.` };

  const profilText =
    `${(profil.distanzM / 1000).toFixed(2)} km` +
    (profil.hatHoehen ? `, ${profil.hmAuf} Hm auf / ${profil.hmAb} Hm ab` : " (ohne Hoehendaten)");

  const alle = await getRaces(userId);
  const athlet = await getAthleteProfile(userId);
  const heute = todayIsoIn(zeitzoneOderZurich(athlet.timezone));
  const kuenftig = alle.filter((r) => r.date >= heute).sort((a, b) => a.date.localeCompare(b.date));

  if (kuenftig.length === 0) {
    return {
      ok: false,
      text:
        `Die Strecke habe ich gelesen (${profilText}) — aber es steht kein kuenftiger Wettkampf in deinem Kalender, ` +
        `an den ich sie haengen koennte. Sag mir Name und Datum, dann trage ich ihn ein, und du schickst die Datei nochmal.`,
    };
  }

  const genannt = caption.trim() ? kuenftig.filter((r) => passtZurBildunterschrift(r.name, caption)) : [];
  const ziel = genannt.length === 1 ? genannt[0] : kuenftig[0];
  await setRaceCourse(userId, ziel.id, profil);
  // Phase 3: im 16-Wochen-Fenster plant der Coach auf die Strecke neu. Erst
  // hier geladen: diese Datei haengt an telegram.ts, und der Ablauf der
  // Streckensuche zieht die Suche samt Modellaufruf nach.
  const { planeNachStreckeNeu } = await import("./streckenSucheAblauf");
  const neuGeplant = await imGespraech(() => planeNachStreckeNeu(userId, ziel.id));

  const hinweis =
    genannt.length === 1 || kuenftig.length === 1
      ? ""
      : ` Falls sie zu einem anderen Wettkampf gehoert: schick sie nochmal und schreib den Namen dazu.`;
  const anmerkung = profil.hinweise.length ? ` ${profil.hinweise.join(" ")}` : "";

  return {
    ok: true,
    text:
      `Strecke hinterlegt fuer ${ziel.name} (${ziel.date}): ${profilText}.${anmerkung}${hinweis}` +
      (neuGeplant ? " Den Trainingsplan richte ich im Hintergrund darauf aus." : ""),
  };
}
