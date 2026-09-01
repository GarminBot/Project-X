// Welcher Weg eine Frage nimmt, entscheidet Code — nicht das Modell.
//
// ── WAS AUF DEM SPIEL STEHT ────────────────────────────────────────────────
// Die Weiche ist bewusst ASYMMETRISCH: eine Gesundheitsfrage darf NIE auf der
// freien Websuche landen (dort kommen Supplement-Shops als Beleg zurueck), und
// dafuer nimmt bestimmeArt lieber einen Fehlalarm in Kauf. Diese Asymmetrie
// ist richtig — aber sie ist nicht gratis.
//
// Gemessen am 01.09.2026 waren 4 von 12 realistischen Sachfragen falsch
// hochgestuft: "Wir reisen nach Livigno" und "Wo gut speisen in Davos?" ueber
// das "eisen" in der Wortmitte, "Impuls-Trainer" ueber "puls", "Welchen
// Schlafsack?" ueber "schlaf". Eine hochgestufte Frage laeuft ueber Europe PMC
// und danach ueber eine Websuche, die auf zehn Fachdomains begrenzt ist — ueber
// Schlafsaecke findet sie dort garantiert nichts, und der Athlet bekaeme
// "dazu gibt die Literatur wenig her" auf eine Ausruestungsfrage.
//
// ── DIE VERLOCKENDE, FALSCHE ABKUERZUNG ────────────────────────────────────
// Der zweite Testblock unten haelt fest, warum hier KEINE Wortgrenze steht.
// `\bschlaf` wuerde "Tiefschlaf" und "Nachtschlaf" verlieren, `\bpuls` gleich
// vier Puls-Komposita — gemessen 6 Verluste bei nur 4 geloesten Fehlalarmen.
// Ohne diesen Test sieht die Wortgrenze beim naechsten Lesen wie die saubere
// Loesung aus, und die Regression waere von aussen unsichtbar: der Coach
// wuerde eine Schlaffrage einfach frei im Web suchen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bestimmeArt, istGesundheitsnah } from "../lib/recherche.ts";

const wie = (f) => bestimmeArt(undefined, f, f);

test("Sachfragen bleiben Sachfragen — die belegten Fehlalarme", () => {
  const sach = [
    "Wir reisen am Samstag nach Livigno, was muss ich mitnehmen?",
    "Wo kann man in Davos gut speisen nach dem Rennen?",
    "Was kostet ein Impuls-Trainer fuer zuhause?",
    "Welchen Schlafsack brauche ich fuers Huettenlager?",
    "Mit der Eisenbahn nach Zermatt — wie lange dauert das?",
    "Wie sind die Preise beim Jungfrau Marathon?",
    "Kannst du mir das beweisen?",
  ];
  for (const f of sach) {
    assert.equal(wie(f), "sache", `"${f}" wurde faelschlich auf die Fachliteratur hochgestuft.`);
  }
});

test("REGRESSION: echte Gesundheitsfragen werden weiterhin hochgestuft", () => {
  // Das ist die Haelfte, die auf keinen Fall kippen darf. Eine dieser Fragen
  // auf der freien Websuche bringt Verkaufsseiten als Beleg.
  const wissenschaft = [
    "Wie viel Tiefschlaf ist bei Erwachsenen normal?",
    "Mein Nachtschlaf war kurz, was heisst das?",
    "Ruhepuls 46 — ist das gut?",
    "Mein Maximalpuls liegt bei 191",
    "Belastungspuls zu hoch in Zone 2?",
    "Trainingspuls fuer die Grundlage?",
    "Hilft Eisen bei Muedigkeit?",
    "Eisenmangel trotz Supplement?",
    "Wie viel Protein nach dem Krafttraining?",
    "Was bringt Kreatin?",
  ];
  for (const f of wissenschaft) {
    assert.equal(wie(f), "wissenschaft", `"${f}" wuerde auf der FREIEN Websuche landen — genau das darf nie passieren.`);
  }
});

test("die Komposita-Faehigkeit bleibt erhalten — deshalb keine Wortgrenze", () => {
  // Der eigentliche Grund fuer den Teilstring-Vergleich. Faellt das hier um,
  // ist die Weiche fuer deutsche Zusammensetzungen blind.
  for (const wort of ["Schlafqualitaet", "Eisenmangel", "Muskelkater", "Herzfrequenzvariabilitaet"]) {
    assert.ok(istGesundheitsnah(wort), `${wort} wird nicht mehr als gesundheitsnah erkannt.`);
  }
});

test("gemischte Frage: ein echter Treffer ueberlebt neben einem harmlosen Wort", () => {
  // Wichtig, weil die Ausschlussliste TEXT entfernt. Bleibt daneben ein echter
  // Gesundheitsbegriff stehen, muss er weiterhin gewinnen — im Zweifel der
  // sichere Weg.
  assert.equal(wie("Wir reisen nach Livigno, wie wirkt die Hoehe auf meinen Schlaf?"), "wissenschaft");
  assert.equal(wie("Eisenwert pruefen lassen vor der Reise?"), "wissenschaft");
});

test("der Vorschlag des Modells kann nur HOCHstufen, nie herunter", () => {
  // Die Sicherheitsregel der Weiche: sonst koennte das Modell die Positivliste
  // umgehen, indem es "sache" waehlt.
  assert.equal(bestimmeArt("sache", "Hilft Kreatin beim Sprint?", "kreatin sprint"), "wissenschaft");
  assert.equal(bestimmeArt("wissenschaft", "Wo gut speisen in Davos?", "restaurant davos"), "wissenschaft");
});

test("Leereingaben stuerzen nicht ab", () => {
  assert.equal(wie(""), "sache");
  assert.equal(istGesundheitsnah(""), false);
});
