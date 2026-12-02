/**
 * In-memory CarPorts for the car's tests (lib/car-sync.test.ts,
 * netlify/lib/car-routes.test.ts, lib/capabilities/vehicle.test.ts): the
 * state, Life admin items and closed nudge prefixes, held in plain objects,
 * and the registers each test passes in. registersWith() gives every
 * register in the registry a stub lookup by storage key; a register without
 * one has no key.
 */
import { VEHICLE_REGISTERS, type VehicleLookup } from "./capabilities/vehicle";
import type { CarState } from "./car";
import type { CarAsset, CarPorts, CarRegister } from "./car-sync";

export interface MemoryCar {
  ports: CarPorts;
  state: () => CarState;
  assets: Map<string, CarAsset & { provider: string; notes: string; remind_days_before: number[]; source_id: string }>;
  closed: string[];
  /** The registrations each register was asked for, by storage key. */
  calls: Record<string, string[]>;
}

export function registersWith(lookups: Record<string, (reg: string) => Promise<VehicleLookup>>): CarRegister[] {
  return VEHICLE_REGISTERS.map((r) => ({ ...r, ready: !!lookups[r.source], lookup: lookups[r.source] ?? (async () => ({ none: true })) }));
}

export function memoryCar(registers: CarRegister[] = registersWith({})): MemoryCar {
  let state: CarState = { vehicles: [] };
  let n = 0;
  const assets: MemoryCar["assets"] = new Map();
  const closed: string[] = [];
  const calls: Record<string, string[]> = {};
  const ports: CarPorts = {
    load: async () => structuredClone(state),
    save: async (s) => void (state = structuredClone(s)),
    registers: registers.map((r) => ({ ...r, lookup: async (reg: string) => ((calls[r.source] ??= []).push(reg), r.lookup(reg)) })),
    getAsset: async (id) => {
      const a = assets.get(id);
      return a ? { id: a.id, name: a.name, renews_on: a.renews_on, archived_at: a.archived_at } : null;
    },
    createAsset: async (input) => {
      const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
      assets.set(id, { id, archived_at: null, ...input });
      return { id };
    },
    updateAsset: async (id, patch) => {
      const a = assets.get(id)!;
      assets.set(id, { ...a, ...patch });
    },
    archiveAsset: async (id) => {
      const a = assets.get(id)!;
      assets.set(id, { ...a, archived_at: "2026-11-10T09:00:00Z" });
    },
    closeNudges: async (prefix) => void closed.push(prefix),
    newId: () => `11111111-1111-4111-8111-${String(++n).padStart(12, "0")}`,
  };
  return { ports, state: () => state, assets, closed, calls };
}
