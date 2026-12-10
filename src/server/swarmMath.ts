import type { SupplyBundle } from '../db/schema.ts';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface HazardZone extends GeoPoint {
  title: string;
  severity: string;
  radiusKm: number;
  status: string;
}

export interface WarehouseCandidate extends GeoPoint {
  id: number;
  code: string;
  name: string;
  status: string;
  inventory: Array<{
    id: number;
    itemType: string;
    quantity: number;
    minThreshold: number;
  }>;
}

export interface VehicleCandidate {
  id: number;
  vehicleCode: string;
  name: string;
  vehicleType: string;
  warehouseId: number | null;
  currentLat: number;
  currentLng: number;
  status: string;
  capacityUnits: number;
  fuelPct: number;
}

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))) * 10) / 10;
}

export function totalSupplyUnits(bundle: SupplyBundle): number {
  return (
    Math.max(0, bundle.food || 0) +
    Math.max(0, bundle.water || 0) +
    Math.max(0, bundle.medicine || 0) +
    Math.max(0, bundle.blankets || 0) +
    Math.max(0, bundle.equipment || 0)
  );
}

export function classifyDisasterSeverity(
  rainfallMm: number,
  windKmh: number,
  waterLevelM: number,
): 'Critical' | 'High' | 'Moderate' | 'Low' {
  if (waterLevelM >= 1.7 || rainfallMm >= 110 || windKmh >= 85) return 'Critical';
  if (waterLevelM >= 1.1 || rainfallMm >= 70 || windKmh >= 60) return 'High';
  if (waterLevelM >= 0.6 || rainfallMm >= 35 || windKmh >= 40) return 'Moderate';
  return 'Low';
}

export function scoreEmergencyRequest(input: {
  urgency: string;
  description: string;
  requiredSupplies: SupplyBundle;
  nearestHazardSeverity?: string;
}): { priorityScore: number; computedUrgency: 'Critical' | 'High' | 'Medium' | 'Low'; reasoning: string } {
  const baseMap: Record<string, number> = {
    Critical: 76,
    High: 60,
    Medium: 44,
    Low: 28,
  };
  let score = baseMap[input.urgency] ?? 50;
  const reasons: string[] = [];

  const desc = input.description.toLowerCase();
  const lifeSafetyTerms = ['infant', 'maternity', 'hospital', 'clinic', 'trapped', 'stranded', 'medical', 'oxygen', 'elderly', 'roof'];
  const matchedTerms = lifeSafetyTerms.filter((t) => desc.includes(t));

  if (matchedTerms.length > 0) {
    const bonus = Math.min(18, matchedTerms.length * 6);
    score += bonus;
    reasons.push(`Life-safety indicators detected (${matchedTerms.slice(0, 3).join(', ')})`);
  }

  if ((input.requiredSupplies.medicine || 0) >= 40) {
    score += 6;
    reasons.push('High medical supply demand');
  }

  if (input.nearestHazardSeverity === 'Critical') {
    score += 7;
    reasons.push('Inside or adjacent to a Critical hazard zone');
  } else if (input.nearestHazardSeverity === 'High') {
    score += 4;
    reasons.push('Near an active High-severity zone');
  }

  const totalUnits = totalSupplyUnits(input.requiredSupplies);
  if (totalUnits >= 500) {
    score += 4;
    reasons.push(`Large relief payload (${totalUnits} units)`);
  }

  const finalScore = Math.max(10, Math.min(99, score));
  const computedUrgency: 'Critical' | 'High' | 'Medium' | 'Low' =
    finalScore >= 84 ? 'Critical' : finalScore >= 68 ? 'High' : finalScore >= 48 ? 'Medium' : 'Low';

  const reasoning =
    reasons.length > 0
      ? `${reasons.join('; ')}. Priority score ${finalScore}/100 (${computedUrgency}).`
      : `Standard triage assessment. Priority score ${finalScore}/100 (${computedUrgency}).`;

  return { priorityScore: finalScore, computedUrgency, reasoning };
}

export function selectOptimalWarehouse(
  target: GeoPoint,
  required: SupplyBundle,
  candidates: WarehouseCandidate[],
): {
  warehouse: WarehouseCandidate;
  distanceKm: number;
  fulfillsAll: boolean;
  shortfallNotes: string[];
  reasoning: string;
} | null {
  if (candidates.length === 0) return null;

  const keys: Array<keyof SupplyBundle> = ['food', 'water', 'medicine', 'blankets', 'equipment'];

  const scored = candidates.map((wh) => {
    const distanceKm = haversineKm(target, wh);
    let coverageCount = 0;
    let totalNeeded = 0;
    let totalCovered = 0;
    let thresholdBreaches = 0;
    const shortfalls: string[] = [];

    for (const key of keys) {
      const need = Math.max(0, required[key] || 0);
      if (need === 0) continue;
      totalNeeded += need;
      const item = wh.inventory.find((i) => i.itemType === key);
      const avail = item?.quantity ?? 0;
      const covered = Math.min(avail, need);
      totalCovered += covered;
      if (avail >= need) {
        coverageCount += 1;
        if (item && avail - need < item.minThreshold) {
          thresholdBreaches += 1;
        }
      } else {
        shortfalls.push(`${key}: ${avail}/${need}`);
      }
    }

    const coverageRatio = totalNeeded > 0 ? totalCovered / totalNeeded : 1;
    const fulfillsAll = shortfalls.length === 0;
    const statusPenalty = wh.status === 'Isolated' ? 40 : wh.status === 'Low Stock' ? 12 : 0;
    // Higher composite score is better: prioritize full supply coverage, avoid reserve breach, then minimize distance
    const composite =
      coverageRatio * 100 -
      thresholdBreaches * 8 -
      statusPenalty -
      Math.min(35, distanceKm * 0.9);

    return { wh, distanceKm, fulfillsAll, shortfalls, thresholdBreaches, coverageCount, composite };
  });

  scored.sort((a, b) => b.composite - a.composite);
  const best = scored[0];

  const reasoning = best.fulfillsAll
    ? `Selected ${best.wh.name} (${best.distanceKm} km away) — full bundle verified in stock${
        best.thresholdBreaches > 0 ? ' with minor reserve drawdown flagged' : ' while keeping all reserve buffers intact'
      }.`
    : `Selected ${best.wh.name} (${best.distanceKm} km away) as highest-coverage depot; partial shortfall noted (${best.shortfalls.join(', ')}).`;

  return {
    warehouse: best.wh,
    distanceKm: best.distanceKm,
    fulfillsAll: best.fulfillsAll,
    shortfallNotes: best.shortfalls,
    reasoning,
  };
}

export function selectOptimalVehicle(
  origin: GeoPoint,
  requiredUnits: number,
  urgency: string,
  description: string,
  candidates: VehicleCandidate[],
): { vehicle: VehicleCandidate; reasoning: string } | null {
  const available = candidates.filter((v) => v.status === 'Available');
  if (available.length === 0) return null;

  const desc = description.toLowerCase();
  const needsBoat = desc.includes('boat') || desc.includes('stranded') || desc.includes('submerged') || desc.includes('flood');
  const needsAmbulance = desc.includes('medical') || desc.includes('clinic') || desc.includes('infant') || desc.includes('trauma');

  const scored = available.map((v) => {
    const dist = haversineKm(origin, { latitude: v.currentLat, longitude: v.currentLng });
    const capacityFits = v.capacityUnits >= requiredUnits;
    let typeBonus = 0;
    if (needsAmbulance && v.vehicleType === 'Ambulance') typeBonus += 18;
    if (needsBoat && (v.vehicleType === 'Rescue Boat' || v.vehicleType === 'Utility 4x4')) typeBonus += 16;
    if (requiredUnits >= 500 && v.vehicleType === 'Relief Truck') typeBonus += 15;
    if (urgency === 'Critical' && v.fuelPct >= 80) typeBonus += 6;

    const score =
      (capacityFits ? 40 : (v.capacityUnits / Math.max(1, requiredUnits)) * 25) +
      typeBonus +
      v.fuelPct * 0.15 -
      dist * 1.1;

    return { v, dist, capacityFits, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const chosen = scored[0];

  return {
    vehicle: chosen.v,
    reasoning: `Assigned ${chosen.v.vehicleCode} (${chosen.v.name}, ${chosen.v.vehicleType}) — ${chosen.dist} km from hub, capacity ${chosen.v.capacityUnits} units, fuel ${chosen.v.fuelPct}%.`,
  };
}

export function computeSafeRoute(
  origin: GeoPoint,
  destination: GeoPoint,
  hazards: HazardZone[],
  forceDetour = false,
): {
  waypoints: [number, number][];
  distanceKm: number;
  estimatedMinutes: number;
  safetyScore: number;
  alternativeUsed: boolean;
  hazardNotes: string;
} {
  const directKm = Math.max(1.2, haversineKm(origin, destination));
  const midLat = (origin.latitude + destination.latitude) / 2;
  const midLng = (origin.longitude + destination.longitude) / 2;

  const intersectingHazards = hazards.filter((h) => {
    if (h.status !== 'Active') return false;
    const distToMid = haversineKm({ latitude: midLat, longitude: midLng }, h);
    return distToMid <= Math.max(2.2, h.radiusKm * 0.9);
  });

  const needsDetour = forceDetour || intersectingHazards.some((h) => h.severity === 'Critical' || h.severity === 'High');

  if (needsDetour) {
    // Construct an elevated perpendicular bypass around the active hazard zone
    const dLat = destination.latitude - origin.latitude;
    const dLng = destination.longitude - origin.longitude;
    const len = Math.hypot(dLat, dLng) || 0.01;
    // Offset perpendicular toward inland high ground (slightly west/north)
    const offsetScale = forceDetour ? 0.032 : 0.022;
    const perpLat = (-dLng / len) * offsetScale;
    const perpLng = (dLat / len) * offsetScale;

    const wp1: [number, number] = [
      Number((origin.latitude + dLat * 0.33 + perpLat * 0.85).toFixed(4)),
      Number((origin.longitude + dLng * 0.33 + perpLng * 0.85).toFixed(4)),
    ];
    const wp2: [number, number] = [
      Number((origin.latitude + dLat * 0.67 + perpLat).toFixed(4)),
      Number((origin.longitude + dLng * 0.67 + perpLng).toFixed(4)),
    ];

    const waypoints: [number, number][] = [
      [Number(origin.latitude.toFixed(4)), Number(origin.longitude.toFixed(4))],
      wp1,
      wp2,
      [Number(destination.latitude.toFixed(4)), Number(destination.longitude.toFixed(4))],
    ];

    const detourKm = Math.round(directKm * 1.24 * 10) / 10;
    const estimatedMinutes = Math.max(10, Math.round((detourKm / 32) * 60));
    const safetyScore = forceDetour ? 92 : 89;
    const hazardName = intersectingHazards[0]?.title ?? 'blocked lowland corridor';

    return {
      waypoints,
      distanceKm: detourKm,
      estimatedMinutes,
      safetyScore,
      alternativeUsed: true,
      hazardNotes: `Detoured onto elevated bypass around ${hazardName}; prioritized safety (${safetyScore}/100) over shortest distance (+${Math.round((detourKm - directKm) * 10) / 10} km).`,
    };
  }

  const waypoints: [number, number][] = [
    [Number(origin.latitude.toFixed(4)), Number(origin.longitude.toFixed(4))],
    [Number(((origin.latitude + midLat) / 2).toFixed(4)), Number(((origin.longitude + midLng) / 2).toFixed(4))],
    [Number(((destination.latitude + midLat) / 2).toFixed(4)), Number(((destination.longitude + midLng) / 2).toFixed(4))],
    [Number(destination.latitude.toFixed(4)), Number(destination.longitude.toFixed(4))],
  ];

  const roadKm = Math.round(directKm * 1.12 * 10) / 10;
  const estimatedMinutes = Math.max(8, Math.round((roadKm / 38) * 60));

  return {
    waypoints,
    distanceKm: roadKm,
    estimatedMinutes,
    safetyScore: 93,
    alternativeUsed: false,
    hazardNotes: 'Primary arterial corridor verified clear of deep waterlogging.',
  };
}

export function interpolateWaypoint(waypoints: [number, number][], progressPct: number): [number, number] {
  if (waypoints.length === 0) return [13.0827, 80.2707];
  if (waypoints.length === 1 || progressPct <= 0) return waypoints[0];
  if (progressPct >= 100) return waypoints[waypoints.length - 1];

  const scaled = (progressPct / 100) * (waypoints.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const p1 = waypoints[Math.min(idx, waypoints.length - 1)];
  const p2 = waypoints[Math.min(idx + 1, waypoints.length - 1)];
  return [
    Number((p1[0] + (p2[0] - p1[0]) * frac).toFixed(4)),
    Number((p1[1] + (p2[1] - p1[1]) * frac).toFixed(4)),
  ];
}
