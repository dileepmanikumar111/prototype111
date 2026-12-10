import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  ExternalLink,
  HeartPulse,
  LocateFixed,
  PhoneCall,
  Search,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import type { DashboardData } from '../types/resqnet';

interface PublicPortalProps {
  data: DashboardData;
  onRefreshDashboard: () => Promise<void>;
}

interface SosConfirmation {
  trackingCode: string;
  urgency: string;
  priorityScore: number;
  deliveryCode: string;
  etaMinutes: number;
  status: string;
  summary: string;
}

interface TrackingResult {
  trackingCode: string;
  locationName: string;
  urgency: string;
  priorityScore: number;
  status: string;
  createdAt: string;
  delivery: {
    deliveryCode: string;
    status: string;
    progressPct: number;
    etaMinutes: number;
    decisionSummary: string;
    vehicleType: string;
    vehicleCode: string;
    warehouseName: string;
    safetyScore: number;
  } | null;
}

const NEIGHBORHOODS = [
  { name: 'Velachery & Pallikaranai', lat: 12.9791, lng: 80.2185 },
  { name: 'Saidapet & Kotturpuram', lat: 13.0213, lng: 80.2231 },
  { name: 'Mudichur & West Tambaram', lat: 12.9114, lng: 80.0689 },
  { name: 'Ennore Coastal Sector', lat: 13.2082, lng: 80.3121 },
  { name: 'Adyar & Besant Nagar', lat: 13.0012, lng: 80.2565 },
  { name: 'Chromepet & Pallavaram', lat: 12.9516, lng: 80.1462 },
  { name: 'Anna Nagar & Ambattur', lat: 13.0952, lng: 80.1945 },
];

const EMERGENCY_HELPLINES = [
  { label: 'All-in-One National Emergency', number: '112', detail: 'Police, Fire, Medical & Disaster' },
  { label: 'State Disaster Management', number: '1070', detail: '24x7 Flood & Cyclone Control Room' },
  { label: 'District Emergency Helpline', number: '1077', detail: 'Local Shelter & Boat Rescue' },
  { label: 'Emergency Medical Ambulance', number: '108', detail: 'Free Rapid Trauma Response' },
  { label: 'Fire & Rescue Services', number: '101', detail: 'Collapse & Submerged Vehicle Rescue' },
  { label: 'Child & Women Safety', number: '1098', detail: 'Priority Family Evacuation Assistance' },
];

const CHECKLIST_ITEMS: Record<'flood' | 'cyclone' | 'earthquake', Array<{ id: string; text: string }>> = {
  flood: [
    { id: 'f1', text: 'Store at least 3 days of clean drinking water (4L per person/day).' },
    { id: 'f2', text: 'Move medicines, IDs, and cash into a sealed waterproof pouch.' },
    { id: 'f3', text: 'Switch off main electrical breakers if water enters ground-floor rooms.' },
    { id: 'f4', text: 'Avoid walking or driving through moving water deeper than ankle level.' },
    { id: 'f5', text: 'Charge power banks and keep emergency flashlight within reach.' },
  ],
  cyclone: [
    { id: 'c1', text: 'Secure loose outdoor sheets, planters, and overhead tank lids.' },
    { id: 'c2', text: 'Stay away from glass windows and coastal roads during peak wind gusts.' },
    { id: 'c3', text: 'Keep ready-to-eat dry rations and infant formula stocked for 72 hours.' },
    { id: 'c4', text: 'Do not touch fallen power lines or wet electrical poles after the storm.' },
    { id: 'c5', text: 'Confirm nearest elevated civic shelter before landfall.' },
  ],
  earthquake: [
    { id: 'e1', text: 'Practice Drop, Cover, and Hold On under sturdy furniture during shaking.' },
    { id: 'e2', text: 'Evacuate via stairs (never elevators) once primary shaking stops.' },
    { id: 'e3', text: 'Move to an open assembly ground clear of buildings and power lines.' },
    { id: 'e4', text: 'Check for gas leaks before turning on lights or stove flames.' },
    { id: 'e5', text: 'Expect aftershocks and keep shoes + first-aid kit accessible.' },
  ],
};

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(a))) * 10) / 10;
}

export function PublicPortal({ data, onRefreshDashboard }: PublicPortalProps) {
  // Citizen Location & Safety Checker
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number; label: string }>({
    lat: NEIGHBORHOODS[0].lat,
    lng: NEIGHBORHOODS[0].lng,
    label: NEIGHBORHOODS[0].name,
  });
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  // Public SOS Form
  const [citizenName, setCitizenName] = useState('');
  const [sosCategory, setSosCategory] = useState('Flood / Trapped');
  const [peopleCount, setPeopleCount] = useState('4');
  const [sosDetails, setSosDetails] = useState('');
  const [submittingSos, setSubmittingSos] = useState(false);
  const [sosError, setSosError] = useState<string | null>(null);
  const [sosReceipt, setSosReceipt] = useState<SosConfirmation | null>(null);

  // Live Tracking Lookup
  const [trackInput, setTrackInput] = useState(data.requests[0]?.requestCode ?? 'REQ-8801');
  const [trackingResult, setTrackingResult] = useState<TrackingResult | null>(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);

  // Interactive Survival Checklist (saved in localStorage)
  const [guideType, setGuideType] = useState<'flood' | 'cyclone' | 'earthquake'>('flood');
  const [checkedIds, setCheckedIds] = useState<string[]>(() => {
    try {
      const saved = window.localStorage.getItem('resqnet_citizen_checklist');
      return saved ? (JSON.parse(saved) as string[]) : ['f1', 'f2'];
    } catch {
      return ['f1', 'f2'];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem('resqnet_citizen_checklist', JSON.stringify(checkedIds));
    } catch {
      // Ignore storage quota errors
    }
  }, [checkedIds]);

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Browser GPS not supported — select your neighborhood below.');
      return;
    }
    setGeoStatus('Locating your current position...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        setUserCoords({ lat, lng, label: `My GPS Location (${lat}, ${lng})` });
        setGeoStatus('Live device GPS locked.');
      },
      () => {
        setGeoStatus('Location permission declined — using selected neighborhood coordinates.');
      },
      { enableHighAccuracy: true, timeout: 6000 },
    );
  };

  // Compute live danger-zone exposure & nearest operational relief hubs
  const nearbyHazards = useMemo(() => {
    return data.emergencies
      .filter((e) => e.status === 'Active')
      .map((e) => {
        const distKm = haversineKm(userCoords.lat, userCoords.lng, e.latitude, e.longitude);
        return { ...e, distKm, insideZone: distKm <= e.radiusKm };
      })
      .sort((a, b) => a.distKm - b.distKm);
  }, [data.emergencies, userCoords]);

  const nearestHubs = useMemo(() => {
    return data.warehouses
      .map((w) => ({
        ...w,
        distKm: haversineKm(userCoords.lat, userCoords.lng, w.latitude, w.longitude),
      }))
      .sort((a, b) => a.distKm - b.distKm);
  }, [data.warehouses, userCoords]);

  const insideDanger = nearbyHazards.find((h) => h.insideZone);

  const handleSosSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmittingSos(true);
    setSosError(null);
    try {
      const res = await fetch('/api/public/sos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          citizenName: citizenName.trim(),
          locationName: userCoords.label,
          latitude: userCoords.lat,
          longitude: userCoords.lng,
          category: sosCategory,
          peopleCount: Number(peopleCount) || 4,
          details: sosDetails.trim(),
        }),
      });
      const body = (await res.json()) as SosConfirmation & { error?: string };
      if (!res.ok) {
        throw new Error(body.error ?? 'Could not submit SOS request.');
      }
      setSosReceipt(body);
      setTrackInput(body.trackingCode);
      setCitizenName('');
      setSosDetails('');
      await onRefreshDashboard();
      void handleTrackLookup(body.trackingCode);
    } catch (err) {
      setSosError(err instanceof Error ? err.message : 'Unable to send SOS right now.');
    } finally {
      setSubmittingSos(false);
    }
  };

  const handleTrackLookup = async (codeOverride?: string) => {
    const code = (codeOverride ?? trackInput).trim().toUpperCase();
    if (!code) return;
    setTrackingLoading(true);
    setTrackingError(null);
    try {
      const res = await fetch(`/api/public/track/${encodeURIComponent(code)}`);
      const body = (await res.json()) as TrackingResult & { error?: string };
      if (!res.ok) {
        setTrackingResult(null);
        throw new Error(body.error ?? 'Tracking code not found.');
      }
      setTrackingResult(body);
    } catch (err) {
      setTrackingError(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setTrackingLoading(false);
    }
  };

  const toggleChecklist = (id: string) => {
    setCheckedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const activeGuideList = CHECKLIST_ITEMS[guideType];
  const checkedInGuide = activeGuideList.filter((i) => checkedIds.includes(i.id)).length;

  return (
    <div className="space-y-8">
      {/* Citizen Safety Hero & Instant Location Safety Check */}
      <section className="bg-[#111827] border border-slate-800/80 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-sky-400">
              Public Citizen Safety &amp; Emergency Relief Portal · Open Access
            </p>
            <h2 className="text-2xl font-bold text-slate-50">
              Check Danger Zones, Find Safe Relief Hubs &amp; Request Rescue
            </h2>
            <p className="text-sm text-slate-300 max-w-2xl">
              Anyone affected by floods, cyclones, or earthquakes can check local hazard alerts, locate stocked shelters, send an SOS directly to the RESQNET rescue swarm, and track aid arrival in real time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              aria-label="Select neighborhood"
              value={userCoords.label}
              onChange={(e) => {
                const match = NEIGHBORHOODS.find((n) => n.name === e.target.value);
                if (match) {
                  setUserCoords({ lat: match.lat, lng: match.lng, label: match.name });
                  setGeoStatus(null);
                }
              }}
              className="px-3 py-2 text-xs bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
            >
              {NEIGHBORHOODS.map((n) => (
                <option key={n.name} value={n.name}>
                  {n.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleUseBrowserGps}
              className="px-3.5 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LocateFixed className="w-3.5 h-3.5" />
              Use My GPS
            </button>
          </div>
        </div>

        {geoStatus && <p className="text-xs text-sky-400">{geoStatus}</p>}

        {/* Instant Safety Status Strip */}
        <div
          className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-4 ${
            insideDanger
              ? 'bg-red-500/10 border-red-500/35'
              : 'bg-emerald-500/10 border-emerald-500/30'
          }`}
        >
          <div className="flex items-start gap-3">
            {insideDanger ? (
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className={`text-sm font-semibold ${insideDanger ? 'text-red-300' : 'text-emerald-300'}`}>
                {insideDanger
                  ? `Active ${insideDanger.severity} ${insideDanger.disasterType} Alert in Your Area — ${insideDanger.title}`
                  : `Outside Active Hazard Perimeters (${userCoords.label})`}
              </p>
              <p className="text-xs text-slate-300">
                {insideDanger
                  ? `${insideDanger.description} Water depth: ${insideDanger.waterLevelM}m · Rainfall: ${insideDanger.rainfallMm}mm. Nearest stocked hub is ${nearestHubs[0]?.name} (${nearestHubs[0]?.distKm} km away).`
                  : `Nearest active hazard is ${nearbyHazards[0]?.locationName ?? 'none'} (${nearbyHazards[0]?.distKm ?? 0} km away). Keep emergency supplies ready and monitor regional weather (${data.weather.condition}).`}
              </p>
            </div>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
            {userCoords.lat.toFixed(4)}, {userCoords.lng.toFixed(4)}
          </div>
        </div>
      </section>

      {/* Main Public Two-Column Grid: SOS Dispatch + Live Rescue Tracker */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Citizen SOS Emergency Request Form */}
        <section className="bg-[#111827] border border-slate-800/80 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Siren className="w-5 h-5 text-red-400 shrink-0" />
            <div>
              <h3 className="text-base font-semibold text-slate-100">
                Request Immediate Rescue or Relief Supplies (SOS)
              </h3>
              <p className="text-xs text-slate-400">
                No sign-in required · Routed directly to RESQNET&apos;s autonomous 7-agent dispatch swarm
              </p>
            </div>
          </div>

          <form onSubmit={handleSosSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Your Name / Household</label>
                <input
                  required
                  type="text"
                  value={citizenName}
                  onChange={(e) => setCitizenName(e.target.value)}
                  placeholder="e.g. Arunachalam Family"
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Emergency Type</label>
                <select
                  value={sosCategory}
                  onChange={(e) => setSosCategory(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                >
                  <option value="Flood / Trapped">Flood / People Trapped</option>
                  <option value="Medical Emergency">Medical / Infants / Elderly Care</option>
                  <option value="Food & Drinking Water">Drinking Water &amp; Food Rations</option>
                  <option value="Cyclone / Shelter">Cyclone Shelter &amp; Blankets</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Your Location</label>
                <input
                  required
                  type="text"
                  value={userCoords.label}
                  onChange={(e) => setUserCoords((prev) => ({ ...prev, label: e.target.value }))}
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">People Needing Help</label>
                <input
                  required
                  type="number"
                  min={1}
                  max={2000}
                  value={peopleCount}
                  onChange={(e) => setPeopleCount(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">
                Landmarks, Floor Level &amp; Special Needs (Optional)
              </label>
              <textarea
                rows={2}
                value={sosDetails}
                onChange={(e) => setSosDetails(e.target.value)}
                placeholder="e.g. Second floor apartment near bus stand, 2 elderly residents need insulin & drinking water..."
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
              />
            </div>

            {sosError && <p className="text-xs text-red-400">{sosError}</p>}

            <button
              type="submit"
              disabled={submittingSos}
              className="w-full py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {submittingSos ? 'Dispatching Rescue Swarm...' : 'Send SOS to Rescue Command'}
            </button>
          </form>

          {sosReceipt && (
            <div className="p-4 bg-emerald-500/10 border border-emerald-500/35 rounded-xl space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  SOS Confirmed &amp; Dispatched
                </span>
                <span className="font-mono font-bold text-slate-100">{sosReceipt.trackingCode}</span>
              </div>
              <p className="text-slate-200">{sosReceipt.summary}</p>
              <p className="font-mono tabular-nums text-sky-300">
                Delivery {sosReceipt.deliveryCode} · ETA ~{sosReceipt.etaMinutes} min · Save your tracking code {sosReceipt.trackingCode}
              </p>
            </div>
          )}
        </section>

        {/* Live Relief Mission Tracker */}
        <section className="bg-[#111827] border border-slate-800/80 rounded-xl p-6 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <Search className="w-5 h-5 text-sky-400 shrink-0" />
              <div>
                <h3 className="text-base font-semibold text-slate-100">
                  Track Your Rescue or Relief Delivery
                </h3>
                <p className="text-xs text-slate-400">
                  Enter your SOS or Request Tracking Code to monitor real-time dispatch progress and ETA
                </p>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={trackInput}
                onChange={(e) => setTrackInput(e.target.value)}
                placeholder="e.g. REQ-8801 or SOS-4821"
                className="flex-1 px-3.5 py-2 text-sm font-mono uppercase bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => void handleTrackLookup()}
                disabled={trackingLoading}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {trackingLoading ? 'Checking...' : 'Track Status'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Active public missions:</span>
              {data.requests.slice(0, 4).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setTrackInput(r.requestCode);
                    void handleTrackLookup(r.requestCode);
                  }}
                  className="font-mono text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline cursor-pointer"
                >
                  {r.requestCode}
                </button>
              ))}
            </div>

            {trackingError && <p className="text-xs text-red-400">{trackingError}</p>}

            {trackingResult ? (
              <div className="p-4 bg-[#0B1120] border border-slate-800 rounded-xl space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-sky-400">
                    {trackingResult.trackingCode}
                  </span>
                  <span className="font-semibold text-emerald-400">{trackingResult.status}</span>
                </div>
                <p className="text-sm font-semibold text-slate-100">{trackingResult.locationName}</p>
                {trackingResult.delivery ? (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-300">
                      <span>
                        {trackingResult.delivery.vehicleType} ({trackingResult.delivery.vehicleCode})
                      </span>
                      <span>
                        {trackingResult.delivery.progressPct}% ·{' '}
                        {trackingResult.delivery.etaMinutes > 0
                          ? `ETA ${trackingResult.delivery.etaMinutes} min`
                          : 'Delivered'}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          trackingResult.delivery.status === 'Delivered'
                            ? 'bg-emerald-500'
                            : 'bg-sky-500'
                        }`}
                        style={{ width: `${trackingResult.delivery.progressPct}%` }}
                      />
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Dispatched from <strong className="text-slate-200">{trackingResult.delivery.warehouseName}</strong> (Route Safety {trackingResult.delivery.safetyScore}/100).{' '}
                      {trackingResult.delivery.decisionSummary}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-amber-300">
                    Request prioritized ({trackingResult.urgency}, Score {trackingResult.priorityScore}/100) and queued for next available rescue unit.
                  </p>
                )}
              </div>
            ) : (
              <div className="p-5 bg-[#0B1120] border border-slate-800/70 rounded-xl text-xs text-slate-400 leading-relaxed">
                Click any active mission code above or enter your personal SOS code to view live convoy progress, vehicle type, and estimated arrival time.
              </div>
            )}
          </div>

          {/* Emergency Helplines Strip */}
          <div className="pt-4 border-t border-slate-800/80 space-y-2.5">
            <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <PhoneCall className="w-3.5 h-3.5 text-emerald-400" />
              24x7 Verified Emergency Helplines
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              {EMERGENCY_HELPLINES.map((h) => (
                <div key={h.number} className="p-2.5 bg-[#0B1120] border border-slate-800/80 rounded-lg">
                  <p className="font-mono font-bold text-base text-sky-400">{h.number}</p>
                  <p className="font-medium text-slate-200 truncate">{h.label}</p>
                  <p className="text-[11px] text-slate-400 truncate">{h.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Nearest Stocked Relief Hubs + Interactive Survival Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-[#111827] border border-slate-800/80 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Compass className="w-4 h-4 text-sky-400" />
              <h3 className="text-base font-semibold text-slate-100">
                Nearest Relief Hubs &amp; Open Supply Centers
              </h3>
            </div>
            <span className="text-xs text-slate-400">Sorted by distance from {userCoords.label}</span>
          </div>

          <div className="divide-y divide-slate-800/70">
            {nearestHubs.map((hub) => {
              const water = hub.items.find((i) => i.itemType === 'water')?.quantity ?? 0;
              const food = hub.items.find((i) => i.itemType === 'food')?.quantity ?? 0;
              const med = hub.items.find((i) => i.itemType === 'medicine')?.quantity ?? 0;
              const osmUrl = `https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${encodeURIComponent(
                `${userCoords.lat},${userCoords.lng};${hub.latitude},${hub.longitude}`,
              )}`;

              return (
                <div
                  key={hub.id}
                  className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono font-semibold text-sky-400">{hub.distKm} km away</span>
                      <span aria-hidden="true">·</span>
                      <span className={hub.status === 'Low Stock' ? 'text-amber-400' : 'text-emerald-400'}>
                        {hub.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{hub.region}</span>
                    </div>
                    <p className="text-sm font-semibold text-slate-100">{hub.name}</p>
                    <p className="text-xs font-mono tabular-nums text-slate-300">
                      Water: {water.toLocaleString()} cans · Food: {food.toLocaleString()} packs · Medical: {med.toLocaleString()} kits
                    </p>
                  </div>

                  <a
                    href={osmUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 text-xs font-medium text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    Get Directions
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              );
            })}
          </div>
        </section>

        {/* Interactive Citizen Safety Checklist */}
        <section className="bg-[#111827] border border-slate-800/80 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <HeartPulse className="w-4 h-4 text-emerald-400" />
              Safety Checklist
            </h3>
            <span className="font-mono tabular-nums text-xs text-emerald-400">
              {checkedInGuide}/{activeGuideList.length} ready
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B1120] border border-slate-800 rounded-lg">
            {(['flood', 'cyclone', 'earthquake'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setGuideType(t)}
                className={`py-1.5 text-xs font-medium capitalize rounded-md cursor-pointer ${
                  guideType === t
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <ul className="space-y-2.5 text-xs">
            {activeGuideList.map((item) => {
              const done = checkedIds.includes(item.id);
              return (
                <li key={item.id}>
                  <label className="flex items-start gap-2.5 cursor-pointer text-slate-300 hover:text-slate-100">
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => toggleChecklist(item.id)}
                      className="mt-0.5 rounded border-slate-600 bg-[#0B1120] text-emerald-400"
                    />
                    <span className={done ? 'line-through text-slate-500' : ''}>{item.text}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>
      </div>
    </div>
  );
}
