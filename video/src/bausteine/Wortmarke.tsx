import React from "react";
import { F } from "../marke";

/**
 * Die Wortmarke "sniixx" als Pfade (Schibsted Grotesk ExtraBold, die i in der
 * Form des Zeichens) — dieselben Pfade wie site/components/Wortmarke.tsx.
 * `hoehe` ist die Hoehe der Kleinbuchstaben-Zeile in px (viewBox-Hoehe 1981).
 * `teile` blendet sn / ii / xx einzeln ein (0..1), fuer den Auftritt.
 */
const SN =
  "M577 27Q453 27 339.5 -7Q226 -41 148 -115Q70 -189 50 -309L361 -371Q369 -294 417 -254Q465 -214 562 -214Q655 -214 696 -246Q737 -278 737 -320Q737 -357 703 -388.5Q669 -420 578 -433L492 -445Q433 -453 364 -468Q295 -483 233 -514.5Q171 -546 132 -603Q93 -660 93 -752Q93 -860 151 -939.5Q209 -1019 315 -1063Q421 -1107 563 -1107Q686 -1107 791.5 -1072Q897 -1037 969.5 -967.5Q1042 -898 1063 -794L756 -731Q749 -764 732 -796.5Q715 -829 678.5 -850.5Q642 -872 577 -872Q507 -872 470 -845.5Q433 -819 433 -778Q433 -743 460 -721.5Q487 -700 531 -687.5Q575 -675 626 -667L730 -652Q816 -640 896 -605Q976 -570 1027.5 -504Q1079 -438 1079 -331Q1079 -213 1013 -133Q947 -53 833 -13Q719 27 577 27ZM1199.3 0V-1080H1540.3V-890Q1591.3 -991 1673.3 -1047Q1761.3 -1107 1887.3 -1107Q2017.3 -1107 2096.8 -1047.5Q2176.3 -988 2212.3 -884.5Q2248.3 -781 2248.3 -649V0H1898.3V-628Q1898.3 -736 1866.8 -792Q1835.3 -848 1754.3 -848Q1653.3 -848 1601.8 -755.5Q1550.3 -663 1550.3 -467V0Z";
const II = "M2422.6 0L2773.6 0L2983.6 -1080L2632.6 -1080ZM2658.8 -1215L3009.8 -1215L3078 -1566L2727 -1566ZM2955.3 0L3306.3 0L3563.5 -1323L3212.5 -1323ZM3238.7 -1458L3589.7 -1458L3657.9 -1809L3306.9 -1809Z";
const XX =
  "M3370.3 0 3779.3 -559 3397.3 -1080H3787.3L4007.3 -743L4208.3 -1080H4601.3L4208.3 -529L4606.3 0H4211.3L3983.3 -353L3762.3 0ZM4600.6 0 5009.6 -559 4627.6 -1080H5017.6L5237.6 -743L5438.6 -1080H5831.6L5438.6 -529L5836.6 0H5441.6L5213.6 -353L4992.6 0Z";

export const WORTMARKE_VERHAELTNIS = 5974.1 / 1981;

export const Wortmarke: React.FC<{
  hoehe: number;
  farbe?: string;
  iFarbe?: string;
  teile?: [number, number, number];
  style?: React.CSSProperties;
}> = ({ hoehe, farbe = F.tinte, iFarbe = F.rot, teile = [1, 1, 1], style }) => {
  const id = React.useId().replace(/:/g, "");
  const breite = hoehe * WORTMARKE_VERHAELTNIS;
  const auf = (p: number, dy: number): React.SVGProps<SVGGElement> => ({
    opacity: Math.max(0, Math.min(1, p * 1.6)),
    transform: `translate(0 ${(1 - p) * dy})`,
  });
  return (
    <svg viewBox="50 -1951 5974.1 1981" width={breite} height={hoehe} style={{ overflow: "visible", ...style }}>
      <defs>
        <clipPath id={`wm${id}`}>
          <rect x="0" y="-2100" width="6200" height="2140" />
        </clipPath>
      </defs>
      <g clipPath={`url(#wm${id})`}>
        <g {...auf(teile[0], 1400)}>
          <path fill={farbe} d={SN} />
        </g>
        <g {...auf(teile[1], 1900)}>
          <path fill={iFarbe} fillRule="evenodd" d={II} />
        </g>
        <g {...auf(teile[2], 1400)}>
          <path fill={farbe} transform="translate(187.5 0)" d={XX} />
        </g>
      </g>
    </svg>
  );
};
