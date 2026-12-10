import { desc, eq, sql } from 'drizzle-orm';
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
  type DecisionStep,
  type SupplyBundle,
} from '../db/schema.ts';
import {
  classifyDisasterSeverity,
  computeSafeRoute,
  haversineKm,
  interpolateWaypoint,
  scoreEmergencyRequest,
  selectOptimalVehicle,
  selectOptimalWarehouse,
  totalSupplyUnits,
} from './swarmMath.ts';
import type { OperationalSnapshot } from './gemini.ts';

export type SwarmEventBroadcaster = (event: {
  type: string;
  payload: Record<string, unknown>;
  timestamp: string;
}) => void;

async function recordAgentActivity(
  broadcaster: SwarmEventBroadcaster,
  input: {
    agentKey: string;
    targetAgentKey: string;
    targetLabel: string;
    eventType: string;
    status: string;
    assignedTask: string;
    decision: string;
    reasoning: string;
    payload?: Record<string, unknown>;
  },
) {
  const now = new Date();
  await db
    .update(agents)
    .set({
      status: input.status,
      assignedTask: input.assignedTask,
      latestDecision: input.decision,
      lastMessageTo: input.targetLabel,
      decisionsCount: sql`${agents.decisionsCount} + 1`,
      lastExecutedAt: now,
    })
    .where(eq(agents.agentKey, input.agentKey));

  const [logRow] = await db
    .insert(agentLogs)
    .values({
      agentKey: input.agentKey,
      targetAgentKey: input.targetAgentKey,
      eventType: input.eventType,
      summary: input.decision,
      reasoning: input.reasoning,
      payload: input.payload ?? {},
    })
    .returning();

  broadcaster({
    type: 'agent:activity',
    payload: {
      agentKey: input.agentKey,
      targetAgentKey: input.targetAgentKey,
      eventType: input.eventType,
      summary: input.decision,
      logId: logRow?.id,
    },
    timestamp: now.toISOString(),
  });
}

export async function getFullDashboardState() {
  const [
    allEmergencies,
    allRequests,
    allWarehouses,
    allInventory,
    allVehicles,
    allRoutes,
    allDeliveries,
    allAgents,
    recentLogs,
    recentNotifications,
  ] = await Promise.all([
    db.select().from(emergencies).orderBy(desc(emergencies.createdAt)),
    db.select().from(emergencyRequests).orderBy(desc(emergencyRequests.priorityScore), desc(emergencyRequests.createdAt)),
    db.select().from(warehouses).orderBy(warehouses.id),
    db.select().from(inventory).orderBy(inventory.warehouseId, inventory.itemType),
    db.select().from(vehicles).orderBy(vehicles.id),
    db.select().from(routes).orderBy(desc(routes.createdAt)),
    db.select().from(deliveries).orderBy(desc(deliveries.createdAt)),
    db.select().from(agents).orderBy(agents.id),
    db.select().from(agentLogs).orderBy(desc(agentLogs.createdAt)).limit(40),
    db.select().from(notifications).orderBy(desc(notifications.createdAt)).limit(25),
  ]);

  const inventoryByWarehouse = new Map<number, typeof allInventory>();
  for (const item of allInventory) {
    const list = inventoryByWarehouse.get(item.warehouseId) ?? [];
    list.push(item);
    inventoryByWarehouse.set(item.warehouseId, list);
  }

  const warehousesWithInventory = allWarehouses.map((w) => {
    const items = inventoryByWarehouse.get(w.id) ?? [];
    const lowStockCount = items.filter((i) => i.quantity <= i.minThreshold).length;
    return {
      ...w,
      items,
      lowStockCount,
    };
  });

  const activeEmergencies = allEmergencies.filter((e) => e.status === 'Active');
  const pendingRequests = allRequests.filter((r) => r.status === 'Pending' || r.status === 'Approved');
  const completedDeliveries = allDeliveries.filter((d) => d.status === 'Delivered');
  const availableVehicles = allVehicles.filter((v) => v.status === 'Available');
  const totalStockUnits = allInventory.reduce((sum, i) => sum + i.quantity, 0);
  const lowStockItems = allInventory.filter((i) => i.quantity <= i.minThreshold);

  return {
    summary: {
      activeEmergencies: activeEmergencies.length,
      affectedLocations: activeEmergencies.length,
      affectedPopulation: activeEmergencies.reduce((sum, e) => sum + e.affectedPopulation, 0),
      availableVehicles: availableVehicles.length,
      totalVehicles: allVehicles.length,
      pendingRequests: pendingRequests.length,
      completedDeliveries: completedDeliveries.length,
      activeDeliveries: allDeliveries.filter((d) => d.status === 'In Transit' || d.status === 'Rerouted').length,
      totalInventoryUnits: totalStockUnits,
      lowStockWarnings: lowStockItems.length,
      criticalAlerts: activeEmergencies.filter((e) => e.severity === 'Critical').length,
    },
    emergencies: allEmergencies,
    requests: allRequests,
    warehouses: warehousesWithInventory,
    inventory: allInventory,
    vehicles: allVehicles,
    routes: allRoutes,
    deliveries: allDeliveries,
    agents: allAgents,
    agentLogs: recentLogs,
    notifications: recentNotifications,
  };
}

export async function buildOperationalSnapshot(): Promise<OperationalSnapshot> {
  const state = await getFullDashboardState();
  return {
    emergencies: state.emergencies.map((e) => ({
      code: e.code,
      title: e.title,
      disasterType: e.disasterType,
      locationName: e.locationName,
      severity: e.severity,
      status: e.status,
      affectedPopulation: e.affectedPopulation,
      waterLevelM: e.waterLevelM,
      rainfallMm: e.rainfallMm,
    })),
    requests: state.requests.map((r) => ({
      requestCode: r.requestCode,
      locationName: r.locationName,
      urgency: r.urgency,
      priorityScore: r.priorityScore,
      status: r.status,
      description: r.description,
      requiredSupplies: r.requiredSupplies as unknown as Record<string, number>,
      aiReasoning: r.aiReasoning,
    })),
    warehouses: state.warehouses.map((w) => ({
      code: w.code,
      name: w.name,
      region: w.region,
      status: w.status,
      items: w.items.map((i) => ({
        itemType: i.itemType,
        quantity: i.quantity,
        minThreshold: i.minThreshold,
        unit: i.unit,
      })),
    })),
    vehicles: state.vehicles.map((v) => ({
      vehicleCode: v.vehicleCode,
      name: v.name,
      vehicleType: v.vehicleType,
      status: v.status,
      capacityUnits: v.capacityUnits,
      fuelPct: v.fuelPct,
    })),
    deliveries: state.deliveries.map((d) => ({
      deliveryCode: d.deliveryCode,
      status: d.status,
      progressPct: d.progressPct,
      etaMinutes: d.etaMinutes,
      decisionSummary: d.decisionSummary,
    })),
    routes: state.routes.map((r) => ({
      routeCode: r.routeCode,
      originName: r.originName,
      destinationName: r.destinationName,
      distanceKm: r.distanceKm,
      safetyScore: r.safetyScore,
      isBlocked: r.isBlocked,
      hazardNotes: r.hazardNotes,
    })),
  };
}

export async function runAutonomousDispatchForRequest(
  requestId: number,
  broadcaster: SwarmEventBroadcaster,
) {
  const [reqRow] = await db
    .select()
    .from(emergencyRequests)
    .where(eq(emergencyRequests.id, requestId));

  if (!reqRow) {
    throw new Error('Emergency request not found.');
  }

  const nowIso = () => new Date().toISOString();
  const steps: DecisionStep[] = [];

  const allEmergencies = await db.select().from(emergencies);
  const nearestEmg = allEmergencies
    .filter((e) => e.status === 'Active')
    .sort(
      (a, b) =>
        haversineKm(a, reqRow) - haversineKm(b, reqRow),
    )[0];

  // Step 1: Prioritization Agent
  const scored = scoreEmergencyRequest({
    urgency: reqRow.urgency,
    description: reqRow.description,
    requiredSupplies: reqRow.requiredSupplies,
    nearestHazardSeverity: nearestEmg?.severity,
  });

  await db
    .update(emergencyRequests)
    .set({
      urgency: scored.computedUrgency,
      priorityScore: scored.priorityScore,
      status: 'Approved',
      aiReasoning: scored.reasoning,
      updatedAt: new Date(),
    })
    .where(eq(emergencyRequests.id, reqRow.id));

  steps.push({
    step: 1,
    agent: 'Emergency Request Prioritization Agent',
    action: `Scored ${scored.priorityScore}/100 (${scored.computedUrgency})`,
    detail: scored.reasoning,
    timestamp: nowIso(),
  });

  await recordAgentActivity(broadcaster, {
    agentKey: 'request_prioritizer',
    targetAgentKey: 'resource_manager',
    targetLabel: 'Resource Management Agent',
    eventType: 'REQUEST_PRIORITIZED',
    status: 'Active',
    assignedTask: `Triaging ${reqRow.requestCode} (${reqRow.locationName})`,
    decision: `Classified ${reqRow.requestCode} as ${scored.computedUrgency} (Priority ${scored.priorityScore}/100)`,
    reasoning: scored.reasoning,
    payload: { requestCode: reqRow.requestCode, priorityScore: scored.priorityScore },
  });

  // Step 2: Resource Management Agent
  const [allWh, allInv] = await Promise.all([
    db.select().from(warehouses),
    db.select().from(inventory),
  ]);

  const whCandidates = allWh.map((w) => ({
    ...w,
    inventory: allInv.filter((i) => i.warehouseId === w.id),
  }));

  const whSelection = selectOptimalWarehouse(
    { latitude: reqRow.latitude, longitude: reqRow.longitude },
    reqRow.requiredSupplies,
    whCandidates,
  );

  if (!whSelection) {
    throw new Error('No operational warehouse available to fulfill this request.');
  }

  // Deduct allocated supplies cleanly without going negative
  const allocated: SupplyBundle = { food: 0, water: 0, medicine: 0, blankets: 0, equipment: 0 };
  const supplyKeys: Array<keyof SupplyBundle> = ['food', 'water', 'medicine', 'blankets', 'equipment'];
  let lowStockTriggered = false;

  for (const key of supplyKeys) {
    const need = Math.max(0, reqRow.requiredSupplies[key] || 0);
    if (need === 0) continue;
    const item = whSelection.warehouse.inventory.find((i) => i.itemType === key);
    if (!item) continue;
    const take = Math.min(item.quantity, need);
    allocated[key] = take;
    const remaining = item.quantity - take;
    if (remaining <= item.minThreshold) {
      lowStockTriggered = true;
    }
    await db
      .update(inventory)
      .set({ quantity: remaining, updatedAt: new Date() })
      .where(eq(inventory.id, item.id));
  }

  if (lowStockTriggered) {
    await db
      .update(warehouses)
      .set({ status: 'Low Stock' })
      .where(eq(warehouses.id, whSelection.warehouse.id));
  }

  steps.push({
    step: 2,
    agent: 'Resource Management Agent',
    action: `Matched ${whSelection.warehouse.code} (${whSelection.distanceKm} km)`,
    detail: whSelection.reasoning,
    timestamp: nowIso(),
  });

  await recordAgentActivity(broadcaster, {
    agentKey: 'resource_manager',
    targetAgentKey: 'route_optimizer',
    targetLabel: 'Route Optimization Agent',
    eventType: 'SUPPLIES_RESERVED',
    status: 'Active',
    assignedTask: `Allocating relief bundle for ${reqRow.requestCode}`,
    decision: `Reserved ${totalSupplyUnits(allocated)} units at ${whSelection.warehouse.name} (${whSelection.warehouse.code})`,
    reasoning: whSelection.reasoning,
    payload: { warehouseCode: whSelection.warehouse.code, allocated },
  });

  // Step 3: Route Optimization Agent
  const routePlan = computeSafeRoute(
    { latitude: whSelection.warehouse.latitude, longitude: whSelection.warehouse.longitude },
    { latitude: reqRow.latitude, longitude: reqRow.longitude },
    allEmergencies,
  );

  const routeCode = `RTE-${whSelection.warehouse.code.slice(3, 6)}-${Date.now().toString().slice(-4)}`;
  const [insertedRoute] = await db
    .insert(routes)
    .values({
      routeCode,
      originName: whSelection.warehouse.name,
      destinationName: reqRow.locationName,
      waypointsJson: routePlan.waypoints,
      distanceKm: routePlan.distanceKm,
      estimatedMinutes: routePlan.estimatedMinutes,
      safetyScore: routePlan.safetyScore,
      isBlocked: false,
      hazardNotes: routePlan.hazardNotes,
      alternativeUsed: routePlan.alternativeUsed,
    })
    .returning();

  steps.push({
    step: 3,
    agent: 'Route Optimization Agent',
    action: `Safe Route ${routeCode} (Safety ${routePlan.safetyScore}/100)`,
    detail: `${routePlan.distanceKm} km · ETA ${routePlan.estimatedMinutes} min. ${routePlan.hazardNotes}`,
    timestamp: nowIso(),
  });

  await recordAgentActivity(broadcaster, {
    agentKey: 'route_optimizer',
    targetAgentKey: 'vehicle_tracker',
    targetLabel: 'Vehicle Tracking Agent',
    eventType: 'SAFE_ROUTE_COMPUTED',
    status: 'Active',
    assignedTask: `Securing corridor from ${whSelection.warehouse.code} to ${reqRow.locationName}`,
    decision: `Plotted ${routeCode} (${routePlan.distanceKm} km, Safety ${routePlan.safetyScore}/100)`,
    reasoning: routePlan.hazardNotes,
    payload: { routeCode, safetyScore: routePlan.safetyScore, alternativeUsed: routePlan.alternativeUsed },
  });

  // Step 4: Vehicle Tracking Agent
  const allVeh = await db.select().from(vehicles);
  const vehSelection = selectOptimalVehicle(
    { latitude: whSelection.warehouse.latitude, longitude: whSelection.warehouse.longitude },
    totalSupplyUnits(allocated),
    scored.computedUrgency,
    reqRow.description,
    allVeh,
  );

  let assignedVehicleId: number | null = null;
  let assignedVehicleCode = 'STANDBY-QUEUE';

  if (vehSelection) {
    assignedVehicleId = vehSelection.vehicle.id;
    assignedVehicleCode = vehSelection.vehicle.vehicleCode;
    const startPos = interpolateWaypoint(routePlan.waypoints, 15);
    await db
      .update(vehicles)
      .set({
        status: 'In Transit',
        currentLat: startPos[0],
        currentLng: startPos[1],
        updatedAt: new Date(),
      })
      .where(eq(vehicles.id, vehSelection.vehicle.id));

    steps.push({
      step: 4,
      agent: 'Vehicle Tracking Agent',
      action: `Dispatched ${vehSelection.vehicle.vehicleCode} (${vehSelection.vehicle.vehicleType})`,
      detail: vehSelection.reasoning,
      timestamp: nowIso(),
    });

    await recordAgentActivity(broadcaster, {
      agentKey: 'vehicle_tracker',
      targetAgentKey: 'logistics_coordinator',
      targetLabel: 'Logistics Coordination Agent',
      eventType: 'VEHICLE_ASSIGNED',
      status: 'Active',
      assignedTask: `Tracking ${vehSelection.vehicle.vehicleCode} en route to ${reqRow.locationName}`,
      decision: `Assigned ${vehSelection.vehicle.vehicleCode} (${vehSelection.vehicle.name})`,
      reasoning: vehSelection.reasoning,
      payload: { vehicleCode: vehSelection.vehicle.vehicleCode },
    });
  } else {
    steps.push({
      step: 4,
      agent: 'Vehicle Tracking Agent',
      action: 'Queued for Next Returning Unit',
      detail: 'All fleet vehicles are currently deployed; delivery scheduled for immediate handoff on next completion.',
      timestamp: nowIso(),
    });
  }

  // Step 5: Logistics Coordination Agent commits delivery
  const deliveryCode = `DEL-${Math.floor(3000 + Math.random() * 6900)}`;
  const deliveryStatus = assignedVehicleId ? 'In Transit' : 'Scheduled';
  const reqStatus = assignedVehicleId ? 'In Transit' : 'Assigned';
  const decisionSummary = `${whSelection.warehouse.name} → ${reqRow.locationName} via ${assignedVehicleCode} on ${routeCode} (Safety ${routePlan.safetyScore}/100, ETA ${routePlan.estimatedMinutes} min). ${routePlan.hazardNotes}`;

  steps.push({
    step: 5,
    agent: 'Logistics Coordination Agent',
    action: `Committed ${deliveryCode} (${deliveryStatus})`,
    detail: decisionSummary,
    timestamp: nowIso(),
  });

  const [createdDelivery] = await db
    .insert(deliveries)
    .values({
      deliveryCode,
      requestId: reqRow.id,
      warehouseId: whSelection.warehouse.id,
      vehicleId: assignedVehicleId,
      routeId: insertedRoute.id,
      allocatedSupplies: allocated,
      status: deliveryStatus,
      progressPct: assignedVehicleId ? 18 : 0,
      etaMinutes: routePlan.estimatedMinutes,
      decisionSummary,
      decisionSteps: steps,
    })
    .returning();

  await db
    .update(emergencyRequests)
    .set({
      status: reqStatus,
      updatedAt: new Date(),
    })
    .where(eq(emergencyRequests.id, reqRow.id));

  await recordAgentActivity(broadcaster, {
    agentKey: 'logistics_coordinator',
    targetAgentKey: 'decision_reporter',
    targetLabel: 'AI Decision and Reporting Agent',
    eventType: 'DELIVERY_DISPATCHED',
    status: 'Coordinating',
    assignedTask: `Coordinating ${deliveryCode} for ${reqRow.requestCode}`,
    decision: `Dispatched ${deliveryCode} via ${assignedVehicleCode} (${totalSupplyUnits(allocated)} units)`,
    reasoning: decisionSummary,
    payload: { deliveryCode, requestCode: reqRow.requestCode, vehicleCode: assignedVehicleCode },
  });

  // Step 6: AI Decision and Reporting Agent logs explainable summary + command notification
  await recordAgentActivity(broadcaster, {
    agentKey: 'decision_reporter',
    targetAgentKey: 'command_center',
    targetLabel: 'Command Center',
    eventType: 'DECISION_PUBLISHED',
    status: 'Active',
    assignedTask: `Auditing explainable rationale for ${deliveryCode}`,
    decision: `Verified 5-stage autonomous dispatch rationale for ${deliveryCode}`,
    reasoning: decisionSummary,
    payload: { deliveryCode, stepsCount: steps.length },
  });

  await db.insert(notifications).values({
    severity: scored.computedUrgency === 'Critical' ? 'Critical' : 'Info',
    title: `Autonomous Dispatch ${deliveryCode} Committed`,
    message: decisionSummary,
    sourceAgent: 'Logistics Coordination Agent',
    isRead: false,
  });

  broadcaster({
    type: 'state:updated',
    payload: { reason: 'dispatch_committed', deliveryCode, requestCode: reqRow.requestCode },
    timestamp: nowIso(),
  });

  return { delivery: createdDelivery, route: insertedRoute, steps };
}

export async function blockRouteAndReroute(
  routeId: number,
  broadcaster: SwarmEventBroadcaster,
) {
  const [existingRoute] = await db.select().from(routes).where(eq(routes.id, routeId));
  if (!existingRoute) {
    throw new Error('Route not found.');
  }

  await db
    .update(routes)
    .set({
      isBlocked: true,
      safetyScore: 22,
      hazardNotes: 'FLOOD BLOCKAGE REPORTED: Submersion exceeded safe axle clearance; road closed by Route Optimization Agent.',
    })
    .where(eq(routes.id, routeId));

  const affectedDeliveries = await db
    .select()
    .from(deliveries)
    .where(eq(deliveries.routeId, routeId));

  const allEmergencies = await db.select().from(emergencies);
  const reroutedCodes: string[] = [];

  for (const del of affectedDeliveries) {
    if (del.status === 'Delivered') continue;
    const originPt = existingRoute.waypointsJson[0] ?? [13.0067, 80.2206];
    const destPt = existingRoute.waypointsJson[existingRoute.waypointsJson.length - 1] ?? [12.9791, 80.2185];

    const altPlan = computeSafeRoute(
      { latitude: originPt[0], longitude: originPt[1] },
      { latitude: destPt[0], longitude: destPt[1] },
      allEmergencies,
      true,
    );

    const newCode = `RTE-ALT-${Date.now().toString().slice(-4)}`;
    const [altRoute] = await db
      .insert(routes)
      .values({
        routeCode: newCode,
        originName: existingRoute.originName,
        destinationName: existingRoute.destinationName,
        waypointsJson: altPlan.waypoints,
        distanceKm: altPlan.distanceKm,
        estimatedMinutes: altPlan.estimatedMinutes,
        safetyScore: altPlan.safetyScore,
        isBlocked: false,
        hazardNotes: `DYNAMIC REROUTE from blocked ${existingRoute.routeCode}: ${altPlan.hazardNotes}`,
        alternativeUsed: true,
      })
      .returning();

    const updatedSteps: DecisionStep[] = [
      ...(del.decisionSteps ?? []),
      {
        step: (del.decisionSteps?.length ?? 0) + 1,
        agent: 'Route Optimization Agent',
        action: `Dynamic Reroute → ${newCode}`,
        detail: `${existingRoute.routeCode} flooded/blocked. Switched to elevated corridor (${altPlan.safetyScore}/100 safety, +${altPlan.estimatedMinutes} min ETA).`,
        timestamp: new Date().toISOString(),
      },
    ];

    await db
      .update(deliveries)
      .set({
        routeId: altRoute.id,
        status: 'Rerouted',
        etaMinutes: Math.max(8, Math.round(altPlan.estimatedMinutes * ((100 - del.progressPct) / 100))),
        decisionSummary: `Dynamically rerouted onto ${newCode} (Safety ${altPlan.safetyScore}/100) after ${existingRoute.routeCode} became impassable.`,
        decisionSteps: updatedSteps,
        updatedAt: new Date(),
      })
      .where(eq(deliveries.id, del.id));

    if (del.vehicleId) {
      const pos = interpolateWaypoint(altPlan.waypoints, del.progressPct);
      await db
        .update(vehicles)
        .set({ currentLat: pos[0], currentLng: pos[1], updatedAt: new Date() })
        .where(eq(vehicles.id, del.vehicleId));
    }

    reroutedCodes.push(del.deliveryCode);
  }

  await recordAgentActivity(broadcaster, {
    agentKey: 'route_optimizer',
    targetAgentKey: 'logistics_coordinator',
    targetLabel: 'Logistics Coordination Agent',
    eventType: 'DYNAMIC_REROUTE',
    status: 'Coordinating',
    assignedTask: `Rerouting convoys off blocked ${existingRoute.routeCode}`,
    decision: `Marked ${existingRoute.routeCode} blocked; dynamically rerouted ${reroutedCodes.length} active delivery(s)`,
    reasoning: 'Floodwater inundation exceeded safe corridor limits; computed elevated alternate path prioritizing convoy safety.',
    payload: { blockedRoute: existingRoute.routeCode, reroutedCodes },
  });

  await db.insert(notifications).values({
    severity: 'Warning',
    title: `Route ${existingRoute.routeCode} Blocked — Auto-Rerouted`,
    message:
      reroutedCodes.length > 0
        ? `Convoy(s) ${reroutedCodes.join(', ')} dynamically switched to elevated bypass corridors.`
        : `Corridor ${existingRoute.routeCode} locked out of routing table due to flood hazard.`,
    sourceAgent: 'Route Optimization Agent',
    isRead: false,
  });

  broadcaster({
    type: 'state:updated',
    payload: { reason: 'route_rerouted', routeCode: existingRoute.routeCode, reroutedCodes },
    timestamp: new Date().toISOString(),
  });

  return { blockedRoute: existingRoute.routeCode, reroutedDeliveries: reroutedCodes };
}

export async function advanceActiveDeliveries(broadcaster: SwarmEventBroadcaster) {
  const active = await db
    .select()
    .from(deliveries);

  const inProgress = active.filter((d) => d.status === 'In Transit' || d.status === 'Rerouted');
  const allRoutes = await db.select().from(routes);
  const routeMap = new Map(allRoutes.map((r) => [r.id, r]));

  const completedCodes: string[] = [];

  for (const del of inProgress) {
    const nextProgress = Math.min(100, del.progressPct + 28);
    const isDone = nextProgress >= 100;
    const route = del.routeId ? routeMap.get(del.routeId) : undefined;
    const nextEta = isDone ? 0 : Math.max(2, Math.round(del.etaMinutes * 0.55));

    await db
      .update(deliveries)
      .set({
        progressPct: nextProgress,
        etaMinutes: nextEta,
        status: isDone ? 'Delivered' : del.status,
        updatedAt: new Date(),
      })
      .where(eq(deliveries.id, del.id));

    if (del.vehicleId && route) {
      const pos = interpolateWaypoint(route.waypointsJson, nextProgress);
      await db
        .update(vehicles)
        .set({
          currentLat: pos[0],
          currentLng: pos[1],
          status: isDone ? 'Available' : 'In Transit',
          fuelPct: sql`GREATEST(25, ${vehicles.fuelPct} - 4)`,
          updatedAt: new Date(),
        })
        .where(eq(vehicles.id, del.vehicleId));
    }

    if (isDone) {
      completedCodes.push(del.deliveryCode);
      await db
        .update(emergencyRequests)
        .set({ status: 'Delivered', updatedAt: new Date() })
        .where(eq(emergencyRequests.id, del.requestId));

      await db.insert(notifications).values({
        severity: 'Success',
        title: `Relief Delivery ${del.deliveryCode} Completed`,
        message: `Supplies delivered and verified; assigned rescue unit returned to Available status.`,
        sourceAgent: 'Logistics Coordination Agent',
        isRead: false,
      });
    }
  }

  if (completedCodes.length > 0) {
    await recordAgentActivity(broadcaster, {
      agentKey: 'vehicle_tracker',
      targetAgentKey: 'logistics_coordinator',
      targetLabel: 'Logistics Coordination Agent',
      eventType: 'DELIVERY_COMPLETED',
      status: 'Active',
      assignedTask: 'Updating fleet availability after delivery completion',
      decision: `Confirmed completion for ${completedCodes.join(', ')}; released vehicles back to standby pool`,
      reasoning: 'Simulated telemetry reached 100% route completion and relief camp sign-off.',
      payload: { completedCodes },
    });
  }

  broadcaster({
    type: 'state:updated',
    payload: { reason: 'telemetry_tick', updatedCount: inProgress.length, completedCodes },
    timestamp: new Date().toISOString(),
  });

  return { updatedCount: inProgress.length, completedCodes };
}

export type DisasterScenario = 'flood' | 'cyclone' | 'earthquake';

interface ScenarioBlueprint {
  title: string;
  disasterType: 'Flood' | 'Cyclone' | 'Earthquake';
  locationName: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
  affectedPopulation: number;
  rainfallMm: number;
  windKmh: number;
  waterLevelM: number;
  description: string;
  eventType: string;
  requests: Array<{
    requesterName: string;
    locationName: string;
    latitude: number;
    longitude: number;
    description: string;
    requiredSupplies: SupplyBundle;
    urgency: 'Critical' | 'High';
    priorityScore: number;
  }>;
}

const SCENARIO_BLUEPRINTS: Record<DisasterScenario, ScenarioBlueprint> = {
  flood: {
    title: 'Adyar & Saidapet Extreme Flash Flood (Simulated)',
    disasterType: 'Flood',
    locationName: 'Saidapet & Kotturpuram River Basin',
    latitude: 13.0213,
    longitude: 80.2231,
    radiusKm: 3.4,
    affectedPopulation: 18400,
    rainfallMm: 148.5,
    windKmh: 64,
    waterLevelM: 2.25,
    description:
      'Simulated reservoir release + extreme cloudburst (148.5mm) inundating Saidapet low-lying colonies and Kotturpuram riverside hospital corridor.',
    eventType: 'SIMULATION_FLOOD_DETECTED',
    requests: [
      {
        requesterName: 'Dr. Kavya Menon (Kotturpuram Emergency Ward)',
        locationName: 'Kotturpuram Riverside Medical Shelter',
        latitude: 13.0184,
        longitude: 80.2412,
        description:
          'Floodwater entered ground ward; 65 stranded patients & elderly require urgent trauma medicine, drinking water, food packs, and rescue boat evacuation support.',
        requiredSupplies: { food: 160, water: 220, medicine: 95, blankets: 80, equipment: 22 },
        urgency: 'Critical',
        priorityScore: 95,
      },
      {
        requesterName: 'S. Rajeshwari (Saidapet Relief Camp)',
        locationName: 'Saidapet Polytechnic Evacuation Center',
        latitude: 13.0258,
        longitude: 80.2195,
        description:
          '310 displaced families sheltered on upper floors need dry food rations, purified water cans, and thermal blankets.',
        requiredSupplies: { food: 310, water: 360, medicine: 40, blankets: 180, equipment: 18 },
        urgency: 'High',
        priorityScore: 84,
      },
    ],
  },
  cyclone: {
    title: 'Coromandel Severe Cyclone Landfall (Simulated)',
    disasterType: 'Cyclone',
    locationName: 'Marina & Royapuram Coastal Strip',
    latitude: 13.0895,
    longitude: 80.2894,
    radiusKm: 4.1,
    affectedPopulation: 24200,
    rainfallMm: 122.0,
    windKmh: 118,
    waterLevelM: 1.65,
    description:
      'Simulated Category-3 coastal cyclone (118 km/h gusts) uprooting power lines along Marina & Royapuram shoreline shelters and isolating coastal access lanes.',
    eventType: 'SIMULATION_CYCLONE_DETECTED',
    requests: [
      {
        requesterName: 'Inspector V. Sundar (Royapuram Coastal Shelter)',
        locationName: 'Royapuram Fishing Harbor Evacuation Hall',
        latitude: 13.1125,
        longitude: 80.2945,
        description:
          'Roof damage & power loss affecting 420 coastal evacuees including infants; urgent blankets, clean drinking water, trauma kits, and storm rescue gear needed.',
        requiredSupplies: { food: 280, water: 340, medicine: 75, blankets: 240, equipment: 30 },
        urgency: 'Critical',
        priorityScore: 94,
      },
      {
        requesterName: 'N. Revathi (Triplicane Cyclone Center)',
        locationName: 'Triplicane Civic Relief Complex',
        latitude: 13.0588,
        longitude: 80.2756,
        description:
          '210 residents sheltered from gale winds need potable drinking water, ready-to-eat food packs, and backup medical supplies.',
        requiredSupplies: { food: 210, water: 260, medicine: 45, blankets: 130, equipment: 14 },
        urgency: 'High',
        priorityScore: 82,
      },
    ],
  },
  earthquake: {
    title: 'South Chennai 5.8M Urban Tremor (Simulated)',
    disasterType: 'Earthquake',
    locationName: 'Chromepet & Pallavaram Urban Corridor',
    latitude: 12.9516,
    longitude: 80.1462,
    radiusKm: 3.6,
    affectedPopulation: 21500,
    rainfallMm: 8.0,
    windKmh: 22,
    waterLevelM: 0.1,
    description:
      'Simulated moderate-strong urban seismic event damaging arterial flyover joints and triggering immediate trauma & medical triage across Chromepet clinics.',
    eventType: 'SIMULATION_EARTHQUAKE_DETECTED',
    requests: [
      {
        requesterName: 'Dr. S. Prakash (Chromepet Trauma Unit)',
        locationName: 'Chromepet Government Hospital Triage Yard',
        latitude: 12.9542,
        longitude: 80.1415,
        description:
          'Mass-casualty outdoor trauma triage active; critical demand for trauma/antibiotic medical kits, sterile water, blankets, and rescue cutting equipment.',
        requiredSupplies: { food: 140, water: 240, medicine: 150, blankets: 120, equipment: 40 },
        urgency: 'Critical',
        priorityScore: 97,
      },
      {
        requesterName: 'M. Deepa (Pallavaram Assembly Ground)',
        locationName: 'Pallavaram Open-Air Safe Assembly Camp',
        latitude: 12.9675,
        longitude: 80.1502,
        description:
          '380 displaced residents evacuated from apartment blocks after aftershocks require drinking water, rations, and thermal blankets.',
        requiredSupplies: { food: 260, water: 300, medicine: 35, blankets: 190, equipment: 15 },
        urgency: 'High',
        priorityScore: 85,
      },
    ],
  },
};

export async function runDisasterScenarioSimulation(
  scenario: DisasterScenario,
  broadcaster: SwarmEventBroadcaster,
) {
  const blueprint = SCENARIO_BLUEPRINTS[scenario];
  const suffix = Date.now().toString().slice(-4);
  const timeline: Array<{ step: number; agent: string; title: string; detail: string }> = [];

  const severity =
    scenario === 'earthquake'
      ? 'Critical'
      : classifyDisasterSeverity(blueprint.rainfallMm, blueprint.windKmh, blueprint.waterLevelM);
  const emgCode = `EMG-${scenario.slice(0, 3).toUpperCase()}-${suffix}`;

  const [simEmergency] = await db
    .insert(emergencies)
    .values({
      code: emgCode,
      title: blueprint.title,
      disasterType: blueprint.disasterType,
      locationName: blueprint.locationName,
      latitude: blueprint.latitude,
      longitude: blueprint.longitude,
      radiusKm: blueprint.radiusKm,
      severity,
      status: 'Active',
      affectedPopulation: blueprint.affectedPopulation,
      rainfallMm: blueprint.rainfallMm,
      windKmh: blueprint.windKmh,
      waterLevelM: blueprint.waterLevelM,
      dataSource: 'simulated',
      description: blueprint.description,
    })
    .returning();

  await recordAgentActivity(broadcaster, {
    agentKey: 'disaster_monitor',
    targetAgentKey: 'request_prioritizer',
    targetLabel: 'Emergency Request Prioritization Agent',
    eventType: blueprint.eventType,
    status: 'Analyzing',
    assignedTask: `Tracking ${blueprint.disasterType.toLowerCase()} impact in ${simEmergency.locationName}`,
    decision: `Raised ${severity} ${blueprint.disasterType} Alert ${emgCode} affecting ${blueprint.affectedPopulation.toLocaleString()} residents`,
    reasoning: `Simulated hazard telemetry crossed critical response threshold; flagged 2 high-priority relief locations.`,
    payload: { emergencyCode: emgCode, scenario, severity },
  });

  await db.insert(notifications).values({
    severity: 'Critical',
    title: `Simulation Triggered: ${simEmergency.title}`,
    message: `Disaster Monitoring Agent raised ${emgCode} in ${simEmergency.locationName}. Autonomous 7-agent swarm mobilization active.`,
    sourceAgent: 'Disaster Monitoring Agent',
    isRead: false,
  });

  timeline.push({
    step: 1,
    agent: 'Disaster Monitoring Agent',
    title: `${severity} ${blueprint.disasterType} Alert ${emgCode}`,
    detail: `${simEmergency.locationName} (${blueprint.affectedPopulation.toLocaleString()} affected · Rain ${blueprint.rainfallMm}mm · Wind ${blueprint.windKmh}km/h).`,
  });

  const [req1, req2] = await db
    .insert(emergencyRequests)
    .values([
      {
        requestCode: `REQ-${scenario.slice(0, 3).toUpperCase()}-${suffix}A`,
        emergencyId: simEmergency.id,
        requesterName: blueprint.requests[0].requesterName,
        locationName: blueprint.requests[0].locationName,
        latitude: blueprint.requests[0].latitude,
        longitude: blueprint.requests[0].longitude,
        description: blueprint.requests[0].description,
        requiredSupplies: blueprint.requests[0].requiredSupplies,
        urgency: blueprint.requests[0].urgency,
        priorityScore: blueprint.requests[0].priorityScore,
        status: 'Pending',
        aiReasoning: 'Incoming simulation distress call.',
      },
      {
        requestCode: `REQ-${scenario.slice(0, 3).toUpperCase()}-${suffix}B`,
        emergencyId: simEmergency.id,
        requesterName: blueprint.requests[1].requesterName,
        locationName: blueprint.requests[1].locationName,
        latitude: blueprint.requests[1].latitude,
        longitude: blueprint.requests[1].longitude,
        description: blueprint.requests[1].description,
        requiredSupplies: blueprint.requests[1].requiredSupplies,
        urgency: blueprint.requests[1].urgency,
        priorityScore: blueprint.requests[1].priorityScore,
        status: 'Pending',
        aiReasoning: 'Incoming simulation distress call.',
      },
    ])
    .returning();

  timeline.push({
    step: 2,
    agent: 'Emergency Request Prioritization Agent',
    title: `Triaged 2 Distress Calls (${req1.requestCode}, ${req2.requestCode})`,
    detail: `${req1.locationName} & ${req2.locationName} ranked by life-safety exposure.`,
  });

  const dispatch1 = await runAutonomousDispatchForRequest(req1.id, broadcaster);
  timeline.push({
    step: 3,
    agent: 'Logistics Coordination Agent',
    title: `Autonomous Dispatch ${dispatch1.delivery.deliveryCode} → ${req1.locationName.split(' ')[0]}`,
    detail: dispatch1.delivery.decisionSummary,
  });

  const dispatch2 = await runAutonomousDispatchForRequest(req2.id, broadcaster);
  timeline.push({
    step: 4,
    agent: 'Logistics Coordination Agent',
    title: `Autonomous Dispatch ${dispatch2.delivery.deliveryCode} → ${req2.locationName.split(' ')[0]}`,
    detail: dispatch2.delivery.decisionSummary,
  });

  const progressResult = await advanceActiveDeliveries(broadcaster);

  timeline.push({
    step: 5,
    agent: 'AI Decision and Reporting Agent',
    title: 'Swarm Synchronization Complete',
    detail: `Coordinated 7 agents across 2 ${scenario} dispatches (${dispatch1.delivery.deliveryCode}, ${dispatch2.delivery.deliveryCode}) and updated ${progressResult.updatedCount} active convoy(s).`,
  });

  broadcaster({
    type: 'simulation:completed',
    payload: {
      scenario,
      emergencyCode: emgCode,
      deliveries: [dispatch1.delivery.deliveryCode, dispatch2.delivery.deliveryCode],
    },
    timestamp: new Date().toISOString(),
  });

  return {
    scenario,
    emergency: simEmergency,
    dispatches: [dispatch1, dispatch2],
    timeline,
  };
}

export async function runFullFloodSimulation(broadcaster: SwarmEventBroadcaster) {
  return runDisasterScenarioSimulation('flood', broadcaster);
}

export async function createCustomHazardZone(
  input: {
    title: string;
    disasterType: string;
    locationName: string;
    latitude: number;
    longitude: number;
    radiusKm: number;
    severity: string;
    affectedPopulation: number;
    description: string;
  },
  broadcaster: SwarmEventBroadcaster,
) {
  const code = `EMG-PIN-${Date.now().toString().slice(-4)}`;
  const waterLevelM = input.disasterType === 'Flood' ? (input.severity === 'Critical' ? 2.0 : 1.3) : 0.4;
  const rainfallMm = input.disasterType === 'Flood' || input.disasterType === 'Cyclone' ? 95 : 12;
  const windKmh = input.disasterType === 'Cyclone' ? 92 : 36;

  const [created] = await db
    .insert(emergencies)
    .values({
      code,
      title: input.title,
      disasterType: input.disasterType,
      locationName: input.locationName,
      latitude: input.latitude,
      longitude: input.longitude,
      radiusKm: input.radiusKm,
      severity: input.severity,
      status: 'Active',
      affectedPopulation: input.affectedPopulation,
      rainfallMm,
      windKmh,
      waterLevelM,
      dataSource: 'simulated',
      description: input.description,
    })
    .returning();

  await recordAgentActivity(broadcaster, {
    agentKey: 'disaster_monitor',
    targetAgentKey: 'route_optimizer',
    targetLabel: 'Route Optimization Agent',
    eventType: 'HAZARD_ZONE_PINNED',
    status: 'Analyzing',
    assignedTask: `Monitoring commander-pinned ${input.disasterType} zone ${code}`,
    decision: `Logged ${input.severity} ${input.disasterType} zone ${code} at ${input.locationName} (${input.radiusKm} km radius)`,
    reasoning: 'New tactical hazard polygon added on Live Disaster Map; Route Optimization Agent now avoids this perimeter.',
    payload: { emergencyCode: code, latitude: input.latitude, longitude: input.longitude },
  });

  await db.insert(notifications).values({
    severity: input.severity === 'Critical' ? 'Critical' : 'Warning',
    title: `Hazard Zone Pinned: ${input.title}`,
    message: `${code} (${input.severity} ${input.disasterType}, ${input.radiusKm} km radius) is now active on the Live Disaster Map.`,
    sourceAgent: 'Disaster Monitoring Agent',
    isRead: false,
  });

  broadcaster({
    type: 'state:updated',
    payload: { reason: 'hazard_pinned', code },
    timestamp: new Date().toISOString(),
  });

  return created;
}

