// Das Widget (widgets/SniixxWidget.tsx) in der Widget-Laufzeit von
// expo-widgets, nachgebaut in Node (tests/widgetLaufzeit.mjs).
//
// Ein Fehler im Widget zeigt sich sonst erst auf dem Telefon, nach einem
// EAS-Build (15 im Monat, je 20-90 Minuten) — und dann als rote Fehlerbox im
// Widget. Der haeufigste: die Funktion greift auf etwas ausserhalb von sich
// zu ("Can't find variable"), denn zur Laufzeit gibt es nur sie selbst.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

process.env.TZ = "Europe/Zurich";

const { laufzeit, knoten, texte } = await import("./widgetLaufzeit.mjs");
const { zeitleiste, widgetAntwortAus, hinweisProps, HINWEIS_NICHT_GEKOPPELT } = await import("../src/widgetDaten.ts");
const { HELL, DUNKEL } = await import("../src/farben.ts");

const lz = laufzeit();

const ANTWORT = widgetAntwortAus({
  ok: true,
  format: "w1",
  heute: "2026-12-16",
  erzeugtAm: "2026-12-16T06:14:00.000Z",
  tage: ["Mi", "Do", "Fr", "Sa", "So", "Mo", "Di"].map((tag, i) => ({
    datum: `2026-12-${16 + i}`,
    tag,
    einheiten:
      i === 0
        ? [
            { zeit: "morgens um 06:30", titel: "Intervalle 5x4 Min", kennzahlen: "60 Min", ausgang: "erledigt", termine: ["Mit Lea (um 06:30)"], typ: "hit", sport: "running" },
            { zeit: "abends", titel: "Rumpfkraft", kennzahlen: "30 Min", ausgang: null, termine: [], typ: "kraft", sport: "strength" },
          ]
        : i === 2
          ? []
          : [{ zeit: "", titel: `Grundlage ${i}`, kennzahlen: "45 Min, Grundlage", ausgang: null, termine: [], typ: "z1z2", sport: "cycling" }],
  })),
  rennen: { name: "Silvesterlauf Zürich", datum: "2026-12-31", prio: "B", sport: "run" },
});
const PROPS = zeitleiste(ANTWORT, new Date("2026-12-16T09:00:00+01:00"))[0].props;

const FAMILIEN = ["systemSmall", "systemMedium", "systemLarge"];
const SCHEMEN = ["light", "dark"];

function env(widgetFamily, colorScheme = "light", ansicht) {
  return { widgetFamily, colorScheme, configuration: ansicht ? { ansicht } : {} };
}

test("jede Groesse, hell und dunkel, jede Seite: zeichnet ohne Fehler", () => {
  for (const f of FAMILIEN)
    for (const s of SCHEMEN)
      for (const seite of [0, 1, 2]) {
        const baum = lz.render({ ...PROPS, seite }, env(f, s));
        assert.equal(baum.type, "VStackView", `${f}/${s}/${seite}`);
        assert.ok(!knoten(baum).some((n) => n.type === "RedBoxView"), `${f}/${s}/${seite}: Fehlerbox`);
      }
});

test("Seite Heute: Titel, Zeile, Rueckmeldung; das kleine Widget zeigt eine Einheit", () => {
  const mittel = texte(lz.render(PROPS, env("systemMedium")));
  assert.ok(mittel.includes("Heute · Mi 16.12."));
  assert.ok(mittel.includes("Intervalle 5x4 Min"));
  assert.ok(mittel.includes("morgens um 06:30 · 60 Min"));
  assert.ok(mittel.includes("✓ erledigt"));
  assert.ok(mittel.includes("Rumpfkraft"));
  assert.ok(mittel.includes("Mit Lea (um 06:30)"));
  assert.ok(mittel.includes("Stand 07:14"));
  const klein = texte(lz.render(PROPS, env("systemSmall")));
  assert.ok(klein.includes("Intervalle 5x4 Min"));
  assert.ok(!klein.includes("Rumpfkraft"));
  assert.ok(klein.includes("+ 1 weitere"));
});

test("Seite Naechste Tage: je Tag eine Zeile, ein leerer Tag sagt es", () => {
  const t = texte(lz.render({ ...PROPS, seite: 1 }, env("systemMedium")));
  assert.ok(t.includes("Do 17.12."));
  assert.ok(t.includes("Grundlage 1"));
  assert.ok(t.includes("nichts geplant"));
  const gross = texte(lz.render({ ...PROPS, seite: 1 }, env("systemLarge")));
  assert.ok(gross.includes("Mo 21.12."), "das grosse Widget zeigt fuenf Tage");
  assert.ok(gross.includes("45 Min, Grundlage"));
});

test("Seite Wettkampf: Countdown, Name, Datum mit Prioritaet", () => {
  const t = texte(lz.render({ ...PROPS, seite: 2 }, env("systemMedium")));
  assert.ok(t.includes("15"));
  assert.ok(t.includes("Tage"));
  assert.ok(t.includes("Silvesterlauf Zürich"));
  assert.ok(t.includes("Do 31.12. · Prio B"));
  const ohne = texte(lz.render({ ...PROPS, seite: 2, rennen: null }, env("systemSmall")));
  assert.ok(ohne.includes("Kein Wettkampf geplant"));
  const morgen = texte(lz.render({ ...PROPS, seite: 2, rennen: { ...PROPS.rennen, tageBis: 1, wann: "morgen" } }, env("systemMedium")));
  assert.ok(morgen.includes("Morgen") && !morgen.includes("Tage"));
});

test("Umschalten: jeder Reiter setzt seine Seite, der aktive ist gefuellt", () => {
  for (const f of FAMILIEN) {
    assert.deepEqual(lz.druecke(PROPS, env(f), "seite-0"), { seite: 0 });
    assert.deepEqual(lz.druecke(PROPS, env(f), "seite-1"), { seite: 1 });
    assert.deepEqual(lz.druecke(PROPS, env(f), "seite-2"), { seite: 2 });
    assert.equal(lz.druecke(PROPS, env(f), "gibt-es-nicht"), undefined);
  }
  const knoepfe = knoten(lz.render({ ...PROPS, seite: 1 }, env("systemMedium"))).filter((n) => n.type === "Button");
  assert.deepEqual(knoepfe.map((k) => k.props.target), ["seite-0", "seite-1", "seite-2"]);
  const gefuellt = knoepfe.map((k) => k.props.modifiers.some((m) => m.$type === "background"));
  assert.deepEqual(gefuellt, [false, true, false]);
  // Gefuellt heisst Signalrot mit weisser Schrift (Design: Weiss nur auf der Flaeche).
  const aktiv = knoepfe[1];
  assert.equal(aktiv.props.modifiers.find((m) => m.$type === "background").style.color, HELL.flaeche);
  assert.equal(aktiv.props.children.props.modifiers.find((m) => m.$type === "foregroundStyle").style.color, "#ffffff");
});

test("feste Ansicht (zum Stapeln): keine Reiter, die gewaehlte Seite, egal was in den Props steht", () => {
  for (const [ansicht, erwartet] of [
    ["heute", "Intervalle 5x4 Min"],
    ["tage", "Grundlage 1"],
    ["rennen", "Silvesterlauf Zürich"],
  ]) {
    const baum = lz.render({ ...PROPS, seite: ansicht === "heute" ? 2 : 0 }, env("systemMedium", "light", ansicht));
    assert.equal(knoten(baum).filter((n) => n.type === "Button").length, 0, ansicht);
    assert.ok(texte(baum).includes(erwartet), ansicht);
  }
  // "wechseln" und keine Angabe (iOS 16 kennt keine Einstellungen) zeigen Reiter.
  for (const ansicht of ["wechseln", undefined]) {
    assert.equal(knoten(lz.render(PROPS, env("systemMedium", "light", ansicht))).filter((n) => n.type === "Button").length, 3);
  }
});

test("ohne Plan: Hinweis statt Plan — auch fuer leere Props (Platzhalter vor dem ersten Laden)", () => {
  const h = texte(lz.render(hinweisProps(HINWEIS_NICHT_GEKOPPELT), env("systemSmall")));
  assert.ok(h.includes(HINWEIS_NICHT_GEKOPPELT));
  const leer = texte(lz.render({}, env("systemMedium")));
  assert.ok(leer.some((t) => t.includes("Öffne Sniixx Sync")));
});

test("dunkel: die Farben aus src/farben.ts, hell ebenso", () => {
  const farben = (s) =>
    new Set(
      knoten(lz.render(PROPS, env("systemMedium", s)))
        .flatMap((n) => n.props.modifiers ?? [])
        .map((m) => m.style?.color)
        .filter(Boolean),
    );
  const dunkel = farben("dark");
  assert.ok(dunkel.has(DUNKEL.text) && dunkel.has(DUNKEL.leise) && dunkel.has(DUNKEL.bg) && dunkel.has(DUNKEL.brand));
  assert.ok(!dunkel.has(HELL.text), "dunkel steht helle Schrift");
});

test("jede Farbe im Widget ist eine aus src/farben.ts (oder Weiss auf der Flaeche)", () => {
  // Das Widget kann farben.ts nicht importieren (Laufzeit ohne Module) — also
  // stehen die Werte dort noch einmal. web/tests/marke.test.mjs haelt
  // farben.ts gleich mit den Tokens der App; dieser Test das Widget mit farben.ts.
  const quelle = readFileSync(new URL("../widgets/SniixxWidget.tsx", import.meta.url), "utf8");
  const erlaubt = new Set([...Object.values(HELL), ...Object.values(DUNKEL), "#ffffff"]);
  const im = [...quelle.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((m) => m[0].toLowerCase());
  assert.ok(im.length >= 8, "keine Farben gefunden — prueft dieser Test noch etwas?");
  for (const f of im) assert.ok(erlaubt.has(f), `${f} ist keine Farbe aus src/farben.ts`);
});

test("der Name in createWidget ist der in app.config.ts", () => {
  // Gelesen statt importiert: die Datei laedt expo-widgets, und das braucht das native Modul.
  const quelle = readFileSync(new URL("../widgets/SniixxWidget.tsx", import.meta.url), "utf8");
  const name = quelle.match(/export const WIDGET_NAME = "([A-Za-z]+)";/)?.[1];
  assert.ok(name, "WIDGET_NAME nicht gefunden");
  assert.match(quelle, /createWidget<WidgetProps, WidgetKonfig>\(WIDGET_NAME, SniixxWidget\)/);
  const cfg = readFileSync(new URL("../app.config.ts", import.meta.url), "utf8");
  assert.match(cfg, new RegExp(`name: "${name}",`));
  assert.match(cfg, /"expo-widgets",/);
  // Die Werte der Einstellung "Ansicht" sind die, die das Widget kennt.
  for (const v of ["wechseln", "heute", "tage", "rennen"]) assert.match(cfg, new RegExp(`value: "${v}"`));
});

test("die Konfiguration, wie EAS sie baut: App-Gruppe ja, Push nein, HealthKit bleibt", async () => {
  // `expo config --type introspect` laesst die Plugins laufen, wie prebuild es tut.
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(process.execPath, ["node_modules/expo/bin/cli", "config", "--type", "introspect", "--json"], {
    cwd: new URL("..", import.meta.url),
    encoding: "utf8",
    env: { ...process.env, EXPO_NO_TELEMETRY: "1" },
  });
  assert.equal(r.status, 0, r.stderr);
  const c = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
  const e = c.ios.entitlements;
  assert.deepEqual(e["com.apple.security.application-groups"], ["group.com.sniixx.sync"]);
  assert.equal(e["com.apple.developer.healthkit"], true);
  assert.equal(e["com.apple.developer.healthkit.background-delivery"], true);
  // expo-widgets setzt es immer; plugins/withOhnePush.js nimmt es wieder weg.
  assert.equal("aps-environment" in e, false, "Push-Entitlement ohne Push");
  // EAS braucht die Erweiterung, um ihr Profil anzulegen.
  assert.deepEqual(c.extra.eas.build.experimental.ios.appExtensions, [
    { targetName: "ExpoWidgetsTarget", bundleIdentifier: "com.sniixx.sync.widget", entitlements: { "com.apple.security.application-groups": ["group.com.sniixx.sync"] } },
  ]);
  // Die Info.plist-Eintraege (ExpoWidgetsAppGroupIdentifier) zeigt introspect
  // nicht; ein Prebuild am 16.12.2026 hatte sie (README, "Widget").
});
