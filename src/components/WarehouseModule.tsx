import { useState } from 'react';
import { AlertTriangle, Check, PackagePlus } from 'lucide-react';
import type { DashboardData } from '../types/resqnet';

interface WarehouseModuleProps {
  data: DashboardData;
  onUpdateInventory: (inventoryId: number, quantity: number) => Promise<void>;
  busyAction: string | null;
}

export function WarehouseModule({
  data,
  onUpdateInventory,
  busyAction,
}: WarehouseModuleProps) {
  const [drafts, setDrafts] = useState<Record<number, string>>({});

  const getDraft = (id: number, current: number) =>
    drafts[id] !== undefined ? drafts[id] : String(current);

  const handleSave = async (id: number, fallback: number) => {
    const val = Math.max(0, Math.round(Number(getDraft(id, fallback)) || 0));
    await onUpdateInventory(id, val);
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            Warehouses &amp; Inventory Management
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time relief stock tracking &amp; Agent 2 shortage prediction across {data.warehouses.length} regional depots
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-amber-400">
          {data.summary.lowStockWarnings} active low-stock threshold alert(s)
        </div>
      </div>

      <div className="space-y-6">
        {data.warehouses.map((wh) => (
          <section
            key={wh.id}
            className="bg-[#111827] border border-slate-800/80 rounded-xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                  <span className="font-mono text-sky-400">{wh.code}</span>
                  <span aria-hidden="true">·</span>
                  <span>{wh.region}</span>
                  <span aria-hidden="true">·</span>
                  <span>Contact: {wh.contactName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {wh.latitude.toFixed(4)}, {wh.longitude.toFixed(4)}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-slate-100">{wh.name}</h3>
              </div>

              <div className="flex items-center gap-4 text-xs">
                <span className="text-slate-400 font-mono tabular-nums">
                  Utilization {wh.capacityPct}%
                </span>
                <span
                  className={`font-semibold flex items-center gap-1.5 ${
                    wh.status === 'Low Stock' ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {wh.status === 'Low Stock' && <AlertTriangle className="w-3.5 h-3.5" />}
                  {wh.status}
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                    <th className="py-3 px-5 font-medium">Supply Category</th>
                    <th className="py-3 px-4 font-medium">Item Name</th>
                    <th className="py-3 px-4 font-medium text-right">Available Qty</th>
                    <th className="py-3 px-4 font-medium text-right">Safety Buffer</th>
                    <th className="py-3 px-4 font-medium">Shortage Prediction</th>
                    <th className="py-3 px-5 font-medium text-right">Update Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {wh.items.map((item) => {
                    const isLow = item.quantity <= item.minThreshold;
                    const ratioPct = Math.min(100, Math.round((item.quantity / Math.max(1, item.minThreshold * 3)) * 100));
                    const estHours = Math.max(2, Math.round((item.quantity / Math.max(1, item.minThreshold)) * 14));
                    const isEdited = drafts[item.id] !== undefined && Number(drafts[item.id]) !== item.quantity;

                    return (
                      <tr key={item.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-5 capitalize font-medium text-slate-200">
                          {item.itemType}
                        </td>
                        <td className="py-3 px-4 text-slate-300">{item.itemName}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-100">
                          {item.quantity.toLocaleString()} {item.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-400">
                          {item.minThreshold.toLocaleString()} {item.unit}
                        </td>
                        <td className="py-3 px-4">
                          <div className="space-y-1 max-w-[200px]">
                            <div className="flex items-center justify-between text-xs">
                              <span className={isLow ? 'text-amber-400 font-medium' : 'text-emerald-400'}>
                                {isLow ? 'Low Stock Risk' : 'Healthy Buffer'}
                              </span>
                              <span className="font-mono tabular-nums text-slate-400">~{estHours}h cover</span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${isLow ? 'bg-amber-500' : 'bg-emerald-500'}`}
                                style={{ width: `${Math.max(8, ratioPct)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-5">
                          <div className="flex items-center justify-end gap-2">
                            <input
                              type="number"
                              min={0}
                              max={100000}
                              aria-label={`Quantity for ${item.itemName} at ${wh.name}`}
                              value={getDraft(item.id, item.quantity)}
                              onChange={(e) =>
                                setDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                              className="w-24 px-2.5 py-1 text-right font-mono tabular-nums text-xs bg-[#0B1120] border border-slate-700 rounded-md text-slate-100 focus:outline-none focus:border-sky-400"
                            />
                            <button
                              type="button"
                              onClick={() => onUpdateInventory(item.id, item.quantity + 150)}
                              disabled={busyAction !== null}
                              title="Replenish +150 units"
                              className="px-2 py-1 text-xs text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              <PackagePlus className="w-3.5 h-3.5" />
                              +150
                            </button>
                            {isEdited && (
                              <button
                                type="button"
                                onClick={() => handleSave(item.id, item.quantity)}
                                disabled={busyAction !== null}
                                className="px-2.5 py-1 text-xs font-medium text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Save
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
