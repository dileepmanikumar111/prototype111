import { ArrowRight, Cpu, Play } from 'lucide-react';
import type { DashboardData } from '../types/resqnet';

interface AgentControlCenterProps {
  data: DashboardData;
  onRunSimulation: (scenario?: 'flood' | 'cyclone' | 'earthquake') => Promise<void>;
  busyAction: string | null;
}

const SWARM_PIPELINE = [
  { key: 'disaster_monitor', label: '1. Disaster Monitor', next: '5. Prioritizer' },
  { key: 'request_prioritizer', label: '5. Request Prioritizer', next: '2. Resource Mgr' },
  { key: 'resource_manager', label: '2. Resource Manager', next: '3. Route Optimizer' },
  { key: 'route_optimizer', label: '3. Route Optimizer', next: '4. Vehicle Tracker' },
  { key: 'vehicle_tracker', label: '4. Vehicle Tracker', next: '6. Logistics Coord' },
  { key: 'logistics_coordinator', label: '6. Logistics Coordinator', next: '7. Decision Reporter' },
  { key: 'decision_reporter', label: '7. Decision & Reporting', next: 'Command Center' },
];

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso;
  }
}

export function AgentControlCenter({
  data,
  onRunSimulation,
  busyAction,
}: AgentControlCenterProps) {
  const agentNameByKey = new Map(data.agents.map((a) => [a.agentKey, a.name]));

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-100">
            AI Agent Control Center — 7-Agent Logistics Swarm
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Shared-state multi-agent coordination bus where every decision directly mutates inventory, routes, and fleet assignments
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(
            [
              ['flood', 'Flood'],
              ['cyclone', 'Cyclone'],
              ['earthquake', 'Earthquake'],
            ] as const
          ).map(([scenario, label]) => (
            <button
              key={scenario}
              type="button"
              onClick={() => void onRunSimulation(scenario)}
              disabled={busyAction !== null}
              className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
                scenario === 'flood'
                  ? 'text-slate-950 bg-sky-400 hover:bg-sky-300'
                  : 'text-slate-200 bg-[#111827] hover:bg-slate-800 border border-slate-700'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              {busyAction === 'simulation' ? 'Running...' : `${label} Sim`}
            </button>
          ))}
        </div>
      </div>

      {/* Visual Multi-Agent Collaboration Architecture */}
      <section className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 space-y-4">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            Swarm Collaboration Pipeline
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Live handoff sequence across the seven autonomous agents on the shared PostgreSQL + WebSocket coordination bus
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {SWARM_PIPELINE.map((node, idx) => {
            const agent = data.agents.find((a) => a.agentKey === node.key);
            return (
              <div key={node.key} className="flex items-center gap-2">
                <div className="px-3.5 py-2.5 bg-[#0B1120] border border-slate-800 rounded-lg min-w-[165px]">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-100">{node.label}</span>
                    <span className="font-mono tabular-nums text-sky-400">
                      {agent?.decisionsCount ?? 0} ops
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-400 mt-1">
                    {agent?.status ?? 'Active'}
                  </p>
                </div>
                {idx < SWARM_PIPELINE.length - 1 && (
                  <ArrowRight className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* All 7 Specialized Agents Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {data.agents.map((agent, index) => (
          <article
            key={agent.id}
            className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between space-y-4"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                <span className="font-mono text-sky-400">Agent 0{index + 1}</span>
                <span
                  className={`font-medium ${
                    agent.status === 'Coordinating'
                      ? 'text-sky-400'
                      : agent.status === 'Analyzing'
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {agent.status}
                </span>
              </div>
              <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
                <Cpu className="w-4 h-4 text-slate-400 shrink-0" />
                {agent.name}
              </h3>
              <p className="text-xs text-slate-400">{agent.role}</p>
            </div>

            <div className="space-y-2.5 pt-3 border-t border-slate-800/80 text-xs">
              <div>
                <p className="text-slate-400">Assigned Task</p>
                <p className="text-slate-200 mt-0.5">{agent.assignedTask}</p>
              </div>
              <div>
                <p className="text-slate-400">Latest Autonomous Decision</p>
                <p className="text-slate-100 font-medium mt-0.5 leading-relaxed">
                  {agent.latestDecision}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
              <span className="truncate">Handoff &rarr; {agent.lastMessageTo}</span>
              <span className="shrink-0">{formatTime(agent.lastExecutedAt)}</span>
            </div>
          </article>
        ))}
      </section>

      {/* Inter-Agent Communication Activity Feed */}
      <section className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Live Inter-Agent Communication Log
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Chronological audit trail of swarm handoffs and explainable operational decisions
            </p>
          </div>
          <span className="font-mono tabular-nums text-xs text-slate-400">
            {data.agentLogs.length} events recorded
          </span>
        </div>

        <div className="divide-y divide-slate-800/70 max-h-[420px] overflow-y-auto pr-1">
          {data.agentLogs.map((log) => (
            <div key={log.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-sky-400">
                    {agentNameByKey.get(log.agentKey) ?? log.agentKey}
                  </span>
                  <span className="text-slate-500">&rarr;</span>
                  <span className="text-slate-300">
                    {agentNameByKey.get(log.targetAgentKey) ?? log.targetAgentKey.replace('_', ' ')}
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono text-[11px] text-amber-400">{log.eventType}</span>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-slate-400">
                  {formatTime(log.createdAt)}
                </span>
              </div>
              <p className="text-sm text-slate-100 font-medium">{log.summary}</p>
              <p className="text-xs text-slate-400 leading-relaxed">{log.reasoning}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
