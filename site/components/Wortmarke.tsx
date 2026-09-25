/**
 * Das Logo: Zeichen (die beiden i auf der Signalrot-Kachel, Form „Schräg")
 * und Wortmarke „sniixx" nebeneinander — wie in der Vorlage „B2 · Signalrot"
 * und in der Kopfzeile der App (web/components/Zeichen.tsx, Wortmarke.tsx;
 * web/tests/marke.test.mjs haelt die Zeichnungen gleich).
 *
 * Als Pfade gezeichnet, nicht als Text: Schibsted Grotesk ExtraBold mit
 * Laufweite -0.035em, die i in der Form des Zeichens. Ein <span> mit Text
 * hinge an der geladenen Schrift und stuende beim ersten Aufbau in der
 * Ersatzschrift. Die Buchstaben tragen currentColor (Tinte, in der Nacht
 * hell), die i und die Kachel bleiben Signalrot — auch dunkel, so steht es in
 * der Vorlage. Bis zum 25.09.2026 war die Wortmarke Text mit gruenen i.
 *
 * `groesse` ist die Schriftgroesse der Wortmarke in px (wie vorher); das
 * Zeichen steht im Verhaeltnis der Vorlage daneben (60 zu 54).
 */
export function Zeichen({ groesse = 28, className = "" }: { groesse?: number; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={groesse} height={groesse} className={`shrink-0 ${className}`} aria-hidden="true" focusable="false">
      <rect width="100" height="100" rx="22" fill="#d92b20"/>
      <path d="M32.39 47L45.39 47L39.36 78L26.36 78ZM57.14 38L70.14 38L62.36 78L49.36 78Z" fill="#ffffff"/>
      <path d="M35.89 29L48.89 29L46.36 42L33.36 42ZM60.64 20L73.64 20L71.11 33L58.11 33Z" fill="#ffffff"/>
    </svg>
  );
}

export default function Wortmarke({ groesse = 26, mitZeichen = true }: { groesse?: number; mitZeichen?: boolean }) {
  const hoehe = Math.round((1981 * groesse) / 2048);
  const breite = Math.round((5974.1 * groesse) / 2048);
  return (
    <span className="inline-flex items-center gap-2.5 text-tinte" role="img" aria-label="Sniixx">
      {mitZeichen && <Zeichen groesse={Math.round((groesse * 60) / 54)} />}
      <svg viewBox="50 -1951 5974.1 1981" width={breite} height={hoehe} aria-hidden="true" focusable="false">
        <path
          fill="currentColor"
          d="M577 27Q453 27 339.5 -7Q226 -41 148 -115Q70 -189 50 -309L361 -371Q369 -294 417 -254Q465 -214 562 -214Q655 -214 696 -246Q737 -278 737 -320Q737 -357 703 -388.5Q669 -420 578 -433L492 -445Q433 -453 364 -468Q295 -483 233 -514.5Q171 -546 132 -603Q93 -660 93 -752Q93 -860 151 -939.5Q209 -1019 315 -1063Q421 -1107 563 -1107Q686 -1107 791.5 -1072Q897 -1037 969.5 -967.5Q1042 -898 1063 -794L756 -731Q749 -764 732 -796.5Q715 -829 678.5 -850.5Q642 -872 577 -872Q507 -872 470 -845.5Q433 -819 433 -778Q433 -743 460 -721.5Q487 -700 531 -687.5Q575 -675 626 -667L730 -652Q816 -640 896 -605Q976 -570 1027.5 -504Q1079 -438 1079 -331Q1079 -213 1013 -133Q947 -53 833 -13Q719 27 577 27ZM1199.3 0V-1080H1540.3V-890Q1591.3 -991 1673.3 -1047Q1761.3 -1107 1887.3 -1107Q2017.3 -1107 2096.8 -1047.5Q2176.3 -988 2212.3 -884.5Q2248.3 -781 2248.3 -649V0H1898.3V-628Q1898.3 -736 1866.8 -792Q1835.3 -848 1754.3 -848Q1653.3 -848 1601.8 -755.5Q1550.3 -663 1550.3 -467V0Z"
        />
        <path
          fill="#d92b20"
          fillRule="evenodd"
          d="M2422.6 0L2773.6 0L2983.6 -1080L2632.6 -1080ZM2658.8 -1215L3009.8 -1215L3078 -1566L2727 -1566ZM2955.3 0L3306.3 0L3563.5 -1323L3212.5 -1323ZM3238.7 -1458L3589.7 -1458L3657.9 -1809L3306.9 -1809Z"
        />
        <path
          fill="currentColor"
          transform="translate(187.5 0)"
          d="M3370.3 0 3779.3 -559 3397.3 -1080H3787.3L4007.3 -743L4208.3 -1080H4601.3L4208.3 -529L4606.3 0H4211.3L3983.3 -353L3762.3 0ZM4600.6 0 5009.6 -559 4627.6 -1080H5017.6L5237.6 -743L5438.6 -1080H5831.6L5438.6 -529L5836.6 0H5441.6L5213.6 -353L4992.6 0Z"
        />
      </svg>
    </span>
  );
}
