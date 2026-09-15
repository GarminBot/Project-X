import Rechtstext, { rechtstextMetadata } from "@/components/Rechtstext";

export const metadata = rechtstextMetadata("agb");

export default function AgbSeite() {
  return <Rechtstext name="agb" />;
}
