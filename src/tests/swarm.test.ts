import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyDisasterSeverity,
  computeSafeRoute,
  scoreEmergencyRequest,
  selectOptimalVehicle,
  selectOptimalWarehouse,
} from '../server/swarmMath.ts';

describe('RESQNET Multi-Agent Swarm Decision Logic', () => {
  it('classifies disaster severity accurately from water depth, rainfall, and wind', () => {
    assert.equal(classifyDisasterSeverity(145, 50, 2.1), 'Critical');
    assert.equal(classifyDisasterSeverity(82, 40, 1.2), 'High');
    assert.equal(classifyDisasterSeverity(40, 25, 0.7), 'Moderate');
    assert.equal(classifyDisasterSeverity(10, 15, 0.2), 'Low');
  });

  it('prioritizes life-safety medical emergencies above routine supply requests', () => {
    const lifeThreatening = scoreEmergencyRequest({
      urgency: 'Critical',
      description: 'Flooded maternity clinic with infants and trapped elderly requiring oxygen and medicine',
      requiredSupplies: { food: 120, water: 200, medicine: 80, blankets: 60, equipment: 15 },
      nearestHazardSeverity: 'Critical',
    });

    const routine = scoreEmergencyRequest({
      urgency: 'Low',
      description: 'Standard shelter dry ration replenishment',
      requiredSupplies: { food: 80, water: 80, medicine: 0, blankets: 20, equipment: 0 },
      nearestHazardSeverity: 'Low',
    });

    assert.equal(lifeThreatening.computedUrgency, 'Critical');
    assert.ok(lifeThreatening.priorityScore > routine.priorityScore + 30);
  });

  it('selects operational warehouse with sufficient stock instead of low-stock depot', () => {
    const result = selectOptimalWarehouse(
      { latitude: 13.18, longitude: 80.28 },
      { food: 250, water: 300, medicine: 100, blankets: 80, equipment: 20 },
      [
        {
          id: 1,
          code: 'WH-LOW',
          name: 'Low Stock Depot',
          latitude: 13.19,
          longitude: 80.29,
          status: 'Low Stock',
          inventory: [
            { id: 1, itemType: 'food', quantity: 50, minThreshold: 200 },
            { id: 2, itemType: 'water', quantity: 60, minThreshold: 200 },
            { id: 3, itemType: 'medicine', quantity: 20, minThreshold: 100 },
          ],
        },
        {
          id: 2,
          code: 'WH-FULL',
          name: 'High Reserve Hub',
          latitude: 13.11,
          longitude: 80.15,
          status: 'Operational',
          inventory: [
            { id: 4, itemType: 'food', quantity: 1500, minThreshold: 300 },
            { id: 5, itemType: 'water', quantity: 2400, minThreshold: 400 },
            { id: 6, itemType: 'medicine', quantity: 500, minThreshold: 120 },
            { id: 7, itemType: 'blankets', quantity: 900, minThreshold: 200 },
            { id: 8, itemType: 'equipment', quantity: 150, minThreshold: 40 },
          ],
        },
      ],
    );

    assert.ok(result);
    assert.equal(result.warehouse.code, 'WH-FULL');
    assert.equal(result.fulfillsAll, true);
  });

  it('computes flood-avoiding detour when direct path crosses an active critical hazard', () => {
    const route = computeSafeRoute(
      { latitude: 13.0067, longitude: 80.2206 },
      { latitude: 12.9500, longitude: 80.2150 },
      [
        {
          title: 'Velachery Flash Flood',
          severity: 'Critical',
          latitude: 12.9791,
          longitude: 80.2185,
          radiusKm: 3.2,
          status: 'Active',
        },
      ],
    );

    assert.equal(route.alternativeUsed, true);
    assert.ok(route.safetyScore >= 85);
    assert.equal(route.waypoints.length, 4);
  });

  it('selects an available ambulance for medical emergencies with adequate capacity', () => {
    const pick = selectOptimalVehicle(
      { latitude: 13.0067, longitude: 80.2206 },
      220,
      'Critical',
      'Urgent trauma medical clinic needing ambulance support',
      [
        {
          id: 1,
          vehicleCode: 'TRK-BUSY',
          name: 'Busy Truck',
          vehicleType: 'Relief Truck',
          warehouseId: 1,
          currentLat: 13.0067,
          currentLng: 80.2206,
          status: 'In Transit',
          capacityUnits: 1200,
          fuelPct: 90,
        },
        {
          id: 2,
          vehicleCode: 'AMB-01',
          name: 'Rapid Trauma Ambulance',
          vehicleType: 'Ambulance',
          warehouseId: 1,
          currentLat: 13.01,
          currentLng: 80.22,
          status: 'Available',
          capacityUnits: 320,
          fuelPct: 88,
        },
      ],
    );

    assert.ok(pick);
    assert.equal(pick.vehicle.vehicleCode, 'AMB-01');
  });
});
