// Run: npx tsx --test sources/tfl/lines.test.ts
// TfL's lines at a station, and the owner's busiest lines from a journey history (the source's usualLines).
import { test } from "node:test";
import assert from "node:assert/strict";
import { busiestLines, linesAt } from "./lines";

test("TfL lines at a station, as a journey history names it", () => {
  assert.deepEqual(linesAt("Bank"), ["central", "northern", "waterloo-city", "dlr"]);
  assert.ok(linesAt("Kings Cross St. Pancras").includes("victoria"));
  assert.ok(linesAt("Hammersmith (District & Piccadilly)").includes("piccadilly"));
  assert.ok(linesAt("Bank / Monument").includes("central"));
  assert.deepEqual(linesAt("Nowhere Parkway"), []);
});

test("busiest lines: the line a journey's two ends share, buses left out, used at least twice", () => {
  const titles = [
    "Highbury & Islington → Oxford Circus",
    "Oxford Circus → Highbury & Islington",
    "Highbury & Islington → Oxford Circus",
    "Stratford → Bond Street",
    "Bond Street → Stratford",
    "Bus 73",
    "Bus 73",
    "Bus 73",
    "Angel → Brixton",
  ];
  // Victoria three times; Central and Elizabeth twice each (Stratford and Bond Street share both); Angel to Brixton is a change, half each.
  assert.deepEqual(busiestLines(titles), ["victoria", "central", "elizabeth"]);
  assert.deepEqual(busiestLines(titles, 1), ["victoria"]);
  assert.deepEqual(busiestLines(["Bus 38", "Bus 38"]), []);
  assert.deepEqual(busiestLines(["Angel → Old Street"]), [], "once isn't a habit");
});
