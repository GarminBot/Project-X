"use client";

// Was der Athlet isst und wann sein Wochenplan kommt — EIN Formular fuer die
// Einrichtung (Schritt "Ueber dich") und /ernaehrung. Dieselben Felder,
// dieselbe Server-Aktion; wer es hier aendert, aendert es ueberall.
//
// Jede Angabe speichert fuer sich (Auswahl beim Klick, Freitext beim
// Verlassen des Feldes), mit einer Quittung daneben — dieselbe Regel wie in
// der ganzen Einrichtung.
//
// KEINE VORGABE SIEHT AUS WIE EINE ANGABE (lib/einrichten.ts): was nie
// gewaehlt wurde, ist nicht gewaehlt dargestellt. Vorgewaehlt ist nichts,
// auch nicht der Montag.

import type { ErnaehrungVorlieben } from "@/db/schema";
import { speichereEssplanAngaben } from "@/lib/essplanActions";
import {
  ALLERGIEN,
  BUDGETS,
  ERNAEHRUNGSFORMEN,
  KEIN_PLAN,
  KOCHWEISEN,
  KOCHZEITEN,
  MAX_ABNEIGUNGEN,
  MAX_ALLERGIEN_TEXT,
  PERSONEN_MAX,
  PERSONEN_MIN,
  VERSAND_AB_STUNDE,
  VERSANDTAG_NAMEN,
  VERSANDTAGE,
} from "@/lib/essplan";
import { FELD, Kacheln, Pillen, Quittung, useFeld } from "@/components/einrichten/Bausteine";

export default function EssplanAngaben({
  versandtag,
  vorlieben,
  mitVersandtag = true,
}: {
  versandtag: string | null;
  vorlieben: ErnaehrungVorlieben | null;
  mitVersandtag?: boolean;
}) {
  // Jede Angabe ist ein selbst speicherndes Feld (useFeld): eine Wahl sofort,
  // ein Text beim Tippen nach einer kurzen Pause. In der Einrichtung sichert
  // "Weiter" alle, bevor es weitergeht — vorher speicherten die Texte nur bei
  // onBlur, und am Handy ging ein getipptes "Kiwi" beim Tipp auf "Weiter"
  // verloren. Ein leerer Text ist eine Angabe (geloescht), kein Nichts.
  const sofort = { verzoegerungMs: 0 };
  const tagQ = useFeld<string | null>(versandtag, (v) => (v ? speichereEssplanAngaben({ versandtag: v }) : Promise.resolve({ ok: true })), sofort);
  const formQ = useFeld<string | null>(vorlieben?.form ?? null, (v) => (v ? speichereEssplanAngaben({ form: v }) : Promise.resolve({ ok: true })), sofort);
  const allergienQ = useFeld<string[]>(vorlieben?.allergien ?? [], (v) => speichereEssplanAngaben({ allergien: v }), {
    ...sofort,
    gleich: (a, b) => a.join("|") === b.join("|"),
  });
  const allergienTextQ = useFeld(vorlieben?.allergienText ?? "", (v) => speichereEssplanAngaben({ allergienText: v }), {
    gleich: (a, b) => a.trim() === b.trim(),
    feldId: "ep-allergien",
  });
  const abneigungenQ = useFeld(vorlieben?.abneigungen ?? "", (v) => speichereEssplanAngaben({ abneigungen: v }), {
    gleich: (a, b) => a.trim() === b.trim(),
    feldId: "ep-abneigungen",
  });
  const budgetQ = useFeld<string | null>(vorlieben?.budget ?? null, (v) => (v ? speichereEssplanAngaben({ budget: v }) : Promise.resolve({ ok: true })), sofort);
  const kochzeitQ = useFeld<string | null>(vorlieben?.kochzeit ?? null, (v) => (v ? speichereEssplanAngaben({ kochzeit: v }) : Promise.resolve({ ok: true })), sofort);
  // Nie gewaehlt = keine Wahl dargestellt; geplant wird dann mit Vorkochen
  // (KOCHWEISE_VORGABE) — das sagt der Hinweis darunter.
  const kochweiseQ = useFeld<string | null>(vorlieben?.kochweise ?? null, (v) => (v ? speichereEssplanAngaben({ kochweise: v }) : Promise.resolve({ ok: true })), sofort);
  // Nie gewaehlt = keine Wahl dargestellt; gerechnet wird dann fuer einen.
  const personenQ = useFeld<number | null>(vorlieben?.personen ?? null, (v) => (v != null ? speichereEssplanAngaben({ personen: v }) : Promise.resolve({ ok: true })), sofort);
  const tag = tagQ.wert;
  const form = formQ.wert;
  const allergien = allergienQ.wert;
  const allergienText = allergienTextQ.wert;
  const abneigungen = abneigungenQ.wert;
  const budget = budgetQ.wert;
  const kochzeit = kochzeitQ.wert;
  const kochweise = kochweiseQ.wert;
  const personen = personenQ.wert;

  return (
    <div className="space-y-5">
      <Kacheln
        label="Wie isst du?"
        spalten={2}
        optionen={ERNAEHRUNGSFORMEN.map((f) => ({ id: f.id, name: f.name, beschreibung: f.beschreibung }))}
        wert={form}
        onWahl={(id) => {
          formQ.setze(id);
        }}
        quittung={<Quittung zustand={formQ.zustand} text={formQ.fehler} />}
      />

      <Pillen
        label="Allergien und Unverträglichkeiten"
        optionen={ALLERGIEN.map((a) => ({ id: a.id, name: a.name }))}
        werte={allergien}
        onUmschalten={(id) => {
          const jetzt = allergienQ.jetzt();
          allergienQ.setze(jetzt.includes(id) ? jetzt.filter((x) => x !== id) : [...jetzt, id]);
        }}
        quittung={<Quittung zustand={allergienQ.zustand} text={allergienQ.fehler} />}
        hinweis="Kommt im Plan nie vor — auch nicht als Zutat. Jeder Plan wird vor dem Versand darauf geprüft."
      />

      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <label htmlFor="ep-allergien" className="text-[12.5px] text-muted">
            Sonst noch etwas, das du nicht verträgst?
          </label>
          <Quittung zustand={allergienTextQ.zustand} text={allergienTextQ.fehler} />
        </div>
        <input
          id="ep-allergien"
          type="text"
          maxLength={MAX_ALLERGIEN_TEXT}
          placeholder="z.B. Kiwi, Sellerie, Fruktose"
          value={allergienText}
          onChange={(e) => allergienTextQ.setze(e.target.value)}
          onBlur={() => void allergienTextQ.sichere()}
          className={FELD}
        />
      </div>

      <div>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <label htmlFor="ep-abneigungen" className="text-[12.5px] text-muted">
            Was du gar nicht magst
          </label>
          <Quittung zustand={abneigungenQ.zustand} text={abneigungenQ.fehler} />
        </div>
        <input
          id="ep-abneigungen"
          type="text"
          maxLength={MAX_ABNEIGUNGEN}
          placeholder="z.B. Pilze, Oliven, Rosenkohl"
          value={abneigungen}
          onChange={(e) => abneigungenQ.setze(e.target.value)}
          onBlur={() => void abneigungenQ.sichere()}
          className={FELD}
        />
      </div>

      <Kacheln
        label="Budget"
        spalten={3}
        optionen={BUDGETS.map((b) => ({ id: b.id, name: b.name, beschreibung: b.beschreibung }))}
        wert={budget}
        onWahl={(id) => {
          budgetQ.setze(id);
        }}
        quittung={<Quittung zustand={budgetQ.zustand} text={budgetQ.fehler} />}
      />

      <Kacheln
        label="Zeit zum Kochen pro Tag"
        spalten={3}
        optionen={KOCHZEITEN.map((k) => ({ id: k.id, name: k.name, beschreibung: k.beschreibung }))}
        wert={kochzeit}
        onWahl={(id) => {
          kochzeitQ.setze(id);
        }}
        quittung={<Quittung zustand={kochzeitQ.zustand} text={kochzeitQ.fehler} />}
      />

      <Kacheln
        label="Wie kochst du?"
        spalten={2}
        optionen={KOCHWEISEN.map((k) => ({ id: k.id, name: k.name, beschreibung: k.beschreibung }))}
        wert={kochweise}
        onWahl={(id) => {
          kochweiseQ.setze(id);
        }}
        quittung={<Quittung zustand={kochweiseQ.zustand} text={kochweiseQ.fehler} />}
        hinweis={
          kochweise === "frisch"
            ? "Mittags und abends frisch, jeden Abend ein anderes Gericht — ab dem nächsten Plan."
            : kochweise
              ? "Höchstens einmal am Tag kochen, dafür auf Vorrat. Am Tag steht, was du für welche Mahlzeit vorkochst — ab dem nächsten Plan."
              : "Ohne Wahl gilt Vorkochen: höchstens einmal am Tag kochen, mittags Vorgekochtes oder etwas ohne Kochen."
        }
      />

      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
          <span id="ep-personen" className="text-[12.5px] text-muted">
            Für wie viele Personen kaufst du ein?
          </span>
          <Quittung zustand={personenQ.zustand} text={personenQ.fehler} />
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="ep-personen">
          {Array.from({ length: PERSONEN_MAX - PERSONEN_MIN + 1 }, (_, i) => PERSONEN_MIN + i).map((n) => {
            const aktiv = personen === n;
            return (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={aktiv}
                aria-label={n === 1 ? "Nur für mich" : `${n} Personen`}
                onClick={() => {
                  personenQ.setze(n);
                }}
                className={[
                  "min-w-[2.25rem] rounded-full border px-3 py-1 text-[13px] transition-colors",
                  aktiv
                    ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] font-medium text-ink"
                    : "border-hairline text-muted hover:border-rule",
                ].join(" ")}
              >
                {n}
              </button>
            );
          })}
        </div>
        <p className="mt-2 max-w-[80ch] text-[11.5px] leading-snug text-faint">
          {personen != null && personen > 1
            ? `Dein Plan bleibt auf dich abgestimmt. Einkaufsliste und Mengen gelten für alle ${personen} — ab dem nächsten Plan.`
            : "Dein Plan bleibt auf dich abgestimmt. Kochst du für mehrere, rechnen Einkaufsliste und Mengen für alle — ohne Angabe für dich allein."}
        </p>
      </div>

      {mitVersandtag ? (
        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
            <span id="ep-tag" className="text-[12.5px] text-muted">
              An welchem Tag soll dein Wochenplan kommen?
            </span>
            <Quittung zustand={tagQ.zustand} text={tagQ.fehler} />
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-labelledby="ep-tag">
            {[...VERSANDTAGE, KEIN_PLAN].map((id) => {
              const aktiv = tag === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={aktiv}
                  aria-label={id === KEIN_PLAN ? "Keinen Wochenplan" : VERSANDTAG_NAMEN[id as keyof typeof VERSANDTAG_NAMEN]}
                  onClick={() => {
                    tagQ.setze(id);
                  }}
                  className={[
                    "rounded-full border px-3 py-1 text-[13px] transition-colors",
                    aktiv
                      ? "border-[color:var(--brand-line)] bg-[color:var(--brand-tint)] font-medium text-ink"
                      : "border-hairline text-muted hover:border-rule",
                  ].join(" ")}
                >
                  {id === KEIN_PLAN ? "Keinen Plan" : id}
                </button>
              );
            })}
          </div>
          <p className="mt-2 max-w-[80ch] text-[11.5px] leading-snug text-faint">
            {tag && tag !== KEIN_PLAN
              ? `Kommt jeden ${VERSANDTAG_NAMEN[tag as keyof typeof VERSANDTAG_NAMEN]} ab ${VERSAND_AB_STUNDE} Uhr und gilt für die sieben Tage ab dann — per Telegram, sonst per Mail, und immer im Coach-Chat.`
              : tag === KEIN_PLAN
                ? "Kein Wochenplan. Du kannst ihn hier jederzeit einschalten."
                : "Einmal pro Woche ein Essplan für die nächsten sieben Tage, abgestimmt auf dein Training — mit Portionen, Proteinziel, Trinkmenge und Einkaufsliste."}
          </p>
        </div>
      ) : null}
    </div>
  );
}
