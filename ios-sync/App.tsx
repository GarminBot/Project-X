// Die Oberflaeche der Sync-App — bewusst drei Ansichten und kein Navigations-
// paket: Koppeln, Status, Protokoll. Alles, was sie zeigt, kommt aus dem
// gespeicherten Zustand (speicher.ts); sie rechnet nichts selbst.

import { StatusBar } from "expo-status-bar";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, useColorScheme, View } from "react-native";
import { beendeHintergrund, starteHintergrund } from "./src/hintergrund";
import { falschePlattform, kopplungAus, kopplungKurz, type Kopplung } from "./src/kopplung";
import { leererZustand, letzterLesenderLauf, nachNeuerKopplung, type Zustand } from "./src/lauf";
import { entkoppeln, ladeKopplung, ladeZustand, speichereKopplung, speichereZustand } from "./src/speicher";
import { nachLauf, sync, syncLaeuft } from "./src/sync";
import type { WireFamilie } from "./src/wire";

type Ansicht = "status" | "protokoll";

/** Beim Oeffnen nur syncen, wenn der letzte Lauf so lange her ist. */
const VORDERGRUND_ABSTAND_MS = 5 * 60 * 1000;

const FAMILIEN: { key: WireFamilie; label: string }[] = [
  { key: "workout", label: "Trainings" },
  { key: "quantity", label: "Messwerte" },
  { key: "category", label: "Schlaf, Zyklus, Zustände" },
  { key: "characteristic", label: "Merkmale" },
];

function zeit(iso: string | null | undefined): string {
  if (!iso) return "noch nie";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unbekannt";
  const heute = new Date();
  const gleicherTag = d.toDateString() === heute.toDateString();
  const uhr = d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
  return gleicherTag ? `heute ${uhr}` : `${d.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" })} ${uhr}`;
}

/**
 * Der letzte Lauf, der lesen konnte — und ob danach nur noch gesperrte
 * Versuche kamen. Bis zum 01.10.2026 stand hier der letzte Versuch ueberhaupt:
 * morgens "05:53 — nichts Neues", obwohl das iPhone um 05:53 gesperrt war und
 * gar nichts lesen konnte. Das las sich als "um 5 Uhr synchronisiert".
 */
function letzterLaufText(z: Zustand): string {
  const { eintrag, danachGesperrt } = letzterLesenderLauf(z);
  const gesperrt = danachGesperrt > 0 ? ` · danach ${danachGesperrt}× gesperrt (iPhone gesperrt, nichts lesbar)` : "";
  if (!eintrag) return danachGesperrt > 0 ? `noch keiner${gesperrt}` : "noch nie";
  return `${zeit(eintrag.at)} — ${eintrag.ergebnis}${gesperrt}`;
}

function warnungen(z: Zustand, hkOk: boolean): string[] {
  const w: string[] = [];
  if (!hkOk) w.push("HealthKit ist auf diesem Gerät nicht verfügbar.");
  if (z.tokenUngueltig) w.push("Sniixx hat das Token abgewiesen — bitte in Sniixx unter Verbindungen neu koppeln.");
  const letzter = z.protokoll[z.protokoll.length - 1];
  if (letzter && /fehlgeschlagen|nicht erreichbar|Zeit(?:ue|ü)berschreitung/.test(letzter.ergebnis)) w.push(`Letzter Lauf: ${letzter.ergebnis}`);
  if (z.letzterErfolgAt && z.gesamtSamples === 0 && z.typesWanted.length > 0) {
    w.push("Verbunden, aber noch kein einziger Wert angekommen — Freigabe prüfen: Einstellungen › Datenschutz & Sicherheit › Health › Sniixx Sync.");
  }
  return w;
}

export default function App() {
  const dunkel = useColorScheme() === "dark";
  const c = dunkel ? DUNKEL : HELL;
  const [kopplung, setKopplung] = useState<Kopplung | null | undefined>(undefined);
  const [zustand, setZustand] = useState<Zustand>(leererZustand());
  const [ansicht, setAnsicht] = useState<Ansicht>("status");
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  const [linkEingabe, setLinkEingabe] = useState("");
  const [meldung, setMeldung] = useState<string | null>(null);
  const url = Linking.useURL();
  const verarbeitet = useRef<string | null>(null);

  const laden = useCallback(async () => {
    const [k, z] = await Promise.all([ladeKopplung(), ladeZustand()]);
    setKopplung(k);
    setZustand(z);
    return k;
  }, []);

  const starte = useCallback(async (trigger: "manuell" | "vordergrund") => {
    if (syncLaeuft()) return;
    setBeschaeftigt(true);
    setMeldung(null);
    try {
      const e = await sync(trigger);
      setZustand(e.zustand);
      if (trigger === "manuell") setMeldung(e.eintrag.ergebnis);
    } finally {
      setBeschaeftigt(false);
    }
  }, []);

  // Beim Start laden; wenn gekoppelt und der letzte Lauf alt ist, gleich syncen.
  useEffect(() => {
    void laden().then((k) => {
      if (k) void starte("vordergrund");
    });
    return nachLauf((e) => setZustand(e.zustand));
  }, [laden, starte]);

  // Beim Zurueckkehren in den Vordergrund: syncen, wenn genug Zeit vergangen ist.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active" || !kopplung) return;
      // Ein gesperrter Versuch zaehlt nicht: er konnte nichts lesen. Sonst
      // verhinderte die Aufgabe um 05:53 den Lauf beim Oeffnen um 05:56.
      const letzter = letzterLesenderLauf(zustand).eintrag;
      const alt = !letzter || Date.now() - new Date(letzter.at).getTime() > VORDERGRUND_ABSTAND_MS;
      if (alt) void starte("vordergrund");
    });
    return () => sub.remove();
  }, [kopplung, zustand.protokoll, starte]);

  // Der Kopplungs-Link: "Auf diesem iPhone koppeln" oeffnet die App damit.
  useEffect(() => {
    if (!url || verarbeitet.current === url) return;
    verarbeitet.current = url;
    void koppeln(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  async function koppeln(link: string) {
    const k = kopplungAus(link);
    if (!k) {
      setMeldung("Das ist kein gültiger Kopplungs-Link. Er beginnt mit aicoach-sync://pair?…");
      return;
    }
    // Ein Android-Code (p=android) gehoert zu einer anderen Verbindung beim
    // Server — jeder Lauf endete mit "Token ungueltig". Gleich hier sagen.
    const falsch = falschePlattform(k, "ios");
    if (falsch) {
      setMeldung(falsch);
      return;
    }
    await speichereKopplung(link);
    // Eine neue Kopplung hebt die Sperre nach einem abgewiesenen Token auf
    // (lauf.ts, nachNeuerKopplung) — sonst liefe der Start gleich darunter
    // wieder in "bitte neu koppeln".
    await speichereZustand(nachNeuerKopplung(await ladeZustand()));
    setKopplung(k);
    setLinkEingabe("");
    setMeldung(null);
    await starte("manuell");
    // Beim allerersten Koppeln lief starteHintergrund() ohne Kopplung ins
    // Leere — jetzt Aufgabe registrieren (die Abos folgen mit dem Nachbereiter).
    void starteHintergrund();
  }

  function entkoppelnFragen() {
    Alert.alert("Entkoppeln?", "Die App schickt danach nichts mehr. Was schon bei Sniixx ist, bleibt dort — löschen kannst du es in Sniixx unter Verbindungen.", [
      { text: "Abbrechen", style: "cancel" },
      {
        text: "Entkoppeln",
        style: "destructive",
        onPress: () => {
          void beendeHintergrund()
            .then(() => entkoppeln())
            .then(() => {
              setKopplung(null);
              setZustand(leererZustand());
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

  return (
    <SafeAreaView style={[s.seite, { backgroundColor: c.bg }]}>
      <StatusBar style={dunkel ? "light" : "dark"} />
      <ScrollView contentContainerStyle={s.inhalt}>
        <Text style={[s.titel, { color: c.text }]}>Sniixx Sync</Text>

        {!kopplung ? (
          <View>
            <Text style={[s.absatz, { color: c.text }]}>Diese App schickt deine Health-Daten an dein Sniixx-Konto. Dort wertet dein Coach sie aus, auch mit einem KI-Sprachmodell. Zum Koppeln öffnest du auf dem iPhone in Sniixx die Seite Verbindungen und tippst dort auf „Auf diesem iPhone koppeln“.</Text>
            <Text style={[s.absatz, { color: c.leise }]}>Oder du fügst den Kopplungs-Link hier ein:</Text>
            <TextInput
              value={linkEingabe}
              onChangeText={setLinkEingabe}
              placeholder="aicoach-sync://pair?token=…&url=…"
              placeholderTextColor={c.leise}
              autoCapitalize="none"
              autoCorrect={false}
              style={[s.eingabe, { color: c.text, borderColor: c.linie }]}
            />
            <Knopf label="Koppeln" onPress={() => void koppeln(linkEingabe)} farbe={c.brand} deaktiviert={!linkEingabe.trim()} />
            {meldung ? <Text style={[s.meldung, { color: c.warn }]}>{meldung}</Text> : null}
            <Text style={[s.klein, { color: c.leise }]}>Auf dem iPhone bleibt nur das Zugangs-Token im Schlüsselbund dieses Geräts. Gesundheitsdaten werden gelesen und gesendet, nie gespeichert.</Text>
            <DatenschutzLink c={c} />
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
                <Text style={[s.eintragText, { color: c.leise }]}>
                  {e.ergebnis}
                  {e.samples != null ? ` (${e.samples} gelesen)` : ""}
                </Text>
              </View>
            ))}
            <Knopf label="Zurück" onPress={() => setAnsicht("status")} farbe={c.brand} />
          </View>
        ) : (
          <View>
            <Zeile label="Server" wert={kopplungKurz(kopplung)} c={c} />
            <Zeile label="Letzter Lauf" wert={letzterLaufText(zustand)} c={c} />
            <Zeile label="Zuletzt bestätigt" wert={zeit(zustand.letzterErfolgAt)} c={c} />
            <Zeile label="Angenommen gesamt" wert={String(zustand.gesamtSamples)} c={c} />
            <Zeile label="Typen vom Server" wert={zustand.typesWanted.length ? `${zustand.typesWanted.length}${zustand.consentCycle ? " (inkl. Zyklus)" : ""}` : "noch keine"} c={c} />
            <Zeile
              label="Hintergrund"
              wert={
                zustand.hintergrundTypen.length === 0
                  ? "wird nach dem ersten Lauf eingerichtet"
                  : `${zustand.hintergrundTypen.length} Typen · ${zustand.hintergrundWecker}× geweckt${zustand.letzterHintergrundAt ? `, zuletzt ${zeit(zustand.letzterHintergrundAt)}` : ""}`
              }
              c={c}
            />

            <Text style={[s.abschnitt, { color: c.leise }]}>Zuletzt gesehen</Text>
            {FAMILIEN.map((f) => (
              <Zeile key={f.key} label={f.label} wert={zeit(zustand.zuletztGesehen[f.key])} c={c} />
            ))}

            {warnungen(zustand, true).map((w) => (
              <Text key={w} style={[s.meldung, { color: c.warn }]}>
                {w}
              </Text>
            ))}
            {meldung ? <Text style={[s.meldung, { color: c.text }]}>{meldung}</Text> : null}

            <Knopf label={beschaeftigt ? "Synchronisiert …" : "Jetzt synchronisieren"} onPress={() => void starte("manuell")} farbe={c.brand} deaktiviert={beschaeftigt} />
            <Knopf label="Protokoll" onPress={() => setAnsicht("protokoll")} farbe={c.leise} leicht />
            <Knopf label="Entkoppeln" onPress={entkoppelnFragen} farbe={c.warn} leicht />
            <Text style={[s.klein, { color: c.leise }]}>Die App liest beim Öffnen, was seit dem letzten Lauf neu ist, und schickt es an dein Sniixx-Konto; dort wertet dein Coach es aus, auch mit einem KI-Sprachmodell. Im Hintergrund weckt iOS sie bei neuen Health-Daten — aber nur, solange das iPhone entsperrt war und die App nicht weggewischt wurde. Auf dem iPhone bleibt nichts davon.</Text>
            <DatenschutzLink c={c} />
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Die Datenschutzerklaerung, einen Tipp entfernt — Apple verlangt sie IN der
 * App, nicht nur im Store-Eintrag (Richtlinie 5.1.1(i)), und dass die
 * Auswertung durch ein KI-Modell offen gesagt wird (5.1.2(i)). Die Adresse
 * gilt vor und nach dem Domainwechsel: die Rechtstexte liegen auf sniixx.com.
 */
const DATENSCHUTZ_URL = "https://sniixx.com/datenschutz";

function DatenschutzLink({ c }: { c: Farben }) {
  return (
    <Pressable onPress={() => void Linking.openURL(DATENSCHUTZ_URL)} accessibilityRole="link" hitSlop={8}>
      <Text style={[s.klein, s.link, { color: c.brand }]}>Datenschutz: was mit deinen Daten geschieht</Text>
    </Pressable>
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

type Farben = { bg: string; text: string; leise: string; linie: string; brand: string; warn: string };
const HELL: Farben = { bg: "#f6f7f5", text: "#171b19", leise: "#5d6661", linie: "#d9ded9", brand: "#2f7a4f", warn: "#a4551b" };
const DUNKEL: Farben = { bg: "#0f1412", text: "#eef1ee", leise: "#9aa39d", linie: "#26302b", brand: "#5cb37e", warn: "#e0955a" };

const s = StyleSheet.create({
  seite: { flex: 1, justifyContent: "center" },
  inhalt: { padding: 20, gap: 8 },
  titel: { fontSize: 26, fontWeight: "700", marginBottom: 12 },
  absatz: { fontSize: 15, lineHeight: 21, marginBottom: 8 },
  klein: { fontSize: 12, lineHeight: 17, marginTop: 16 },
  link: { textDecorationLine: "underline", marginTop: 10 },
  abschnitt: { fontSize: 12, letterSpacing: 1, textTransform: "uppercase", marginTop: 18, marginBottom: 4 },
  eingabe: { borderWidth: 1, borderRadius: 8, padding: 12, fontSize: 14, marginBottom: 10 },
  meldung: { fontSize: 14, lineHeight: 20, marginTop: 8 },
  zeile: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth },
  zeileLabel: { fontSize: 14, flexShrink: 0 },
  zeileWert: { fontSize: 14, textAlign: "right", flexShrink: 1 },
  knopf: { marginTop: 12, paddingVertical: 13, borderRadius: 10, alignItems: "center" },
  knopfText: { fontSize: 16, fontWeight: "600" },
  eintrag: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  eintragKopf: { fontSize: 14, fontWeight: "600" },
  eintragText: { fontSize: 13, lineHeight: 18 },
});
