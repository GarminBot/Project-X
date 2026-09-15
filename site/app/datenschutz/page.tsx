import Rechtstext, { rechtstextMetadata } from "@/components/Rechtstext";

export const metadata = rechtstextMetadata("datenschutz");

export default function DatenschutzSeite() {
  return <Rechtstext name="datenschutz" />;
}
