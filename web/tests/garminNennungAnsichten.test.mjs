// Waechter: Wo Werte aus Garmin-Geraeten stehen, steht die Quelle mit dem Geraet
// dabei — beim Titel, offen, in jeder Ansicht, jedem Bild und jedem Export.
// Regeln und Wortlaut: lib/garminNennung.ts. Was der Wortlaut sagt, prueft
// tests/garminNennung.test.mjs; hier geht es darum, WO er steht.
//
// ── WAS GEPRUEFT WIRD ─────────────────────────────────────────────────────
// Der Quelltext, gelesen mit dem TypeScript-Parser, nicht mit Suchmustern:
//   1. Jeder <Abschnitt> hat eine `nennung` oder steht hier mit Grund.
//   2. Jede Seite, die Einheiten, Gesundheits- oder Ernaehrungswerte laedt,
//      nennt die Quelle ueber lib/garminNennung.ts.
//   3. Keine Einheit zeigt ihre Quelle nackt (`a.source`): dort steht "Garmin",
//      das Geraet fehlte.
//   4. Jede Nennung folgt unmittelbar auf ihren Titel und liegt nirgends, wo man
//      sie erst aufklappen, antippen oder erraten muss.
//   5. Die Bausteine zeichnen, was sie bekommen, und bekommen es auch.
//   6. Bilder und Downloads.
// Und an fertigem HTML: mit Garmin steht es da, ohne Garmin steht nirgends
// "Garmin".
//
// AUSNAHMEN STEHEN UNTEN MIT GRUND — und nur, solange sie noetig sind: gibt es
// den Abschnitt nicht mehr oder nennt er die Quelle inzwischen selbst, wird der
// Test rot, damit die Liste nicht zur Hintertuer wird.
//
// ROT? Ein neuer Abschnitt mit Messwerten bekommt eine `nennung`. Zeigt er
// keine, kommt er mit Grund in die Liste. Admin-Seiten sind aussen vor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ts from "typescript";

const WEB = new URL("../", import.meta.url);
const gelesen = new Map();
const lies = (p) => gelesen.get(p) ?? gelesen.set(p, readFileSync(new URL(p, WEB), "utf8")).get(p);
const unter = (ordner, endung) =>
  readdirSync(new URL(ordner, WEB), { recursive: true })
    .map((p) => `${ordner}/${String(p).replaceAll("\\", "/")}`)
    .filter((p) => p.endsWith(endung));
const ANSICHTEN = [...unter("app", ".tsx"), ...unter("components", ".tsx")].filter((p) => !/^(app|components)\/admin\//.test(p));
/** Nur Dateien, in denen das Wort vorkommt — der Rest wird gar nicht erst zerlegt. */
const mitWort = (wort, dateien = ANSICHTEN) => dateien.filter((p) => lies(p).includes(wort));

// ── Der Quelltext als Baum ──────────────────────────────────────────────────

const zerlegt = new Map();
function baum(text) {
  if (!zerlegt.has(text)) zerlegt.set(text, ts.createSourceFile("x.tsx", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return zerlegt.get(text);
}

function alle(knoten, passt, raus = []) {
  if (passt(knoten)) raus.push(knoten);
  ts.forEachChild(knoten, (k) => {
    alle(k, passt, raus);
  });
  return raus;
}

const istTag = (n) => ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n);
const tags = (knoten, name) => alle(knoten, (n) => istTag(n) && n.tagName.getText() === name);

/** Der Quelltext eines Attributs — null, wenn es fehlt oder fest leer ist. */
function attribut(tag, name) {
  const a = tag.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText() === name);
  if (!a) return null;
  const wert = a.initializer ? a.initializer.getText() : "true";
  return /^(\{\s*(null|undefined|"")\s*\}|"")$/.test(wert) ? null : wert;
}

function vorfahren(knoten) {
  const raus = [];
  for (let p = knoten.parent; p; p = p.parent) raus.push(p);
  return raus;
}

/** Das Geschwister davor; Leerraum und Kommentare zaehlen nicht. */
function davor(tag) {
  const element = ts.isJsxOpeningElement(tag) ? tag.parent : tag;
  const eltern = element.parent;
  if (!ts.isJsxElement(eltern) && !ts.isJsxFragment(eltern)) return null;
  const bis = eltern.children.slice(0, eltern.children.indexOf(element));
  return bis.filter((k) => !(ts.isJsxText(k) && k.containsOnlyTriviaWhiteSpaces) && !(ts.isJsxExpression(k) && !k.expression)).at(-1) ?? null;
}

const istUeberschrift = (n) => n != null && ts.isJsxElement(n) && /^h[1-4]$/.test(n.openingElement.tagName.getText());
const funktion = (knoten, name) => alle(knoten, (n) => ts.isFunctionDeclaration(n) && n.name?.text === name)[0] ?? null;

// ── 1. Jeder Abschnitt ──────────────────────────────────────────────────────

/**
 * Abschnitte ohne `nennung`. Ein Text ist der Grund, warum es keine braucht. Ein
 * Muster heisst: die Quelle steht rechts neben dem Titel in `meta` — dann muss
 * sie dort auch stehen.
 */
const OHNE_NENNUNG = {
  "app/analytics/page.tsx": { "gewicht-titel": /`von \$\{gewichtQuellen\.join/ },
  "app/ernaehrung/page.tsx": {
    heute: "die Zeile unter der Schlagzeile gilt fuer ihn, er steht direkt darunter",
    erfassen: "was der Athlet selbst eingibt",
  },
  "app/plan/page.tsx": {
    wochen: "nur fuer Vorleser betitelt; der Kopf der Woche nennt sie (WochenKopf)",
    saison: "Phasen aus dem Wettkampfdatum",
    termine: "seine Wettkaempfe",
    struktur: "der Aufbau der geplanten Wochen",
  },
  "components/tools/Rechner.tsx": {
    pace: "seine Eingabe",
    prognose: "seine Eingabe",
    zonen: /`Schwellenpuls \$\{d\.herkunft\}`/,
  },
  "components/tools/RechnerAusdauer.tsx": {
    feldtest: "seine Eingabe",
    steigung: "seine Eingabe",
    brick: "seine Eingabe",
    segment: "seine Eingabe",
    "watt-zonen": /`FTP \$\{herkunft\}`/,
  },
};

/** Ganze Dateien ohne Messwerte. */
const OHNE_MESSWERTE = {
  "app/profil/page.tsx": "Angaben und Einstellungen des Athleten",
  "app/verbindungen/page.tsx": "welche Geraete verbunden sind, keine Werte daraus",
  "components/tools/RechnerHyrox.tsx": "rechnet nur mit Eingaben",
  "components/tools/RechnerLast.tsx": "rechnet nur mit Eingaben",
};

function pruefeAbschnitte(text, ausnahmen = {}) {
  const fehlt = [];
  const ueberholt = [];
  const da = new Set();
  for (const t of tags(baum(text), "Abschnitt")) {
    const id = (attribut(t, "id") ?? "").replace(/^"|"$/g, "");
    da.add(id);
    const ausnahme = ausnahmen[id];
    if (attribut(t, "nennung")) {
      if (ausnahme) ueberholt.push(id);
      // Der Kopf nur fuer Vorleser zeichnet sie nicht (Rahmen.tsx).
      if (attribut(t, "kopfNurVorleser")) fehlt.push(id);
    } else if (!ausnahme || (ausnahme instanceof RegExp && !ausnahme.test(attribut(t, "meta") ?? ""))) fehlt.push(id);
  }
  for (const id of Object.keys(ausnahmen)) if (!da.has(id)) ueberholt.push(id);
  return { fehlt, ueberholt };
}

test("jeder Abschnitt nennt die Quelle oder steht mit Grund in der Liste", () => {
  const mitAbschnitt = mitWort("<Abschnitt").filter((p) => tags(baum(lies(p)), "Abschnitt").length > 0);
  assert.ok(mitAbschnitt.includes("app/analytics/page.tsx"), "der Parser findet die Abschnitte nicht mehr");
  for (const p of mitAbschnitt.filter((p) => !(p in OHNE_MESSWERTE)))
    assert.deepEqual(pruefeAbschnitte(lies(p), OHNE_NENNUNG[p]), { fehlt: [], ueberholt: [] }, p);
  for (const p of [...Object.keys(OHNE_NENNUNG), ...Object.keys(OHNE_MESSWERTE)]) assert.ok(mitAbschnitt.includes(p), `${p}: hat keinen Abschnitt mehr — aus der Liste nehmen`);
  for (const p of Object.keys(OHNE_MESSWERTE)) assert.doesNotMatch(lies(p), /garminNennung/, `${p}: nennt die Quelle inzwischen selbst — aus der Liste nehmen`);
});

test("Gegenprobe: fehlende, leere, verschluckte und ueberholte Nennungen fallen auf", () => {
  const a = (attribute) => `const x = <Abschnitt id="a" titel="T" ${attribute}>1</Abschnitt>;`;
  assert.deepEqual(pruefeAbschnitte(a("nennung={q}")), { fehlt: [], ueberholt: [] });
  for (const leer of ["", "nennung={null}", 'nennung=""', "nennung={undefined}", "nennung={q} kopfNurVorleser"]) assert.deepEqual(pruefeAbschnitte(a(leer)).fehlt, ["a"], leer);
  assert.deepEqual(pruefeAbschnitte(a(""), { a: "Grund" }), { fehlt: [], ueberholt: [] });
  assert.deepEqual(pruefeAbschnitte(a("nennung={q}"), { a: "Grund" }).ueberholt, ["a"]);
  assert.deepEqual(pruefeAbschnitte(a(""), { a: "Grund", weg: "Grund" }).ueberholt, ["weg"]);
  assert.deepEqual(pruefeAbschnitte(a("meta={quelle}"), { a: /quelle/ }).fehlt, []);
  assert.deepEqual(pruefeAbschnitte(a("meta={stand}"), { a: /quelle/ }).fehlt, ["a"]);
  // Und an der echten Seite: eine einzige Nennung herausgenommen.
  const seite = lies("app/analytics/page.tsx");
  const ohne = seite.replace(" nennung={vonGarminGemessen(quellenJe.nacht)}", "");
  assert.notEqual(ohne, seite);
  assert.ok(pruefeAbschnitte(ohne, OHNE_NENNUNG["app/analytics/page.tsx"]).fehlt.includes("wellness-titel"));
});

// ── 2. Jede Seite, die Messwerte laedt ──────────────────────────────────────

const LESER = ["getActivities", "getHealthMetrics", "getLatestGarminSnapshot", "getLatestWeight", "getNutritionSummary", "ladeAktuellenEssplan"];
const LIEST_OHNE_ZU_ZEIGEN = { "app/verbindungen/page.tsx": "ordnet die Sportarten einer Quelle nach Stunden" };

const liest = (text) => alle(baum(text), (n) => ts.isCallExpression(n) && LESER.includes(n.expression.getText())).length > 0;
const nennt = (text) => alle(baum(text), (n) => ts.isImportDeclaration(n) && n.moduleSpecifier.text === "@/lib/garminNennung" && !n.importClause?.isTypeOnly).length > 0;

test("jede Seite, die Messwerte laedt, nennt die Quelle", () => {
  const seiten = ANSICHTEN.filter((p) => p.endsWith("/page.tsx") && liest(lies(p)));
  for (const p of ["", "analytics/", "plan/", "ernaehrung/", "tools/", "einrichten/"].map((s) => `app/${s}page.tsx`)) assert.ok(seiten.includes(p), `${p}: der Waechter erkennt nicht mehr, dass sie Messwerte laedt`);
  assert.deepEqual(seiten.filter((p) => !nennt(lies(p))), Object.keys(LIEST_OHNE_ZU_ZEIGEN));
  // Heisst eine Lesefunktion um, sucht der Waechter sonst nach nichts.
  const lib = unter("lib", ".ts").map(lies).join("\n");
  for (const f of LESER) assert.match(lib, new RegExp(`export (async function|const) ${f}\\b`), `${f} gibt es nicht mehr`);
});

test("die Seitenkoepfe: unter der Schlagzeile, auf /plan in der Kennzeile darueber", () => {
  for (const p of ["app/page.tsx", "app/analytics/page.tsx", "app/ernaehrung/page.tsx"]) {
    const unterH1 = tags(baum(lies(p)), "GarminNennung").filter((t) => /^<h1\b/.test(davor(t)?.getText() ?? ""));
    assert.equal(unterH1.length, 1, p);
  }
  const imKopf = tags(baum(lies("app/plan/page.tsx")), "GarminNennung").filter((t) => vorfahren(t).some((v) => ts.isJsxElement(v) && v.openingElement.tagName.getText() === "header"));
  assert.equal(imKopf.length, 1, "app/plan/page.tsx");
});

// ── 3. Keine nackte Quelle ──────────────────────────────────────────────────

/** Stellen, die `x.source` unveraendert hinschreiben — ausser in dem Zweig, in dem Garmin nichts beigetragen hat. */
function nackteQuellen(text) {
  return alle(baum(text), (n) => {
    if (!ts.isPropertyAccessExpression(n) || n.name.text !== "source") return false;
    const alsText = ts.isTemplateSpan(n.parent) || (ts.isJsxExpression(n.parent) && !ts.isJsxAttribute(n.parent.parent));
    return alsText && !vorfahren(n).some((v) => ts.isConditionalExpression(v) && /^garminDerEinheit\(/.test(v.condition.getText()));
  }).map((n) => n.parent.parent.getText().slice(0, 80));
}

test("keine Einheit zeigt ihre Quelle ohne Geraet", () => {
  for (const p of mitWort(".source")) assert.deepEqual(nackteQuellen(lies(p)), [], `${p}: quelleDerEinheit (lib/garminNennung.ts) statt .source`);
  assert.equal(nackteQuellen("const x = <span>{a.source}</span>;").length, 1);
  assert.equal(nackteQuellen("const z = [`Quelle: ${a.source}`];").length, 1);
  assert.equal(nackteQuellen("const z = [garminDerEinheit(a).length > 0 ? null : `Quelle: ${a.source}`];").length, 0);
  assert.equal(nackteQuellen('const x = <Bild quelle={a.source} />; if (a.source === "Garmin") y();').length, 0, "weiterreichen und vergleichen ist kein Zeigen");
});

// ── 4. Beim Titel, und offen ────────────────────────────────────────────────

/** Nennungen, vor denen keine Ueberschrift steht: was es stattdessen sein muss. */
const ANDERER_TITEL = {
  // Die Karte eines Blocks auf der Tagesachse: ihr Titel ist ein Absatz.
  "components/dashboard/TagesAchse.tsx": /^<p className="font-medium">\{b\.titel\}<\/p>$/,
  // Ein Hinweis ohne Titel; die Quelle folgt auf seinen einzigen Satz.
  "components/einrichten/Bausteine.tsx": /^<p>[\s\S]*Laut deinen Daten:/,
  // Unter dem Gewichtsfeld, das sie vorbelegt.
  "components/einrichten/SchrittKoerper.tsx": /^<input\s+id="e-gewicht"/,
  // Der Kopf des Gespraechs ist ein Absatz. Unter einer Nachricht steht sie als Erstes, vor Videos und Knoepfen.
  "components/CoachChat.tsx": /· dein Coach|^$/,
  "components/dashboard/Protokoll.tsx": /Dein Coach/,
};

function falschGesetzt(text, andererTitel) {
  const fehler = [];
  for (const t of tags(baum(text), "GarminNennung")) {
    const vor = davor(t);
    if (!attribut(t, "inline") && !istUeberschrift(vor) && !andererTitel?.test(vor?.getText() ?? "")) fehler.push("nicht direkt unter dem Titel");
    if (/\b(truncate|line-clamp|sr-only|hidden|invisible|opacity-0)\b/.test(attribut(t, "className") ?? "")) fehler.push("abgeschnitten oder versteckt");
    for (const v of vorfahren(t)) {
      if (ts.isJsxAttribute(v) && /^(title|info|aria-label|alt)$/.test(v.name.getText())) fehler.push(`im Attribut ${v.name.getText()}`);
      if (!ts.isJsxElement(v)) continue;
      if (/^(details|Erklaerung|MitErklaerung)$/.test(v.openingElement.tagName.getText())) fehler.push(`in <${v.openingElement.tagName.getText()}>`);
      if (/(^|["\s])(sr-only|hidden|truncate)\b/.test(attribut(v.openingElement, "className") ?? "")) fehler.push("in einem versteckten oder gekuerzten Block");
    }
  }
  return fehler;
}

test("jede Nennung steht unmittelbar beim Titel und nie hinter einem Tipp", () => {
  const mit = mitWort("<GarminNennung").filter((p) => tags(baum(lies(p)), "GarminNennung").length > 0);
  for (const p of mit) assert.deepEqual(falschGesetzt(lies(p), ANDERER_TITEL[p]), [], p);
  for (const [p, muster] of Object.entries(ANDERER_TITEL))
    assert.ok(mit.includes(p) && tags(baum(lies(p)), "GarminNennung").some((t) => muster.test(davor(t)?.getText() ?? "")), `${p}: die Ausnahme gilt fuer nichts mehr`);
});

test("Gegenprobe: Fussnote, zugeklappt, abgeschnitten, im i", () => {
  const n = "<GarminNennung text={q} />";
  assert.deepEqual(falschGesetzt(`const x = <div><h2>T</h2>{/* Grund */}\n  ${n}<p>1</p></div>;`), []);
  assert.deepEqual(falschGesetzt(`const x = <div><h2>T</h2><p>1</p>${n}</div>;`), ["nicht direkt unter dem Titel"]);
  assert.deepEqual(falschGesetzt(`const x = <details><h2>T</h2>${n}</details>;`), ["in <details>"]);
  assert.deepEqual(falschGesetzt('const x = <div><h2>T</h2><GarminNennung text={q} className="truncate" /></div>;'), ["abgeschnitten oder versteckt"]);
  assert.deepEqual(falschGesetzt(`const x = <div className="hidden sm:block"><h2>T</h2>${n}</div>;`), ["in einem versteckten oder gekuerzten Block"]);
  assert.deepEqual(falschGesetzt("const x = <Abschnitt info={<p><GarminNennung inline text={q} /></p>} />;"), ["im Attribut info"]);
});

// ── 5. Bausteine: bekommen und zeichnen ─────────────────────────────────────

/** Bausteine, die an jeder Stelle eine `nennung` bekommen (wer keine Garmin-Werte hat, uebergibt null aus der Rechnung). */
const BEKOMMT = ["BelegZeile", "Protokoll", "TagesAchse", "TrainingsBogen", "WochenvergleichZeile", "ModalShell", "Vorbelegung"];

/** Wo sie gezeichnet wird: Datei, Funktion. */
const ZEICHNET = [
  ["components/analytics/klartext/Rahmen.tsx", "Abschnitt"],
  ["components/dashboard/Bausteine.tsx", "BelegZeile"],
  ["components/dashboard/Protokoll.tsx", "Protokoll"],
  ["components/dashboard/TagesAchse.tsx", "TagesAchse"],
  ["components/dashboard/TagesAchse.tsx", "BlockKarte"],
  ["components/dashboard/TrainingsBogen.tsx", "TrainingsBogen"],
  ["components/dashboard/Wochenvergleich.tsx", "WochenvergleichZeile"],
  ["components/plan/Rueckblick.tsx", "Karte"],
  ["components/plan/Wochenband.tsx", "WochenKopf"],
  ["components/ActivitiesPanel.tsx", "ActivitiesPanel"],
  ["components/ActivitiesPanel.tsx", "ModalShell"],
  ["components/einrichten/Bausteine.tsx", "Vorbelegung"],
  ["components/einrichten/SchrittKoerper.tsx", "SchrittKoerper"],
];

test("die Bausteine bekommen die Quelle und zeichnen sie", () => {
  for (const name of BEKOMMT) {
    const stellen = mitWort(`<${name}`).flatMap((p) => tags(baum(lies(p)), name).map((t) => [p, t]));
    assert.ok(stellen.length > 0, `<${name}> gibt es nicht mehr`);
    for (const [p, t] of stellen) assert.ok(attribut(t, "nennung"), `${p}: <${name}> ohne nennung`);
  }
  for (const [p, name] of ZEICHNET) {
    const f = funktion(baum(lies(p)), name);
    assert.ok(f, `${p}: ${name} gibt es nicht mehr`);
    assert.ok(tags(f, "GarminNennung").some((t) => attribut(t, "text")), `${p}: ${name} zeichnet die Quelle nicht`);
  }
  // Der Block mit Garmins eigenen Zahlen heisst nach ihm.
  assert.ok(tags(baum(lies("components/GarminPanel.tsx")), "h2").some((t) => /Garmin/.test(t.parent.getText())), "GarminPanel: der Titel nennt Garmin nicht mehr");
});

test("fertiges HTML: mit Garmin unter dem Titel, ohne Garmin kein Wort davon", async (t) => {
  const html = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "tests/garminNennungRender.mjs"], { cwd: WEB, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 }));
  const NACH_TITEL = /<\/h[23]><p data-nennung="garmin" class="[^"]*">([^<]*)<\/p>/;

  assert.equal(html.leer, "");
  for (const name of ["abschnitt", "belege", "achse", "bogen", "vergleich"])
    await t.test(name, () => {
      assert.equal(html.mit[name].match(NACH_TITEL)?.[1], "Garmin Forerunner 965");
      assert.doesNotMatch(html.ohne[name], /Garmin/i);
    });
  await t.test("Tagesachse: die Nacht steht nicht ueber dem Namen des Morgenlaufs", () => {
    const mal = (h) => h.match(/Nacht bis 06:30/g)?.length;
    assert.deepEqual([mal(html.nacht.frueh), mal(html.nacht.spaet)], [1, 2], "einmal in der Liste, am Band nur mit Platz");
  });
  await t.test("die laufende Woche auf /plan, und nur sie", () => {
    assert.equal(html.mit.wochenband.match(NACH_TITEL)?.[1], "Aus Daten von Garmin Forerunner 965");
    assert.equal(html.mit.wochenband.match(/data-nennung/g).length, 1, "kommende Wochen haben keine Aufzeichnungen");
    assert.doesNotMatch(html.ohne.wochenband, /data-nennung/, "das Geraet einer Polar-Aufzeichnung wird zu Garmin");
  });
  await t.test("Rechner und Einrichtung nennen sie nur zu einem Wert von Garmin", () => {
    for (const name of ["anstieg", "fluessigkeit", "energie"]) {
      assert.equal(html.mit[name].match(NACH_TITEL)?.[1], "Teilweise aus Daten von Garmin-Geräten", name);
      assert.doesNotMatch(html.ohne[name], /Garmin/i, name);
    }
    assert.match(html.mit.vorbelegung, /Garmin Forerunner 965/);
    assert.doesNotMatch(html.ohne.vorbelegung, /Garmin/i);
  });
  await t.test("Listen: einmal im Kopf, oder je Eintrag das eigene Geraet", () => {
    const { liste, log } = html;
    assert.equal(liste.einGeraet.match(NACH_TITEL)?.[1], "Garmin Forerunner 965");
    assert.equal(liste.einGeraet.match(/Garmin/g).length, 1, "im Kopf UND an jeder Zeile");
    assert.doesNotMatch(liste.zweiGeraete, /data-nennung/);
    // Jede Zeile traegt ihr eigenes Geraet, nicht das der anderen.
    const jeZeile = (h) => h.split("<li").slice(1).map((z) => [...new Set(z.match(/Garmin (?:Forerunner 965|Edge 1040)|Polar|Strava/g) ?? [])]);
    for (const h of [liste, log]) {
      assert.deepEqual(jeZeile(h.zweiGeraete), [["Garmin Forerunner 965"], ["Garmin Edge 1040"]]);
      assert.deepEqual(jeZeile(h.ohneGarmin), [["Polar"], ["Strava"]]);
      assert.doesNotMatch(h.ohneGarmin, /Garmin/);
    }
    // Die Einheitenliste der Analyse setzt sie auf dem Handy in die Zeile, sonst daneben: beide Fassungen.
    assert.equal(log.zweiGeraete.match(/Garmin Edge 1040/g).length, 2);
    assert.doesNotMatch(log.einGeraet, /Garmin/, "der Titel des Abschnitts nennt sie schon (quelleImKopf)");
  });
});

// ── 6. Bilder und Downloads ─────────────────────────────────────────────────

test("jedes Bild zu einer Einheit traegt die Quelle, auch der Rueckfall", () => {
  const quellen = [...unter("lib", ".ts"), ...unter("app", ".ts")];
  const rufe = (name) => mitWort(`${name}(`, quellen).flatMap((p) => alle(baum(lies(p)), (n) => ts.isCallExpression(n) && n.expression.getText() === name).map((n) => [p, n]));

  const bilder = rufe("bildDaten");
  assert.ok(bilder.length > 0);
  for (const [p, ruf] of bilder) assert.ok(ruf.arguments[0].properties.some((e) => e.name?.getText() === "nennung"), `${p}: bildDaten ohne nennung`);

  // Das Streckenbild allein hat keinen Kopf: wer es holt, setzt die Kopfzeile davor.
  const strecken = rufe("routeAlsPng");
  assert.deepEqual([...new Set(strecken.map(([p]) => p))], ["lib/einheitBildAblauf.ts"], "ein weiterer Weg gibt das Streckenbild hinaus — auch dort mitQuellenzeile");
  assert.match(lies("lib/einheitBildAblauf.ts"), /strecke && nennung \? await mitQuellenzeile\(strecke, nennung\) : strecke/);
});

/** Jeder Download, und wo er die Quelle nennt. */
const DOWNLOADS = {
  "app/api/konto/export/route.ts": ["lib/kontoExport.ts", /quelleDerEinheit\(/],
  "app/api/ernaehrung/pdf/route.ts": ["lib/essplanPdf.ts", /planUntertitel\(plan\.grundlage\.proteinZielG, personen, q\)/],
  "app/api/workout/[id]/fit/route.ts": "eine geplante Einheit, keine Messwerte",
};

test("jeder Download steht mit seiner Quellenangabe in der Liste", () => {
  const routen = [...unter("app", ".ts"), ...unter("app", ".tsx")].filter((p) => !p.startsWith("app/admin/") && /content-disposition/i.test(lies(p)));
  assert.deepEqual(routen.sort(), Object.keys(DOWNLOADS).sort(), "ein neuer Download: nennt er Garmin, wo Garmin-Werte darin stehen?");
  for (const [route, wo] of Object.entries(DOWNLOADS)) {
    if (typeof wo === "string") continue;
    assert.ok(existsSync(new URL(wo[0], WEB)), route);
    assert.match(lies(wo[0]), wo[1], `${route}: ${wo[0]} nennt die Quelle nicht mehr`);
  }
});
