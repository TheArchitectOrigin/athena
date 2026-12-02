// Stadia Maps against the map tiles contract kit (lib/capabilities/maps.test-kit.ts).
import { mapTilesContract } from "../../lib/capabilities/maps.test-kit";
import manifest from "./manifest";
import { TILES } from "./server";

mapTilesContract("Stadia Maps", { manifest, implementation: TILES });
