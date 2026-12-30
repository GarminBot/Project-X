// Eine Pause ohne eigene Zahl: der Text misst sie an der Belastung (R-135, 30.12.2026)
//
// ── DER ANLASS ───────────────────────────────────────────────────────────────
// «6×3 Min hart, Pause gleich lang wie die Belastung» nennt seine Pause: drei Minuten. Der Aufbau fand keine Zahl und
// setzte die freie Pause ein, je nach geplanter Dauer zwei bis fünf Minuten. In einer Pyramide bekam jede Stufe
// dieselbe. Und aus «3 Runden: 1 Min hart, 2 Min zügig, dazwischen jeweils 1 Min Trab» wurde immer eine Pause nach der
// Runde, auch wenn die geplante Dauer nur mit einer nach jedem Teil aufging.
//
//  1. Im Verhältnis:       «gleich lang», «halb so lang», «doppelt so lang». Zeit an Zeit, Strecke an Strecke. Wie lange
//                          800 m dauern, weiss der Text nicht: dann baut der Code nichts.
//  2. In einer Runde:      «dazwischen» heisst nach jedem Teil oder nach der Runde. Das sagt die geplante Dauer
//                          (lib/uhr/bauplanAusdauer.ts), und ohne eine Zahl sagt es niemand.
//  3. Bei Stufen:          «3 Stufen à 10 Min» gehen ineinander über. Nennt der Text keine Pause, gibt es keine.
//
// Rein, ohne Datenbank.

import { rx, type Mass } from "./bauplanLesen";
import { istHart, klarVon, LOCKER, type Stueck, type Text } from "./bauplanRollen";

const PAUSENWORT = rx("pause|(?<!wied)erholung|dazwischen|zwischen|trab|(?<![a-z])geh|locker|ruhig|roll|steh|spazier");
/** «so lang wie das Intervall», aber nicht «so lange, wie du brauchst». */
const BELASTUNG = "(?:belastung|intervall|abschnitt|wiederholung|wdh|arbeit|phase|schnell|hart|lauf|sprint|stück|teil|strecke|anstieg|berg|hügel|block|serie|tempo|reiz|stufe|einsatz|davor|vorher|zuvor)";
const GLEICH = rx(
  "(?<![a-z])(?:gleich|genauso|genau so|ebenso)\\s+lang(?:e[nrsm]?)?(?![a-z])(?!\\s+(?:abschnitt|block|blöcke|intervall|teil|stück|stufe|schritt|serie|runde))" +
    `|(?<![a-z])so\\s+lange?\\s+wie\\s+(?:[a-z-]+\\s+){0,2}${BELASTUNG}` +
    "|(?<![a-z])(?:(?:die|der)\\s?)?(?:gleiche|dieselbe|selbe)[nrs]?\\s+(?:zeit|dauer|länge|strecke|distanz)(?![a-z])" +
    "|(?<![a-z])(?:entspricht|wie)\\s+(?:der|die|dem)\\s+(?:belastungs?-?(?:zeit|dauer)|arbeitszeit|intervall-?(?:zeit|dauer|länge))",
);
const HALB = rx("(?<![a-z])halb\\s+so\\s+lang|(?<![a-z])halbe[nrs]?\\s+(?:zeit|dauer|länge|strecke|distanz|belastung|intervall)|(?<![a-z])hälfte\\s+(?:der|des|davon)");
const DOPPELT = rx("(?<![a-z])doppelt\\s+so\\s+lang|(?<![a-z])doppelte[nrs]?\\s+(?:zeit|dauer|länge|strecke|distanz|belastung)");
const MEHRFACH = rx("(?<![\\d.,a-z])(\\d)\\s*-?\\s*(?:x|mal)\\s+so\\s+lang");
const NAECHSTE = rx("(?<![a-z])(?:nächste|folgende|kommende)[nrms]?(?![a-z])");

type Anteil = { mal: number; strecke: boolean; naechste: boolean };

/** Wie lang die Pause im Verhaeltnis zur Belastung ist. `sicher`: der Text gehoert schon zur Pause, das Wort muss nicht dastehen. */
function anteil(klar: string, sicher: boolean): Anteil | null {
  for (const teil of klar.split(/[.;,:()](?=\s|$)|[()]/)) {
    if (!sicher && !PAUSENWORT.test(teil)) continue;
    const mehr = MEHRFACH.exec(teil);
    const mal = mehr ? Number(mehr[1]) : DOPPELT.test(teil) ? 2 : HALB.test(teil) ? 0.5 : GLEICH.test(teil) ? 1 : null;
    if (mal) return { mal, strecke: /strecke|distanz/.test(teil), naechste: NAECHSTE.test(teil) };
  }
  return null;
}
const ausTexten = (texte: Text[], sicher: boolean): Anteil | null => texte.map((t) => anteil(t.klar, sicher)).find((x) => x != null) ?? null;

/** «zwischen den Runden 3 Min», «Serienpause»: sie trennt die Durchgaenge, nicht die Teile darin. */
const DURCHGAENGE = rx("(?:serien|runden|satz|block)-?pause|(?:zwischen|nach)\\s+(?:den|allen|jede[rmn]?|zwei|der)\\s+(?:[a-z]+\\s+)?(?:runde|serie|satz|sätz|block|blöck|durchg)");
/** «zwischen den Abschnitten», «nach jedem Teil»: sicher nach jedem. */
const NACH_JEDEM_TEIL = rx("(?:zwischen|nach)\\s+(?:den|allen|jede[rmn]?)\\s+(?:[a-z]+\\s+)?(?:teil|abschnitt|intervall|belastung|stufe)");
const ZWISCHEN = rx("(?<![a-z])(?:dazwischen|zwischen)(?![a-z])");
const JE = rx("(?<![a-z])(?:je|jeweils)(?![a-z])");
const leicht = (texte: Text[]): boolean => LOCKER.test(klarVon({ texte })) && !istHart(klarVon({ texte }));

/** So oft so lang wie `m`. Eine Spanne («3–4 Min») hat keine feste Pause. */
function gemessen(m: Mass, a: Anteil): Mass | string {
  if (m.w[0] !== m.w[1]) return "Pause im Verhältnis zu einer Spanne";
  if (m.art === "strecke" && !a.strecke) return "Pause so lang, wie die Strecke dauert";
  return { art: m.art, w: [m.w[0] * a.mal, m.w[1] * a.mal] };
}

/** Setzt die Pausen, die der Text an der Belastung misst, oder sagt, warum es nicht geht. `alles` ist der ganze Text. */
export function messePausen(stuecke: Stueck[], alles: string): string | null {
  let gelesen = false;
  const bloecke = stuecke.filter((x) => (x.art === "block" || x.art === "kurz") && x.mass);
  for (const x of bloecke) {
    if (x.angabe && /stufe/.test(x.angabe.wort) && !x.pause) x.angabe = { ...x.angabe, ohnePause: true };
    const p = x.pause;
    if (p?.nachRunde) continue;
    const runde = !!x.angabe?.runde && x.wechsel.length > 0 && ![x, ...x.wechsel].some((w) => ("erholt" in w && w.erholt) || leicht(w.texte));
    const [innen, aussen] = [p?.texte.filter((t) => !DURCHGAENGE.test(t.klar)) ?? [], p?.texte.filter((t) => DURCHGAENGE.test(t.klar)) ?? []];
    const a = ausTexten(innen, true) ?? ausTexten([...x.texte, ...x.wechsel.flatMap((w) => w.texte)], false);
    const zahlInnen = innen.some((t) => /\d/.test(t.klar));
    if (a) {
      gelesen = true;
      // «dazwischen 3 Min Trab, also gleich lang wie die Belastung»: die Zahl gilt.
      if (p?.mass && (zahlInnen || !aussen.length)) continue;
      // «dazwischen dieselbe Strecke zurücktraben»: wie weit man in 45 Sekunden kommt, weiss niemand.
      if (x.mass!.art === "zeit" && a.strecke) continue;
      if (x.surge || x.angabe?.ohnePause || (x.wechsel.length && !runde)) return "Pause im Verhältnis zu mehreren Teilen";
      const teile = x.angabe?.reihe ? x.angabe.reihe.map((g) => g.mass) : [x.mass!, ...x.wechsel.map((w) => w.mass)];
      const je: Mass[] = [];
      for (const m of teile) {
        const g = gemessen(m, a);
        if (typeof g === "string") return g;
        je.push(g);
      }
      if (x.angabe?.reihe && a.naechste) je.shift();
      // «…, zwischen den Runden 3 Min Trab»: nach dem letzten Teil.
      if (p?.mass) je[je.length - 1] = p.mass;
      x.pause = { ziele: [], texte: [], satz: x.satz, ...p, mass: je[je.length - 1], ...(je.length > 1 ? { je } : {}) };
      continue;
    }
    // «3×(400 m, 300 m, 200 m), je 2 Min Trab»: hinter der Klammer genau so.
    const geklammert = !!x.angabe?.gruppeBis && x.wechsel.length > 0 && innen.some((t) => JE.test(t.klar)) && ![x, ...x.wechsel].some((w) => ("erholt" in w && w.erholt) || leicht(w.texte));
    if (!geklammert && (!runde || !innen.some((t) => ZWISCHEN.test(t.klar) || JE.test(t.klar)))) continue;
    if (!p?.mass || !zahlInnen) return "Pause zwischen den Teilen oder nach der Runde";
    x.pause = { ...p, jeder: innen.some((t) => NACH_JEDEM_TEIL.test(t.klar)) ? true : "vielleicht" };
  }
  if (!gelesen && bloecke.some((x) => !x.pause?.mass && !x.angabe?.ohnePause) && anteil(alles, false)) return "Pause im Verhältnis nicht zuzuordnen";
  return null;
}
