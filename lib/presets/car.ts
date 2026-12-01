/**
 * The car: DVLA's Vehicle Enquiry and DVSA's MOT History, each a key the
 * owner pastes in Sources → Places and travel, like the live travel keys
 * (lib/presets/live-travel.ts). Their manifests are sources/dvla/ and
 * sources/dvsa-mot/; what's shared stays here.
 *
 * Neither feeds a collection or is offered to Claude: the car sync
 * (lib/car-sync.ts, netlify/lib/car-api.ts) calls them itself once a day for
 * the registrations the owner adds on either account's page. Either one is
 * enough: DVLA alone gives tax and MOT dates; DVSA alone gives the MOT date
 * and the test history.
 */
export const CAR_PROVIDERS = ["dvla", "dvsa-mot"] as const;
export type CarProvider = (typeof CAR_PROVIDERS)[number];
export const isCarProvider = (p: string): p is CarProvider => (CAR_PROVIDERS as readonly string[]).includes(p);

export const DVLA_REGISTER_URL = "https://developer-portal.driver-vehicle-licensing.api.gov.uk/apis/vehicle-enquiry-service/vehicle-enquiry-service-description.html";
export const DVSA_REGISTER_URL = "https://submit.forms.service.gov.uk/form/2382/register-for-mot-history-api/7519";
