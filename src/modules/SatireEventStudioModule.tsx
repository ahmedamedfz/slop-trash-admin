import { useState } from 'react';
import { CloudRain, KeyRound, Megaphone, RotateCcw, UploadCloud } from 'lucide-react';
import canonicalCatalog from '../data/canonicalCatalog.json';
import { useToast } from '../components/ToastProvider';

interface SatireTuning {
  workerHireCostRp: number;
  workerPpeCostRp: number;
  workerDailyWageRp: number;
  manualNguliBoostMult: number;
  whistleRadiusM: number;
  whistleBuffSec: number;
  whistleCooldownSec: number;
  rainNonMotorSpeedMult: number;
  rainWasherSpeedMult: number;
  dlhSidakIntervalDays: number;
  dlhAdipuraThreshold: number;
  dlhFineThreshold: number;
  dlhAdipuraGrantRp: number;
  dlhSidakFineRp: number;
  debugSecretKey: string;
}

const STORAGE_KEY = 'bg_admin_satire_tuning_v1';
const SNAPSHOT_KEY = 'bg_admin_satire_prev_snapshot_v1';

export function SatireEventStudioModule() {
  const { notify } = useToast();
  const [tuning, setTuning] = useState<SatireTuning>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return { ...canonicalCatalog.satireAndWorkerTuning, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return canonicalCatalog.satireAndWorkerTuning as SatireTuning;
  });

  const [publishedVersion, setPublishedVersion] = useState<number>(1);

  const updateNum = (key: keyof SatireTuning, raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    setTuning((prev) => ({ ...prev, [key]: val }));
  };

  const handlePublish = () => {
    const prev = localStorage.getItem(STORAGE_KEY);
    if (prev) localStorage.setItem(SNAPSHOT_KEY, prev);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tuning));
    setPublishedVersion((v) => v + 1);
    notify(
      'success',
      `Published Satire & Worker Tuning v${publishedVersion + 1}`,
      'Snapshot stored locally for instant rollback; run SQL migration to sync live Supabase.',
    );
  };

  const handleRollback = () => {
    const prev = localStorage.getItem(SNAPSHOT_KEY);
    if (prev) {
      const parsed = JSON.parse(prev) as SatireTuning;
      setTuning(parsed);
      localStorage.setItem(STORAGE_KEY, prev);
      notify('info', 'Rolled back to previous snapshot');
    } else {
      setTuning(canonicalCatalog.satireAndWorkerTuning as SatireTuning);
      localStorage.removeItem(STORAGE_KEY);
      notify('info', 'Rolled back to canonical defaults');
    }
  };

  return (
    <div className="space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-100">Worker / Weather / Satire Event Studio</h2>
          <p className="text-xs text-slate-400">
            Tune Phase G micro-drama, Peluit Mandor [V], Hujan Deras Bekasi, Sidak DLH &amp; Secret Debug Key · v{publishedVersion}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRollback}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Rollback Snapshot
          </button>
          <button
            type="button"
            onClick={handlePublish}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            1-Click Publish
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Workers & Whistle */}
        <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
            <Megaphone className="h-4 w-4" />
            Workers &amp; Peluit Mandor [V]
          </div>
          <label className="block text-xs text-slate-300">
            Hire Cost (Rp)
            <input
              type="number"
              value={tuning.workerHireCostRp}
              onChange={(e) => updateNum('workerHireCostRp', e.target.value)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
            />
          </label>
          <label className="block text-xs text-slate-300">
            Worker PPE Cost (Rp)
            <input
              type="number"
              value={tuning.workerPpeCostRp}
              onChange={(e) => updateNum('workerPpeCostRp', e.target.value)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
            />
          </label>
          <label className="block text-xs text-slate-300">
            Daily Wage &amp; Coffee (Rp)
            <input
              type="number"
              value={tuning.workerDailyWageRp}
              onChange={(e) => updateNum('workerDailyWageRp', e.target.value)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
            />
          </label>
          <label className="block text-xs text-slate-300">
            Whistle Radius (m) / Cooldown (s)
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input
                type="number"
                value={tuning.whistleRadiusM}
                onChange={(e) => updateNum('whistleRadiusM', e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
              />
              <input
                type="number"
                value={tuning.whistleCooldownSec}
                onChange={(e) => updateNum('whistleCooldownSec', e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
              />
            </div>
          </label>
        </section>

        {/* Weather & DLH Sidak */}
        <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
            <CloudRain className="h-4 w-4" />
            Bekasi Rain &amp; Sidak DLH
          </div>
          <label className="block text-xs text-slate-300">
            Rain Non-Motor Cart Multiplier
            <input
              type="number"
              step="0.05"
              value={tuning.rainNonMotorSpeedMult}
              onChange={(e) => updateNum('rainNonMotorSpeedMult', e.target.value)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
            />
          </label>
          <label className="block text-xs text-slate-300">
            Rain Washer Boost Multiplier
            <input
              type="number"
              step="0.05"
              value={tuning.rainWasherSpeedMult}
              onChange={(e) => updateNum('rainWasherSpeedMult', e.target.value)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-white"
            />
          </label>
          <label className="block text-xs text-slate-300">
            Adipura Mini Grant / DLH Fine (Rp)
            <div className="mt-1 grid grid-cols-2 gap-2">
              <input
                type="number"
                value={tuning.dlhAdipuraGrantRp}
                onChange={(e) => updateNum('dlhAdipuraGrantRp', e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-emerald-300"
              />
              <input
                type="number"
                value={tuning.dlhSidakFineRp}
                onChange={(e) => updateNum('dlhSidakFineRp', e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-rose-300"
              />
            </div>
          </label>
          <label className="block text-xs text-slate-300">
            Manual [E] Nguli Boost Multiplier
            <input
              type="number"
              step="0.1"
              value={tuning.manualNguliBoostMult}
              onChange={(e) => updateNum('manualNguliBoostMult', e.target.value)}
              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-amber-300"
            />
          </label>
        </section>

        {/* Secret Debug Key */}
        <section className="space-y-3 rounded-xl border border-fuchsia-500/30 bg-slate-900/70 p-4">
          <div className="flex items-center gap-2 text-sm font-bold text-fuchsia-300">
            <KeyRound className="h-4 w-4" />
            In-Game Debug Secret Key
          </div>
          <label className="block text-xs text-slate-300">
            Secret Key String
            <input
              type="text"
              value={tuning.debugSecretKey}
              onChange={(e) => setTuning((prev) => ({ ...prev, debugSecretKey: e.target.value }))}
              className="mt-1 w-full rounded border border-fuchsia-500/40 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-fuchsia-200"
            />
          </label>
          <p className="text-[11px] leading-relaxed text-slate-400">
            Default key is <code className="text-fuchsia-300">aduhai</code>. Typing it directly in-game toggles Unlimited Money, Speed multipliers, 27-station unlock, and Cluster 1–6 teleports.
          </p>
        </section>
      </div>
    </div>
  );
}
