import { registerRootComponent } from "expo";

import App from "./App";
// Muss VOR React geladen werden: definiert die Hintergrund-Aufgabe im
// globalen Scope und abonniert die nativ eingerichteten HealthKit-Typen —
// das leert die Warteschlange aus einem Hintergrund-Start und loest den Lauf
// aus, auch wenn iOS die App ohne Oberflaeche geweckt hat.
import { starteHintergrund } from "./src/hintergrund";

void starteHintergrund();

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
