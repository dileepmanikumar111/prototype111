import {
  AlertTriangle,
  ArrowRight,
  CloudRain,
  Download,
  Navigation,
  Package,
  RefreshCw,
  ShieldAlert,
  Truck,
  Wind,
} from 'lucide-react';
import { downloadEocBriefCsv } from '../lib/exportBrief';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ActiveTab, DashboardData } from '../types/resqnet';

interface CommandDashboardProps {
  data: DashboardData;
  onNavigate: (tab: ActiveTab) => void;
  onOptimizeRequest: (requestId: number) => void;
  onAdvanceFleet: () => void;
  onRefreshWeather: () => void;
  busyAction: string | null;
}

const SEVERITY_TEXT: Record<string, string> = {
  Critical: 'text-red-400',
  High: 'text-amber-400',
  Moderate: 'text-sky-400',
  Medium: 'text-sky-400',
  Low: 'text-emerald-400',
};

export function CommandDashboard({
  data,
  onNavigate,
  onOptimizeRequest,
  onAdvanceFleet,
  onRefreshWeather,
  busyAction,
}: CommandDashboardProps) {
  const { summary, emergencies, requests, warehouses, deliveries, weather } = data;

  const warehouseChartData = warehouses.map((w) => {
    const getQty = (t: string) => w.items.find((i) => i.itemType === t)?.quantity ?? 0;
    return {
      name: w.code.replace('WH-', ''),
      fullName: w.name,
      Water: getQty('water'),
      Food: getQty('food'),
      Medicine: getQty('medicine'),
      Blankets: getQty('blankets'),
    };
  });

  const statusCounts = ['Pending', 'Approved', 'Assigned', 'In Transit', 'Delivered'].map((status) => ({
    name: status,
    value: requests.filter((r) => r.status === status).length,
  })).filter((s) => s.value > 0);

  const PIE_COLORS: Record<string, string> = {
    Pending: '#EF4444',
    Approved: '#F59E0B',
    Assigned: '#38BDF8',
    'In Transit': '#0EA5E9',
    Delivered: '#22C55E',
  };

  const pendingUrgent = requests
    .filter((r) => r.status === 'Pending')
    .sort((a, b) => b.priorityScore - a.priorityScore);

  return (
    <div className="space-y-8">
      {/* Weather & Regional Hazard Telemetry Bar */}
      <section className="bg-[#111827] border border-slate-800/80 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-medium text-sky-400">Regional Weather Telemetry</span>
              <span aria-hidden="true">·</span>
              <span>{weather.location}</span>
              <span aria-hidden="true">·</span>
              <span className={weather.source === 'simulated-fallback' ? 'text-amber-400' : 'text-emerald-400'}>
                {weather.sourceLabel}
              </span>
            </div>
            <h2 className="text-lg font-semibold text-slate-100">
              {weather.condition} — Alert Level:{' '}
              <span className={SEVERITY_TEXT[weather.alertLevel] ?? 'text-slate-100'}>
                {weather.alertLevel}
              </span>
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-sm">
            <div>
              <p className="text-xs text-slate-400">Rainfall Rate</p>
              <p className="font-mono tabular-nums text-base font-semibold text-slate-100 flex items-center gap-1.5 mt-0.5">
                <CloudRain className="w-4 h-4 text-sky-400 shrink-0" />
                {weather.rainfallMmHr} mm/h
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Wind Speed</p>
              <p className="font-mono tabular-nums text-base font-semibold text-slate-100 flex items-center gap-1.5 mt-0.5">
                <Wind className="w-4 h-4 text-amber-400 shrink-0" />
                {weather.windKmh} km/h
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Temperature</p>
              <p className="font-mono tabular-nums text-base font-semibold text-slate-100 mt-0.5">
                {weather.temperatureC} °C
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Humidity</p>
              <p className="font-mono tabular-nums text-base font-semibold text-slate-100 mt-0.5">
                {weather.humidityPct}%
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshWeather}
              disabled={busyAction !== null}
              className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#0B1120] hover:bg-slate-800 border border-slate-700 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'weather' ? 'animate-spin' : ''}`} />
              Refresh Weather
            </button>
            <button
              type="button"
              onClick={() => downloadEocBriefCsv(data)}
              className="px-3 py-1.5 text-xs font-medium text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export EOC Brief
            </button>
          </div>
        </div>
      </section>

      {/* Primary KPI Grid — 6 Command Metrics */}
      <section aria-label="Operational metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Active Emergencies</span>
            <ShieldAlert className="w-4 h-4 text-red-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono tabular-nums text-3xl font-semibold text-slate-50">
              {summary.activeEmergencies}
            </span>
            <span className="text-xs text-red-400">
              {summary.criticalAlerts} Critical · {summary.affectedPopulation.toLocaleString()} affected
            </span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Pending Relief Requests</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono tabular-nums text-3xl font-semibold text-slate-50">
              {summary.pendingRequests}
            </span>
            <span className="text-xs text-slate-400">
              {requests.length} total requests logged
            </span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Available Rescue Vehicles</span>
            <Truck className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono tabular-nums text-3xl font-semibold text-slate-50">
              {summary.availableVehicles}
              <span className="text-lg text-slate-500">/{summary.totalVehicles}</span>
            </span>
            <span className="text-xs text-sky-400">
              {summary.activeDeliveries} in transit (simulated GPS)
            </span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Completed Deliveries</span>
            <Navigation className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono tabular-nums text-3xl font-semibold text-slate-50">
              {summary.completedDeliveries}
            </span>
            <span className="text-xs text-emerald-400">
              {deliveries.length} total relief dispatches
            </span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Warehouse Inventory Pool</span>
            <Package className="w-4 h-4 text-sky-400" />
          </div>
          <div className="mt-3 flex items-baseline gap-3">
            <span className="font-mono tabular-nums text-3xl font-semibold text-slate-50">
              {summary.totalInventoryUnits.toLocaleString()}
            </span>
            <span className={`text-xs ${summary.lowStockWarnings > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
              {summary.lowStockWarnings} low-stock alerts across {warehouses.length} hubs
            </span>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Affected Hazard Zones</span>
            <ShieldAlert className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="font-mono tabular-nums text-3xl font-semibold text-slate-50">
              {summary.affectedLocations}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('map')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Live Map
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Analytics Row */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[#111827] border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-slate-100">Warehouse Relief Stock by Depot</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Live inventory levels across water, food rations, trauma kits, and blankets
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('warehouses')}
              className="text-xs font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Manage Stock
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={warehouseChartData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#94A3B8" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    color: '#F1F5F9',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="Water" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Food" fill="#22C55E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Medicine" fill="#EF4444" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Blankets" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col">
          <div className="mb-3">
            <h3 className="text-base font-semibold text-slate-100">Request Pipeline Status</h3>
            <p className="text-xs text-slate-400 mt-0.5">Distribution across lifecycle stages</p>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusCounts}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {statusCounts.map((entry) => (
                    <Cell key={entry.name} fill={PIE_COLORS[entry.name] ?? '#64748B'} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    color: '#F1F5F9',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 pt-2 border-t border-slate-800/80 text-xs">
            {statusCounts.map((s) => (
              <div key={s.name} className="flex items-center justify-between">
                <span className="text-slate-300">{s.name}</span>
                <span className="font-mono tabular-nums font-medium text-slate-100">{s.value}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Active Alerts & Pending Autonomous Dispatch Queue */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-100">Active Disaster Zones</h3>
            <span className="text-xs text-slate-400">Monitored by Agent 1</span>
          </div>
          <div className="divide-y divide-slate-800/80">
            {emergencies.filter((e) => e.status === 'Active').map((emg) => (
              <div key={emg.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono text-slate-300">{emg.code}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`font-semibold ${SEVERITY_TEXT[emg.severity] ?? 'text-slate-200'}`}>
                        {emg.severity} {emg.disasterType}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{emg.dataSource === 'simulated' ? 'Simulated Sensor' : 'Live Feed'}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-100">{emg.title}</p>
                    <p className="text-xs text-slate-400 leading-relaxed">{emg.description}</p>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums text-xs text-slate-300 space-y-1">
                    <p>{emg.waterLevelM.toFixed(2)}m water</p>
                    <p className="text-slate-400">{emg.rainfallMm}mm rain</p>
                    <p className="text-slate-400">{emg.affectedPopulation.toLocaleString()} ppl</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#111827] border border-slate-800/80 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-slate-100">Active Relief Operations</h3>
            <button
              type="button"
              onClick={onAdvanceFleet}
              disabled={busyAction !== null}
              className="px-3 py-1.5 text-xs font-medium text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'advance' ? 'Updating...' : 'Advance Fleet Telemetry'}
            </button>
          </div>

          {pendingUrgent.length > 0 && (
            <div className="mb-4 pb-4 border-b border-slate-800/80 space-y-3">
              <p className="text-xs font-medium text-amber-400">
                Awaiting Autonomous Dispatch ({pendingUrgent.length})
              </p>
              {pendingUrgent.slice(0, 2).map((req) => (
                <div key={req.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-100 truncate">
                      {req.requestCode} — {req.locationName}
                    </p>
                    <p className="text-xs text-slate-400 truncate">
                      Priority {req.priorityScore}/100 · {req.urgency} · {req.requiredSupplies.water} water, {req.requiredSupplies.food} food
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOptimizeRequest(req.id)}
                    disabled={busyAction !== null}
                    className="px-3 py-1.5 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === `opt-${req.id}` ? 'Dispatching...' : 'Auto-Dispatch'}
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="divide-y divide-slate-800/80">
            {deliveries.slice(0, 4).map((del) => (
              <div key={del.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-medium text-slate-100">{del.deliveryCode}</span>
                    <span className="text-slate-500">·</span>
                    <span
                      className={`text-xs font-medium ${
                        del.status === 'Delivered'
                          ? 'text-emerald-400'
                          : del.status === 'Rerouted'
                            ? 'text-amber-400'
                            : 'text-sky-400'
                      }`}
                    >
                      {del.status}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-slate-300">
                    {del.progressPct}% {del.etaMinutes > 0 ? `· ETA ${del.etaMinutes}m` : '· Arrived'}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      del.status === 'Delivered'
                        ? 'bg-emerald-500'
                        : del.status === 'Rerouted'
                          ? 'bg-amber-500'
                          : 'bg-sky-500'
                    }`}
                    style={{ width: `${del.progressPct}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400 line-clamp-2">{del.decisionSummary}</p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
