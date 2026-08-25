// Die Planpflege zahlte den teuren Vorlauf, um ihn danach zu verwerfen.
//
// Der Schleifenkoerper macht sechs Datenbankabfragen (Profil, aktiver Plan,
// Ueberlastung, 60 Aktivitaeten, Soll-Ist, Wettkaempfe), nur damit
// planRefreshNeed entscheiden kann. Erst DANACH stellte die Tagesreservierung
// fest, dass heute schon gerollt wurde.
//
// Der Cron laeuft dreimal taeglich (plan-review, -2, -3). Fuer die beiden
// spaeteren Ticks ist "heute schon gerollt" der Normalfall — sie zahlten den
// Vorlauf also fuer praktisch jeden Athleten umsonst.
//
// Geprueft wird hier die REIHENFOLGE im Quelltext, nicht ein Ablauf: die
// Route braucht Cron-Auth, eine Athletenliste und einen Modellaufruf. Was den
// Fehler ausmacht, ist aber genau die Reihenfolge — und die ist lesbar.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const QUELLE = readFileSync(new URL("../app/api/cron/plan-review/route.ts", import.meta.url), "utf8");
const idx = (s) => QUELLE.indexOf(s);

test("die billige Absage steht vor dem teuren Vorlauf", async (t) => {
  const frueh = idx("frueheRollReservierung = nurRollen");
  const profil = idx("const profile = await getAthleteProfile(userId);");
  // Ohne die Zahl: sie ist seit Phase 5 LAST_ZEILEN wie ueberall sonst, und
  // dieser Test prueft die REIHENFOLGE der Ladeoperationen, nicht die Tiefe.
  const aktivitaeten = idx("await getActivities(userId,");
  const rennen = idx("const races = await getRaces(userId);");

  await t.test("alle Stellen sind noch da", () => {
    for (const [name, i] of Object.entries({ frueh, profil, aktivitaeten, rennen })) {
      assert.ok(i > 0, `${name} nicht gefunden — der Test prueft etwas anderes als gedacht`);
    }
  });

  await t.test("die Reservierung kommt zuerst", () => {
    assert.ok(frueh < profil, "Profil wird vor der Reservierung geladen");
    assert.ok(frueh < aktivitaeten, "Aktivitaeten werden vor der Reservierung geladen");
    assert.ok(frueh < rennen, "Wettkaempfe werden vor der Reservierung geladen");
  });

  await t.test("aber nur, wenn ohnehin nur noch gerollt werden kann", () => {
    // Ist der Neuaufbau-Platz noch frei, braucht planRefreshNeed die Daten —
    // dann waere ein frueher Ausstieg falsch, nicht sparsam.
    assert.match(QUELLE, /const nurRollen = neuaufbauVersuche >= MAX_REGENERATIONS_PER_RUN;/);
    assert.match(QUELLE, /nurRollen \? await claimNotification/);
  });

  await t.test("und checked zaehlt den Athleten trotzdem", () => {
    // checked ist der Nenner der Totalausfall-Meldung. Wer hier billig
    // aussteigt, muss gezaehlt bleiben, sonst kippt die Meldeschwelle.
    assert.ok(idx("checked++;") < frueh, "checked++ steht hinter dem fruehen Ausstieg");
  });
});

test("die frueh geholte Reservierung wird nicht doppelt geholt", async (t) => {
  await t.test("der spaetere Aufruf prueft sie zuerst", () => {
    // Ein zweiter claimNotification wuerde die eigene Reservierung nicht
    // erneut bekommen (sie ist keine 10 Minuten alt) — der Athlet fiele als
    // "heute bereits gerollt" heraus, obwohl WIR den Platz halten.
    assert.match(QUELLE, /!frueheRollReservierung && !\(await claimNotification\(userId, "plan-roll"/);
  });

  await t.test("und bei einem Fehler wird sie zurueckgegeben", () => {
    // Sie verfaellt zwar nach 10 Minuten von selbst, aber die Ticks liegen
    // acht Stunden auseinander — ohne Freigabe waere der Rollvorgang dieses
    // Tages an einem Fehler verloren, der mit dem Rollen nichts zu tun hat.
    const c = idx("} catch (err) {");
    assert.ok(c > 0);
    assert.match(QUELLE.slice(c, c + 900), /if \(frueheRollReservierung\)/);
    assert.match(QUELLE.slice(c, c + 900), /releaseNotification\(userId, "plan-roll"/);
  });

  await t.test("sie ist ausserhalb des try sichtbar", () => {
    // Sonst waere sie im catch nicht lesbar — und der Compiler saehe es,
    // aber der Fix waere leicht falsch nachgezogen.
    assert.match(QUELLE, /let frueheRollReservierung = false;\s*\n\s*try \{/);
  });
});
