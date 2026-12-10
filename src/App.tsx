import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Activity,
  Bell,
  Bot,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Cpu,
  LayoutDashboard,
  LifeBuoy,
  LogIn,
  LogOut,
  Map as MapIcon,
  Menu,
  Play,
  RotateCcw,
  Shield,
  Truck,
  Warehouse as WarehouseIcon,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import { CommandDashboard } from './components/CommandDashboard';
import { PublicPortal } from './components/PublicPortal';
import { LiveDisasterMap } from './components/LiveDisasterMap';
import { RequestsModule } from './components/RequestsModule';
import { WarehouseModule } from './components/WarehouseModule';
import { VehiclesModule } from './components/VehiclesModule';
import { AgentControlCenter } from './components/AgentControlCenter';
import { AssistantModule } from './components/AssistantModule';
import type {
  ActiveTab,
  DashboardData,
  SimulationTimelineItem,
  SupplyBundle,
} from './types/resqnet';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Command Dashboard', icon: LayoutDashboard },
  { id: 'public', label: 'Public Safety & SOS', icon: LifeBuoy },
  { id: 'map', label: 'Live Disaster Map', icon: MapIcon },
  { id: 'requests', label: 'Emergency Requests', icon: ClipboardList },
  { id: 'warehouses', label: 'Warehouses & Stock', icon: WarehouseIcon },
  { id: 'vehicles', label: 'Fleet & Vehicles', icon: Truck },
  { id: 'agents', label: 'AI Agent Control Center', icon: Cpu },
  { id: 'assistant', label: 'AI Emergency Assistant', icon: Bot },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [selectedScenario, setSelectedScenario] = useState<'flood' | 'cyclone' | 'earthquake'>('flood');
  const [autoPilot, setAutoPilot] = useState(false);

  const [simulationTimeline, setSimulationTimeline] = useState<SimulationTimelineItem[] | null>(
    null,
  );
  const [traceCollapsed, setTraceCollapsed] = useState(false);
  const [lastSimulatedScenario, setLastSimulatedScenario] = useState<string>('Disaster');

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
    }, 5000);
  }, []);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard');
      if (!res.ok) {
        throw new Error('Failed to load operational command data.');
      }
      const json = (await res.json()) as DashboardData;
      setData(json);
      setErrorBanner(null);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to reach RESQNET backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Firebase Auth listener + backend user profile sync
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        setAuthModalOpen(false);
        setAuthError(null);
        try {
          await authFetch('/api/auth/sync', { method: 'POST' });
        } catch {
          // Non-fatal sync retry handled on subsequent actions
        }
      }
    });
    return () => unsub();
  }, []);

  // Initial fetch + WebSocket real-time swarm stream with reconnect
  useEffect(() => {
    void loadDashboard();

    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      socket = new WebSocket(`${protocol}//${window.location.host}/ws`);

      socket.onopen = () => {
        setWsConnected(true);
      };

      socket.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as { type?: string };
          if (
            parsed.type === 'state:updated' ||
            parsed.type === 'simulation:completed' ||
            parsed.type === 'agent:activity'
          ) {
            void loadDashboard();
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3500);
        }
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [loadDashboard]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
      showToast('Commander session authenticated.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.');
    }
  };

  const runProtected = useCallback(
    async <T,>(actionKey: string, fn: () => Promise<T>): Promise<T | null> => {
      if (!auth.currentUser) {
        setAuthModalOpen(true);
        return null;
      }
      setBusyAction(actionKey);
      setErrorBanner(null);
      try {
        return await fn();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Command action failed.';
        if (message === 'AUTH_REQUIRED') {
          setAuthModalOpen(true);
        } else {
          setErrorBanner(message);
        }
        return null;
      } finally {
        setBusyAction(null);
      }
    },
    [],
  );

  const handleRunSimulation = async (scenarioOverride?: 'flood' | 'cyclone' | 'earthquake') => {
    const scenario = scenarioOverride ?? selectedScenario;
    await runProtected('simulation', async () => {
      const res = await authFetch(`/api/simulation/${scenario}`, { method: 'POST' });
      const body = (await res.json()) as {
        error?: string;
        timeline?: SimulationTimelineItem[];
        emergency?: { code: string; disasterType?: string };
      };
      if (!res.ok) throw new Error(body.error ?? 'Disaster simulation failed.');
      const label = scenario.charAt(0).toUpperCase() + scenario.slice(1);
      setLastSimulatedScenario(label);
      setSimulationTimeline(body.timeline ?? []);
      setTraceCollapsed(false);
      await loadDashboard();
      showToast(`${label} simulation ${body.emergency?.code ?? ''} executed across all 7 AI agents.`);
    });
  };

  const handlePinHazard = async (payload: {
    title: string;
    disasterType: string;
    locationName: string;
    latitude: number;
    longitude: number;
    radiusKm: number;
    severity: string;
    affectedPopulation: number;
    description: string;
  }) => {
    await runProtected('pin-hazard', async () => {
      const res = await authFetch('/api/emergencies', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as { error?: string; emergency?: { code: string } };
      if (!res.ok) throw new Error(body.error ?? 'Failed to pin hazard zone.');
      await loadDashboard();
      showToast(`Pinned hazard zone ${body.emergency?.code ?? ''} on Live Disaster Map.`);
    });
  };

  const handleToggleAutoPilot = () => {
    if (!auth.currentUser) {
      setAuthModalOpen(true);
      return;
    }
    setAutoPilot((prev) => {
      const next = !prev;
      showToast(
        next
          ? 'Auto-Pilot simulated GPS enabled (stepping active convoys every 4s).'
          : 'Auto-Pilot simulated GPS paused.',
      );
      return next;
    });
  };

  useEffect(() => {
    if (!autoPilot) return;
    if (!auth.currentUser) {
      setAutoPilot(false);
      return;
    }
    if (data && data.summary.activeDeliveries === 0) {
      setAutoPilot(false);
      showToast('All active deliveries completed. Auto-Pilot paused.');
      return;
    }
    const timer = window.setInterval(() => {
      void authFetch('/api/deliveries/advance', { method: 'POST' })
        .then(() => loadDashboard())
        .catch(() => {
          setAutoPilot(false);
        });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [autoPilot, data, loadDashboard, showToast]);

  const handleResetBaseline = async () => {
    await runProtected('reset', async () => {
      const res = await authFetch('/api/simulation/reset', { method: 'POST' });
      if (!res.ok) throw new Error('Failed to reset scenario.');
      setSimulationTimeline(null);
      await loadDashboard();
      showToast('Command center reset to baseline scenario.');
    });
  };

  const handleOptimizeRequest = async (requestId: number) => {
    await runProtected(`opt-${requestId}`, async () => {
      const res = await authFetch(`/api/requests/${requestId}/optimize`, { method: 'POST' });
      const body = (await res.json()) as { error?: string; delivery?: { deliveryCode: string } };
      if (!res.ok) throw new Error(body.error ?? 'Autonomous dispatch failed.');
      await loadDashboard();
      showToast(`Swarm committed autonomous delivery ${body.delivery?.deliveryCode ?? ''}.`);
    });
  };

  const handleCreateRequest = async (payload: {
    requesterName: string;
    locationName: string;
    latitude: number;
    longitude: number;
    description: string;
    urgency: string;
    requiredSupplies: SupplyBundle;
    autoDispatch: boolean;
  }) => {
    await runProtected('create-request', async () => {
      const res = await authFetch('/api/requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const body = (await res.json()) as {
        error?: string;
        request?: { requestCode: string };
        optimization?: { delivery?: { deliveryCode: string } } | null;
      };
      if (!res.ok) throw new Error(body.error ?? 'Failed to create emergency request.');
      await loadDashboard();
      showToast(
        body.optimization?.delivery
          ? `Logged ${body.request?.requestCode} and dispatched ${body.optimization.delivery.deliveryCode}.`
          : `Logged emergency request ${body.request?.requestCode}.`,
      );
    });
  };

  const handleUpdateRequestStatus = async (requestId: number, status: string) => {
    await runProtected(`status-${requestId}`, async () => {
      const res = await authFetch(`/api/requests/${requestId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Failed to update request status.');
      await loadDashboard();
      showToast(`Request status updated to ${status}.`);
    });
  };

  const handleUpdateInventory = async (inventoryId: number, quantity: number) => {
    await runProtected(`inv-${inventoryId}`, async () => {
      const res = await authFetch(`/api/inventory/${inventoryId}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity }),
      });
      if (!res.ok) throw new Error('Failed to update inventory quantity.');
      await loadDashboard();
      showToast('Warehouse inventory updated.');
    });
  };

  const handleUpdateVehicleStatus = async (vehicleId: number, status: string) => {
    await runProtected(`veh-${vehicleId}`, async () => {
      const res = await authFetch(`/api/vehicles/${vehicleId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Failed to update vehicle status.');
      await loadDashboard();
      showToast(`Vehicle status updated to ${status}.`);
    });
  };

  const handleBlockRoute = async (routeId: number) => {
    await runProtected(`block-${routeId}`, async () => {
      const res = await authFetch(`/api/routes/${routeId}/block`, { method: 'POST' });
      const body = (await res.json()) as {
        error?: string;
        blockedRoute?: string;
        reroutedDeliveries?: string[];
      };
      if (!res.ok) throw new Error(body.error ?? 'Failed to reroute corridor.');
      await loadDashboard();
      showToast(
        `Route ${body.blockedRoute} blocked; dynamically rerouted ${body.reroutedDeliveries?.length ?? 0} convoy(s).`,
      );
    });
  };

  const handleAdvanceFleet = async () => {
    await runProtected('advance', async () => {
      const res = await authFetch('/api/deliveries/advance', { method: 'POST' });
      const body = (await res.json()) as {
        error?: string;
        updatedCount?: number;
        completedCodes?: string[];
      };
      if (!res.ok) throw new Error(body.error ?? 'Failed to advance fleet telemetry.');
      await loadDashboard();
      showToast(
        body.completedCodes && body.completedCodes.length > 0
          ? `Completed delivery: ${body.completedCodes.join(', ')}.`
          : `Advanced simulated telemetry for ${body.updatedCount ?? 0} active convoy(s).`,
      );
    });
  };

  const handleMarkNotificationsRead = async () => {
    await runProtected('read-notif', async () => {
      await authFetch('/api/notifications/read-all', { method: 'PATCH' });
      await loadDashboard();
    });
  };

  const handleAskAssistant = async (question: string) => {
    if (!auth.currentUser) {
      setAuthModalOpen(true);
      throw new Error('Sign in with Google to query the AI Emergency Assistant.');
    }
    const res = await authFetch('/api/assistant/chat', {
      method: 'POST',
      body: JSON.stringify({ question }),
    });
    const body = (await res.json()) as {
      error?: string;
      answer: string;
      mode: 'gemini-ai' | 'rule-based-fallback';
      modelUsed: string;
      toolsConsulted: string[];
      warning?: string;
    };
    if (!res.ok) throw new Error(body.error ?? 'Assistant error.');
    return body;
  };

  const handleGenerateReport = async () => {
    if (!auth.currentUser) {
      setAuthModalOpen(true);
      throw new Error('Sign in with Google to generate an executive situation report.');
    }
    const res = await authFetch('/api/reports/generate', { method: 'POST' });
    const body = (await res.json()) as {
      error?: string;
      report: string;
      mode: 'gemini-ai' | 'rule-based-fallback';
      modelUsed: string;
    };
    if (!res.ok) throw new Error(body.error ?? 'Report generation failed.');
    return body;
  };

  const handleRefreshWeather = async () => {
    setBusyAction('weather');
    try {
      const res = await fetch('/api/weather');
      if (!res.ok) throw new Error('Unable to refresh weather telemetry.');
      const body = (await res.json()) as { weather: DashboardData['weather'] };
      setData((prev) => (prev ? { ...prev, weather: body.weather } : prev));
      showToast(`Weather refreshed (${body.weather.sourceLabel}).`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Weather refresh failed.');
    } finally {
      setBusyAction(null);
    }
  };

  const activeNavLabel = NAV_ITEMS.find((i) => i.id === activeTab)?.label ?? 'Command Dashboard';
  const unreadCount = data?.notifications.filter((n) => !n.isRead).length ?? 0;

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-[#0F172A] border-r border-slate-800/80">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-800/80">
          <Shield className="w-5 h-5 text-sky-400 shrink-0" />
          <span className="font-bold text-base tracking-tight text-slate-50 whitespace-nowrap">
            RESQNET
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Primary modules">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-sky-500/15 text-sky-300'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3 text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-sky-400" />
              Swarm Stream
            </span>
            <span className={wsConnected ? 'text-emerald-400 font-medium' : 'text-amber-400'}>
              {wsConnected ? 'Connected' : 'Reconnecting'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleResetBaseline()}
            disabled={busyAction !== null}
            className="w-full px-3 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 bg-[#0B1120] hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Demo Scenario
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#0F172A] border-r border-slate-800 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-bold text-base text-slate-50 flex items-center gap-2">
                <Shield className="w-5 h-5 text-sky-400" />
                RESQNET
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="p-1.5 text-slate-400 hover:text-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium ${
                      active ? 'bg-sky-500/15 text-sky-300' : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Command Bar */}
        <header className="h-16 px-4 sm:px-6 border-b border-slate-800/80 bg-[#0B1120]/95 backdrop-blur sticky top-0 z-30 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 text-slate-400 hover:text-slate-100 rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">RESQNET</span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-100 truncate">{activeNavLabel}</h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex items-center bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
              <select
                aria-label="Disaster simulation scenario"
                value={selectedScenario}
                onChange={(e) =>
                  setSelectedScenario(e.target.value as 'flood' | 'cyclone' | 'earthquake')
                }
                className="px-2.5 py-2 text-xs bg-transparent text-slate-200 focus:outline-none cursor-pointer"
              >
                <option value="flood" className="bg-[#0F172A]">Flood</option>
                <option value="cyclone" className="bg-[#0F172A]">Cyclone</option>
                <option value="earthquake" className="bg-[#0F172A]">Earthquake</option>
              </select>
              <button
                type="button"
                onClick={() => void handleRunSimulation()}
                disabled={busyAction !== null}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                {busyAction === 'simulation' ? 'Simulating...' : 'Run Simulation'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setNotificationsOpen((v) => !v)}
              aria-label="Command alerts"
              className="relative p-2 text-slate-300 hover:text-slate-100 bg-[#111827] border border-slate-800 rounded-lg cursor-pointer"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-500 text-[10px] font-mono font-bold text-white flex items-center justify-center">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => void logOut()}
                title={`Signed in as ${user.email ?? 'Commander'}`}
                className="px-3 py-2 text-xs font-medium text-slate-300 hover:text-slate-100 bg-[#111827] border border-slate-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden md:inline max-w-[140px] truncate">
                  {user.displayName ?? user.email}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                className="px-3 py-2 text-xs font-medium text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Notifications Slide-Down Panel */}
        {notificationsOpen && data && (
          <div className="px-4 sm:px-6 pt-4">
            <div className="bg-[#111827] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  Command Center Notifications ({unreadCount} unread)
                </h2>
                <div className="flex items-center gap-3">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleMarkNotificationsRead()}
                      className="text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
                    >
                      Mark all read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotificationsOpen(false)}
                    className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
              <div className="divide-y divide-slate-800/70 max-h-60 overflow-y-auto">
                {data.notifications.map((n) => (
                  <div key={n.id} className="py-2.5 first:pt-0 last:pb-0 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          n.severity === 'Critical'
                            ? 'text-red-400'
                            : n.severity === 'Warning'
                              ? 'text-amber-400'
                              : n.severity === 'Success'
                                ? 'text-emerald-400'
                                : 'text-sky-400'
                        }`}
                      >
                        {n.title}
                      </span>
                      <span className="text-slate-500 font-mono">{n.sourceAgent}</span>
                    </div>
                    <p className="text-slate-300 mt-0.5">{n.message}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Banners & Simulation Walkthrough */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {errorBanner && (
            <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center justify-between gap-4">
              <span>{errorBanner}</span>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-red-200 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {statusToast && (
            <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 flex items-center justify-between gap-4">
              <span>{statusToast}</span>
              <button
                type="button"
                onClick={() => setStatusToast(null)}
                className="text-emerald-200 hover:text-white cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {simulationTimeline && (
            <section className="bg-[#111827] border border-sky-500/40 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-semibold text-slate-100">
                    Autonomous {lastSimulatedScenario} Simulation Completed — Multi-Agent Execution Trace
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    All 7 specialized agents coordinated end-to-end triage, inventory allocation, safe routing, and convoy dispatch
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setTraceCollapsed((prev) => !prev)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#0B1120] hover:bg-slate-800 border border-slate-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    {traceCollapsed ? (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        Show Steps
                      </>
                    ) : (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        Hide Steps
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('map')}
                    className="px-3 py-1.5 text-xs font-medium text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/30 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Inspect on Map
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('agents')}
                    className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    View Agent Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimulationTimeline(null)}
                    aria-label="Close simulation summary"
                    className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {!traceCollapsed && (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {simulationTimeline.map((item) => (
                    <div
                      key={item.step}
                      className="p-3.5 bg-[#0B1120] border border-slate-800 rounded-lg space-y-1.5"
                    >
                      <p className="text-[11px] font-mono text-sky-400 truncate">
                        Stage {item.step} · {item.agent}
                      </p>
                      <p className="text-xs font-semibold text-slate-100">{item.title}</p>
                      <p className="text-xs text-slate-400 leading-relaxed line-clamp-3">
                        {item.detail}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {loading || !data ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-28 bg-[#111827] border border-slate-800/80 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <CommandDashboard
                  data={data}
                  onNavigate={setActiveTab}
                  onOptimizeRequest={handleOptimizeRequest}
                  onAdvanceFleet={handleAdvanceFleet}
                  onRefreshWeather={() => void handleRefreshWeather()}
                  busyAction={busyAction}
                />
              )}
              {activeTab === 'public' && (
                <PublicPortal data={data} onRefreshDashboard={loadDashboard} />
              )}
              {activeTab === 'map' && (
                <LiveDisasterMap
                  data={data}
                  onBlockRoute={handleBlockRoute}
                  onAdvanceFleet={handleAdvanceFleet}
                  autoPilot={autoPilot}
                  onToggleAutoPilot={handleToggleAutoPilot}
                  onPinHazard={handlePinHazard}
                  onPinRequest={handleCreateRequest}
                  busyAction={busyAction}
                />
              )}
              {activeTab === 'requests' && (
                <RequestsModule
                  data={data}
                  onCreateRequest={handleCreateRequest}
                  onOptimizeRequest={handleOptimizeRequest}
                  onUpdateStatus={handleUpdateRequestStatus}
                  busyAction={busyAction}
                />
              )}
              {activeTab === 'warehouses' && (
                <WarehouseModule
                  data={data}
                  onUpdateInventory={handleUpdateInventory}
                  busyAction={busyAction}
                />
              )}
              {activeTab === 'vehicles' && (
                <VehiclesModule
                  data={data}
                  onUpdateVehicleStatus={handleUpdateVehicleStatus}
                  onAdvanceFleet={handleAdvanceFleet}
                  busyAction={busyAction}
                />
              )}
              {activeTab === 'agents' && (
                <AgentControlCenter
                  data={data}
                  onRunSimulation={handleRunSimulation}
                  busyAction={busyAction}
                />
              )}
              {activeTab === 'assistant' && (
                <AssistantModule
                  onAskAssistant={handleAskAssistant}
                  onGenerateReport={handleGenerateReport}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Commander Sign-In Modal for Protected Actions */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
          <div className="w-full max-w-md bg-[#111827] border border-slate-700 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-100">
                Commander Sign-In Required
              </h2>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Sign in with your Google account to authorize emergency dispatches, warehouse stock updates, flood simulations, and AI assistant queries on the PostgreSQL command database.
            </p>
            {authError && <p className="text-xs text-red-400">{authError}</p>}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="px-3.5 py-2 text-xs text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In with Google
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
