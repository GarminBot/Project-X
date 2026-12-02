/**
 * /profil — wer du bist und wie der Coach mit dir arbeitet.
 *
 * ── ZWEI ENTSCHEIDUNGEN PRAEGEN DIESE SEITE ────────────────────────────────
 *
 * 1. JEDE AENDERUNG SPEICHERT VON SELBST. Es gibt keinen "Uebernehmen"- und
 *    keinen "Speichern"-Knopf mehr. Die Ausnahmen sind genau zwei, und beide
 *    aus demselben Grund: eine Notiz und ein Dokument werden HINZUGEFUEGT,
 *    nicht geaendert — dort muss man sagen koennen, wann man fertig ist.
 *    Der Widerruf der Zyklus-Einwilligung fragt nach, weil er loescht.
 *
 * 2. WAS ANDERSWO STEHT, STEHT NICHT MEHR HIER. Der Saisonkalender, das
 *    Wochenskelett und der Phasenplan-Upload standen doppelt — sie gehoeren
 *    auf /plan, wo man mit ihnen auch etwas tun kann. Die Ableitung aus
 *    Sportart und Level ("was daraus folgt") ist dafuer aus einem Aufklapper
 *    ganz unten dorthin gerueckt, wo man sie waehlt.
 */

import { getCocktail, hasStrengthSlot, LEVELS, SPORTS } from "@/lib/framework";
import { offeneSportBezuege, offeneWochenzahlen } from "@/lib/skeleton";
import { abgelegteFamilien, sportBezuege, sportwechselHinweise, sportwechselLaeuft } from "@/lib/sportwechsel";
import { todayIsoZurich } from "@/lib/time";
import { Hinweis } from "@/components/dashboard/Bausteine";
import { sportBeispiele } from "@/lib/sportBeispiele";
import { nameFuerStil, TRAINING_APPROACH_ANZEIGE } from "@/lib/coachStil";
import Link from "next/link";
import { requireExistingUser } from "@/lib/auth";
import { hatAdminZugang } from "@/lib/rollen";
import KontoPanel from "@/components/KontoPanel";
import MfaPanel from "@/components/MfaPanel";
import { getAthleteProfile, getMemoryEntries, getRaces } from "@/lib/repo";
import {
  deleteMemoryEntryAction,
  resetCoachKnowledgeAction,
  submitAthleteKnowledgeAction,
} from "@/lib/actions";
import ResetCoachButton from "@/components/ResetCoachButton";
import SubmitButton from "@/components/SubmitButton";
import { AutoMehrfach, AutoText, AutoWahl } from "@/components/profil/Auto";
import { ZyklusSchalter } from "@/components/profil/Schalter";
import PdfAblage from "@/components/profil/PdfAblage";
import { Abschnitt } from "@/components/analytics/klartext/Rahmen";
import AppInstallieren from "@/components/AppInstallieren";
import AbmeldenKnopf from "@/components/AbmeldenKnopf";
import ThemeSchalter from "@/components/ThemeSchalter";
import MehrKacheln from "@/components/profil/MehrKacheln";
import { dauerText } from "@/lib/zeitformat";
import { bewertungVon } from "@/lib/bewertungRepo";
import { darfErscheinen, istInsider, profilStatusText, sterneText } from "@/lib/bewertung";
import { bewertungLoeschenAction, bewertungNichtZeigenAction } from "@/lib/bewertungActions";

export const metadata = { title: "Profil" };

const sourceLabel = (source: string) => {
  if (source === "manual") return "selbst notiert";
  if (source === "coach-memo") return "vom Coach gemerkt";
  if (source === "chat") return "aus dem Gespräch";
  if (source.startsWith("pdf:")) return source.slice(4);
  if (source.startsWith("phaseplan:")) return source.slice(10);
  return source;
};

/**
 * Der Kopf sagt den Zustand in einem Satz — dieselbe Regel wie auf /plan.
 * Ohne Ziel ist die ehrliche Aussage nicht "Dein Profil", sondern dass das
 * Wichtigste fehlt.
 */
function schlagzeile(ziel: string): { kopf: string; rest: string } {
  const z = ziel.trim();
  if (!z) return { kopf: "Noch kein Ziel", rest: "— sag dem Coach, worauf du hinarbeitest." };
  // Ein Ziel ist meist "was" plus "bis wann". Der erste Teil traegt die
  // Auszeichnung, der Rest laeuft normal weiter.
  const m = /^(.*?)(\s+(?:bis|am|im|Ende|Anfang|Mitte)\s.*)$/i.exec(z);
  return m ? { kopf: m[1], rest: m[2].trim() } : { kopf: z, rest: "" };
}

const WOCHENTAG_NAME: Record<string, string> = { Mo: "Montag", Di: "Dienstag", Mi: "Mittwoch", Do: "Donnerstag", Fr: "Freitag", Sa: "Samstag", So: "Sonntag" };

export default async function ProfilPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await requireExistingUser();
  const [profile, memory, mfa, anmeldung, bewertung] = await Promise.all([
    getAthleteProfile(user.sub),
    getMemoryEntries(user.sub),
    (await import("@/lib/supabase/mfa")).mfaLage(),
    // Mit Passwort oder nur Google? Das Loeschformular fragt danach
    // (lib/kontoLoeschen.ts); ohne Antwort gilt wie bisher das Passwort.
    (await import("@/lib/supabase/konto")).anmeldeArt(user.sub),
    // Die eigene Bewertung (lib/bewertung.ts) — nur sichtbar, wenn es eine gibt.
    bewertungVon(user.sub),
  ]);
  const { error } = await searchParams;

  // Fynns Delta vom 14.11.2026 (lib/sportwechsel.ts): was eine abgelegte Sportart in den
  // ersten 28 Tagen nach dem Wechsel noch nennt. Die Wettkaempfe nur dann geladen.
  const heute = todayIsoZurich();
  const wechsel = profile.letzterSportwechsel;
  const wechselHinweise = sportwechselLaeuft(wechsel, heute)
    ? sportwechselHinweise(
        sportBezuege({
          ereignis: wechsel,
          familien: abgelegteFamilien(wechsel, [profile.sport, ...profile.secondarySports], profile.trainingSkeleton),
          heute,
          rahmen: profile.constraints,
          vorlieben: profile.preferences,
          anweisungen: profile.methodologyPreference,
          gedaechtnis: memory,
          rennen: await getRaces(user.sub).catch(() => []),
        }),
      )
    : [];

  const cocktail = getCocktail(profile.sport, profile.level);
  // Beispiele der eigenen Sportart (lib/sportBeispiele.ts) statt fest Laufen.
  const beispiele = sportBeispiele(profile.sport);
  const sportLabel = SPORTS.find((s) => s.id === profile.sport)?.label ?? profile.sport;
  const levelLabel = LEVELS.find((l) => l.id === profile.level)?.label ?? profile.level;
  const zweit = profile.secondarySports
    .map((id) => SPORTS.find((s) => s.id === id)?.label)
    .filter(Boolean)
    .join(" + ");
  const kopf = schlagzeile(profile.goal);

  // Was aus Sportart und Level folgt — die Ableitung steht dort, wo man sie
  // waehlt, statt in einem Aufklapper am Seitenende.
  //
  // BEWUSST KEINE Kennzahlen-Zellen: das sind Saetze, keine Messungen. In der
  // Display-Schrift einer Kennzahl gesetzt, liefen sie auf einem schmalen
  // Handy ineinander — und eine grosse Ziffernzeile verspricht ohnehin einen
  // gemessenen Wert, den es hier nicht gibt.
  const folgen: { label: string; wert: string; notiz?: string }[] = [
    { label: "Dein Test", wert: cocktail.kpi },
    { label: "Lockere Einheiten", wert: cocktail.lit },
    { label: "Harte Einheiten", wert: cocktail.hit },
    ...(hasStrengthSlot(profile.sport)
      ? [
          {
            label: "Kraft",
            wert: profile.level === "einsteiger" ? "1–2×/Woche Eigengewicht" : "2×/Woche Maximalkraft",
            notiz:
              profile.level === "einsteiger"
                ? "Bewegungsqualität vor Last"
                : "3–6 Wiederholungen, nicht direkt vor der harten Einheit",
          },
        ]
      : []),
  ];

  // Zyklusdaten sind fuer einen Athleten, der "maennlich" angegeben hat,
  // schlicht nicht anwendbar — der Abschnitt waere dort Rauschen. Umgekehrt
  // wird NICHTS abgeleitet (RF-16): wer nichts angegeben hat, sieht ihn.
  const zyklusSichtbar = profile.sex !== "m" || Boolean(profile.cycleConsentAt);

  return (
    <div className="mx-auto w-full max-w-[64rem] space-y-9">
      {/* ── KOPF ───────────────────────────────────────────────────────── */}
      <header className="rise rise-1">
        <p className="mb-2 text-[12.5px] text-muted">
          {sportLabel}
          {zweit ? ` + ${zweit}` : ""} · {levelLabel} ·{" "}
          {profile.weeklyGoalHours ? `${dauerText(profile.weeklyGoalHours * 60)} pro Woche` : "Umfang offen"}
        </p>
        <h1 className="font-[family-name:var(--font-display)] text-[32px] font-extrabold leading-[1.04] tracking-[-0.03em] text-ink sm:text-[40px]">
          <span className="text-brand [text-decoration-color:color-mix(in_srgb,var(--brand)_45%,transparent)] [text-decoration-line:underline] [text-decoration-style:dotted] [text-decoration-thickness:2px] [text-underline-offset:7px]">
            {kopf.kopf}
          </span>{" "}
          {kopf.rest}
        </h1>
        <p className="mt-3 max-w-[62ch] text-[15px] leading-relaxed text-muted">
          {nameFuerStil(profile.coachStyle)} begleitet dich. Alles hier speichert von selbst — du
          musst nichts bestätigen.
        </p>
      </header>

      {error ? (
        <div className="rise rise-1 border-l-2 border-rose-500 pl-3 text-[13.5px] text-rose-600 dark:text-rose-400">
          {error.split(" | ").map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      ) : null}

      {/* ── MEHR ───────────────────────────────────────────────────────────
          Was nicht in der Leiste steht (02.12.2026, kein Menue mehr): als
          Kacheln gleich unter dem Kopf, wie bei TikTok und Instagram hinter
          dem Profil. Die Liste kommt aus lib/appMenue.ts. */}
      <div className="rise rise-1">
        <MehrKacheln admin={hatAdminZugang(profile.role)} />
      </div>

      {/* ── DEIN SPORT ─────────────────────────────────────────────────── */}
      <div className="rise rise-2">
        <Abschnitt
          id="sport"
          titel="Dein Sport"
          satz="Sportart und Level bestimmen, wie dein Coach Zonen, Inhalte, Tapering und Ernährung herleitet."
        >
          <div className="space-y-5">
            <AutoWahl
              feld="sport"
              label="Hauptsportart"
              spalten={3}
              wert={profile.sport}
              optionen={SPORTS.map((s) => ({ id: s.id, name: s.label }))}
            />
            <AutoMehrfach
              feld="secondarySports"
              label="Dazu noch (Hybrid)"
              wert={profile.secondarySports}
              optionen={SPORTS.filter((s) => s.id !== profile.sport).map((s) => ({ id: s.id, name: s.label }))}
              hinweis="Die Hauptsportart trägt die Schlüsseleinheiten, weitere ersetzen lockere Umfänge."
            />
            {/* Fynns Delta vom 14.11.2026: ein fester Termin, der eine abgelegte Sportart nennt, bleibt, bis
                du etwas sagst — nicht still weiter, nicht still weg (lib/skeleton.ts). */}
            {offeneSportBezuege(profile.trainingSkeleton).map((o) => (
              <Hinweis key={`${o.tag}-${o.slot ?? "g"}`} art="warnung">
                In deinem Wochenplan steht noch «{o.termin}» am {WOCHENTAG_NAME[o.tag]}. {o.sportName} gehört nicht mehr zu deinen
                Sportarten. Der Termin bleibt, bis du etwas sagst: sag dem Coach im Chat, ob er bleibt.
              </Hinweis>
            ))}
            {offeneWochenzahlen(profile.trainingSkeleton).map((z) => (
              <Hinweis key={`zahl-${z.typ}`} art="warnung">
                Die Abmachung «{z.text}» pro Woche stammt von vor deinem Sportartwechsel. Sie gilt weiter, bis du etwas sagst: sag
                dem Coach im Chat, ob sie bleibt.
              </Hinweis>
            ))}
            {wechselHinweise.length > 0 && (
              <Hinweis>
                Seit deinem Sportartwechsel: {wechselHinweise.join(" ")} Bis du es bestätigst, plant der Coach nichts mehr danach.
                Was nicht mehr gilt, änderst du hier oder sagst es ihm im Chat.
              </Hinweis>
            )}
            <AutoWahl
              feld="level"
              label="Level"
              spalten={1}
              wert={profile.level}
              optionen={LEVELS.map((l) => ({ id: l.id, name: l.label, beschreibung: l.description }))}
            />
            <div className="border-t border-hairline pt-4">
              <p className="mb-3 text-[12.5px] text-muted">Was daraus folgt</p>
              <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                {folgen.map((f) => (
                  <div key={f.label} className="flex items-baseline justify-between gap-4 border-b border-hairline pb-2">
                    <dt className="shrink-0 text-[12.5px] text-muted">{f.label}</dt>
                    <dd className="text-right text-[13.5px] text-ink">
                      {f.wert}
                      {f.notiz ? <span className="block text-[11.5px] leading-snug text-faint">{f.notiz}</span> : null}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Abschnitt>
      </div>

      {/* ── DEIN RAHMEN ────────────────────────────────────────────────── */}
      <div className="rise rise-3">
        <Abschnitt
          id="rahmen"
          titel="Dein Rahmen"
          satz="Worauf du hinarbeitest, wie viel Zeit du hast und was der Coach sonst berücksichtigen soll."
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <AutoText
                feld="goal"
                label="Saisonziel"
                wert={profile.goal}
                platzhalter={`z.B. ${beispiele.ziel}`}
              />
            </div>
            <AutoText
              feld="weeklyGoalHours"
              label="Wochenbudget (Stunden)"
              typ="number"
              wert={profile.weeklyGoalHours ? String(profile.weeklyGoalHours) : ""}
              platzhalter="leer = Coach bestimmt"
              hinweis="Leer lassen, wenn er das Volumen selbst wählen soll."
            />
            <AutoText feld="city" label="Wohnort (für das Wetter)" wert={profile.city} platzhalter="Zürich" />
            <AutoText
              feld="timezone"
              label="Zeitzone"
              wert={profile.timezone}
              platzhalter="Europe/Zurich"
              liste="zeitzonen"
              optionen={[
                "Europe/Zurich",
                "Europe/Berlin",
                "Europe/London",
                "America/New_York",
                "America/Los_Angeles",
                "Asia/Tokyo",
                "Australia/Sydney",
              ]}
              hinweis="Bestimmt Uhrzeit und Morgennachricht."
            />
            <AutoText
              feld="trainingAgeYears"
              label="Seit wie vielen Jahren trainierst du?"
              typ="number"
              wert={profile.trainingAgeYears != null ? String(profile.trainingAgeYears) : ""}
              platzhalter="z.B. 4"
              hinweis="Bestimmt, wie schnell dein Körper anpasst — nicht dasselbe wie das Level."
            />
            <div className="sm:col-span-2">
              <AutoText
                feld="constraints"
                label="Rahmenbedingungen"
                zeilen={2}
                wert={profile.constraints}
                platzhalter="z.B. Bürojob, wenig Zeit unter der Woche, Knie war früher empfindlich"
              />
            </div>
            <div className="sm:col-span-2">
              <AutoText
                feld="preferences"
                label="Vorlieben"
                zeilen={2}
                wert={profile.preferences}
                platzhalter={`z.B. ${beispiele.vorlieben}`}
              />
            </div>
          </div>

          {/* ── KOERPERDATEN ──────────────────────────────────────────────
              Sie waren bis hierher nur im Chat setzbar, obwohl der gerechnete
              Tagesbedarf ohne sie gar nicht entsteht — er faellt dann still
              auf eine Schaetzung zurueck. */}
          <div className="mt-6 border-t border-hairline pt-4">
            <p className="mb-3 max-w-[80ch] text-[12.5px] text-muted">
              Für den Kalorienbedarf. Fehlt etwas davon, schätzt der Coach — mit diesen drei Angaben
              rechnet er stattdessen. Am Geburtstag gratuliert er dir.
            </p>
            <div className="grid gap-5 sm:grid-cols-3">
              {/* Das volle Datum statt nur des Jahrgangs (29.09.2026): Konten von
                  vor der Datumsfrage in der Registrierung hatten sonst keinen
                  Weg, ihren Geburtstag nachzutragen. */}
              <AutoText
                feld="birthDate"
                label="Geburtsdatum"
                typ="date"
                wert={profile.birthDate ?? ""}
                hinweis={
                  !profile.birthDate && profile.birthYear != null
                    ? `Gespeichert: Jahrgang ${profile.birthYear}. Mit dem ganzen Datum weiss dein Coach auch, wann du Geburtstag hast.`
                    : undefined
                }
              />
              <AutoText
                feld="heightCm"
                label="Grösse (cm)"
                typ="number"
                wert={profile.heightCm != null ? String(profile.heightCm) : ""}
                platzhalter="178"
              />
              <AutoWahl
                feld="sex"
                label="Geschlecht"
                spalten={3}
                wert={profile.sex ?? ""}
                optionen={[
                  { id: "w", name: "weiblich" },
                  { id: "m", name: "männlich" },
                  { id: "", name: "keine Angabe" },
                ]}
              />
            </div>
            <p className="mt-2 text-[11.5px] text-faint">
              Dein Gewicht kommt von der Waage oder aus dem Chat — hier gibt es kein Feld dafür, weil
              es sich täglich ändert.
            </p>
          </div>
        </Abschnitt>
      </div>

      {/* ── WIE DER COACH AUFTRITT ─────────────────────────────────────── */}
      <div className="rise rise-4">
        {/* Wer dich begleitet, wie ausfuehrlich, die Anweisungen und die
            Morgennachricht stehen seit dem 15.09.2026 im Coach-Chat — dort,
            wo der Coach spricht. Hier bleibt, was das TRAINING steuert. */}
        <Abschnitt
          id="auftreten"
          titel="Wie hart du trainieren willst"
          satz={
            <>
              Wer dich begleitet, wie ausführlich er schreibt und wann er sich meldet, stellst du im{" "}
              <Link href="/coach" className="underline decoration-hairline underline-offset-2 hover:text-ink">
                Coach-Chat
              </Link>{" "}
              ein.
            </>
          }
        >
          <div className="space-y-5">
            <AutoWahl
              feld="trainingApproach"
              label="Wie hart du trainieren willst"
              spalten={2}
              wert={profile.trainingApproach}
              optionen={TRAINING_APPROACH_ANZEIGE.map((a) => ({
                id: a.id,
                name: a.name,
                beschreibung: a.beschreibung,
              }))}
              hinweis="Das verschiebt, wo im möglichen Bereich dein Training liegt — nicht die Grenzen selbst. Zeigen deine Werte Überlastung, wird auch auf „Maximal“ reduziert. Dein Plan zieht beim nächsten Aufbau nach; sag es dem Coach im Chat, wenn es sofort gelten soll."
            />
          </div>
        </Abschnitt>
      </div>

      {/* ── WAS ER ÜBER DICH WEISS ─────────────────────────────────────── */}
      <div className="rise rise-4">
        <Abschnitt
          id="gedaechtnis"
          titel="Was er über dich weiss"
          meta={memory.length ? `${memory.length} ${memory.length === 1 ? "Notiz" : "Notizen"}` : undefined}
          satz="Sein Gedächtnis. Einzelne Einträge — du kannst jeden davon löschen, und er merkt sich von sich aus, was im Gespräch wichtig war."
        >
          {memory.length > 0 ? (
            <ul className="mb-5">
              {memory.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-4 border-b border-hairline py-2.5">
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-[0.06em] text-faint">
                      {sourceLabel(m.source)} · {new Date(m.createdAt).toLocaleDateString("de-CH")}
                    </p>
                    <p className="mt-0.5 whitespace-pre-wrap text-[13px] leading-snug text-muted">{m.content}</p>
                  </div>
                  <form action={deleteMemoryEntryAction.bind(null, m.id)}>
                    <button
                      type="submit"
                      className="shrink-0 text-[12.5px] text-faint hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      Löschen
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-5 text-[13.5px] text-faint">Noch nichts hinterlegt.</p>
          )}

          {/* Die zwei Ausnahmen von "speichert von selbst": eine Notiz und ein
              Dokument werden HINZUGEFUEGT. Beim Hinzufuegen muss man sagen
              koennen, wann man fertig ist — beim Aendern nicht. */}
          <form action={submitAthleteKnowledgeAction} className="grid gap-5 sm:grid-cols-2">
            <input type="hidden" name="returnTo" value="/profil" />
            <div>
              <label htmlFor="notiz" className="mb-1 block text-[12.5px] text-muted">
                Etwas ergänzen
              </label>
              <textarea
                id="notiz"
                name="trainingHistoryText"
                rows={3}
                placeholder={`z.B. ${beispiele.ergaenzen}`}
                className="feld leading-snug"
              />
              <SubmitButton
                pendingText="Wird gemerkt…"
                className="knopf-zweit-klein mt-2"
              >
                Merken
              </SubmitButton>
            </div>
            <div>
              <p className="mb-1 text-[12.5px] text-muted">Oder Unterlagen als PDF</p>
              <PdfAblage name="historyFile" />
              <p className="mt-2 text-[11.5px] leading-snug text-faint">
                Trainingsplan, Laborbericht, Übergabe vom bisherigen Coach — mehrere möglich, kein
                Zeichenlimit. Wird vollständig gelesen und geht sofort los; das dauert ein paar
                Sekunden. Steht ein Plan darin, richtet er sich danach.
              </p>
            </div>
          </form>
        </Abschnitt>
      </div>

      {/* ── ZYKLUSDATEN ────────────────────────────────────────────────────
          Art. 9 DSGVO: eine besondere Kategorie darf nicht in einer
          allgemeinen Zustimmung mitlaufen und nicht als Nebenwirkung einer
          anderen Einstellung entstehen. Deshalb ein eigener Abschnitt mit
          eigenem Text — und als einziger auf dieser Seite mit einer Rueckfrage
          beim Abschalten, weil der Widerruf loescht. */}
      {zyklusSichtbar ? (
        <div className="rise rise-4">
          <Abschnitt
            id="zyklus"
            titel="Zyklusdaten"
            satz="Eine ausbleibende Periode ist das bekannteste Warnzeichen für zu geringe Energieverfügbarkeit (RED-S). Wenn du magst, beziehe ich sie als eines von mehreren Signalen mit ein."
          >
            <ZyklusSchalter erteiltAm={profile.cycleConsentAt} />
            <div className="mt-3 max-w-[80ch] space-y-2 border-t border-hairline pt-3 text-[12.5px] leading-relaxed text-muted">
              <p>
                <span className="text-ink">Was ich damit nicht mache:</span> dein Training nach
                Zyklusphase steuern. Die Studienlage dazu ist umstritten — ich würde mir die Regel
                also ausdenken.
              </p>
              <p>
                Das sind besonders geschützte Gesundheitsdaten. Ohne deine Zustimmung werden sie{" "}
                <span className="text-ink">verworfen</span> statt gespeichert, auch wenn deine App
                sie schickt. Mit ihr laufen alle deine Coach-Anfragen zusätzlich über einen festen
                KI-Anbieter statt über eine wechselnde Liste. Ein Widerruf{" "}
                <span className="text-ink">löscht</span> die Daten.
              </p>
            </div>
          </Abschnitt>
        </div>
      ) : null}

      {/* ── DEINE BEWERTUNG ────────────────────────────────────────────────
          Nur, wenn es eine gibt (lib/bewertung.ts). Zuruecknehmen geht mit
          einem Tipp — so leicht, wie die Zustimmung gegeben wurde. */}
      {bewertung?.wert != null ? (
        <div className="rise rise-4">
          <Abschnitt id="bewertung" titel="Deine Bewertung" satz="Was du über Sniixx gesagt hast.">
            <p className="text-[15px] text-ink">
              <span aria-hidden="true" className="tracking-[0.08em]">
                {sterneText(bewertung.wert)}
              </span>{" "}
              {bewertung.wert} von 5
              {bewertung.bewertetAm ? <span className="text-faint"> · {new Date(bewertung.bewertetAm).toLocaleDateString("de-CH")}</span> : null}
            </p>
            {bewertung.text ? <p className="mt-1.5 max-w-[80ch] whitespace-pre-wrap text-[13.5px] leading-snug text-muted">«{bewertung.text}»</p> : null}
            <p className="mt-3 max-w-[80ch] text-[13px] leading-snug text-muted">{profilStatusText(bewertung, istInsider(profile))}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {darfErscheinen(bewertung.zustimmung) ? (
                <form action={bewertungNichtZeigenAction}>
                  <SubmitButton pendingText="Wird zurückgenommen…" className="knopf-zweit-klein">
                    Nicht mehr zeigen
                  </SubmitButton>
                </form>
              ) : null}
              <form action={bewertungLoeschenAction}>
                <SubmitButton pendingText="Wird gelöscht…" className="knopf-zweit-klein">
                  Bewertung löschen
                </SubmitButton>
              </form>
            </div>
          </Abschnitt>
        </div>
      ) : null}

      {/* ── KONTO ──────────────────────────────────────────────────────── */}
      <div className="rise rise-4 space-y-6">
        <MfaPanel lage={mfa} pflicht={hatAdminZugang(profile.role)} />
        <KontoPanel email={user.email} name={user.name} mitPasswort={anmeldung?.mitPasswort ?? true} />

        {/* Installierbar als App (PWA): Knopf oder Anleitung je Plattform,
            Texte in lib/pwa.ts. */}
        <Abschnitt id="app" titel="Sniixx als App">
          <AppInstallieren />
        </Abschnitt>

        {/* Hell, dunkel oder wie das System — bis zum 02.12.2026 im Menue.
            Der Knopf in der Kopfzeile wechselt nur hell gegen dunkel; der
            Rueckweg zu „System“ geht hier. */}
        <Abschnitt id="darstellung" titel="Darstellung">
          <ThemeSchalter voll />
        </Abschnitt>

        <Abschnitt id="neustart" titel="Neu anfangen">
          <p className="mb-3 max-w-[80ch] text-[13.5px] text-muted">
            Löscht Ziel, Rahmenbedingungen, Vorlieben, das ganze Gedächtnis und den Chatverlauf. Deine
            Geräte, Trainings und Wettkämpfe bleiben — das sind Messwerte, keine Annahmen.
          </p>
          <ResetCoachButton action={resetCoachKnowledgeAction} />
        </Abschnitt>

        {/* Ganz unten, wie in den Einstellungen jeder App — bis zum
            02.12.2026 der letzte Eintrag im Menue. */}
        <div className="border-t border-hairline pt-6">
          <AbmeldenKnopf />
        </div>
      </div>
    </div>
  );
}
