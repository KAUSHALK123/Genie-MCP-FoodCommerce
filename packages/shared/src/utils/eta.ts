import { AppError, ERROR_CODES } from "../errors/codes.js";

export const EARTH_RADIUS_KM = 6371;
export const ROAD_WINDING_FACTOR = 1.3;
export const AVERAGE_DELIVERY_SPEED_KMH = 22;
export const PICKUP_BUFFER_MINUTES = 4;

export function assertValidCoordinates(lat: number, lng: number, label = "coordinates"): void {
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new AppError(ERROR_CODES.INVALID_INPUT, `Invalid ${label}: lat=${lat}, lng=${lng}`, 400);
  }
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes straight-line spherical distance in kilometers using the Haversine formula.
 */
export function calculateHaversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  assertValidCoordinates(lat1, lng1, "origin coordinates");
  assertValidCoordinates(lat2, lng2, "destination coordinates");

  if (lat1 === lat2 && lng1 === lng2) {
    return 0;
  }

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((EARTH_RADIUS_KM * c).toFixed(3));
}

/**
 * Estimates travel time in integer minutes from straight-line distance.
 * Applies a 1.3x urban road factor at 22 km/h plus a 4-minute pickup/handoff buffer.
 */
export function calculateTravelMinutes(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new AppError(ERROR_CODES.INVALID_INPUT, "Distance must be a non-negative finite number");
  }
  if (distanceKm === 0) {
    return PICKUP_BUFFER_MINUTES;
  }
  const roadDistanceKm = distanceKm * ROAD_WINDING_FACTOR;
  const ridingMinutes = Math.ceil((roadDistanceKm / AVERAGE_DELIVERY_SPEED_KMH) * 60);
  return ridingMinutes + PICKUP_BUFFER_MINUTES;
}

export interface EtaCalculationInput {
  restaurantLat: number;
  restaurantLng: number;
  userLat: number;
  userLng: number;
  prepMinutesList: number[];
}

export interface EtaCalculationResult {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  estimatedEtaMinutes: number;
}

/**
 * Computes delivery ETA = max(prep_minutes across dishes) + distance-based travel time.
 */
export function calculateOrderEta(input: EtaCalculationInput): EtaCalculationResult {
  if (input.prepMinutesList.length === 0) {
    throw new AppError(ERROR_CODES.INVALID_INPUT, "At least one dish prep time is required");
  }
  for (const prep of input.prepMinutesList) {
    if (!Number.isFinite(prep) || prep < 0) {
      throw new AppError(ERROR_CODES.INVALID_INPUT, `Invalid prep_minutes: ${prep}`);
    }
  }

  const distanceKm = calculateHaversineDistanceKm(
    input.restaurantLat,
    input.restaurantLng,
    input.userLat,
    input.userLng,
  );
  const travelMinutes = calculateTravelMinutes(distanceKm);
  const prepMinutes = Math.ceil(Math.max(...input.prepMinutesList));

  return {
    distanceKm,
    prepMinutes,
    travelMinutes,
    estimatedEtaMinutes: prepMinutes + travelMinutes,
  };
}
