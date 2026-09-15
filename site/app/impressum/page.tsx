import Rechtstext, { rechtstextMetadata } from "@/components/Rechtstext";

export const metadata = rechtstextMetadata("impressum");

export default function ImpressumSeite() {
  return <Rechtstext name="impressum" />;
}
