'use client';

import { useState } from 'react';
import { Bell, CheckCircle2, Lock, Plus, Send, Trash2, X } from 'lucide-react';
import {
  BUILT_IN_ALERT_TEMPLATES,
  BuiltInAlertKind,
  CustomMetric,
  CustomOperator,
  FiredAlertEvent,
  SmartAlertRule,
  playAlertChime,
} from '@/lib/smartAlerts';

interface SmartAlertDrawerProps {
  open: boolean;
  onClose: () => void;
  prefillAsset: { key: string; label: string } | null;
  rules: SmartAlertRule[];
  onAddRule: (rule: SmartAlertRule) => void;
  onDeleteRule: (id: string) => void;
  onToggleRule: (id: string) => void;
  events: FiredAlertEvent[];
  ogUnlocked: boolean;
  onOpenOgModal: () => void;
}

export function SmartAlertDrawer({
  open,
  onClose,
  prefillAsset,
  rules,
  onAddRule,
  onDeleteRule,
  onToggleRule,
  events,
  ogUnlocked,
  onOpenOgModal,
}: SmartAlertDrawerProps) {
  const [selectedKind, setSelectedKind] = useState<BuiltInAlertKind>('velocity_breakout');
  const [threshold, setThreshold] = useState<number>(6);
  const [durationSec, setDurationSec] = useState<number>(10);
  const [cooldownSec, setCooldownSec] = useState<number>(120);
  const [customMetric, setCustomMetric] = useState<CustomMetric>('mindshare_score');
  const [customOp, setCustomOp] = useState<CustomOperator>('>=');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [telegramEnabled, setTelegramEnabled] = useState(true);
  const [browserPushEnabled, setBrowserPushEnabled] = useState(false);
  const [pingStatus, setPingStatus] = useState<string | null>(null);

  if (!open) return null;

  const targetAsset = prefillAsset ?? { key: 'GLOBAL', label: 'All Watched Markets' };

  const handleSave = () => {
    if (selectedKind === 'alpha_confluence' && !ogUnlocked) {
      onOpenOgModal();
      return;
    }
    const tpl = BUILT_IN_ALERT_TEMPLATES.find((t) => t.kind === selectedKind);
    const name =
      selectedKind === 'custom'
        ? `When ${customMetric} ${customOp} ${threshold} for ${durationSec}s`
        : selectedKind === 'alpha_confluence'
          ? 'Alpha Confluence Signal'
          : tpl?.name || 'Smart Alert';

    onAddRule({
      id: `rule-${Date.now()}`,
      assetKey: targetAsset.key,
      assetLabel: targetAsset.label,
      kind: selectedKind,
      name,
      enabled: true,
      soundEnabled,
      telegramEnabled,
      browserPushEnabled,
      cooldownSeconds: Math.max(15, cooldownSec),
      minDurationSeconds: Math.max(0, durationSec),
      scoreDeltaPts: selectedKind === 'velocity_breakout' ? threshold : undefined,
      windowHours: selectedKind === 'velocity_breakout' ? 4 : undefined,
      thresholdValue: threshold,
      customMetric: selectedKind === 'custom' ? customMetric : undefined,
      customOperator: selectedKind === 'custom' ? customOp : undefined,
    });
    if (soundEnabled) playAlertChime('info');
  };

  const handleTestTelegram = async () => {
    setPingStatus('Sending…');
    try {
      const res = await fetch('/api/alerts/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Smart Pattern Detector Test',
          assetLabel: targetAsset.label,
          severity: 'alpha',
          whyFired: [
            `Rule verified for ${targetAsset.label}`,
            `Cooldown ${cooldownSec}s · Min duration ${durationSec}s`,
          ],
        }),
      });
      const data = (await res.json()) as { mode?: string };
      if (soundEnabled) playAlertChime('alpha');
      setPingStatus(
        data.mode === 'telegram_live'
          ? 'Delivered to Telegram!'
          : 'Preview sent (Telegram env ready in production)'
      );
    } catch {
      setPingStatus('Ping failed');
    }
    setTimeout(() => setPingStatus(null), 3500);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-lg flex-col border-l border-[#1E293B] bg-[#0B0F17] text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#1E293B] px-5 py-4">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-amber-400" />
            <div>
              <h2 className="font-mono text-sm font-bold text-white">Smart Pattern Detector</h2>
              <p className="text-[11px] text-slate-400">
                Target: <span className="text-cyan-300">{targetAsset.label}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#1E293B] p-1.5 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Built-in + Custom Rule Builder */}
          <div className="space-y-3 rounded-xl border border-[#1E293B] bg-[#0F1520] p-4">
            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              Create Alert Rule
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {BUILT_IN_ALERT_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.kind}
                  type="button"
                  onClick={() => {
                    setSelectedKind(tpl.kind);
                    setThreshold(tpl.defaultThreshold);
                    setDurationSec(tpl.defaultDurationSec);
                    setCooldownSec(tpl.defaultCooldownSec);
                  }}
                  className={`rounded-lg border p-2 text-left transition ${
                    selectedKind === tpl.kind
                      ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                      : 'border-[#1E293B] bg-[#080B11] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="font-mono text-[11px] font-bold">{tpl.name}</div>
                  <div className="mt-0.5 line-clamp-2 text-[10px] text-slate-400">
                    {tpl.description}
                  </div>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedKind('alpha_confluence')}
                className={`rounded-lg border p-2 text-left transition ${
                  selectedKind === 'alpha_confluence'
                    ? 'border-emerald-400/60 bg-emerald-500/15 text-white'
                    : 'border-[#1E293B] bg-[#080B11] text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[11px] font-bold">
                  <span>Alpha Confluence</span>
                  {!ogUnlocked && <Lock className="h-3 w-3 text-amber-400" />}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">
                  All Gates + High Pillars + Organic Co-Buy (OG Pass)
                </div>
              </button>
              <button
                type="button"
                onClick={() => setSelectedKind('custom')}
                className={`col-span-2 rounded-lg border p-2 text-left transition ${
                  selectedKind === 'custom'
                    ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                    : 'border-[#1E293B] bg-[#080B11] text-slate-400 hover:text-slate-200'
                }`}
              >
                <div className="font-mono text-[11px] font-bold">
                  Custom Builder: When [metric] [op] [value] for [duration]
                </div>
              </button>
            </div>

            {selectedKind === 'custom' && (
              <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#1E293B] bg-[#080B11] p-2.5 font-mono text-xs">
                <select
                  value={customMetric}
                  onChange={(e) => setCustomMetric(e.target.value as CustomMetric)}
                  className="rounded border border-[#1E293B] bg-[#0F1520] px-2 py-1 text-slate-200"
                >
                  <option value="mindshare_score">Mindshare Score</option>
                  <option value="yes_odds">YES Odds %</option>
                  <option value="funding_8h">8h Funding %</option>
                  <option value="curve_pct">Curve %</option>
                  <option value="buy_sell_ratio">B/S Ratio</option>
                </select>
                <select
                  value={customOp}
                  onChange={(e) => setCustomOp(e.target.value as CustomOperator)}
                  className="rounded border border-[#1E293B] bg-[#0F1520] px-2 py-1 text-slate-200"
                >
                  <option value=">=">&gt;=</option>
                  <option value=">">&gt;</option>
                  <option value="<=">&lt;=</option>
                  <option value="<">&lt;</option>
                </select>
                <input
                  type="number"
                  step="any"
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value) || 0)}
                  className="rounded border border-[#1E293B] bg-[#0F1520] px-2 py-1 text-white tabular-nums"
                />
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 font-mono text-[10px]">
              <label className="rounded border border-[#1E293B] bg-[#080B11] p-2">
                <span className="block text-slate-400">Threshold</span>
                <input
                  type="number"
                  step="any"
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value) || 0)}
                  className="mt-0.5 w-full bg-transparent text-xs font-bold text-white outline-none tabular-nums"
                />
              </label>
              <label className="rounded border border-[#1E293B] bg-[#080B11] p-2">
                <span className="block text-slate-400">Min Duration (s)</span>
                <input
                  type="number"
                  min={0}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Math.max(0, Number(e.target.value) || 0))}
                  className="mt-0.5 w-full bg-transparent text-xs font-bold text-white outline-none tabular-nums"
                />
              </label>
              <label className="rounded border border-[#1E293B] bg-[#080B11] p-2">
                <span className="block text-slate-400">Cooldown (s)</span>
                <input
                  type="number"
                  min={15}
                  value={cooldownSec}
                  onChange={(e) => setCooldownSec(Math.max(15, Number(e.target.value) || 15))}
                  className="mt-0.5 w-full bg-transparent text-xs font-bold text-white outline-none tabular-nums"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-3 font-mono text-[11px] text-slate-300">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={soundEnabled}
                  onChange={(e) => setSoundEnabled(e.target.checked)}
                  className="accent-emerald-400"
                />
                Desktop Audio Ping
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={telegramEnabled}
                  onChange={(e) => setTelegramEnabled(e.target.checked)}
                  className="accent-emerald-400"
                />
                Telegram Push (SovereignNotifier)
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={browserPushEnabled}
                  onChange={(e) => {
                    if (e.target.checked && typeof Notification !== 'undefined') {
                      Notification.requestPermission().catch(() => {});
                    }
                    setBrowserPushEnabled(e.target.checked);
                  }}
                  className="accent-emerald-400"
                />
                Browser Push
              </label>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleSave}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 font-mono text-xs font-bold text-black hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                Save Alert Rule
              </button>
              <button
                type="button"
                onClick={handleTestTelegram}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 font-mono text-xs font-bold text-cyan-300 hover:bg-cyan-500/20"
              >
                <Send className="h-3.5 w-3.5" />
                Test Ping
              </button>
            </div>
            {pingStatus && (
              <div className="font-mono text-[10px] text-emerald-400">{pingStatus}</div>
            )}
          </div>

          {/* Active Rules */}
          <div className="space-y-2">
            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Active Rules ({rules.length})
            </div>
            {rules.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between rounded-lg border border-[#1E293B] bg-[#0F1520] px-3 py-2 text-xs"
              >
                <div>
                  <div className="font-mono text-[11px] font-bold text-white">{r.name}</div>
                  <div className="font-mono text-[10px] text-slate-400">
                    {r.assetLabel} · min {r.minDurationSeconds}s · cooldown {r.cooldownSeconds}s
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleRule(r.id)}
                    className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
                      r.enabled
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {r.enabled ? 'ON' : 'PAUSED'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRule(r.id)}
                    className="text-slate-500 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Recent Fired Events with R4 "Why this fired" */}
          <div className="space-y-2">
            <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Triggered Alert Feed ({events.length})
            </div>
            {events.length === 0 ? (
              <div className="rounded-lg border border-[#1E293B] bg-[#0F1520] p-3 font-mono text-[11px] text-slate-500">
                No alerts fired yet. Save a rule or click Test Ping.
              </div>
            ) : (
              events.slice(0, 8).map((ev) => (
                <div
                  key={ev.id}
                  className={`rounded-lg border p-3 text-xs ${
                    ev.severity === 'warning'
                      ? 'border-rose-500/40 bg-rose-500/10'
                      : 'border-emerald-500/40 bg-emerald-500/10'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[11px] font-bold text-white">
                    <span className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      {ev.title}
                    </span>
                    <span className="text-[10px] text-slate-400">{ev.firedAt}</span>
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-300">
                    {ev.whyFired.join(' · ')}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
