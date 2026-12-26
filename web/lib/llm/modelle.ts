// Welche Modelle es gibt und was sie koennen — die einzige Wahrheit darueber.
//
// ── WARUM EINE REGISTRY ─────────────────────────────────────────────────────
// Bisher standen Modell-IDs an vier Stellen: als Konstanten in
// lib/modelRouting.ts, als Preistabelle in lib/pricing.ts, als
// Umgebungsvariablen und als Vorgabewert in lib/coach.ts. Solange nur Claude
// lief, war das harmlos — alle Claude-Modelle koennen dasselbe. Mit DeepSeek
// stimmt das nicht mehr, und der Unterschied ist nicht kosmetisch:
//
//   DeepSeek V4 Flash kann KEINE BILDER.
//
// Gemessen am 14.08. ueber OpenRouters Modell-Endpunkt:
//   deepseek/deepseek-v4-flash-0731 -> input_modalities: ["text"]
//   anthropic/claude-haiku-4.5      -> input_modalities: ["text","image","file"]
//
// Ein Athlet, dessen Bild-Modell versehentlich auf DeepSeek stuende, bekaeme
// auf sein Essensfoto entweder einen Fehler oder — schlimmer — eine erfundene
// Analyse ohne das Bild gesehen zu haben. Genau das verhindert diese Datei.
//
// ── WAS HIER NICHT STEHT ────────────────────────────────────────────────────
// Preise stehen weiterhin in lib/pricing.ts. Die beiden Dateien haben
// verschiedene Aufgaben: pricing.ts rechnet ab, was passiert IST; diese Datei
// entscheidet, was passieren DARF. Sie doppelt bewusst nicht.

/** Wer den Aufruf ausfuehrt. Ergibt sich aus der ID, siehe `anbieterVon`. */

export type Anbieter = "anthropic" | "openrouter";

// ── DIE MODELL-IDs, ALLE AN EINER STELLE ────────────────────────────────────
//
// Sie standen bis hierher an sieben Stellen verteilt: als Konstanten im
// Routing, als drei Umgebungs-Vorgaben in lib/coach.ts, als PLAN_MODELL in
// lib/phasePlan.ts und einmal inline in lib/trainingHistory.ts. Der Guard
// (scripts/guard-llm.mjs) laesst ausserhalb dieser Datei keine Modell-ID mehr
// zu — nicht aus Ordnungsliebe, sondern weil eine verstreute ID genau das
// Symptom erzeugt hat, um das es hier geht: ein Pfad, der die Modellwahl des
// Kontos stillschweigend ignoriert, weil er sein Modell selbst mitbringt.

export const HAIKU = "claude-haiku-4-5";
export const SONNET = "claude-sonnet-5";
/**
 * DeepSeek V4 Pro — seit Phase 2 des GLM-Umbaus (27.08.2026) NIRGENDS mehr
 * Vorgabe (Plan und ungefragte Nachrichten laufen auf GLM).
 * Bleibt im Register, damit eine bestehende Athletenwahl auf Pro weiter
 * aufloest, statt lautlos zu verschwinden.
 */
export const PRO = "deepseek/deepseek-v4-pro-0813";
/**
 * GLM-5.3-Flash (Z.ai, 26.08.2026) — der Kandidat fuer alles ausser Chat.
 *
 * Warum dieses Modell (Recherche + Live-Test 27.08.2026, siehe
 * AUFTRAG-GLM-FLASH-UMBAU.md): Artificial-Analysis-Index 57 — UEBER Sonnet 5
 * (53-55) und DeepSeek Pro (53) — bei $0.15/$0.50 je Mio., also rund einem
 * Fuenfzehntel des Sonnet-Preises. Im Live-Test: Plan-Neuerstellung mit
 * strict-Schema in 3.7 s fehlerfrei, Werkzeug-Aufrufe korrekt, Bild und PDF
 * (via file-parser-Plugin) bestanden.
 */
export const GLM = "z-ai/glm-5.3-flash";
/**
 * DeepSeek V4.1 Flash (1017) — Vorgabe fuer den Chat und die proaktiven
 * Nachrichten (Betreiber-Entscheid 25.10.2026).
 *
 * Loest V4 Flash 0731 ab. DeepSeek hat 0731 in der eigenen API
 * zurueckgezogen und beantwortet den alten Namen dort mit 1017; Artificial
 * Analysis fuehrt 0731 als "deprecated" (Index 34, 1017: 45).
 *
 * WARUM, gemessen 27.09.-25.10.2026 an 977 Chat-Aufrufen auf 0731: Median
 * 27.8 s, p90 78 s, und 24 % brachen an der Frist ab — eine Athletennachricht
 * wartete im Median 80 s auf die Antwort. Die Ursache war vor allem der
 * Anbieter: 0731 lief bei DeepInfra (48 tok/s) und Sail Research (60 tok/s),
 * zwei der langsamsten von 25. Im Vergleichstest mit derselben Anfrage (12
 * echte Fragen, ~55'000 Tokens Eingabe, Denken "high"): 0731 wie in
 * Produktion Median 29.2 s / max 154 s, 1017 ueber Fireworks 5.0 s / max
 * 26.5 s — dieselben Werkzeuge, keine kaputten Argumente.
 */
export const FLASH = "deepseek/deepseek-v4.1-flash-1017";
/**
 * MiniMax M4 — NUR fuer die Nachricht nach dem Training (Aufgabe
 * "nach-einheit", Betreiber-Entscheid 20.12.2026).
 *
 * Gemessen am 20.12.2026 an 8 echten Einheiten aus 7 Konten, dieselbe
 * Anfrage an beide Modelle, blind bewertet: MiniMax 7.1 gegen 5.9 fuer 1017,
 * besser in 6 von 8 Faellen. Der groesste Unterschied: zweimal stand im
 * Gate-Block "Volumen -10 %" fuer die Krafteinheit am naechsten Tag —
 * MiniMax kuerzte sie beide Male mit edit_planned_workouts und sagte es,
 * 1017 kein einziges Mal (einmal schrieb es sogar "bleibt unveraendert").
 * Kosten rund das 6.9-Fache von 1017 (im Schnitt 0.026 statt 0.004 $ je
 * Nachricht); hochgerechnet auf die echten 30 Tage teuerstes Konto 3.63 $
 * im Monat statt 2.55 $, unter der Grenze von 5 CHF je Konto.
 * Dauer 6.5-27 s statt 6-12 s — im Hintergrund-Lauf ohne Belang.
 */
export const MINIMAX = "minimax/minimax-m4";
/**
 * DeepSeek V4.1 Flash 1214 — fuer die Planung (Aufgabe "plan",
 * Betreiber-Entscheid 20.12.2026: "Planung umstellen", Grenze 100'000 Tokens).
 *
 * Gemessen am 20.12.2026 an echten Neuaufbauten aus 4 Konten, blind
 * bewertet: 1214 (Denken high) 6.75 gegen GLM 5.75, besser in allen vier
 * Konten. Kosten rund ein Drittel (0.013 statt 0.038 $ je Lauf), Dauer
 * 92-152 s statt 18-54 s — jede Neuplanung laeuft in einer eigenen
 * Invocation mit 800 s. Das Denken braucht Platz: bis 22'670 Denk-Tokens in
 * einem Aufruf, 28'666 Ausgabe gesamt; mit 16'000 wurden 3 von 4 Plaenen
 * abgeschnitten. Deshalb 100'000 im Routing.
 */
export const PLAN_1214 = "deepseek/deepseek-v4.1-flash-1214";
/**
 * Das Ausweichmodell im Chat, sobald ein Konto 80 % seines Monatsbudgets
 * erreicht (R-137, Fynn 22.12.2026; Schwelle: STARTWERTE.kosten.ausweichAb,
 * Entscheid in lib/modelRouting.ts). Gebaut, aber AUSGESCHALTET, bis Fynn
 * Modell und Kosten gesehen hat (STARTWERTE.kosten.ausweichAn).
 *
 * WARUM 1214, gerechnet am 26.12.2026 mit den gemessenen Mengen eines
 * Chat-Aufrufs (17'773 Token neu, 42'944 aus dem Cache, 1'068 Ausgabe) und der
 * oeffentlichen Preisliste von OpenRouter: 1017 kostet rund 0.0034 $, 1214 rund
 * 0.0017 $ — die Haelfte. Dieselben Anbieter (Fireworks, Together) stehen in der
 * Datenschutzerklaerung, Werkzeuge kann es. GLM waere teurer als 1017, 0731
 * brach zu 24 % an der Frist ab.
 *
 * NICHT GEMESSEN ist 1214 im Gespraech: es denkt laenger als 1017, und erst bei
 * rund sechsmal so viel Ausgabe waere die Ersparnis weg.
 */
export const CHAT_AUSWEICH = PLAN_1214;
/**
 * Mistral 5 Flash — liest hochgeladene Dokumente (PDF und Foto eines Plans),
 * seit dem 20.12.2026 (Betreiber-Entscheid: "Umbau auf mistral, tokengrenze
 * auf 100000 tokens, um sicher zu sein").
 *
 * Ein PDF geht dabei als SEITENBILDER hinaus (lib/pdfSeiten.ts), nicht mehr
 * als Text der Texterkennung. Gemessen am 20.12.2026 an selbst gebauten PDFs
 * mit bekannter Wahrheit, je zwei Laeufe, digital und als Scan
 * (.local/modell-audit-2026-12-20/pdf-test):
 *   - ein Kalender, der die Art der Einheit nur ueber die Farbe zeigt: 28 von
 *     28 Tagen richtig. Texterkennung + GLM (der Weg bis dahin) 0 bis 12 von
 *     28 — es nannte schlicht jeden Tag "locker"; GLM mit Seitenbildern ebenso.
 *   - Laktatkurve, Zonentabelle als eingebettetes Bild, Balken und Ring ohne
 *     Zahlen, eine Notiz in Schreibschrift: alles richtig.
 *   - ein 20-Wochen-Plan auf 20 Seiten: 140 von 140 Tagen, in EINEM Aufruf
 *     47 s und 7'368 Ausgabe-Tokens samt Denken.
 * Claude Haiku 5.5 las ebenso fehlerfrei, steht aber nur fuer den Notfall in
 * der Datenschutzerklaerung; Mistral AI stand dort schon als Leser der PDFs.
 * Kosten 0.002 $ (4 Seiten) bis 0.007 $ (20 Seiten) — billiger als die
 * Texterkennung, die rund 0.002 $ je Seite kostet.
 */
export const MISTRAL_FLASH = "mistralai/mistral-5-flash";
/**
 * Gemini 3.1 Flash-Lite — NUR fuer die Transkription von Sprachnachrichten
 * (lib/transkription.ts). Scheitert es, hoert TRANSKRIPTION_RUECKFALL mit.
 *
 * Warum ein eigenes Modell: keines der Chat-Modelle versteht Audio. Live ueber
 * OpenRouters Modell-Endpunkt am 03.09.2026: DeepSeek und GLM text/image,
 * Claude text/image/file, Gemini text/image/file/audio/video.
 *
 * ── BIS ZUM 20.10.2026 WAR ES GEMINI 2.5 FLASH-LITE ────────────────────────
 * Dann fuehrte OpenRouter 2.5 Flash-Lite nur noch bei Google AI Studio, ohne
 * EU-Region. Weil die Aufnahme nur nach google-vertex/eu darf, scheiterte ab
 * dem 21.10. JEDE Sprachnachricht mit 404 ("No allowed providers are
 * available … permits only: google-vertex/eu"), bis zum 29.10. bei drei
 * Athleten auf Telegram und WhatsApp. Gemerkt hat es niemand: der Athlet las
 * "schreib es mir kurz als Text", und einen Rueckfall gab es nicht, weil das
 * Gegenmodell GLM nicht hoert.
 *
 * Live geprueft am 29.10.2026 ueber google-vertex/eu, ein deutscher Satz von
 * 23 Sekunden (Windows-Sprachsynthese, de-DE) in OGG/Opus, WAV, WebM und
 * M4A: 3.1 Flash-Lite woertlich richtig in 1.1-2.4 s, rund $0.0005 je
 * Aufnahme, Denken abschaltbar. 3.5 Flash-Lite ebenso richtig in 0.9-1.5 s und
 * etwa gleich teuer, laesst das Denken aber nicht abschalten (400 "Reasoning
 * is mandatory") — mit effort low dachte es 0 Tokens. Deshalb 3.1 vorne.
 *
 * KOSTEN gegen 2.5 Flash-Lite, dieselbe Aufnahme (30.10.2026): $0.00027 statt
 * $0.00050, also rund das 1.8-Fache. Weniger als die Listenpreise vermuten
 * lassen (Audio 0.55 statt 0.30, Ausgabe 1.65 statt 0.40 je Mio.), weil 3.x
 * die Sekunde mit 25 statt 32 Audio-Tokens zaehlt. Die EU-Region kostet 10 %
 * mehr als global.
 */
export const TRANSKRIPTION = "google/gemini-3.1-flash-lite";
/**
 * Der Ersatz fuer TRANSKRIPTION: ein zweites hoerendes Modell in derselben
 * EU-Region. Faellt das eine dort weg wie am 20.10. 2.5 Flash-Lite, schreibt
 * das andere mit, statt dass jede Sprachnachricht scheitert
 * (rueckfallModellFuer).
 */
export const TRANSKRIPTION_RUECKFALL = "google/gemini-3.5-flash-lite";

export type Modell = {
  id: string;
  /** Kurzname fuer die Oberflaeche. */
  label: string;
  anbieter: Anbieter;
  /** Versteht das Modell Bilder? Belegt ueber OpenRouters input_modalities. */
  bilder: boolean;
  /**
   * Versteht das Modell AUDIO (Sprachnachrichten)? Belegt ueber
   * input_modalities, nicht angenommen — von den vier Modellen des Chats
   * kann es keines. Fehlt das Feld, gilt "nein".
   */
  audio?: boolean;
  /**
   * Darf der Betreiber es auf /admin als Chat-/Bild-/Plan-Modell waehlen?
   * Fehlt das Feld, gilt "ja". `false` fuer Modelle mit EINEM Zweck
   * (Transkription): ein Gemini als Chat-Modell liesse sich speichern, ohne
   * dass Werkzeug-Verhalten, Prompt-Cache oder Preis je dafuer geprueft
   * wurden — genau die Sorte Einstellung, die dieses Projekt schon Stunden
   * gekostet hat.
   */
  waehlbar?: boolean;
  /** Beherrscht es Werkzeug-Aufrufe? */
  werkzeuge: boolean;
  /**
   * Hoechstzahl AUSGABE-Tokens, die dieses Modell akzeptiert.
   *
   * Kein kosmetisches Feld: ein `max_tokens` UEBER dieser Grenze wird nicht
   * still gekappt, sondern mit 400 abgelehnt. Ein einziger zu grosser Wert
   * bricht damit JEDE Anfrage auf diesem Modell, nicht nur die langen.
   *
   * Live ueber OpenRouters Modell-Endpunkt gemessen (18.08.), nicht geschaetzt.
   */
  maxOutput: number;
  /**
   * Erlaubte OpenRouter-Anbieter fuer GENAU dieses Modell, guenstigster zuerst.
   *
   * Pro Modell, nicht global: nicht jeder Anbieter fuehrt jedes Modell, und
   * eine globale Liste haette eine speicherbare, aber wirkungslose
   * Einstellung ergeben.
   */
  anbieterListe?: string[];
  // BEWUSST KEIN anbieterSort-Feld ("throughput" o.ae.). Es war am
  // 27.08.2026 fuer eine Stunde drin und wurde nach eigener Messung wieder
  // entfernt: die Sortierung konzentriert ALLE Aufrufe auf den global
  // schnellsten Anbieter — der fuer GLM am Messtag gerade der ueberlastete
  // war (26.7 s gegen 3.7 s beim zufaellig verteilten Zug am Morgen). Die
  // gleichmaessige Verteilung von OpenRouter ist zugleich das, was einem
  // ZWEITEN Versuch (lib/phasePlan.ts) einen anderen Anbieter verschafft.
  /**
   * Ist `anbieterListe` eine REIHENFOLGE statt nur einer Erlaubnis?
   *
   * Dann geht die Liste zusaetzlich als `provider.order` hinaus: OpenRouter
   * fragt den ersten Anbieter und weicht nur bei einem Fehler auf den
   * naechsten aus. Fehlt das Feld, verteilt OpenRouter nach Preis zwischen
   * den erlaubten Anbietern — das bisherige Verhalten, siehe oben.
   *
   * Das ist dieselbe Konzentration, vor der der Absatz oben warnt, und sie
   * ist hier gewollt (Betreiber-Entscheid 25.10.2026: "Fireworks, Together
   * als Ausweich"). Was sie abfedert: allow_fallbacks bei Fehlern, und ein
   * Anbieter, der haengt, endet an der Frist im Kreuz-Rueckfall auf GLM.
   * Ein zweiter Versuch landet damit wieder beim ersten Anbieter — fuer
   * Plaene mit Zweitversuch (lib/phasePlan.ts) ist das Feld deshalb nichts.
   */
  reihenfolge?: boolean;
  /**
   * Wie das Modell mit Reasoning umgeht — NUR fuer OpenRouter-Modelle relevant
   * (Anthropic steuert Denken ueber `thinking`, siehe denkenFuer im Routing).
   *
   *   "aus"     -> der Aufruf schickt `reasoning: {enabled: false}`. Fuer die
   *                DeepSeek-Modelle die wichtigste Zeile ueberhaupt: ohne sie
   *                frisst das Denken bei knappem max_tokens die ganze Ausgabe
   *                (gemessen 2 von 4 Laeufen mit finish "length", null Zeichen).
   *   "pflicht" -> das Modell LEHNT `enabled: false` mit 400 ab ("Reasoning is
   *                mandatory for this endpoint") — live gemessen am 27.08.2026
   *                an GLM-5.3-Flash. Der Aufruf schickt dann `reasoning:
   *                {effort}` (Vorgabe "low"), und max_tokens braucht Luft fuer
   *                die Denk-Tokens (im Plan-Test 1'100-1'700 bei effort low).
   *
   * Fehlt das Feld, gilt "aus" — das bisherige Verhalten, byte-gleich.
   */
  reasoning?: "aus" | "pflicht";
  /**
   * Bekommt ein PDF als SEITENBILDER statt als Text der Texterkennung
   * (lib/trainingHistory.ts, lib/pdfSeiten.ts). Nur wo gemessen: GLM liest
   * Bilder zwar, verlor im Test vom 20.12.2026 aber dieselben Farben wie die
   * Texterkennung und brach einmal mitten im Kalender ab — fuer GLM bleibt
   * es beim Text. Fehlt das Feld, gilt nein.
   */
  pdfAlsSeitenbilder?: boolean;
  /**
   * Grobe Einordnung fuer die Oberflaeche — nicht fuer Entscheidungen im Code.
   * Zahlen aus lib/pricing.ts, hier nur als Orientierung fuer den Betreiber.
   */
  hinweis: string;
};

/**
 * Bekannte Modelle.
 *
 * Neue Modelle gehoeren HIER hinein UND in PREISE (lib/pricing.ts) — fehlt der
 * Preis, greift dort der teuerste Notfallsatz und der Budget-Waechter drosselt
 * sofort. Das ist Absicht: lieber zu teuer gerechnet als unbemerkt verbraucht.
 */
export const MODELLE: Modell[] = [
  {
    id: "claude-haiku-4-5",
    label: "Haiku 4.5",
    maxOutput: 64000,
    anbieter: "anthropic",
    bilder: true,
    werkzeuge: true,
    hinweis: "Standard. 1.00/5.00 $ je Mio.",
  },
  {
    id: "claude-sonnet-5",
    label: "Sonnet 5",
    maxOutput: 128000,
    anbieter: "anthropic",
    bilder: true,
    werkzeuge: true,
    hinweis: "Stark, teuer. 2.00/10.00 $ je Mio.",
  },
  {
    id: FLASH,
    label: "DeepSeek V4.1 Flash",
    // OpenRouter nennt fuer Fireworks und Together keine eigene Ausgabegrenze
    // (Kontextfenster 1'048'576); DeepInfra fuehrt 131'072. Die kleinste
    // bekannte Zahl — kein Pfad verlangt heute mehr als 20'000.
    maxOutput: 131072,
    anbieter: "openrouter",
    // Laut OpenRouter liest 1017 Bilder (input_modalities text+image), bei uns
    // ist das aber nicht geprueft. Fotos laufen deshalb weiter ueber GLM, und
    // der Kreuz-Rueckfall schickt kein Bild hierher (kannBilder).
    bilder: false,
    werkzeuge: true,
    // Fireworks zuerst, Together als Ausweich — beide in der
    // Datenschutzerklaerung, beide mit Werkzeugen UND erzwungenen Schemata
    // (live geprueft 25.10.2026, auch mit abgeschaltetem Reasoning und
    // tool_choice "none"). Fireworks bedient ueber OpenRouter sein Angebot
    // "Spot" (0.21/0.84 statt 0.30/1.20); was "Spot" zusichert, ist nirgends
    // dokumentiert — dafuer steht Together dahinter.
    anbieterListe: ["fireworks", "together"],
    reihenfolge: true,
    // Abschaltbar, anders als bei GLM (live: `enabled: false` -> 200, 0
    // Denk-Tokens). Chat und Proaktives setzen "high" ueber das Routing.
    reasoning: "aus",
    hinweis: "Chat und proaktive Nachrichten. 0.21-0.30/0.84-1.20 $ je Mio. ueber Fireworks, Together als Ausweich. Kann Werkzeuge und Schemata.",
  },
  {
    // Bis 25.10.2026 die Chat-Vorgabe, abgeloest durch V4.1 Flash (siehe
    // FLASH). Bleibt im Register, damit eine bestehende Wahl weiter
    // aufloest, statt lautlos zu verschwinden — wie PRO.
    id: "deepseek/deepseek-v4-flash-0731",
    label: "DeepSeek V4 Flash (0731)",
    maxOutput: 393216,
    anbieter: "openrouter",
    // ⚠️ Der Grund, warum es diese Datei gibt. Live belegt, nicht angenommen.
    bilder: false,
    werkzeuge: true,
    // DeepInfra: 0.08/0.18, kann Werkzeuge UND erzwungene Schemata, sitzt in
    // den USA. Die Ausweichanbieter koennen dasselbe, kosten aber mehr —
    // deshalb nur als Notnagel, wenn DeepInfra ausfaellt.
    anbieterListe: ["deepinfra", "openinference", "sail-research"],
    reasoning: "aus",
    hinweis: "Abgeloest durch V4.1 Flash (DeepSeek hat 0731 zurueckgezogen). Langsam: DeepInfra/Sail Research ~50-60 tok/s. KEINE Bilder.",
  },
  {
    id: "deepseek/deepseek-v4-pro-0813",
    label: "DeepSeek V4 Pro",
    maxOutput: 384000,
    anbieter: "openrouter",
    bilder: false,
    werkzeuge: true,
    // ⚠️ Pro gibt es bei DeepInfra NICHT. Ohne eigene Liste liefe jede
    // Pro-Wahl in "no allowed providers" — die Einstellung waere speicherbar
    // und wirkungslos.
    //
    // Der guenstigste Anbieter (DeepSeek selbst) faellt bewusst raus: er kann
    // KEINE erzwungenen Schemata, und er sitzt in China. Die vier hier koennen
    // Werkzeuge UND Schemata. Preise erneut live geprueft am 27.08.2026:
    // Fireworks/Together/Cloudflare weiterhin 1.32/3.96, Phala inzwischen
    // 1.45/4.36 — Anbieterpreise driften, `usage.cost` faengt die Abrechnung
    // ab, die Tabelle in lib/pricing.ts traegt den Mehrheitswert.
    anbieterListe: ["fireworks", "together", "phala", "cloudflare"],
    reasoning: "aus",
    hinweis: "Staerker als Flash. 1.32/3.96 $ je Mio. — rund 16x Flash, aber guenstiger als Sonnet. KEINE Bilder.",
  },
  {
    id: GLM,
    label: "GLM 5.3 Flash",
    // Konservativ: die gepinnten Anbieter erlauben live 943k-1.18M Ausgabe,
    // aber der Notausgang OPENROUTER_PROVIDER kann auf einen Anbieter mit
    // 131k zeigen (Venice, BaseTen) — und ein max_tokens UEBER der Grenze ist
    // ein 400 auf JEDER Anfrage. Kein Pfad verlangt heute mehr als 32k.
    maxOutput: 131072,
    anbieter: "openrouter",
    // Beides im Live-Test vom 27.08.2026 gegen die gepinnten Anbieter belegt:
    // Bild (PNG korrekt beschrieben) und Werkzeuge (edit_planned_workouts mit
    // drei Operationen in einem Aufruf, alle Felder korrekt).
    bilder: true,
    werkzeuge: true,
    // Anbieter mit structured_outputs UND tools, alle $0.15/$0.50 (live
    // geprueft 27.08.2026). Die billigeren Endpoints ($0.075: Z.AI = China,
    // Novita, GMICloud) koennen KEIN structured_outputs — ein
    // strict-Schema-Request wuerde dort scheitern. Sie duerfen NIE in diese
    // Liste.
    //
    // DEEPINFRA UND CLOUDFLARE SIND SEIT DEM 25.10.2026 RAUS. Gemessen an 913
    // GLM-Aufrufen ohne Streaming (27.09.-25.10., dort steht der echte
    // Anbieter in api_usage): Parasail Median 8.0 s, Together 9.3 s, Modal
    // 9.5 s — DeepInfra 17.2 s (43 tok/s, p90 63 s), Cloudflare 16.6 s (p90
    // 99 s). Bei gleichem Preis verteilt OpenRouter gleichmaessig, also lief
    // knapp jeder fuenfte Aufruf doppelt so lang. Cloudflare fuehrt GLM laut
    // OpenRouter inzwischen gar nicht mehr. Der ERSTE Eintrag ist zugleich
    // der, auf den Athleten mit Zyklusdaten gepinnt werden (zyklusSchutz.ts)
    // — vorher war das DeepInfra, der langsamste.
    anbieterListe: ["modal", "parasail", "together"],
    reasoning: "pflicht",
    hinweis: "Stark und guenstig (AA-Index 57, ueber Sonnet 5). 0.15/0.50 $ je Mio. Kann Bilder, Werkzeuge, Schemata. Reasoning ist PFLICHT.",
  },
  {
    id: PLAN_1214,
    label: "DeepSeek V4.1 Flash (1214)",
    // Fireworks und Together fuehren 943'718 (live 20.12.2026); die Planung
    // verlangt 100'000.
    maxOutput: 131072,
    anbieter: "openrouter",
    // Wie FLASH: laut OpenRouter liest 1214 Bilder, bei uns nicht geprueft.
    bilder: false,
    werkzeuge: true,
    // Genau die Einstellung aus der Messung vom 20.12.2026: Fireworks zuerst
    // (alle gemessenen Aufrufe liefen dort), Together als Ausweich — beide in
    // der Datenschutzerklaerung, beide mit Werkzeugen und Schemata.
    //
    // `reihenfolge` trotz der Warnung am Feld (zweiter Versuch landet wieder
    // beim ersten Anbieter): Fireworks fuehrt 1214 in mehreren Fassungen zu
    // sehr verschiedenen Preisen, Together ebenso — gemessen und bewertet ist
    // nur der Fireworks-Weg. Ein schneller Anbieter-Fehler geht ueber
    // allow_fallbacks ohnehin schon im selben Aufruf zu Together, und ein
    // haengender endet am Kreuz-Rueckfall auf GLM.
    anbieterListe: ["fireworks", "together"],
    reihenfolge: true,
    // Abschaltbar wie 1017; die Planung setzt "high" ueber das Routing.
    reasoning: "aus",
    hinweis: "Die Planung. Im Chat als Ausweichmodell ab 80 % des Monatsbudgets vorgesehen, noch ausgeschaltet. 0.04-0.38/0.30-1.50 $ je Mio. ueber Fireworks, Together als Ausweich. Kann Werkzeuge und Schemata. Braucht fuer den Plan bis ~30k Ausgabe-Tokens.",
  },
  {
    id: MINIMAX,
    label: "MiniMax M4",
    // Fireworks und Modal fuehren 943'718 (live 20.12.2026); konservativ wie
    // bei GLM — kein Pfad verlangt mehr als ~14'000.
    maxOutput: 131072,
    anbieter: "openrouter",
    // Laut OpenRouter liest M4 Bilder, bei uns ist das nicht geprueft —
    // dieselbe Haltung wie bei FLASH.
    bilder: false,
    // In der Probe vom 20.12.2026 rief es edit_planned_workouts und
    // schedule_message mit gueltigen Argumenten.
    werkzeuge: true,
    // Beide in der Datenschutzerklaerung, beide mit Werkzeugen und Schemata
    // (structured_outputs), beide 0.80/3.10. Der dritte Anbieter, MiniMax
    // selbst, faellt raus: nicht in der Erklaerung, kein structured_outputs.
    anbieterListe: ["fireworks", "modal"],
    // Live 20.12.2026 bei beiden Anbietern: `enabled: false` -> 400
    // "Reasoning is mandatory for this endpoint and cannot be disabled".
    reasoning: "pflicht",
    hinweis: "Nur die Nachricht nach dem Training. 0.80/3.10 $ je Mio. ueber Fireworks oder Modal. Kann Werkzeuge und Schemata. Reasoning ist PFLICHT.",
  },
  {
    id: MISTRAL_FLASH,
    label: "Mistral 5 Flash",
    // Mistral selbst fuehrt 262'144 (live 20.12.2026). Der Dokumentweg
    // verlangt 100'000.
    maxOutput: 262144,
    anbieter: "openrouter",
    // Live geprueft 20.12.2026: liest Seitenbilder bis in die Farben
    // (Messung an MISTRAL_FLASH oben).
    bilder: true,
    // Nicht geprueft — der einzige Weg hierher (Dokumente) ruft keine
    // Werkzeuge. So bleibt es auch auf /admin fuer den Chat unwaehlbar.
    werkzeuge: false,
    // Nur Mistral AI selbst (Frankreich), wie die Texterkennung, die schon in
    // der Datenschutzerklaerung steht. OpenRouter fuehrt unter "mistral" zwei
    // Endpunkte (0.08/0.24 und 0.10/0.30) und verteilt zwischen ihnen.
    anbieterListe: ["mistral"],
    // Live 20.12.2026: `enabled: false` -> 400 "Reasoning is mandatory for
    // this endpoint and cannot be disabled". Im Test mit effort low dachte es
    // 260-3'500 Tokens (die Grafik-Seiten am meisten).
    reasoning: "pflicht",
    pdfAlsSeitenbilder: true,
    hinweis: "Nur das Lesen hochgeladener Dokumente, ein PDF als Seitenbilder. 0.10/0.30 $ je Mio. bei Mistral AI. Kann Bilder und Schemata. Reasoning ist PFLICHT.",
  },
  {
    id: TRANSKRIPTION,
    label: "Gemini 3.1 Flash-Lite (Transkription)",
    // OpenRouter: max_completion_tokens 65536 am Endpunkt google-vertex/eu (live 29.10.2026).
    maxOutput: 65536,
    anbieter: "openrouter",
    bilder: true,
    audio: true,
    werkzeuge: true,
    // Nur ein Zweck. Siehe das Feld am Typ.
    waehlbar: false,
    // NUR die EU-Region: google-vertex/eu nimmt OpenRouter als Regionen-
    // kennung in provider.only an (Antwort "provider: Google"). Eine
    // Sprachaufnahme ist ein personenbezogenes Datum, und die
    // Datenschutzerklaerung sagt ohne Einschraenkung "Google Vertex AI in der
    // EU-Region". Bis zum 08.09.2026 standen AI Studio und Vertex global als
    // Ausweich dahinter — mit allow_fallbacks:true waere eine Aufnahme bei
    // gedrosselter EU-Region still anderswo gelandet. Der Ausweich ist
    // deshalb ein zweites MODELL in derselben Region
    // (TRANSKRIPTION_RUECKFALL), nie eine andere Region. Bewusste Richtung:
    // der Code folgt der Zusage, nicht die Zusage dem Code.
    anbieterListe: ["google-vertex/eu"],
    // `reasoning: {enabled: false}` wird angenommen (live 29.10.2026) — fuer
    // eine Transkription ist Denken ohnehin verschwendet.
    reasoning: "aus",
    hinweis: "Nur Transkription. EU-Region 0.275/1.65 $ je Mio., Audio 0.55 $ je Mio. Tokens (~32 je Sekunde). Nicht als Chat-/Plan-Modell waehlbar.",
  },
  {
    id: TRANSKRIPTION_RUECKFALL,
    label: "Gemini 3.5 Flash-Lite (Transkription, Ersatz)",
    // OpenRouter: max_completion_tokens 65536 am Endpunkt google-vertex/eu (live 29.10.2026).
    maxOutput: 65536,
    anbieter: "openrouter",
    bilder: true,
    audio: true,
    werkzeuge: true,
    waehlbar: false,
    // Dieselbe Region aus demselben Grund wie oben.
    anbieterListe: ["google-vertex/eu"],
    // 400 "Reasoning is mandatory for this endpoint" bei enabled:false (live
    // 29.10.2026). Mit effort low dachte es bei der Probe 0 Tokens.
    reasoning: "pflicht",
    hinweis: "Nur Transkription, springt ein, wenn 3.1 Flash-Lite scheitert. EU-Region 0.33/2.75 $ je Mio., Audio 0.33 $ je Mio. Tokens. Nicht als Chat-/Plan-Modell waehlbar.",
  },
];

const NACH_ID = new Map(MODELLE.map((m) => [m.id, m]));

/**
 * Anbieter aus der ID — dieselbe Regel wie in lib/llm/aufruf.ts.
 *
 * Absichtlich am Namen und nicht an einem zusaetzlichen Feld: ein Aufrufer
 * kann den Anbieter damit nicht versehentlich falsch setzen. Gilt auch fuer
 * Modelle, die (noch) nicht in MODELLE stehen.
 */
export const anbieterVon = (id: string): Anbieter => (id.includes("/") ? "openrouter" : "anthropic");

export const modell = (id: string): Modell | undefined => NACH_ID.get(id);

/**
 * Kennen wir das Modell?
 *
 * Ein unbekanntes Modell wird NIRGENDS zugelassen. Es waere sonst genau der
 * Fall, in dem die Preistabelle nichts findet, der Notfallsatz greift und der
 * Budget-Waechter einen Athleten grundlos drosselt.
 */
export const istBekannt = (id: string): boolean => NACH_ID.has(id);

/** Versteht das Modell Bilder? Unbekannte Modelle gelten als "nein". */
export const kannBilder = (id: string): boolean => NACH_ID.get(id)?.bilder ?? false;
/** Geht ein PDF an dieses Modell als Seitenbilder (lib/pdfSeiten.ts)? Siehe das Feld `pdfAlsSeitenbilder`. */
export const liestPdfAlsSeitenbilder = (id: string): boolean => NACH_ID.get(id)?.pdfAlsSeitenbilder ?? false;

/** Versteht das Modell Audio? Unbekannte Modelle gelten als "nein". */
export const kannAudio = (id: string): boolean => NACH_ID.get(id)?.audio ?? false;

/** Darf es auf /admin als Chat-/Bild-/Plan-Modell gewaehlt werden? Fehlt die Angabe: ja. */
export const istWaehlbar = (id: string): boolean => NACH_ID.get(id)?.waehlbar !== false;

/**
 * Verlangt das Modell Reasoning (kann es also NICHT abschalten)?
 *
 * Unbekannte Modelle gelten als "nein" — das ist das bisherige Verhalten
 * (`reasoning: {enabled: false}`) und fuer alle DeepSeek-Modelle weiterhin
 * richtig. Siehe das `reasoning`-Feld am Modell-Typ.
 */
export const brauchtReasoning = (id: string): boolean => NACH_ID.get(id)?.reasoning === "pflicht";

/**
 * Das Gegenmodell fuer den Rueckfall — Phase 4 des GLM-Umbaus (28.08.2026).
 *
 * Der alte Rueckfall ging auf Haiku bei Anthropic. Gemessen ueber 14 Tage
 * Produktion: ~100 von ~370 Chat-Aufrufen liefen so auf Haiku und kosteten
 * $2.25 — MEHR als alle 272 Flash-Aufrufe zusammen. Dabei deckt ein
 * OpenRouter-Modell aus einem ANDEREN Labor mit ANDEREN Anbietern denselben
 * Ausfall ab (DeepInfra-429 trifft GLM und Flash nicht gleichzeitig), zu
 * einem Zehntel des Preises.
 *
 * GLM faellt auf Flash, alles andere (Flash, Pro, kuenftige) auf GLM —
 * GLM ist das vielseitigste der Liste (Bilder, Werkzeuge, Schemata). Seit dem
 * 25.10.2026 ist Flash V4.1 (siehe FLASH): Chat und Proaktives fallen damit
 * auf GLM, die Planung auf V4.1. Fuer Anthropic-Modelle gibt es KEIN
 * Gegenmodell: sie sind der manuelle Not-Schalter und laufen direkt.
 *
 * Die beiden Transkriptions-Modelle kreuzen nur untereinander: GLM hoert
 * nicht, ein Kreuz dorthin waere fuer eine Aufnahme gar kein Ausweich.
 *
 * 1214 (die Planung, seit 20.12.2026) faellt wie jedes andere Modell auf GLM
 * — das bis dahin die Planung trug.
 *
 * MiniMax (nur nach dem Training, seit 20.12.2026) faellt auf FLASH, nicht
 * auf GLM: dieselbe Nachricht lief bis dahin auf FLASH, und von GLM kamen
 * bis zum 25.10. die Nachrichten mit chinesischen Schriftzeichen mitten im
 * Deutsch (siehe "proaktiv-kurz" in lib/modelRouting.ts).
 *
 * Mistral 5 Flash (das Lesen von Dokumenten, seit 20.12.2026) faellt wie
 * jedes andere auf GLM: GLM liest die Seitenbilder ebenfalls, nur Farben
 * schlechter (Messung an MISTRAL_FLASH) — besser als gar kein Dokument.
 *
 * ACHTUNG Faehigkeiten: der Aufrufer muss pruefen, ob das Gegenmodell den
 * Inhalt tragen kann (Bild an Flash geht nicht — kannBilder). Diese Funktion
 * beantwortet nur WOHIN, nicht OB.
 */
export const rueckfallModellFuer = (id: string): string | null => {
  if (anbieterVon(id) !== "openrouter") return null;
  if (id === TRANSKRIPTION) return TRANSKRIPTION_RUECKFALL;
  if (id === TRANSKRIPTION_RUECKFALL) return TRANSKRIPTION;
  if (id === MINIMAX) return FLASH;
  return id === GLM ? FLASH : GLM;
};

/**
 * Ist der zweite Anbieter ueberhaupt scharfgeschaltet?
 *
 * Schritt 8 des Auftrags verlangt dieses Flag, und es gehoert hierher statt
 * ans Ende: sobald eine Modellwahl pro Konto existiert, kann ein einziger
 * Klick echte Nutzer auf einen anderen Anbieter schieben. Der Schalter ist die
 * Bremse davor — Vorgabe AUS, und die Einstellung bleibt gespeichert, sie
 * wirkt nur nicht.
 *
 * Bewusst eine Umgebungsvariable und keine Datenbank-Einstellung: sie muss
 * auch dann greifen, wenn die Datenbank gerade nicht erreichbar ist, und ein
 * Deployment ist beim Scharfschalten die richtige Huerde.
 */
export const openrouterAktiv = (): boolean => process.env.ENABLE_OPENROUTER === "1";

/**
 * Darf dieses Modell hier und jetzt benutzt werden?
 *
 * Vier Bedingungen, jede einzeln begruendet — die Funktion gibt den Grund
 * zurueck, damit die Oberflaeche und die Diagnose-Spur ihn zeigen koennen
 * statt nur "geht nicht".
 *
 * @param fremdErlaubt Der AUFRUFER erklaert, dass er ein Nicht-Anthropic-Modell
 *   auch wirklich ausfuehren kann. Das ist die wichtigste Sperre: heute geht
 *   das NUR ueber lib/llm/aufruf.ts. Pfade, die weiter direkt `new Anthropic()`
 *   benutzen (Chat, Plan, Post-Workout, Naehrstoff, Bild), wuerden eine
 *   OpenRouter-ID an Anthropic schicken und einen 404 ernten. Deshalb ist die
 *   Vorgabe `false`: wer nichts sagt, bekommt garantiert Claude.
 */
export function modellErlaubt(
  id: string,
  opts: { brauchtBilder?: boolean; fremdErlaubt?: boolean },
): { ok: true } | { ok: false; grund: string } {
  const m = NACH_ID.get(id);
  if (!m) return { ok: false, grund: `Unbekanntes Modell "${id}"` };
  if (opts.brauchtBilder && !m.bilder) return { ok: false, grund: `${m.label} versteht keine Bilder` };
  if (m.anbieter === "openrouter") {
    if (!openrouterAktiv()) return { ok: false, grund: "OpenRouter ist nicht scharfgeschaltet (ENABLE_OPENROUTER)" };
    if (!opts.fremdErlaubt) return { ok: false, grund: `Dieser Pfad kann ${m.label} noch nicht ausfuehren` };
  }
  return { ok: true };
}

/** Nur fuer die Anzeige: Kurzname, mit Rueckfall auf die rohe ID. */
export const modellLabel = (id: string): string => NACH_ID.get(id)?.label ?? id;


/**
 * Welche OpenRouter-Anbieter fuer dieses Modell erlaubt sind.
 *
 * Die Umgebungsvariable OPENROUTER_PROVIDER ueberstimmt alles — der Notausgang,
 * wenn ein Anbieter ausfaellt und schnell umgestellt werden muss.
 */
export function anbieterListeFuer(id: string): string[] {
  // Der Notausgang gilt nicht fuer die hoerenden Modelle: eine Aufnahme geht
  // nur dorthin, wo die Datenschutzerklaerung es sagt (google-vertex/eu).
  // Mit ihm waere jede Sprachnachricht wieder am 404 "No allowed providers"
  // gescheitert wie vom 21. bis 29.10.2026 — oder hinaus aus der EU gegangen.
  if (!kannAudio(id)) {
    const erzwungen = (process.env.OPENROUTER_PROVIDER || "").split(",").map((x) => x.trim()).filter(Boolean);
    if (erzwungen.length > 0) return erzwungen;
  }
  return NACH_ID.get(id)?.anbieterListe ?? ["deepinfra"];
}

/** Geht die Anbieterliste als feste Reihenfolge hinaus? Siehe `reihenfolge` am Modell-Typ. */
export const festeReihenfolge = (id: string): boolean => NACH_ID.get(id)?.reihenfolge === true;

// ── AUSGABE-GRENZE ──────────────────────────────────────────────────────────

/**
 * Obergrenze fuer `max_tokens` bei einem NICHT gestreamten Anthropic-Aufruf.
 *
 * Nicht geschaetzt, sondern aus dem SDK selbst hergeleitet
 * (`node_modules/@anthropic-ai/sdk/client.js`, `calculateNonstreamingTimeout`):
 *
 *     expectedTime = (60 min * max_tokens) / 128000
 *     expectedTime > 10 min  ->  wirft "Streaming is required ..."
 *
 * Aufgeloest: ab 21'334 Tokens wirft das SDK, BEVOR die Anfrage rausgeht. Das
 * ist eine zweite, vom Modell unabhaengige Grenze — ein Wert unter der
 * Modell-Obergrenze kann hier trotzdem scheitern. Mit Puffer auf 21'000.
 *
 * Betroffen ist genau ein Pfad: `ueberAnthropic` in lib/llm/aufruf.ts nutzt
 * `.create()`. Beide Chat-Pfade und die Plan-Erstellung streamen und sind
 * damit frei.
 */
/**
 * Bekommt dieses Modell den VOLLEN Athletenkontext oder die gekuerzte Fassung?
 *
 * ── WARUM DIESE FRAGE AM MODELL HAENGT UND NICHT AM PFAD ───────────────────
 * Der Kompaktmodus (lib/coach.ts) war eine reine Kostenmassnahme aus der Zeit,
 * als jeder Aufruf bei Anthropic lag: er zeigt dem Coach 3 statt 200 Trainings
 * und 3 statt 60 Gesundheitstage. Auf die Frage "wie lief meine letzte Woche"
 * hat er damit schlicht keine Datengrundlage — das ist ein grosser Teil dessen,
 * was von aussen als "dumm" ankommt.
 *
 * Gemessen am 18.08. an den echten Abrechnungszeilen, pro Chat-Nachricht:
 *   DeepSeek V4 Flash   0.08 $/Mio.   ->  ~0.0022 $
 *   Haiku 4.5           1.00 $/Mio.   ->  ~0.0317 $   (Faktor 15)
 * Der volle Kontext kostet rund 6'000 Tokens mehr. Auf Flash sind das
 * 0.0005 $ — bei 20 Nachrichten am Tag 30 Rappen im Monat. Auf Sonnet, das
 * die Bildanalyse fahren muss (Flash kann keine Bilder), waeren es 0.012 $ je
 * Aufruf und damit ein spuerbarer Posten.
 *
 * DIESE KOPPLUNG IST AUFGEHOBEN (22.08.2026). Der Absatz oben beschreibt,
 * warum sie einmal richtig schien; hier steht, warum sie es nicht war.
 *
 * SIE DREHTE ABSICHT UND WIRKUNG GEGENEINANDER: je staerker das Modell,
 * desto weniger Daten bekam es. Mit der Schwelle 0.35 fiel jedes eingesetzte
 * Modell ausser Flash (0.08) durch — Haiku (1.00), Pro (1.32) und Sonnet
 * (2.00) liefen alle auf der Sparfassung.
 *
 * Und sie traf nicht nur den Chat. `routing.kontextVoll` wird an neun Stellen
 * gelesen, und JEDE Aufgabe ausser dem Flash-Chat laeuft ueber der Schwelle:
 * proaktiv = Sonnet, proaktiv-kurz = Haiku, vision = Sonnet, plan-roll (damals) = Pro,
 * profile_update = Haiku. Morgengruss, Rueckmeldung nach dem Training,
 * Gesundheitsalarm, Naehrstoff-Hinweis und die Essensfoto-Analyse sahen damit
 * fuer ALLE Athleten drei Aktivitaeten statt 28 Tagen, drei Naechte statt 21
 * und drei Wochensummen statt zwoelf.
 *
 * Das ist genau die Nachricht, die seit Session 33 als Qualitaetsproblem
 * gemeldet wird ("bis jetzt habe ich noch nie eine gute Morgen-Nachricht
 * bekommen") — und der Grund dafuer stand hier, nicht im Prompt: der Coach
 * KONNTE die Nacht nicht einordnen, weil er die Vergleichswerte nicht sah.
 *
 * Dazu kam die stille Nebenwirkung: wer auf /admin ein besseres Chat-Modell
 * einstellte, halbierte damit ohne jeden Hinweis den Kontext. Der Absatz oben
 * fuehrt das als Vorzug ("keinen zweiten Schalter, den man vergessen kann") —
 * tatsaechlich ist eine Einstellung mit einer zweiten, gegenlaeufigen Wirkung
 * schlechter als zwei ehrliche Schalter.
 *
 * KOSTEN DER AUFHEBUNG, gemessen: rund 1'400-2'900 Tokens mehr je Aufruf,
 * ueber alle Kanaele und vier Athleten etwa 0.40-0.62 $ je Athlet und Monat
 * (inklusive des Cache-Schreibaufschlags von 1.25x bis 2x, den die proaktiven
 * Pfade fast immer zahlen, weil sie schreiben und kaum zurueeklesen).
 *
 * Die Konstante selbst ist ENTFERNT statt auskommentiert: eine exportierte
 * Zahl ohne Leser ist beim naechsten Durchgang genau die Frage, die Zeit
 * kostet. Wer die Kopplung zurueckholen will, findet sie hier beschrieben
 * und in der Versionsgeschichte.
 */

export function kontextVollFuer(id: string): boolean {
  const m = NACH_ID.get(id);
  // Unbekanntes Modell: knapp. Lieber weniger Kontext als eine unbeabsichtigt
  // teure Anfrage — dieselbe Richtung wie der Rueckfall auf den TEUERSTEN
  // Preis in lib/pricing.ts, wenn ein Modell dort fehlt. Diese Vorsicht
  // BLEIBT: sie greift bei einem Tippfehler in der Modellwahl, nicht im
  // Normalbetrieb.
  if (!m) return false;
  // KEINE PREISPRUEFUNG MEHR — siehe VOLLER_KONTEXT_MAX_PREIS oben.
  // Zweite Bedingung: das Modell muss den vollen Kontext ueberhaupt fassen
  // (volle Tiefe plus 4 Tage Verlauf sind rund 30'000 Tokens).
  //
  // GEPRUEFT WIRD DIE AUSGABEGRENZE, NICHT DAS KONTEXTFENSTER. Das Fenster
  // fuehrt diese Tabelle gar nicht — es gibt kein Feld dafuer, und die
  // Zahlen fuer die DeepSeek-Modelle liegen hier nicht belegt vor. Als
  // Ersatz dient maxOutput: kein Anbieter gibt mehr Ausgabe frei, als sein
  // Fenster traegt, die Bedingung ist also nie zu grosszuegig.
  //
  // Heute bindet sie bei keinem der vier Modelle (64k bis 393k). Sie ist
  // eine Leitplanke fuer ein kuenftiges guenstiges Modell mit knappem
  // Fenster — taucht so eines auf, gehoert ein echtes Feld `kontextFenster`
  // in die Tabelle und hierher, statt weiter ueber die Ausgabe zu schaetzen.
  //
  // SIE BLEIBT, waehrend die Preisregel faellt: das hier ist eine Frage der
  // KAPAZITAET (passt der Kontext ueberhaupt hinein), keine Kostenregel. Wer
  // beide zusammen entfernt, schickt irgendwann 30'000 Tokens an ein Modell,
  // das sie nicht fasst.
  return m.maxOutput >= 32_000;
}

export const NICHT_STREAMING_MAX_TOKENS = 21_000;

/**
 * Der Wert, der tatsaechlich als `max_tokens` rausgehen darf.
 *
 * WARUM GEKLAMMERT WIRD: `max_tokens` oberhalb der Modell-Obergrenze ist ein
 * 400, kein stilles Kappen. Mit einer Modellwahl pro Konto steht das Modell
 * erst zur Laufzeit fest — ein fester Wunschwert im Routing kann also je nach
 * Konto durchgehen oder jede Anfrage brechen. Die Klammer macht daraus einen
 * unmerklich kuerzeren Antwortspielraum statt eines Ausfalls.
 *
 * Ein unbekanntes Modell bekommt die kleinste bekannte Grenze: lieber zu
 * knapp als abgelehnt.
 */
export function maxTokensFuer(id: string, gewuenscht: number, opts: { streaming: boolean }): number {
  const modellGrenze = NACH_ID.get(id)?.maxOutput ?? 64_000;
  const grenzen = [gewuenscht, modellGrenze];
  if (!opts.streaming && anbieterVon(id) === "anthropic") grenzen.push(NICHT_STREAMING_MAX_TOKENS);
  return Math.max(1, Math.min(...grenzen));
}
