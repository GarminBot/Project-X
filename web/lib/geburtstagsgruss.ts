// Der Geburtstagsgruss — der ABLAUF. Die Regeln (welcher Tag, wann, welcher
// Text) stehen in lib/geburtstag.ts; hier wird reserviert, geschrieben und
// zugestellt. Aufgerufen einmal je proaktivem Lauf (lib/proactive.ts), also
// rund alle zehn Minuten fuer jeden Athleten.
//
// An allen anderen Tagen des Jahres kostet das NICHTS: die erste Zeile
// vergleicht das Datum im schon geladenen Profil, ohne Abfrage.
//
// GENAU EINMAL JE GEBURTSTAG: sent_notifications, Art "geburtstag", Schluessel
// das Jahr. Reserviert wird erst, wenn der Gruss faellig ist UND zugestellt
// werden kann — eine Absage (kein Kanal, Budget) darf den Tag nicht verbrennen.
// Ist er einmal geschrieben, gilt er als verschickt, auch wenn der Messenger
// ihn ablehnt: der Text steht dann im Web-Chat, und ein zweiter Versuch waere
// ein zweiter Text (dieselbe Regel wie beim Morgengruss, lib/briefing.ts).

import type { AthleteProfile } from "./repo";
import {
  addCoachMessage,
  claimNotification,
  confirmNotification,
  getCoachMessages,
  releaseNotification,
  wurdeGesendet,
} from "./repo";
import {
  GEBURTSTAG_ART,
  SCHLAF_TRACKING_TAGE,
  aufgestandenUm,
  ausVerlauf,
  grussAnweisung,
  grussLage,
  grussRueckfall,
  grussSchluessel,
  istGeburtstag,
  pruefeGrussText,
  repariereUmschrift,
} from "./geburtstag";
import { zustellen, zustellwege } from "./deliver";
import { darfProaktiv } from "./budget";
import { routeFuerAthlet } from "./llm/modellWahl";
import { schluesselVorhanden } from "./llm/aufruf";
import { strukturierterAufruf } from "./llm/strukturiert";
import { BudgetUeberschritten, ZeitbudgetErschoepft, fristMs } from "./llm/kontext";
import { COACH_PROACTIVE_MAX_TOKENS, coachSystemBlocks, kappeAmSatzende, merkeTokenSpur } from "./coach";
import { stilFuer, stilSuffix } from "./coachStil";
import { leseVerbrauch } from "./pricing";
import { vornameOderNull } from "./vorname";
import { shiftIsoDate } from "./time";
import { antwortZuerst } from "./antwortZuerst";
import { durchsVorliebenTor } from "./gespraechsStand";
import { jungerVerlauf, renderProaktivVerlauf, PROAKTIV_VERLAUF_LADEN } from "./proaktivVerlauf";

/** Laenger wartet der Lauf nicht auf zwei Saetze — danach steht der feste Text. */
export const GRUSS_FRIST_MS = 20_000;

export type GrussErgebnis = {
  status: "gesendet" | "wartet" | "verpasst" | "schon-gesendet" | "entfaellt" | "ausgesetzt" | "fehler";
  /** Im Klartext, steht so auf /admin/technik. */
  grund: string;
};

/** Der Teil des heutigen Gesundheitswerts, den das Aufsteh-Signal braucht. */
type HeutigerWert = { sleepHours?: number | null; sleepStatus?: string | null; sleepEndAt?: Date | string | null } | null;

/**
 * Prueft den Gruss fuer EINEN Athleten und schickt ihn, wenn er dran ist.
 *
 * Gibt null zurueck, wenn heute nicht sein Geburtstag ist — dann taucht im
 * Protokoll des Laufs auch nichts auf. Wirft nie.
 */
export async function pruefeGeburtstagsgruss(p: {
  userId: string;
  profile: AthleteProfile;
  heuteIso: string;
  /** Ortszeit des Athleten in Minuten seit Mitternacht. */
  jetztMin: number;
  heutigerWert: HeutigerWert;
  /** Eingestellte Morgenzeit in Minuten (zeitAus in lib/proactive.ts), null = keine. */
  morgenzeitMin: number | null;
  /** Die Tage aus dem Tresor-Zustand — fuer "liefert er ueberhaupt Schlaf?" und die Teil-Scan-Norm. null = nicht geladen. */
  gesundheitsTage: { date: string; sleepHours: number | null }[] | null;
  schlafNormStunden: number | null;
  /** Ging in DIESEM Lauf schon eine andere Nachricht raus? Dann kommt der Gruss im naechsten, fuer sich allein. */
  schonEineNachricht: boolean;
}): Promise<GrussErgebnis | null> {
  const { userId, profile, heuteIso } = p;
  if (!istGeburtstag(profile.birthDate, heuteIso)) return null;
  const schluessel = grussSchluessel(heuteIso);

  try {
    if (await wurdeGesendet(userId, GEBURTSTAG_ART, schluessel)) {
      return { status: "schon-gesendet", grund: "Heute schon gratuliert." };
    }

    // EINE Abfrage fuer zwei Fragen: wann hat er zuerst geschrieben, und hat
    // der Coach heute schon gratuliert (weil der Athlet den Tag selbst
    // angesprochen hat)? Dann kein zweiter Glueckwunsch.
    const beitraege = await getCoachMessages(userId, PROAKTIV_VERLAUF_LADEN.tage, 200);
    const verlauf = ausVerlauf(beitraege, heuteIso, profile.timezone);
    if (verlauf.schonGratuliert) {
      return { status: "entfaellt", grund: "Der Coach hat heute im Chat schon gratuliert — kein zweiter Glückwunsch." };
    }

    const morgenzeitMin = p.morgenzeitMin;
    // Ohne geladenen Zustand gilt er als "liefert Schlaf": dann wartet der
    // Gruss auf ein Signal oder 13 Uhr, statt womoeglich einen Schlafenden
    // zur Morgenzeit zu treffen.
    const seit = shiftIsoDate(heuteIso, -SCHLAF_TRACKING_TAGE);
    const schlafTracking =
      p.gesundheitsTage == null ||
      p.gesundheitsTage.some((h) => h.date >= seit && h.sleepHours != null) ||
      p.heutigerWert?.sleepHours != null;
    const aufgestanden = aufgestandenUm({
      heuteIso,
      zeitzone: profile.timezone,
      sleepEndAt: p.heutigerWert?.sleepEndAt ?? null,
      sleepStatus: p.heutigerWert?.sleepStatus ?? null,
      sleepHours: p.heutigerWert?.sleepHours ?? null,
      schlafNormStunden: p.schlafNormStunden,
      ersteNachricht: verlauf.ersteNachricht,
      schlafTracking,
      morgenzeitMin,
    });
    const lage = grussLage({ jetztMin: p.jetztMin, aufgestanden, morgenzeitMin });
    if (!lage.faellig) return { status: lage.zu ? "verpasst" : "wartet", grund: lage.grund };
    if (p.schonEineNachricht) {
      return { status: "wartet", grund: `${lage.grund} Eben ging schon eine Nachricht raus — der Gruss kommt im nächsten Lauf, für sich allein.` };
    }

    // Vor jeder Reservierung: kann ueberhaupt jemand den Gruss bekommen, und
    // darf der Lauf etwas schreiben? Ein Nein darf den Geburtstag nicht
    // verbrauchen — vielleicht verbindet er Telegram um elf.
    const wege = await zustellwege(userId);
    if (!wege.moeglich) return { status: "ausgesetzt", grund: wege.grund ?? "Zustellung nicht möglich." };
    const entscheid = await darfProaktiv(userId, "geburtstag");
    if (!entscheid.erlaubt) return { status: "ausgesetzt", grund: entscheid.nachricht ?? "Budget erreicht." };

    if (!(await claimNotification(userId, GEBURTSTAG_ART, schluessel))) {
      return { status: "schon-gesendet", grund: "Ein anderer Lauf schreibt den Gruss gerade." };
    }

    // ── AB HIER IST DER GEBURTSTAG RESERVIERT ──────────────────────────────
    const vorname = vornameOderNull(profile.name);
    let text = "";
    let quelle = "vom Modell";
    try {
      // DAS CHAT-MODELL, nicht das der kurzen proaktiven Nachrichten. Der Gruss
      // ist eine persoenliche Nachricht in der Stimme, mit der der Athlet sonst
      // im Chat spricht — und die Probe mit den echten Modellen (29.09.2026,
      // je 15 Texte) war eindeutig: GLM-5.3 Flash schrieb Englisch dazwischen
      // ("everything", "together"), einmal sein Selbstgespraech ("Nein, stopp
      // — hier ist die definitive Version") und dreimal "der genau so gut
      // anfuehlt" ohne "sich". DeepSeek V4 Flash nichts davon; seine einzigen
      // Ausfaelle waren Umschrift, die repariereUmschrift zurueckschreibt.
      // Die Wahl des Athleten fuer den Chat und der Not-Schalter gelten mit.
      // OHNE den Budgetstand: der Wechsel aufs Ausweichmodell ab 80 % (R-137)
      // gilt fuer das Gespraech, nicht fuer eine Nachricht, die der Coach von
      // sich aus schreibt.
      const routing = await routeFuerAthlet(userId, "chat", undefined, { fremdErlaubt: true });
      if (!schluesselVorhanden(routing.model)) {
        quelle = `fester Text (kein Schlüssel für ${routing.model})`;
      } else {
        const frist = new AbortController();
        // fristMs statt der rohen Zahl: sie kennt das Zeitbudget der
        // Invocation und wirft, wenn es nicht mehr reicht — auch auf dem
        // Anthropic-Weg, der mit eigenem Signal sonst gar nicht nachfragt.
        const timer = setTimeout(() => frist.abort(), fristMs(GRUSS_FRIST_MS));
        try {
          const antwort = await strukturierterAufruf({
            userId,
            label: GEBURTSTAG_ART,
            // Ein Nebenaufruf: faellt er dem Zeitbudget zum Opfer, kommt der
            // Gruss im naechsten Lauf (unten), nie der Morgengruss zu kurz.
            notwendig: false,
            herkunft: routing.grund,
            model: routing.model,
            maxTokens: Math.max(routing.maxTokens, COACH_PROACTIVE_MAX_TOKENS),
            thinking: routing.thinking,
            ...(routing.reasoning ? { reasoningEffort: routing.reasoning } : {}),
            // Dieselben System-Bloecke wie jeder andere Kanal: Name und Ton des
            // Charakters stimmen, und der geteilte Cache-Eintrag bleibt einer.
            system: coachSystemBlocks(
              stilSuffix(stilFuer(profile)) + "\n- Dies ist ein Geburtstagsgruss im Messenger, von dir aus geschrieben.",
            ),
            // Das Gespraech der letzten Tage nur fuer den Ton (R-141): nach einem schweren Tag gratuliert man anders.
            inhalt: [
              ...(jungerVerlauf(beitraege).length > 0
                ? [{ art: "text" as const, text: `${renderProaktivVerlauf(jungerVerlauf(beitraege), profile.timezone)}\n\nDas ist nur für den Ton: ging es der Person eben schlecht, gratulier ruhig. Sprich nichts davon an.` }]
                : []),
              { art: "text", text: grussAnweisung(vorname) },
            ],
            signal: frist.signal,
          });
          merkeTokenSpur(userId, GEBURTSTAG_ART, leseVerbrauch(antwort.usage));
          const roh = repariereUmschrift(
            antwort.stopReason === "max_tokens" ? kappeAmSatzende(antwort.text.trim()) : antwort.text.trim(),
          );
          const pruefung = pruefeGrussText(roh, vorname);
          if (pruefung.ok) text = roh;
          else quelle = `fester Text (Modelltext verworfen: ${pruefung.grund})`;
        } finally {
          clearTimeout(timer);
        }
      }
    } catch (err) {
      // Keine Zeit mehr in DIESER Invocation: freigeben, der naechste Lauf in
      // zehn Minuten schreibt ihn. Jeder andere Fehler: der feste Text — am
      // Geburtstag zaehlt, dass der Gruss ankommt.
      if (err instanceof ZeitbudgetErschoepft || err instanceof BudgetUeberschritten) {
        await releaseNotification(userId, GEBURTSTAG_ART, schluessel).catch(() => {});
        return { status: "wartet", grund: "Zeitbudget dieses Laufs aufgebraucht — der Gruss kommt im nächsten." };
      }
      console.error(`Geburtstagsgruss ${userId}: Modellaufruf fehlgeschlagen — fester Text:`, err);
      quelle = "fester Text (Modellaufruf fehlgeschlagen)";
    }
    text = await durchsVorliebenTor(userId, text || grussRueckfall(vorname));

    // Erst in den Verlauf, dann zustellen: bei "nur Web-Chat" laeuft gar kein
    // Messenger, und der Chat soll wissen, worauf ein "Danke!" antwortet.
    await antwortZuerst(userId);
    try {
      await addCoachMessage(userId, "assistant", text);
    } catch (err) {
      console.error(`Geburtstagsgruss ${userId}: Speichern im Verlauf fehlgeschlagen:`, err);
    }
    const zustellung = await zustellen(wege, text, `Geburtstagsgruss ${userId}`);
    await confirmNotification(userId, GEBURTSTAG_ART, schluessel);
    if (!zustellung.ok) {
      return { status: "fehler", grund: `Text steht im Web-Chat, der Messenger hat ihn nicht angenommen: ${zustellung.fehler}` };
    }
    return {
      status: "gesendet",
      grund: `${lage.grund} ${quelle}${zustellung.kanal === "web" ? ", nur im Web-Chat (kein Messenger)" : ""}.`,
    };
  } catch (err) {
    // Eine Reservierung ohne Text gibt es hier nicht: bis zum claim wird nur
    // gelesen, danach faengt der innere Block alles ab, was das Modell betrifft.
    console.error(`Geburtstagsgruss ${userId} fehlgeschlagen:`, err);
    return { status: "fehler", grund: err instanceof Error ? err.message : String(err) };
  }
}

