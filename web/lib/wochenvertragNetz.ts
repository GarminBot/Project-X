// Das letzte Netz des Wochenvertrags: fehlt einer ausgeplanten Woche die Kraft,
// traegt der Code eine Erhaltungseinheit ein.
//
// ── WARUM CODE UND NICHT NOCH EIN PROMPT-SATZ ───────────────────────────────
// Der Audit vom 10.11.2026 zaehlte es: Kraft ist bei Coach-Plaenen eine Bitte an
// drei Modellaufrufe. Mit einer Skelett-Rolle "athletik" fehlte sie in 15 von 15
// Wochen nie, ohne in 9 von 28 Wochen (32 %). Der Prompt allein reichte nicht —
// ein Satz in einem Kontext von 107'000 Tokens ist keine Zusage. Der Coach
// entscheidet weiter, WO und WIE die Kraft liegt (er bekommt die Zahl, die ihm
// fehlte, in Kontext und Zweitversuch); das Netz greift erst, wenn nach allen
// Versuchen weniger als die Untergrenze in einer ausgeplanten Woche stehen: null
// Einheiten, bei Fitness weniger als zwei (R-157). "Kraft nie auf
// null" ist nach dem Framework (R-66, R-68, Evidenzgrad A) eine Sicherheits-
// grenze, keine Abwaegung.
//
// EINE Auswahl, zwei Wege des Eintragens — damit sie nicht auseinanderlaufen:
//   - der Neuaufbau (auch die Wochenplanung) rechnet vor dem Schreiben auf der
//     Zeilenliste (netzFuerNeuaufbau),
//   - der Planlauf schreibt nachts einzelne Zeilen (ergaenzeKraftNetz), etwa wenn
//     im Chat die einzige Kraft einer Woche gestrichen wurde.
// Beide lesen dieselbe Bilanz (lib/planSanity.ts wochenBilanzenFuer) und denselben
// Inhalt (lib/wochenvertrag.ts kraftNetzInhalt).
//
// Was das Netz NICHT tut: einen Tag anfassen, den der Athlet vereinbart hat (Pin),
// einen festen Termin, einen Tag mit einer Verabredung oder einem Clublauf, eine
// harte oder lange Einheit, einen Doppeltag. Und es
// greift nicht, wenn die Woche eine Ausnahme hat (Krankheit, Lager) oder der
// Athlet "keine Kraft" vereinbart hat (SkelettWochenregel mit min 0).

import { deletePlannedWorkoutByDate, getActivities, getAthleteProfile, getPastPlannedWorkouts, getPlannedWorkouts, getPlannedWorkoutsByDate, getRaces, getRennserien, setPlannedWorkout } from "./repo";
import { ladeGemeinsameTermine } from "./partnerRepo";
import { aktiveTerminTage, istAktiv, type GemeinsamerTermin } from "./partnerTermine";
import { gemachteSlots } from "./beschwerden";
import { heuteGemachtAus } from "./heuteGemacht";
import { ladeKrankheitsLage } from "./krankheitLaden";
import { krankheitsFenster, wendeKrankheitAn } from "./krankheitSperre";
import { baueWochenKontext } from "./planPruefKontext";
import { abstandKontextAus, kraftKontextAus, regelLageAus, umfangKontextAus, wochenBilanzenFuer, type PruefbarerTag } from "./planSanity";
import { umfangVorgegeben } from "./makroplan";
import { alleUmfangsVerstoesse, kuerzeAufGrenze, kuerzeImAufbau, sportSchnitte, type Kuerzung } from "./lastJeSportart";
import { kuerzeUmfang } from "./lastKuerzung";
import { laufendeMassnahme } from "./massnahmeHorizont";
import { abstandsVerstoesse, erzwingeAbstand } from "./harteTage";
import { erzwingeKraftAbstand, kraftVerstoesse, streicheKraftAmFahrtag, type KraftVerstoss } from "./kraftAbstand";
import { testOhneZielwert, zielwerteImTest } from "./testOhneZiel";
import { einheitPasst, fragtVorKuerzen, setzeRegelnDurch } from "./festeRegelnPruefung";
import { regelText } from "./festeRegeln";
import { verlegeReiz } from "./reizVerlegen";
import { verfallOhnePlatz } from "./reizVerfall";
import { tauscheImPlan } from "./planTauschAblauf";
import { zielwertBefunde } from "./zielBaender";
import { kontrollwertBefunde, ohneUnpassendes } from "./kontrollwert";
import { zonenGrenzenBpm } from "./healthkit/workoutDetail";
import { sichtbareSchwellen } from "./thresholds";
import { sportFamilie } from "./sportFamilie";
import { KURZAUFZEICHNUNG_MIN } from "./analyticsShaping";
import { istSprintPivotSport } from "./kraftphase";
import { LAST_ZEILEN } from "./trainingLoad";
import { standText, wochenStand } from "./wochenStand";
import { imAufbau, SCHNITT_FENSTER_WOCHEN } from "./wochenumfang";
import { shiftIsoDate, weekdayShortZurich, wochenMontag } from "./time";
import { WOCHENREGEL_MAX, kraftBefund, kraftNetzInhalt, kraftNetzTag, langerLaufBefund, sportBefunde, type NetzKandidat } from "./wochenvertrag";
import type { PlanOperation } from "./planAenderung";
import type { NormalisierbarerTag } from "./planNormalize";
import { ladeBestaetigteWochen, mitPlanProtokoll, vermerkeVerfall } from "./planProtokoll";
import { LEICHTE_KRAFT_TITEL, leichteKraftStatt, lockerStattHart } from "./ersatzEinheit";
import type { Wiedereinstieg } from "./wiedereinstieg";
import type { FundamentSteuerung } from "./fundament";

export { LEICHTE_KRAFT_MAX_MIN, LEICHTE_KRAFT_TITEL, leichteKraftStatt, lockerStattHart } from "./ersatzEinheit";

type Geladen = Awaited<ReturnType<typeof ladeNetzKontext>>;

/** Die Eingaben, die das Netz neben dem Plan braucht — eine Stelle fuer beide Wege. */
async function ladeNetzKontext(userId: string, heute: string) {
  const [profile, races, activities, krankheit, rennserien, bestaetigteWochen] = await Promise.all([
    getAthleteProfile(userId),
    getRaces(userId),
    getActivities(userId, LAST_ZEILEN),
    ladeKrankheitsLage(userId, heute),
    // R-85: in der MX-Rennserie keine Entlastungswoche — dasselbe Soll wie die Planung.
    getRennserien(userId),
    ladeBestaetigteWochen(userId, heute),
  ]);
  return { profile, races, activities, rennserien, krankheit, bestaetigteWochen };
}

const alsPruefbar = (w: {
  date: string;
  title: string;
  detail?: string | null;
  durationMin?: number | null;
  arbeitMin?: number | null;
  sessionTyp?: string | null;
  slot?: string | null;
  startTime?: string | null;
  pinned?: boolean | null;
  outcome?: string | null;
}): PruefbarerTag => ({
  date: w.date,
  title: w.title,
  detail: w.detail ?? "",
  durationMin: w.durationMin,
  arbeitMin: w.arbeitMin,
  sessionTyp: w.sessionTyp,
  slot: w.slot,
  startTime: w.startTime,
  pinned: w.pinned,
  outcome: w.outcome,
});

/**
 * Der Inhalt folgt der Kraftphase, die der Pruef-Kontext gerechnet hat: in der
 * Wettkampfphase heisst die Einheit Erhaltung, fuer Einsteiger und in der
 * anatomischen Anpassung (erste Wochen, Wiedereinstieg) sind es leichte Lasten.
 * Vorher stand hier immer "Basis" mit schweren Saetzen.
 */
function inhaltFuer(g: Geladen, phase: string | null | undefined, vorHart = false) {
  const sport = g.profile.sport ?? null;
  return kraftNetzInhalt({
    sprintPivot: sport != null && istSprintPivotSport(sport),
    erhalt: phase === "erhalt",
    leicht: g.profile.level === "einsteiger" || phase === "anatomisch",
    vorHart,
  });
}



/** Was an einem Tag steht, dessen einzige Zeile eine gestrichene Krafteinheit war: gefahren ist er schon. */
const TAG_OHNE_KRAFT = { title: "Ruhetag", detail: "Kein weiteres Training an diesem Tag.", sessionTyp: "ruhe", durationMin: 0 } as const;

/**
 * Welche Krafteinheiten am Fahrtag der Code nicht streicht, ausser den vereinbarten: die Kraft
 * einer Verabredung, und die von heute, wenn sie schon aufgezeichnet ist. Anders als beim
 * Abstand harter Tage schuetzt eine Aufzeichnung von heute allein nicht — sie IST meist die
 * Fahrt, nach der die Kraft nicht mehr stehen soll (der Fall vom 22.12.2026).
 */
function kraftStehtFest(g: Geladen, termine: readonly GemeinsamerTermin[], heute: string): (datum: string) => boolean {
  const kraftTermine = new Set(termine.filter((t) => istAktiv(t) && t.typ === "kraft").map((t) => t.datum));
  const heuteGehoben = g.activities.some((e) => e.date === heute && e.durationMin >= KURZAUFZEICHNUNG_MIN && sportFamilie(e.type, e.title) === "kraft");
  return (d) => kraftTermine.has(d) || (d === heute && heuteGehoben);
}

/**
 * Neuaufbau: das Netz auf die fertige, normalisierte Zeilenliste anwenden, BEVOR
 * geschrieben wird. Zeilen mit `id` sind vereinbart (gepinnt) und bleiben stehen.
 *
 * Wirft nie: ein Fehler hier darf den bezahlten Plan nicht verlieren, dann
 * kommt die Liste unveraendert zurueck.
 */
export async function netzFuerNeuaufbau<T extends NormalisierbarerTag>(
  userId: string,
  normalisiert: T[],
  heute: string,
  /** Die vergangenen Planzeilen (bis 21 Tage) — fuer den Anfang der laufenden Woche. */
  vergangen: Parameters<typeof alsPruefbar>[0][],
  /** Die gemeinsamen Termine im Fenster, wie der Neuaufbau sie fuer die Normalisierung geladen hat. */
  termine: readonly GemeinsamerTermin[] = [],
): Promise<{ zeilen: T[]; eingetragen: string[]; verlegt: string[]; abstand: string[]; kraft: string[]; gekuerzt: string[]; umfang: string[]; test: string[]; kontrolle: string[]; wiedereinstieg: Wiedereinstieg | null; fundament: FundamentSteuerung | null }> {
  try {
    const g = await ladeNetzKontext(userId, heute);
    // DIE ZEILEN VOR DEM FENSTER. Die Wochenplanung am Sonntagabend plant ab Montag: der
    // Sonntag steht dann weder im Vorschlag noch davor, und schwere Kraft am Sonntag vor
    // Intervallen am Montag blieb unbemerkt (Pruefer-Befund 16.11.2026). Davor ist alles
    // vor dem ersten Tag des Fensters, mindestens alles vor heute.
    const fensterAb = normalisiert.reduce((m, w) => (w.date < m ? w.date : m), "9999-12-31");
    const davorBis = fensterAb !== "9999-12-31" && fensterAb > heute ? fensterAb : heute;
    const davor = vergangen.filter((w) => w.date < davorBis);
    const pruef = baueWochenKontext({
      profile: g.profile,
      races: g.races,
      heute,
      vergangen: davor.map((w) => ({ ...w, detail: w.detail ?? "" })),
      aktivitaeten: g.activities,
      krankheit: g.krankheit,
      terminTage: aktiveTerminTage(termine),
      rennserien: g.rennserien,
      bestaetigteWochen: g.bestaetigteWochen,
    });
    // ── ABSTAND GEHT VOR ANZAHL (lib/harteTage.ts) ────────────────────────
    //
    // ZUERST, vor der Kraft: liegt nach Auftrag und Zweitversuch immer noch eine
    // harte Einheit zu dicht an einem harten Tag, kommt sie auf einen anderen Tag
    // derselben Woche (lib/reizVerlegen.ts). Gibt es keinen, wird sie eine lockere, und
    // der Verfall steht mit Grund im Protokoll (lib/reizVerfall.ts). Vereinbarte
    // Zeilen (id), feste Termine und die Einheit einer Verabredung bleiben stehen —
    // dann weicht die andere Seite, und stehen beide fest, meldet es /plan dem
    // Athleten. Das Kraft-Netz darunter rechnet schon mit dem Ergebnis.
    const terminTage = new Set(aktiveTerminTage(termine));
    // Was heute schon aufgezeichnet ist, schreibt die Regel nicht um: die Einheit ist
    // gelaufen, und eine "lockere" Zeile an ihrer Stelle waere falsch.
    const heuteGemacht = g.activities.some((e) => e.date === heute && e.durationMin >= KURZAUFZEICHNUNG_MIN);
    const abstandK = abstandKontextAus(pruef.kontext);
    // Hilfsfelder dieser Rechnung, sie gehen nicht in die Datenbank. `verfall` haengt an der Zeile,
    // damit der Vermerk mitwandert, wenn ein spaeterer Tausch sie auf einen anderen Tag legt.
    type Rechenzeile = T & { fest?: boolean; verfall?: string };
    const ohneFest = (w: Rechenzeile): Rechenzeile => {
      const kopie = { ...w };
      delete kopie.fest;
      return kopie;
    };
    const verfaellt = (w: Rechenzeile, warum: "abstand" | "regel"): Rechenzeile => ({ ...lockerStattHart(w), verfall: verfallOhnePlatz(w.date, w.title, warum) });
    const entschaerft = abstandK
      ? erzwingeAbstand(
          normalisiert.map((w): Rechenzeile => ({ ...w, fest: w.id != null || terminTage.has(w.date) || (heuteGemacht && w.date === heute) })),
          abstandK,
          (w) => verfaellt(w, "abstand"),
          davor.map((w) => ({ date: w.date, title: w.title, detail: w.detail ?? "", sessionTyp: w.sessionTyp, arbeitMin: w.arbeitMin, outcome: w.outcome })),
          (zeilen, datum, behoben) => verlegeReiz(zeilen, datum, pruef.kontext, behoben),
        )
      : null;
    let basis: Rechenzeile[] = entschaerft ? entschaerft.zeilen.map(ohneFest) : [...normalisiert];
    const abstand = (entschaerft?.geaendert ?? []).map((x) => `${x.datum} ("${x.vorher}")`);
    const verlegt = (entschaerft?.schritte ?? []).flatMap((s) => (s.art === "verlegt" ? [`${s.datum} → ${s.weg.auf} ("${s.vorher}")`] : []));

    // ── KEINE KRAFT AM FAHRTAG (lib/kraftAbstand.ts) ──────────────────────
    //
    // VOR dem Kraft-Netz: was hier wegfaellt, fehlt der Woche, und das Netz legt es auf einen
    // Tag ohne Motorrad. Danach gestrichen, bliebe die Woche ohne Kraft.
    const kraftK = kraftKontextAus(pruef.kontext);
    const kraftFest = kraftStehtFest(g, termine, heute);
    const ohneFahrtagKraft = kraftK ? streicheKraftAmFahrtag(basis.map((w) => ({ ...w, fest: w.id != null || kraftFest(w.date) })), kraftK) : null;
    const amFahrtag = ohneFahrtagKraft?.gestrichen ?? [];
    if (ohneFahrtagKraft && amFahrtag.length > 0) {
      basis = ohneFahrtagKraft.zeilen.map(ohneFest);
      for (const d of new Set(amFahrtag.map((x) => x.datum))) {
        if (basis.some((w) => w.date === d)) continue;
        const neu: NormalisierbarerTag = { date: d, day: weekdayShortZurich(d), watchEligible: false, slot: "ganztags", ...TAG_OHNE_KRAFT };
        basis.push(neu as T);
      }
    }


    // ── DIE FESTEN REGELN DES ATHLETEN (lib/festeRegeln.ts) ───────────────
    //
    // An derselben Stelle und aus demselben Grund vor dem Kraft-Netz. Es fragt die Regeln selbst
    // (wochenBilanzenFuer, kraftVerboten) und legt die Kraft auf einen Tag, an dem sie halten.
    const regelStreichungen: string[] = [];
    const eigeneRegeln = g.profile.trainingSkeleton?.festeRegeln;
    if (eigeneRegeln?.length) {
      const schwellen = sichtbareSchwellen(g.profile.performanceSettings);
      const r = setzeRegelnDurch(
        basis.map((w): Rechenzeile => ({
          ...w,
          fest: w.id != null || terminTage.has(w.date) || (heuteGemacht && w.date === heute && !einheitPasst(w, "kraft")),
        })),
        eigeneRegeln,
        { ...regelLageAus(pruef.kontext, heute), puls: { lauf: zonenGrenzenBpm(schwellen, "run"), rad: zonenGrenzenBpm(schwellen, "ride") } },
        {
          leichteKraft: (w) => leichteKraftStatt(w, { art: "folgetag" }),
          // Ein ausgeschlossener Test wird auch locker, aber nicht aus Platzmangel.
          locker: (w, regel) => (regel.art === "ohne" ? lockerStattHart(w) : verfaellt(w, "regel")),
          verlege: (zeilen, datum, behoben) => verlegeReiz(zeilen, datum, pruef.kontext, behoben),
        },
        davor,
      );
      if (r.geaendert.length > 0) {
        basis = r.zeilen.map(ohneFest);
        for (const x of r.geaendert) {
          regelStreichungen.push(`${x.datum} ("${x.vorher}", ${x.weg ? `verlegt auf ${x.weg.auf}` : x.was}: ${regelText(x.regel)})`);
          if (x.was !== "gestrichen" || basis.some((w) => w.date === x.datum)) continue;
          const neu: NormalisierbarerTag = { date: x.datum, day: weekdayShortZurich(x.datum), watchEligible: false, slot: "ganztags", ...TAG_OHNE_KRAFT, detail: "Kein Training an diesem Tag." };
          basis.push(neu as T);
        }
      }
    }

    // Was keinen anderen Tag fand, steht mit Grund im Protokoll (lib/planProtokoll.ts).
    basis = basis.map((w) => {
      if (w.verfall == null) return w;
      vermerkeVerfall(w.date, w.verfall);
      const kopie = { ...w };
      delete kopie.verfall;
      return kopie;
    });

    // ── EIN LEISTUNGSTEST OHNE ZIELWERT (lib/testOhneZiel.ts) ─────────────
    //
    // Was nach Auftrag und Zweitversuch noch als Zielwert im Test steht, faellt aus dem
    // Text; Strecke, Tageszeit und Protokoll bleiben. Vereinbarte Zeilen (id), der Tag
    // einer Verabredung und ein heute schon gelaufener Tag bleiben, wie sie sind.
    const test: string[] = [];
    basis = basis.map((w) => {
      if (w.id != null || terminTage.has(w.date) || (heuteGemacht && w.date === heute)) return w;
      const bereinigt = testOhneZielwert(w);
      if (bereinigt == null) return w;
      test.push(`${w.date} ("${w.title}")`);
      return { ...w, detail: bereinigt };
    });

    // ── VORGABE UND KONTROLLWERT PASSEN ZUSAMMEN (lib/kontrollwert.ts, R-149) ──
    //
    // Ist der Puls bei diesem Tempo nach Auftrag und Zweitversuch immer noch nicht unter dem
    // Deckel zu halten, faellt eine der beiden Zahlen aus dem Text. Dieselben Zeilen bleiben stehen.
    const kontrolle: string[] = [];
    const kontrollK = pruef.kontext.kontrolle;
    if (kontrollK) {
      const haupt = sportFamilie(pruef.kontext.sport ?? undefined);
      basis = basis.map((w) => {
        if (w.id != null || terminTage.has(w.date) || (heuteGemacht && w.date === heute)) return w;
        const bereinigt = ohneUnpassendes(w, kontrollK, haupt);
        if (bereinigt == null) return w;
        kontrolle.push(`${w.date} ("${w.title}")`);
        return { ...w, detail: bereinigt };
      });
    }

    let zeilen: T[] = [...basis];
    const eingetragen: string[] = [];
    const zaehle = () =>
      wochenBilanzenFuer(
        zeilen.map((w) => alsPruefbar({ ...w, pinned: w.id != null })),
        pruef.kontext,
      );
    let bilanzen = zaehle();
    for (const { montag } of bilanzen) {
      // Bis die Untergrenze steht oder kein Tag mehr passt: bei Fitness sind es zwei (R-157).
      // Nach jeder Einheit neu gezaehlt, damit die naechste Abstand zu ihr haelt.
      for (let i = 0; i < WOCHENREGEL_MAX; i++) {
        const b = bilanzen.find((x) => x.montag === montag);
        // Nur eine ausgeplante Woche: eine Woche, die noch nicht ganz geplant ist,
        // plant die naechste Wochenplanung mit ihrem Auftrag samt Kraft.
        const kand = b && b.sonntag >= heute && b.vollstaendig ? kraftNetzTag(b) : null;
        if (!kand) break;
        // Am Tag vor einer Schwelle nur die leichte Fassung, Kraft-Abstand (lib/kraftAbstand.ts).
        zeilen = ersetzeZeile(zeilen, kand, inhaltFuer(g, pruef.kontext.kraftphase, kand.vorSchwelle === true));
        eingetragen.push(`${kand.datum} (${kand.modus})`);
        bilanzen = zaehle();
      }
    }

    // ── SCHWERE BEINKRAFT UND DIE HARTE EINHEIT (lib/kraftAbstand.ts) ──────
    //
    // Nach dem Abstand (er kann die harte Einheit locker gemacht haben, dann ist die
    // Kraft davor wieder in Ordnung) und NACH dem Kraft-Netz: was das Netz eintraegt,
    // haelt dieselbe Regel (bis zum 16.11. lief die Sicherung davor und sah die Kraft des
    // Netzes nie). Die schwere Krafteinheit wird eine leichte mit moderater Beinarbeit
    // und bleibt eine Krafteinheit. Die harte Einheit fasst diese Sicherung nie an.
    const kraftEntschaerft = kraftK
      ? erzwingeKraftAbstand(
          zeilen.map((w) => ({ ...w, fest: w.id != null || terminTage.has(w.date) || (heuteGemacht && w.date === heute) })),
          kraftK,
          leichteKraftStatt,
          davor.map((w) => ({ date: w.date, title: w.title, detail: w.detail ?? "", sessionTyp: w.sessionTyp, arbeitMin: w.arbeitMin, slot: w.slot, startTime: w.startTime, outcome: w.outcome })),
        )
      : null;
    if (kraftEntschaerft) zeilen = kraftEntschaerft.zeilen.map(ohneFest);
    const kraft = [
      ...amFahrtag.map((x) => `${x.datum} ("${x.vorher}", am Fahrtag gestrichen)`),
      ...regelStreichungen,
      ...(kraftEntschaerft?.geaendert ?? []).map((x) => `${x.datum} ("${x.vorher}")`),
    ];
    // Der gerechnete Wiedereinstieg und die Fundamentphase gehen mit zurueck: der
    // Neuaufbau prueft damit das Phasen-Label, ohne die Aktivitaeten ein zweites Mal zu
    // laden — gegen dieselbe Steuerung, die er als Auftrag gelesen hat.
    // ── ZU VIEL IN EINER SPORTART MIT STOSSBELASTUNG (lib/lastJeSportart.ts, R-128) ──
    //
    // Nach Auftrag und Zweitversuch: der Umfang weicht zuerst, und zwar in Minuten lockerer Einheiten.
    // Ganz am Schluss, damit auch zaehlt, was die Netze darueber locker gemacht haben.
    // Eine Woche, die sein Trainer oder er selbst vorgibt, kuerzt der Code nicht (R-127) — ausser im
    // Aufbau nach einer Krankheit: dort haelt er auch den ganzen Umfang.
    const umfangK = umfangKontextAus(pruef.kontext);
    const makroplan = g.profile.trainingSkeleton?.makroplan;
    const gekuerzt: string[] = [];
    if (umfangK) {
      const steht = (w: { id?: unknown; date: string }) => w.id != null || terminTage.has(w.date) || (heuteGemacht && w.date === heute);
      const vorgegeben = (w: { date: string }) => umfangVorgegeben(makroplan, w.date) && imAufbau(wochenMontag(w.date), umfangK.rueckkehr).length === 0;
      const uebernimm = (k: { zeilen: typeof zeilen; gekuerzt: Kuerzung[] }) => {
        zeilen = k.zeilen;
        gekuerzt.push(...k.gekuerzt.map((x) => `${x.datum} ("${x.titel}") ${x.von} → ${x.auf} Min`));
      };
      const mitText = () => zeilen.map((w) => ({ ...w, detail: w.detail ?? "" }));
      // Zuerst, was die Krankheits-Sperre ohnehin herausnimmt (lib/krankheitSperre.ts): zaehlten ihre
      // Tage noch mit, wuerden die Tage danach um Minuten kuerzer, die gar nicht mehr im Plan stehen.
      // Der Neuaufbau wendet sie vor dem Schreiben nochmals an, dann auch auf Ersatzeinheiten.
      if (krankheitsFenster(g.krankheit, heute)) {
        const gemacht = gemachteSlots(mitText(), { heute, hauptsport: g.profile.sport, heuteGemacht: heuteGemachtAus(g.activities, heute) });
        zeilen = wendeKrankheitAn(mitText(), g.krankheit, { heute, gemacht }).zeilen;
      }
      if (umfangK.jeSportart) uebernimm(kuerzeAufGrenze(mitText(), umfangK.jeSportart, heute, (w) => steht(w) || vorgegeben(w)));
      uebernimm(kuerzeImAufbau(mitText(), umfangK, steht));
    }
    // ── EINE MASSNAHME DER LASTPRUEFUNG GILT NOCH (lib/lastKuerzung.ts, R-128) ──
    //
    // Sie gilt sieben Tage. Faellt eine Planung hinein (die Wochenplanung am Sonntag, ein Ereignis),
    // nimmt der Code hier denselben Umfang heraus: mit dem neuen Plan stuende er sonst wieder da.
    // Nur der Umfang. Dichte und Intensitaet aendert die Lastpruefung selbst, einmal.
    // Will er vor jeder Kuerzung gefragt werden, hat auch sie nichts gekuerzt, sondern gefragt.
    const massnahme = fragtVorKuerzen(eigeneRegeln, heute) ? null : laufendeMassnahme(g.profile.lastMassnahme, heute);
    if (massnahme) {
      const morgen = shiftIsoDate(heute, 1);
      const u = kuerzeUmfang(
        zeilen.map((w) => ({ ...w, detail: w.detail ?? "" })),
        {
          von: fensterAb > morgen ? fensterAb : morgen,
          bis: massnahme.bis,
          gemachtProTag: umfangK?.vergangenProTag ?? new Map(),
          istFest: (w) => w.id != null || terminTage.has(w.date) || umfangVorgegeben(makroplan, w.date) || umfangK?.bestaetigt?.(wochenMontag(w.date)) != null,
          ausgenommenAm: umfangK?.ausgenommenAm,
        },
      );
      zeilen = u.zeilen;
      gekuerzt.push(...u.gekuerzt.map((x) => `${x.datum} ("${x.titel}") ${x.von} → ${x.auf} Min, Lastpruefung vom ${massnahme.am}`));
    }
    // Der Wochenumfang ueber alle Sportarten wird sonst nur NACHGEZAEHLT — fuer das Protokoll.
    const umfang = umfangK ? alleUmfangsVerstoesse(zeilen.map((w) => ({ ...w, pinned: w.id != null })), umfangK).filter((v) => v.hart).map((v) => v.text) : [];
    return { zeilen, eingetragen, verlegt, abstand, kraft, gekuerzt, umfang, test, kontrolle, wiedereinstieg: pruef.wiedereinstieg, fundament: pruef.fundament };
  } catch (err) {
    console.error(`Wochenvertrag-Netz (Neuaufbau) ${userId}:`, err);
    return { zeilen: normalisiert, eingetragen: [], verlegt: [], abstand: [], kraft: [], gekuerzt: [], umfang: [], test: [], kontrolle: [], wiedereinstieg: null, fundament: null };
  }
}

function ersetzeZeile<T extends NormalisierbarerTag>(
  zeilen: T[],
  kand: NetzKandidat,
  inhalt: ReturnType<typeof kraftNetzInhalt>,
): T[] {
  // Nur ungepinnte Zeilen (ohne id) des Tages gehen weg — der Kandidat ist so gewaehlt,
  // dass das genau die Ruhe- bzw. die lockere Einheit ist.
  const rest = kand.modus === "leer" ? zeilen : zeilen.filter((z) => !(z.date === kand.datum && z.id == null));
  const neu: NormalisierbarerTag = {
    date: kand.datum,
    day: weekdayShortZurich(kand.datum),
    title: inhalt.title,
    detail: inhalt.detail,
    watchEligible: false,
    slot: "ganztags",
    sessionTyp: inhalt.sessionTyp,
    durationMin: inhalt.durationMin,
  };
  return [...rest, neu as T];
}

/** Der Stand in der Datenbank als Wochenbilanz — eine Stelle fuer das naechtliche Netz, das Edit-Werkzeug und die Vorpruefung (lib/planAenderungNetz.ts). */
export async function ladeBilanzen(userId: string, heute: string) {
  const g = await ladeNetzKontext(userId, heute);
  const [rows, termine] = await Promise.all([
    getPlannedWorkouts(userId),
    // Ohne die Termine kein Netz: lieber eine Nacht spaeter als eine Kraft auf dem Tag
    // einer Verabredung. Der Aufrufer faengt den Fehler ab.
    ladeGemeinsameTermine(userId, heute, shiftIsoDate(heute, 20)),
  ]);
  const pruef = baueWochenKontext({
    profile: g.profile,
    races: g.races,
    heute,
    vergangen: rows.filter((w) => w.date < heute).map((w) => ({ ...w, detail: w.detail ?? "" })),
    aktivitaeten: g.activities,
    krankheit: g.krankheit,
    terminTage: aktiveTerminTage(termine),
    rennserien: g.rennserien,
    bestaetigteWochen: g.bestaetigteWochen,
  });
  // EIN PLATZHALTER AUS DEM STANDARDPLAN IST KEINE PLANUNG (CLAUDE.md, Regel 1): die
  // naechste Wochenplanung ersetzt diese Tage. Zaehlten sie mit, galt eine Woche
  // voller Saatzeilen als "ausgeplant", und das Netz ueberschrieb einen Platzhalter —
  // die Zeile hiess danach "coach". Eine Saat-Kraft galt umgekehrt als erfuellt
  // (Pruefer-Befund 11.11.2026).
  const geplant = rows.filter((w) => w.date >= heute && w.herkunft !== "standard");
  const bilanzen = wochenBilanzenFuer(geplant.map(alsPruefbar), pruef.kontext);
  return { g, rows, pruef, bilanzen, termine };
}

/**
 * Der Schnitt je Sportart mit Stossbelastung fuer die Analyse-Seite, aus demselben Kontext wie die
 * Pruefung (R-128: «Jede Kuerzung nennt die Zahl, die auch in der App steht»). Die Krankheit gehoert
 * dazu: ihre Wochen zaehlen nicht zum Schnitt. Termine veraendern ihn nicht.
 */
export async function ladeSportSchnitte(
  userId: string,
  a: { profile: Geladen["profile"]; races: Geladen["races"]; aktivitaeten: Geladen["activities"]; heute: string; bis?: string | null },
): Promise<{ wort: string; minuten: number }[]> {
  const [vergangen, rennserien, krankheit] = await Promise.all([
    getPastPlannedWorkouts(userId, shiftIsoDate(a.heute, -7 * (SCHNITT_FENSTER_WOCHEN + 1)), shiftIsoDate(a.heute, -1)),
    getRennserien(userId),
    ladeKrankheitsLage(userId, a.heute, { bis: a.bis }).catch(() => null),
  ]);
  const { kontext } = baueWochenKontext({ profile: a.profile, races: a.races, heute: a.heute, vergangen, aktivitaeten: a.aktivitaeten, krankheit, terminTage: [], rennserien, bestaetigteWochen: [] });
  return sportSchnitte(umfangKontextAus(kontext)?.jeSportart, a.heute);
}

const alsLastpruefung = (userId: string, grund: string, fn: () => Promise<void>) => mitPlanProtokoll(userId, { quelle: "lastpruefung", grund, melden: true }, fn);

/**
 * Bricht die Aenderung eines Netzes eine Abmachung oder die Sicherheit, setzt es aus
 * (lib/planAenderungNetz.ts). Dynamisch geladen: jene Datei rechnet mit ladeBilanzen von hier.
 */
async function brichtVorgabe(userId: string, op: PlanOperation, heute: string): Promise<string | null> {
  return (await import("./planAenderungNetz")).brichtVorgabe(userId, op, heute);
}

/**
 * Die letzte Sicherung fuer einen GESPEICHERTEN Plan: liegt eine harte Einheit zu
 * dicht an einem harten Tag, kommt sie auf einen anderen Tag derselben Woche
 * (lib/reizVerlegen.ts), und erst ohne einen solchen wird sie eine lockere
 * (lib/harteTage.ts) — ohne Modell, im Planlauf einmal am Tag, vor dem Kraft-Netz.
 *
 * Der Neuaufbau erzwingt den Abstand vor dem Schreiben (netzFuerNeuaufbau). Dieser Weg
 * faengt, was danach entsteht oder davor entstand: einen Plan aus der Zeit vor der
 * Regel, einen festen Termin, der neu dazukam, eine Aenderung im Chat.
 *
 * Was er nie anfasst: den heutigen Tag (der Athlet hat ihn vielleicht schon begonnen),
 * Vereinbartes, feste Termine, die Einheit einer Verabredung, Platzhalter des
 * Standardplans. Stehen beide Seiten fest, bleibt es dabei — das steht auf /plan.
 *
 * `bleibt`: Tage, deren harte Einheit eine Vorgabe schuetzt. Dort weicht hoechstens die andere Seite.
 */
export async function erzwingeAbstandImPlan(userId: string, heute: string, bleibt: ReadonlySet<string> = new Set()): Promise<string[]> {
  const { rows, pruef, termine } = await ladeBilanzen(userId, heute);
  const k = abstandKontextAus(pruef.kontext);
  if (!k) return [];
  const terminTage = new Set(aktiveTerminTage(termine));
  const alsHart = (w: (typeof rows)[number]) => ({
    id: w.id,
    date: w.date,
    title: w.title,
    detail: w.detail ?? "",
    sessionTyp: w.sessionTyp,
    durationMin: w.durationMin,
    arbeitMin: w.arbeitMin,
    slot: w.slot,
    startTime: w.startTime,
    pinned: w.pinned,
    outcome: w.outcome,
    watchSport: w.watchPlan?.sport ?? null,
  });
  const sicht = rows.filter((w) => w.herkunft !== "standard" && w.date >= shiftIsoDate(heute, -7));
  const r = erzwingeAbstand(
    sicht.filter((w) => w.date >= heute).map((w) => ({ ...alsHart(w), fest: w.date === heute || terminTage.has(w.date) || bleibt.has(w.date) })),
    k,
    (z) => ({ ...z, sessionTyp: "z1z2", arbeitMin: null }),
    sicht.filter((w) => w.date < heute).map(alsHart),
    (zeilen, datum, behoben) => verlegeReiz(zeilen, datum, pruef.kontext, behoben),
  );
  const hinweise: string[] = [];
  const erledigt = new Set<string>();
  // Der Reihe nach, wie gerechnet: jeder Schritt baut auf dem davor auf.
  for (const g of r.schritte) {
    if (g.art === "verlegt") {
      const { op, zeile, auf } = g.weg;
      // Gesucht wurde mit denselben Pruefungen: faellt der Tausch jetzt durch, hat sich der Plan seither geaendert.
      if ((await brichtVorgabe(userId, op, heute)) != null || !(await tauscheImPlan(userId, op, zeile, { quelle: "lastpruefung", grund: "Zwei harte Einheiten lagen zu nah beieinander.", melden: true }))) {
        hinweise.push(`${g.datum}: Abstand harter Tage ausgesetzt — der Tag hat sich waehrend des Laufs geaendert.`);
        break;
      }
      hinweise.push(`${g.datum}: harte Einheit "${g.vorher}" steht neu am ${auf} — sie lag zu dicht an einem harten Tag.`);
      continue;
    }
    // Zwei harte Einheiten desselben Tages mit demselben Titel sind ein Durchgang.
    const schluessel = `${g.datum}|${g.vorher}`;
    if (erledigt.has(schluessel)) continue;
    erledigt.add(schluessel);
    // Der Stand von eben kann ueberholt sein (ein Neuaufbau, eine Aenderung im Chat):
    // geschrieben wird nur, wenn die harte Einheit noch so dasteht.
    const jetzt = await getPlannedWorkoutsByDate(userId, g.datum);
    const ziele = jetzt.filter((w) => !w.pinned && (w.sessionTyp === "hit" || w.sessionTyp === "schwelle") && w.title === g.vorher);
    if (ziele.length === 0) {
      hinweise.push(`${g.datum}: Abstand harter Tage ausgesetzt — der Tag hat sich waehrend des Laufs geaendert.`);
      continue;
    }
    for (const alt of ziele) {
      const neu = lockerStattHart(
        {
          date: alt.date,
          day: weekdayShortZurich(alt.date),
          title: alt.title,
          detail: alt.detail ?? "",
          watchEligible: alt.watchEligible ?? false,
          watchSport: alt.watchPlan?.sport,
          slot: (alt.slot ?? "ganztags") as "am" | "pm" | "ganztags",
          sessionTyp: alt.sessionTyp ?? undefined,
          durationMin: alt.durationMin ?? undefined,
          arbeitMin: alt.arbeitMin ?? null,
        },
      );
      const konflikt = await brichtVorgabe(userId, { action: "set", date: alt.date, slot: alt.slot ?? "ganztags", title: neu.title, detail: neu.detail, sessionTyp: "z1z2", durationMin: alt.durationMin ?? undefined }, heute);
      if (konflikt) {
        hinweise.push(`${g.datum}: Abstand harter Tage ausgesetzt — das braeche eine Vorgabe: ${konflikt}`);
        // Was danach kam, rechnete damit, dass sie locker wird: noch einmal, und dieser Tag bleibt.
        return [...hinweise, ...(await erzwingeAbstandImPlan(userId, heute, new Set([...bleibt, alt.date])))];
      }
      // Liegt die harte Einheit schon auf der Uhr, wird sie dort vorher entfernt
      // (dieselbe Reihenfolge wie im Edit-Werkzeug und im Kraft-Netz).
      const { bestEffortRemoveFromWatch } = await import("./planEditTool");
      await bestEffortRemoveFromWatch(userId, alt);
      const grund = "Zwei harte Einheiten lagen zu nah beieinander, und in derselben Woche passt keine davon an einen anderen Tag. Darum wird eine locker. Nachgeholt wird sie nicht.";
      await alsLastpruefung(userId, grund, async () => {
        vermerkeVerfall(alt.date, verfallOhnePlatz(alt.date, alt.title, "abstand"));
        await setPlannedWorkout(userId, alt.date, {
          day: weekdayShortZurich(alt.date),
          title: neu.title,
          detail: neu.detail,
          // Der Tagesabschnitt der Zeile: bei einem Paar traefe "ganztags" die Morgeneinheit.
          slot: alt.slot ?? "ganztags",
          // Uhr-tauglich bleibt sie; die Schritte entstehen beim naechsten Push neu.
          watchPlan: alt.watchPlan ? { sport: alt.watchPlan.sport, steps: [] } : null,
          sessionTyp: "z1z2",
          durationMin: alt.durationMin ?? null,
          arbeitMin: null,
          // Nicht vereinbart: das setzt eine Regel durch, nicht der Athlet.
          vereinbart: false,
          note: "Angepasst: Abstand harter Tage",
        });
      });
      hinweise.push(`${g.datum}: harte Einheit "${g.vorher}" wird locker — sie lag zu dicht an einem harten Tag.`);
    }
  }
  return hinweise;
}

/**
 * Fuer das Edit-Werkzeug: fehlt NACH einer Aenderung in einer beruehrten,
 * ausgeplanten Woche die Kraft?
 *
 * Das Werkzeug pruefte nach einer Aenderung nur die Vereinbarungen des Skeletts
 * (Audit 10.11.2026, S-3): strich oder ueberschrieb der Coach die einzige
 * Krafteinheit einer Woche, erfuhr er es nicht. Dieselbe Bilanz wie /plan und
 * das naechtliche Netz, gelesen aus der Datenbank nach dem Schreiben. Nur
 * ausgeplante Wochen — den Rest plant die naechste Wochenplanung.
 */
/**
 * Paare harter Tage, die zu dicht liegen und einen dieser Tage betreffen — fuer das
 * Edit-Werkzeug (lib/planEditTool.ts), auf dem gespeicherten Stand NACH der Aenderung.
 * Platzhalter des Standardplans zaehlen nicht, wie bei der Kraft.
 */
export async function abstandVerstoesseAn(userId: string, heute: string, daten: readonly string[]): Promise<string[]> {
  const beruehrt = new Set(daten.filter((d) => d >= heute));
  if (beruehrt.size === 0) return [];
  const { rows, pruef } = await ladeBilanzen(userId, heute);
  const k = abstandKontextAus(pruef.kontext);
  if (!k) return [];
  const zeilen = rows
    .filter((w) => w.herkunft !== "standard" && w.date >= shiftIsoDate(heute, -7))
    .map((w) => ({ date: w.date, title: w.title, detail: w.detail ?? "", sessionTyp: w.sessionTyp, arbeitMin: w.arbeitMin, slot: w.slot, pinned: w.pinned, outcome: w.outcome }));
  return abstandsVerstoesse(zeilen, k)
    .filter((v) => beruehrt.has(v.vor) || beruehrt.has(v.nach))
    .map((v) => v.text);
}

/**
 * Die letzte Sicherung fuer schwere Beinkraft in einem GESPEICHERTEN Plan (lib/kraftAbstand.ts),
 * im Planlauf einmal am Tag — nach dem Abstand harter Tage, vor dem Kraft-Netz. Dieselben
 * Grenzen wie erzwingeAbstandImPlan: nie heute, nie Vereinbartes, nie ein fester Termin
 * oder eine Verabredung, nie ein Platzhalter des Standardplans. Aus der schweren
 * Krafteinheit wird eine leichte; die harte Einheit fasst diese Sicherung nie an.
 */
export async function erzwingeKraftAbstandImPlan(userId: string, heute: string): Promise<string[]> {
  const { rows, pruef, termine } = await ladeBilanzen(userId, heute);
  const k = kraftKontextAus(pruef.kontext);
  if (!k) return [];
  const terminTage = new Set(aktiveTerminTage(termine));
  const alsZeile = (w: (typeof rows)[number]) => ({
    date: w.date,
    title: w.title,
    detail: w.detail ?? "",
    sessionTyp: w.sessionTyp,
    arbeitMin: w.arbeitMin,
    slot: w.slot,
    startTime: w.startTime,
    pinned: w.pinned,
    outcome: w.outcome,
  });
  const sicht = rows.filter((w) => w.herkunft !== "standard" && w.date >= shiftIsoDate(heute, -7));
  const r = erzwingeKraftAbstand(
    sicht.filter((w) => w.date >= heute).map((w) => ({ ...alsZeile(w), fest: w.date === heute || terminTage.has(w.date) })),
    k,
    // Fuer die Rechnung genuegt der Titel: er nennt die Einheit leicht. Was geschrieben
    // wird, baut leichteKraftStatt unten aus der Zeile der Datenbank.
    (z) => ({ ...z, title: LEICHTE_KRAFT_TITEL }),
    sicht.filter((w) => w.date < heute).map(alsZeile),
  );
  const hinweise: string[] = [];
  const erledigt = new Set<string>();
  for (const g of r.geaendert) {
    const schluessel = `${g.datum}|${g.vorher}`;
    if (erledigt.has(schluessel)) continue;
    erledigt.add(schluessel);
    // Der Stand von eben kann ueberholt sein: geschrieben wird nur, wenn die schwere
    // Krafteinheit noch so dasteht.
    const jetzt = await getPlannedWorkoutsByDate(userId, g.datum);
    const ziele = jetzt.filter((w) => !w.pinned && w.sessionTyp === "kraft" && w.title === g.vorher);
    if (ziele.length === 0) {
      hinweise.push(`${g.datum}: Kraft-Abstand ausgesetzt — der Tag hat sich waehrend des Laufs geaendert.`);
      continue;
    }
    for (const alt of ziele) {
      const neu = leichteKraftStatt(
        {
          date: alt.date,
          day: weekdayShortZurich(alt.date),
          title: alt.title,
          detail: alt.detail ?? "",
          watchEligible: alt.watchEligible ?? false,
          watchSport: alt.watchPlan?.sport,
          slot: (alt.slot ?? "ganztags") as "am" | "pm" | "ganztags",
          sessionTyp: "kraft",
          durationMin: alt.durationMin ?? undefined,
          arbeitMin: alt.arbeitMin ?? null,
        },
        { art: g.art },
      );
      const konflikt = await brichtVorgabe(userId, { action: "set", date: alt.date, slot: alt.slot ?? "ganztags", title: neu.title, detail: neu.detail, sessionTyp: "kraft", durationMin: neu.durationMin }, heute);
      if (konflikt) {
        hinweise.push(`${g.datum}: Kraft-Abstand ausgesetzt — das braeche eine Vorgabe: ${konflikt}`);
        continue;
      }
      const { bestEffortRemoveFromWatch } = await import("./planEditTool");
      await bestEffortRemoveFromWatch(userId, alt);
      const warum =
        g.art === "vorReiz"
          ? "Schwere Kraft lag zu nah vor einer harten Einheit."
          : g.art === "folgetag"
            ? "Schwere Kraft lag an zwei Tagen in Folge."
            : "In der Woche lagen zu viele schwere Krafttage.";
      await alsLastpruefung(userId, warum, () => setPlannedWorkout(userId, alt.date, {
        day: weekdayShortZurich(alt.date),
        title: neu.title,
        detail: neu.detail,
        slot: alt.slot ?? "ganztags",
        // Die Schritte der schweren Einheit passen nicht mehr; sie entstehen beim naechsten Push neu.
        watchPlan: alt.watchPlan ? { sport: alt.watchPlan.sport, steps: [] } : null,
        sessionTyp: "kraft",
        durationMin: neu.durationMin ?? null,
        arbeitMin: null,
        vereinbart: false,
        // Die Notiz je Fall: /plan zeigt sie als Herkunft der ersten Zeile.
        note:
          g.art === "vorReiz"
            ? "Angepasst: schwere Kraft vor einer harten Einheit"
            : g.art === "folgetag"
              ? "Angepasst: schwere Kraft an zwei Tagen in Folge"
              : "Angepasst: zu viele schwere Krafttage in der Woche",
      }));
      hinweise.push(`${g.datum}: schwere Krafteinheit "${g.vorher}" wird leicht (${g.art}).`);
    }
  }
  return hinweise;
}

/**
 * Die letzte Sicherung fuer einen Leistungstest in einem GESPEICHERTEN Plan
 * (lib/testOhneZiel.ts), im Planlauf einmal am Tag: nennt er einen Zielwert oder den
 * letzten Wert, faellt dieser Teil aus dem Text. Ohne Modell.
 *
 * Der Neuaufbau bereinigt vor dem Schreiben (netzFuerNeuaufbau); dieser Weg faengt, was
 * im Chat entsteht oder davor entstand. Nie heute (der Athlet hat den Test vielleicht
 * schon begonnen, und die Uhr traegt ihn), nie Vereinbartes, nie der Tag einer
 * Verabredung, nie ein Platzhalter des Standardplans. Ohne bekanntes Protokoll
 * (Schwimmen) bleibt der Text, und /plan meldet es.
 */
export async function erzwingeTestOhneZielImPlan(userId: string, heute: string): Promise<string[]> {
  const [rows, termine] = await Promise.all([getPlannedWorkouts(userId), ladeGemeinsameTermine(userId, heute, shiftIsoDate(heute, 20))]);
  const terminTage = new Set(aktiveTerminTage(termine));
  const alsTest = (w: (typeof rows)[number]) => ({
    title: w.title,
    detail: w.detail,
    sessionTyp: w.sessionTyp,
    watchSport: w.watchPlan?.sport ?? null,
    arbeitMin: w.arbeitMin,
  });
  const kandidaten = rows.filter(
    (w) => w.date > heute && !w.pinned && w.herkunft !== "standard" && w.outcome !== "ausgefallen" && !terminTage.has(w.date) && zielwerteImTest(alsTest(w)).length > 0,
  );
  const hinweise: string[] = [];
  for (const k of kandidaten) {
    // Der Stand von eben kann ueberholt sein: geschrieben wird nur, wenn der Test noch so dasteht.
    const alt = (await getPlannedWorkoutsByDate(userId, k.date)).find((w) => w.id === k.id && w.detail === k.detail && !w.pinned);
    const neu = alt ? testOhneZielwert(alsTest(alt)) : null;
    if (!alt || neu == null) {
      if (!alt) hinweise.push(`${k.date}: Test ohne Zielwert ausgesetzt — der Tag hat sich waehrend des Laufs geaendert.`);
      continue;
    }
    // Die Schritte auf der Uhr koennen den Zielwert tragen: vorher entfernen, sie entstehen beim naechsten Push neu.
    const { bestEffortRemoveFromWatch } = await import("./planEditTool");
    await bestEffortRemoveFromWatch(userId, alt);
    await mitPlanProtokoll(userId, { quelle: "planer", grund: "Ein Leistungstest braucht keine Zielvorgabe, sonst deckelt sie das Ergebnis.", melden: true }, () => setPlannedWorkout(userId, alt.date, {
      day: weekdayShortZurich(alt.date),
      title: alt.title,
      detail: neu,
      slot: alt.slot ?? "ganztags",
      watchPlan: alt.watchPlan ? { sport: alt.watchPlan.sport, steps: [] } : null,
      sessionTyp: alt.sessionTyp ?? null,
      durationMin: alt.durationMin ?? null,
      arbeitMin: alt.arbeitMin ?? null,
      vereinbart: false,
      note: "Angepasst: Test ohne Zielwert",
    }));
    hinweise.push(`${alt.date}: Zielwert aus dem Test "${alt.title}" gestrichen.`);
  }
  return hinweise;
}

/** Leistungstests mit Zielwert an einem dieser Tage — fuer das Edit-Werkzeug, auf dem gespeicherten Stand. */
export async function testZielwerteAn(userId: string, heute: string, daten: readonly string[]): Promise<string[]> {
  const tage = [...new Set(daten.filter((d) => d >= heute))].sort();
  const zeilen = (await Promise.all(tage.map((d) => getPlannedWorkoutsByDate(userId, d)))).flat();
  return zeilen.flatMap((w) => {
    const werte = zielwerteImTest({ title: w.title, detail: w.detail, sessionTyp: w.sessionTyp, watchSport: w.watchPlan?.sport ?? null, arbeitMin: w.arbeitMin });
    return werte.length > 0 ? [`${w.date} "${w.title}": ${werte.map((x) => `«${x}»`).join(", ")}`] : [];
  });
}

/**
 * Watt- und Pace-Vorgaben an den beruehrten Tagen ausserhalb ihres gerechneten Bands
 * (lib/zielBaender.ts) oder unvereinbar mit der Pulsgrenze daneben (lib/kontrollwert.ts) — fuer das Edit-Werkzeug. Verboten wird nichts: der Coach erfaehrt es
 * in derselben Antwort, und /plan zeigt es, solange es so steht.
 */
export async function zielwertVerstoesseAn(userId: string, heute: string, daten: readonly string[]): Promise<string[]> {
  const tage = new Set(daten.filter((d) => d >= heute));
  if (tage.size === 0) return [];
  const { rows, pruef } = await ladeBilanzen(userId, heute);
  const zeilen = rows
    .filter((w) => tage.has(w.date) && w.outcome !== "ausgefallen")
    .map((w) => ({ date: w.date, title: w.title, detail: w.detail, sessionTyp: w.sessionTyp, watchSport: w.watchPlan?.sport ?? null }));
  const opts = { ab: heute, hauptFamilie: sportFamilie(pruef.kontext.sport ?? undefined) };
  return [
    ...(pruef.kontext.zielbaender ? zielwertBefunde(zeilen, pruef.kontext.zielbaender, opts) : []),
    ...(pruef.kontext.kontrolle ? kontrollwertBefunde(zeilen, pruef.kontext.kontrolle, opts) : []),
  ].map((x) => x.text);
}

/** Die Planzeilen ab heute, wie der Umfang sie zaehlt: ohne Platzhalter aus dem Standardplan. */
export const umfangZeilen = (rows: Awaited<ReturnType<typeof ladeBilanzen>>["rows"], heute: string) =>
  rows
    .filter((w) => w.herkunft !== "standard" && w.date >= heute)
    .map((w) => ({ date: w.date, title: w.title, detail: w.detail, watchSport: w.watchPlan?.sport ?? null, sessionTyp: w.sessionTyp, durationMin: w.durationMin, outcome: w.outcome, pinned: w.pinned }));

/**
 * Die Kalenderwochen der beruehrten Tage nach einer Aenderung, fuer das Edit-Werkzeug.
 *   verstoesse  mehr als der reale Schnitt plus Rampe (oder eine Entlastungswoche, die keine mehr ist)
 *   staende     was jede traegt und hoechstens tragen darf (lib/wochenStand.ts), damit der Coach es nicht selbst rechnet
 */
export async function umfangAn(userId: string, heute: string, daten: readonly string[]): Promise<{ verstoesse: { montag: string; text: string }[]; staende: string[] }> {
  const montage = [...new Set(daten.filter((d) => d >= heute).map((d) => wochenMontag(d)))].sort();
  const { rows, pruef } = montage.length > 0 ? await ladeBilanzen(userId, heute) : { rows: [], pruef: null };
  const k = pruef ? umfangKontextAus(pruef.kontext) : null;
  if (!k) return { verstoesse: [], staende: [] };
  const zeilen = umfangZeilen(rows, heute);
  return {
    verstoesse: alleUmfangsVerstoesse(zeilen, k)
      .filter((v) => v.hart && montage.includes(v.montag))
      .map(({ montag, text }) => ({ montag, text })),
    staende: montage.flatMap((montag) => {
      const s = wochenStand(zeilen, k, montag);
      return s ? [standText(s)] : [];
    }),
  };
}

/**
 * Schwere Beinkraft, die nach einer Aenderung zu dicht vor einer harten Einheit, am
 * Folgetag oder zu oft liegt und einen dieser Tage betrifft — fuer das Edit-Werkzeug.
 */
export async function kraftAbstandVerstoesseAn(userId: string, heute: string, daten: readonly string[]): Promise<string[]> {
  const beruehrt = new Set(daten.filter((d) => d >= heute));
  if (beruehrt.size === 0) return [];
  const { rows, pruef } = await ladeBilanzen(userId, heute);
  const k = kraftKontextAus(pruef.kontext);
  if (!k) return [];
  const zeilen = rows
    .filter((w) => w.herkunft !== "standard" && w.date >= shiftIsoDate(heute, -7))
    .map((w) => ({ date: w.date, title: w.title, detail: w.detail ?? "", sessionTyp: w.sessionTyp, arbeitMin: w.arbeitMin, slot: w.slot, startTime: w.startTime, pinned: w.pinned, outcome: w.outcome }));
  // Alle beteiligten Tage: bei zwei Tagen in Folge auch der, der nicht weichen soll, bei
  // "zu oft" jeder schwere Tag der Woche (Pruefer-Befund 16.11.2026).
  return kraftVerstoesse(zeilen, k)
    .filter((v) => v.tage.some((d) => beruehrt.has(d)))
    .map((v) => v.text);
}

/**
 * Kraft, die in einem GESPEICHERTEN Plan an einem Fahrtag steht, faellt weg (Entscheid Fynn,
 * 22.12.2026) — ohne Modell, im Planlauf vor dem Kraft-Netz und im Edit-Werkzeug fuer die Tage,
 * die es beruehrt hat (`nurTage`). Anders als die Sicherungen daneben auch HEUTE: am haeufigsten
 * steht die Kraft genau an dem Tag, an dem gerade gefahren wurde. Nie Vereinbartes, nie die Kraft
 * einer Verabredung, nie eine heute schon aufgezeichnete, nie ein Platzhalter des Standardplans.
 */
export async function streicheKraftAmFahrtagImPlan(userId: string, heute: string, nurTage?: readonly string[]): Promise<string[]> {
  const { g, rows, pruef, termine } = await ladeBilanzen(userId, heute);
  const k = kraftKontextAus(pruef.kontext);
  if (!k) return [];
  const fest = kraftStehtFest(g, termine, heute);
  const beruehrt = nurTage ? new Set(nurTage) : null;
  const zeilen = rows
    .filter((w) => w.herkunft !== "standard" && w.date >= heute && (!beruehrt || beruehrt.has(w.date)))
    .map((w) => ({
      id: w.id,
      slot: w.slot,
      date: w.date,
      title: w.title,
      detail: w.detail ?? "",
      sessionTyp: w.sessionTyp,
      arbeitMin: w.arbeitMin,
      startTime: w.startTime,
      pinned: w.pinned,
      outcome: w.outcome,
      fest: fest(w.date),
    }));
  const r = streicheKraftAmFahrtag(zeilen, k);
  if (r.gestrichen.length === 0) return [];
  const bleiben = new Set(r.zeilen.map((z) => z.id));
  const hinweise: string[] = [];
  const { bestEffortRemoveFromWatch } = await import("./planEditTool");
  for (const weg of zeilen.filter((z) => !bleiben.has(z.id))) {
    // Der Stand von eben kann ueberholt sein: gestrichen wird nur, was noch so dasteht.
    const amTag = await getPlannedWorkoutsByDate(userId, weg.date);
    const alt = amTag.find((w) => w.id === weg.id && !w.pinned && w.title === weg.title);
    if (!alt) continue;
    await bestEffortRemoveFromWatch(userId, alt);
    await alsLastpruefung(userId, "Am Fahrtag steht keine Kraft.", async () => {
      await deletePlannedWorkoutByDate(userId, alt.date, alt.slot);
      if ((await getPlannedWorkoutsByDate(userId, alt.date)).length === 0) {
        await setPlannedWorkout(userId, alt.date, { day: weekdayShortZurich(alt.date), watchPlan: null, vereinbart: false, note: "Angepasst: keine Kraft am Fahrtag", ...TAG_OHNE_KRAFT });
      }
    });
    hinweise.push(`${alt.date}: Krafteinheit "${alt.title}" gestrichen — am Fahrtag steht keine Kraft.`);
  }
  return hinweise;
}

export async function kraftLueckenInWochen(userId: string, heute: string, daten: readonly string[]): Promise<string[]> {
  const montage = new Set(daten.filter((d) => d >= wochenMontag(heute)).map((d) => wochenMontag(d)));
  if (montage.size === 0) return [];
  const { pruef, bilanzen } = await ladeBilanzen(userId, heute);
  return bilanzen
    .filter((b) => montage.has(b.montag) && b.sonntag >= heute && b.vollstaendig)
    .map((b) => kraftBefund(b, { erhalt: pruef.kontext.kraftphase === "erhalt" })?.text)
    .filter((t): t is string => typeof t === "string");
}

/**
 * Fehlt nach einer Aenderung im Edit-Werkzeug einer beruehrten, ausgeplanten Woche eine
 * VEREINBARTE Sportart ("Rad 1x pro Woche")? Dieselbe Bilanz wie /plan und der
 * Zweitversuch. Ein Netz gibt es dafuer nicht: wo die Einheit hinkommt, ist eine
 * Trainingsentscheidung.
 */
export async function sportLueckenInWochen(userId: string, heute: string, daten: readonly string[]): Promise<string[]> {
  const montage = new Set(daten.filter((d) => d >= wochenMontag(heute)).map((d) => wochenMontag(d)));
  if (montage.size === 0) return [];
  const { bilanzen } = await ladeBilanzen(userId, heute);
  return bilanzen
    .filter((b) => montage.has(b.montag) && b.sonntag >= heute && b.vollstaendig)
    .flatMap((b) => sportBefunde(b).map((s) => s.text));
}

/** Fuer das Edit-Werkzeug: fehlt einer beruehrten, ausgeplanten Woche der lange Lauf (lib/langerLauf.ts)? */
export async function langerLaufLueckenInWochen(userId: string, heute: string, daten: readonly string[]): Promise<string[]> {
  const montage = new Set(daten.filter((d) => d >= wochenMontag(heute)).map((d) => wochenMontag(d)));
  if (montage.size === 0) return [];
  const { bilanzen } = await ladeBilanzen(userId, heute);
  return bilanzen
    .filter((b) => montage.has(b.montag) && b.sonntag >= heute && b.vollstaendig)
    .flatMap((b) => {
      const l = langerLaufBefund(b);
      return l ? [l.text] : [];
    });
}

/**
 * Das naechtliche Netz (app/api/cron/plan-review, einmal am Tag, ohne Modell):
 * nachsehen, ob eine ausgeplante Woche unter ihrer Kraft-Untergrenze dasteht — und die
 * Erhaltungseinheit eintragen. Gibt eine Zeile je Eintrag fuer das Protokoll
 * zurueck.
 *
 * Je Runde hoechstens eine Einheit je Woche. Fehlt danach noch eine (Fitness: zwei je Woche,
 * R-157), wird der Stand neu gelesen und gezaehlt. Setzt das Netz eine Woche aus, bleibt es dabei.
 */
export async function ergaenzeKraftNetz(userId: string, heute: string): Promise<string[]> {
  const hinweise: string[] = [];
  const ausgesetzt = new Set<string>();
  for (let runde = 0; runde < WOCHENREGEL_MAX; runde++) {
    if (!(await kraftNetzRunde(userId, heute, hinweise, ausgesetzt))) break;
  }
  return hinweise;
}

/** Eine Runde des naechtlichen Netzes. true: eine Woche hat eine Einheit bekommen, und es fehlt noch eine. */
async function kraftNetzRunde(userId: string, heute: string, hinweise: string[], ausgesetzt: Set<string>): Promise<boolean> {
  const { g, pruef, bilanzen } = await ladeBilanzen(userId, heute);
  let fehltNoch = false;
  for (const b of bilanzen) {
    if (b.sonntag < heute || !b.vollstaendig || ausgesetzt.has(b.montag)) continue;
    const kand = kraftNetzTag(b);
    if (!kand) continue;
    const inhalt = inhaltFuer(g, pruef.kontext.kraftphase, kand.vorSchwelle === true);
    // DER STAND VON EBEN KANN UEBERHOLT SEIN: zwischen dem Lesen oben und diesem
    // Schreiben kann ein Neuaufbau oder eine Aenderung im Chat den Tag umgebaut haben.
    // setPlannedWorkout mit "ganztags" schriebe dann die erste Zeile eines neuen Paars
    // um — eine Einheit des Athleten waere still ueberschrieben. Passt der Tag nicht
    // mehr zum Kandidaten, setzt das Netz diese Nacht aus (Pruefer-Befund 11.11.2026).
    const jetzt = await getPlannedWorkoutsByDate(userId, kand.datum);
    const unveraendert =
      kand.modus === "leer"
        ? jetzt.every((w) => !w.pinned && w.herkunft === "standard")
        : kand.modus === "ruhetag"
          ? jetzt.length > 0 && jetzt.every((w) => !w.pinned && (w.sessionTyp === "ruhe" || !w.sessionTyp))
          : jetzt.length === 1 && !jetzt[0].pinned && jetzt[0].sessionTyp === "z1z2" && jetzt[0].title === kand.ersetzt?.title;
    if (!unveraendert) {
      hinweise.push(`${kand.datum}: Kraft-Netz ausgesetzt — der Tag hat sich waehrend des Laufs geaendert.`);
      ausgesetzt.add(b.montag);
      continue;
    }
    const konflikt = await brichtVorgabe(userId, { action: "set", date: kand.datum, title: inhalt.title, detail: inhalt.detail, sessionTyp: inhalt.sessionTyp, durationMin: inhalt.durationMin }, heute);
    if (konflikt) {
      hinweise.push(`${kand.datum}: Kraft-Netz ausgesetzt — das braeche eine Vorgabe: ${konflikt}`);
      ausgesetzt.add(b.montag);
      continue;
    }
    if (kand.modus === "ersetzt") {
      const alt = jetzt[0];
      // Eine lockere Einheit, die schon auf der Uhr liegt, wird dort vorher entfernt —
      // setPlannedWorkout setzt nur die Zeile zurueck (dieselbe Reihenfolge wie im
      // Edit-Werkzeug). Dynamisch geladen: planEditTool haengt an der Werkzeug-Kette.
      if (alt) {
        const { bestEffortRemoveFromWatch } = await import("./planEditTool");
        await bestEffortRemoveFromWatch(userId, alt);
      }
    }
    await mitPlanProtokoll(userId, { quelle: "planer", grund: "Der Woche fehlte eine Krafteinheit.", melden: true }, () => setPlannedWorkout(userId, kand.datum, {
      day: weekdayShortZurich(kand.datum),
      title: inhalt.title,
      detail: inhalt.detail,
      slot: "ganztags",
      watchPlan: null,
      sessionTyp: inhalt.sessionTyp,
      durationMin: inhalt.durationMin,
      // BEWUSST NICHT vereinbart: das ergaenzt eine Regel, nicht der Athlet. Ein Pin
      // wuerde den Tag einfrieren, und der Coach soll die Einheit verschieben koennen.
      vereinbart: false,
      // Die Herkunft fuer den Coach-Kontext ("Individuell (aus …)"). Bis zum 12.11.2026
      // "Rollend ergaenzt" — gerollt wird seither nicht mehr.
      note: "Ergaenzt: Kraft-Untergrenze der Woche",
    }));
    hinweise.push(`${kand.datum}: Kraft ergaenzt (${kand.modus === "ersetzt" ? "an Stelle einer lockeren Einheit" : kand.modus === "ruhetag" ? "an einem zweiten Ruhetag" : "freier Tag"}).`);
    if (b.kraft && b.kraft.ist + 1 < b.kraft.soll) fehltNoch = true;
  }
  return fehltNoch;
}
