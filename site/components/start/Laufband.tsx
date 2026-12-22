import { inhalt } from "@/lib/inhalte";

/**
 * Das Schriftband: der Claim in Umrissen, quer ueber die Seite. Es laeuft so
 * weit, wie man rollt (globals.css, .laufband), nie von selbst. Schmuck, darum
 * fuer Vorleser verborgen — der Claim selbst steht im Hero.
 */
export default function Laufband() {
  const { claim, claim_zweit } = inhalt("start/hero.md").kopf;
  return (
    <div aria-hidden="true" className="laufband mt-20 lg:mt-28">
      <div>
        {[0, 1].map((i) => (
          <span key={i} className="contents">
            <span>{claim}</span>
            <i />
            <span>{claim_zweit}</span>
            <i />
          </span>
        ))}
      </div>
    </div>
  );
}
