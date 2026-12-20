import { useState } from 'react';
import { Factory, MapPin, RotateCcw, Save } from 'lucide-react';
import canonicalCatalog from '../data/canonicalCatalog.json';
import { useToast } from '../components/ToastProvider';

interface StationEntry {
  id: string;
  clusterId: string;
  tier: number;
  nameId: string;
  nameEn: string;
  x: number;
  z: number;
  inMaxKgLv1: number;
  outMaxKgLv1: number;
  inboundAnchor: { x: number; y: number; z: number };
  outboundAnchor: { x: number; y: number; z: number };
  upgradeCostsRp: number[];
  accentHex: string;
}

interface ClusterEntry {
  id: string;
  nameId: string;
  centerX: number;
  centerZ: number;
  accentHex: string;
}

const STORAGE_KEY = 'bg_admin_stations_draft_v1';

export function StationCompoundModule() {
  const { notify } = useToast();
  const [selectedCluster, setSelectedCluster] = useState<string>('all');
  const clusters = Object.values(canonicalCatalog.clusters) as ClusterEntry[];

  const [stations, setStations] = useState<StationEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as StationEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return canonicalCatalog.stations as unknown as StationEntry[];
  });

  const visibleStations =
    selectedCluster === 'all'
      ? stations
      : stations.filter((s) => s.clusterId === selectedCluster);

  const handleSave = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stations));
    notify('success', 'Station layout saved', `${stations.length} stations across ${clusters.length} clusters.`);
  };

  const handleReset = () => {
    localStorage.removeItem(STORAGE_KEY);
    setStations(canonicalCatalog.stations as unknown as StationEntry[]);
    notify('info', 'Reset stations to canonical layout');
  };

  return (
    <div className="space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-100">27-Station Compound &amp; Port Map Editor</h2>
          <p className="text-xs text-slate-400">
            6 Industrial Clusters (incl. Cluster 6 Lab Teknologi Hijau) · Green Input &amp; Orange Output Port Offsets
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Rollback
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </button>
        </div>
      </div>

      {/* 6-Cluster Compound Schematic */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-300">
            <MapPin className="h-4 w-4" />
            West–South Corridor Schematic (6 Clusters)
          </div>
          <svg viewBox="-540 60 200 310" className="h-60 w-full rounded-lg border border-slate-800 bg-slate-950">
            <polyline
              points="-507,39 -472,96 -462,140 -452,184 -438,228 -418,270 -386,304 -192,334"
              fill="none"
              stroke="#334155"
              strokeWidth="4"
            />
            {clusters.map((c) => (
              <g
                key={c.id}
                onClick={() => setSelectedCluster(c.id)}
                className="cursor-pointer"
              >
                <circle
                  cx={c.centerX}
                  cy={c.centerZ}
                  r={selectedCluster === c.id ? 14 : 11}
                  fill={c.accentHex}
                  fillOpacity={0.28}
                  stroke={c.accentHex}
                  strokeWidth={selectedCluster === c.id ? 2.5 : 1.5}
                />
                <text
                  x={c.centerX + 15}
                  y={c.centerZ + 3}
                  fill="#e2e8f0"
                  fontSize="7.5"
                  fontWeight="bold"
                >
                  {c.nameId.replace('Klaster ', '')}
                </text>
              </g>
            ))}
            {stations.map((s) => (
              <circle key={s.id} cx={s.x} cy={s.z} r={2.4} fill={s.accentHex} />
            ))}
          </svg>
        </div>

        <div className="flex flex-col gap-2 lg:col-span-2">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCluster('all')}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold ${
                selectedCluster === 'all' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              All ({stations.length})
            </button>
            {clusters.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCluster(c.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold ${
                  selectedCluster === c.id ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c.accentHex }} />
                {c.nameId.replace('Klaster ', '')}
              </button>
            ))}
          </div>

          <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/70">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-slate-800 bg-slate-900 text-[11px] uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2">Station</th>
                  <th className="px-3 py-2">Pos (X,Z)</th>
                  <th className="px-3 py-2">In/Out Lv.1</th>
                  <th className="px-3 py-2">Unlock Rp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {visibleStations.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-800/40">
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                        <Factory className="h-3.5 w-3.5 shrink-0" style={{ color: s.accentHex }} />
                        <span>{s.nameId}</span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-500">{s.id}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-300">
                      ({s.x}, {s.z})
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-emerald-300">
                      {s.inMaxKgLv1}/{s.outMaxKgLv1} kg
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={0}
                        step={5000}
                        value={s.upgradeCostsRp[0] ?? 0}
                        onChange={(e) => {
                          const nextVal = Math.max(0, Number(e.target.value) || 0);
                          setStations((prev) =>
                            prev.map((x) =>
                              x.id === s.id
                                ? { ...x, upgradeCostsRp: [nextVal, ...x.upgradeCostsRp.slice(1)] }
                                : x,
                            ),
                          );
                        }}
                        className="w-28 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-amber-300"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
