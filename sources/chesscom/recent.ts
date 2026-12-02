// The hourly check: one chess entry a day (sources/_shared/chess/recent.ts).
import { chessRecent } from "../_shared/chess/recent";
import manifest from "./manifest";

export const chesscomRecent = chessRecent(manifest);
