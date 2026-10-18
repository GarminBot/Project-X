// ERZEUGT von werkzeug/team/verarbeite.cjs aus werkzeug/team/team.json — nicht von Hand aendern.
// Je Person die Varianten unter public/team/<name>-<variante>-<breite>.(avif|webp):
// quadrat (Karte, Impressum) und gross (Hochformat auf /ueber). seiten = Breite/Hoehe.
export type TeamVariante = { breiten: number[]; seiten: number };
export type TeamFotoEintrag = { alt: string; quadrat: TeamVariante; gross: TeamVariante };

export const TEAM_FOTOS: Record<string, TeamFotoEintrag> = {
  fynn: { alt: "Fynn Zumstein mit Velohelm und Rennvelo", quadrat: { breiten: [400], seiten: 1 }, gross: { breiten: [600, 900, 1200], seiten: 0.75 } },
  erich: { alt: "Porträt von Erich Kohler", quadrat: { breiten: [400], seiten: 1 }, gross: { breiten: [600, 900, 1200], seiten: 0.75 } },
};
