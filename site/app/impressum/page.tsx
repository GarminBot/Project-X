import Rechtstext, { rechtstextMetadata } from "@/components/Rechtstext";
import TeamImpressum from "@/components/TeamImpressum";

export const metadata = rechtstextMetadata("impressum");

export default function ImpressumSeite() {
  return <Rechtstext name="impressum" nachKopf={<TeamImpressum />} />;
}
