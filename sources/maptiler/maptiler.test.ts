// MapTiler against the map tiles contract kit (lib/capabilities/maps.test-kit.ts).
import { mapTilesContract } from "../../lib/capabilities/maps.test-kit";
import manifest from "./manifest";
import { TILES } from "./server";

mapTilesContract("MapTiler", { manifest, implementation: TILES });
