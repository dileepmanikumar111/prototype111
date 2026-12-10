import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export interface SupplyBundle {
  food: number;
  water: number;
  medicine: number;
  blankets: number;
  equipment: number;
}

export interface DecisionStep {
  step: number;
  agent: string;
  action: string;
  detail: string;
  timestamp: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Command Officer'),
  role: text('role').notNull().default('coordinator'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const emergencies = pgTable('emergencies', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  disasterType: text('disaster_type').notNull(), // Flood | Cyclone | Earthquake | Landslide
  locationName: text('location_name').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  radiusKm: doublePrecision('radius_km').notNull().default(3.5),
  severity: text('severity').notNull(), // Critical | High | Moderate | Low
  status: text('status').notNull().default('Active'), // Active | Contained | Resolved
  affectedPopulation: integer('affected_population').notNull().default(0),
  rainfallMm: doublePrecision('rainfall_mm').notNull().default(0),
  windKmh: doublePrecision('wind_kmh').notNull().default(0),
  waterLevelM: doublePrecision('water_level_m').notNull().default(0),
  dataSource: text('data_source').notNull().default('simulated'), // live-open-meteo | simulated
  description: text('description').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const emergencyRequests = pgTable('emergency_requests', {
  id: serial('id').primaryKey(),
  requestCode: text('request_code').notNull().unique(),
  emergencyId: integer('emergency_id').references(() => emergencies.id, { onDelete: 'set null' }),
  requesterName: text('requester_name').notNull(),
  locationName: text('location_name').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  description: text('description').notNull(),
  requiredSupplies: jsonb('required_supplies').$type<SupplyBundle>().notNull(),
  urgency: text('urgency').notNull(), // Critical | High | Medium | Low
  priorityScore: integer('priority_score').notNull().default(50),
  status: text('status').notNull().default('Pending'), // Pending | Approved | Assigned | In Transit | Delivered
  aiReasoning: text('ai_reasoning').notNull().default(''),
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const warehouses = pgTable('warehouses', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  region: text('region').notNull(),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  status: text('status').notNull().default('Operational'), // Operational | Low Stock | Isolated
  capacityPct: integer('capacity_pct').notNull().default(75),
  contactName: text('contact_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const inventory = pgTable('inventory', {
  id: serial('id').primaryKey(),
  warehouseId: integer('warehouse_id')
    .references(() => warehouses.id, { onDelete: 'cascade' })
    .notNull(),
  itemType: text('item_type').notNull(), // food | water | medicine | blankets | equipment
  itemName: text('item_name').notNull(),
  unit: text('unit').notNull(),
  quantity: integer('quantity').notNull().default(0),
  minThreshold: integer('min_threshold').notNull().default(100),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const vehicles = pgTable('vehicles', {
  id: serial('id').primaryKey(),
  vehicleCode: text('vehicle_code').notNull().unique(),
  name: text('name').notNull(),
  vehicleType: text('vehicle_type').notNull(), // Ambulance | Relief Truck | Rescue Boat | Supply Van | Utility 4x4
  warehouseId: integer('warehouse_id').references(() => warehouses.id, { onDelete: 'set null' }),
  currentLat: doublePrecision('current_lat').notNull(),
  currentLng: doublePrecision('current_lng').notNull(),
  status: text('status').notNull().default('Available'), // Available | Assigned | In Transit | Maintenance
  capacityUnits: integer('capacity_units').notNull().default(500),
  fuelPct: integer('fuel_pct').notNull().default(90),
  trackingMode: text('tracking_mode').notNull().default('simulated-telemetry'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const routes = pgTable('routes', {
  id: serial('id').primaryKey(),
  routeCode: text('route_code').notNull().unique(),
  originName: text('origin_name').notNull(),
  destinationName: text('destination_name').notNull(),
  waypointsJson: jsonb('waypoints_json').$type<[number, number][]>().notNull(),
  distanceKm: doublePrecision('distance_km').notNull(),
  estimatedMinutes: integer('estimated_minutes').notNull(),
  safetyScore: integer('safety_score').notNull().default(85),
  isBlocked: boolean('is_blocked').notNull().default(false),
  hazardNotes: text('hazard_notes').notNull().default('Corridor clear'),
  alternativeUsed: boolean('alternative_used').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const deliveries = pgTable('deliveries', {
  id: serial('id').primaryKey(),
  deliveryCode: text('delivery_code').notNull().unique(),
  requestId: integer('request_id')
    .references(() => emergencyRequests.id, { onDelete: 'cascade' })
    .notNull(),
  warehouseId: integer('warehouse_id')
    .references(() => warehouses.id, { onDelete: 'set null' }),
  vehicleId: integer('vehicle_id')
    .references(() => vehicles.id, { onDelete: 'set null' }),
  routeId: integer('route_id')
    .references(() => routes.id, { onDelete: 'set null' }),
  allocatedSupplies: jsonb('allocated_supplies').$type<SupplyBundle>().notNull(),
  status: text('status').notNull().default('Scheduled'), // Scheduled | Loading | In Transit | Rerouted | Delivered
  progressPct: integer('progress_pct').notNull().default(0),
  etaMinutes: integer('eta_minutes').notNull().default(25),
  decisionSummary: text('decision_summary').notNull().default(''),
  decisionSteps: jsonb('decision_steps').$type<DecisionStep[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const agents = pgTable('agents', {
  id: serial('id').primaryKey(),
  agentKey: text('agent_key').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull(),
  status: text('status').notNull().default('Active'), // Active | Analyzing | Coordinating | Idle
  assignedTask: text('assigned_task').notNull(),
  latestDecision: text('latest_decision').notNull(),
  lastMessageTo: text('last_message_to').notNull().default('Logistics Coordination Agent'),
  decisionsCount: integer('decisions_count').notNull().default(0),
  lastExecutedAt: timestamp('last_executed_at').defaultNow().notNull(),
});

export const agentLogs = pgTable('agent_logs', {
  id: serial('id').primaryKey(),
  agentKey: text('agent_key').notNull(),
  targetAgentKey: text('target_agent_key').notNull().default('swarm_bus'),
  eventType: text('event_type').notNull(),
  summary: text('summary').notNull(),
  reasoning: text('reasoning').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  severity: text('severity').notNull(), // Critical | Warning | Info | Success
  title: text('title').notNull(),
  message: text('message').notNull(),
  sourceAgent: text('source_agent').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Drizzle Relations
export const usersRelations = relations(users, ({ many }) => ({
  requests: many(emergencyRequests),
}));

export const emergenciesRelations = relations(emergencies, ({ many }) => ({
  requests: many(emergencyRequests),
}));

export const emergencyRequestsRelations = relations(emergencyRequests, ({ one, many }) => ({
  emergency: one(emergencies, {
    fields: [emergencyRequests.emergencyId],
    references: [emergencies.id],
  }),
  createdBy: one(users, {
    fields: [emergencyRequests.createdByUserId],
    references: [users.id],
  }),
  deliveries: many(deliveries),
}));

export const warehousesRelations = relations(warehouses, ({ many }) => ({
  inventoryItems: many(inventory),
  vehicles: many(vehicles),
  deliveries: many(deliveries),
}));

export const inventoryRelations = relations(inventory, ({ one }) => ({
  warehouse: one(warehouses, {
    fields: [inventory.warehouseId],
    references: [warehouses.id],
  }),
}));

export const vehiclesRelations = relations(vehicles, ({ one, many }) => ({
  warehouse: one(warehouses, {
    fields: [vehicles.warehouseId],
    references: [warehouses.id],
  }),
  deliveries: many(deliveries),
}));

export const deliveriesRelations = relations(deliveries, ({ one }) => ({
  request: one(emergencyRequests, {
    fields: [deliveries.requestId],
    references: [emergencyRequests.id],
  }),
  warehouse: one(warehouses, {
    fields: [deliveries.warehouseId],
    references: [warehouses.id],
  }),
  vehicle: one(vehicles, {
    fields: [deliveries.vehicleId],
    references: [vehicles.id],
  }),
  route: one(routes, {
    fields: [deliveries.routeId],
    references: [routes.id],
  }),
}));
