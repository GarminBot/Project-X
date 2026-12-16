// Das Widget auf dem Home-Bildschirm: Heute · Naechste Tage · Wettkampf.
//
// ── WIE ES LAEUFT ───────────────────────────────────────────────────────────
//
// expo-widgets macht aus der Funktion mit der "widget"-Direktive beim Bauen
// einen Text (babel-preset-expo, widgets-plugin). Die Widget-Erweiterung
// wertet ihn in einer eigenen JavaScriptCore-Umgebung aus, in der nur die
// Bausteine aus @expo/ui/swift-ui und ihre Modifikatoren als globale Namen
// existieren. Daraus folgt, was in der Funktion stehen darf:
//   - nur, was IN ihr steht. Eine Konstante oben in dieser Datei, ein Import
//     aus src/ — zur Laufzeit gibt es sie nicht ("Can't find variable").
//     Deshalb stehen die Farben unten noch einmal; tests/widgetAnsicht.test.mjs
//     haelt sie gleich mit src/farben.ts.
//   - keine Hooks, kein Zustand, nichts Asynchrones. Alles Gerechnete kommt
//     fertig in den Props (src/widgetDaten.ts).
//
// ── UMSCHALTEN ──────────────────────────────────────────────────────────────
//
// Die drei Reiter sind Knoepfe (ab iOS 17): ihr onPress gibt die neuen Props
// zurueck, expo-widgets legt sie in den laufenden Eintrag der Zeitleiste und
// zeichnet neu — ohne dass die App laeuft. Wischen innerhalb eines Widgets
// gibt es bei Apple nicht. Wer wischen will, stapelt das Widget (Smart Stack)
// und stellt jede Kopie fest auf eine Seite: "Ansicht" beim Bearbeiten des
// Widgets (app.config.ts, Parameter `ansicht`).
//
// Tippen ausserhalb der Reiter oeffnet die Sync-App — die holt dabei den Plan
// neu (src/widget.ts).

import { Button, HStack, Image, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  background,
  buttonStyle,
  clipShape,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  lineLimit,
  minimumScaleFactor,
  padding,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";
import type { WidgetProps } from "../src/widgetDaten";

/** Name der Widget-Art — muss gleich sein wie `widgets[].name` in app.config.ts. */
export const WIDGET_NAME = "SniixxWidget";

/** Was der Athlet beim Bearbeiten des Widgets waehlt (app.config.ts, `configuration`). */
export type WidgetKonfig = { ansicht?: "wechseln" | "heute" | "tage" | "rennen" };

const SniixxWidget = (props: WidgetProps, env: WidgetEnvironment<WidgetKonfig>) => {
  "widget";
  // ── Farben: Design "Signalrot", dieselben Werte wie src/farben.ts ──
  const dunkel = env.colorScheme === "dark";
  const BG = dunkel ? "#1a0f0e" : "#faf7f6";
  const TEXT = dunkel ? "#f7efee" : "#1c1414";
  const LEISE = dunkel ? "#bba9a6" : "#62585a";
  const BRAND = dunkel ? "#ff5a4f" : "#d92b20";
  // Ein gefuellter Reiter ist IMMER Signalrot mit weisser Schrift (wie ein Knopf der App).
  const FLAECHE = "#d92b20";
  const WEISS = "#ffffff";

  const familie = env.widgetFamily;
  const klein = familie === "systemSmall";
  const gross = familie === "systemLarge";
  const p = props || ({} as WidgetProps);

  const konfig = (env.configuration || {}) as WidgetKonfig;
  const ansicht = konfig.ansicht || "wechseln";
  const fest = ansicht === "heute" ? 0 : ansicht === "tage" ? 1 : ansicht === "rennen" ? 2 : null;
  const seite = fest !== null ? fest : p.seite === 1 || p.seite === 2 ? p.seite : 0;

  const wurzel = [padding({ all: klein ? 2 : 4 }), frame({ maxWidth: 10000, maxHeight: 10000, alignment: "topLeading" }), containerBackground(BG, "widget")];

  // ── Ohne Plan: nicht gekoppelt, nicht aktuell, oder noch nie geladen ──
  if (p.hinweis || !p.heute) {
    return (
      <VStack alignment="leading" spacing={6} modifiers={wurzel}>
        <Text modifiers={[font({ size: 11, weight: "bold" }), foregroundStyle(BRAND)]}>SNIIXX</Text>
        <Text modifiers={[font({ size: klein ? 13 : 15, weight: "medium" }), foregroundStyle(TEXT), lineLimit(4)]}>
          {p.hinweis || "Öffne Sniixx Sync, dann steht hier dein Plan."}
        </Text>
        <Spacer />
        {p.stand ? <Text modifiers={[font({ size: 10 }), foregroundStyle(LEISE)]}>{p.stand}</Text> : null}
      </VStack>
    );
  }

  // ── Reiter (nur in der Ansicht "wechseln") ──
  const reiter = (nr: 0 | 1 | 2, wort: string, symbol: "sun.max.fill" | "list.bullet" | "flag.checkered") => {
    const aktiv = seite === nr;
    const inhalt = klein ? (
      <Image systemName={symbol} size={12} color={aktiv ? WEISS : LEISE} modifiers={[frame({ width: 30, height: 22 })]} />
    ) : (
      <Text modifiers={[font({ size: 12, weight: aktiv ? "semibold" : "regular" }), foregroundStyle(aktiv ? WEISS : LEISE), padding({ horizontal: 9, vertical: 4 })]}>
        {wort}
      </Text>
    );
    return (
      <Button
        key={`seite-${nr}`}
        target={`seite-${nr}`}
        onPress={() => ({ seite: nr })}
        modifiers={aktiv ? [buttonStyle("plain"), background(FLAECHE), clipShape("capsule")] : [buttonStyle("plain")]}
      >
        {inhalt}
      </Button>
    );
  };

  const kopfzeile =
    fest === null ? (
      <HStack spacing={klein ? 4 : 6}>
        {reiter(0, "Heute", "sun.max.fill")}
        {reiter(1, "Nächste Tage", "list.bullet")}
        {reiter(2, "Wettkampf", "flag.checkered")}
        <Spacer />
      </HStack>
    ) : (
      <HStack>
        <Text modifiers={[font({ size: 11, weight: "bold" }), foregroundStyle(BRAND)]}>
          {fest === 0 ? "HEUTE" : fest === 1 ? "NÄCHSTE TAGE" : "WETTKAMPF"}
        </Text>
        <Spacer />
      </HStack>
    );

  const fuss =
    !klein && p.stand ? (
      <HStack>
        <Spacer />
        <Text modifiers={[font({ size: 10 }), foregroundStyle(LEISE)]}>{p.stand}</Text>
      </HStack>
    ) : null;

  // ── Seite 0: Heute ──
  const seiteHeute = () => {
    const tag = p.heute!;
    const max = klein ? 1 : gross ? 4 : 2;
    const zeigen = tag.einheiten.slice(0, max);
    const mehr = tag.einheiten.length - zeigen.length;
    const termin = tag.einheiten.map((e) => e.termin).filter(Boolean)[0];
    return (
      <VStack alignment="leading" spacing={klein ? 4 : 6}>
        <Text modifiers={[font({ size: 11, weight: "semibold" }), foregroundStyle(LEISE)]}>{`Heute · ${tag.kopf}`}</Text>
        {zeigen.length === 0 ? (
          <Text modifiers={[font({ size: klein ? 15 : 17, weight: "semibold" }), foregroundStyle(TEXT)]}>Nichts geplant</Text>
        ) : null}
        {zeigen.map((e, i) => (
          <HStack key={`h${i}`} alignment="top" spacing={8}>
            <Image systemName={e.symbol} size={klein ? 16 : 18} color={BRAND} modifiers={[frame({ width: 24 })]} />
            <VStack alignment="leading" spacing={1}>
              <Text modifiers={[font({ size: klein ? 14 : 16, weight: "semibold" }), foregroundStyle(TEXT), lineLimit(klein ? 3 : 2), minimumScaleFactor(0.85)]}>
                {e.titel}
              </Text>
              {e.zeile ? <Text modifiers={[font({ size: 12 }), foregroundStyle(LEISE), lineLimit(klein ? 2 : 1)]}>{e.zeile}</Text> : null}
              {e.ausgang ? <Text modifiers={[font({ size: 11, weight: "medium" }), foregroundStyle(LEISE)]}>{e.ausgang}</Text> : null}
            </VStack>
            <Spacer />
          </HStack>
        ))}
        {mehr > 0 ? <Text modifiers={[font({ size: 11 }), foregroundStyle(LEISE)]}>{`+ ${mehr} weitere`}</Text> : null}
        {termin && !klein ? (
          <Text modifiers={[font({ size: 11, weight: "medium" }), foregroundStyle(TEXT), lineLimit(1)]}>{termin}</Text>
        ) : null}
      </VStack>
    );
  };

  // ── Seite 1: Naechste Tage ──
  const seiteTage = () => {
    const anzahl = klein ? 3 : gross ? 5 : 3;
    const tage = (p.tage || []).slice(0, anzahl);
    if (tage.length === 0) {
      return <Text modifiers={[font({ size: 13 }), foregroundStyle(LEISE)]}>Für die nächsten Tage steht noch nichts im Plan.</Text>;
    }
    return (
      <VStack alignment="leading" spacing={klein ? 5 : gross ? 9 : 5}>
        {tage.map((t, i) => {
          const erste = t.einheiten[0];
          const weitere = t.einheiten.length - 1;
          return (
            <HStack key={`t${i}`} alignment="top" spacing={6}>
              <Text modifiers={[font({ size: 11, weight: "semibold" }), foregroundStyle(LEISE), frame({ width: klein ? 26 : 62, alignment: "leading" })]}>
                {klein ? t.kopf.slice(0, 2) : t.kopf}
              </Text>
              {erste ? <Image systemName={erste.symbol} size={12} color={BRAND} modifiers={[frame({ width: 16 })]} /> : null}
              <VStack alignment="leading" spacing={1}>
                <Text modifiers={[font({ size: 13, weight: erste ? "medium" : "regular" }), foregroundStyle(erste ? TEXT : LEISE), lineLimit(1)]}>
                  {erste ? `${erste.titel}${weitere > 0 ? ` +${weitere}` : ""}` : "nichts geplant"}
                </Text>
                {gross && erste && erste.zeile ? (
                  <Text modifiers={[font({ size: 11 }), foregroundStyle(LEISE), lineLimit(1)]}>{erste.zeile}</Text>
                ) : null}
              </VStack>
              <Spacer />
            </HStack>
          );
        })}
      </VStack>
    );
  };

  // ── Seite 2: Wettkampf ──
  const seiteRennen = () => {
    const r = p.rennen;
    if (!r) {
      return (
        <VStack alignment="leading" spacing={4}>
          <Text modifiers={[font({ size: klein ? 15 : 17, weight: "semibold" }), foregroundStyle(TEXT)]}>Kein Wettkampf geplant</Text>
          <Text modifiers={[font({ size: 12 }), foregroundStyle(LEISE), lineLimit(3)]}>Sag deinem Coach, wenn einer ansteht.</Text>
        </VStack>
      );
    }
    const zahl = r.tageBis === 0 ? "Heute" : r.tageBis === 1 ? "Morgen" : String(r.tageBis);
    return (
      <VStack alignment="leading" spacing={klein ? 2 : 4}>
        <HStack alignment="lastTextBaseline" spacing={6}>
          <Text modifiers={[font({ size: klein ? 34 : 40, weight: "bold" }), foregroundStyle(BRAND), minimumScaleFactor(0.6), lineLimit(1)]}>{zahl}</Text>
          {r.tageBis > 1 ? <Text modifiers={[font({ size: 14, weight: "medium" }), foregroundStyle(LEISE)]}>Tage</Text> : null}
          <Spacer />
        </HStack>
        <Text modifiers={[font({ size: klein ? 14 : 16, weight: "semibold" }), foregroundStyle(TEXT), lineLimit(2), minimumScaleFactor(0.85)]}>{r.name}</Text>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(LEISE)]}>{`${r.datum}${r.prio ? ` · Prio ${r.prio}` : ""}`}</Text>
      </VStack>
    );
  };

  return (
    <VStack alignment="leading" spacing={klein ? 8 : 10} modifiers={wurzel}>
      {kopfzeile}
      {seite === 0 ? seiteHeute() : seite === 1 ? seiteTage() : seiteRennen()}
      <Spacer />
      {fuss}
    </VStack>
  );
};

export default createWidget<WidgetProps, WidgetKonfig>(WIDGET_NAME, SniixxWidget);
