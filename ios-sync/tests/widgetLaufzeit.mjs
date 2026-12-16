// Die Widget-Laufzeit von expo-widgets, nachgebaut in Node — fuer
// tests/widgetAnsicht.test.mjs.
//
// Auf dem iPhone laeuft das so: babel-preset-expo macht aus der Funktion mit
// der "widget"-Direktive einen Text (widgets-plugin), die Widget-Erweiterung
// laedt ExpoWidgets.bundle in JavaScriptCore (alle @expo/ui-Bausteine als
// globale Namen), wertet den Text aus und ruft __expoWidgetRender bzw.
// __expoWidgetHandlePress. Hier dasselbe mit node:vm statt JavaScriptCore:
// derselbe Babel-Schritt, dasselbe Bundle (mit Metro gebaut wie im
// Xcode-Build, scripts/build-bundle.mjs des Pakets), dieselben Einstiege.
//
// Was das NICHT prueft: das Zeichnen in SwiftUI. Der Knotenbaum, den der
// Test sieht, geht nativ an WidgetsDynamicView — ob der ihn so zeichnet wie
// gedacht, zeigt erst ein Build auf dem Geraet.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const WURZEL = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(WURZEL, "package.json"));
const BUNDLE = join(WURZEL, "node_modules/expo-widgets/bundle/build/ExpoWidgets.bundle");

/** Der Text, den die App zur Laufzeit an createWidget gibt — wie Metro ihn baut. */
export function layoutText(datei = join(WURZEL, "widgets/SniixxWidget.tsx"), name = "SniixxWidget") {
  const babel = require("@babel/core");
  const preset = require.resolve("babel-preset-expo", { paths: [dirname(require.resolve("expo/package.json"))] });
  const { code } = babel.transformFileSync(datei, {
    presets: [[preset, {}]],
    filename: datei,
    caller: { name: "metro", platform: "ios", bundler: "metro", isDev: false },
    babelrc: false,
    configFile: false,
    cwd: WURZEL,
  });
  const m = code.match(new RegExp(`var ${name}=\`([\\s\\S]*?)\`;`));
  if (!m) throw new Error(`Die Widget-Funktion ${name} wurde nicht zu Text — fehlt die "widget"-Direktive?`);
  // Der Template-Literal, wie ihn die App zur Laufzeit auswertet (escapte ` und ${ werden wieder echt).
  return new Function(`return \`${m[1]}\`;`)();
}

/** ExpoWidgets.bundle bauen, falls es fehlt (nach npm ci fehlt es immer; ~10 s). */
export function bundleText() {
  if (!existsSync(BUNDLE)) {
    const r = spawnSync(process.execPath, [join(WURZEL, "node_modules/expo-widgets/scripts/build-bundle.mjs"), WURZEL], { cwd: WURZEL, encoding: "utf8" });
    if (r.status !== 0 || !existsSync(BUNDLE)) throw new Error(`ExpoWidgets.bundle liess sich nicht bauen:\n${r.stdout}\n${r.stderr}`);
  }
  return readFileSync(BUNDLE, "utf8");
}

export function laufzeit(layout = layoutText()) {
  const ctx = vm.createContext({ console });
  vm.runInContext(bundleText(), ctx);
  // Wie WidgetsJSRuntime.swift: evaluateScript("(layout)") und als __expoWidgetLayout setzen.
  ctx.__expoWidgetLayout = vm.runInContext(`(${layout})`, ctx);
  const render = vm.runInContext("__expoWidgetRender", ctx);
  const druck = vm.runInContext("__expoWidgetHandlePress", ctx);
  // Wie der native Teil: nur, was sich als JSON uebergeben laesst.
  const json = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  return {
    render: (props, env) => json(render(props, { timestamp: Date.now(), ...env })),
    druecke: (props, env, target) => json(druck(props, { timestamp: Date.now(), ...env, target })),
  };
}

/** Alle Knoten eines gezeichneten Baums (Kinder als Objekt, Liste oder null — wie DynamicView.swift). */
export function knoten(baum) {
  const alle = [];
  const geh = (n) => {
    if (Array.isArray(n)) return n.forEach(geh);
    if (!n || typeof n !== "object" || !("type" in n)) return;
    alle.push(n);
    geh(n.props?.children);
  };
  geh(baum);
  return alle;
}

export function texte(baum) {
  return knoten(baum)
    .filter((n) => n.type === "TextView")
    .map((n) => n.props.text);
}
