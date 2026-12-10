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

export interface Emergency {
  id: number;
  code: string;
  title: string;
  disasterType: string;
  locationName: string;
  latitude: number;
  longitude: number;
  radiusKm: number;
  severity: string;
  status: string;
  affectedPopulation: number;
  rainfallMm: number;
  windKmh: number;
  waterLevelM: number;
  dataSource: string;
  description: string;
  createdAt: string;
}

export interface EmergencyRequest {
  id: number;
  requestCode: string;
  emergencyId: number | null;
  requesterName: string;
  locationName: string;
  latitude: number;
  longitude: number;
  description: string;
  requiredSupplies: SupplyBundle;
  urgency: string;
  priorityScore: number;
  status: string;
  aiReasoning: string;
  createdAt: string;
}

export interface InventoryItem {
  id: number;
  warehouseId: number;
  itemType: string;
  itemName: string;
  unit: string;
  quantity: number;
  minThreshold: number;
  updatedAt: string;
}

export interface Warehouse {
  id: number;
  code: string;
  name: string;
  region: string;
  latitude: number;
  longitude: number;
  status: string;
  capacityPct: number;
  contactName: string;
  items: InventoryItem[];
  lowStockCount: number;
}

export interface Vehicle {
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
  trackingMode: string;
  updatedAt: string;
}

export interface RouteRecord {
  id: number;
  routeCode: string;
  originName: string;
  destinationName: string;
  waypointsJson: [number, number][];
  distanceKm: number;
  estimatedMinutes: number;
  safetyScore: number;
  isBlocked: boolean;
  hazardNotes: string;
  alternativeUsed: boolean;
  createdAt: string;
}

export interface DeliveryRecord {
  id: number;
  deliveryCode: string;
  requestId: number;
  warehouseId: number | null;
  vehicleId: number | null;
  routeId: number | null;
  allocatedSupplies: SupplyBundle;
  status: string;
  progressPct: number;
  etaMinutes: number;
  decisionSummary: string;
  decisionSteps: DecisionStep[];
  createdAt: string;
}

export interface AgentRecord {
  id: number;
  agentKey: string;
  name: string;
  role: string;
  status: string;
  assignedTask: string;
  latestDecision: string;
  lastMessageTo: string;
  decisionsCount: number;
  lastExecutedAt: string;
}

export interface AgentLogRecord {
  id: number;
  agentKey: string;
  targetAgentKey: string;
  eventType: string;
  summary: string;
  reasoning: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface NotificationRecord {
  id: number;
  severity: string;
  title: string;
  message: string;
  sourceAgent: string;
  isRead: boolean;
  createdAt: string;
}

export interface WeatherSnapshot {
  location: string;
  latitude: number;
  longitude: number;
  temperatureC: number;
  rainfallMmHr: number;
  windKmh: number;
  humidityPct: number;
  condition: string;
  alertLevel: 'Critical' | 'High' | 'Moderate' | 'Normal';
  source: 'live-openweather' | 'live-open-meteo' | 'simulated-fallback';
  sourceLabel: string;
  fetchedAt: string;
}

export interface DashboardSummary {
  activeEmergencies: number;
  affectedLocations: number;
  affectedPopulation: number;
  availableVehicles: number;
  totalVehicles: number;
  pendingRequests: number;
  completedDeliveries: number;
  activeDeliveries: number;
  totalInventoryUnits: number;
  lowStockWarnings: number;
  criticalAlerts: number;
}

export interface DashboardData {
  summary: DashboardSummary;
  emergencies: Emergency[];
  requests: EmergencyRequest[];
  warehouses: Warehouse[];
  inventory: InventoryItem[];
  vehicles: Vehicle[];
  routes: RouteRecord[];
  deliveries: DeliveryRecord[];
  agents: AgentRecord[];
  agentLogs: AgentLogRecord[];
  notifications: NotificationRecord[];
  weather: WeatherSnapshot;
}

export interface SimulationTimelineItem {
  step: number;
  agent: string;
  title: string;
  detail: string;
}

export type ActiveTab =
  | 'dashboard'
  | 'public'
  | 'map'
  | 'requests'
  | 'warehouses'
  | 'vehicles'
  | 'agents'
  | 'assistant';
