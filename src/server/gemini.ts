import { GoogleGenAI } from '@google/genai';

const MODEL_NAME = 'gemini-4-hydrogen';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY']?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface OperationalSnapshot {
  emergencies: Array<{
    code: string;
    title: string;
    disasterType: string;
    locationName: string;
    severity: string;
    status: string;
    affectedPopulation: number;
    waterLevelM: number;
    rainfallMm: number;
  }>;
  requests: Array<{
    requestCode: string;
    locationName: string;
    urgency: string;
    priorityScore: number;
    status: string;
    description: string;
    requiredSupplies: Record<string, number>;
    aiReasoning: string;
  }>;
  warehouses: Array<{
    code: string;
    name: string;
    region: string;
    status: string;
    items: Array<{ itemType: string; quantity: number; minThreshold: number; unit: string }>;
  }>;
  vehicles: Array<{
    vehicleCode: string;
    name: string;
    vehicleType: string;
    status: string;
    capacityUnits: number;
    fuelPct: number;
  }>;
  deliveries: Array<{
    deliveryCode: string;
    status: string;
    progressPct: number;
    etaMinutes: number;
    decisionSummary: string;
  }>;
  routes: Array<{
    routeCode: string;
    originName: string;
    destinationName: string;
    distanceKm: number;
    safetyScore: number;
    isBlocked: boolean;
    hazardNotes: string;
  }>;
}

export interface AssistantReply {
  answer: string;
  mode: 'gemini-ai' | 'rule-based-fallback';
  modelUsed: string;
  toolsConsulted: string[];
  warning?: string;
}

function runRuleBasedAssistant(question: string, snapshot: OperationalSnapshot): AssistantReply {
  const q = question.toLowerCase();
  const toolsConsulted: string[] = [];

  if (q.includes('water') && q.includes('warehouse')) {
    toolsConsulted.push('Resource Management Agent');
    const ranked = snapshot.warehouses
      .map((w) => {
        const water = w.items.find((i) => i.itemType === 'water');
        return { name: w.name, code: w.code, qty: water?.quantity ?? 0, unit: water?.unit ?? 'cans' };
      })
      .sort((a, b) => b.qty - a.qty);
    const top = ranked[0];
    return {
      answer: top
        ? `${top.name} (${top.code}) currently holds the highest drinking water inventory with ${top.qty.toLocaleString()} ${top.unit}. Full ranking: ${ranked
            .map((r) => `${r.name}: ${r.qty.toLocaleString()} ${r.unit}`)
            .join(' | ')}.`
        : 'No warehouse water inventory records found.',
      mode: 'rule-based-fallback',
      modelUsed: 'RESQNET Deterministic Swarm Engine',
      toolsConsulted,
    };
  }

  if (q.includes('vehicle') || q.includes('ambulance') || q.includes('nearest') || q.includes('rescue')) {
    toolsConsulted.push('Vehicle Tracking Agent', 'Logistics Coordination Agent');
    const available = snapshot.vehicles.filter((v) => v.status === 'Available');
    return {
      answer:
        available.length > 0
          ? `${available.length} emergency vehicles are currently available for immediate dispatch: ${available
              .map((v) => `${v.vehicleCode} (${v.name} — ${v.vehicleType}, Capacity ${v.capacityUnits} units, Fuel ${v.fuelPct}%)`)
              .join('; ')}.`
          : 'All tracked emergency vehicles are currently deployed or in maintenance.',
      mode: 'rule-based-fallback',
      modelUsed: 'RESQNET Deterministic Swarm Engine',
      toolsConsulted,
    };
  }

  if (q.includes('critical') || q.includes('most assistance') || q.includes('need')) {
    toolsConsulted.push('Disaster Monitoring Agent', 'Emergency Request Prioritization Agent');
    const criticalEmg = snapshot.emergencies.filter((e) => e.severity === 'Critical' && e.status === 'Active');
    const criticalReqs = snapshot.requests
      .filter((r) => r.urgency === 'Critical' && r.status !== 'Delivered')
      .sort((a, b) => b.priorityScore - a.priorityScore);
    return {
      answer: `Active Critical Zones (${criticalEmg.length}): ${
        criticalEmg.map((e) => `${e.locationName} (${e.affectedPopulation.toLocaleString()} affected, ${e.waterLevelM}m water)`).join('; ') || 'None'
      }.\n\nHighest-Priority Relief Requests (${criticalReqs.length}): ${
        criticalReqs.map((r) => `${r.requestCode} at ${r.locationName} [Score ${r.priorityScore}, Status: ${r.status}]`).join('; ') || 'None pending'
      }.`,
      mode: 'rule-based-fallback',
      modelUsed: 'RESQNET Deterministic Swarm Engine',
      toolsConsulted,
    };
  }

  if (q.includes('report') || q.includes('summary') || q.includes('situation')) {
    toolsConsulted.push('AI Decision and Reporting Agent', 'Disaster Monitoring Agent', 'Logistics Coordination Agent');
    const activeEmg = snapshot.emergencies.filter((e) => e.status === 'Active');
    const pending = snapshot.requests.filter((r) => r.status === 'Pending' || r.status === 'Approved');
    const inTransit = snapshot.deliveries.filter((d) => d.status === 'In Transit' || d.status === 'Rerouted');
    const delivered = snapshot.deliveries.filter((d) => d.status === 'Delivered');
    const lowStock = snapshot.warehouses.flatMap((w) =>
      w.items.filter((i) => i.quantity <= i.minThreshold).map((i) => `${w.name} (${i.itemType}: ${i.quantity}/${i.minThreshold})`),
    );
    return {
      answer: [
        `RESQNET Situation Report (Rule-Based Synthesis):`,
        `• Active Disasters: ${activeEmg.length} zones affecting ${activeEmg.reduce((s, e) => s + e.affectedPopulation, 0).toLocaleString()} residents.`,
        `• Operations Queue: ${pending.length} pending requests, ${inTransit.length} deliveries in transit, ${delivered.length} completed deliveries.`,
        `• Fleet Readiness: ${snapshot.vehicles.filter((v) => v.status === 'Available').length}/${snapshot.vehicles.length} vehicles available.`,
        `• Low-Stock Warnings: ${lowStock.length > 0 ? lowStock.join(', ') : 'All depots above safety threshold.'}`,
      ].join('\n'),
      mode: 'rule-based-fallback',
      modelUsed: 'RESQNET Deterministic Swarm Engine',
      toolsConsulted,
    };
  }

  toolsConsulted.push('Logistics Coordination Agent', 'Route Optimization Agent', 'Resource Management Agent');
  const pendingReqs = snapshot.requests
    .filter((r) => r.status === 'Pending')
    .sort((a, b) => b.priorityScore - a.priorityScore);
  const availVehicles = snapshot.vehicles.filter((v) => v.status === 'Available');
  const topWh = snapshot.warehouses.find((w) => w.status === 'Operational') ?? snapshot.warehouses[0];

  return {
    answer:
      pendingReqs.length > 0
        ? `Recommended Delivery Plan: Prioritize ${pendingReqs[0].requestCode} at ${pendingReqs[0].locationName} (Urgency: ${pendingReqs[0].urgency}, Score ${pendingReqs[0].priorityScore}). Fulfill from ${
            topWh?.name ?? 'nearest operational depot'
          } using ${availVehicles[0]?.vehicleCode ?? 'next available unit'} along a non-flooded corridor. Use the "Auto-Optimize & Dispatch" action on the Requests page to commit immediately.`
        : `All incoming relief requests are already assigned or delivered. Currently monitoring ${snapshot.deliveries.filter((d) => d.status === 'In Transit').length} active convoys and ${snapshot.emergencies.filter((e) => e.status === 'Active').length} disaster zones.`,
    mode: 'rule-based-fallback',
    modelUsed: 'RESQNET Deterministic Swarm Engine',
    toolsConsulted,
  };
}

export async function askEmergencyAssistant(
  question: string,
  snapshot: OperationalSnapshot,
): Promise<AssistantReply> {
  const ai = createGeminiClient();
  if (!ai) {
    const fallback = runRuleBasedAssistant(question, snapshot);
    fallback.warning = 'GEMINI_API_KEY is not configured; using RESQNET deterministic swarm engine.';
    return fallback;
  }

  const toolsConsulted = [
    'Disaster Monitoring Agent',
    'Resource Management Agent',
    'Route Optimization Agent',
    'Vehicle Tracking Agent',
    'Emergency Request Prioritization Agent',
    'Logistics Coordination Agent',
    'AI Decision and Reporting Agent',
  ];

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: `Commander Question: ${question}\n\nLive RESQNET Operational Database State (JSON):\n${JSON.stringify(snapshot)}`,
      config: {
        systemInstruction:
          'You are the RESQNET AI Emergency Assistant representing the 7-agent Logistics Swarm. Answer concisely, accurately, and strictly using the provided JSON operational state (never invent warehouses, vehicles, or metrics not present in the state). Explain which agents contributed to the answer, cite exact codes (e.g. REQ-8801, WH-AMB-03, AMB-01, DEL-2041), and clearly mention when GPS or weather values are marked simulated. Keep answers structured, actionable, and under 220 words.',
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Empty response from Gemini model.');
    }

    return {
      answer: text,
      mode: 'gemini-ai',
      modelUsed: MODEL_NAME,
      toolsConsulted,
    };
  } catch (error) {
    console.error('Gemini assistant call failed, falling back to deterministic swarm engine:', error);
    const fallback = runRuleBasedAssistant(question, snapshot);
    fallback.warning = 'Live Gemini API call encountered an error; answered via deterministic rule-based swarm engine.';
    return fallback;
  }
}

export async function generateExecutiveSituationReport(snapshot: OperationalSnapshot): Promise<{
  report: string;
  mode: 'gemini-ai' | 'rule-based-fallback';
  modelUsed: string;
}> {
  const ai = createGeminiClient();
  if (!ai) {
    const fallback = runRuleBasedAssistant('Generate a disaster situation report', snapshot);
    return {
      report: fallback.answer,
      mode: 'rule-based-fallback',
      modelUsed: fallback.modelUsed,
    };
  }

  try {
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: `Generate a formal Emergency Operations Center Situation Report based strictly on this RESQNET state:\n${JSON.stringify(snapshot)}`,
      config: {
        systemInstruction:
          'You are Agent 7 (AI Decision and Reporting Agent) for RESQNET. Produce a crisp, factual EOC Situation Report with 4 short sections: 1) Threat Overview, 2) Supply & Shortage Status, 3) Active Logistics & Routing Rationale, and 4) Immediate Commander Recommendations. Cite exact codes and numbers from the JSON. Do not invent data.',
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Empty situation report from Gemini.');
    }
    return {
      report: text,
      mode: 'gemini-ai',
      modelUsed: MODEL_NAME,
    };
  } catch (error) {
    console.error('Gemini report generation failed:', error);
    const fallback = runRuleBasedAssistant('Generate a disaster situation report', snapshot);
    return {
      report: fallback.answer,
      mode: 'rule-based-fallback',
      modelUsed: fallback.modelUsed,
    };
  }
}
