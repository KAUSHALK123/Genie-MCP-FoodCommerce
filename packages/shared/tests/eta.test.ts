import { describe, expect, it } from "vitest";
import {
  calculateHaversineDistanceKm,
  calculateOrderEta,
  calculateTravelMinutes,
} from "../src/utils/eta.js";

describe("ETA & Haversine calculator", () => {
  it("returns 0 km and buffer-only travel minutes for zero distance", () => {
    const dist = calculateHaversineDistanceKm(12.9716, 77.5946, 12.9716, 77.5946);
    expect(dist).toBe(0);
    expect(calculateTravelMinutes(dist)).toBe(4);
  });

  it("computes accurate Haversine distance for known Bengaluru coordinate pair", () => {
    // Indiranagar (~12.9784, 77.6408) to Koramangala (~12.9352, 77.6245) ~ 5.1 km
    const dist = calculateHaversineDistanceKm(12.9784, 77.6408, 12.9352, 77.6245);
    expect(dist).toBeGreaterThan(4.5);
    expect(dist).toBeLessThan(5.6);
  });

  it("computes longer distances accurately", () => {
    // Bengaluru to Mumbai ~ 840-850 km straight line
    const dist = calculateHaversineDistanceKm(12.9716, 77.5946, 19.076, 72.8777);
    expect(dist).toBeGreaterThan(820);
    expect(dist).toBeLessThan(870);
  });

  it("throws INVALID_INPUT for invalid coordinates", () => {
    expect(() => calculateHaversineDistanceKm(95, 77.5, 12.9, 77.5)).toThrow();
    expect(() => calculateHaversineDistanceKm(12.9, 190, 12.9, 77.5)).toThrow();
    expect(() => calculateHaversineDistanceKm(Number.NaN, 77.5, 12.9, 77.5)).toThrow();
  });

  it("rounds travel time up and uses max prep_minutes for multi-dish orders", () => {
    const eta = calculateOrderEta({
      restaurantLat: 13.04221,
      restaurantLng: 77.61355,
      userLat: 12.9716,
      userLng: 77.5946,
      prepMinutesList: [10, 25, 18],
    });
    expect(eta.prepMinutes).toBe(25);
    expect(eta.distanceKm).toBeGreaterThan(7);
    expect(eta.travelMinutes).toBeGreaterThan(25);
    expect(eta.estimatedEtaMinutes).toBe(eta.prepMinutes + eta.travelMinutes);
  });
});
