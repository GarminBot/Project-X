// Der externe Cron-Dienst meldete Timeouts — und haette den Job bald ganz
// abgeschaltet.
//
// cron-job.org bricht nach 30 SEKUNDEN ab und wertet das als Fehlschlag; nach
// 25 Fehlschlaegen in Folge DEAKTIVIERT es den Job. Unsere Cron-Routen sind
// auf bis zu 57 Sekunden ausgelegt — bei 10-Minuten-Takt waeren das gut vier
// Stunden bis zum Totalausfall des Hintergrund-Takts.
//
// Die Arbeit lief dabei schon vorher durch: Vercel fuehrt die Invocation nach
// einem Verbindungsabbruch weiter aus. An echten Produktionsdaten belegt — die
// Sync-Zeitstempel waren frisch (8-18 Min alt), waehrend der Dienst Timeouts
// meldete. Es fehlte allein die rechtzeitige ANTWORT.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// next/server wird im Testlauf ersetzt (tests/hook.mjs) — after() ist dort ein
// Stub, der den Rueckruf NICHT ausfuehrt. Genau das passt: geprueft wird, dass
// die Antwort ohne die Arbeit zurueckkommt.
const { sofortAnnehmen } = await import("../lib/cronAntwort.ts");

const anfrage = (query = "") => new Request(`https://beispiel.invalid/api/cron/activity-check${query}`);

test("die Antwort kommt sofort, nicht nach der Arbeit", async (t) => {
  let gelaufen = false;
  // ARBEIT UND GRENZE WEIT AUSEINANDER. Vorher waren es 300 ms Arbeit gegen
  // eine 150-ms-Grenze — unter Last (der Testlauf faehrt Dateien parallel, und
  // die Datenbanktests belegen den Eventloop) rutschte die reine Rueckgabe auf
  // ueber 270 ms und der Test kippte, ohne dass sich am Verhalten etwas
  // geaendert haette. Ein Test, der bei jedem zweiten Lauf rot ist, sagt
  // nichts mehr. Die Aussage bleibt dieselbe: die Antwort haengt NICHT an der
  // Dauer der Arbeit — nur der Abstand ist jetzt gross genug, dass
  // Systemlast ihn nicht schliessen kann.
  const ARBEIT_MS = 3000;
  const langsam = async () => {
    await new Promise((r) => setTimeout(r, ARBEIT_MS));
    gelaufen = true;
    return { checked: 4 };
  };

  const t0 = Date.now();
  const res = await sofortAnnehmen(anfrage(), { name: "activity-check" }, langsam);
  const dauer = Date.now() - t0;

  await t.test("in Millisekunden, nicht Sekunden", () => {
    // 30 s sind die Grenze des Dienstes. Was hier zaehlt: die Antwort haengt
    // NICHT an der Dauer der Arbeit — sie kommt um ein Vielfaches frueher.
    assert.ok(
      dauer < ARBEIT_MS / 3,
      `${dauer} ms bei ${ARBEIT_MS} ms Arbeit — die Antwort wartet auf die Arbeit`,
    );
  });

  await t.test("und die Arbeit lief dafuer noch gar nicht", () => {
    assert.equal(gelaufen, false, "die Arbeit lief synchron mit");
  });

  // Der Body laesst sich nur EINMAL lesen — deshalb hier, nicht je Teiltest.
  const koerper = await res.json();

  await t.test("HTTP 200, damit der Dienst es nicht als Fehlschlag zaehlt", () => {
    assert.equal(res.status, 200);
    assert.equal(koerper.ok, true);
    assert.equal(koerper.angenommen, "activity-check");
  });

  await t.test("mit einem Hinweis, wie man das Ergebnis doch sieht", () => {
    // Sonst sieht es aus, als wuerde nichts passieren.
    assert.match(koerper.hinweis, /warten=1/);
  });
});

test("mit warten=1 laeuft es synchron — fuer den Aufruf von Hand", async (t) => {
  let gelaufen = false;
  const arbeit = async () => {
    gelaufen = true;
    return { ok: true, checked: 4, deferred: 1, errors: [] };
  };

  const res = await sofortAnnehmen(anfrage("?warten=1"), { name: "activity-check" }, arbeit);

  await t.test("die Arbeit ist gelaufen", () => assert.equal(gelaufen, true));

  await t.test("und die Zahlen stehen in der Antwort", async () => {
    // Der Antwortkoerper war ohnehin nur fuer Menschen da — der Cron-Dienst
    // wirft ihn weg. Wer von Hand aufruft, soll ihn weiterhin bekommen.
    const j = await res.json();
    assert.equal(j.checked, 4);
    assert.equal(j.deferred, 1);
    assert.deepEqual(j.errors, []);
  });
});

test("ein Fehler im Hintergrund wird geloggt, nicht verschluckt", async (t) => {
  // Die Antwort ist laengst raus — es gibt keinen Aufrufer mehr, der einen
  // Wurf sehen koennte. Ohne Log waere er vollstaendig unsichtbar.
  const s = readFileSync(new URL("../lib/cronAntwort.ts", import.meta.url), "utf8");
  const i = s.indexOf("after(async () =>");
  assert.ok(i > 0);
  const rumpf = s.slice(i, i + 1200);

  await t.test("try/catch um die Arbeit", () => {
    assert.match(rumpf, /try \{/);
    assert.match(rumpf, /catch \(err\)/);
  });

  await t.test("Erfolg UND Fehlschlag landen im Log, mit Dauer", () => {
    assert.match(rumpf, /console\.log\(`\[cron\] \$\{name\} fertig in \$\{Date\.now\(\) - t0\} ms/);
    assert.match(rumpf, /console\.error\(`\[cron\] \$\{name\} gescheitert nach/);
  });
});

test("alle vier Cron-Routen antworten sofort", async (t) => {
  for (const f of ["activity-check", "morning-briefing", "nutrition-check", "plan-review"]) {
    const s = readFileSync(new URL(`../app/api/cron/${f}/route.ts`, import.meta.url), "utf8");

    await t.test(`${f} nutzt sofortAnnehmen`, () => {
      assert.match(s, /sofortAnnehmen\(req, \{ name: "/, `${f} antwortet noch synchron`);
    });

    await t.test(`${f} prueft die Berechtigung VORHER`, () => {
      // Sonst wuerde ein unautorisierter Aufruf Arbeit ausloesen und ein
      // freundliches 200 bekommen.
      const g = s.indexOf("export async function GET");
      const rumpf = s.slice(g, g + 900);
      assert.ok(
        rumpf.indexOf("isAuthorizedCronCall") < rumpf.indexOf("sofortAnnehmen"),
        `${f}: die Auth-Pruefung steht hinter der Annahme`,
      );
      assert.match(rumpf, /status: 401/);
    });

    await t.test(`${f} liefert ein Objekt, keine Response`, () => {
      // Sonst verpackt sofortAnnehmen eine Response in JSON — dann steht in
      // warten=1 nur "{}" und im Log ebenso.
      const g = s.indexOf("async function lauf");
      assert.ok(g > 0, `${f}: keine lauf-Funktion`);
      assert.equal(
        /return Response\.json\(\{/.test(s.slice(g)),
        false,
        `${f}: lauf() gibt eine Response zurueck statt der Zahlen`,
      );
    });
  }
});
