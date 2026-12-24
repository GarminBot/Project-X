// Welche Koerperstelle meint ein Text (lib/koerperRegion.ts)? Der Ort einer Beschwerde, und seit dem
// 24.12.2026 ganze Nachrichten (lib/engines/frageTor.ts, lib/engines/hinweise.ts). Rein, ohne Datenbank.
import { test } from "node:test";
import assert from "node:assert/strict";
import { gleicheStelle, istBeinOrt, koerperStellen } from "../lib/koerperRegion.ts";

const stellen = (t) => [...koerperStellen(t)].sort();

test("Woerter, die nur so klingen, sind keine Koerperstelle", () => {
  for (const t of [
    "Dein Trainingshintergrund hilft dir hier.",
    "Nach dem Bankdrücken kommt das Rudern.",
    "Der Brustgurt misst genauer als die Uhr.",
    "Geh heute zu Fuss zur Arbeit.",
    "Leg das Handy weg.",
    "Du leistest viel.",
    "Zieh Handschuhe an.",
    "Bergauf in Trippelschritten.",
    "Das ist glutenfrei.",
    "Hör auf dein Bauchgefühl.",
    "Fussball am Mittwoch.",
    "Mach den Gripper dreimal.",
  ]) assert.deepEqual(stellen(t), [], t);
  assert.deepEqual(stellen("Knacken im Knie"), ["knie"]);
});

test("Die Stellen selbst werden weiter erkannt, im Ort und im Satz", () => {
  for (const [t, erwartet] of [
    ["linke Fussinnenseite", ["fuss"]],
    ["Mein Fuss zwickt", ["fuss"]],
    ["Fussballen rechts", ["fuss"]],
    ["Shin splints", ["schienbein"]],
    ["Unterer Rücken", ["ruecken"]],
    ["Rückenschmerzen seit gestern", ["ruecken"]],
    ["Leiste rechts", ["leiste"]],
    ["Leistengegend", ["leiste"]],
    ["beide Leisten", ["leiste"]],
    ["Glutes", ["gesaess"]],
    ["steifer Nacken", ["nacken"]],
    ["Handgelenk", ["hand"]],
    ["Rippe links", ["brust"]],
    ["Druck auf der Brust", ["brust"]],
    ["Bauchkrämpfe", ["bauch"]],
    ["Unterschenkel", ["schienbein", "wade"]],
  ]) assert.deepEqual(stellen(t), erwartet, t);
  assert.equal(istBeinOrt("Leiste rechts"), true);
  assert.equal(gleicheStelle("Unterer Rücken", "Unterschenkel"), false);
  assert.equal(gleicheStelle("linke Wade", "Muskel"), null, "keine bekannte Stelle");
});
