// Nur fuer TypeScript: Metro nimmt je Plattform einstieg.ios.ts oder
// einstieg.android.ts, tsc kennt keine Plattform-Endungen. Beide Dateien
// liefern genau das hier.
import type { ComponentType } from "react";

export declare const App: ComponentType;
export declare function starteHintergrund(): Promise<void>;
