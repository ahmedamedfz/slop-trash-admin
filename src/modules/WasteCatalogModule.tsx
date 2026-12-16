import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CircleDashed,
  Cog,
  Filter,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Save,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useToast } from '../components/ToastProvider';
import type { GroupCode, WasteItemRow, WasteRecipe, WasteTagRow } from '../types/database';

type SubTab = 'items' | 'tags';

const GROUP_CODES: GroupCode[] = ['A', 'B', 'C', 'D', 'E'];

const GROUP_META: Record<GroupCode, { label: string; badgeClass: string }> = {
  A: { label: 'A · Organic', badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' },
  B: { label: 'B · Paper/Textile', badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300' },
  C: { label: 'C · Plastic', badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300' },
  D: { label: 'D · Metal/Glass', badgeClass: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300' },
  E: { label: 'E · Hazmat', badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-300' },
};

const BAG_SUGGESTIONS = [
  'bag_organic',
  'bag_paper_textile',
  'bag_plastic',
  'bag_metal_glass',
  'bag_hazmat',
];

const MACHINE_SUGGESTIONS = ['washer', 'composter', 'crusher', 'thrift', 'press_rdf'];

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function toPickerHex(value: string, fallback = '#64748b'): string {
  return HEX_COLOR_RE.test(value.trim()) ? value.trim() : fallback;
}

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function normalizeWasteItem(raw: WasteItemRow): WasteItemRow {
  return {
    ...raw,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    recipes: Array.isArray(raw.recipes) ? raw.recipes : [],
    color_hex: raw.color_hex || '#64748b',
    accent_hex: raw.accent_hex || '#f59e0b',
  };
}

function createEmptyItem(nextCatalogNumber: number): WasteItemRow {
  return {
    id: '',
    catalog_number: nextCatalogNumber,
    group_code: 'A',
    bag_id: 'bag_organic',
    name_id: '',
    name_en: '',
    encyclopedia_id: '',
    encyclopedia_en: '',
    tags: [],
    unit_weight_kg: 1.0,
    base_raw_rp_per_kg: 1000,
    spawn_weight: 1.0,
    enabled_in_phase1: true,
    color_hex: '#22c55e',
    accent_hex: '#f59e0b',
    recipes: [],
    is_published: false,
  };
}

function createEmptyTag(nextSortOrder: number): WasteTagRow {
  return {
    id: '',
    name_id: '',
    name_en: '',
    desc_id: '',
    desc_en: '',
    penalty_id: '',
    penalty_en: '',
    counter_gear_id: '',
    counter_gear_en: '',
    machine_rule_id: '',
    machine_rule_en: '',
    color_hex: '#f59e0b',
    icon_key: 'tag',
    sort_order: nextSortOrder,
    is_published: false,
  };
}

function createEmptyRecipe(): WasteRecipe {
  return {
    machineId: 'washer',
    mode: '',
    outputId: '',
    outputNameId: '',
    outputNameEn: '',
    durationSec: 15,
    rpMultiplier: 1.5,
  };
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}

function ToggleSwitch({ checked, onChange, label, description, disabled }: ToggleSwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition ${
        checked
          ? 'border-amber-500/40 bg-amber-500/10'
          : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
      } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
    >
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-100">{label}</p>
        {description && <p className="text-[11px] text-slate-400">{description}</p>}
      </div>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
          checked ? 'bg-amber-500' : 'bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-slate-950 transition-transform ${
            checked ? 'translate-x-4.5' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  fallback: string;
}

function ColorField({ label, value, onChange, fallback }: ColorFieldProps) {
  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-slate-300">{label}</label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          value={toPickerHex(value, fallback)}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label} color picker`}
          className="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-slate-700 bg-slate-950 p-1"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={fallback}
          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
        />
      </div>
    </div>
  );
}

export function WasteCatalogModule({ isAdmin }: { isAdmin: boolean }) {
  const { notify } = useToast();

  const [subTab, setSubTab] = useState<SubTab>('items');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [items, setItems] = useState<WasteItemRow[]>([]);
  const [tags, setTags] = useState<WasteTagRow[]>([]);

  // Waste Items list filters & selection
  const [searchQuery, setSearchQuery] = useState('');
  const [groupFilter, setGroupFilter] = useState<'ALL' | GroupCode>('ALL');
  const [phase1Only, setPhase1Only] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [isCreatingItem, setIsCreatingItem] = useState(false);
  const [itemDraft, setItemDraft] = useState<WasteItemRow | null>(null);
  const [savingItem, setSavingItem] = useState(false);
  const [deletingItem, setDeletingItem] = useState(false);

  // Waste Tags list filters & selection
  const [tagSearch, setTagSearch] = useState('');
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const [isCreatingTag, setIsCreatingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState<WasteTagRow | null>(null);
  const [savingTag, setSavingTag] = useState(false);
  const [deletingTag, setDeletingTag] = useState(false);

  const adminDisabledTooltip = !isAdmin ? 'Admin role required to save or delete records' : undefined;

  const fetchData = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        const [tagsRes, itemsRes] = await Promise.all([
          supabase.from('waste_tags').select('*').order('sort_order', { ascending: true }).order('id', { ascending: true }),
          supabase
            .from('waste_items')
            .select('*')
            .order('catalog_number', { ascending: true })
            .order('id', { ascending: true }),
        ]);

        if (tagsRes.error) {
          throw new Error(`waste_tags: ${tagsRes.error.message}`);
        }
        if (itemsRes.error) {
          throw new Error(`waste_items: ${itemsRes.error.message}`);
        }

        const loadedTags = (tagsRes.data ?? []) as WasteTagRow[];
        const loadedItems = ((itemsRes.data ?? []) as WasteItemRow[]).map(normalizeWasteItem);

        setTags(loadedTags);
        setItems(loadedItems);

        setSelectedItemId((prev) => {
          if (prev && loadedItems.some((item) => item.id === prev)) {
            return prev;
          }
          return loadedItems[0]?.id ?? null;
        });

        setSelectedTagId((prev) => {
          if (prev && loadedTags.some((tag) => tag.id === prev)) {
            return prev;
          }
          return loadedTags[0]?.id ?? null;
        });

        if (isManualRefresh) {
          notify('info', 'Catalog synced', `Loaded ${loadedItems.length} items and ${loadedTags.length} tags.`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load waste catalog.';
        notify('error', 'Failed to fetch catalog', message);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [notify],
  );

  useEffect(() => {
    void fetchData(false);
  }, [fetchData]);

  // Sync item draft when selection or items list updates (unless creating a new item)
  useEffect(() => {
    if (isCreatingItem) return;
    if (!selectedItemId) {
      setItemDraft(null);
      return;
    }
    const found = items.find((item) => item.id === selectedItemId);
    if (found) {
      setItemDraft({
        ...found,
        tags: [...found.tags],
        recipes: found.recipes.map((r) => ({ ...r })),
      });
    } else {
      setItemDraft(null);
    }
  }, [selectedItemId, items, isCreatingItem]);

  // Sync tag draft when selection or tags list updates (unless creating a new tag)
  useEffect(() => {
    if (isCreatingTag) return;
    if (!selectedTagId) {
      setTagDraft(null);
      return;
    }
    const found = tags.find((tag) => tag.id === selectedTagId);
    if (found) {
      setTagDraft({ ...found });
    } else {
      setTagDraft(null);
    }
  }, [selectedTagId, tags, isCreatingTag]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (groupFilter !== 'ALL' && item.group_code !== groupFilter) return false;
      if (phase1Only && !item.enabled_in_phase1) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.name_id.toLowerCase().includes(q) ||
        item.name_en.toLowerCase().includes(q) ||
        item.bag_id.toLowerCase().includes(q) ||
        String(item.catalog_number).includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [items, groupFilter, phase1Only, searchQuery]);

  const filteredTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) return tags;
    return tags.filter(
      (tag) =>
        tag.id.toLowerCase().includes(q) ||
        tag.name_id.toLowerCase().includes(q) ||
        tag.name_en.toLowerCase().includes(q) ||
        tag.icon_key.toLowerCase().includes(q),
    );
  }, [tags, tagSearch]);

  const tagMap = useMemo(() => {
    const map = new Map<string, WasteTagRow>();
    for (const t of tags) {
      map.set(t.id, t);
    }
    return map;
  }, [tags]);

  // --- Waste Item Handlers ---
  const handleSelectItem = (id: string) => {
    setIsCreatingItem(false);
    setSelectedItemId(id);
  };

  const handleNewItem = () => {
    const maxCatalog = items.reduce((max, item) => Math.max(max, item.catalog_number), 0);
    setIsCreatingItem(true);
    setSelectedItemId(null);
    setItemDraft(createEmptyItem(maxCatalog + 1));
  };

  const updateItemField = <K extends keyof WasteItemRow>(key: K, value: WasteItemRow[K]) => {
    setItemDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const toggleItemTag = (tagId: string) => {
    setItemDraft((prev) => {
      if (!prev) return prev;
      const exists = prev.tags.includes(tagId);
      return {
        ...prev,
        tags: exists ? prev.tags.filter((t) => t !== tagId) : [...prev.tags, tagId],
      };
    });
  };

  const handleAddRecipe = () => {
    setItemDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        recipes: [...prev.recipes, createEmptyRecipe()],
      };
    });
  };

  const handleUpdateRecipe = <K extends keyof WasteRecipe>(index: number, key: K, value: WasteRecipe[K]) => {
    setItemDraft((prev) => {
      if (!prev) return prev;
      const next = prev.recipes.map((recipe, idx) => (idx === index ? { ...recipe, [key]: value } : recipe));
      return { ...prev, recipes: next };
    });
  };

  const handleRemoveRecipe = (index: number) => {
    setItemDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        recipes: prev.recipes.filter((_, idx) => idx !== index),
      };
    });
  };

  const handleSaveItem = async () => {
    if (!itemDraft) return;
    if (!isAdmin) {
      notify('error', 'Admin access required', 'You need admin privileges to save waste items.');
      return;
    }

    const trimmedId = itemDraft.id.trim();
    if (!trimmedId) {
      notify('error', 'Validation error', 'Item ID is required.');
      return;
    }
    if (!itemDraft.name_id.trim() || !itemDraft.name_en.trim()) {
      notify('error', 'Validation error', 'Both Indonesian and English names are required.');
      return;
    }
    if (!Number.isFinite(itemDraft.unit_weight_kg) || itemDraft.unit_weight_kg <= 0) {
      notify('error', 'Validation error', 'Unit weight (kg) must be greater than 0.');
      return;
    }
    if (!Number.isFinite(itemDraft.base_raw_rp_per_kg) || itemDraft.base_raw_rp_per_kg < 0) {
      notify('error', 'Validation error', 'Base Rp/kg must be 0 or greater.');
      return;
    }
    if (!Number.isFinite(itemDraft.spawn_weight) || itemDraft.spawn_weight < 0) {
      notify('error', 'Validation error', 'Spawn weight must be 0 or greater.');
      return;
    }

    const cleanedRecipes: WasteRecipe[] = itemDraft.recipes.map((recipe) => {
      const cleaned: WasteRecipe = {
        machineId: recipe.machineId.trim(),
        outputId: recipe.outputId.trim(),
        outputNameId: recipe.outputNameId.trim(),
        outputNameEn: recipe.outputNameEn.trim(),
        durationSec: Number.isFinite(recipe.durationSec) ? Math.max(0, recipe.durationSec) : 0,
        rpMultiplier: Number.isFinite(recipe.rpMultiplier) ? Math.max(0, recipe.rpMultiplier) : 1,
      };
      if (recipe.mode && recipe.mode.trim()) {
        cleaned.mode = recipe.mode.trim();
      }
      return cleaned;
    });

    const payload: WasteItemRow = {
      ...itemDraft,
      id: trimmedId,
      catalog_number: Math.round(itemDraft.catalog_number),
      bag_id: itemDraft.bag_id.trim(),
      name_id: itemDraft.name_id.trim(),
      name_en: itemDraft.name_en.trim(),
      encyclopedia_id: itemDraft.encyclopedia_id.trim(),
      encyclopedia_en: itemDraft.encyclopedia_en.trim(),
      base_raw_rp_per_kg: Math.round(itemDraft.base_raw_rp_per_kg),
      color_hex: itemDraft.color_hex.trim() || '#64748b',
      accent_hex: itemDraft.accent_hex.trim() || '#f59e0b',
      recipes: cleanedRecipes,
      updated_at: new Date().toISOString(),
    };

    setSavingItem(true);
    try {
      const { error } = await supabase.from('waste_items').upsert(payload, { onConflict: 'id' });
      if (error) {
        throw new Error(error.message);
      }

      setItems((prev) => {
        const exists = prev.some((i) => i.id === payload.id);
        const next = exists ? prev.map((i) => (i.id === payload.id ? payload : i)) : [...prev, payload];
        return next.sort((a, b) => a.catalog_number - b.catalog_number || a.id.localeCompare(b.id));
      });
      setIsCreatingItem(false);
      setSelectedItemId(payload.id);
      notify('success', 'Waste item saved', `#${payload.catalog_number} ${payload.name_id} (${payload.id}) updated.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save waste item.';
      notify('error', 'Save failed', message);
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteItem = async () => {
    if (!itemDraft || isCreatingItem) return;
    if (!isAdmin) {
      notify('error', 'Admin access required', 'You need admin privileges to delete waste items.');
      return;
    }

    const confirmed = window.confirm(
      `Delete waste item "${itemDraft.name_id || itemDraft.id}" (${itemDraft.id})? This action cannot be undone.`,
    );
    if (!confirmed) return;

    setDeletingItem(true);
    try {
      const { error } = await supabase.from('waste_items').delete().eq('id', itemDraft.id);
      if (error) {
        throw new Error(error.message);
      }

      const remaining = items.filter((i) => i.id !== itemDraft.id);
      setItems(remaining);
      setSelectedItemId(remaining[0]?.id ?? null);
      notify('success', 'Waste item deleted', `Removed ${itemDraft.id} from waste_items.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not delete waste item.';
      notify('error', 'Delete failed', message);
    } finally {
      setDeletingItem(false);
    }
  };

  // --- Waste Tag Handlers ---
  const handleSelectTag = (id: string) => {
    setIsCreatingTag(false);
    setSelectedTagId(id);
  };

  const handleNewTag = () => {
    const maxSort = tags.reduce((max, tag) => Math.max(max, tag.sort_order), 0);
    setIsCreatingTag(true);
    setSelectedTagId(null);
    setTagDraft(createEmptyTag(maxSort + 1));
  };

  const updateTagField = <K extends keyof WasteTagRow>(key: K, value: WasteTagRow[K]) => {
    setTagDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handleSaveTag = async () => {
    if (!tagDraft) return;
    if (!isAdmin) {
      notify('error', 'Admin access required', 'You need admin privileges to save waste tags.');
      return;
    }

    const trimmedId = tagDraft.id.trim();
    if (!trimmedId) {
      notify('error', 'Validation error', 'Tag ID is required.');
      return;
    }
    if (!tagDraft.name_id.trim() || !tagDraft.name_en.trim()) {
      notify('error', 'Validation error', 'Both Indonesian and English tag names are required.');
      return;
    }

    const payload: WasteTagRow = {
      ...tagDraft,
      id: trimmedId,
      name_id: tagDraft.name_id.trim(),
      name_en: tagDraft.name_en.trim(),
      desc_id: tagDraft.desc_id.trim(),
      desc_en: tagDraft.desc_en.trim(),
      penalty_id: tagDraft.penalty_id.trim(),
      penalty_en: tagDraft.penalty_en.trim(),
      counter_gear_id: tagDraft.counter_gear_id.trim(),
      counter_gear_en: tagDraft.counter_gear_en.trim(),
      machine_rule_id: tagDraft.machine_rule_id.trim(),
      machine_rule_en: tagDraft.machine_rule_en.trim(),
      color_hex: tagDraft.color_hex.trim() || '#f59e0b',
      icon_key: tagDraft.icon_key.trim() || 'tag',
      sort_order: Math.round(tagDraft.sort_order),
      updated_at: new Date().toISOString(),
    };

    setSavingTag(true);
    try {
      const { error } = await supabase.from('waste_tags').upsert(payload, { onConflict: 'id' });
      if (error) {
        throw new Error(error.message);
      }

      setTags((prev) => {
        const exists = prev.some((t) => t.id === payload.id);
        const next = exists ? prev.map((t) => (t.id === payload.id ? payload : t)) : [...prev, payload];
        return next.sort((a, b) => a.sort_order - b.sort_order || a.id.localeCompare(b.id));
      });
      setIsCreatingTag(false);
      setSelectedTagId(payload.id);
      notify('success', 'Tag saved', `${payload.name_id} (${payload.id}) updated.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save tag.';
      notify('error', 'Save failed', message);
    } finally {
      setSavingTag(false);
    }
  };

  const handleDeleteTag = async () => {
    if (!tagDraft || isCreatingTag) return;
    if (!isAdmin) {
      notify('error', 'Admin access required', 'You need admin privileges to delete tags.');
      return;
    }

    const confirmed = window.confirm(
      `Delete tag "${tagDraft.name_id || tagDraft.id}" (${tagDraft.id})? Items referencing this tag ID will keep the string until updated.`,
    );
    if (!confirmed) return;

    setDeletingTag(true);
    try {
      const { error } = await supabase.from('waste_tags').delete().eq('id', tagDraft.id);
      if (error) {
        throw new Error(error.message);
      }

      const remaining = tags.filter((t) => t.id !== tagDraft.id);
      setTags(remaining);
      setSelectedTagId(remaining[0]?.id ?? null);
      notify('success', 'Tag deleted', `Removed ${tagDraft.id} from waste_tags.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not delete tag.';
      notify('error', 'Delete failed', message);
    } finally {
      setDeletingTag(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 text-slate-100">
      {/* Header & Sub-tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('items')}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
              subTab === 'items'
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:text-slate-100'
            }`}
          >
            <Package className="h-4 w-4" />
            <span>Waste Items</span>
            <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-200">
              {items.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('tags')}
            className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
              subTab === 'tags'
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700 hover:text-slate-100'
            }`}
          >
            <Tag className="h-4 w-4" />
            <span>11-Tag Manager</span>
            <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-200">
              {tags.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {!isAdmin && (
            <span className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] text-slate-400">
              Read-only mode
            </span>
          )}
          <button
            type="button"
            onClick={() => void fetchData(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-900 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="flex flex-1 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 p-12">
          <div className="flex items-center gap-3 text-sm text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
            <span>Loading waste catalog and tags from Supabase…</span>
          </div>
        </div>
      ) : subTab === 'items' ? (
        /* ==================== WASTE ITEMS SUB-TAB ==================== */
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Master List */}
          <section className="flex min-h-[420px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-5 xl:col-span-4">
            <div className="space-y-2.5 border-b border-slate-800 p-3">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search #, id, name, bag, tag…"
                    className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleNewItem}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Item
                </button>
              </div>

              {/* Group Filter Pills & Phase 1 Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setGroupFilter('ALL')}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                      groupFilter === 'ALL'
                        ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    All
                  </button>
                  {GROUP_CODES.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setGroupFilter(code)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition ${
                        groupFilter === code
                          ? GROUP_META[code].badgeClass
                          : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setPhase1Only((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                    phase1Only
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Filter className="h-3 w-3" />
                  Phase 1
                </button>
              </div>
            </div>

            {/* Scrollable Items List */}
            <div className="flex-1 overflow-y-auto p-2">
              {filteredItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-slate-500">
                  <Package className="mb-2 h-6 w-6 text-slate-600" />
                  <p>No waste items match current filters.</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredItems.map((item) => {
                    const isSelected = !isCreatingItem && selectedItemId === item.id;
                    const groupStyle = GROUP_META[item.group_code] ?? GROUP_META.A;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectItem(item.id)}
                        className={`flex w-full items-start gap-2.5 rounded-lg border p-2.5 text-left transition ${
                          isSelected
                            ? 'border-amber-500/60 bg-amber-500/10'
                            : 'border-slate-800/80 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900'
                        }`}
                      >
                        <div className="flex flex-col items-center gap-1.5 pt-0.5">
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-400">
                            #{String(item.catalog_number).padStart(2, '0')}
                          </span>
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-white/20 shadow-sm"
                            style={{ backgroundColor: toPickerHex(item.color_hex) }}
                            title={`Color: ${item.color_hex}`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-xs font-semibold text-slate-100">{item.name_id || item.id}</p>
                            <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-amber-300">
                              {formatRp(item.base_raw_rp_per_kg)}/kg
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-slate-400">{item.name_en || '—'}</p>

                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold ${groupStyle.badgeClass}`}
                            >
                              {item.group_code}
                            </span>

                            {item.enabled_in_phase1 && (
                              <span className="rounded border border-cyan-500/40 bg-cyan-500/10 px-1.5 py-0.2 text-[10px] font-medium text-cyan-300">
                                P1
                              </span>
                            )}

                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.2 text-[10px] font-medium ${
                                item.is_published
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                  : 'border-slate-700 bg-slate-900 text-slate-400'
                              }`}
                            >
                              {item.is_published ? (
                                <CheckCircle2 className="h-2.5 w-2.5" />
                              ) : (
                                <CircleDashed className="h-2.5 w-2.5" />
                              )}
                              {item.is_published ? 'Published' : 'Draft'}
                            </span>

                            {item.tags.length > 0 && (
                              <span className="ml-auto text-[10px] tabular-nums text-slate-500">
                                {item.tags.length} tag{item.tags.length > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Right Detailed Form Editor */}
          <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-7 xl:col-span-8">
            {!itemDraft ? (
              <div className="flex flex-1 flex-col items-center justify-center p-12 text-center text-slate-400">
                <Package className="mb-3 h-8 w-8 text-slate-600" />
                <p className="text-sm font-medium text-slate-300">No waste item selected</p>
                <p className="mt-1 text-xs text-slate-500">Select an item from the catalog or click + New Item.</p>
              </div>
            ) : (
              <>
                {/* Editor Top Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <span
                      className="h-4 w-4 rounded-full border border-white/25"
                      style={{ backgroundColor: toPickerHex(itemDraft.color_hex) }}
                    />
                    <div>
                      <h2 className="text-sm font-semibold text-slate-100">
                        {isCreatingItem
                          ? 'Create New Waste Item'
                          : `#${String(itemDraft.catalog_number).padStart(2, '0')} · ${itemDraft.name_id || itemDraft.id}`}
                      </h2>
                      <p className="font-mono text-[11px] text-slate-400">
                        {isCreatingItem ? 'Unsaved draft' : itemDraft.id}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isCreatingItem && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteItem()}
                        disabled={!isAdmin || deletingItem || savingItem}
                        title={adminDisabledTooltip ?? 'Delete this waste item'}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {deletingItem ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                        Delete
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleSaveItem()}
                      disabled={!isAdmin || savingItem || deletingItem}
                      title={adminDisabledTooltip ?? 'Save waste item to Supabase'}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {savingItem ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                      Save Item
                    </button>
                  </div>
                </div>

                {/* Editor Scrollable Body */}
                <div className="flex-1 space-y-6 overflow-y-auto p-5">
                  {/* Identity & Classification */}
                  <div>
                    <h3 className="mb-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">
                      Identity & Classification
                    </h3>
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">
                          ID {!isCreatingItem && <span className="text-[10px] text-slate-500">(readonly)</span>}
                        </label>
                        <input
                          type="text"
                          value={itemDraft.id}
                          readOnly={!isCreatingItem}
                          onChange={(e) => updateItemField('id', e.target.value)}
                          placeholder="e.g. pet_bottle_clear"
                          className={`w-full rounded-md border px-3 py-2 font-mono text-xs focus:outline-none ${
                            isCreatingItem
                              ? 'border-slate-700 bg-slate-950 text-slate-100 focus:border-amber-500'
                              : 'cursor-not-allowed border-slate-800 bg-slate-950/50 text-slate-400'
                          }`}
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">Catalog #</label>
                        <input
                          type="number"
                          step={1}
                          min={0}
                          value={itemDraft.catalog_number}
                          onChange={(e) => updateItemField('catalog_number', parseInt(e.target.value || '0', 10))}
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs tabular-nums text-slate-100 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">Group Code</label>
                        <select
                          value={itemDraft.group_code}
                          onChange={(e) => updateItemField('group_code', e.target.value as GroupCode)}
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                        >
                          {GROUP_CODES.map((code) => (
                            <option key={code} value={code}>
                              {GROUP_META[code].label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">Bag ID</label>
                        <input
                          type="text"
                          list="waste-bag-suggestions"
                          value={itemDraft.bag_id}
                          onChange={(e) => updateItemField('bag_id', e.target.value)}
                          placeholder="bag_plastic"
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                        />
                        <datalist id="waste-bag-suggestions">
                          {BAG_SUGGESTIONS.map((bag) => (
                            <option key={bag} value={bag} />
                          ))}
                        </datalist>
                      </div>
                    </div>
                  </div>

                  {/* Bilingual Copy */}
                  <div>
                    <h3 className="mb-3 text-xs font-semibold tracking-wider text-slate-400 uppercase">
                      Bilingual Metadata (ID / EN)
                    </h3>
                    <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">Name (Indonesian)</label>
                        <input
                          type="text"
                          value={itemDraft.name_id}
                          onChange={(e) => updateItemField('name_id', e.target.value)}
                          placeholder="Botol PET Bening"
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">Name (English)</label>
                        <input
                          type="text"
                          value={itemDraft.name_en}
                          onChange={(e) => updateItemField('name_en', e.target.value)}
                          placeholder="Clear PET Bottle"
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">
                          Encyclopedia (Indonesian)
                        </label>
                        <textarea
                          rows={3}
                          value={itemDraft.encyclopedia_id}
                          onChange={(e) => updateItemField('encyclopedia_id', e.target.value)}
                          placeholder="Deskripsi ensiklopedia dalam Bahasa Indonesia…"
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">Encyclopedia (English)</label>
                        <textarea
                          rows={3}
                          value={itemDraft.encyclopedia_en}
                          onChange={(e) => updateItemField('encyclopedia_en', e.target.value)}
                          placeholder="Encyclopedia lore & sorting notes in English…"
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Live Waste Tags Multi-select */}
                  <div>
                    <div className="mb-2.5 flex items-center justify-between">
                      <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                        Hazard & Property Tags ({itemDraft.tags.length} selected)
                      </h3>
                      <span className="text-[11px] text-slate-500">Populated from live waste_tags</span>
                    </div>

                    {tags.length === 0 ? (
                      <p className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2.5 text-xs text-slate-500">
                        No tags found in waste_tags. Switch to 11-Tag Manager to create tags.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {tags.map((tag) => {
                          const active = itemDraft.tags.includes(tag.id);
                          const hex = toPickerHex(tag.color_hex, '#f59e0b');
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={() => toggleItemTag(tag.id)}
                              style={
                                active
                                  ? {
                                      borderColor: hex,
                                      backgroundColor: `${hex}26`,
                                      color: '#f8fafc',
                                    }
                                  : undefined
                              }
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                                active
                                  ? 'shadow-sm'
                                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                              }`}
                            >
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: hex }}
                              />
                              <span>{tag.name_id || tag.id}</span>
                              <span className="font-mono text-[10px] opacity-70">{tag.id}</span>
                            </button>
                          );
                        })}

                        {/* Show orphan tag IDs if item references a deleted/unknown tag */}
                        {itemDraft.tags
                          .filter((id) => !tagMap.has(id))
                          .map((unknownId) => (
                            <button
                              key={unknownId}
                              type="button"
                              onClick={() => toggleItemTag(unknownId)}
                              className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/50 bg-rose-500/15 px-3 py-1 font-mono text-xs text-rose-200"
                              title="Unknown tag ID — click to remove"
                            >
                              <span>{unknownId}</span>
                              <span className="text-[10px]">×</span>
                            </button>
                          ))}
                      </div>
                    )}
                  </div>

                  {/* Economy, Spawning & Colors */}
                  <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                    <div className="space-y-3.5 rounded-lg border border-slate-800 bg-slate-950/40 p-4">
                      <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                        Economy & Spawning
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-300">Unit Weight (kg)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={itemDraft.unit_weight_kg}
                            onChange={(e) => updateItemField('unit_weight_kg', parseFloat(e.target.value || '0'))}
                            className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs tabular-nums text-slate-100 focus:border-amber-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-300">Base Rp / kg</label>
                          <input
                            type="number"
                            step={50}
                            min={0}
                            value={itemDraft.base_raw_rp_per_kg}
                            onChange={(e) =>
                              updateItemField('base_raw_rp_per_kg', parseInt(e.target.value || '0', 10))
                            }
                            className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs tabular-nums text-slate-100 focus:border-amber-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1.5 block text-xs font-medium text-slate-300">Spawn Weight</label>
                          <input
                            type="number"
                            step="0.05"
                            min="0"
                            value={itemDraft.spawn_weight}
                            onChange={(e) => updateItemField('spawn_weight', parseFloat(e.target.value || '0'))}
                            className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs tabular-nums text-slate-100 focus:border-amber-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <ToggleSwitch
                          checked={itemDraft.enabled_in_phase1}
                          onChange={(val) => updateItemField('enabled_in_phase1', val)}
                          label="Enabled in Phase 1"
                          description="Available in initial landfill loop"
                        />
                        <ToggleSwitch
                          checked={itemDraft.is_published}
                          onChange={(val) => updateItemField('is_published', val)}
                          label="Published"
                          description="Included in live client manifest"
                        />
                      </div>
                    </div>

                    <div className="space-y-3.5 rounded-lg border border-slate-800 bg-slate-950/40 p-4">
                      <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                        Material Palette
                      </h3>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <ColorField
                          label="Primary Color (color_hex)"
                          value={itemDraft.color_hex}
                          onChange={(val) => updateItemField('color_hex', val)}
                          fallback="#22c55e"
                        />
                        <ColorField
                          label="Accent Color (accent_hex)"
                          value={itemDraft.accent_hex}
                          onChange={(val) => updateItemField('accent_hex', val)}
                          fallback="#f59e0b"
                        />
                      </div>

                      <div className="flex items-center gap-3 rounded-md border border-slate-800 bg-slate-950 px-3 py-2.5">
                        <div className="flex -space-x-1.5">
                          <span
                            className="h-6 w-6 rounded-full border-2 border-slate-950"
                            style={{ backgroundColor: toPickerHex(itemDraft.color_hex, '#22c55e') }}
                          />
                          <span
                            className="h-6 w-6 rounded-full border-2 border-slate-950"
                            style={{ backgroundColor: toPickerHex(itemDraft.accent_hex, '#f59e0b') }}
                          />
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Est. value per unit:{' '}
                          <span className="font-mono font-semibold tabular-nums text-amber-300">
                            {formatRp(itemDraft.unit_weight_kg * itemDraft.base_raw_rp_per_kg)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Processing Recipes Array Editor */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Cog className="h-4 w-4 text-amber-400" />
                        <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                          Processing Recipes ({itemDraft.recipes.length})
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddRecipe}
                        className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add Recipe
                      </button>
                    </div>

                    <datalist id="waste-machine-suggestions">
                      {MACHINE_SUGGESTIONS.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>

                    {itemDraft.recipes.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-800 bg-slate-950/40 px-4 py-6 text-center text-xs text-slate-500">
                        No machine processing recipes configured. Raw sale only.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {itemDraft.recipes.map((recipe, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5"
                          >
                            <div className="mb-3 flex items-center justify-between">
                              <span className="font-mono text-[11px] font-semibold text-slate-400">
                                Recipe #{idx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveRecipe(idx)}
                                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-rose-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                              >
                                <Trash2 className="h-3 w-3" />
                                Remove
                              </button>
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-slate-400">Machine ID</label>
                                <input
                                  type="text"
                                  list="waste-machine-suggestions"
                                  value={recipe.machineId}
                                  onChange={(e) => handleUpdateRecipe(idx, 'machineId', e.target.value)}
                                  placeholder="washer"
                                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                                  Mode <span className="text-slate-600">(optional)</span>
                                </label>
                                <input
                                  type="text"
                                  value={recipe.mode ?? ''}
                                  onChange={(e) => handleUpdateRecipe(idx, 'mode', e.target.value)}
                                  placeholder="e.g. shred / bale"
                                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                                />
                              </div>

                              <div>
                                <label className="mb-1 block text-[11px] font-medium text-slate-400">Output ID</label>
                                <input
                                  type="text"
                                  value={recipe.outputId}
                                  onChange={(e) => handleUpdateRecipe(idx, 'outputId', e.target.value)}
                                  placeholder="pet_flakes_clean"
                                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                                />
                              </div>

                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="mb-1 block text-[11px] font-medium text-slate-400">
                                    Duration (s)
                                  </label>
                                  <input
                                    type="number"
                                    step={1}
                                    min={0}
                                    value={recipe.durationSec}
                                    onChange={(e) =>
                                      handleUpdateRecipe(idx, 'durationSec', parseFloat(e.target.value || '0'))
                                    }
                                    className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums text-slate-100 focus:border-amber-500 focus:outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-[11px] font-medium text-slate-400">
                                    Rp Mult (×)
                                  </label>
                                  <input
                                    type="number"
                                    step="0.1"
                                    min="0"
                                    value={recipe.rpMultiplier}
                                    onChange={(e) =>
                                      handleUpdateRecipe(idx, 'rpMultiplier', parseFloat(e.target.value || '0'))
                                    }
                                    className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs tabular-nums text-slate-100 focus:border-amber-500 focus:outline-none"
                                  />
                                </div>
                              </div>

                              <div className="sm:col-span-2">
                                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                                  Output Name (ID)
                                </label>
                                <input
                                  type="text"
                                  value={recipe.outputNameId}
                                  onChange={(e) => handleUpdateRecipe(idx, 'outputNameId', e.target.value)}
                                  placeholder="Cacahan PET Bersih"
                                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                                />
                              </div>

                              <div className="sm:col-span-2">
                                <label className="mb-1 block text-[11px] font-medium text-slate-400">
                                  Output Name (EN)
                                </label>
                                <input
                                  type="text"
                                  value={recipe.outputNameEn}
                                  onChange={(e) => handleUpdateRecipe(idx, 'outputNameEn', e.target.value)}
                                  placeholder="Clean PET Flakes"
                                  className="w-full rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500 focus:outline-none"
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      ) : (
        /* ==================== 11-TAG MANAGER SUB-TAB ==================== */
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Master List */}
          <section className="flex min-h-[420px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-5 xl:col-span-4">
            <div className="flex items-center gap-2 border-b border-slate-800 p-3">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={tagSearch}
                  onChange={(e) => setTagSearch(e.target.value)}
                  placeholder="Filter tags…"
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={handleNewTag}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                <Plus className="h-3.5 w-3.5" />
                New Tag
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
              {filteredTags.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center text-xs text-slate-500">
                  <Tag className="mb-2 h-6 w-6 text-slate-600" />
                  <p>No tags found.</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {filteredTags.map((tag) => {
                    const isSelected = !isCreatingTag && selectedTagId === tag.id;
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => handleSelectTag(tag.id)}
                        className={`flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition ${
                          isSelected
                            ? 'border-amber-500/60 bg-amber-500/10'
                            : 'border-slate-800/80 bg-slate-950/60 hover:border-slate-700 hover:bg-slate-900'
                        }`}
                      >
                        <span
                          className="h-7 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: toPickerHex(tag.color_hex, '#f59e0b') }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-xs font-semibold text-slate-100">{tag.name_id || tag.id}</p>
                            <span className="font-mono text-[11px] tabular-nums text-slate-500">
                              #{tag.sort_order}
                            </span>
                          </div>
                          <p className="truncate text-[11px] text-slate-400">{tag.name_en || '—'}</p>
                          <div className="mt-1 flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-[10px] text-slate-500">{tag.id}</span>
                            <span
                              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.2 text-[10px] font-medium ${
                                tag.is_published
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                  : 'border-slate-700 bg-slate-900 text-slate-400'
                              }`}
                            >
                              {tag.is_published ? 'Published' : 'Draft'}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Right Tag Editor */}
          <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 lg:col-span-7 xl:col-span-8">
            {!tagDraft ? (
              <div className="flex flex-1 flex-col items-center justify-center p-12 text-center text-slate-400">
                <Tag className="mb-3 h-8 w-8 text-slate-600" />
                <p className="text-sm font-medium text-slate-300">No tag selected</p>
                <p className="mt-1 text-xs text-slate-500">Select a tag from the list or click + New Tag.</p>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <span
                      className="h-4 w-4 rounded-full border border-white/25"
                      style={{ backgroundColor: toPickerHex(tagDraft.color_hex, '#f59e0b') }}
                    />
                    <div>
                      <h2 className="text-sm font-semibold text-slate-100">
                        {isCreatingTag ? 'Create New Tag' : tagDraft.name_id || tagDraft.id}
                      </h2>
                      <p className="font-mono text-[11px] text-slate-400">
                        {isCreatingTag ? 'Unsaved draft' : tagDraft.id}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isCreatingTag && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteTag()}
                        disabled={!isAdmin || deletingTag || savingTag}
                        title={adminDisabledTooltip ?? 'Delete this tag'}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {deletingTag ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                        Delete
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleSaveTag()}
                      disabled={!isAdmin || savingTag || deletingTag}
                      title={adminDisabledTooltip ?? 'Save tag to Supabase'}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {savingTag ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                      Save Tag
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-6 overflow-y-auto p-5">
                  {/* Core Tag Identity */}
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">
                        Tag ID {!isCreatingTag && <span className="text-[10px] text-slate-500">(readonly)</span>}
                      </label>
                      <input
                        type="text"
                        value={tagDraft.id}
                        readOnly={!isCreatingTag}
                        onChange={(e) => updateTagField('id', e.target.value)}
                        placeholder="e.g. sharp"
                        className={`w-full rounded-md border px-3 py-2 font-mono text-xs focus:outline-none ${
                          isCreatingTag
                            ? 'border-slate-700 bg-slate-950 text-slate-100 focus:border-amber-500'
                            : 'cursor-not-allowed border-slate-800 bg-slate-950/50 text-slate-400'
                        }`}
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">Icon Key</label>
                      <input
                        type="text"
                        value={tagDraft.icon_key}
                        onChange={(e) => updateTagField('icon_key', e.target.value)}
                        placeholder="e.g. alert-triangle"
                        className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">Sort Order</label>
                      <input
                        type="number"
                        step={1}
                        value={tagDraft.sort_order}
                        onChange={(e) => updateTagField('sort_order', parseInt(e.target.value || '0', 10))}
                        className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs tabular-nums text-slate-100 focus:border-amber-500 focus:outline-none"
                      />
                    </div>

                    <ColorField
                      label="Color (color_hex)"
                      value={tagDraft.color_hex}
                      onChange={(val) => updateTagField('color_hex', val)}
                      fallback="#f59e0b"
                    />
                  </div>

                  {/* Names & Descriptions */}
                  <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">Name (Indonesian)</label>
                      <input
                        type="text"
                        value={tagDraft.name_id}
                        onChange={(e) => updateTagField('name_id', e.target.value)}
                        placeholder="Tajam"
                        className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">Name (English)</label>
                      <input
                        type="text"
                        value={tagDraft.name_en}
                        onChange={(e) => updateTagField('name_en', e.target.value)}
                        placeholder="Sharp"
                        className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">
                        Description (Indonesian)
                      </label>
                      <textarea
                        rows={2}
                        value={tagDraft.desc_id}
                        onChange={(e) => updateTagField('desc_id', e.target.value)}
                        className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-slate-300">Description (English)</label>
                      <textarea
                        rows={2}
                        value={tagDraft.desc_en}
                        onChange={(e) => updateTagField('desc_en', e.target.value)}
                        className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Gameplay Rules */}
                  <div className="space-y-4 rounded-lg border border-slate-800 bg-slate-950/40 p-4">
                    <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                      Gameplay Rules & Counters
                    </h3>

                    <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">Penalty (Indonesian)</label>
                        <input
                          type="text"
                          value={tagDraft.penalty_id}
                          onChange={(e) => updateTagField('penalty_id', e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">Penalty (English)</label>
                        <input
                          type="text"
                          value={tagDraft.penalty_en}
                          onChange={(e) => updateTagField('penalty_en', e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">
                          Counter Gear (Indonesian)
                        </label>
                        <input
                          type="text"
                          value={tagDraft.counter_gear_id}
                          onChange={(e) => updateTagField('counter_gear_id', e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">
                          Counter Gear (English)
                        </label>
                        <input
                          type="text"
                          value={tagDraft.counter_gear_en}
                          onChange={(e) => updateTagField('counter_gear_en', e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">
                          Machine Rule (Indonesian)
                        </label>
                        <input
                          type="text"
                          value={tagDraft.machine_rule_id}
                          onChange={(e) => updateTagField('machine_rule_id', e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1.5 block text-xs font-medium text-slate-300">
                          Machine Rule (English)
                        </label>
                        <input
                          type="text"
                          value={tagDraft.machine_rule_en}
                          onChange={(e) => updateTagField('machine_rule_en', e.target.value)}
                          className="w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Publishing Toggle */}
                  <div className="max-w-sm">
                    <ToggleSwitch
                      checked={tagDraft.is_published}
                      onChange={(val) => updateTagField('is_published', val)}
                      label="Published"
                      description="Expose this tag in live game configuration"
                    />
                  </div>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
