import { useState, type FormEvent } from 'react';
import { FileText, Send, Bot } from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'commander' | 'assistant';
  text: string;
  mode?: 'gemini-ai' | 'rule-based-fallback';
  modelUsed?: string;
  toolsConsulted?: string[];
  warning?: string;
  timestamp: string;
}

interface AssistantModuleProps {
  onAskAssistant: (question: string) => Promise<{
    answer: string;
    mode: 'gemini-ai' | 'rule-based-fallback';
    modelUsed: string;
    toolsConsulted: string[];
    warning?: string;
  }>;
  onGenerateReport: () => Promise<{
    report: string;
    mode: 'gemini-ai' | 'rule-based-fallback';
    modelUsed: string;
  }>;
}

const STARTER_PROMPTS = [
  'Which areas currently need the most assistance?',
  'Which warehouse has the highest water inventory?',
  'Find the nearest available rescue vehicle.',
  'Which emergency requests are critical?',
  'Suggest the best delivery plan.',
  'Generate a disaster situation report.',
];

export function AssistantModule({
  onAskAssistant,
  onGenerateReport,
}: AssistantModuleProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'RESQNET Command Assistant ready. Every answer is grounded directly in live PostgreSQL operational records across all seven logistics agents. Select a quick briefing question or type your own query.',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [loadingChat, setLoadingChat] = useState(false);

  const [reportText, setReportText] = useState<string | null>(null);
  const [reportMeta, setReportMeta] = useState<string | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const submitQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loadingChat) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'commander',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoadingChat(true);

    try {
      const reply = await onAskAssistant(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: reply.answer,
          mode: reply.mode,
          modelUsed: reply.modelUsed,
          toolsConsulted: reply.toolsConsulted,
          warning: reply.warning,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach AI assistant.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: msg,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoadingChat(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(input);
  };

  const handleReportClick = async () => {
    setLoadingReport(true);
    try {
      const res = await onGenerateReport();
      setReportText(res.report);
      setReportMeta(
        `${res.mode === 'gemini-ai' ? 'Gemini AI Synthesis' : 'Deterministic Swarm Fallback'} · ${res.modelUsed} · Generated ${new Date().toLocaleTimeString()}`,
      );
    } catch (err) {
      setReportText(err instanceof Error ? err.message : 'Unable to generate report.');
      setReportMeta(null);
    } finally {
      setLoadingReport(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      {/* Conversational AI Assistant */}
      <section className="xl:col-span-2 bg-[#111827] border border-slate-800/80 rounded-xl flex flex-col min-h-[620px]">
        <div className="px-5 py-4 border-b border-slate-800/80">
          <h2 className="text-base font-semibold text-slate-100">AI Emergency Assistant</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Tool-grounded swarm intelligence connected to live inventory, routes, fleet, and disaster alerts
          </p>
        </div>

        {/* Starter Questions */}
        <div className="px-5 py-3 border-b border-slate-800/60 flex flex-wrap gap-2">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void submitQuestion(prompt)}
              disabled={loadingChat}
              className="px-3 py-1.5 text-xs text-slate-300 bg-[#0B1120] hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors text-left cursor-pointer disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Message Stream */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'commander' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-line ${
                  m.role === 'commander'
                    ? 'bg-sky-500/20 border border-sky-500/30 text-slate-100'
                    : 'bg-[#0B1120] border border-slate-800 text-slate-200'
                }`}
              >
                <div className="flex items-center gap-2 text-[11px] text-slate-400 mb-1.5">
                  {m.role === 'assistant' && <Bot className="w-3.5 h-3.5 text-sky-400" />}
                  <span className="font-medium text-slate-300">
                    {m.role === 'commander' ? 'Commander' : 'RESQNET Swarm AI'}
                  </span>
                  <span>·</span>
                  <span className="font-mono tabular-nums">{m.timestamp}</span>
                  {m.mode && (
                    <>
                      <span>·</span>
                      <span className={m.mode === 'gemini-ai' ? 'text-emerald-400' : 'text-amber-400'}>
                        {m.mode === 'gemini-ai' ? `Gemini (${m.modelUsed})` : 'Rule-Based Fallback'}
                      </span>
                    </>
                  )}
                </div>
                <p>{m.text}</p>
                {m.toolsConsulted && m.toolsConsulted.length > 0 && (
                  <p className="mt-2 pt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
                    Agents consulted: {m.toolsConsulted.join(', ')}
                  </p>
                )}
                {m.warning && (
                  <p className="mt-1 text-[11px] text-amber-400">{m.warning}</p>
                )}
              </div>
            </div>
          ))}
          {loadingChat && (
            <div className="text-xs text-sky-400 font-mono">
              Querying 7-agent swarm operational database...
            </div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleFormSubmit}
          className="p-4 border-t border-slate-800/80 flex items-center gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about critical zones, water stock, nearest vehicles, or delivery plans..."
            className="flex-1 px-3.5 py-2.5 text-sm bg-[#0B1120] border border-slate-700 rounded-lg text-slate-100 focus:outline-none focus:border-sky-400"
          />
          <button
            type="submit"
            disabled={loadingChat || !input.trim()}
            className="px-4 py-2.5 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </section>

      {/* Agent 7 Executive Situation Report Generator */}
      <section className="bg-[#111827] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between space-y-4">
        <div className="space-y-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-100 flex items-center gap-2">
              <FileText className="w-4 h-4 text-sky-400" />
              Executive Situation Report
            </h3>
            <p className="text-xs text-slate-400">
              Agent 7 (AI Decision &amp; Reporting Agent) compiles live hazards, stock shortages, active convoys, and command recommendations.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleReportClick()}
            disabled={loadingReport}
            className="w-full px-4 py-2.5 text-xs font-medium text-slate-950 bg-sky-400 hover:bg-sky-300 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {loadingReport ? 'Synthesizing Report...' : 'Generate Disaster Situation Report'}
          </button>

          {reportMeta && (
            <p className="text-[11px] font-mono text-sky-400">{reportMeta}</p>
          )}

          {reportText ? (
            <div className="p-4 bg-[#0B1120] border border-slate-800 rounded-lg text-xs text-slate-200 leading-relaxed whitespace-pre-line max-h-[420px] overflow-y-auto">
              {reportText}
            </div>
          ) : (
            <div className="p-5 bg-[#0B1120] border border-slate-800/70 rounded-lg text-xs text-slate-400 leading-relaxed">
              Click &ldquo;Generate Disaster Situation Report&rdquo; to produce a timestamped Emergency Operations Center briefing backed by current database metrics.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
