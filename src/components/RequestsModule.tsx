import { useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, Plus, Sparkles, CheckCircle2 } from 'lucide-react';
import type { DashboardData, SupplyBundle } from '../types/resqnet';

interface RequestsModuleProps {
  data: DashboardData;
  onCreateRequest: (payload: {
    requesterName: string;
    locationName: string;
    latitude: number;
    longitude: number;
    description: string;
    urgency: string;
    requiredSupplies: SupplyBundle;
    autoDispatch: boolean;
  }) => Promise<void>;
  onOptimizeRequest: (requestId: number) => Promise<void>;
  onUpdateStatus: (requestId: number, status: string) => Promise<void>;
  busyAction: string | null;
}

const LOCATION_PRESETS = [
  { name: 'Perumbakkam Relief Camp', lat: 12.9056, lng: 80.1892 },
  { name: 'Adyar Riverfront Shelter', lat: 13.0064, lng: 80.2565 },
  { name: 'T. Nagar Flooded School', lat: 13.0418, lng: 80.2341 },
  { name: 'Sholinganallur Community Hall', lat: 12.9010, lng: 80.2279 },
];

const STATUS_OPTIONS = ['All', 'Pending', 'Approved', 'Assigned', 'In Transit', 'Delivered'];

export function RequestsModule({
  data,
  onCreateRequest,
  onOptimizeRequest,
  onUpdateStatus,
  busyAction,
}: RequestsModuleProps) {
  const [filter, setFilter] = useState('All');
  const [showForm, setShowForm] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(data.requests[0]?.id ?? null);

  const [requesterName, setRequesterName] = useState('');
  const [locationName, setLocationName] = useState(LOCATION_PRESETS[0].name);
  const [latitude, setLatitude] = useState(String(LOCATION_PRESETS[0].lat));
  const [longitude, setLongitude] = useState(String(LOCATION_PRESETS[0].lng));
  const [description, setDescription] = useState('');
  const [urgency, setUrgency] = useState('Critical');
  const [autoDispatch, setAutoDispatch] = useState(true);
  const [supplies, setSupplies] = useState<SupplyBundle>({
    food: 150,
    water: 200,
    medicine: 50,
    blankets: 80,
    equipment: 15,
  });

  const filteredRequests = data.requests.filter((r) =>
    filter === 'All' ? true : r.status === filter,
  );

  const handlePresetChange = (presetName: string) => {
    const found = LOCATION_PRESETS.find((p) => p.name === presetName);
    if (found) {
      setLocationName(found.name);
      setLatitude(String(found.lat));
      setLongitude(String(found.lng));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onCreateRequest({
      requesterName: requesterName.trim(),
      locationName: locationName.trim(),
      latitude: Number(latitude),
      longitude: Number(longitude),
      description: description.trim(),
      urgency,
      requiredSupplies: supplies,
      autoDispatch,
    });
    setRequesterName('');
    setDescription('');
    setShowForm(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Emergency Requests &amp; Delivery Optimization
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Submit distress requests, inspect priority triage, and trigger autonomous 7-agent dispatch
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {showForm ? 'Close Form' : 'New Emergency Request'}
        </button>
      </div>

      {/* Create Emergency Request Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#111827] border border-slate-800/80 rounded-xl p-6 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-800/80">
            <h3 className="text-base font-semibold text-slate-100">Log Incoming Relief Request</h3>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-400">Quick location:</span>
              {LOCATION_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => handlePresetChange(p.name)}
                  className="text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline cursor-pointer"
                >
                  {p.name.split(' ')[0]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Requester / Camp Officer</label>
              <input
                required
                type="text"
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                placeholder="e.g. Dr. Priya Raman (Relief Post)"
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Affected Location</label>
              <input
                required
                type="text"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Coordinates (Lat / Lng)</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  type="number"
                  step="0.0001"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                />
                <input
                  required
                  type="number"
                  step="0.0001"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm font-mono bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Reported Urgency</label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
              >
                <option value="Critical">Critical (Life-Threatening)</option>
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Situation Description</label>
            <textarea
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe trapped civilians, medical needs, flood depth, or shelter headcount..."
              className="w-full px-3 py-2 text-sm bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {(
              [
                ['food', 'Food Packs'],
                ['water', 'Water Cans (20L)'],
                ['medicine', 'Medical Kits'],
                ['blankets', 'Blankets'],
                ['equipment', 'Rescue Gear'],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs text-slate-400 mb-1">{label}</label>
                <input
                  type="number"
                  min={0}
                  max={10000}
                  value={supplies[key]}
                  onChange={(e) =>
                    setSupplies((prev) => ({ ...prev, [key]: Math.max(0, Number(e.target.value) || 0) }))
                  }
                  className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoDispatch}
                onChange={(e) => setAutoDispatch(e.target.checked)}
                className="rounded border-slate-600 bg-[#0B1120] text-sky-400"
              />
              Run autonomous 7-agent warehouse, route &amp; vehicle dispatch immediately on submit
            </label>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction !== null}
                className="px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'create-request' ? 'Processing Swarm...' : 'Submit Emergency Request'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Segmented Status Filter */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111827] border border-slate-800 rounded-lg w-fit">
        {STATUS_OPTIONS.map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setFilter(status)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filter === status
                ? 'bg-sky-500/20 text-sky-300'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {/* Request Queue + Expandable Explainable Decision Breakdown */}
      <div className="bg-[#111827] border border-slate-800/80 rounded-xl divide-y divide-slate-800/80">
        {filteredRequests.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-400">
            No emergency requests match the selected filter.
          </div>
        ) : (
          filteredRequests.map((req) => {
            const linkedDelivery = data.deliveries.find((d) => d.requestId === req.id);
            const linkedVehicle = linkedDelivery?.vehicleId
              ? data.vehicles.find((v) => v.id === linkedDelivery.vehicleId)
              : undefined;
            const linkedWarehouse = linkedDelivery?.warehouseId
              ? data.warehouses.find((w) => w.id === linkedDelivery.warehouseId)
              : undefined;
            const isExpanded = expandedId === req.id;

            return (
              <div key={req.id} className="p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono font-semibold text-slate-200">{req.requestCode}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-semibold ${
                          req.urgency === 'Critical'
                            ? 'text-red-400'
                            : req.urgency === 'High'
                              ? 'text-amber-400'
                              : 'text-sky-400'
                        }`}
                      >
                        {req.urgency} (Score {req.priorityScore}/100)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          req.status === 'Delivered'
                            ? 'text-emerald-400 font-medium'
                            : req.status === 'In Transit'
                              ? 'text-sky-400 font-medium'
                              : 'text-amber-300 font-medium'
                        }
                      >
                        {req.status}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{req.requesterName}</span>
                    </div>

                    <h3 className="text-base font-semibold text-slate-100">{req.locationName}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{req.description}</p>

                    <div className="flex flex-wrap items-center gap-3 pt-1 font-mono tabular-nums text-xs text-slate-300">
                      <span>Food: {req.requiredSupplies.food}</span>
                      <span className="text-slate-600">/</span>
                      <span>Water: {req.requiredSupplies.water}</span>
                      <span className="text-slate-600">/</span>
                      <span>Medicine: {req.requiredSupplies.medicine}</span>
                      <span className="text-slate-600">/</span>
                      <span>Blankets: {req.requiredSupplies.blankets}</span>
                      <span className="text-slate-600">/</span>
                      <span>Equipment: {req.requiredSupplies.equipment}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    {req.status === 'Pending' && (
                      <button
                        type="button"
                        onClick={() => onOptimizeRequest(req.id)}
                        disabled={busyAction !== null}
                        className="px-3.5 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {busyAction === `opt-${req.id}` ? 'Optimizing...' : 'Auto-Optimize & Dispatch'}
                      </button>
                    )}

                    <select
                      aria-label={`Change status for ${req.requestCode}`}
                      value={req.status}
                      onChange={(e) => onUpdateStatus(req.id, e.target.value)}
                      disabled={busyAction !== null}
                      className="px-2.5 py-2 text-xs bg-[#0B1120] border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-sky-400"
                    >
                      {['Pending', 'Approved', 'Assigned', 'In Transit', 'Delivered'].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : req.id)}
                      className="px-3 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 border border-slate-700 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Decision Trace
                      {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Explainable AI Decision Trail */}
                {isExpanded && (
                  <div className="pt-4 border-t border-slate-800/80 space-y-4">
                    <div className="text-xs text-slate-300">
                      <span className="font-semibold text-sky-400">Agent 5 Triage Rationale: </span>
                      {req.aiReasoning || 'Scored by Emergency Request Prioritization Agent.'}
                    </div>

                    {linkedDelivery ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300 font-mono tabular-nums">
                          <span className="text-emerald-400 font-semibold">{linkedDelivery.deliveryCode}</span>
                          <span>·</span>
                          <span>Hub: {linkedWarehouse?.name ?? 'Assigned Hub'}</span>
                          <span>·</span>
                          <span>Unit: {linkedVehicle?.vehicleCode ?? 'Completed / Released'}</span>
                          <span>·</span>
                          <span>Progress: {linkedDelivery.progressPct}%</span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                          {(linkedDelivery.decisionSteps ?? []).map((step) => (
                            <div
                              key={`${linkedDelivery.id}-${step.step}`}
                              className="p-3.5 bg-[#0B1120] border border-slate-800 rounded-lg space-y-1"
                            >
                              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-400">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {step.step}. {step.agent}
                                </span>
                              </div>
                              <p className="text-xs font-medium text-slate-100">{step.action}</p>
                              <p className="text-xs text-slate-400 leading-relaxed">{step.detail}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-amber-400">
                        Not yet dispatched. Click &ldquo;Auto-Optimize &amp; Dispatch&rdquo; to execute the full warehouse, route, and vehicle optimization swarm.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
