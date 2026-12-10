import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer, WebSocket } from 'ws';
import { eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  emergencyRequests,
  inventory,
  notifications,
  users,
  vehicles,
  warehouses,
  type SupplyBundle,
} from './src/db/schema.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import { ensureSeeded, resetToBaseline } from './src/server/seed.ts';
import { fetchRegionalWeather } from './src/server/weather.ts';
import { askEmergencyAssistant, generateExecutiveSituationReport } from './src/server/gemini.ts';
import {
  advanceActiveDeliveries,
  blockRouteAndReroute,
  buildOperationalSnapshot,
  createCustomHazardZone,
  getFullDashboardState,
  runAutonomousDispatchForRequest,
  runDisasterScenarioSimulation,
  type DisasterScenario,
  type SwarmEventBroadcaster,
} from './src/server/swarm.ts';
import { scoreEmergencyRequest } from './src/server/swarmMath.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env['PORT'] ?? 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function upsertAuthenticatedUser(req: AuthRequest) {
  const uid = req.user!.uid;
  const email = req.user!.email ?? 'commander@resqnet.local';
  const displayName =
    typeof req.user!.name === 'string' && req.user!.name.trim()
      ? req.user!.name.trim()
      : email.split('@')[0];

  const [row] = await db
    .insert(users)
    .values({
      uid,
      email,
      displayName,
      role: 'commander',
    })
    .onConflictDoUpdate({
      target: users.uid,
      set: { email, displayName },
    })
    .returning();
  return row;
}

function parsePositiveInt(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

function parseSupplyBundle(raw: unknown): SupplyBundle {
  const obj = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const clamp = (v: unknown) => Math.max(0, Math.min(50000, Math.round(Number(v) || 0)));
  return {
    food: clamp(obj['food']),
    water: clamp(obj['water']),
    medicine: clamp(obj['medicine']),
    blankets: clamp(obj['blankets']),
    equipment: clamp(obj['equipment']),
  };
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const broadcast: SwarmEventBroadcaster = (event) => {
    const encoded = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    }
  };

  wss.on('connection', (socket) => {
    socket.send(
      JSON.stringify({
        type: 'connection:ready',
        payload: { message: 'Connected to RESQNET Swarm Telemetry Bus' },
        timestamp: new Date().toISOString(),
      }),
    );
  });

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Health endpoint (no DB probe on startup)
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'RESQNET Command Center', timestamp: new Date().toISOString() });
  });

  // Read full operational state (lazily seeds PostgreSQL on first request)
  app.get('/api/dashboard', async (_req, res) => {
    try {
      await ensureSeeded();
      const [state, weather] = await Promise.all([
        getFullDashboardState(),
        fetchRegionalWeather(),
      ]);
      res.json({ ...state, weather });
    } catch (error) {
      console.error('Failed to load dashboard state:', error);
      res.status(500).json({ error: 'Unable to load command center data. Please retry.' });
    }
  });

  // Server-side CARTO basemap tile proxy (keeps CARTO_API_KEY strictly off the browser)
  const CARTO_STYLE_PATHS: Record<string, string> = {
    dark_all: 'dark_all',
    voyager: 'rastertiles/voyager',
    light_all: 'light_all',
  };
  const CARTO_SUBDOMAINS = ['a', 'b', 'c', 'd'] as const;

  app.get('/api/map/tiles/:style/:z/:x/:y.png', async (req, res) => {
    const styleKey = String(req.params['style'] ?? '');
    const stylePath = CARTO_STYLE_PATHS[styleKey];
    const z = Number(req.params['z']);
    const x = Number(req.params['x']);
    const y = Number(req.params['y']);

    if (
      !stylePath ||
      !Number.isInteger(z) ||
      z < 0 ||
      z > 20 ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 0 ||
      y < 0 ||
      x >= 2 ** z ||
      y >= 2 ** z
    ) {
      res.status(400).json({ error: 'Invalid tile parameters.' });
      return;
    }

    const sub = CARTO_SUBDOMAINS[(x + y) % CARTO_SUBDOMAINS.length];
    const rawKey = (process.env['CARTO_API_KEY'] ?? '').trim();
    const cartoKey = rawKey && rawKey !== 'Your CARTO API key' ? rawKey : '';

    const upstream = new URL(`https://${sub}.basemaps.cartocdn.com/${stylePath}/${z}/${x}/${y}.png`);
    if (cartoKey) {
      upstream.searchParams.set('key', cartoKey);
    }

    try {
      const tileRes = await fetch(upstream.toString(), { signal: AbortSignal.timeout(8000) });
      if (!tileRes.ok) {
        res.status(tileRes.status).end();
        return;
      }
      const buf = Buffer.from(await tileRes.arrayBuffer());
      res.setHeader('Content-Type', tileRes.headers.get('content-type') ?? 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(buf);
    } catch (error) {
      console.error('CARTO tile proxy error:', error);
      res.status(502).end();
    }
  });

  // Weather endpoint (live Open-Meteo / OpenWeather or clearly labeled simulated fallback)
  app.get('/api/weather', async (req, res) => {
    try {
      const lat = Number(req.query['lat']) || 13.0827;
      const lng = Number(req.query['lng']) || 80.2707;
      const location = typeof req.query['location'] === 'string' ? req.query['location'].slice(0, 80) : 'Chennai Coastal Basin';
      const weather = await fetchRegionalWeather(lat, lng, location);
      res.json({ weather });
    } catch (error) {
      console.error('Weather lookup failed:', error);
      res.status(500).json({ error: 'Unable to fetch weather telemetry.' });
    }
  });

  // Authenticated user profile sync
  app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const user = await upsertAuthenticatedUser(req);
      res.json({ user });
    } catch (error) {
      console.error('User sync failed:', error);
      res.status(500).json({ error: 'Failed to synchronize commander profile.' });
    }
  });

  // Public Citizen Safety & SOS endpoints (strictly validated + IP rate-limited)
  const sosRateMap = new Map<string, number[]>();

  app.post('/api/public/sos', async (req, res) => {
    try {
      await ensureSeeded();
      const clientIp = req.ip || 'unknown';
      const nowMs = Date.now();
      const recent = (sosRateMap.get(clientIp) ?? []).filter((t) => nowMs - t < 5 * 60 * 1000);
      if (recent.length >= 6) {
        res.status(429).json({ error: 'Too many SOS submissions from this device. Please wait a few minutes or call 112.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const citizenName = String(body['citizenName'] ?? '').trim().slice(0, 100);
      const locationName = String(body['locationName'] ?? '').trim().slice(0, 140);
      const category = String(body['category'] ?? 'Flood / Trapped').trim().slice(0, 60);
      const details = String(body['details'] ?? '').trim().slice(0, 450);
      const peopleCount = Math.max(1, Math.min(2000, Math.round(Number(body['peopleCount']) || 4)));
      const latitude = Number(body['latitude']);
      const longitude = Number(body['longitude']);

      if (!citizenName || !locationName) {
        res.status(400).json({ error: 'Please enter your name and neighborhood/location.' });
        return;
      }
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        res.status(400).json({ error: 'Valid location coordinates are required.' });
        return;
      }

      recent.push(nowMs);
      sosRateMap.set(clientIp, recent);

      const isLifeThreatening =
        category.toLowerCase().includes('medical') || category.toLowerCase().includes('trapped');
      const urgency = isLifeThreatening ? 'Critical' : 'High';

      const requiredSupplies: SupplyBundle = {
        food: Math.min(400, Math.max(10, peopleCount * 2)),
        water: Math.min(500, Math.max(15, peopleCount * 3)),
        medicine: isLifeThreatening ? Math.min(120, Math.max(15, Math.ceil(peopleCount * 0.8))) : Math.min(60, Math.max(5, Math.ceil(peopleCount * 0.3))),
        blankets: Math.min(300, Math.max(6, peopleCount)),
        equipment: category.toLowerCase().includes('trapped') ? Math.min(30, Math.max(5, Math.ceil(peopleCount / 5))) : 4,
      };

      const fullDescription = `[PUBLIC SOS · ${category} · ${peopleCount} people] ${details || 'Citizen requested immediate emergency relief via RESQNET Public Portal.'}`;
      const triage = scoreEmergencyRequest({
        urgency,
        description: fullDescription,
        requiredSupplies,
      });

      const requestCode = `SOS-${Math.floor(1000 + Math.random() * 8999)}`;
      const [created] = await db
        .insert(emergencyRequests)
        .values({
          requestCode,
          requesterName: `${citizenName} (Citizen SOS)`,
          locationName,
          latitude,
          longitude,
          description: fullDescription,
          requiredSupplies,
          urgency: triage.computedUrgency,
          priorityScore: triage.priorityScore,
          status: 'Pending',
          aiReasoning: triage.reasoning,
        })
        .returning();

      const optimization = await runAutonomousDispatchForRequest(created.id, broadcast);

      res.status(201).json({
        trackingCode: created.requestCode,
        urgency: triage.computedUrgency,
        priorityScore: triage.priorityScore,
        deliveryCode: optimization.delivery.deliveryCode,
        etaMinutes: optimization.delivery.etaMinutes,
        status: optimization.delivery.status,
        summary: optimization.delivery.decisionSummary,
      });
    } catch (error) {
      console.error('Public SOS submission failed:', error);
      res.status(500).json({ error: 'Unable to submit SOS right now. In an immediate emergency, dial 112.' });
    }
  });

  app.get('/api/public/track/:code', async (req, res) => {
    try {
      await ensureSeeded();
      const rawCode = String(req.params['code'] ?? '').trim().toUpperCase();
      if (!/^[A-Z0-9-]{4,24}$/.test(rawCode)) {
        res.status(400).json({ error: 'Invalid tracking code format.' });
        return;
      }

      const [requestRow] = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.requestCode, rawCode));

      if (!requestRow) {
        res.status(404).json({ error: `No relief mission found for tracking code ${rawCode}.` });
        return;
      }

      const state = await getFullDashboardState();
      const delivery = state.deliveries.find((d) => d.requestId === requestRow.id) ?? null;
      const vehicle = delivery?.vehicleId
        ? state.vehicles.find((v) => v.id === delivery.vehicleId) ?? null
        : null;
      const warehouse = delivery?.warehouseId
        ? state.warehouses.find((w) => w.id === delivery.warehouseId) ?? null
        : null;
      const route = delivery?.routeId
        ? state.routes.find((r) => r.id === delivery.routeId) ?? null
        : null;

      res.json({
        trackingCode: requestRow.requestCode,
        locationName: requestRow.locationName,
        urgency: requestRow.urgency,
        priorityScore: requestRow.priorityScore,
        status: requestRow.status,
        createdAt: requestRow.createdAt,
        delivery: delivery
          ? {
              deliveryCode: delivery.deliveryCode,
              status: delivery.status,
              progressPct: delivery.progressPct,
              etaMinutes: delivery.etaMinutes,
              decisionSummary: delivery.decisionSummary,
              vehicleType: vehicle?.vehicleType ?? 'Relief Convoy',
              vehicleCode: vehicle?.vehicleCode ?? 'Assigned',
              warehouseName: warehouse?.name ?? 'Regional Relief Hub',
              safetyScore: route?.safetyScore ?? 90,
            }
          : null,
      });
    } catch (error) {
      console.error('Public tracking lookup failed:', error);
      res.status(500).json({ error: 'Unable to look up tracking code.' });
    }
  });

  // Create Emergency Request + optional immediate autonomous swarm dispatch
  app.post('/api/requests', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      const user = await upsertAuthenticatedUser(req);

      const body = req.body as Record<string, unknown>;
      const requesterName = String(body['requesterName'] ?? '').trim().slice(0, 120);
      const locationName = String(body['locationName'] ?? '').trim().slice(0, 140);
      const description = String(body['description'] ?? '').trim().slice(0, 600);
      const urgency = String(body['urgency'] ?? 'High').trim();
      const latitude = Number(body['latitude']);
      const longitude = Number(body['longitude']);
      const autoDispatch = body['autoDispatch'] !== false;
      const requiredSupplies = parseSupplyBundle(body['requiredSupplies']);

      if (!requesterName || !locationName || !description) {
        res.status(400).json({ error: 'Requester name, location, and description are required.' });
        return;
      }
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        res.status(400).json({ error: 'Valid latitude and longitude coordinates are required.' });
        return;
      }

      const validUrgencies = new Set(['Critical', 'High', 'Medium', 'Low']);
      const normalizedUrgency = validUrgencies.has(urgency) ? urgency : 'High';

      const triage = scoreEmergencyRequest({
        urgency: normalizedUrgency,
        description,
        requiredSupplies,
      });

      const requestCode = `REQ-${Math.floor(8900 + Math.random() * 1000)}`;
      const [created] = await db
        .insert(emergencyRequests)
        .values({
          requestCode,
          requesterName,
          locationName,
          latitude,
          longitude,
          description,
          requiredSupplies,
          urgency: triage.computedUrgency,
          priorityScore: triage.priorityScore,
          status: 'Pending',
          aiReasoning: triage.reasoning,
          createdByUserId: user.id,
        })
        .returning();

      let optimizationResult = null;
      if (autoDispatch) {
        optimizationResult = await runAutonomousDispatchForRequest(created.id, broadcast);
      } else {
        broadcast({
          type: 'state:updated',
          payload: { reason: 'request_created', requestCode },
          timestamp: new Date().toISOString(),
        });
      }

      res.status(201).json({ request: created, optimization: optimizationResult });
    } catch (error) {
      console.error('Failed to create emergency request:', error);
      res.status(500).json({ error: 'Failed to submit emergency request.' });
    }
  });

  // Trigger autonomous 8-step delivery optimization for an existing Pending request
  app.post('/api/requests/:id/optimize', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'Invalid request ID.' });
        return;
      }
      const result = await runAutonomousDispatchForRequest(id, broadcast);
      res.json(result);
    } catch (error) {
      console.error('Autonomous optimization failed:', error);
      const msg = error instanceof Error ? error.message : 'Optimization failed.';
      res.status(500).json({ error: msg });
    }
  });

  // Update emergency request status manually
  app.patch('/api/requests/:id/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const id = parsePositiveInt(req.params['id']);
      const status = String((req.body as Record<string, unknown>)['status'] ?? '');
      const allowed = new Set(['Pending', 'Approved', 'Assigned', 'In Transit', 'Delivered']);
      if (!id || !allowed.has(status)) {
        res.status(400).json({ error: 'Invalid request ID or status.' });
        return;
      }

      const [updated] = await db
        .update(emergencyRequests)
        .set({ status, updatedAt: new Date() })
        .where(eq(emergencyRequests.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Request not found.' });
        return;
      }

      broadcast({
        type: 'state:updated',
        payload: { reason: 'request_status_updated', id, status },
        timestamp: new Date().toISOString(),
      });

      res.json({ request: updated });
    } catch (error) {
      console.error('Status update failed:', error);
      res.status(500).json({ error: 'Failed to update request status.' });
    }
  });

  // Update Warehouse Inventory stock quantity
  app.patch('/api/inventory/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const id = parsePositiveInt(req.params['id']);
      const quantity = Number((req.body as Record<string, unknown>)['quantity']);
      if (!id || !Number.isFinite(quantity) || quantity < 0 || quantity > 100000) {
        res.status(400).json({ error: 'Valid inventory ID and non-negative quantity are required.' });
        return;
      }

      const [updated] = await db
        .update(inventory)
        .set({ quantity: Math.round(quantity), updatedAt: new Date() })
        .where(eq(inventory.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Inventory item not found.' });
        return;
      }

      // Recompute parent warehouse Low Stock vs Operational status
      const siblings = await db
        .select()
        .from(inventory)
        .where(eq(inventory.warehouseId, updated.warehouseId));
      const anyLow = siblings.some((item) => item.quantity <= item.minThreshold);
      await db
        .update(warehouses)
        .set({ status: anyLow ? 'Low Stock' : 'Operational' })
        .where(eq(warehouses.id, updated.warehouseId));

      broadcast({
        type: 'state:updated',
        payload: { reason: 'inventory_updated', inventoryId: id },
        timestamp: new Date().toISOString(),
      });

      res.json({ item: updated });
    } catch (error) {
      console.error('Inventory update failed:', error);
      res.status(500).json({ error: 'Failed to update warehouse inventory.' });
    }
  });

  // Update Vehicle status (Available / Maintenance)
  app.patch('/api/vehicles/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const id = parsePositiveInt(req.params['id']);
      const status = String((req.body as Record<string, unknown>)['status'] ?? '');
      const allowed = new Set(['Available', 'Assigned', 'In Transit', 'Maintenance']);
      if (!id || !allowed.has(status)) {
        res.status(400).json({ error: 'Invalid vehicle ID or status.' });
        return;
      }

      const [updated] = await db
        .update(vehicles)
        .set({ status, updatedAt: new Date() })
        .where(eq(vehicles.id, id))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Vehicle not found.' });
        return;
      }

      broadcast({
        type: 'state:updated',
        payload: { reason: 'vehicle_updated', vehicleId: id, status },
        timestamp: new Date().toISOString(),
      });

      res.json({ vehicle: updated });
    } catch (error) {
      console.error('Vehicle update failed:', error);
      res.status(500).json({ error: 'Failed to update vehicle status.' });
    }
  });

  // Simulate road blockage on a route & trigger Dynamic Route Reassignment
  app.post('/api/routes/:id/block', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const id = parsePositiveInt(req.params['id']);
      if (!id) {
        res.status(400).json({ error: 'Invalid route ID.' });
        return;
      }
      const result = await blockRouteAndReroute(id, broadcast);
      res.json(result);
    } catch (error) {
      console.error('Dynamic reroute failed:', error);
      res.status(500).json({ error: 'Failed to reroute blocked corridor.' });
    }
  });

  // Advance simulated vehicle telemetry along routes
  app.post('/api/deliveries/advance', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const result = await advanceActiveDeliveries(broadcast);
      res.json(result);
    } catch (error) {
      console.error('Telemetry advance failed:', error);
      res.status(500).json({ error: 'Failed to advance active deliveries.' });
    }
  });

  // Pin a custom disaster hazard zone from the Live Disaster Map
  app.post('/api/emergencies', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const body = req.body as Record<string, unknown>;
      const title = String(body['title'] ?? '').trim().slice(0, 140);
      const locationName = String(body['locationName'] ?? '').trim().slice(0, 140);
      const description = String(body['description'] ?? '').trim().slice(0, 500);
      const disasterTypeRaw = String(body['disasterType'] ?? 'Flood');
      const severityRaw = String(body['severity'] ?? 'High');
      const latitude = Number(body['latitude']);
      const longitude = Number(body['longitude']);
      const radiusKm = Math.max(0.5, Math.min(15, Number(body['radiusKm']) || 2.5));
      const affectedPopulation = Math.max(0, Math.min(500000, Math.round(Number(body['affectedPopulation']) || 2500)));

      if (!title || !locationName || !description) {
        res.status(400).json({ error: 'Title, location name, and description are required.' });
        return;
      }
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        res.status(400).json({ error: 'Valid map coordinates are required.' });
        return;
      }

      const allowedTypes = new Set(['Flood', 'Cyclone', 'Earthquake', 'Landslide']);
      const allowedSeverities = new Set(['Critical', 'High', 'Moderate', 'Low']);
      const created = await createCustomHazardZone(
        {
          title,
          disasterType: allowedTypes.has(disasterTypeRaw) ? disasterTypeRaw : 'Flood',
          locationName,
          latitude,
          longitude,
          radiusKm,
          severity: allowedSeverities.has(severityRaw) ? severityRaw : 'High',
          affectedPopulation,
          description,
        },
        broadcast,
      );
      res.status(201).json({ emergency: created });
    } catch (error) {
      console.error('Failed to pin hazard zone:', error);
      res.status(500).json({ error: 'Failed to create hazard zone.' });
    }
  });

  // Run full Autonomous Disaster Simulation (flood | cyclone | earthquake)
  app.post('/api/simulation/:scenario', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const scenarioParam = String(req.params['scenario'] ?? 'flood').toLowerCase();
      if (scenarioParam !== 'flood' && scenarioParam !== 'cyclone' && scenarioParam !== 'earthquake') {
        if (scenarioParam === 'reset') {
          await resetToBaseline();
          broadcast({
            type: 'state:updated',
            payload: { reason: 'baseline_reset' },
            timestamp: new Date().toISOString(),
          });
          res.json({ status: 'reset_complete' });
          return;
        }
        res.status(400).json({ error: 'Unsupported scenario. Use flood, cyclone, or earthquake.' });
        return;
      }
      const result = await runDisasterScenarioSimulation(scenarioParam as DisasterScenario, broadcast);
      res.json(result);
    } catch (error) {
      console.error('Disaster simulation failed:', error);
      res.status(500).json({ error: 'Failed to execute disaster simulation.' });
    }
  });

  // Reset database to clean initial hackathon demo state
  app.post('/api/simulation/reset', requireAuth, async (req: AuthRequest, res) => {
    try {
      await upsertAuthenticatedUser(req);
      await resetToBaseline();
      broadcast({
        type: 'state:updated',
        payload: { reason: 'baseline_reset' },
        timestamp: new Date().toISOString(),
      });
      res.json({ status: 'reset_complete' });
    } catch (error) {
      console.error('Scenario reset failed:', error);
      res.status(500).json({ error: 'Failed to reset command scenario.' });
    }
  });

  // Mark all notifications read
  app.patch('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      await db.update(notifications).set({ isRead: true });
      broadcast({
        type: 'state:updated',
        payload: { reason: 'notifications_read' },
        timestamp: new Date().toISOString(),
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('Failed to mark notifications read:', error);
      res.status(500).json({ error: 'Failed to update notifications.' });
    }
  });

  // AI Emergency Assistant (grounded in live PostgreSQL operational state + Gemini or deterministic fallback)
  app.post('/api/assistant/chat', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const question = String((req.body as Record<string, unknown>)['question'] ?? '').trim().slice(0, 600);
      if (!question) {
        res.status(400).json({ error: 'Please enter a question for the AI Emergency Assistant.' });
        return;
      }
      const snapshot = await buildOperationalSnapshot();
      const reply = await askEmergencyAssistant(question, snapshot);
      res.json(reply);
    } catch (error) {
      console.error('Assistant query failed:', error);
      res.status(500).json({ error: 'Unable to process AI assistant query.' });
    }
  });

  // AI Decision & Reporting Agent: Generate Executive Situation Report
  app.post('/api/reports/generate', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureSeeded();
      await upsertAuthenticatedUser(req);
      const snapshot = await buildOperationalSnapshot();
      const report = await generateExecutiveSituationReport(snapshot);
      res.json(report);
    } catch (error) {
      console.error('Report generation failed:', error);
      res.status(500).json({ error: 'Failed to generate disaster situation report.' });
    }
  });

  // Vite dev middleware or production static assets
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`RESQNET Command Center listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal error starting RESQNET server:', err);
  process.exit(1);
});
