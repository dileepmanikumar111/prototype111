import { Navigation, Fuel } from 'lucide-react';
import type { DashboardData } from '../types/resqnet';

interface VehiclesModuleProps {
  data: DashboardData;
  onUpdateVehicleStatus: (vehicleId: number, status: string) => Promise<void>;
  onAdvanceFleet: () => Promise<void>;
  busyAction: string | null;
}

export function VehiclesModule({
  data,
  onUpdateVehicleStatus,
  onAdvanceFleet,
  busyAction,
}: VehiclesModuleProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">Fleet &amp; Vehicle Management</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Tracked by Agent 4 · Coordinates use clearly labeled simulated GPS telemetry
          </p>
        </div>

        <button
          type="button"
          onClick={onAdvanceFleet}
          disabled={busyAction !== null}
          className="px-4 py-2 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <Navigation className="w-3.5 h-3.5" />
          {busyAction === 'advance' ? 'Advancing Telemetry...' : 'Advance Fleet Telemetry'}
        </button>
      </div>

      <div className="bg-[#111827] border border-slate-800/80 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                <th className="py-3.5 px-5 font-medium">Vehicle ID</th>
                <th className="py-3.5 px-4 font-medium">Type &amp; Designation</th>
                <th className="py-3.5 px-4 font-medium">Current Position (Simulated)</th>
                <th className="py-3.5 px-4 font-medium">Assigned Delivery</th>
                <th className="py-3.5 px-4 font-medium text-right">Capacity &amp; Fuel</th>
                <th className="py-3.5 px-5 font-medium text-right">Availability</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {data.vehicles.map((veh) => {
                const activeDelivery = data.deliveries.find(
                  (d) => d.vehicleId === veh.id && d.status !== 'Delivered',
                );
                const homeHub = data.warehouses.find((w) => w.id === veh.warehouseId);

                return (
                  <tr key={veh.id} className="hover:bg-slate-800/30 transition-colors">
                    <td className="py-4 px-5 font-mono font-semibold text-slate-100 whitespace-nowrap">
                      {veh.vehicleCode}
                    </td>
                    <td className="py-4 px-4">
                      <p className="font-medium text-slate-100">{veh.name}</p>
                      <p className="text-xs text-slate-400">
                        {veh.vehicleType} · Home: {homeHub?.code ?? 'Mobile'}
                      </p>
                    </td>
                    <td className="py-4 px-4 font-mono tabular-nums text-xs text-slate-300 whitespace-nowrap">
                      {veh.currentLat.toFixed(4)}, {veh.currentLng.toFixed(4)}
                    </td>
                    <td className="py-4 px-4 min-w-[200px]">
                      {activeDelivery ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-mono text-sky-400 font-medium">
                              {activeDelivery.deliveryCode} ({activeDelivery.status})
                            </span>
                            <span className="font-mono tabular-nums text-slate-300">
                              {activeDelivery.progressPct}% · ETA {activeDelivery.etaMinutes}m
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                activeDelivery.status === 'Rerouted' ? 'bg-amber-500' : 'bg-sky-500'
                              }`}
                              style={{ width: `${activeDelivery.progressPct}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">Standby — Ready for swarm dispatch</span>
                      )}
                    </td>
                    <td className="py-4 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                      <p className="text-slate-100">{veh.capacityUnits} units</p>
                      <p className="text-slate-400 inline-flex items-center gap-1 justify-end">
                        <Fuel className="w-3 h-3 text-emerald-400" />
                        {veh.fuelPct}% fuel
                      </p>
                    </td>
                    <td className="py-4 px-5 text-right">
                      <select
                        aria-label={`Availability for ${veh.vehicleCode}`}
                        value={veh.status}
                        onChange={(e) => onUpdateVehicleStatus(veh.id, e.target.value)}
                        disabled={busyAction !== null}
                        className={`px-2.5 py-1.5 text-xs font-medium bg-[#0B1120] border border-slate-700 rounded-lg focus:outline-none focus:border-sky-400 ${
                          veh.status === 'Available'
                            ? 'text-emerald-400'
                            : veh.status === 'In Transit'
                              ? 'text-sky-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {['Available', 'Assigned', 'In Transit', 'Maintenance'].map((s) => (
                          <option key={s} value={s} className="text-slate-100">
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
