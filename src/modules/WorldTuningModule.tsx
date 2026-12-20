import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  Boxes,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Copy,
  Cpu,
  Gauge,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Truck,
  UploadCloud,
} from 'lucide-react';
import {
  DEFAULT_WORLD_TUNING_CONFIG,
  type ConfigVersionRow,
  type WorldTuningConfig,
  type WorldTuningRow,
} from '../types/database';
import { supabase } from '../lib/supabase';
import { useToast } from '../components/ToastProvider';

type WorldTuningKey = keyof WorldTuningConfig;

type BooleanFieldKey = {
  [K in WorldTuningKey]: WorldTuningConfig[K] extends boolean ? K : never;
}[WorldTuningKey];

type NumericFieldKey = {
  [K in WorldTuningKey]: WorldTuningConfig[K] extends number ? K : never;
}[WorldTuningKey];

interface BooleanToggleSpec {
  key: BooleanFieldKey;
  label: string;
  description: string;
}

const CULLING_TOGGLES: BooleanToggleSpec[] = [
  {
    key: 'enableFrustumCulling',
    label: 'Frustum Culling',
    description: 'Lewati render chunk di luar FOV kamera',
  },
  {
    key: 'enableOcclusionCulling',
    label: 'Occlusion Culling',
    description: 'Sembunyikan sampah inti yang terkubur di dalam gunung',
  },
  {
    key: 'enableDistanceCulling',
    label: 'Distance Culling',
    description: 'Batasi render sampah di luar radius jarak kamera',
  },
  {
    key: 'enableBackfaceCulling',
    label: 'Backface Culling',
    description: 'Hanya render sisi depan poligon / FrontSide',
  },
  {
    key: 'enablePhysicsCulling',
    label: 'Physics Culling',
    description: 'Hentikan komputasi fisika di luar radius aktif',
  },
  {
    key: 'enableTickThrottling',
    label: 'Tick / Update Throttling',
    description: 'Kurangi frekuensi update matriks & animasi jauh',
  },
  {
    key: 'enableHlod',
    label: 'HLOD Proxy Mesh (1.6 km × 1.1 km)',
    description:
      'Bungkus gunung sampah jauh (> 500m) menjadi 1 Proxy Mesh ringan; muat objek sampah kecil hanya dalam radius 100–200m',
  },
];

const CULLING_NUMERIC_FIELDS: FieldSpec[] = [
  {
    key: 'distanceCullRadius',
    label: 'Distance Cull Radius',
    unit: 'm',
    description: 'Camera distance radius beyond which trash instances are culled (40–1600 m).',
    min: 40,
    max: 1600,
    step: 10,
  },
  {
    key: 'physicsCullRadius',
    label: 'Physics Cull Radius',
    unit: 'm',
    description: 'Active physics simulation radius around the player/camera (15–300 m).',
    min: 15,
    max: 300,
    step: 1,
  },
  {
    key: 'hlodDetailRadius',
    label: 'HLOD Detail Radius',
    unit: 'm',
    description: 'Full 3D small objects render radius around the camera (50–500 m).',
    min: 50,
    max: 500,
    step: 10,
  },
  {
    key: 'hlodProxyRadius',
    label: 'HLOD Proxy Radius',
    unit: 'm',
    description:
      'Distance beyond which only the lightweight HLOD Proxy Mesh is rendered with 0 small objects drawn (200–1500 m).',
    min: 200,
    max: 1500,
    step: 10,
  },
];

interface FieldSpec {
  key: NumericFieldKey;
  label: string;
  unit: string;
  description: string;
  min: number;
  max: number;
  step: number;
  isMountainKg?: boolean;
  unboundedMax?: boolean;
  isDurationSec?: boolean;
  zeroMeansUnlimited?: boolean;
}

interface CardSpec {
  id: string;
  title: string;
  subtitle: string;
  accent: 'amber' | 'sky' | 'emerald' | 'violet' | 'rose' | 'orange';
  fields: FieldSpec[];
}

const TUNING_CARDS: CardSpec[] = [
  {
    id: 'inflow',
    title: 'Truck Inflow & Mountain',
    subtitle: 'Trash delivery cadence, mountain mass, and active pile density.',
    accent: 'amber',
    fields: [
      {
        key: 'truckIntervalSec',
        label: 'Truck Interval',
        unit: 'sec',
        description: 'Seconds between incoming dump truck deliveries.',
        min: 10,
        max: 600,
        step: 1,
      },
      {
        key: 'truckDumpTons',
        label: 'Truck Dump Payload',
        unit: 'tons',
        description: 'Metric tons of new trash dumped per truck arrival (1–50 t).',
        min: 1,
        max: 50,
        step: 0.5,
      },
      {
        key: 'initialMountainKg',
        label: 'Initial Mountain Mass',
        unit: 'kg',
        description: 'Starting landfill mountain mass in kilograms (slider in billions of kg).',
        min: 1_000_000_000,
        max: 200_000_000_000,
        step: 1_000_000_000,
        isMountainKg: true,
      },
      {
        key: 'activePileTargetCount',
        label: 'Active Pile Target Count',
        unit: 'items',
        description:
          'Target number of simulated pickup items active on the pile (up to 1,000,000+ with no cap).',
        min: 30,
        max: 1_000_000,
        step: 1_000,
        unboundedMax: true,
      },
      {
        key: 'maxPileParticles',
        label: 'Max Pile Particles Cap',
        unit: 'items',
        description: 'Hard particle ceiling for the 3D pile. Set to 0 for unlimited particles.',
        min: 0,
        max: 50_000,
        step: 100,
        unboundedMax: true,
        zeroMeansUnlimited: true,
      },
    ],
  },
  {
    id: 'cycle',
    title: 'Day / Night Cycle & Progression',
    subtitle: '24-hour in-game day length and progression-driven speed scaling.',
    accent: 'sky',
    fields: [
      {
        key: 'baseDayDurationSec',
        label: 'Base 24h Day Duration',
        unit: 'sec',
        description: 'Real seconds per 24 in-game hours at start (60s up to 86400s = 24 real hours).',
        min: 60,
        max: 86_400,
        step: 10,
        isDurationSec: true,
      },
      {
        key: 'minDayDurationSec',
        label: 'Min 24h Day Duration',
        unit: 'sec',
        description:
          'Minimum real seconds per 24 in-game hours at high progression (30s up to 86400s = 24 real hours).',
        min: 30,
        max: 86_400,
        step: 10,
        isDurationSec: true,
      },
      {
        key: 'daySpeedProgressionScale',
        label: 'Day Speed Progression Scale',
        unit: 'rate',
        description: 'How quickly player progression accelerates the 24-hour cycle toward the minimum.',
        min: 0,
        max: 0.01,
        step: 0.0001,
      },
    ],
  },
  {
    id: 'physics',
    title: 'Verlet, Gravity & Spatial Grid',
    subtitle: 'Gravity acceleration, solver substeps, collision cell size, and sleep threshold.',
    accent: 'emerald',
    fields: [
      {
        key: 'gravity',
        label: 'Gravity',
        unit: 'm/s²',
        description: 'Downward gravitational acceleration applied to falling trash (negative value).',
        min: -60,
        max: -10,
        step: 0.5,
      },
      {
        key: 'spatialGridCellSize',
        label: 'Spatial Grid Cell Size',
        unit: 'm',
        description: 'Broad-phase spatial hash grid cell width in meters.',
        min: 0.4,
        max: 5.0,
        step: 0.1,
      },
      {
        key: 'verletSubsteps',
        label: 'Verlet Substeps',
        unit: 'steps',
        description: 'Constraint relaxation iterations per physics frame.',
        min: 1,
        max: 8,
        step: 1,
      },
      {
        key: 'particleRadius',
        label: 'Particle Radius',
        unit: 'm',
        description: 'Collision radius for simulated trash pile particles.',
        min: 0.1,
        max: 1.2,
        step: 0.02,
      },
      {
        key: 'sleepVelocityThreshold',
        label: 'Sleep Velocity Threshold',
        unit: 'm/s',
        description: 'Speed below which resting particles freeze to save CPU.',
        min: 0.005,
        max: 0.5,
        step: 0.005,
      },
    ],
  },
  {
    id: 'variants',
    title: 'Waste Geometry & Scale Variants',
    subtitle: 'Procedural shape diversity and random visual/physics scale range per item.',
    accent: 'violet',
    fields: [
      {
        key: 'variantCount',
        label: 'Shape Variants per Type',
        unit: 'shapes',
        description: 'Number of procedural 3D shape variants generated per waste type (1–4).',
        min: 1,
        max: 4,
        step: 1,
      },
      {
        key: 'sizeScaleMin',
        label: 'Min Size Scale',
        unit: '×',
        description: 'Minimum random visual and physics size multiplier for spawned waste.',
        min: 0.5,
        max: 2.0,
        step: 0.05,
      },
      {
        key: 'sizeScaleMax',
        label: 'Max Size Scale',
        unit: '×',
        description: 'Maximum random visual and physics size multiplier for spawned waste.',
        min: 1.0,
        max: 4.0,
        step: 0.05,
      },
    ],
  },
  {
    id: 'fatigue',
    title: 'Fatigue & Injury Caps',
    subtitle: 'Stamina exhaustion rates and sharp-hazard injury ceilings.',
    accent: 'rose',
    fields: [
      {
        key: 'fatiguePerPickup',
        label: 'Fatigue per Pickup',
        unit: 'pts',
        description: 'Fatigue accumulated each time the player picks up an item.',
        min: 0,
        max: 15,
        step: 0.1,
      },
      {
        key: 'fatiguePerMoveMeter',
        label: 'Fatigue per Move Meter',
        unit: 'pts/m',
        description: 'Fatigue gained per meter traversed across the landfill.',
        min: 0,
        max: 2,
        step: 0.01,
      },
      {
        key: 'fatigueMaxCapPenalty',
        label: 'Fatigue Max Cap Penalty',
        unit: '%',
        description: 'Maximum stamina cap reduction caused by fatigue.',
        min: 0,
        max: 90,
        step: 1,
      },
      {
        key: 'minEffectiveMaxStamina',
        label: 'Min Effective Max Stamina',
        unit: '%',
        description: 'Floor below which effective maximum stamina cannot drop.',
        min: 10,
        max: 90,
        step: 1,
      },
      {
        key: 'sharpInjuryPenalty',
        label: 'Sharp Injury Penalty',
        unit: '%',
        description: 'Injury penalty when handling sharp waste without counter-gear.',
        min: 0,
        max: 50,
        step: 1,
      },
      {
        key: 'sharpLockedInjuryPenalty',
        label: 'Sharp Locked Injury Penalty',
        unit: '%',
        description: 'Additional locked injury penalty from severe sharp cuts.',
        min: 0,
        max: 50,
        step: 1,
      },
      {
        key: 'maxInjuryPenalty',
        label: 'Max Injury Penalty',
        unit: '%',
        description: 'Hard ceiling on total cumulative injury penalty.',
        min: 10,
        max: 95,
        step: 1,
      },
    ],
  },
  {
    id: 'qte',
    title: 'Terjeblos QTE Tuning',
    subtitle: 'Sinkhole trap probability, escape effort, and hazard scaling.',
    accent: 'orange',
    fields: [
      {
        key: 'sinkTriggerChancePerSec',
        label: 'Sink Trigger Chance',
        unit: 'prob/s',
        description: 'Per-second probability of triggering a terjeblos sink event.',
        min: 0,
        max: 1,
        step: 0.01,
      },
      {
        key: 'sinkMinDepthMeters',
        label: 'Sink Min Depth',
        unit: 'm',
        description: 'Minimum pile depth required before sinking can occur.',
        min: 0.1,
        max: 2.0,
        step: 0.05,
      },
      {
        key: 'sinkBasePressesNeeded',
        label: 'Base Presses Needed',
        unit: 'presses',
        description: 'Base rapid key presses needed to break free from sinking.',
        min: 1,
        max: 20,
        step: 1,
      },
      {
        key: 'sinkInjuryPerSec',
        label: 'Sink Injury Rate',
        unit: 'pts/s',
        description: 'Continuous injury applied per second while trapped.',
        min: 0,
        max: 20,
        step: 0.5,
      },
      {
        key: 'sinkSharpMultiplier',
        label: 'Sink Sharp Multiplier',
        unit: '×',
        description: 'Damage multiplier when sinking near sharp waste items.',
        min: 1,
        max: 5,
        step: 0.1,
      },
      {
        key: 'sinkCooldownSec',
        label: 'Sink Cooldown',
        unit: 'sec',
        description: 'Immunity window after escaping before another sink can trigger.',
        min: 1,
        max: 30,
        step: 1,
      },
    ],
  },
];

const SNAPSHOT_TABLES = [
  'waste_tags',
  'waste_items',
  'upgrade_routes',
  'world_tuning',
  'asset_manifest',
] as const;

type SnapshotTableName = (typeof SNAPSHOT_TABLES)[number];

function mergeWithDefaults(raw: Partial<WorldTuningConfig> | null | undefined): WorldTuningConfig {
  const merged: WorldTuningConfig = { ...DEFAULT_WORLD_TUNING_CONFIG };
  if (!raw || typeof raw !== 'object') {
    return merged;
  }
  const mergedRecord = merged as unknown as Record<string, number | boolean>;
  const rawRecord = raw as Record<string, unknown>;
  (Object.keys(DEFAULT_WORLD_TUNING_CONFIG) as WorldTuningKey[]).forEach((key) => {
    const defaultVal = DEFAULT_WORLD_TUNING_CONFIG[key];
    const val = rawRecord[key];
    if (typeof defaultVal === 'boolean') {
      if (typeof val === 'boolean') {
        mergedRecord[key] = val;
      }
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      mergedRecord[key] = val;
    }
  });
  return merged;
}

function configsEqual(a: WorldTuningConfig, b: WorldTuningConfig): boolean {
  return (Object.keys(DEFAULT_WORLD_TUNING_CONFIG) as WorldTuningKey[]).every(
    (key) => a[key] === b[key],
  );
}

function formatTonsFromKg(kg: number): string {
  const tons = kg / 1000;
  return `${Math.round(tons).toLocaleString('en-US')} t`;
}

function formatDurationSec(totalSec: number): string {
  const clamped = Math.max(0, Math.round(totalSec));
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hours > 0) {
    return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  }
  if (mins > 0) {
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  return `${secs}s`;
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getSnapshotTableArray(
  snapshot: Record<string, unknown>,
  table: SnapshotTableName,
): Record<string, unknown>[] | null {
  const value = snapshot[table];
  if (!Array.isArray(value)) return null;
  return value.filter(
    (item): item is Record<string, unknown> => typeof item === 'object' && item !== null,
  );
}

function getSnapshotCounts(snapshot: Record<string, unknown>): {
  counts: Record<SnapshotTableName, number | null>;
  hasRestorableData: boolean;
  capturedAt: string | null;
} {
  const counts: Record<SnapshotTableName, number | null> = {
    waste_tags: null,
    waste_items: null,
    upgrade_routes: null,
    world_tuning: null,
    asset_manifest: null,
  };
  let hasRestorableData = false;

  for (const table of SNAPSHOT_TABLES) {
    const arr = getSnapshotTableArray(snapshot, table);
    if (arr !== null) {
      counts[table] = arr.length;
      if (arr.length > 0) {
        hasRestorableData = true;
      }
    }
  }

  const capturedAt = typeof snapshot.capturedAt === 'string' ? snapshot.capturedAt : null;
  return { counts, hasRestorableData, capturedAt };
}

function getCardIcon(id: string) {
  switch (id) {
    case 'inflow':
      return <Truck className="h-4 w-4 text-amber-400" />;
    case 'cycle':
      return <Clock className="h-4 w-4 text-sky-400" />;
    case 'variants':
      return <Boxes className="h-4 w-4 text-violet-400" />;
    case 'fatigue':
      return <Activity className="h-4 w-4 text-rose-400" />;
    case 'qte':
      return <ShieldAlert className="h-4 w-4 text-orange-400" />;
    default:
      return <Cpu className="h-4 w-4 text-emerald-400" />;
  }
}

export function WorldTuningModule({ isAdmin }: { isAdmin: boolean }) {
  const { notify } = useToast();

  const [config, setConfig] = useState<WorldTuningConfig>({ ...DEFAULT_WORLD_TUNING_CONFIG });
  const [savedConfig, setSavedConfig] = useState<WorldTuningConfig>({
    ...DEFAULT_WORLD_TUNING_CONFIG,
  });
  const [isPublished, setIsPublished] = useState<boolean>(true);
  const [savedIsPublished, setSavedIsPublished] = useState<boolean>(true);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);

  const [versions, setVersions] = useState<ConfigVersionRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [saving, setSaving] = useState<boolean>(false);
  const [publishing, setPublishing] = useState<boolean>(false);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);

  const [releaseNotes, setReleaseNotes] = useState<string>('');
  const [expandedVersionId, setExpandedVersionId] = useState<string | null>(null);
  const [copiedVersionId, setCopiedVersionId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [tuningRes, versionsRes] = await Promise.all([
        supabase.from('world_tuning').select('*').eq('id', 'default').maybeSingle(),
        supabase.from('config_versions').select('*').order('version_number', { ascending: false }),
      ]);

      if (tuningRes.error) {
        throw new Error(`Failed to load world_tuning: ${tuningRes.error.message}`);
      }
      if (versionsRes.error) {
        throw new Error(`Failed to load config_versions: ${versionsRes.error.message}`);
      }

      const tuningRow = tuningRes.data as WorldTuningRow | null;
      const merged = mergeWithDefaults(tuningRow?.config);
      const publishedFlag = tuningRow?.is_published ?? true;

      setConfig(merged);
      setSavedConfig(merged);
      setIsPublished(publishedFlag);
      setSavedIsPublished(publishedFlag);
      setUpdatedAt(tuningRow?.updated_at ?? null);

      setVersions((versionsRes.data as ConfigVersionRow[] | null) ?? []);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error loading world tuning.';
      setLoadError(message);
      notify('error', 'Load failed', message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const isDirty = useMemo(() => {
    return !configsEqual(config, savedConfig) || isPublished !== savedIsPublished;
  }, [config, savedConfig, isPublished, savedIsPublished]);

  const dirtyFieldCount = useMemo(() => {
    return (Object.keys(DEFAULT_WORLD_TUNING_CONFIG) as WorldTuningKey[]).filter(
      (key) => config[key] !== savedConfig[key],
    ).length;
  }, [config, savedConfig]);

  const activeCullingToggleCount = useMemo(() => {
    return CULLING_TOGGLES.filter((toggle) => config[toggle.key]).length;
  }, [config]);

  const handleFieldChange = (key: NumericFieldKey, rawValue: number) => {
    if (!Number.isFinite(rawValue)) return;
    setConfig((prev) => ({
      ...prev,
      [key]: rawValue,
    }));
  };

  const handleToggleChange = (key: BooleanFieldKey, nextValue: boolean) => {
    setConfig((prev) => ({
      ...prev,
      [key]: nextValue,
    }));
  };

  const handleResetToSaved = () => {
    setConfig({ ...savedConfig });
    setIsPublished(savedIsPublished);
    notify('info', 'Reverted unsaved edits', 'Restored last saved world tuning parameters.');
  };

  const handleResetToDefaults = () => {
    setConfig({ ...DEFAULT_WORLD_TUNING_CONFIG });
    notify('info', 'Loaded factory defaults', 'Click "Save World Tuning" to persist changes.');
  };

  const saveWorldTuningInternal = useCallback(
    async (silentSuccess = false): Promise<boolean> => {
      if (!isAdmin) {
        notify('error', 'Permission denied', 'Admin privileges are required to save world tuning.');
        return false;
      }
      setSaving(true);
      try {
        const now = new Date().toISOString();
        const payload: WorldTuningRow = {
          id: 'default',
          config,
          is_published: isPublished,
          updated_at: now,
        };

        const { error } = await supabase
          .from('world_tuning')
          .upsert(payload, { onConflict: 'id' });

        if (error) {
          throw new Error(error.message);
        }

        setSavedConfig({ ...config });
        setSavedIsPublished(isPublished);
        setUpdatedAt(now);
        if (!silentSuccess) {
          notify('success', 'World tuning saved', 'Live default tuning row updated in Supabase.');
        }
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to save world tuning.';
        notify('error', 'Save failed', message);
        return false;
      } finally {
        setSaving(false);
      }
    },
    [config, isAdmin, isPublished, notify],
  );

  const handleSave = async () => {
    await saveWorldTuningInternal(false);
  };

  const handlePublishSnapshot = async () => {
    if (!isAdmin) {
      notify('error', 'Permission denied', 'Admin privileges are required to publish snapshots.');
      return;
    }

    setPublishing(true);
    try {
      if (isDirty) {
        const savedOk = await saveWorldTuningInternal(true);
        if (!savedOk) {
          return;
        }
      }

      const [wasteTagsRes, wasteItemsRes, upgradeRoutesRes, worldTuningRes, assetManifestRes] =
        await Promise.all([
          supabase.from('waste_tags').select('*'),
          supabase.from('waste_items').select('*'),
          supabase.from('upgrade_routes').select('*'),
          supabase.from('world_tuning').select('*'),
          supabase.from('asset_manifest').select('*'),
        ]);

      const queryErrors = [
        wasteTagsRes.error && `waste_tags: ${wasteTagsRes.error.message}`,
        wasteItemsRes.error && `waste_items: ${wasteItemsRes.error.message}`,
        upgradeRoutesRes.error && `upgrade_routes: ${upgradeRoutesRes.error.message}`,
        worldTuningRes.error && `world_tuning: ${worldTuningRes.error.message}`,
        assetManifestRes.error && `asset_manifest: ${assetManifestRes.error.message}`,
      ].filter((msg): msg is string => Boolean(msg));

      if (queryErrors.length > 0) {
        throw new Error(`Snapshot fetch failed (${queryErrors.join('; ')})`);
      }

      const now = new Date().toISOString();
      const nextVersion = (versions[0]?.version_number ?? 0) + 1;
      const notes = releaseNotes.trim() || `Release snapshot v${nextVersion}`;

      const snapshot: Record<string, unknown> = {
        capturedAt: now,
        waste_tags: wasteTagsRes.data ?? [],
        waste_items: wasteItemsRes.data ?? [],
        upgrade_routes: upgradeRoutesRes.data ?? [],
        world_tuning: worldTuningRes.data ?? [],
        asset_manifest: assetManifestRes.data ?? [],
      };

      const { error: insertError } = await supabase.from('config_versions').insert({
        version_number: nextVersion,
        status: 'published',
        notes,
        snapshot,
        published_at: now,
      });

      if (insertError) {
        throw new Error(insertError.message);
      }

      setReleaseNotes('');
      const { data: refreshedVersions, error: refreshErr } = await supabase
        .from('config_versions')
        .select('*')
        .order('version_number', { ascending: false });

      if (refreshErr) {
        throw new Error(refreshErr.message);
      }

      setVersions((refreshedVersions as ConfigVersionRow[] | null) ?? []);
      notify(
        'success',
        `Published snapshot v${nextVersion}`,
        'Captured all 5 live tables into config_versions.',
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to publish config snapshot.';
      notify('error', 'Publish failed', message);
    } finally {
      setPublishing(false);
    }
  };

  const handleRestoreVersion = async (row: ConfigVersionRow) => {
    if (!isAdmin) {
      notify('error', 'Permission denied', 'Admin privileges are required to restore snapshots.');
      return;
    }

    const confirmed = window.confirm(
      `Restore v${row.version_number}? This will overwrite live tables with the snapshot data.`,
    );
    if (!confirmed) return;

    setRestoringVersionId(row.id);
    try {
      const restoredTables: string[] = [];

      for (const table of SNAPSHOT_TABLES) {
        const rows = getSnapshotTableArray(row.snapshot, table);
        if (!rows || rows.length === 0) continue;

        const { error } = await supabase.from(table).upsert(rows, { onConflict: 'id' });
        if (error) {
          throw new Error(`Failed restoring ${table}: ${error.message}`);
        }
        restoredTables.push(`${table} (${rows.length})`);
      }

      if (restoredTables.length === 0) {
        notify('info', 'Nothing to restore', 'Snapshot did not contain any non-empty table arrays.');
        return;
      }

      await loadData();
      notify(
        'success',
        `Restored v${row.version_number}`,
        `Upserted ${restoredTables.join(', ')}.`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to restore snapshot.';
      notify('error', 'Rollback failed', message);
    } finally {
      setRestoringVersionId(null);
    }
  };

  const handleCopyJson = async (row: ConfigVersionRow) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(row.snapshot, null, 2));
      setCopiedVersionId(row.id);
      window.setTimeout(() => {
        setCopiedVersionId((current) => (current === row.id ? null : current));
      }, 2000);
      notify('info', `Copied v${row.version_number} JSON`, 'Snapshot copied to clipboard.');
    } catch {
      notify('error', 'Copy failed', 'Unable to write snapshot JSON to clipboard.');
    }
  };

  return (
    <div className="space-y-6 bg-slate-950 text-slate-100">
      {/* Top Action Bar */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 shadow-lg">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-semibold tracking-tight text-slate-50">
                World &amp; Physics Tuning Studio
              </h2>
              {isDirty ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                  Unsaved changes
                  {dirtyFieldCount > 0 ? ` (${dirtyFieldCount})` : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                  <Check className="h-3 w-3" />
                  Synced
                </span>
              )}
              {!isAdmin && (
                <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-xs font-medium text-slate-300">
                  Read-only
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400">
              Row <code className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">world_tuning.default</code>
              <span className="mx-2 text-slate-600">•</span>
              Last saved: <span className="tabular-nums text-slate-300">{formatDate(updatedAt)}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Published Toggle */}
            <button
              type="button"
              disabled={!isAdmin || saving}
              onClick={() => setIsPublished((prev) => !prev)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                isPublished
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/20'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${isPublished ? 'bg-emerald-400' : 'bg-slate-500'}`}
              />
              {isPublished ? 'Published' : 'Draft'}
            </button>

            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading || saving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              title="Reload from Supabase"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Reload
            </button>

            <button
              type="button"
              onClick={handleResetToSaved}
              disabled={!isDirty || saving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to Saved
            </button>

            <button
              type="button"
              onClick={handleResetToDefaults}
              disabled={!isAdmin || saving}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Reset to Defaults
            </button>

            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!isAdmin || saving}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                isDirty
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20 hover:bg-amber-400'
                  : 'border border-emerald-500/40 bg-emerald-600/20 text-emerald-200 hover:bg-emerald-600/30'
              }`}
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save World Tuning
            </button>
          </div>
        </div>
      </div>

      {/* Debug Mode Secret Key Card */}
      <div className="rounded-xl border border-fuchsia-500/35 bg-slate-900/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-fuchsia-300">
              In-Game Debug Mode Secret Key
            </h3>
            <p className="text-xs text-slate-400">
              Ketik kata kunci ini di dalam game untuk membuka panel Debug (Unlimited Money, Speed, Unlock 22 Stasiun, Teleport).
            </p>
          </div>
          <input
            type="text"
            value={config.debugSecretKey ?? 'aduhai'}
            disabled={!isAdmin || saving}
            onChange={(e) =>
              setConfig((prev) => ({
                ...prev,
                debugSecretKey: e.target.value,
              }))
            }
            placeholder="aduhai"
            className="w-56 rounded-lg border border-fuchsia-500/40 bg-slate-950 px-3 py-2 font-mono text-xs font-bold text-fuchsia-200 focus:border-fuchsia-400 focus:outline-none disabled:opacity-50"
          />
        </div>
      </div>

      {/* Error Banner */}
      {loadError && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <div className="flex-1">
            <p className="font-medium">Could not fetch studio data</p>
            <p className="mt-0.5 text-xs text-rose-300/90">{loadError}</p>
          </div>
        </div>
      )}

      {/* Tuning Cards Grid */}
      {loading ? (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {[1, 2, 3, 4].map((skeleton) => (
            <div
              key={skeleton}
              className="h-72 animate-pulse rounded-xl border border-slate-800 bg-slate-900/50 p-5"
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {TUNING_CARDS.map((card) => (
            <section
              key={card.id}
              className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70 shadow-lg"
            >
              <header className="flex items-start justify-between border-b border-slate-800/90 px-5 py-4">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-lg border border-slate-800 bg-slate-950 p-2">
                    {getCardIcon(card.id)}
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">{card.title}</h3>
                    <p className="mt-0.5 text-xs text-slate-400">{card.subtitle}</p>
                  </div>
                </div>
                <span className="rounded bg-slate-800/80 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                  {card.fields.length} params
                </span>
              </header>

              <div className="divide-y divide-slate-800/60 px-5 py-2">
                {card.fields.map((field) => {
                  const value = config[field.key];
                  const savedValue = savedConfig[field.key];
                  const fieldDirty = value !== savedValue;

                  const sliderMin = field.isMountainKg ? 1 : field.min;
                  const sliderMax = field.isMountainKg ? 200 : field.max;
                  const sliderStep = field.isMountainKg ? 1 : field.step;
                  const sliderValue = field.isMountainKg
                    ? Math.min(sliderMax, Math.max(sliderMin, value / 1_000_000_000))
                    : Math.min(field.max, Math.max(field.min, value));

                  return (
                    <div key={field.key} className="py-3.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`tuning-${field.key}`}
                            className="text-xs font-semibold text-slate-200"
                          >
                            {field.label}
                          </label>
                          <code className="text-[11px] text-slate-500">{field.key}</code>
                          {fieldDirty && (
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-amber-400"
                              title={`Saved value: ${savedValue}`}
                            />
                          )}
                        </div>

                        {field.isMountainKg && (
                          <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] tabular-nums text-amber-300">
                            {formatTonsFromKg(value)}
                          </span>
                        )}
                        {field.isDurationSec && (
                          <span className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] tabular-nums text-sky-300">
                            {formatDurationSec(value)} / 24h
                          </span>
                        )}
                        {field.zeroMeansUnlimited && (
                          <span
                            className={`rounded border px-2 py-0.5 font-mono text-[11px] tabular-nums ${
                              value === 0
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                                : 'border-slate-700 bg-slate-800/80 text-slate-300'
                            }`}
                          >
                            {value === 0 ? 'Unlimited' : `${Math.round(value).toLocaleString('en-US')} max`}
                          </span>
                        )}
                      </div>

                      <p className="mt-0.5 text-[11px] text-slate-400">{field.description}</p>

                      <div className="mt-2.5 flex items-center gap-3">
                        <input
                          type="range"
                          aria-label={`${field.label} slider`}
                          disabled={!isAdmin || saving}
                          min={sliderMin}
                          max={sliderMax}
                          step={sliderStep}
                          value={sliderValue}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            if (field.isMountainKg) {
                              handleFieldChange(field.key, Math.round(next * 1_000_000_000));
                            } else {
                              handleFieldChange(field.key, next);
                            }
                          }}
                          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-800 accent-amber-500 disabled:cursor-not-allowed disabled:opacity-50"
                        />

                        <div className="flex items-center overflow-hidden rounded-lg border border-slate-700 bg-slate-950 focus-within:border-amber-500/70">
                          <input
                            id={`tuning-${field.key}`}
                            type="number"
                            disabled={!isAdmin || saving}
                            min={field.isMountainKg ? 0 : field.min}
                            max={field.isMountainKg || field.unboundedMax ? undefined : field.max}
                            step={field.isMountainKg ? 100_000_000 : field.step}
                            value={value}
                            onChange={(e) => {
                              const parsed = Number(e.target.value);
                              if (!Number.isNaN(parsed)) {
                                handleFieldChange(field.key, parsed);
                              }
                            }}
                            className={`bg-transparent px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-100 outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                              field.isMountainKg ? 'w-36' : field.unboundedMax ? 'w-28' : 'w-24'
                            }`}
                          />
                          <span className="border-l border-slate-800 bg-slate-900 px-2 py-1.5 font-mono text-[11px] text-slate-400">
                            {field.unit}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          {/* Culling & Performance Optimization */}
          <section className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70 shadow-lg xl:col-span-2">
            <header className="flex items-start justify-between border-b border-slate-800/90 px-5 py-4">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-lg border border-slate-800 bg-slate-950 p-2">
                  <Gauge className="h-4 w-4 text-cyan-400" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Culling &amp; Performance Optimization
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Independent rendering and physics culling switches with configurable cutoff radii.
                  </p>
                </div>
              </div>
              <span className="rounded bg-slate-800/80 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                {activeCullingToggleCount}/{CULLING_TOGGLES.length} toggles ON
              </span>
            </header>

            <div className="space-y-5 p-5">
              {/* Independent Boolean Toggles */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {CULLING_TOGGLES.map((toggle) => {
                  const enabled = config[toggle.key];
                  const savedEnabled = savedConfig[toggle.key];
                  const fieldDirty = enabled !== savedEnabled;

                  return (
                    <div
                      key={toggle.key}
                      className={`flex items-start justify-between gap-3 rounded-lg border p-3.5 transition ${
                        enabled
                          ? 'border-cyan-500/40 bg-cyan-950/20'
                          : 'border-slate-800 bg-slate-950/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <label
                            htmlFor={`tuning-${toggle.key}`}
                            className="cursor-pointer text-xs font-semibold text-slate-100"
                          >
                            {toggle.label}
                          </label>
                          {fieldDirty && (
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-amber-400"
                              title={`Saved value: ${savedEnabled ? 'ON' : 'OFF'}`}
                            />
                          )}
                        </div>
                        <code className="mt-0.5 block text-[10px] text-slate-500">
                          {toggle.key}
                        </code>
                        <p className="mt-1.5 text-[11px] leading-snug text-slate-400">
                          {toggle.description}
                        </p>
                      </div>

                      <button
                        id={`tuning-${toggle.key}`}
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        aria-label={toggle.label}
                        disabled={!isAdmin || saving}
                        onClick={() => handleToggleChange(toggle.key, !enabled)}
                        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition focus:outline-none focus:ring-2 focus:ring-cyan-500/50 disabled:cursor-not-allowed disabled:opacity-50 ${
                          enabled
                            ? 'border-cyan-400/60 bg-cyan-500'
                            : 'border-slate-700 bg-slate-800'
                        }`}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition ${
                            enabled ? 'translate-x-4' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Numeric Radius Inputs */}
              <div className="grid grid-cols-1 gap-4 border-t border-slate-800/80 pt-4 md:grid-cols-2">
                {CULLING_NUMERIC_FIELDS.map((field) => {
                  const value = config[field.key];
                  const savedValue = savedConfig[field.key];
                  const fieldDirty = value !== savedValue;
                  const sliderValue = Math.min(field.max, Math.max(field.min, value));

                  return (
                    <div
                      key={field.key}
                      className="rounded-lg border border-slate-800/90 bg-slate-950/50 p-3.5"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <label
                            htmlFor={`tuning-${field.key}`}
                            className="text-xs font-semibold text-slate-200"
                          >
                            {field.label}
                          </label>
                          <code className="text-[11px] text-slate-500">{field.key}</code>
                          {fieldDirty && (
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-amber-400"
                              title={`Saved value: ${savedValue}`}
                            />
                          )}
                        </div>
                      </div>

                      <p className="mt-0.5 text-[11px] text-slate-400">{field.description}</p>

                      <div className="mt-2.5 flex items-center gap-3">
                        <input
                          type="range"
                          aria-label={`${field.label} slider`}
                          disabled={!isAdmin || saving}
                          min={field.min}
                          max={field.max}
                          step={field.step}
                          value={sliderValue}
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            handleFieldChange(field.key, next);
                          }}
                          className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-800 accent-cyan-400 disabled:cursor-not-allowed disabled:opacity-50"
                        />

                        <div className="flex items-center overflow-hidden rounded-lg border border-slate-700 bg-slate-950 focus-within:border-cyan-500/70">
                          <input
                            id={`tuning-${field.key}`}
                            type="number"
                            disabled={!isAdmin || saving}
                            min={field.min}
                            max={field.max}
                            step={field.step}
                            value={value}
                            onChange={(e) => {
                              const parsed = Number(e.target.value);
                              if (!Number.isNaN(parsed)) {
                                handleFieldChange(field.key, parsed);
                              }
                            }}
                            className="w-24 bg-transparent px-2.5 py-1.5 text-right font-mono text-xs tabular-nums text-slate-100 outline-none disabled:cursor-not-allowed disabled:opacity-50"
                          />
                          <span className="border-l border-slate-800 bg-slate-900 px-2 py-1.5 font-mono text-[11px] text-slate-400">
                            {field.unit}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Publish Snapshot & Version History Panel */}
      <section className="rounded-xl border border-slate-800 bg-slate-900/70 shadow-lg">
        <div className="border-b border-slate-800 px-5 py-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-slate-100">
                  Config Versions Snapshot &amp; Rollback
                </h3>
                <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-300">
                  {versions.length} versions
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Publish an immutable snapshot of all 5 live tables (
                <code className="text-slate-300">waste_tags</code>,{' '}
                <code className="text-slate-300">waste_items</code>,{' '}
                <code className="text-slate-300">upgrade_routes</code>,{' '}
                <code className="text-slate-300">world_tuning</code>,{' '}
                <code className="text-slate-300">asset_manifest</code>) or roll back to a previous
                release.
              </p>
            </div>

            <div className="flex w-full flex-col gap-2 sm:flex-row lg:w-auto lg:min-w-[460px]">
              <input
                type="text"
                value={releaseNotes}
                disabled={!isAdmin || publishing}
                onChange={(e) => setReleaseNotes(e.target.value)}
                placeholder={`Release notes for v${(versions[0]?.version_number ?? 0) + 1}...`}
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-500/70 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
              />
              <button
                type="button"
                disabled={!isAdmin || publishing || restoringVersionId !== null}
                onClick={() => void handlePublishSnapshot()}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 shadow-md shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {publishing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UploadCloud className="h-3.5 w-3.5" />
                )}
                Publish Snapshot
              </button>
            </div>
          </div>
          {isDirty && isAdmin && (
            <p className="mt-2 text-[11px] text-amber-300/90">
              Note: Publishing a snapshot will automatically save your pending world tuning edits
              first.
            </p>
          )}
        </div>

        {/* Version History List */}
        <div className="divide-y divide-slate-800/80">
          {versions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-5 py-10 text-center text-slate-400">
              <Archive className="h-6 w-6 text-slate-600" />
              <p className="text-sm font-medium text-slate-300">No config snapshots published yet</p>
              <p className="text-xs text-slate-500">
                Enter release notes above and click &ldquo;Publish Snapshot&rdquo; to create v1.
              </p>
            </div>
          ) : (
            versions.map((row) => {
              const { counts, hasRestorableData, capturedAt } = getSnapshotCounts(row.snapshot);
              const isExpanded = expandedVersionId === row.id;
              const isRestoring = restoringVersionId === row.id;

              const statusClasses =
                row.status === 'published'
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : row.status === 'draft'
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400';

              return (
                <div key={row.id} className="px-5 py-4 transition hover:bg-slate-900/90">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-amber-400">
                          v{row.version_number}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium capitalize ${statusClasses}`}
                        >
                          {row.status}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-slate-400">
                          {formatDate(row.published_at ?? row.created_at)}
                        </span>
                        {capturedAt && (
                          <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
                            (captured {formatDate(capturedAt)})
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-slate-200">{row.notes || 'No release notes.'}</p>

                      {/* Table Counts */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {SNAPSHOT_TABLES.map((table) => {
                          const count = counts[table];
                          if (count === null) return null;
                          return (
                            <span
                              key={table}
                              className="rounded border border-slate-800 bg-slate-950/80 px-2 py-0.5 font-mono text-[11px] tabular-nums text-slate-400"
                            >
                              {table}: <span className="text-slate-200">{count}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedVersionId(isExpanded ? null : row.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
                      >
                        <Code2 className="h-3.5 w-3.5 text-slate-400" />
                        Inspect JSON
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={
                          !isAdmin ||
                          !hasRestorableData ||
                          publishing ||
                          restoringVersionId !== null
                        }
                        onClick={() => void handleRestoreVersion(row)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-40"
                        title={
                          !hasRestorableData
                            ? 'Snapshot has no restorable table arrays'
                            : `Restore live tables to v${row.version_number}`
                        }
                      >
                        {isRestoring ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RotateCcw className="h-3.5 w-3.5" />
                        )}
                        Restore v{row.version_number}
                      </button>
                    </div>
                  </div>

                  {/* JSON Drawer */}
                  {isExpanded && (
                    <div className="mt-3 overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
                      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-3 py-2">
                        <span className="font-mono text-[11px] text-slate-400">
                          snapshot_v{row.version_number}.json
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyJson(row)}
                          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-slate-800"
                        >
                          {copiedVersionId === row.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy JSON
                            </>
                          )}
                        </button>
                      </div>
                      <pre className="max-h-96 overflow-auto p-3 font-mono text-[11px] leading-relaxed text-slate-300">
                        {JSON.stringify(row.snapshot, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
