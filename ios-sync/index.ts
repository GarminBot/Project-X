import { registerRootComponent } from "expo";

// Je Plattform die passende Oberflaeche und der passende Hintergrund
// (src/einstieg.ios.ts / src/einstieg.android.ts). Muss VOR React geladen
// werden: der Hintergrund definiert seine Aufgabe im globalen Scope — und
// auf dem iPhone leert er die Warteschlange aus einem Hintergrund-Start.
import { App, starteHintergrund } from "./src/einstieg";

void starteHintergrund();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
