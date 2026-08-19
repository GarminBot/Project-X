// Erkennung einer MX-Einheit (R-44 / R-49).
//
// Daran haengt, ob die Belastung ueber RPE x Dauer gerechnet wird (Abschnitt
// 9.3: bei Motocross ist die Herzfrequenz durch isometrische Haltearbeit,
// Adrenalin und Hitzestau verzerrt) — und ob die MX-Wochenstruktur (16.4)
// ueberhaupt greift.
//
// Die Muster kannten "moto", nicht "mo". Garmin liefert aber genau die kurze
// Form: die Motos des einzigen MX-Athleten der Installation heissen durchweg
// "<Ortsname> Mo". Damit lief R-44/R-49 fuer ihn ins Leere.
//
// Die Testfaelle unten sind ECHTE Titel aus der Produktions-Datenbank, keine
// erfundenen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { istMxEinheit, istMxRennen } from "../lib/mx.ts";

test("MX-Erkennung", async (t) => {
  await t.test("die echten Garmin-Titel werden erkannt", () => {
    // Alle 46 type="other"-Einheiten in Produktion folgen diesem Muster.
    for (const titel of [
      "Balm bei Günsberg Mo",
      "Rixheim Mo",
      "Bartenheim Mo",
      "Riggisberg Mo",
      "La Chaux Mo",
      "Covo Mo",
      "Bullet Mo",
      "Schweyen Mo",
      "Wattenwil Mo",
      "Blotzheim Mo",
      "Beggingen Mo",
    ]) {
      assert.ok(istMxEinheit("other", titel), titel);
    }
  });

  await t.test("die langen Schreibweisen weiterhin auch (Regression)", () => {
    for (const s of ["Motocross", "MX Training", "Supercross", "Enduro", "Fahrtechnik", "Moto 1", "2 Motos"]) {
      assert.ok(istMxEinheit(s), s);
    }
  });

  await t.test("MONTAG wird NICHT als Motocross gelesen", () => {
    // Der Grund, warum die Regel drei Bedingungen zugleich hat: "Mo" ist auch
    // die deutsche Kurzform fuer Montag.
    for (const s of [
      "Longrun Mo",
      "Lockerer Lauf am Mo",
      "Rad Mo",
      "Krafttraining Mo",
      "Schwimmen Mo",
      "Mo: Ruhetag",
      "Mo Dienstag Mittwoch",
    ]) {
      assert.equal(istMxEinheit(s), false, s);
    }
  });

  await t.test("ein Ortsname allein reicht nicht", () => {
    for (const s of ["Künten Radfahren", "Afternoon Workout", "Morning Run", "Fahrt am Nachmittag"]) {
      assert.equal(istMxEinheit("cycling", s), false, s);
    }
  });

  await t.test("das Wort muss am Ende und allein stehen", () => {
    assert.equal(istMxEinheit("other", "Mont Blanc Tour"), false, "Mont ist nicht Mo");
    assert.equal(istMxEinheit("other", "Modena Rundfahrt"), false, "Modena ist nicht Mo");
    assert.equal(istMxEinheit("other", "Mo Training Abend"), false, "Mo mittendrin zaehlt nicht");
  });

  await t.test("ein Rennen wird als Rennen erkannt, ein Training nicht", () => {
    assert.ok(istMxRennen("other", "Rixheim Mo Rennen"));
    assert.ok(istMxRennen("Motocross", "Schweizer Meisterschaft"));
    assert.equal(istMxRennen("other", "Rixheim Mo"), false, "ein normales Moto ist kein Rennen");
    // Kein Rennen ohne MX — sonst wuerde ein Volkslauf zum MX-Rennen.
    assert.equal(istMxRennen("Laufen", "Stadtlauf Rennen"), false);
  });

  await t.test("leere und unsinnige Eingaben ergeben false", () => {
    assert.equal(istMxEinheit(""), false);
    assert.equal(istMxEinheit("", null), false);
    assert.equal(istMxEinheit("   "), false);
  });
});
