// Welche Koerperstelle meint ein Ort in den Worten des Athleten? EINE Liste fuer alle, die danach
// fragen: ist es eine Stelle an den Beinen (lib/beschwerden.ts), welche Bausteine bleiben danach
// gesperrt (lib/bausteinSperre.ts), und ist es dieselbe Stelle wie beim letzten Mal
// (lib/beschwerdeRueckkehr.ts).
//
// ── DER ANLASS (Pruefung vom 23.12.2026) ────────────────────────────────────
// Bis dahin hatte jede der drei Stellen ihre eigene Liste. «Kreuzband» und «Soleus» galten als Bein,
// aber die Sperrliste kannte sie nicht: zwei Tage nach dem Abschluss standen wieder Box Jumps im
// Plan. Und der Vergleich ueber die ersten vier Buchstaben hielt «Unterer Rücken» und
// «Unterschenkel» fuer dieselbe Stelle: der falsche zweite Rueckfall sperrte die Intensitaet bis zu
// einer Abklaerung.
//
// ── AUCH GANZE SAETZE (24.12.2026) ──────────────────────────────────────────
// Die Frage-Bremse (lib/engines/frageTor.ts) und die Hinweis-Bremse (lib/engines/hinweise.ts) lesen damit
// Nachrichten, nicht nur einen Ort. An allen echten Nachrichten nachgesehen: «Trainingshintergrund» galt
// als Schienbein («shin»), «Bankdrücken» als Rücken, «Brustgurt» als Brust, «zu Fuss» als Fuss,
// «Knacken» als Nacken. Solche Woerter stehen seither als Ausnahme beim Muster.
//
// Rein, ohne Import.

/**
 * Eine Stelle an den Beinen, von der Hüfte bis zu den Zehen, mit Leiste und Gesäss:
 * sie arbeitet in fast jeder Ausdauersportart mit, auf dem Rad, dem Crosstrainer, beim
 * Rudern und im Langlauf. Schulter, Arm, Rücken und Rumpf zählen nicht: dort weiss nur
 * das Modell, ob die Ersatzsportart die Stelle braucht.
 * «Bein» nur am Wortanfang, und der steht auch hinter einem Umlaut nicht: Schlüssel-,
 * Brust- und Steissbein (auch «Steißbein») sind keine Beine. «Fussball» ist keine
 * Stelle, der Fussballen schon. Die Muskeln, Sehnen und Bänder stehen dabei, weil das
 * Modell den Ort in den Worten des Athleten schreibt («Quadrizeps», «Kreuzband»);
 * Prüfer vom 16.11.2026. «Ischias» (Rücken) und «Kahnbein» (Hand oder Fuss) nicht.
 */
const BEIN_ORT =
  /(fu(?:ss|ß)(?!ball(?!en))|ferse|zehe|(?<![a-zäöüß])zeh(?![a-zäöüß])|gro(?:ss|ß)zeh|sprunggelenk|(?<!finger|hand)kn(?:ö|oe)chel|achilles|wade|unterschenkel|schienbein|knie|patella|menisk|kreuzband|innenband|au(?:ss|ß)enband|oberschenkel|quadri[cz]eps|hamstring|ischiocrur|adduktor|psoas|leiste|h(?:ü|ue)ft|ges(?:ä|ae)(?:ss|ß)|gluteus|(?<![a-zäöüß])po(?![a-zäöüß])|piriformis|sitzbein|schambein|it-?band|tractus|tibialis|soleus|perone|plantar|(?<![a-zäöüß])bein)/i;

/**
 * Eine Stelle am Arm (Ellbogen, Daumen, Hand, Schulter) ist keine am Bein, auch wenn ein
 * Wort wie «Innenband» oder «Aussenband» passt (Skidaumen, Tennisellbogen; Pruefer, 16.11.2026).
 */
const ARM_ORT = /(ell(?:en)?bogen|daumen|finger|(?<![a-zäöüß])hand|schulter|(?<![a-zäöüß])(?:ober|unter)?arm(?![a-zäöüß]))/i;

export function istBeinOrt(ort: string): boolean {
  return BEIN_ORT.test(ort) && !ARM_ORT.test(ort);
}

/** Je Muster die Stellen, die es meint. «Unterschenkel» meint Wade und Schienbein, «Wade» nur sich. */
const STELLEN: readonly { muster: RegExp; stellen: readonly string[] }[] = [
  { muster: /(?<!zu )fu(?:ss|ß)(?!ball(?!en)|gelenk|note|g(?:ä|ae)ng)|ferse|zehe|(?<![a-zäöüß])zeh(?![a-zäöüß])|gro(?:ss|ß)zeh|plantar|sohle/i, stellen: ["fuss"] },
  { muster: /sprunggelenk|fu(?:ss|ß)gelenk|(?<!finger|hand)kn(?:ö|oe)chel/i, stellen: ["sprunggelenk"] },
  { muster: /achill/i, stellen: ["achilles"] },
  { muster: /wade|soleus|gastrocn/i, stellen: ["wade"] },
  { muster: /schienbein|tibialis|(?<![a-zäöüß])shin/i, stellen: ["schienbein"] },
  { muster: /unterschenkel|perone/i, stellen: ["wade", "schienbein"] },
  { muster: /knie|patella|menisk|kreuzband|innenband|au(?:ss|ß)enband|it-?band|tractus/i, stellen: ["knie"] },
  { muster: /quadri[cz]eps|oberschenkel[\s-]*(?:vorne|vorderseite)/i, stellen: ["oberschenkelVorne"] },
  { muster: /hamstring|ischiocrur|oberschenkel[\s-]*(?:hinten|r(?:ü|ue)ckseite)/i, stellen: ["oberschenkelHinten"] },
  { muster: /adduktor/i, stellen: ["oberschenkelInnen", "leiste"] },
  { muster: /oberschenkel(?![\s-]*(?:vorne|vorderseite|hinten|r(?:ü|ue)ckseite))/i, stellen: ["oberschenkelVorne", "oberschenkelHinten", "oberschenkelInnen"] },
  { muster: /leiste(?!s?t(?![a-zäöüß]))|schambein/i, stellen: ["leiste"] },
  { muster: /h(?:ü|ue)ft|psoas/i, stellen: ["huefte"] },
  { muster: /ges(?:ä|ae)(?:ss|ß)|glute(?!n)|(?<![a-zäöüß])po(?![a-zäöüß])|piriformis|sitzbein/i, stellen: ["gesaess"] },
  { muster: /(?<!d)r(?:ü|ue)cken|(?<![a-zäöüß])[lb]ws(?![a-zäöüß])|wirbel|bandscheibe|ischias|stei(?:ss|ß)bein|(?<![a-zäöüß])kreuz(?![a-zäöüß])/i, stellen: ["ruecken"] },
  { muster: /(?<!k)nacken|(?<![a-zäöüß])hals(?![a-zäöüß])|(?<![a-zäöüß])hws(?![a-zäöüß])/i, stellen: ["nacken"] },
  { muster: /schulter|schl(?:ü|ue)sselbein/i, stellen: ["schulter"] },
  { muster: /oberarm|bizeps|trizeps/i, stellen: ["oberarm"] },
  { muster: /ell(?:en)?bogen/i, stellen: ["ellbogen"] },
  { muster: /unterarm/i, stellen: ["unterarm"] },
  { muster: /(?<![a-zäöüß])hand(?!y|gep(?:ä|ae)ck|hab|icap|tuch|schrift|brems|breit|voll|mass|schuh)|finger|daumen/i, stellen: ["hand"] },
  { muster: /(?<![a-zäöüß])rippe|(?<![a-zäöüß])brust(?!gurt)/i, stellen: ["brust"] },
  { muster: /bauch(?!gef(?:ü|ue)hl)|magen/i, stellen: ["bauch"] },
];

/** Bei «Daumen, Innenband» ist kein Knie gemeint. */
const NUR_BEIN = new Set(["fuss", "sprunggelenk", "achilles", "wade", "schienbein", "knie", "oberschenkelVorne", "oberschenkelHinten", "oberschenkelInnen", "leiste", "huefte", "gesaess"]);

/** Die Stellen, die ein Ort nennt; leer, wenn keine bekannt ist («linkes Bein», «Muskel»). */
export function koerperStellen(ort: string): ReadonlySet<string> {
  const arm = ARM_ORT.test(ort);
  const out = new Set<string>();
  for (const s of STELLEN) if (s.muster.test(ort)) for (const x of s.stellen) if (!(arm && NUR_BEIN.has(x))) out.add(x);
  return out;
}

/** Meinen beide Orte dieselbe Stelle? null, wenn einer keine bekannte Stelle nennt. */
export function gleicheStelle(a: string, b: string): boolean | null {
  const sa = koerperStellen(a);
  const sb = koerperStellen(b);
  if (sa.size === 0 || sb.size === 0) return null;
  return [...sa].some((x) => sb.has(x));
}
