// Die Oberflaeche der Sync-App auf ANDROID — dieselben drei Ansichten wie auf
// dem iPhone (App.tsx): Koppeln, Status, Protokoll. Was sie zeigt, kommt aus
// dem gespeicherten Zustand (hcSpeicher.ts); sie rechnet nichts selbst.
//
// Zwei Dinge, die es nur hier gibt:
//   - "Alle freigeben": Health Connect fragt die Rechte in EINEM Dialog ab.
//     Wer zweimal ablehnt, sieht den Dialog nicht mehr — dann fuehrt nur der
//     Weg ueber die Health-Connect-Einstellungen weiter, und genau den nennt
//     die App dann.
//   - Die Datenschutzerklaerung steht auf dem ersten Bildschirm: tippt der
//     Athlet im Health-Connect-Dialog auf "Datenschutz", oeffnet Android
//     diese App (Intent im Manifest, Plugin der Bibliothek), und er muss sie
//     dort sofort finden — Googles Regel fuer jede App mit Gesundheitsrechten.

import { StatusBar } from "expo-status-bar";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from "react-native";
import { openHealthConnectSettings } from "react-native-health-connect";
import { alleFreigebenAnfragen } from "./src/hc";
import { beendeHcHintergrund, starteHcHintergrund } from "./src/hcHintergrund";
import { leererHcZustand, nachNeuerHcKopplung, type HcFreigabe, type HcZustand } from "./src/hcLauf";
import { entkoppelnHc, ladeHcZustand, ladeKopplung, speichereHcZustand, speichereKopplung } from "./src/hcSpeicher";
import { hcSync, hcSyncLaeuft, nachHcLauf } from "./src/hcSync";
import { falschePlattform, kopplungAus, kopplungKurz, type Kopplung } from "./src/kopplung";

type Ansicht = "status" | "protokoll";

/** Beim Oeffnen nur syncen, wenn der letzte Lauf so lange her ist. */
const VORDERGRUND_ABSTAND_MS = 5 * 60 * 1000;

/** Was ohne Freigabe fehlt — fuer die Zeile "Freigegeben". */
const WICHTIG: { f: HcFreigabe; label: string }[] = [
  { f: "einheiten", label: "Trainings" },
  { f: "naechte", label: "Schlaf" },
  { f: "puls", label: "Puls" },
  { f: "ruhepuls", label: "Ruhepuls" },
  { f: "hrv", label: "HRV" },
  { f: "schritte", label: "Schritte" },
  { f: "gewicht", label: "Gewicht" },
  { f: "hintergrund", label: "Im Hintergrund lesen" },
];

const DATENSCHUTZ_URL = "https://sniixx.com/datenschutz";

function zeit(iso: string | null | undefined): string {
  if (!iso) return "noch nie";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unbekannt";
  const gleicherTag = d.toDateString() === new Date().toDateString();
  const uhr = d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
  return gleicherTag ? `heute ${uhr}` : `${d.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" })} ${uhr}`;
}

function hinweise(z: HcZustand): string[] {
  const w: string[] = [];
  if (z.tokenUngueltig) w.push("Sniixx hat das Token abgewiesen — bitte in Sniixx unter Verbindungen neu koppeln.");
  const letzter = z.protokoll[z.protokoll.length - 1];
  if (letzter && /fehlgeschlagen|nicht erreichbar|Zeitüberschreitung|fehlt|Update|keine Freigabe/.test(letzter.ergebnis)) w.push(`Letzter Lauf: ${letzter.ergebnis}`);
  if (z.letzterErfolgAt && z.gesamt === 0) {
    w.push(
      "Gekoppelt, aber noch kein einziger Wert angekommen. Schreibt deine Uhr-App überhaupt nach Health Connect? In Samsung Health, Zepp oder Mi Fitness muss die Verbindung zu Health Connect eingeschaltet sein.",
    );
  }
  if (z.freigaben.length > 0 && !z.freigaben.includes("hintergrund")) {
    w.push("Ohne „Im Hintergrund lesen“ liefert die App nur, wenn du sie öffnest. Am besten jeden Morgen kurz öffnen — oder die Freigabe in Health Connect nachholen.");
  }
  return w;
}

export default function AppAndroid() {
  const dunkel = useColorScheme() === "dark";
  const c = dunkel ? DUNKEL : HELL;
  const [kopplung, setKopplung] = useState<Kopplung | null | undefined>(undefined);
  const [zustand, setZustand] = useState<HcZustand>(leererHcZustand());
  const [ansicht, setAnsicht] = useState<Ansicht>("status");
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [linkEingabe, setLinkEingabe] = useState("");
  const [meldung, setMeldung] = useState<string | null>(null);
  const url = Linking.useURL();
  const verarbeitet = useRef<string | null>(null);

  const laden = useCallback(async () => {
    const [k, z] = await Promise.all([ladeKopplung(), ladeHcZustand()]);
    setKopplung(k);
    setZustand(z);
    return k;
  }, []);

  const starte = useCallback(async (trigger: "manuell" | "vordergrund") => {
    if (hcSyncLaeuft()) return;
    setBeschaeftigt(true);
    setMeldung(null);
    try {
      const e = await hcSync(trigger);
      setZustand(e.zustand);
      if (trigger === "manuell") setMeldung(e.eintrag.ergebnis);
    } finally {
      setBeschaeftigt(false);
    }
  }, []);

  useEffect(() => {
    void laden().then((k) => {
      if (k) void starte("vordergrund");
    });
    return nachHcLauf((e) => setZustand(e.zustand));
  }, [laden, starte]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active" || !kopplung) return;
      const letzter = zustand.letzterErfolgAt;
      if (!letzter || Date.now() - new Date(letzter).getTime() > VORDERGRUND_ABSTAND_MS) void starte("vordergrund");
    });
    return () => sub.remove();
  }, [kopplung, zustand.letzterErfolgAt, starte]);

  // Der Kopplungs-Link: "Auf diesem Handy koppeln" oeffnet die App damit.
  useEffect(() => {
    if (!url || verarbeitet.current === url) return;
    verarbeitet.current = url;
    if (url.startsWith("aicoach-sync://pair")) void koppeln(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  async function koppeln(link: string) {
    const k = kopplungAus(link);
    if (!k) {
      setMeldung("Das ist kein gültiger Kopplungs-Link. Er beginnt mit aicoach-sync://pair?…");
      return;
    }
    const falsch = falschePlattform(k, "android");
    if (falsch) {
      setMeldung(falsch);
      return;
    }
    await speichereKopplung(link);
    // Ein neuer Code kann ein anderes Konto sein: was dem alten geschickt
    // wurde, gilt fuer ihn nicht (hcLauf.ts, nachNeuerHcKopplung).
    await speichereHcZustand(nachNeuerHcKopplung(await ladeHcZustand()));
    setKopplung(k);
    setLinkEingabe("");
    setMeldung(null);
    await freigeben();
    void starteHcHintergrund();
  }

  async function freigeben() {
    try {
      const erteilt = await alleFreigebenAnfragen();
      if (erteilt.length === 0) {
        setMeldung("Keine Freigabe erteilt. Hast du den Dialog zweimal abgelehnt, zeigt Android ihn nicht mehr — dann über „Health Connect öffnen“ › App-Berechtigungen › Sniixx Sync.");
        return;
      }
      await starte("manuell");
    } catch (e) {
      setMeldung(`Health Connect lässt sich nicht öffnen: ${e instanceof Error ? e.message : String(e)}. Ist Health Connect installiert und aktuell?`);
    }
  }

  function entkoppelnFragen() {
    Alert.alert("Entkoppeln?", "Die App schickt danach nichts mehr. Was schon bei Sniixx ist, bleibt dort — löschen kannst du es in Sniixx unter Verbindungen.", [
      { text: "Abbrechen", style: "cancel" },
      {
        text: "Entkoppeln",
        style: "destructive",
        onPress: () => {
          void beendeHcHintergrund()
            .then(() => entkoppelnHc())
            .then(() => {
              setKopplung(null);
              setZustand(leererHcZustand());
              setMeldung(null);
            });
        },
      },
    ]);
  }

  if (kopplung === undefined) {
    return (
      <SafeAreaView style={[s.seite, { backgroundColor: c.bg }]}>
        <ActivityIndicator color={c.brand} />
      </SafeAreaView>
    );
  }

  const fehlend = WICHTIG.filter((w) => zustand.freigaben.length > 0 && !zustand.freigaben.includes(w.f)).map((w) => w.label);

  return (
    <SafeAreaView style={[s.seite, { backgroundColor: c.bg }]}>
      <StatusBar style={dunkel ? "light" : "dark"} />
      <ScrollView contentContainerStyle={s.inhalt}>
        <Text style={[s.titel, { color: c.text }]}>Sniixx Sync</Text>
        <Datenschutz c={c} />

        {!kopplung ? (
          <View>
            <Text style={[s.absatz, { color: c.text }]}>
              Diese App liest, was deine Uhr-App in Health Connect ablegt (Samsung Health, Zepp, Mi Fitness, Fitbit …), und schickt es an dein Sniixx-Konto. Zum Koppeln öffnest du auf diesem Handy in Sniixx die Seite Verbindungen und tippst bei Health Connect auf „Auf diesem Handy koppeln“.
            </Text>
            <Text style={[s.absatz, { color: c.leise }]}>Oder du fügst den Kopplungs-Link hier ein:</Text>
            <TextInput
              value={linkEingabe}
              onChangeText={setLinkEingabe}
              placeholder="aicoach-sync://pair?token=…&url=…&p=android"
              placeholderTextColor={c.leise}
              autoCapitalize="none"
              autoCorrect={false}
              style={[s.eingabe, { color: c.text, borderColor: c.linie }]}
            />
            <Knopf label="Koppeln" onPress={() => void koppeln(linkEingabe)} farbe={c.brand} deaktiviert={!linkEingabe.trim()} />
            {meldung ? <Text style={[s.meldung, { color: c.warn }]}>{meldung}</Text> : null}
          </View>
        ) : ansicht === "protokoll" ? (
          <View>
            <Zeile label="Server" wert={kopplungKurz(kopplung)} c={c} />
            <Text style={[s.abschnitt, { color: c.leise }]}>Die letzten Läufe</Text>
            {zustand.protokoll.length === 0 ? <Text style={[s.absatz, { color: c.leise }]}>Noch kein Lauf.</Text> : null}
            {[...zustand.protokoll].reverse().map((e, i) => (
              <View key={`${e.at}-${i}`} style={[s.eintrag, { borderColor: c.linie }]}>
                <Text style={[s.eintragKopf, { color: c.text }]}>
                  {zeit(e.at)} · {e.trigger}
                  {e.dauerMs != null ? ` · ${(e.dauerMs / 1000).toFixed(1)} s` : ""}
                </Text>
                <Text style={[s.eintragText, { color: c.leise }]}>{e.ergebnis}</Text>
              </View>
            ))}
            <Knopf label="Zurück" onPress={() => setAnsicht("status")} farbe={c.brand} />
          </View>
        ) : (
          <View>
            <Zeile label="Server" wert={kopplungKurz(kopplung)} c={c} />
            <Zeile label="Zuletzt bestätigt" wert={zeit(zustand.letzterErfolgAt)} c={c} />
            <Zeile label="Angenommen gesamt" wert={String(zustand.gesamt)} c={c} />
            <Zeile label="Freigegeben" wert={zustand.freigaben.length === 0 ? "noch nichts" : fehlend.length === 0 ? "alles" : `es fehlt: ${fehlend.join(", ")}`} c={c} />
            <Zeile
              label="Hintergrund"
              wert={`${zustand.hintergrundLaeufe}× gelaufen${zustand.letzterHintergrundAt ? `, zuletzt ${zeit(zustand.letzterHintergrundAt)}` : ""}`}
              c={c}
            />
            {hinweise(zustand).map((w) => (
              <Text key={w} style={[s.meldung, { color: c.warn }]}>
                {w}
              </Text>
            ))}
            {meldung ? <Text style={[s.meldung, { color: c.text }]}>{meldung}</Text> : null}

            <Knopf label={beschaeftigt ? "Synchronisiert …" : "Jetzt synchronisieren"} onPress={() => void starte("manuell")} farbe={c.brand} deaktiviert={beschaeftigt} />
            <Knopf label="Alle freigeben" onPress={() => void freigeben()} farbe={c.brand} leicht />
            <Knopf label="Health Connect öffnen" onPress={() => openHealthConnectSettings()} farbe={c.leise} leicht />
            <Knopf label="Protokoll" onPress={() => setAnsicht("protokoll")} farbe={c.leise} leicht />
            <Knopf label="Entkoppeln" onPress={entkoppelnFragen} farbe={c.warn} leicht />
            <Text style={[s.klein, { color: c.leise }]}>
              Die App liest beim Öffnen und etwa alle 15 Minuten im Hintergrund, was in Health Connect neu ist, und schickt es an dein Sniixx-Konto. Damit Android sie nicht schlafen legt: in den App-Einstellungen unter Akku „Nicht eingeschränkt“ wählen (ältere Android-Versionen: „Nicht optimieren“). Auf dem Handy bleibt nichts davon.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Die Datenschutzerklaerung — zuoberst und immer sichtbar. Googles Regel fuer
 * Health Connect: wer im Freigabe-Dialog auf "Datenschutz" tippt, landet in
 * dieser App und muss die Erklaerung finden, und zwar dieselbe wie im Store.
 */
function Datenschutz({ c }: { c: Farben }) {
  return (
    <View style={[s.datenschutz, { borderColor: c.linie }]}>
      <Text style={[s.klein, { color: c.text, marginTop: 0 }]}>
        Datenschutz: Sniixx Sync liest deine Gesundheitsdaten aus Health Connect (Trainings, Schlaf, Puls, Körperwerte, Schritte) und schickt sie verschlüsselt an dein Sniixx-Konto. Dort wertet dein Coach sie aus, auch mit einem KI-Sprachmodell. Auf dem Handy wird nichts davon gespeichert, und nichts geht an Dritte zu Werbezwecken.
      </Text>
      <Pressable onPress={() => void Linking.openURL(DATENSCHUTZ_URL)} accessibilityRole="link" hitSlop={8}>
        <Text style={[s.klein, s.link, { color: c.brand }]}>Ganze Datenschutzerklärung</Text>
      </Pressable>
    </View>
  );
}

function Zeile({ label, wert, c }: { label: string; wert: string; c: Farben }) {
  return (
    <View style={[s.zeile, { borderColor: c.linie }]}>
      <Text style={[s.zeileLabel, { color: c.leise }]}>{label}</Text>
      <Text style={[s.zeileWert, { color: c.text }]}>{wert}</Text>
    </View>
  );
}

function Knopf({ label, onPress, farbe, deaktiviert, leicht }: { label: string; onPress: () => void; farbe: string; deaktiviert?: boolean; leicht?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={deaktiviert}
      style={({ pressed }) => [s.knopf, leicht ? { borderColor: farbe, borderWidth: 1 } : { backgroundColor: farbe }, (pressed || deaktiviert) && { opacity: 0.55 }]}
    >
      <Text style={[s.knopfText, { color: leicht ? farbe : "#ffffff" }]}>{label}</Text>
    </Pressable>
  );
}

// Dieselben Farben wie App.tsx — die Sync-App bekommt Signalrot spaeter fuer
// beide Plattformen zusammen (CLAUDE.md, Design).
type Farben = { bg: string; text: string; leise: string; linie: string; brand: string; warn: string };
const HELL: Farben = { bg: "#f6f7f5", text: "#171b19", leise: "#5d6661", linie: "#d9ded9", brand: "#2f7a4f", warn: "#a4551b" };
const DUNKEL: Farben = { bg: "#0f1412", text: "#eef1ee", leise: "#9aa39d", linie: "#26302b", brand: "#5cb37e", warn: "#e0955a" };

const s = StyleSheet.create({
  seite: { flex: 1, justifyContent: "center" },
  inhalt: { padding: 20, gap: 8 },
  titel: { fontSize: 26, fontWeight: "700", marginBottom: 12 },
  absatz: { fontSize: 15, lineHeight: 21, marginBottom: 8 },
  klein: { fontSize: 12, lineHeight: 17, marginTop: 16 },
  link: { textDecorationLine: "underline", marginTop: 6 },
  abschnitt: { fontSize: 12, letterSpacing: 1, textTransform: "uppercase", marginTop: 18, marginBottom: 4 },
  eingabe: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 14, marginBottom: 10 },
  meldung: { fontSize: 14, lineHeight: 20, marginTop: 8 },
  datenschutz: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 12, marginBottom: 12 },
  zeile: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  zeileLabel: { fontSize: 14, flexShrink: 0 },
  zeileWert: { fontSize: 14, textAlign: "right", flexShrink: 1 },
  knopf: { marginTop: 12, paddingVertical: 13, borderRadius: 10, alignItems: "center" },
  knopfText: { fontSize: 16, fontWeight: "600" },
  eintrag: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  eintragKopf: { fontSize: 14, fontWeight: "600" },
  eintragText: { fontSize: 13, lineHeight: 18 },
});
