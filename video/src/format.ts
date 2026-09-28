import { useVideoConfig } from "remotion";

/**
 * Quer (1920x1080) oder hoch (1080x1920). Die kurze Seite ist in beiden
 * 1080 px, deshalb gelten Schriftgroessen in px fuer beide; nur die
 * Anordnung wechselt.
 */
export function useFormat() {
  const { width, height } = useVideoConfig();
  const hoch = height > width;
  return { hoch, W: width, H: height };
}

/** Wert je Format: q(quer, hoch). */
export function useQ() {
  const { hoch } = useFormat();
  return <T,>(quer: T, h: T): T => (hoch ? h : quer);
}
