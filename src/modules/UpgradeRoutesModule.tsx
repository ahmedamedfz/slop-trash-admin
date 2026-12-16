import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Cog,
  HeartPulse,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sliders,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from '../components/ToastProvider';
import type { GroupCode, UpgradeKind, UpgradeRouteRow, WasteTagRow } from '../types/database';

type KindFilter = 'all' | UpgradeKind;
type StatsEditorMode = 'structured' | 'raw';

const GROUP_CODES: GroupCode[] = ['A', 'B', 'C', 'D', 'E'];

const KIND_META: Record<
  UpgradeKind,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
  }
> = {
  bag: {
    label: 'Karung',
    shortLabel: 'Bag',
    badgeClass: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  },
  tool: {
    label: 'Alat & APD',
    shortLabel: 'Tool',
    badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  },
  machine: {
    label: 'Mesin Tier 2',
    shortLabel: 'Machine',
    badgeClass: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  },
  healing: {
    label: 'Warung Kopi & P3K',
    shortLabel: 'Healing',
    badgeClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  },
};

const TOOL_NUMERIC_FIELDS: ReadonlyArray<{
  key: string;
  label: string;
  step: string;
  placeholder: string;
}> = [
  { key: 'speedBonusPerLevel', label: 'Speed Bonus / Level', step: '0.01', placeholder: 'e.g. 0.08' },
  { key: 'sinkMitigationPerLevel', label: 'Sink Mitigation / Level', step: '0.01', placeholder: 'e.g. 0.15' },
  { key: 'radiusBonusPerLevel', label: 'Radius Bonus / Level', step: '0.05', placeholder: 'e.g. 0.35' },
  { key: 'metalRadiusPerLevel', label: 'Metal Radius / Level', step: '0.05', placeholder: 'e.g. 0.6' },
  { key: 'capacityMultiplier', label: 'Capacity Multiplier', step: '0.05', placeholder: 'e.g. 1.25' },
  { key: 'speedBonus', label: 'Flat Speed Bonus', step: '0.01', placeholder: 'e.g. 0.1' },
  { key: 'fatigueReduction', label: 'Fatigue Reduction', step: '0.01', placeholder: 'e.g. 0.2' },
];

const KNOWN_STATS_KEYS: Record<UpgradeKind, ReadonlySet<string>> = {
  bag: new Set(['group', 'capacitiesByLevel']),
  healing: new Set(['clearFatigue', 'clearInjury', 'restoreStamina']),
  machine: new Set(['baseHopperCapacity', 'requireAnyTags', 'excludeTags']),
  tool: new Set([...TOOL_NUMERIC_FIELDS.map((f) => f.key), 'injuryImmunity']),
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatRp(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

function normalizeHexColor(value: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#f59e0b';
}

function getNumericStat(stats: Record<string, unknown>, key: string): number | undefined {
  const val = stats[key];
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val;
  }
  return undefined;
}

function getNumberArrayStat(stats: Record<string, unknown>, key: string): number[] {
  const val = stats[key];
  if (!Array.isArray(val)) return [];
  return val.map((entry) => {
    const n = Number(entry);
    return Number.isFinite(n) ? n : 0;
  });
}

function getStringArrayStat(stats: Record<string, unknown>, key: string): string[] {
  const val = stats[key];
  if (!Array.isArray(val)) return [];
  return val.filter((entry): entry is string => typeof entry === 'string');
}

function getGroupStat(stats: Record<string, unknown>): GroupCode {
  const val = stats.group;
  if (typeof val === 'string' && GROUP_CODES.includes(val as GroupCode)) {
    return val as GroupCode;
  }
  return 'A';
}

function normalizeRouteRow(row: UpgradeRouteRow): UpgradeRouteRow {
  const costs = Array.isArray(row.costs_rp)
    ? row.costs_rp.map((n) => {
        const parsed = Number(n);
        return Number.isFinite(parsed) ? parsed : 0;
      })
    : [0];

  return {
    id: row.id,
    kind: row.kind,
    tier: Number.isFinite(Number(row.tier)) ? Math.max(1, Math.round(Number(row.tier))) : 1,
    name_id: row.name_id ?? '',
    name_en: row.name_en ?? '',
    desc_id: row.desc_id ?? '',
    desc_en: row.desc_en ?? '',
    max_level: Number.isFinite(Number(row.max_level)) ? Math.max(1, Math.round(Number(row.max_level))) : 1,
    costs_rp: costs.length > 0 ? costs : [0],
    stats: isPlainObject(row.stats) ? { ...row.stats } : {},
    requires_id: row.requires_id ?? null,
    enabled_in_phase1: Boolean(row.enabled_in_phase1),
    accent_hex: row.accent_hex || '#f59e0b',
    sort_order: Number.isFinite(Number(row.sort_order)) ? Math.round(Number(row.sort_order)) : 0,
    is_published: Boolean(row.is_published),
    updated_at: row.updated_at,
  };
}

function createEmptyRoute(defaultKind: UpgradeKind, nextSortOrder: number): UpgradeRouteRow {
  const defaultStats: Record<string, unknown> =
    defaultKind === 'bag'
      ? { group: 'A', capacitiesByLevel: [15, 30, 50] }
      : defaultKind === 'healing'
        ? { clearFatigue: 30, clearInjury: 0, restoreStamina: 50 }
        : defaultKind === 'machine'
          ? { baseHopperCapacity: 40, requireAnyTags: [], excludeTags: [] }
          : {};

  return {
    id: '',
    kind: defaultKind,
    tier: defaultKind === 'machine' ? 2 : 1,
    name_id: '',
    name_en: '',
    desc_id: '',
    desc_en: '',
    max_level: defaultKind === 'bag' ? 3 : 1,
    costs_rp: defaultKind === 'bag' ? [15000, 45000, 120000] : [25000],
    stats: defaultStats,
    requires_id: null,
    enabled_in_phase1: defaultKind !== 'machine',
    accent_hex:
      defaultKind === 'bag'
        ? '#38bdf8'
        : defaultKind === 'healing'
          ? '#10b981'
          : defaultKind === 'machine'
            ? '#a78bfa'
            : '#f59e0b',
    sort_order: nextSortOrder,
    is_published: false,
  };
}

function KindIcon({ kind, className }: { kind: UpgradeKind; className?: string }) {
  switch (kind) {
    case 'bag':
      return <Package className={className} />;
    case 'tool':
      return <Wrench className={className} />;
    case 'machine':
      return <Cog className={className} />;
    case 'healing':
      return <HeartPulse className={className} />;
  }
}

export function UpgradeRoutesModule({ isAdmin }: { isAdmin: boolean }) {
  const { notify } = useToast();

  const [routes, setRoutes] = useState<UpgradeRouteRow[]>([]);
  const [wasteTags, setWasteTags] = useState<WasteTagRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [draft, setDraft] = useState<UpgradeRouteRow | null>(null);

  const [statsMode, setStatsMode] = useState<StatsEditorMode>('structured');
  const [rawStatsText, setRawStatsText] = useState('{}');
  const [rawStatsError, setRawStatsError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const loadData = useCallback(
    async (preserveSelectionId?: string | null) => {
      setLoading(true);
      try {
        const [routesRes, tagsRes] = await Promise.all([
          supabase
            .from('upgrade_routes')
            .select('*')
            .order('kind', { ascending: true })
            .order('sort_order', { ascending: true })
            .order('id', { ascending: true }),
          supabase
            .from('waste_tags')
            .select('*')
            .order('sort_order', { ascending: true })
            .order('id', { ascending: true }),
        ]);

        if (routesRes.error) {
          throw routesRes.error;
        }
        if (tagsRes.error) {
          throw tagsRes.error;
        }

        const loadedRoutes = ((routesRes.data ?? []) as UpgradeRouteRow[]).map(normalizeRouteRow);
        const loadedTags = (tagsRes.data ?? []) as WasteTagRow[];

        setRoutes(loadedRoutes);
        setWasteTags(loadedTags);

        const targetId = preserveSelectionId !== undefined ? preserveSelectionId : selectedId;
        if (targetId) {
          const matched = loadedRoutes.find((r) => r.id === targetId);
          if (matched) {
            setSelectedId(matched.id);
            setIsCreatingNew(false);
            setDraft({ ...matched, costs_rp: [...matched.costs_rp], stats: { ...matched.stats } });
            setRawStatsText(JSON.stringify(matched.stats, null, 2));
            setRawStatsError(null);
            setConfirmDeleteOpen(false);
          } else if (loadedRoutes.length > 0) {
            const first = loadedRoutes[0];
            setSelectedId(first.id);
            setIsCreatingNew(false);
            setDraft({ ...first, costs_rp: [...first.costs_rp], stats: { ...first.stats } });
            setRawStatsText(JSON.stringify(first.stats, null, 2));
            setRawStatsError(null);
            setConfirmDeleteOpen(false);
          } else {
            setSelectedId(null);
            setDraft(null);
          }
        } else if (!isCreatingNew && loadedRoutes.length > 0) {
          const first = loadedRoutes[0];
          setSelectedId(first.id);
          setDraft({ ...first, costs_rp: [...first.costs_rp], stats: { ...first.stats } });
          setRawStatsText(JSON.stringify(first.stats, null, 2));
          setRawStatsError(null);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load upgrade routes';
        notify('error', 'Load failed', message);
      } finally {
        setLoading(false);
      }
    },
    [isCreatingNew, notify, selectedId],
  );

  useEffect(() => {
    void loadData(null);
  }, []);

  const countsByKind = useMemo(() => {
    const counts: Record<KindFilter, number> = {
      all: routes.length,
      bag: 0,
      tool: 0,
      machine: 0,
      healing: 0,
    };
    for (const r of routes) {
      counts[r.kind] += 1;
    }
    return counts;
  }, [routes]);

  const filteredRoutes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return routes.filter((route) => {
      if (kindFilter !== 'all' && route.kind !== kindFilter) {
        return false;
      }
      if (!q) return true;
      return (
        route.id.toLowerCase().includes(q) ||
        route.name_id.toLowerCase().includes(q) ||
        route.name_en.toLowerCase().includes(q) ||
        route.desc_id.toLowerCase().includes(q) ||
        route.desc_en.toLowerCase().includes(q) ||
        route.kind.toLowerCase().includes(q)
      );
    });
  }, [kindFilter, routes, searchQuery]);

  const otherRoutes = useMemo(() => {
    if (!draft) return routes;
    return routes.filter((r) => r.id !== draft.id);
  }, [draft, routes]);

  const extraStatsKeys = useMemo(() => {
    if (!draft) return [];
    const known = KNOWN_STATS_KEYS[draft.kind];
    return Object.keys(draft.stats).filter((key) => !known.has(key));
  }, [draft]);

  const selectRoute = useCallback((route: UpgradeRouteRow) => {
    setSelectedId(route.id);
    setIsCreatingNew(false);
    setDraft({
      ...route,
      costs_rp: [...route.costs_rp],
      stats: { ...route.stats },
    });
    setRawStatsText(JSON.stringify(route.stats, null, 2));
    setRawStatsError(null);
    setConfirmDeleteOpen(false);
  }, []);

  const handleNewRoute = useCallback(() => {
    const defaultKind: UpgradeKind = kindFilter === 'all' ? 'tool' : kindFilter;
    const maxSort = routes.reduce((acc, r) => Math.max(acc, r.sort_order), 0);
    const empty = createEmptyRoute(defaultKind, maxSort + 10);
    setSelectedId(null);
    setIsCreatingNew(true);
    setDraft(empty);
    setStatsMode('structured');
    setRawStatsText(JSON.stringify(empty.stats, null, 2));
    setRawStatsError(null);
    setConfirmDeleteOpen(false);
  }, [kindFilter, routes]);

  const updateDraft = useCallback((updater: (prev: UpgradeRouteRow) => UpgradeRouteRow) => {
    setDraft((prev) => (prev ? updater(prev) : prev));
  }, []);

  const updateStats = useCallback((updater: (prevStats: Record<string, unknown>) => Record<string, unknown>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const nextStats = updater({ ...prev.stats });
      setRawStatsText(JSON.stringify(nextStats, null, 2));
      setRawStatsError(null);
      return { ...prev, stats: nextStats };
    });
  }, []);

  const handleSwitchStatsMode = useCallback(
    (nextMode: StatsEditorMode) => {
      if (!draft || nextMode === statsMode) return;
      if (nextMode === 'raw') {
        setRawStatsText(JSON.stringify(draft.stats, null, 2));
        setRawStatsError(null);
        setStatsMode('raw');
        return;
      }

      try {
        const parsed: unknown = JSON.parse(rawStatsText);
        if (!isPlainObject(parsed)) {
          setRawStatsError('Stats JSON must be a plain object ({ ... }).');
          notify('error', 'Invalid stats JSON', 'Root value must be a JSON object before switching to Structured Form.');
          return;
        }
        setDraft((prev) => (prev ? { ...prev, stats: parsed } : prev));
        setRawStatsError(null);
        setStatsMode('structured');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid JSON syntax';
        setRawStatsError(message);
        notify('error', 'Invalid JSON syntax', message);
      }
    },
    [draft, notify, rawStatsText, statsMode],
  );

  const handleRawStatsChange = useCallback((nextText: string) => {
    setRawStatsText(nextText);
    try {
      const parsed: unknown = JSON.parse(nextText);
      if (!isPlainObject(parsed)) {
        setRawStatsError('Root value must be a JSON object ({ ... }).');
        return;
      }
      setRawStatsError(null);
      setDraft((prev) => (prev ? { ...prev, stats: parsed } : prev));
    } catch (err) {
      setRawStatsError(err instanceof Error ? err.message : 'Invalid JSON syntax');
    }
  }, []);

  const handleSyncCostsToMaxLevel = useCallback(() => {
    updateDraft((prev) => {
      const targetLen = Math.max(1, prev.max_level);
      const nextCosts = [...prev.costs_rp];
      while (nextCosts.length < targetLen) {
        const last = nextCosts[nextCosts.length - 1] ?? 10000;
        nextCosts.push(last > 0 ? Math.round(last * 2) : 10000);
      }
      if (nextCosts.length > targetLen) {
        nextCosts.length = targetLen;
      }
      return { ...prev, costs_rp: nextCosts };
    });
  }, [updateDraft]);

  const handleAddCostLevel = useCallback(() => {
    updateDraft((prev) => {
      const last = prev.costs_rp[prev.costs_rp.length - 1] ?? 10000;
      const nextVal = last > 0 ? Math.round(last * 2) : 10000;
      return { ...prev, costs_rp: [...prev.costs_rp, nextVal] };
    });
  }, [updateDraft]);

  const handleRemoveCostLevel = useCallback(
    (index: number) => {
      updateDraft((prev) => {
        if (prev.costs_rp.length <= 1) return prev;
        return {
          ...prev,
          costs_rp: prev.costs_rp.filter((_, idx) => idx !== index),
        };
      });
    },
    [updateDraft],
  );

  const handleSave = useCallback(async () => {
    if (!isAdmin || !draft) return;

    const trimmedId = draft.id.trim();
    if (!trimmedId) {
      notify('error', 'Missing Route ID', 'Please enter a unique slug ID for this upgrade route.');
      return;
    }
    if (!/^[a-z0-9_-]+$/i.test(trimmedId)) {
      notify('error', 'Invalid Route ID', 'Use only letters, numbers, underscores, or hyphens.');
      return;
    }
    if (isCreatingNew && routes.some((r) => r.id === trimmedId)) {
      notify('error', 'Duplicate Route ID', `A route with ID "${trimmedId}" already exists.`);
      return;
    }
    if (draft.max_level < 1) {
      notify('error', 'Invalid max_level', 'max_level must be an integer >= 1.');
      return;
    }
    if (draft.tier < 1) {
      notify('error', 'Invalid tier', 'tier must be an integer >= 1.');
      return;
    }

    let finalStats = draft.stats;
    if (statsMode === 'raw') {
      try {
        const parsed: unknown = JSON.parse(rawStatsText);
        if (!isPlainObject(parsed)) {
          setRawStatsError('Root value must be a JSON object ({ ... }).');
          notify('error', 'Invalid stats JSON', 'Stats must be a valid JSON object.');
          return;
        }
        finalStats = parsed;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid JSON syntax';
        setRawStatsError(message);
        notify('error', 'Cannot save invalid JSON', message);
        return;
      }
    }

    setSaving(true);
    try {
      const payload: UpgradeRouteRow = {
        id: trimmedId,
        kind: draft.kind,
        tier: Math.max(1, Math.round(draft.tier)),
        name_id: draft.name_id.trim(),
        name_en: draft.name_en.trim(),
        desc_id: draft.desc_id.trim(),
        desc_en: draft.desc_en.trim(),
        max_level: Math.max(1, Math.round(draft.max_level)),
        costs_rp: draft.costs_rp.map((c) => (Number.isFinite(c) ? Math.max(0, Math.round(c)) : 0)),
        stats: finalStats,
        requires_id: draft.requires_id && draft.requires_id !== trimmedId ? draft.requires_id : null,
        enabled_in_phase1: draft.enabled_in_phase1,
        accent_hex: draft.accent_hex.trim() || '#f59e0b',
        sort_order: Math.round(draft.sort_order),
        is_published: draft.is_published,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase.from('upgrade_routes').upsert(payload, { onConflict: 'id' });
      if (error) {
        throw error;
      }

      notify('success', isCreatingNew ? 'Upgrade route created' : 'Upgrade route saved', `Saved "${trimmedId}".`);
      setIsCreatingNew(false);
      await loadData(trimmedId);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save upgrade route';
      notify('error', 'Save failed', message);
    } finally {
      setSaving(false);
    }
  }, [draft, isAdmin, isCreatingNew, loadData, notify, rawStatsText, routes, statsMode]);

  const handleDelete = useCallback(async () => {
    if (!isAdmin || !draft || isCreatingNew) return;
    setDeleting(true);
    try {
      const targetId = draft.id;
      const { error } = await supabase.from('upgrade_routes').delete().eq('id', targetId);
      if (error) {
        throw error;
      }
      notify('success', 'Upgrade route deleted', `Deleted "${targetId}".`);
      setConfirmDeleteOpen(false);
      await loadData(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete upgrade route';
      notify('error', 'Delete failed', message);
    } finally {
      setDeleting(false);
    }
  }, [draft, isAdmin, isCreatingNew, loadData, notify]);

  const toggleMachineTag = useCallback(
    (field: 'requireAnyTags' | 'excludeTags', tagId: string) => {
      updateStats((prev) => {
        const current = getStringArrayStat(prev, field);
        const exists = current.includes(tagId);
        const next = exists ? current.filter((t) => t !== tagId) : [...current, tagId];
        return { ...prev, [field]: next };
      });
    },
    [updateStats],
  );

  const handleBagCapacityChange = useCallback(
    (index: number, value: number) => {
      updateStats((prev) => {
        const current = getNumberArrayStat(prev, 'capacitiesByLevel');
        const next = [...current];
        next[index] = Number.isFinite(value) ? value : 0;
        return { ...prev, capacitiesByLevel: next };
      });
    },
    [updateStats],
  );

  const handleBagCapacityAdd = useCallback(() => {
    updateStats((prev) => {
      const current = getNumberArrayStat(prev, 'capacitiesByLevel');
      const last = current[current.length - 1] ?? 15;
      return { ...prev, capacitiesByLevel: [...current, Math.round(last + 15)] };
    });
  }, [updateStats]);

  const handleBagCapacityRemove = useCallback(
    (index: number) => {
      updateStats((prev) => {
        const current = getNumberArrayStat(prev, 'capacitiesByLevel');
        return { ...prev, capacitiesByLevel: current.filter((_, idx) => idx !== index) };
      });
    },
    [updateStats],
  );

  const handleBagCapacitySync = useCallback(() => {
    if (!draft) return;
    const targetLen = Math.max(1, draft.max_level);
    updateStats((prev) => {
      const current = getNumberArrayStat(prev, 'capacitiesByLevel');
      const next = [...current];
      while (next.length < targetLen) {
        const last = next[next.length - 1] ?? 15;
        next.push(Math.round(last + 15));
      }
      if (next.length > targetLen) {
        next.length = targetLen;
      }
      return { ...prev, capacitiesByLevel: next };
    });
  }, [draft, updateStats]);

  const bagCapacities = draft ? getNumberArrayStat(draft.stats, 'capacitiesByLevel') : [];
  const machineRequireAnyTags = draft ? getStringArrayStat(draft.stats, 'requireAnyTags') : [];
  const machineExcludeTags = draft ? getStringArrayStat(draft.stats, 'excludeTags') : [];

  const allMachineTagOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string; colorHex: string; missing?: boolean }>();
    for (const tag of wasteTags) {
      map.set(tag.id, {
        id: tag.id,
        label: tag.name_id || tag.id,
        colorHex: normalizeHexColor(tag.color_hex),
      });
    }
    for (const id of [...machineRequireAnyTags, ...machineExcludeTags]) {
      if (!map.has(id)) {
        map.set(id, { id, label: `${id} (unlisted)`, colorHex: '#64748b', missing: true });
      }
    }
    return Array.from(map.values());
  }, [machineExcludeTags, machineRequireAnyTags, wasteTags]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 bg-slate-950 text-slate-100">
      {/* Top Bar: Category Filter Tabs + Search + Actions */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-100">
              Upgrade Routes &amp; Warung P3K Editor
            </h2>
            <p className="text-xs text-slate-400">
              Manage Karung, Alat &amp; APD, Mesin Tier 2, and Warung Kopi healing items with level cost ladders and stats.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleNewRoute}
              disabled={!isAdmin}
              title={!isAdmin ? 'Admin privileges required to create routes' : 'Create new upgrade route'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              New Route
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/80 pt-3">
          {/* Category Filter Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'bag', label: 'Karung' },
                { id: 'tool', label: 'Alat & APD' },
                { id: 'machine', label: 'Mesin Tier 2' },
                { id: 'healing', label: 'Warung Kopi & P3K' },
              ] as const
            ).map((tab) => {
              const active = kindFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKindFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {tab.id !== 'all' && <KindIcon kind={tab.id} className="h-3.5 w-3.5" />}
                  <span>{tab.label}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
                      active ? 'bg-amber-500/20 text-amber-200' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {countsByKind[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search id, name, or description..."
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pr-7 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Master-Detail Body */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left List */}
        <div className="flex min-h-[360px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-4 xl:col-span-4">
          <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
            <span className="text-xs font-medium tracking-wide text-slate-400 uppercase">
              Routes ({filteredRoutes.length})
            </span>
            {isCreatingNew && (
              <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                Creating New
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2">
            {loading && routes.length === 0 ? (
              <div className="flex h-40 items-center justify-center text-xs text-slate-400">
                Loading upgrade routes...
              </div>
            ) : filteredRoutes.length === 0 ? (
              <div className="flex h-40 flex-col items-center justify-center gap-2 px-4 text-center text-xs text-slate-500">
                <p>No upgrade routes match the current filter.</p>
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-amber-400 hover:underline"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {filteredRoutes.map((route) => {
                  const isSelected = !isCreatingNew && selectedId === route.id;
                  const firstCost = route.costs_rp[0] ?? 0;
                  const kindStyle = KIND_META[route.kind];

                  return (
                    <button
                      key={route.id}
                      type="button"
                      onClick={() => selectRoute(route)}
                      className={`group relative flex w-full overflow-hidden rounded-lg border text-left transition ${
                        isSelected
                          ? 'border-amber-500/60 bg-slate-800/90 shadow-sm'
                          : 'border-slate-800/90 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900'
                      }`}
                    >
                      {/* Accent stripe */}
                      <span
                        className="w-1.5 shrink-0"
                        style={{ backgroundColor: normalizeHexColor(route.accent_hex) }}
                      />
                      <div className="min-w-0 flex-1 px-3 py-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-100">
                              {route.name_id || route.id}
                            </p>
                            <p className="truncate text-[11px] text-slate-400">
                              {route.name_en || '—'}
                            </p>
                          </div>
                          <span className="shrink-0 rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 tabular-nums">
                            T{route.tier}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex flex-wrap items-center gap-1">
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${kindStyle.badgeClass}`}
                            >
                              <KindIcon kind={route.kind} className="h-2.5 w-2.5" />
                              {kindStyle.shortLabel}
                            </span>
                            <span className="rounded border border-slate-800 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300 tabular-nums">
                              Lv {route.max_level}
                            </span>
                            {route.enabled_in_phase1 && (
                              <span className="rounded border border-cyan-500/30 bg-cyan-500/10 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300">
                                P1
                              </span>
                            )}
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                route.is_published
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                  : 'border-slate-700 bg-slate-800/80 text-slate-400'
                              }`}
                            >
                              {route.is_published ? 'Live' : 'Draft'}
                            </span>
                          </div>
                          <span className="text-xs font-medium text-amber-300 tabular-nums">
                            {formatRp(firstCost)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Detail Editor */}
        <div className="flex min-h-[480px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-8 xl:col-span-8">
          {!draft ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
              <div className="rounded-full border border-slate-800 bg-slate-950 p-3 text-slate-500">
                <Sliders className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-200">No Upgrade Route Selected</p>
                <p className="mt-1 text-xs text-slate-400">
                  Select a route from the left list or create a new one to start editing.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Editor Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-6 w-2 rounded-full"
                    style={{ backgroundColor: normalizeHexColor(draft.accent_hex) }}
                  />
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-slate-100">
                      {isCreatingNew ? 'New Upgrade Route' : draft.name_id || draft.id}
                    </h3>
                    <p className="truncate font-mono text-[11px] text-slate-400">
                      {isCreatingNew ? 'unsaved draft' : draft.id}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {!isCreatingNew && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen((prev) => !prev)}
                      disabled={!isAdmin || deleting}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:border-rose-500/50 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={!isAdmin || saving || (statsMode === 'raw' && rawStatsError !== null)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {saving ? 'Saving...' : isCreatingNew ? 'Create Route' : 'Save Changes'}
                  </button>
                </div>
              </div>

              {/* Delete Confirmation Bar */}
              {confirmDeleteOpen && !isCreatingNew && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>
                      Permanently delete <strong className="font-mono text-rose-100">{draft.id}</strong>? This cannot be undone.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(false)}
                      className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete()}
                      disabled={deleting}
                      className="rounded bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                    >
                      {deleting ? 'Deleting...' : 'Confirm Delete'}
                    </button>
                  </div>
                </div>
              )}

              {/* Read-only banner */}
              {!isAdmin && (
                <div className="border-b border-amber-500/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
                  Read-only mode: sign in with an admin account to save or delete upgrade routes.
                </div>
              )}

              {/* Scrollable Editor Body */}
              <div className="flex-1 space-y-6 overflow-y-auto p-4">
                {/* Section 1: Core Fields */}
                <section className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                  <h4 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                    Core Metadata
                  </h4>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {/* ID */}
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Route ID {isCreatingNew ? '(unique slug)' : '(immutable)'}
                      </label>
                      <input
                        type="text"
                        value={draft.id}
                        disabled={!isCreatingNew || !isAdmin}
                        onChange={(e) => updateDraft((prev) => ({ ...prev, id: e.target.value }))}
                        placeholder="e.g. bag_plastic_a, warung_kopi_sachet"
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                      />
                    </div>

                    {/* Kind */}
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">Kind</label>
                      <select
                        value={draft.kind}
                        disabled={!isAdmin}
                        onChange={(e) =>
                          updateDraft((prev) => ({ ...prev, kind: e.target.value as UpgradeKind }))
                        }
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                      >
                        <option value="bag">bag (Karung)</option>
                        <option value="tool">tool (Alat &amp; APD)</option>
                        <option value="machine">machine (Mesin Tier 2)</option>
                        <option value="healing">healing (Warung Kopi &amp; P3K)</option>
                      </select>
                    </div>

                    {/* Tier */}
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">Tier</label>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        value={draft.tier}
                        disabled={!isAdmin}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          updateDraft((prev) => ({
                            ...prev,
                            tier: Number.isFinite(parsed) ? Math.max(1, parsed) : 1,
                          }));
                        }}
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 tabular-nums focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                      />
                    </div>

                    {/* Sort Order */}
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">Sort Order</label>
                      <input
                        type="number"
                        step={1}
                        value={draft.sort_order}
                        disabled={!isAdmin}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          updateDraft((prev) => ({
                            ...prev,
                            sort_order: Number.isFinite(parsed) ? parsed : 0,
                          }));
                        }}
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 tabular-nums focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                      />
                    </div>

                    {/* Accent Color */}
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">Accent Color</label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          value={normalizeHexColor(draft.accent_hex)}
                          disabled={!isAdmin}
                          onChange={(e) => updateDraft((prev) => ({ ...prev, accent_hex: e.target.value }))}
                          className="h-8 w-10 shrink-0 cursor-pointer rounded border border-slate-700 bg-slate-900 p-0.5 disabled:cursor-not-allowed disabled:opacity-60"
                        />
                        <input
                          type="text"
                          value={draft.accent_hex}
                          disabled={!isAdmin}
                          onChange={(e) => updateDraft((prev) => ({ ...prev, accent_hex: e.target.value }))}
                          placeholder="#f59e0b"
                          className="min-w-0 flex-1 rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                        />
                      </div>
                    </div>

                    {/* Requires ID */}
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Prerequisite Route (requires_id)
                      </label>
                      <select
                        value={draft.requires_id ?? ''}
                        disabled={!isAdmin}
                        onChange={(e) =>
                          updateDraft((prev) => ({
                            ...prev,
                            requires_id: e.target.value === '' ? null : e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                      >
                        <option value="">None</option>
                        {otherRoutes.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.id} — {r.name_id || r.name_en} ({KIND_META[r.kind].shortLabel})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Toggles */}
                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                      <input
                        type="checkbox"
                        checked={draft.enabled_in_phase1}
                        disabled={!isAdmin}
                        onChange={(e) =>
                          updateDraft((prev) => ({ ...prev, enabled_in_phase1: e.target.checked }))
                        }
                        className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-amber-500"
                      />
                      <span>Enabled in Phase 1</span>
                    </label>

                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                      <input
                        type="checkbox"
                        checked={draft.is_published}
                        disabled={!isAdmin}
                        onChange={(e) =>
                          updateDraft((prev) => ({ ...prev, is_published: e.target.checked }))
                        }
                        className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-emerald-500"
                      />
                      <span>Published (Live)</span>
                    </label>
                  </div>
                </section>

                {/* Section 2: Bilingual Copy */}
                <section className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                  <h4 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                    Bilingual Copy (ID / EN)
                  </h4>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Name (Indonesian)
                      </label>
                      <input
                        type="text"
                        value={draft.name_id}
                        disabled={!isAdmin}
                        onChange={(e) => updateDraft((prev) => ({ ...prev, name_id: e.target.value }))}
                        placeholder="Nama Bahasa Indonesia"
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Name (English)
                      </label>
                      <input
                        type="text"
                        value={draft.name_en}
                        disabled={!isAdmin}
                        onChange={(e) => updateDraft((prev) => ({ ...prev, name_en: e.target.value }))}
                        placeholder="English Name"
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Description (Indonesian)
                      </label>
                      <textarea
                        rows={3}
                        value={draft.desc_id}
                        disabled={!isAdmin}
                        onChange={(e) => updateDraft((prev) => ({ ...prev, desc_id: e.target.value }))}
                        placeholder="Deskripsi singkat dalam Bahasa Indonesia..."
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-400">
                        Description (English)
                      </label>
                      <textarea
                        rows={3}
                        value={draft.desc_en}
                        disabled={!isAdmin}
                        onChange={(e) => updateDraft((prev) => ({ ...prev, desc_en: e.target.value }))}
                        placeholder="Short English description..."
                        className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                      />
                    </div>
                  </div>
                </section>

                {/* Section 3: Max Level & Cost Ladder */}
                <section className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                        Level Progression &amp; Costs (costs_rp)
                      </h4>
                      {draft.costs_rp.length !== draft.max_level && (
                        <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300 tabular-nums">
                          {draft.costs_rp.length} costs vs max_level {draft.max_level}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleAddCostLevel}
                        disabled={!isAdmin}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-45"
                      >
                        <Plus className="h-3 w-3" />
                        Add Level
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveCostLevel(draft.costs_rp.length - 1)}
                        disabled={!isAdmin || draft.costs_rp.length <= 1}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-45"
                      >
                        - Remove
                      </button>
                      <button
                        type="button"
                        onClick={handleSyncCostsToMaxLevel}
                        disabled={!isAdmin || draft.costs_rp.length === draft.max_level}
                        className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20 disabled:opacity-40"
                      >
                        Sync to max_level
                      </button>
                    </div>
                  </div>

                  <div className="max-w-[180px]">
                    <label className="mb-1 block text-[11px] font-medium text-slate-400">
                      max_level (&gt;= 1)
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={draft.max_level}
                      disabled={!isAdmin}
                      onChange={(e) => {
                        const parsed = parseInt(e.target.value, 10);
                        updateDraft((prev) => ({
                          ...prev,
                          max_level: Number.isFinite(parsed) ? Math.max(1, parsed) : 1,
                        }));
                      }}
                      className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 tabular-nums focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {draft.costs_rp.map((cost, index) => (
                      <div
                        key={index}
                        className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-2"
                      >
                        <span className="w-12 shrink-0 text-[11px] font-semibold text-slate-400 tabular-nums">
                          Lv {index + 1}
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={500}
                          value={cost}
                          disabled={!isAdmin}
                          onChange={(e) => {
                            const parsed = Number(e.target.value);
                            updateDraft((prev) => {
                              const next = [...prev.costs_rp];
                              next[index] = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
                              return { ...prev, costs_rp: next };
                            });
                          }}
                          className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 tabular-nums focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                        />
                        <span className="min-w-[84px] text-right text-[11px] font-medium text-amber-300 tabular-nums">
                          {formatRp(cost)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveCostLevel(index)}
                          disabled={!isAdmin || draft.costs_rp.length <= 1}
                          aria-label={`Remove level ${index + 1}`}
                          className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400 disabled:opacity-30"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Section 4: Dual-Mode Stats Editor */}
                <section className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                        Route Stats ({KIND_META[draft.kind].label})
                      </h4>
                      {extraStatsKeys.length > 0 && statsMode === 'structured' && (
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Preserving {extraStatsKeys.length} extra key(s):{' '}
                          <span className="font-mono text-slate-300">{extraStatsKeys.join(', ')}</span>
                        </p>
                      )}
                    </div>

                    <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5">
                      <button
                        type="button"
                        onClick={() => handleSwitchStatsMode('structured')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                          statsMode === 'structured'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Sliders className="h-3.5 w-3.5" />
                        Structured Form
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSwitchStatsMode('raw')}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                          statsMode === 'raw'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Code2 className="h-3.5 w-3.5" />
                        Raw JSON
                      </button>
                    </div>
                  </div>

                  {statsMode === 'raw' ? (
                    <div className="space-y-2">
                      <textarea
                        rows={11}
                        value={rawStatsText}
                        disabled={!isAdmin}
                        onChange={(e) => handleRawStatsChange(e.target.value)}
                        spellCheck={false}
                        className={`w-full rounded-lg border bg-slate-950 p-3 font-mono text-xs text-slate-100 focus:outline-none disabled:opacity-60 ${
                          rawStatsError
                            ? 'border-rose-500/60 focus:border-rose-500'
                            : 'border-slate-800 focus:border-amber-500/60'
                        }`}
                      />
                      {rawStatsError ? (
                        <div className="flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-mono">{rawStatsError}</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-[11px] text-emerald-400">
                          <Check className="h-3.5 w-3.5" />
                          <span>Valid JSON object</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* BAG STRUCTURED FORM */}
                      {draft.kind === 'bag' && (
                        <>
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-400">
                              Waste Group (group)
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                              {GROUP_CODES.map((code) => {
                                const active = getGroupStat(draft.stats) === code;
                                return (
                                  <button
                                    key={code}
                                    type="button"
                                    disabled={!isAdmin}
                                    onClick={() => updateStats((prev) => ({ ...prev, group: code }))}
                                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                                      active
                                        ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                                    }`}
                                  >
                                    Group {code}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="text-[11px] font-medium text-slate-400">
                                Capacities by Level (capacitiesByLevel, kg)
                              </label>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={!isAdmin}
                                  onClick={handleBagCapacityAdd}
                                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-800 disabled:opacity-45"
                                >
                                  <Plus className="h-3 w-3" />
                                  Add Level
                                </button>
                                <button
                                  type="button"
                                  disabled={!isAdmin || bagCapacities.length === draft.max_level}
                                  onClick={handleBagCapacitySync}
                                  className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] text-amber-300 hover:bg-amber-500/20 disabled:opacity-40"
                                >
                                  Sync to max_level
                                </button>
                              </div>
                            </div>

                            {bagCapacities.length === 0 ? (
                              <p className="rounded-lg border border-dashed border-slate-800 px-3 py-2 text-xs text-slate-500">
                                No level capacities configured yet. Click &quot;Add Level&quot; or &quot;Sync to max_level&quot;.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                {bagCapacities.map((cap, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-2.5 py-1.5"
                                  >
                                    <span className="w-10 shrink-0 text-[11px] font-semibold text-slate-400 tabular-nums">
                                      Lv {idx + 1}
                                    </span>
                                    <input
                                      type="number"
                                      min={0}
                                      step={1}
                                      value={cap}
                                      disabled={!isAdmin}
                                      onChange={(e) => handleBagCapacityChange(idx, Number(e.target.value))}
                                      className="min-w-0 flex-1 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 tabular-nums focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                                    />
                                    <span className="text-[11px] text-slate-400">kg</span>
                                    <button
                                      type="button"
                                      disabled={!isAdmin}
                                      onClick={() => handleBagCapacityRemove(idx)}
                                      aria-label={`Remove capacity level ${idx + 1}`}
                                      className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400 disabled:opacity-30"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </>
                      )}

                      {/* HEALING STRUCTURED FORM */}
                      {draft.kind === 'healing' && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          {(
                            [
                              { key: 'clearFatigue', label: 'Clear Fatigue (clearFatigue)' },
                              { key: 'clearInjury', label: 'Clear Injury (clearInjury)' },
                              { key: 'restoreStamina', label: 'Restore Stamina (restoreStamina)' },
                            ] as const
                          ).map((field) => (
                            <div key={field.key}>
                              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                                {field.label}
                              </label>
                              <input
                                type="number"
                                step={1}
                                value={getNumericStat(draft.stats, field.key) ?? 0}
                                disabled={!isAdmin}
                                onChange={(e) => {
                                  const parsed = Number(e.target.value);
                                  updateStats((prev) => ({
                                    ...prev,
                                    [field.key]: Number.isFinite(parsed) ? parsed : 0,
                                  }));
                                }}
                                className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 tabular-nums focus:border-emerald-500/60 focus:outline-none disabled:opacity-60"
                              />
                            </div>
                          ))}
                        </div>
                      )}

                      {/* MACHINE STRUCTURED FORM */}
                      {draft.kind === 'machine' && (
                        <div className="space-y-4">
                          <div className="max-w-xs">
                            <label className="mb-1 block text-[11px] font-medium text-slate-400">
                              Base Hopper Capacity (baseHopperCapacity, kg)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              value={getNumericStat(draft.stats, 'baseHopperCapacity') ?? 0}
                              disabled={!isAdmin}
                              onChange={(e) => {
                                const parsed = Number(e.target.value);
                                updateStats((prev) => ({
                                  ...prev,
                                  baseHopperCapacity: Number.isFinite(parsed) ? Math.max(0, parsed) : 0,
                                }));
                              }}
                              className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 tabular-nums focus:border-violet-500/60 focus:outline-none disabled:opacity-60"
                            />
                          </div>

                          {/* requireAnyTags */}
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-400">
                              Require Any Tags (requireAnyTags)
                            </label>
                            {allMachineTagOptions.length === 0 ? (
                              <p className="text-xs text-slate-500">No waste_tags found in database.</p>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {allMachineTagOptions.map((tag) => {
                                  const selected = machineRequireAnyTags.includes(tag.id);
                                  return (
                                    <button
                                      key={tag.id}
                                      type="button"
                                      disabled={!isAdmin}
                                      onClick={() => toggleMachineTag('requireAnyTags', tag.id)}
                                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition disabled:opacity-60 ${
                                        selected
                                          ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                                      }`}
                                    >
                                      <span
                                        className="h-2 w-2 rounded-full"
                                        style={{ backgroundColor: tag.colorHex }}
                                      />
                                      <span>{tag.label}</span>
                                      <span className="font-mono text-[10px] opacity-70">{tag.id}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          {/* excludeTags */}
                          <div>
                            <label className="mb-1.5 block text-[11px] font-medium text-slate-400">
                              Exclude Tags (excludeTags)
                            </label>
                            {allMachineTagOptions.length === 0 ? (
                              <p className="text-xs text-slate-500">No waste_tags found in database.</p>
                            ) : (
                              <div className="flex flex-wrap gap-1.5">
                                {allMachineTagOptions.map((tag) => {
                                  const selected = machineExcludeTags.includes(tag.id);
                                  return (
                                    <button
                                      key={tag.id}
                                      type="button"
                                      disabled={!isAdmin}
                                      onClick={() => toggleMachineTag('excludeTags', tag.id)}
                                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition disabled:opacity-60 ${
                                        selected
                                          ? 'border-rose-400/70 bg-rose-500/20 text-rose-200'
                                          : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                                      }`}
                                    >
                                      <span
                                        className="h-2 w-2 rounded-full"
                                        style={{ backgroundColor: tag.colorHex }}
                                      />
                                      <span>{tag.label}</span>
                                      <span className="font-mono text-[10px] opacity-70">{tag.id}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* TOOL STRUCTURED FORM */}
                      {draft.kind === 'tool' && (
                        <div className="space-y-4">
                          <p className="text-[11px] text-slate-400">
                            Leave optional numeric fields blank to omit them cleanly from <code className="text-slate-300">stats</code>.
                          </p>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {TOOL_NUMERIC_FIELDS.map((field) => {
                              const currentVal = getNumericStat(draft.stats, field.key);
                              return (
                                <div key={field.key}>
                                  <label className="mb-1 block text-[11px] font-medium text-slate-400">
                                    {field.label}
                                  </label>
                                  <input
                                    type="number"
                                    step={field.step}
                                    value={currentVal === undefined ? '' : currentVal}
                                    placeholder={field.placeholder}
                                    disabled={!isAdmin}
                                    onChange={(e) => {
                                      const raw = e.target.value.trim();
                                      updateStats((prev) => {
                                        if (raw === '') {
                                          delete prev[field.key];
                                          return prev;
                                        }
                                        const parsed = Number(raw);
                                        if (Number.isFinite(parsed)) {
                                          prev[field.key] = parsed;
                                        }
                                        return prev;
                                      });
                                    }}
                                    className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 placeholder-slate-600 tabular-nums focus:border-amber-500/60 focus:outline-none disabled:opacity-60"
                                  />
                                </div>
                              );
                            })}
                          </div>

                          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                            <input
                              type="checkbox"
                              checked={draft.stats.injuryImmunity === true}
                              disabled={!isAdmin}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                updateStats((prev) => {
                                  if (checked) {
                                    prev.injuryImmunity = true;
                                  } else {
                                    delete prev.injuryImmunity;
                                  }
                                  return prev;
                                });
                              }}
                              className="h-4 w-4 rounded border-slate-700 bg-slate-900 accent-amber-500"
                            />
                            <span>
                              Injury Immunity (<code className="text-slate-300">injuryImmunity</code>)
                            </span>
                          </label>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
