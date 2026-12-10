import { useEffect, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  Layers,
  Navigation,
  Pause,
  Play,
  ShieldOff,
  X,
} from 'lucide-react';
import type { DashboardData, SupplyBundle } from '../types/resqnet';

interface LiveDisasterMapProps {
  data: DashboardData;
  onBlockRoute: (routeId: number) => void;
  onAdvanceFleet: () => void;
  autoPilot: boolean;
  onToggleAutoPilot: () => void;
  onPinHazard: (payload: {
    title: string;
    disasterType: string;
    locationName: string;
    latitude: number;
    longitude: number;
    radiusKm: number;
    severity: string;
    affectedPopulation: number;
    description: string;
  }) => Promise<void>;
  onPinRequest: (payload: {
    requesterName: string;
    locationName: string;
    latitude: number;
    longitude: number;
    description: string;
    urgency: string;
    requiredSupplies: SupplyBundle;
    autoDispatch: boolean;
  }) => Promise<void>;
  busyAction: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function makeMarkerIcon(label: string, bgColor: string, borderColor: string): L.DivIcon {
  return L.divIcon({
    className: 'resqnet-map-marker',
    html: `<div style="display:flex;align-items:center;justify-content:center;padding:2px 7px;border-radius:6px;background:${bgColor};border:1.5px solid ${borderColor};color:#f8fafc;font-family:JetBrains Mono,monospace;font-size:10px;font-weight:600;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.45);">${escapeHtml(label)}</div>`,
    iconSize: [72, 22],
    iconAnchor: [36, 11],
  });
}

export function LiveDisasterMap({
  data,
  onBlockRoute,
  onAdvanceFleet,
  autoPilot,
  onToggleAutoPilot,
  onPinHazard,
  onPinRequest,
  busyAction,
}: LiveDisasterMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pinMarkerRef = useRef<L.Marker | null>(null);

  const [basemap, setBasemap] = useState<'dark_all' | 'voyager' | 'light_all'>('dark_all');
  const [layers, setLayers] = useState({
    hazards: true,
    warehouses: true,
    vehicles: true,
    requests: true,
    routes: true,
  });

  // Click-to-pin tactical mode
  const [pinMode, setPinMode] = useState(false);
  const [pinType, setPinType] = useState<'hazard' | 'request'>('request');
  const [pinnedCoords, setPinnedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [pinTitle, setPinTitle] = useState('');
  const [pinLocation, setPinLocation] = useState('');
  const [pinDescription, setPinDescription] = useState('');
  const [pinSeverity, setPinSeverity] = useState('Critical');
  const [pinDisasterType, setPinDisasterType] = useState('Flood');
  const [pinRadiusKm, setPinRadiusKm] = useState('2.5');

  const pinModeRef = useRef(pinMode);
  pinModeRef.current = pinMode;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [13.025, 80.205],
      zoom: 11,
      zoomControl: true,
    });

    const initialTiles = L.tileLayer('/api/map/tiles/dark_all/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors, &copy; CARTO',
      maxZoom: 20,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (!pinModeRef.current) return;
      const lat = Number(e.latlng.lat.toFixed(4));
      const lng = Number(e.latlng.lng.toFixed(4));
      setPinnedCoords({ lat, lng });

      if (pinMarkerRef.current) {
        map.removeLayer(pinMarkerRef.current);
      }
      pinMarkerRef.current = L.marker([lat, lng], {
        icon: makeMarkerIcon('NEW PIN', '#0284C7', '#E0F2FE'),
      }).addTo(map);
    });

    mapRef.current = map;
    tileLayerRef.current = initialTiles;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      layerGroupRef.current = null;
      pinMarkerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    tileLayerRef.current = L.tileLayer(`/api/map/tiles/${basemap}/{z}/{x}/{y}.png`, {
      attribution: '&copy; OpenStreetMap contributors, &copy; CARTO',
      maxZoom: 20,
    }).addTo(map);
    tileLayerRef.current.bringToBack();
  }, [basemap]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.style.cursor = pinMode ? 'crosshair' : '';
    if (!pinMode && pinMarkerRef.current && mapRef.current) {
      mapRef.current.removeLayer(pinMarkerRef.current);
      pinMarkerRef.current = null;
      setPinnedCoords(null);
    }
  }, [pinMode]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    if (layers.hazards) {
      for (const emg of data.emergencies) {
        if (emg.status !== 'Active') continue;
        const color =
          emg.severity === 'Critical'
            ? '#EF4444'
            : emg.severity === 'High'
              ? '#F59E0B'
              : '#38BDF8';

        L.circle([emg.latitude, emg.longitude], {
          radius: emg.radiusKm * 1000,
          color,
          weight: 2,
          fillColor: color,
          fillOpacity: 0.18,
        })
          .bindPopup(
            `<div style="min-width:200px;font-size:12px;">
              <div style="font-weight:700;color:${color};margin-bottom:2px;">${escapeHtml(emg.severity)} ${escapeHtml(emg.disasterType)} (${escapeHtml(emg.code)})</div>
              <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(emg.title)}</div>
              <div style="color:#94a3b8;margin-bottom:6px;">${escapeHtml(emg.description)}</div>
              <div style="font-family:JetBrains Mono,monospace;font-size:11px;">Water: ${emg.waterLevelM}m · Rain: ${emg.rainfallMm}mm · Pop: ${emg.affectedPopulation.toLocaleString()}</div>
              <div style="color:#f59e0b;font-size:10px;margin-top:4px;">Source: ${escapeHtml(emg.dataSource)}</div>
            </div>`,
          )
          .addTo(group);
      }
    }

    if (layers.routes) {
      for (const route of data.routes) {
        if (!Array.isArray(route.waypointsJson) || route.waypointsJson.length < 2) continue;
        const color = route.isBlocked
          ? '#EF4444'
          : route.alternativeUsed
            ? '#F59E0B'
            : '#22C55E';

        L.polyline(route.waypointsJson, {
          color,
          weight: route.isBlocked ? 3 : 4,
          opacity: route.isBlocked ? 0.65 : 0.9,
          dashArray: route.isBlocked ? '8 8' : route.alternativeUsed ? '10 4' : undefined,
        })
          .bindPopup(
            `<div style="min-width:210px;font-size:12px;">
              <div style="font-weight:700;color:${color};">${escapeHtml(route.routeCode)} ${route.isBlocked ? '(BLOCKED)' : '(SAFE CORRIDOR)'}</div>
              <div style="margin:3px 0;">${escapeHtml(route.originName)} &rarr; ${escapeHtml(route.destinationName)}</div>
              <div style="font-family:JetBrains Mono,monospace;font-size:11px;">${route.distanceKm} km · ${route.estimatedMinutes} min · Safety ${route.safetyScore}/100</div>
              <div style="color:#94a3b8;margin-top:4px;">${escapeHtml(route.hazardNotes)}</div>
            </div>`,
          )
          .addTo(group);
      }
    }

    if (layers.warehouses) {
      for (const wh of data.warehouses) {
        const isLow = wh.status === 'Low Stock';
        L.marker([wh.latitude, wh.longitude], {
          icon: makeMarkerIcon(wh.code.replace('WH-', 'HUB '), '#0F172A', isLow ? '#F59E0B' : '#38BDF8'),
        })
          .bindPopup(
            `<div style="min-width:210px;font-size:12px;">
              <div style="font-weight:700;color:#38bdf8;">${escapeHtml(wh.name)} (${escapeHtml(wh.code)})</div>
              <div style="color:#94a3b8;margin-bottom:6px;">${escapeHtml(wh.region)} · Status: ${escapeHtml(wh.status)}</div>
              <div style="font-family:JetBrains Mono,monospace;font-size:11px;line-height:1.6;">
                ${wh.items
                  .map(
                    (i) =>
                      `${escapeHtml(i.itemType.toUpperCase())}: ${i.quantity.toLocaleString()} ${escapeHtml(i.unit)}${
                        i.quantity <= i.minThreshold ? ' [LOW]' : ''
                      }`,
                  )
                  .join('<br/>')}
              </div>
            </div>`,
          )
          .addTo(group);
      }
    }

    if (layers.requests) {
      for (const req of data.requests) {
        const border =
          req.status === 'Delivered'
            ? '#22C55E'
            : req.urgency === 'Critical'
              ? '#EF4444'
              : '#F59E0B';
        L.marker([req.latitude, req.longitude], {
          icon: makeMarkerIcon(req.requestCode, '#1E1B4B', border),
        })
          .bindPopup(
            `<div style="min-width:220px;font-size:12px;">
              <div style="font-weight:700;color:${border};">${escapeHtml(req.requestCode)} · ${escapeHtml(req.urgency)} (${req.priorityScore}/100)</div>
              <div style="font-weight:600;margin:2px 0;">${escapeHtml(req.locationName)}</div>
              <div style="color:#94a3b8;margin-bottom:5px;">Status: ${escapeHtml(req.status)}</div>
              <div style="font-size:11px;">${escapeHtml(req.description)}</div>
            </div>`,
          )
          .addTo(group);
      }
    }

    if (layers.vehicles) {
      for (const veh of data.vehicles) {
        const border = veh.status === 'In Transit' ? '#22C55E' : veh.status === 'Available' ? '#38BDF8' : '#94A3B8';
        L.marker([veh.currentLat, veh.currentLng], {
          icon: makeMarkerIcon(veh.vehicleCode, '#064E3B', border),
        })
          .bindPopup(
            `<div style="min-width:200px;font-size:12px;">
              <div style="font-weight:700;color:#22c55e;">${escapeHtml(veh.vehicleCode)} — ${escapeHtml(veh.vehicleType)}</div>
              <div style="margin:2px 0;">${escapeHtml(veh.name)}</div>
              <div style="font-family:JetBrains Mono,monospace;font-size:11px;">Status: ${escapeHtml(veh.status)} · Fuel: ${veh.fuelPct}% · Cap: ${veh.capacityUnits}u</div>
              <div style="color:#f59e0b;font-size:10px;margin-top:4px;">Telemetry: Simulated GPS tracking</div>
            </div>`,
          )
          .addTo(group);
      }
    }
  }, [data, layers]);

  const toggleLayer = (key: keyof typeof layers) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handlePinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pinnedCoords) return;

    if (pinType === 'hazard') {
      await onPinHazard({
        title: pinTitle.trim() || `${pinDisasterType} Alert at ${pinLocation.trim() || 'Pinned Sector'}`,
        disasterType: pinDisasterType,
        locationName: pinLocation.trim() || `Sector ${pinnedCoords.lat}, ${pinnedCoords.lng}`,
        latitude: pinnedCoords.lat,
        longitude: pinnedCoords.lng,
        radiusKm: Number(pinRadiusKm) || 2.5,
        severity: pinSeverity,
        affectedPopulation: 4200,
        description: pinDescription.trim() || 'Commander-pinned active hazard perimeter.',
      });
    } else {
      await onPinRequest({
        requesterName: pinTitle.trim() || 'Field Commander Pin',
        locationName: pinLocation.trim() || `Pinned Relief Point (${pinnedCoords.lat}, ${pinnedCoords.lng})`,
        latitude: pinnedCoords.lat,
        longitude: pinnedCoords.lng,
        description: pinDescription.trim() || 'Urgent relief dispatch requested directly from tactical map pin.',
        urgency: pinSeverity === 'Moderate' ? 'Medium' : pinSeverity,
        requiredSupplies: { food: 140, water: 200, medicine: 55, blankets: 80, equipment: 15 },
        autoDispatch: true,
      });
    }

    setPinTitle('');
    setPinLocation('');
    setPinDescription('');
    setPinMode(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Live Tactical Disaster Map</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            CARTO + OpenStreetMap corridor view · Click &ldquo;Pin on Map&rdquo; to drop live hazard zones or auto-dispatched relief requests
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg">
            <Layers className="w-3.5 h-3.5 text-slate-400 ml-2 mr-1" />
            {(
              [
                ['hazards', 'Flood Zones'],
                ['routes', 'Routes'],
                ['warehouses', 'Warehouses'],
                ['vehicles', 'Vehicles'],
                ['requests', 'Requests'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleLayer(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  layers[key]
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg">
            {(
              [
                ['dark_all', 'Dark'],
                ['voyager', 'Voyager'],
                ['light_all', 'Light'],
              ] as const
            ).map(([styleKey, label]) => (
              <button
                key={styleKey}
                type="button"
                onClick={() => setBasemap(styleKey)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  basemap === styleKey
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPinMode((v) => !v)}
            className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border ${
              pinMode
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-[#111827] text-slate-200 hover:bg-slate-800 border-slate-700'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            {pinMode ? 'Cancel Pin' : 'Pin on Map'}
          </button>

          <button
            type="button"
            onClick={onToggleAutoPilot}
            className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border ${
              autoPilot
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-[#111827] text-slate-200 hover:bg-slate-800 border-slate-700'
            }`}
          >
            {autoPilot ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {autoPilot ? 'Stop Auto-Pilot' : 'Auto-Pilot GPS'}
          </button>

          <button
            type="button"
            onClick={onAdvanceFleet}
            disabled={busyAction !== null}
            className="px-3.5 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Navigation className="w-3.5 h-3.5" />
            {busyAction === 'advance' ? 'Updating...' : 'Step GPS'}
          </button>
        </div>
      </div>

      {pinMode && (
        <div className="px-4 py-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-xs text-amber-200 flex items-center justify-between gap-4">
          <span>
            {pinnedCoords
              ? `Target coordinates locked at ${pinnedCoords.lat}, ${pinnedCoords.lng}. Complete the form on the right to deploy.`
              : 'Click anywhere on the map to select coordinates for a new Hazard Zone or Auto-Dispatched Relief Request.'}
          </span>
          <button
            type="button"
            onClick={() => setPinMode(false)}
            className="text-amber-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-[#111827] border border-slate-800/80 rounded-xl overflow-hidden">
          <div ref={containerRef} className="w-full h-[540px]" />
          <div className="px-4 py-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="text-red-400">Red Circle: Critical Hazard</span>
              <span className="text-emerald-400">Green Line: Clear Route</span>
              <span className="text-amber-400">Amber Dashed: Flood Bypass</span>
              <span className="text-red-400">Red Dashed: Blocked Road</span>
            </div>
            <span className="text-amber-400">
              Vehicle GPS: Simulated Telemetry {autoPilot ? '(Auto-Pilot Active)' : ''}
            </span>
          </div>
        </div>

        {/* Right Panel: Click-to-Pin Quick Deploy OR Active Delivery Corridors */}
        {pinMode && pinnedCoords ? (
          <form
            onSubmit={handlePinSubmit}
            className="bg-[#111827] border border-amber-500/40 rounded-xl p-5 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">Deploy at Map Pin</h3>
                  <p className="text-xs font-mono text-sky-400 mt-0.5">
                    {pinnedCoords.lat}, {pinnedCoords.lng}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPinMode(false)}
                  className="text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setPinType('request')}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    pinType === 'request'
                      ? 'bg-sky-500/20 text-sky-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Relief Request
                </button>
                <button
                  type="button"
                  onClick={() => setPinType('hazard')}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    pinType === 'hazard'
                      ? 'bg-red-500/20 text-red-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Hazard Zone
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    {pinType === 'hazard' ? 'Hazard Title' : 'Requester / Camp Officer'}
                  </label>
                  <input
                    required
                    type="text"
                    value={pinTitle}
                    onChange={(e) => setPinTitle(e.target.value)}
                    placeholder={
                      pinType === 'hazard' ? 'e.g. Porur Lake Overflow' : 'e.g. Ward Relief Coordinator'
                    }
                    className="w-full px-3 py-2 text-xs bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Location Name</label>
                  <input
                    required
                    type="text"
                    value={pinLocation}
                    onChange={(e) => setPinLocation(e.target.value)}
                    placeholder="e.g. Guindy Industrial Shelter"
                    className="w-full px-3 py-2 text-xs bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Severity / Urgency</label>
                    <select
                      value={pinSeverity}
                      onChange={(e) => setPinSeverity(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100"
                    >
                      <option value="Critical">Critical</option>
                      <option value="High">High</option>
                      <option value="Moderate">Moderate</option>
                    </select>
                  </div>

                  {pinType === 'hazard' ? (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Disaster Type</label>
                      <select
                        value={pinDisasterType}
                        onChange={(e) => setPinDisasterType(e.target.value)}
                        className="w-full px-2.5 py-2 text-xs bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100"
                      >
                        <option value="Flood">Flood</option>
                        <option value="Cyclone">Cyclone</option>
                        <option value="Earthquake">Earthquake</option>
                        <option value="Landslide">Landslide</option>
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Auto-Dispatch</label>
                      <p className="text-xs text-emerald-400 py-2">7-Agent Swarm ON</p>
                    </div>
                  )}
                </div>

                {pinType === 'hazard' && (
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Impact Radius (km)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0.5"
                      max="10"
                      value={pinRadiusKm}
                      onChange={(e) => setPinRadiusKm(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Operational Details</label>
                  <textarea
                    required
                    rows={3}
                    value={pinDescription}
                    onChange={(e) => setPinDescription(e.target.value)}
                    placeholder="Describe flood depth, stranded civilians, or supply needs..."
                    className="w-full px-3 py-2 text-xs bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={busyAction !== null}
              className="w-full py-2.5 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {pinType === 'hazard'
                ? 'Log Hazard Zone on Map'
                : 'Submit & Auto-Dispatch Swarm'}
            </button>
          </form>
        ) : (
          <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col max-h-[590px]">
            <div className="mb-4">
              <h3 className="text-base font-semibold text-slate-100">Active Delivery Corridors</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Simulate a road blockage to trigger Agent 3 dynamic route reassignment
              </p>
            </div>
            <div className="overflow-y-auto space-y-4 pr-1">
              {data.routes.map((route) => (
                <div
                  key={route.id}
                  className="pb-4 border-b border-slate-800/80 last:border-b-0 last:pb-0 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-100">
                      {route.routeCode}
                    </span>
                    <span
                      className={`font-mono tabular-nums text-xs font-medium ${
                        route.isBlocked
                          ? 'text-red-400'
                          : route.safetyScore >= 85
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {route.isBlocked ? 'BLOCKED' : `Safety ${route.safetyScore}/100`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 font-medium">
                    {route.originName} &rarr; {route.destinationName}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                    <span>{route.distanceKm} km</span>
                    <span aria-hidden="true">·</span>
                    <span>{route.estimatedMinutes} min</span>
                    {route.alternativeUsed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-400">Bypass Active</span>
                      </>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{route.hazardNotes}</p>
                  {!route.isBlocked && (
                    <button
                      type="button"
                      onClick={() => onBlockRoute(route.id)}
                      disabled={busyAction !== null}
                      className="mt-1 px-3 py-1.5 text-xs font-medium text-red-300 bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <ShieldOff className="w-3.5 h-3.5" />
                      {busyAction === `block-${route.id}` ? 'Rerouting...' : 'Simulate Road Blockage'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
