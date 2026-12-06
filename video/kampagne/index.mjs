// Alles, was die Drehbücher der Kampagne ausmacht, an einer Stelle (KAMPAGNE.md).
import { VIDEOS_KINO } from "./videos-kino.mjs";
import { VIDEOS_ALLTAG } from "./videos-alltag.mjs";
import { VIDEOS_POV } from "./videos-pov.mjs";
import { VIDEOS_STIMME } from "./videos-stimme.mjs";
import { VIDEOS_BEWEIS } from "./videos-beweis.mjs";
import { VIDEOS_MANIFEST } from "./videos-manifest.mjs";

import { VORLAGE, VORLAGE_KUUTTI } from "./grundlagen.mjs";
export { STAND, VORLAGE, VORLAGE_KUUTTI, GRUNDLAGEN, CHECKLISTE, KLEIDUNG } from "./grundlagen.mjs";

/** Die Vorlagen in der Reihenfolge, in der sie kamen. */
export const VORLAGEN = [VORLAGE, VORLAGE_KUUTTI];
export { RICHTUNGEN, RUNDE_1, DREHTAGE, TESTPLAN, QUELLEN } from "./kampagne.mjs";

export const VIDEOS = [...VIDEOS_KINO, ...VIDEOS_ALLTAG, ...VIDEOS_POV, ...VIDEOS_STIMME, ...VIDEOS_BEWEIS, ...VIDEOS_MANIFEST];

/** Texte, die im Bild stehen oder gesprochen und untertitelt werden: alles in «…». */
export function texteImBild(video) {
  const raus = [];
  const zitate = (s) => [...String(s ?? "").matchAll(/«([^»]+)»/g)].map((m) => m[1]);
  for (const s of video.shots) {
    for (const t of zitate(s[5])) raus.push({ wo: `Shot ${s[0]}–${s[1]} Ton`, text: t });
    for (const t of zitate(s[6])) raus.push({ wo: `Shot ${s[0]}–${s[1]} Text`, text: t });
  }
  for (const v of video.satz ?? []) raus.push({ wo: `Satz ${v.id}`, text: v.text });
  if (video.slam) raus.push({ wo: "Schriftzug", text: video.slam });
  for (const h of video.haken ?? []) raus.push({ wo: `Haken ${h.id}`, text: h.text });
  for (const f of video.fragen ?? []) raus.push({ wo: "Frage", text: f });
  for (const t of video.sprechtext ?? []) raus.push({ wo: "Sprechtext", text: t });
  for (const w of video.grosseWoerter ?? []) raus.push({ wo: "Grosses Wort", text: w });
  return raus;
}
