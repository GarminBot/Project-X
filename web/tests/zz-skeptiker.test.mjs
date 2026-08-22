import { parseSchlafDetail, renderSchlafDetail } from "../lib/garminSleep.ts";
import { rohwerteZeilen } from "../lib/briefing.ts";
const NORM = Array.from({length:5},()=>({sleepHours:7.0,restingHr:50,hrv:60}));
// Genau die Formen, die die vier Provider in health_metrics.sleep_detail schreiben:
const garmin = { tiefMin:77, leichtMin:255, remMin:92, wachMin:10, score:92, scoreLabel:"EXCELLENT" };
const whoop  = { tiefMin:80, leichtMin:200, remMin:90, wachMin:12, score:88, atmung:14.2, unruhig:7 };
const polar  = { tiefMin:70, leichtMin:210, remMin:85, score:74, scoreLabel:null };
const suunto = { tiefMin:60, leichtMin:190, remMin:70, score:81, spo2:96 };
for (const [name,d] of Object.entries({garmin,whoop,polar,suunto})) {
  console.log(`${name.padEnd(7)} parse=${JSON.stringify(parseSchlafDetail(d))}  render="${renderSchlafDetail(d)}"`);
}
console.log("\n--- rohwerteZeilen mit ECHTER gespeicherter Garmin-Form ---");
console.log(rohwerteZeilen({sleepHours:8.4,restingHr:45,hrv:72,sleepDetail:garmin}, NORM));
console.log("\n--- rohwerteZeilen mit der Form, die der TEST benutzt (roh) ---");
console.log(rohwerteZeilen({sleepHours:8.4,restingHr:45,hrv:72,sleepDetail:{dailySleepDTO:{sleepScores:{overall:{value:82,qualifierKey:"GOOD"}}}}}, NORM));
