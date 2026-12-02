// Athena's notes on Google's models (lib/capabilities/ai.ts AiModelNote), and their list prices in $ per million tokens
// [input, output, cached input, audio input], from OpenRouter's published list, checked 17 Nov 2026.
import type { AiMaker } from "../../lib/capabilities/ai";

export const models: Pick<AiMaker, "models" | "prices" | "picturePrices"> = {
  models: [
    { id: "gemini-3.1-pro-preview", name: "Gemini 3.1 Pro", blurb: "Slower, and good with long documents.", speed: "slow", cost: 3 },
    { id: "gemini-3-flash-preview", name: "Gemini 3 Flash", blurb: "Quick and cheap, and sees photos.", speed: "quick", cost: 2 },
    { id: "gemini-3-pro-image", name: "Nano Banana Pro", blurb: "Makes and changes pictures. Best when a picture needs words in it.", speed: "slow", cost: 3, tools: false, images: true },
    { id: "gemini-2.5-flash-image", name: "Nano Banana", blurb: "Quick pictures, and quick changes to your photos.", speed: "quick", cost: 2, tools: false, images: true },
  ],
  prices: {
    "gemini-2.5-flash-image": [0.3, 2.5, 0.03, 1],
    "gemini-3-flash-preview": [0.5, 3, 0.05, 1],
    "gemini-3-pro-image": [2, 12, 0.2, 2],
    "gemini-3.1-flash-image": [0.5, 3, null],
    "gemini-3.1-flash-lite": [0.25, 1.5, 0.025, 0.5],
    "gemini-3.1-flash-lite-image": [0.25, 1.5, null],
    "gemini-3.1-pro-preview": [2, 12, 0.2, 2],
    "gemini-3.1-pro-preview-customtools": [2, 12, 0.2, 2],
    "gemini-3.5-flash": [1.5, 9, 0.15, 3],
    "gemini-3.5-flash-lite": [0.3, 2.5, 0.03, 0.3],
    "gemini-3.6-flash": [0.75, 3.75, 0.075, 0.75],
    "gemini-3.7-flash": [0.75, 3.75, 0.075, 0.75],
    "gemini-3.8-flash": [0.825, 4.125, 0.0825, 0.825],
    "gemini-4-argon": [2, 10, 0.1, 2],
    "gemini-4-carbon": [2, 10, 0.1, 2],
    "gemini-4-hydrogen": [1.5, 7.5, 0.075, 1.5],
    "gemini-nano-banana-2.1": [1.5, 7.5, null],
  },
  picturePrices: {
    "gemini-2.5-flash-image": 0.039,
    "gemini-3.1-flash-image": 0.067,
    "gemini-3.1-flash-lite-image": 0.039,
    "gemini-3-pro-image": 0.134,
  },
};
