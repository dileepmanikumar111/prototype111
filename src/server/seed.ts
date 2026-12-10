import { count } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  agentLogs,
  agents,
  deliveries,
  emergencies,
  emergencyRequests,
  inventory,
  notifications,
  routes,
  vehicles,
  warehouses,
} from '../db/schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runInitialSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

async function runInitialSeed(): Promise<void> {
  const existingAgents = await db.select({ total: count() }).from(agents);
  if ((existingAgents[0]?.total ?? 0) > 0) {
    return;
  }
  await populateBaselineData();
}

export async function resetToBaseline(): Promise<void> {
  await db.delete(deliveries);
  await db.delete(emergencyRequests);
  await db.delete(routes);
  await db.delete(vehicles);
  await db.delete(inventory);
  await db.delete(warehouses);
  await db.delete(emergencies);
  await db.delete(agentLogs);
  await db.delete(notifications);
  await db.delete(agents);
  await populateBaselineData();
}

async function populateBaselineData(): Promise<void> {
  const now = new Date();

  await db.insert(agents).values([
    {
      agentKey: 'disaster_monitor',
      name: 'Disaster Monitoring Agent',
      role: 'Weather telemetry, flood-zone mapping & severity alerts',
      status: 'Active',
      assignedTask: 'Monitoring Adyar & Cooum river basins and coastal wind cells',
      latestDecision: 'Elevated Velachery Lowland Basin to High flood watch (68mm/3h simulated precipitation)',
      lastMessageTo: 'Emergency Request Prioritization Agent',
      decisionsCount: 14,
      lastExecutedAt: now,
    },
    {
      agentKey: 'resource_manager',
      name: 'Resource Management Agent',
      role: 'Warehouse inventory tracking, shortage prediction & stock matching',
      status: 'Active',
      assignedTask: 'Auditing drinking water, trauma kits & food rations across 4 depots',
      latestDecision: 'Flagged Ennore Coastal Depot medical kits below safety buffer (85 / 120 units)',
      lastMessageTo: 'Logistics Coordination Agent',
      decisionsCount: 19,
      lastExecutedAt: now,
    },
    {
      agentKey: 'route_optimizer',
      name: 'Route Optimization Agent',
      role: 'Road hazard scanning, flood avoidance & safe corridor scoring',
      status: 'Active',
      assignedTask: 'Evaluating arterial highways vs. waterlogged lowland crossings',
      latestDecision: 'Blocked Velachery Main Rd underpass; rerouted south corridor via OMR elevated bypass (Safety 91/100)',
      lastMessageTo: 'Vehicle Tracking Agent',
      decisionsCount: 16,
      lastExecutedAt: now,
    },
    {
      agentKey: 'vehicle_tracker',
      name: 'Vehicle Tracking Agent',
      role: 'Fleet telemetry, availability dispatch & payload capacity checks',
      status: 'Active',
      assignedTask: 'Tracking 7 emergency vehicles (simulated GPS telemetry)',
      latestDecision: 'Confirmed 5 units ready for immediate dispatch; 2 units actively executing relief runs',
      lastMessageTo: 'Logistics Coordination Agent',
      decisionsCount: 22,
      lastExecutedAt: now,
    },
    {
      agentKey: 'request_prioritizer',
      name: 'Emergency Request Prioritization Agent',
      role: 'Life-safety triage, urgency scoring & supply bundle extraction',
      status: 'Active',
      assignedTask: 'Scoring incoming shelter & clinic distress requests',
      latestDecision: 'Ranked Mudichur Maternity Clinic (Score 94) ahead of standard supply top-ups',
      lastMessageTo: 'Resource Management Agent',
      decisionsCount: 11,
      lastExecutedAt: now,
    },
    {
      agentKey: 'logistics_coordinator',
      name: 'Logistics Coordination Agent',
      role: 'Swarm orchestration, end-to-end assignment & disruption failover',
      status: 'Coordinating',
      assignedTask: 'Synchronizing warehouses, fleet capacity, and safe delivery corridors',
      latestDecision: 'Dispatched DEL-2041 from Guindy Medical Hub to Mudichur Shelter via Amb-01',
      lastMessageTo: 'AI Decision and Reporting Agent',
      decisionsCount: 25,
      lastExecutedAt: now,
    },
    {
      agentKey: 'decision_reporter',
      name: 'AI Decision and Reporting Agent',
      role: 'Explainable audit trails, situation summaries & executive advisories',
      status: 'Active',
      assignedTask: 'Synthesizing swarm telemetry into explainable command briefings',
      latestDecision: 'Published Coromandel Monsoon Readiness Brief — 92% critical demand covered',
      lastMessageTo: 'Command Center',
      decisionsCount: 9,
      lastExecutedAt: now,
    },
  ]);

  const insertedWarehouses = await db
    .insert(warehouses)
    .values([
      {
        code: 'WH-GUI-01',
        name: 'Guindy Central Relief Hub',
        region: 'Central Chennai',
        latitude: 13.0067,
        longitude: 80.2206,
        status: 'Operational',
        capacityPct: 84,
        contactName: 'Cmdr. Kavitha Rao',
      },
      {
        code: 'WH-TAM-02',
        name: 'Tambaram Southern Logistics Depot',
        region: 'South Corridor',
        latitude: 12.9249,
        longitude: 80.1000,
        status: 'Operational',
        capacityPct: 79,
        contactName: 'R. Subramanian',
      },
      {
        code: 'WH-AMB-03',
        name: 'Ambattur High-Ground Reserve',
        region: 'West Industrial Zone',
        latitude: 13.1143,
        longitude: 80.1548,
        status: 'Operational',
        capacityPct: 91,
        contactName: 'Dr. Meenakshi Iyer',
      },
      {
        code: 'WH-ENN-04',
        name: 'Ennore Coastal Staging Depot',
        region: 'North Coast',
        latitude: 13.2146,
        longitude: 80.3203,
        status: 'Low Stock',
        capacityPct: 48,
        contactName: 'S. Karthikeyan',
      },
    ])
    .returning();

  const [whGuindy, whTambaram, whAmbattur, whEnnore] = insertedWarehouses;

  await db.insert(inventory).values([
    // Guindy
    { warehouseId: whGuindy.id, itemType: 'food', itemName: 'Ready-to-Eat Ration Packs', unit: 'packs', quantity: 1450, minThreshold: 300 },
    { warehouseId: whGuindy.id, itemType: 'water', itemName: 'Purified Drinking Water (20L)', unit: 'cans', quantity: 1800, minThreshold: 400 },
    { warehouseId: whGuindy.id, itemType: 'medicine', itemName: 'Trauma & Antibiotic Kits', unit: 'kits', quantity: 620, minThreshold: 150 },
    { warehouseId: whGuindy.id, itemType: 'blankets', itemName: 'Thermal Emergency Blankets', unit: 'units', quantity: 940, minThreshold: 200 },
    { warehouseId: whGuindy.id, itemType: 'equipment', itemName: 'Portable Pumps & Life Jackets', unit: 'sets', quantity: 185, minThreshold: 50 },
    // Tambaram
    { warehouseId: whTambaram.id, itemType: 'food', itemName: 'Ready-to-Eat Ration Packs', unit: 'packs', quantity: 1120, minThreshold: 250 },
    { warehouseId: whTambaram.id, itemType: 'water', itemName: 'Purified Drinking Water (20L)', unit: 'cans', quantity: 1350, minThreshold: 350 },
    { warehouseId: whTambaram.id, itemType: 'medicine', itemName: 'Trauma & Antibiotic Kits', unit: 'kits', quantity: 310, minThreshold: 120 },
    { warehouseId: whTambaram.id, itemType: 'blankets', itemName: 'Thermal Emergency Blankets', unit: 'units', quantity: 780, minThreshold: 180 },
    { warehouseId: whTambaram.id, itemType: 'equipment', itemName: 'Portable Pumps & Life Jackets', unit: 'sets', quantity: 140, minThreshold: 45 },
    // Ambattur (Highest water inventory)
    { warehouseId: whAmbattur.id, itemType: 'food', itemName: 'Ready-to-Eat Ration Packs', unit: 'packs', quantity: 1920, minThreshold: 350 },
    { warehouseId: whAmbattur.id, itemType: 'water', itemName: 'Purified Drinking Water (20L)', unit: 'cans', quantity: 2650, minThreshold: 500 },
    { warehouseId: whAmbattur.id, itemType: 'medicine', itemName: 'Trauma & Antibiotic Kits', unit: 'kits', quantity: 540, minThreshold: 150 },
    { warehouseId: whAmbattur.id, itemType: 'blankets', itemName: 'Thermal Emergency Blankets', unit: 'units', quantity: 1240, minThreshold: 250 },
    { warehouseId: whAmbattur.id, itemType: 'equipment', itemName: 'Portable Pumps & Life Jackets', unit: 'sets', quantity: 220, minThreshold: 60 },
    // Ennore (Low stock warnings)
    { warehouseId: whEnnore.id, itemType: 'food', itemName: 'Ready-to-Eat Ration Packs', unit: 'packs', quantity: 240, minThreshold: 300 },
    { warehouseId: whEnnore.id, itemType: 'water', itemName: 'Purified Drinking Water (20L)', unit: 'cans', quantity: 310, minThreshold: 350 },
    { warehouseId: whEnnore.id, itemType: 'medicine', itemName: 'Trauma & Antibiotic Kits', unit: 'kits', quantity: 85, minThreshold: 120 },
    { warehouseId: whEnnore.id, itemType: 'blankets', itemName: 'Thermal Emergency Blankets', unit: 'units', quantity: 390, minThreshold: 200 },
    { warehouseId: whEnnore.id, itemType: 'equipment', itemName: 'Portable Pumps & Life Jackets', unit: 'sets', quantity: 62, minThreshold: 50 },
  ]);

  const insertedEmergencies = await db
    .insert(emergencies)
    .values([
      {
        code: 'EMG-2026-01',
        title: 'Velachery Basin Flash Inundation',
        disasterType: 'Flood',
        locationName: 'Velachery & Pallikaranai Marsh',
        latitude: 12.9791,
        longitude: 80.2185,
        radiusKm: 3.2,
        severity: 'Critical',
        status: 'Active',
        affectedPopulation: 14800,
        rainfallMm: 112.4,
        windKmh: 46,
        waterLevelM: 1.85,
        dataSource: 'simulated',
        description: 'Rapid storm-drain backflow isolating ground-floor residential blocks and two community clinics.',
      },
      {
        code: 'EMG-2026-02',
        title: 'Mudichur Riverbank Overflow',
        disasterType: 'Flood',
        locationName: 'Mudichur & West Tambaram',
        latitude: 12.9114,
        longitude: 80.0689,
        radiusKm: 2.8,
        severity: 'High',
        status: 'Active',
        affectedPopulation: 8600,
        rainfallMm: 88.0,
        windKmh: 38,
        waterLevelM: 1.42,
        dataSource: 'simulated',
        description: 'Adyar tributary overflow restricting low-lying bridge crossings; shelter capacity at 82%.',
      },
      {
        code: 'EMG-2026-03',
        title: 'Ennore Coastal Storm Surge Advisory',
        disasterType: 'Cyclone',
        locationName: 'Ennore & Thiruvottiyur Coast',
        latitude: 13.2082,
        longitude: 80.3121,
        radiusKm: 3.8,
        severity: 'Moderate',
        status: 'Active',
        affectedPopulation: 6200,
        rainfallMm: 54.5,
        windKmh: 68,
        waterLevelM: 0.95,
        dataSource: 'simulated',
        description: 'High coastal gusts and tidal surge impacting fishing hamlets and shoreline approach roads.',
      },
    ])
    .returning();

  const [emgVelachery, emgMudichur, emgEnnore] = insertedEmergencies;

  const insertedVehicles = await db
    .insert(vehicles)
    .values([
      {
        vehicleCode: 'AMB-01',
        name: 'Rapid Trauma Ambulance Alpha',
        vehicleType: 'Ambulance',
        warehouseId: whGuindy.id,
        currentLat: 12.9612,
        currentLng: 80.1720,
        status: 'In Transit',
        capacityUnits: 320,
        fuelPct: 86,
        trackingMode: 'simulated-telemetry',
      },
      {
        vehicleCode: 'TRK-04',
        name: 'Heavy Relief Convoy Truck 04',
        vehicleType: 'Relief Truck',
        warehouseId: whGuindy.id,
        currentLat: 13.0055,
        currentLng: 80.2215,
        status: 'Available',
        capacityUnits: 1200,
        fuelPct: 94,
        trackingMode: 'simulated-telemetry',
      },
      {
        vehicleCode: 'BOT-02',
        name: 'Amphibious Rescue Boat Bravo',
        vehicleType: 'Rescue Boat',
        warehouseId: whTambaram.id,
        currentLat: 12.9260,
        currentLng: 80.1020,
        status: 'Available',
        capacityUnits: 450,
        fuelPct: 91,
        trackingMode: 'simulated-telemetry',
      },
      {
        vehicleCode: 'TRK-07',
        name: 'High-Clearance Supply Truck 07',
        vehicleType: 'Relief Truck',
        warehouseId: whAmbattur.id,
        currentLat: 13.1120,
        currentLng: 80.1560,
        status: 'Available',
        capacityUnits: 1500,
        fuelPct: 97,
        trackingMode: 'simulated-telemetry',
      },
      {
        vehicleCode: 'VAN-03',
        name: 'Cold-Chain Medical Van 03',
        vehicleType: 'Supply Van',
        warehouseId: whAmbattur.id,
        currentLat: 13.1480,
        currentLng: 80.2420,
        status: 'In Transit',
        capacityUnits: 600,
        fuelPct: 78,
        trackingMode: 'simulated-telemetry',
      },
      {
        vehicleCode: 'UTL-09',
        name: 'All-Terrain Rescue 4x4 Unit 09',
        vehicleType: 'Utility 4x4',
        warehouseId: whTambaram.id,
        currentLat: 12.9310,
        currentLng: 80.1180,
        status: 'Available',
        capacityUnits: 520,
        fuelPct: 89,
        trackingMode: 'simulated-telemetry',
      },
      {
        vehicleCode: 'AMB-05',
        name: 'Coastal Emergency Ambulance 05',
        vehicleType: 'Ambulance',
        warehouseId: whEnnore.id,
        currentLat: 13.2130,
        currentLng: 80.3180,
        status: 'Available',
        capacityUnits: 300,
        fuelPct: 82,
        trackingMode: 'simulated-telemetry',
      },
    ])
    .returning();

  const [vehAmb01, , , , vehVan03] = insertedVehicles;

  const insertedRoutes = await db
    .insert(routes)
    .values([
      {
        routeCode: 'RTE-GUI-MUD-01',
        originName: 'Guindy Central Relief Hub',
        destinationName: 'Mudichur Maternity & Relief Shelter',
        waypointsJson: [
          [13.0067, 80.2206],
          [12.9890, 80.1860],
          [12.9520, 80.1410],
          [12.9255, 80.1040],
          [12.9114, 80.0689],
        ],
        distanceKm: 21.4,
        estimatedMinutes: 34,
        safetyScore: 91,
        isBlocked: false,
        hazardNotes: 'GST Road elevated corridor clear; avoiding flooded Tambaram subway.',
        alternativeUsed: true,
      },
      {
        routeCode: 'RTE-AMB-ENN-02',
        originName: 'Ambattur High-Ground Reserve',
        destinationName: 'Ennore Coastal Relief Camp',
        waypointsJson: [
          [13.1143, 80.1548],
          [13.1490, 80.2120],
          [13.1785, 80.2680],
          [13.2082, 80.3121],
        ],
        distanceKm: 24.8,
        estimatedMinutes: 39,
        safetyScore: 86,
        isBlocked: false,
        hazardNotes: 'Outer Ring bypass stable; moderate crosswinds near Ennore Creek.',
        alternativeUsed: false,
      },
      {
        routeCode: 'RTE-GUI-VEL-03',
        originName: 'Guindy Central Relief Hub',
        destinationName: 'Velachery Relief Shelter Sector B',
        waypointsJson: [
          [13.0067, 80.2206],
          [12.9942, 80.2360],
          [12.9860, 80.2320],
          [12.9791, 80.2185],
        ],
        distanceKm: 6.9,
        estimatedMinutes: 19,
        safetyScore: 79,
        isBlocked: false,
        hazardNotes: 'Direct Velachery Main Rd submerged; rerouted via Taramani Link high ground.',
        alternativeUsed: true,
      },
    ])
    .returning();

  const [rteMudichur, rteEnnore, rteVelachery] = insertedRoutes;

  const insertedRequests = await db
    .insert(emergencyRequests)
    .values([
      {
        requestCode: 'REQ-8801',
        emergencyId: emgMudichur.id,
        requesterName: 'Dr. Anand Kumar (Mudichur Shelter)',
        locationName: 'Mudichur Maternity & Relief Shelter',
        latitude: 12.9114,
        longitude: 80.0689,
        description: '42 evacuees including 9 infants require clean drinking water, trauma/antibiotic kits, and dry rations.',
        requiredSupplies: { food: 120, water: 150, medicine: 60, blankets: 50, equipment: 10 },
        urgency: 'Critical',
        priorityScore: 94,
        status: 'In Transit',
        aiReasoning: 'Life-safety medical priority (infants & clinic power loss); matched with Guindy Medical Hub and Rapid Trauma Ambulance Alpha.',
      },
      {
        requestCode: 'REQ-8802',
        emergencyId: emgEnnore.id,
        requesterName: 'P. Selvam (Ennore Ward Officer)',
        locationName: 'Ennore Coastal Relief Camp',
        latitude: 13.2082,
        longitude: 80.3121,
        description: 'Coastal cyclone shelter requires blankets, drinking water replenishment, and portable rescue gear.',
        requiredSupplies: { food: 180, water: 240, medicine: 40, blankets: 140, equipment: 25 },
        urgency: 'High',
        priorityScore: 81,
        status: 'In Transit',
        aiReasoning: 'Local Ennore depot flagged low-stock; Logistics Coordinator sourced full bundle from Ambattur High-Ground Reserve.',
      },
      {
        requestCode: 'REQ-8803',
        emergencyId: emgVelachery.id,
        requesterName: 'Lakshmi Narayanan (Velachery School Shelter)',
        locationName: 'Velachery Government High School Camp',
        latitude: 12.9791,
        longitude: 80.2185,
        description: '260 flood-displaced residents stranded on upper floor; immediate need for drinking water, food packs, and rescue boats.',
        requiredSupplies: { food: 260, water: 300, medicine: 55, blankets: 120, equipment: 30 },
        urgency: 'Critical',
        priorityScore: 91,
        status: 'Pending',
        aiReasoning: 'Awaiting swarm dispatch confirmation; high stranded headcount inside active flash-flood polygon.',
      },
      {
        requestCode: 'REQ-8804',
        emergencyId: emgVelachery.id,
        requesterName: 'St. Thomas Community Clinic',
        locationName: 'Pallikaranai East Relief Post',
        latitude: 12.9435,
        longitude: 80.2078,
        description: 'Completed morning replenishment of oral rehydration salts, water cans, and solar lanterns.',
        requiredSupplies: { food: 90, water: 120, medicine: 45, blankets: 40, equipment: 12 },
        urgency: 'High',
        priorityScore: 78,
        status: 'Delivered',
        aiReasoning: 'Delivered ahead of peak storm-drain surge via OMR elevated corridor.',
      },
    ])
    .returning();

  const [reqMudichur, reqEnnore, , reqDelivered] = insertedRequests;

  await db.insert(deliveries).values([
    {
      deliveryCode: 'DEL-2041',
      requestId: reqMudichur.id,
      warehouseId: whGuindy.id,
      vehicleId: vehAmb01.id,
      routeId: rteMudichur.id,
      allocatedSupplies: { food: 120, water: 150, medicine: 60, blankets: 50, equipment: 10 },
      status: 'In Transit',
      progressPct: 68,
      etaMinutes: 11,
      decisionSummary: 'Prioritized life-safety medical bundle from Guindy Hub via elevated GST corridor (Safety 91/100), bypassing submerged Tambaram underpass.',
      decisionSteps: [
        { step: 1, agent: 'Emergency Request Prioritization Agent', action: 'Triaged Critical (94/100)', detail: 'Maternity clinic with infants flagged for immediate medical dispatch.', timestamp: now.toISOString() },
        { step: 2, agent: 'Resource Management Agent', action: 'Selected Guindy Central Hub', detail: 'Verified 620 trauma kits & 1,800 water cans in stock without breaching reserve threshold.', timestamp: now.toISOString() },
        { step: 3, agent: 'Route Optimization Agent', action: 'Selected Safe Elevated Corridor', detail: 'Avoided Tambaram subway flooding (+3.2 km detour, +28 safety points).', timestamp: now.toISOString() },
        { step: 4, agent: 'Vehicle Tracking Agent', action: 'Assigned AMB-01', detail: 'Rapid Trauma Ambulance Alpha had 86% fuel and immediate proximity.', timestamp: now.toISOString() },
      ],
    },
    {
      deliveryCode: 'DEL-2042',
      requestId: reqEnnore.id,
      warehouseId: whAmbattur.id,
      vehicleId: vehVan03.id,
      routeId: rteEnnore.id,
      allocatedSupplies: { food: 180, water: 240, medicine: 40, blankets: 140, equipment: 25 },
      status: 'In Transit',
      progressPct: 54,
      etaMinutes: 18,
      decisionSummary: 'Bypassed low-stock Ennore Depot and sourced from Ambattur Reserve (2,650 water cans) via Outer Ring bypass.',
      decisionSteps: [
        { step: 1, agent: 'Resource Management Agent', action: 'Shortage Prevention', detail: 'Ennore Depot below medical threshold; redirected fulfillment to Ambattur High-Ground Reserve.', timestamp: now.toISOString() },
        { step: 2, agent: 'Route Optimization Agent', action: 'Outer Ring Safe Route', detail: 'Scored 86/100 avoiding coastal wind-debris lanes.', timestamp: now.toISOString() },
        { step: 3, agent: 'Logistics Coordination Agent', action: 'Assigned VAN-03', detail: 'Cold-Chain Medical Van 03 dispatched with full 625-unit bundle.', timestamp: now.toISOString() },
      ],
    },
    {
      deliveryCode: 'DEL-2039',
      requestId: reqDelivered.id,
      warehouseId: whGuindy.id,
      vehicleId: null,
      routeId: rteVelachery.id,
      allocatedSupplies: { food: 90, water: 120, medicine: 45, blankets: 40, equipment: 12 },
      status: 'Delivered',
      progressPct: 100,
      etaMinutes: 0,
      decisionSummary: 'Delivered cleanly before water levels peaked in Pallikaranai Marsh.',
      decisionSteps: [
        { step: 1, agent: 'Logistics Coordination Agent', action: 'Delivery Verified', detail: 'All 307 supply units signed off by St. Thomas Community Clinic.', timestamp: now.toISOString() },
      ],
    },
  ]);

  await db.insert(agentLogs).values([
    {
      agentKey: 'disaster_monitor',
      targetAgentKey: 'request_prioritizer',
      eventType: 'ALERT_RAISED',
      summary: 'Velachery Basin rainfall exceeded 110mm threshold; severity escalated to Critical.',
      reasoning: 'Water gauge depth reached 1.85m across Pallikaranai drainage basin, cutting off standard residential access.',
      payload: { emergencyCode: 'EMG-2026-01', severity: 'Critical', waterLevelM: 1.85 },
    },
    {
      agentKey: 'request_prioritizer',
      targetAgentKey: 'resource_manager',
      eventType: 'PRIORITY_SCORED',
      summary: 'Scored REQ-8801 (Mudichur Maternity Shelter) at 94/100 Critical priority.',
      reasoning: 'Infants and medical supply depletion represent immediate life-safety exposure.',
      payload: { requestCode: 'REQ-8801', priorityScore: 94 },
    },
    {
      agentKey: 'resource_manager',
      targetAgentKey: 'logistics_coordinator',
      eventType: 'SHORTAGE_WARNING',
      summary: 'Ennore Coastal Depot dropped below safety stock for food, water, and trauma kits.',
      reasoning: 'Prevented stockout by nominating Ambattur High-Ground Reserve (2,650 water cans) for northern coastal relief.',
      payload: { warehouseCode: 'WH-ENN-04', recommendedBackup: 'WH-AMB-03' },
    },
    {
      agentKey: 'route_optimizer',
      targetAgentKey: 'vehicle_tracker',
      eventType: 'ROUTE_SECURED',
      summary: 'Calculated safe elevated corridor RTE-GUI-MUD-01 (Safety 91/100, 21.4 km).',
      reasoning: 'Prioritized vehicle safety over shortest path by routing around flooded Tambaram rail underpass.',
      payload: { routeCode: 'RTE-GUI-MUD-01', safetyScore: 91 },
    },
    {
      agentKey: 'logistics_coordinator',
      targetAgentKey: 'decision_reporter',
      eventType: 'DISPATCH_COMMITTED',
      summary: 'Committed DEL-2041 (AMB-01) and DEL-2042 (VAN-03) with real-time ETA monitoring.',
      reasoning: 'Matched vehicle payload capacity and hub inventory without depleting emergency reserve minimums.',
      payload: { deliveries: ['DEL-2041', 'DEL-2042'] },
    },
  ]);

  await db.insert(notifications).values([
    {
      severity: 'Critical',
      title: 'Flash Flood Escalation — Velachery Basin',
      message: 'Water level reached 1.85m (simulated gauge). REQ-8803 (260 evacuees) awaits autonomous dispatch.',
      sourceAgent: 'Disaster Monitoring Agent',
      isRead: false,
    },
    {
      severity: 'Warning',
      title: 'Low-Stock Threshold Breached — Ennore Depot',
      message: 'Medical kits (85/120), Food (240/300), and Water (310/350) are below safe reserve limits.',
      sourceAgent: 'Resource Management Agent',
      isRead: false,
    },
    {
      severity: 'Info',
      title: 'Safe Corridor Reroute Active',
      message: 'Route Optimizer diverted southern convoys onto GST elevated bypass (Safety Score 91/100).',
      sourceAgent: 'Route Optimization Agent',
      isRead: false,
    },
    {
      severity: 'Success',
      title: 'Delivery DEL-2039 Completed',
      message: 'Pallikaranai East Relief Post received 307 medical and hydration units ahead of surge.',
      sourceAgent: 'Logistics Coordination Agent',
      isRead: true,
    },
  ]);
}
