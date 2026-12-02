// Run: npx tsx --test sources/tfl/tfl.test.ts
// TfL against the transit contract kits (lib/capabilities/transit.test-kit.ts), on made-up answers.
import { linesContract, routeContract } from "../../lib/capabilities/transit.test-kit";
import { tflLines, tflRoute } from "./api";
import manifest from "./manifest";

const islington = { lat: 51.5362, lng: -0.1033 };
const kingsCross = { lat: 51.5354, lng: -0.1246 };
const arriveBy = new Date("2026-11-09T13:00:00Z");

routeContract("TfL", {
  manifest,
  implementation: tflRoute,
  inside: [islington, kingsCross],
  outside: [{ lat: 51.4545, lng: -2.5879 }, { lat: 52.3731, lng: 4.8922 }],
  answer: (url) => {
    const mode = url.searchParams.get("mode");
    if (mode === "cycle") return { journeys: [] };
    if (mode === "walking") return { journeys: [{ duration: 31, legs: [{ mode: { id: "walking" } }] }] };
    return { journeys: [{ duration: 27, legs: [{ mode: { id: "walking" } }, { mode: { id: "tube" } }] }, { duration: 19, legs: [{ mode: { id: "bus" } }] }] };
  },
  cases: [
    { q: { from: islington, to: kingsCross, arriveBy, mode: "transit" }, expect: { minutes: 19, mode: "transit" } },
    { q: { from: islington, to: kingsCross, arriveBy, mode: "walk" }, expect: { minutes: 31, mode: "walk" } },
    { q: { from: islington, to: kingsCross, arriveBy, mode: "cycle" }, expect: null },
  ],
});

linesContract("TfL", {
  manifest,
  implementation: tflLines,
  answer: () => [
    { id: "victoria", name: "Victoria", lineStatuses: [{ statusSeverity: 10, statusSeverityDescription: "Good Service" }] },
    { id: "jubilee", name: "Jubilee", lineStatuses: [{ statusSeverity: 9, statusSeverityDescription: "Minor Delays", reason: "Earlier faulty train." }] },
    { id: "district", name: "District", lineStatuses: [{ statusSeverity: 9, statusSeverityDescription: "Minor Delays" }, { statusSeverity: 3, statusSeverityDescription: "Part Suspended" }] },
    { id: "waterloo-city", name: "Waterloo & City", lineStatuses: [{ statusSeverity: 20, statusSeverityDescription: "Service Closed" }] },
    { id: "mildmay", name: "Mildmay", lineStatuses: [{ statusSeverity: 18, statusSeverityDescription: "No Issues" }] },
  ],
  expect: [
    { id: "jubilee", name: "Jubilee line", level: "minor", description: "minor delays", reason: "Earlier faulty train." },
    { id: "district", name: "District line", level: "severe", description: "part suspended", reason: null },
    { id: "waterloo-city", name: "Waterloo & City line", level: "closed", description: "service closed", reason: null },
  ],
  history: { titles: ["Highbury & Islington → Oxford Circus", "Oxford Circus → Highbury & Islington", "Bus 73"], expect: ["victoria"] },
});
