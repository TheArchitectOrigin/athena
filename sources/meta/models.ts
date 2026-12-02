// Athena's notes on Meta's models (lib/capabilities/ai.ts AiModelNote), and their list prices in $ per million tokens
// [input, output, cached input, audio input], from OpenRouter's published list, checked 17 Nov 2026.
import type { AiMaker } from "../../lib/capabilities/ai";

export const models: Pick<AiMaker, "models" | "prices" | "picturePrices"> = {
  prices: {
    "muse-ember-1.0": [0.1, 0.5, 0.004],
    "muse-spark-1.1": [1.25, 4.25, 0.15],
    "muse-spark-1.2": [1.25, 4.25, 0.15],
    "muse-spark-1.3": [1.25, 4.25, 0.15],
    "muse-wonder-1.0": [4, 20, 0.2],
  },
};
