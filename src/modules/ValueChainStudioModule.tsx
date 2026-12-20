import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw, Save, Search } from 'lucide-react';
import canonicalCatalog from '../data/canonicalCatalog.json';
import { useToast } from '../components/ToastProvider';

interface MaterialEntry {
  id: string;
  stage: 'raw' | 'intermediate' | 'final';
  group: string;
  nameId: string;
  nameEn: string;
  unitWeightKg: number;
  marketRpPerKg: number;
}

interface RecipeIO {
  materialId: string;
  kg: number;
}

interface RecipeEntry {
  id: string;
  stationId: string;
  mode?: string;
  inputs: RecipeIO[];
  outputs: RecipeIO[];
  baseDurationSec: number;
  subsidyRpPerBatch?: number;
  environmentScoreDelta?: number;
}

const STORAGE_KEY = 'bg_admin_value_chain_draft_v1';

export function ValueChainStudioModule({ isAdmin }: { isAdmin: boolean }) {
  const { notify } = useToast();
  const [subTab, setSubTab] = useState<'materials' | 'recipes'>('materials');
  const [query, setQuery] = useState('');

  const [materials, setMaterials] = useState<MaterialEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { materials?: MaterialEntry[] };
        if (Array.isArray(parsed.materials) && parsed.materials.length > 0) return parsed.materials;
      }
    } catch {
      // ignore
    }
    return canonicalCatalog.materials as unknown as MaterialEntry[];
  });

  const [recipes, setRecipes] = useState<RecipeEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { recipes?: RecipeEntry[] };
        if (Array.isArray(parsed.recipes) && parsed.recipes.length > 0) return parsed.recipes;
      }
    } catch {
      // ignore
    }
    return canonicalCatalog.recipes as unknown as RecipeEntry[];
  });

  const matMap = useMemo(() => {
    const map = new Map<string, MaterialEntry>();
    for (const m of materials) map.set(m.id, m);
    return map;
  }, [materials]);

  const recipeChecks = useMemo(() => {
    return recipes.map((r) => {
      const inKg = r.inputs.reduce((s, x) => s + x.kg, 0);
      const outKg = r.outputs.reduce((s, x) => s + x.kg, 0);
      const massOk = outKg <= inKg + 1e-6;
      const inRp = r.inputs.reduce((s, x) => s + x.kg * (matMap.get(x.materialId)?.marketRpPerKg ?? 0), 0);
      const outRp =
        r.outputs.reduce((s, x) => s + x.kg * (matMap.get(x.materialId)?.marketRpPerKg ?? 0), 0) +
        (r.subsidyRpPerBatch ?? 0);
      const marginRp = outRp - inRp;
      const marginOk = marginRp > 0;
      return { id: r.id, inKg, outKg, massOk, inRp, outRp, marginRp, marginOk };
    });
  }, [recipes, matMap]);

  const invalidCount = recipeChecks.filter((c) => !c.massOk || !c.marginOk).length;

  const filteredMaterials = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        m.nameId.toLowerCase().includes(q) ||
        m.nameEn.toLowerCase().includes(q),
    );
  }, [materials, query]);

  const filteredRecipes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return recipes;
    return recipes.filter(
      (r) => r.id.toLowerCase().includes(q) || r.stationId.toLowerCase().includes(q),
    );
  }, [recipes, query]);

  const handleSaveDraft = () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ materials, recipes }));
    notify(
      invalidCount > 0 ? 'error' : 'success',
      invalidCount > 0 ? `Draft saved with ${invalidCount} validation warning(s)` : 'Value-Chain draft validated & saved',
      `${materials.length} materials • ${recipes.length} recipes checked.`,
    );
  };

  const handleResetCanonical = () => {
    localStorage.removeItem(STORAGE_KEY);
    setMaterials(canonicalCatalog.materials as unknown as MaterialEntry[]);
    setRecipes(canonicalCatalog.recipes as unknown as RecipeEntry[]);
    notify('info', 'Reset to canonical catalog', 'Restored 84 materials & 70 recipes.');
  };

  return (
    <div className="space-y-5 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-100">Value-Chain &amp; Margin Studio</h2>
          <p className="text-xs text-slate-400">
            {materials.length} Materials · {recipes.length} Multi-I/O Recipes · Auto-validator for mass conservation &amp; positive margin
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
              invalidCount === 0
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
            }`}
          >
            {invalidCount === 0 ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            {invalidCount === 0 ? 'All 70 recipes valid' : `${invalidCount} violation(s)`}
          </span>
          <button
            type="button"
            onClick={handleResetCanonical}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Rollback
          </button>
          <button
            type="button"
            disabled={!isAdmin && false}
            onClick={handleSaveDraft}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
          >
            <Save className="h-3.5 w-3.5" />
            Save Draft
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab('materials')}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
            subTab === 'materials' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
          }`}
        >
          Materials ({materials.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('recipes')}
          className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
            subTab === 'recipes' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
          }`}
        >
          Recipes &amp; Validator ({recipes.length})
        </button>
        <div className="relative ml-auto w-64">
          <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter ID / name..."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>
      </div>

      {subTab === 'materials' ? (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Material ID</th>
                <th className="px-3 py-2.5">Stage</th>
                <th className="px-3 py-2.5">Group</th>
                <th className="px-3 py-2.5">Name (ID)</th>
                <th className="px-3 py-2.5">Market Rp / kg</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredMaterials.map((m) => (
                <tr key={m.id} className="hover:bg-slate-800/40">
                  <td className="px-3 py-2 font-mono text-[11px] text-amber-300">{m.id}</td>
                  <td className="px-3 py-2 capitalize text-slate-300">{m.stage}</td>
                  <td className="px-3 py-2 font-bold text-slate-200">{m.group}</td>
                  <td className="px-3 py-2 text-slate-200">{m.nameId}</td>
                  <td className="px-3 py-2">
                    <input
                      type="number"
                      min={0}
                      step={100}
                      value={m.marketRpPerKg}
                      onChange={(e) => {
                        const val = Math.max(0, Number(e.target.value) || 0);
                        setMaterials((prev) =>
                          prev.map((x) => (x.id === m.id ? { ...x, marketRpPerKg: val } : x)),
                        );
                      }}
                      className="w-28 rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-emerald-300"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/70">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Recipe ID</th>
                <th className="px-3 py-2.5">Station</th>
                <th className="px-3 py-2.5">Mass (In → Out)</th>
                <th className="px-3 py-2.5">Margin (Rp)</th>
                <th className="px-3 py-2.5">Env Δ</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredRecipes.map((r) => {
                const chk = recipeChecks.find((c) => c.id === r.id)!;
                const ok = chk.massOk && chk.marginOk;
                return (
                  <tr key={r.id} className={ok ? 'hover:bg-slate-800/40' : 'bg-rose-950/30'}>
                    <td className="px-3 py-2 font-mono text-[11px] text-sky-300">{r.id}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-300">{r.stationId}</td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {chk.inKg.toFixed(1)} → {chk.outKg.toFixed(1)} kg
                    </td>
                    <td className={`px-3 py-2 font-mono font-bold ${chk.marginOk ? 'text-emerald-300' : 'text-rose-300'}`}>
                      {chk.marginRp >= 0 ? '+' : ''}
                      Rp {Math.round(chk.marginRp).toLocaleString('id-ID')}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-300">
                      {r.environmentScoreDelta ?? 0}
                    </td>
                    <td className="px-3 py-2">
                      {ok ? (
                        <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                          PASS
                        </span>
                      ) : (
                        <span className="rounded bg-rose-500/25 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                          {!chk.massOk ? 'MASS VIOLATION' : 'NEGATIVE MARGIN'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
