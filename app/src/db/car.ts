/**
 * The car for the app (GET /api/car, netlify/lib/car-routes.ts): one card per
 * vehicle and which registers have a key. Nothing is cached on the device:
 * registrations stay on Athena's server. Sample mode answers from the sample
 * car (sample-car.ts) and keeps changes on this page.
 */
import { isSampleMode, request } from "./api";
import { BAD_PLATE, carCard, plateCountry, type CarCard, type CarVehicle } from "../../../lib/car";
import { VEHICLE_REGISTERS } from "../../../lib/capabilities/vehicle";
import { sampleVehicle } from "./sample-car";

export type { CarCard } from "../../../lib/car";

export interface CarView {
  vehicles: CarCard[];
  /** The registers with a key, by storage key. */
  ready: string[];
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

let sample: CarVehicle[] | null = null;
const sampleView = (): CarView => {
  sample ??= [sampleVehicle(today())];
  return { vehicles: sample.map((v) => carCard(v, today())), ready: VEHICLE_REGISTERS.map((r) => r.source) };
};

export async function fetchCar(): Promise<CarView> {
  if (isSampleMode()) return sampleView();
  return request<CarView>("/car");
}

export async function addCar(registration: string): Promise<CarView & { id: string }> {
  if (isSampleMode()) {
    const plate = plateCountry(registration);
    if (!plate) throw new Error(BAD_PLATE);
    const reg = plate.registration;
    const v: CarVehicle = { ...sampleVehicle(today()), id: `sample-${reg}`, registration: reg, country: plate.country };
    sample = [...(sample ?? []).filter((x) => x.registration !== reg), v];
    return { ...sampleView(), id: v.id };
  }
  return request("/car/vehicles", { method: "POST", body: JSON.stringify({ registration }) });
}

export async function removeCar(id: string): Promise<CarView> {
  if (isSampleMode()) {
    sample = (sample ?? []).filter((v) => v.id !== id);
    return sampleView();
  }
  return request(`/car/vehicles/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function refreshCar(): Promise<CarView> {
  if (isSampleMode()) return sampleView();
  return request("/car/refresh", { method: "POST" });
}
