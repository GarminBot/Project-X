// Runclubs sind vorerst nur fuer den Betreiber sichtbar (23.09.2026) — wie
// /admin. Der Schalter liegt an EINER Stelle; dieser Waechter haelt fest, dass
// Menue, Seiten und Beitritt ihn auch benutzen. Faellt der Schalter spaeter,
// bleibt der Test gruen (darfRunclubsSehen liefert dann fuer alle true).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RUNCLUBS_NUR_ADMIN, darfRunclubsSehen } from "../lib/runclubSichtbarkeit.ts";

const lies = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("der Schalter entscheidet, nicht die Rolle allein", () => {
  assert.equal(darfRunclubsSehen(true), true, "der Betreiber sieht sie immer");
  assert.equal(darfRunclubsSehen(false), !RUNCLUBS_NUR_ADMIN, "alle anderen nur, wenn der Schalter offen ist");
});

test("Menue, Seiten und Beitritt fragen den Schalter", async (t) => {
  await t.test("Navigation", () => {
    // Seit dem 02.12.2026 kein Menue mehr: Runclubs ist eine Kachel oben auf
    // /profil (components/profil/MehrKacheln.tsx), nicht Teil der Leiste.
    const kacheln = lies("../components/profil/MehrKacheln.tsx");
    assert.match(kacheln, /darfRunclubsSehen\(admin\) \? \[\{ href: "\/runclubs"/, "die Kachel haengt am Schalter");
    assert.match(kacheln, /\.\.\.UNTER_PROFIL,/, "die Kacheln zeichnen eine eigene Liste statt lib/appMenue.ts");
    assert.doesNotMatch(lies("../lib/appMenue.ts"), /href: "\/runclubs"/, "kein fester Eintrag in der Navigation (lib/appMenue.ts)");
    assert.doesNotMatch(lies("../components/Nav.tsx"), /\/runclubs/, "die Leiste fuehrt an der Liste vorbei auf /runclubs");
  });
  await t.test("die zwei Seiten antworten mit 404", () => {
    for (const p of ["../app/runclubs/page.tsx", "../app/runclubs/[id]/page.tsx"]) {
      const q = lies(p);
      assert.match(q, /if \(!darfRunclubsSehen\(await istAdmin\(\)\)\) notFound\(\);/, `${p}: Sichtbarkeits-Pruefung fehlt`);
    }
  });
  await t.test("der Beitritt ebenfalls — eine Server Action laeuft nicht durch die Seite", () => {
    const a = lies("../lib/partnerActions.ts");
    assert.match(a, /export async function tritteRunclubBeiAction[\s\S]*?darfRunclubsSehen\(await istAdmin\(\)\)/);
  });
  await t.test("/freunde verweist nur fuer Berechtigte darauf", () => {
    assert.match(lies("../app/freunde/page.tsx"), /darfRunclubsSehen\(admin\) &&/);
  });
});
