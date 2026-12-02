/**
 * The vehicle registers the car sync asks (lib/capabilities/vehicle.ts), read from the registry: every source whose
 * manifest lists `vehicle` and whose server module implements it. For each, the newest account whose connection
 * provides `vehicle` and holds a complete key; a register with none answers { none: true }, so its last record is
 * kept. Read only. What leaves Athena: the registration, to the hosts each register's manifest lists, and its key.
 */
import { getConnectorWithSecrets, listConnectors, type Connector, type ConnectorSecrets } from "../../lib/connectors";
import "../../lib/capabilities/vehicle.server";
import { vehicleRegistersOf, type VehicleImplementation, type VehicleRegisterInfo } from "../../lib/capabilities/vehicle";
import { connectionFor, type SourceManifest } from "../../lib/sources/types";
import type { CarRegister } from "../../lib/car-sync";
import { SOURCE_MANIFESTS } from "../../sources/index";
import { SOURCE_SERVERS } from "../../sources/server";
import { capabilityOf, type SourceServer } from "./sources";

/** The account form's check of DVSA's token URL (connectors/routes.ts) reads it from DVSA's source. */
export { MOT_TOKEN_URL } from "../../sources/dvsa-mot/api";

export interface RegisterImplementation {
  info: VehicleRegisterInfo;
  connections: SourceManifest["connections"];
  implementation: VehicleImplementation;
}

/** Each register with its implementation, in directory order. */
export function registerImplementations(servers: readonly SourceServer[] = SOURCE_SERVERS, manifests: readonly SourceManifest[] = SOURCE_MANIFESTS): RegisterImplementation[] {
  return vehicleRegistersOf(manifests).flatMap((info) => {
    const implementation = capabilityOf(
      servers.find((s) => s.id === info.id),
      "vehicle",
    );
    const connections = manifests.find((m) => m.id === info.id)!.connections;
    return implementation ? [{ info, connections, implementation }] : [];
  });
}

/** Where the accounts and their secrets come from: the database, or a test's. */
export interface AccountStore {
  list(): Promise<Array<Pick<Connector, "id" | "provider" | "auth_type" | "oauth" | "has_token" | "updated_at">>>;
  secrets(id: string): Promise<ConnectorSecrets | null>;
}

const DATABASE: AccountStore = {
  list: () => listConnectors(),
  secrets: async (id) => (await getConnectorWithSecrets(id))?.secrets ?? null,
};

/** Every register, its key read once. */
export async function vehicleRegisters(o: { registers?: RegisterImplementation[]; accounts?: AccountStore } = {}): Promise<CarRegister[]> {
  const registers = o.registers ?? registerImplementations();
  const store = o.accounts ?? DATABASE;
  const accounts = (await store.list()).filter((c) => c.has_token).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const out: CarRegister[] = [];
  for (const { info, connections, implementation } of registers) {
    let key: unknown = null;
    for (const c of accounts) {
      if (c.provider !== info.id || !connectionFor({ connections }, c)?.provides.includes("vehicle")) continue;
      const s = await store.secrets(c.id).catch(() => null);
      key = s ? implementation.credentials(s) : null;
      if (key) break;
    }
    const found = key;
    out.push({ ...info, ready: !!found, lookup: found ? (registration) => implementation.lookup(registration, found) : async () => ({ none: true }) });
  }
  return out;
}
