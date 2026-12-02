// UK registration plates, for DVLA's and DVSA's manifests (capabilities.vehicle.plate): 2 to 8 letters and digits
// with both, and current-style plates (since 2001) shown as two groups. Pure data.
import type { PlateRules } from "../../../lib/capabilities/vehicle";

export const UK_PLATE: PlateRules = {
  min: 2,
  max: 8,
  mixed: true,
  show: [{ pattern: "^[A-Z]{2}\\d{2}[A-Z]{3}$", breaks: [4] }],
  example: "AB12 CDE",
};
