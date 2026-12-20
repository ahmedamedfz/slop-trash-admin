export type GroupCode = 'A' | 'B' | 'C' | 'D' | 'E';

export interface WasteTagRow {
  id: string;
  name_id: string;
  name_en: string;
  desc_id: string;
  desc_en: string;
  penalty_id: string;
  penalty_en: string;
  counter_gear_id: string;
  counter_gear_en: string;
  machine_rule_id: string;
  machine_rule_en: string;
  color_hex: string;
  icon_key: string;
  sort_order: number;
  is_published: boolean;
  updated_at?: string;
}

export interface WasteRecipe {
  machineId: string;
  mode?: string;
  outputId: string;
  outputNameId: string;
  outputNameEn: string;
  durationSec: number;
  rpMultiplier: number;
}

export interface WasteItemRow {
  id: string;
  catalog_number: number;
  group_code: GroupCode;
  bag_id: string;
  name_id: string;
  name_en: string;
  encyclopedia_id: string;
  encyclopedia_en: string;
  tags: string[];
  unit_weight_kg: number;
  base_raw_rp_per_kg: number;
  spawn_weight: number;
  enabled_in_phase1: boolean;
  color_hex: string;
  accent_hex: string;
  recipes: WasteRecipe[];
  is_published: boolean;
  updated_at?: string;
}

export type UpgradeKind = 'bag' | 'tool' | 'machine' | 'healing';

export interface UpgradeRouteRow {
  id: string;
  kind: UpgradeKind;
  tier: number;
  name_id: string;
  name_en: string;
  desc_id: string;
  desc_en: string;
  max_level: number;
  costs_rp: number[];
  stats: Record<string, unknown>;
  requires_id: string | null;
  enabled_in_phase1: boolean;
  accent_hex: string;
  sort_order: number;
  is_published: boolean;
  updated_at?: string;
}

export interface WorldTuningConfig {
  truckIntervalSec: number;
  truckDumpTons: number;
  initialMountainKg: number;
  baseDayDurationSec: number;
  minDayDurationSec: number;
  daySpeedProgressionScale: number;
  gravity: number;
  variantCount: number;
  sizeScaleMin: number;
  sizeScaleMax: number;
  maxPileParticles: number;
  fatiguePerPickup: number;
  fatiguePerMoveMeter: number;
  fatigueMaxCapPenalty: number;
  minEffectiveMaxStamina: number;
  sharpInjuryPenalty: number;
  sharpLockedInjuryPenalty: number;
  maxInjuryPenalty: number;
  sinkTriggerChancePerSec: number;
  sinkMinDepthMeters: number;
  sinkBasePressesNeeded: number;
  sinkInjuryPerSec: number;
  sinkSharpMultiplier: number;
  sinkCooldownSec: number;
  spatialGridCellSize: number;
  verletSubsteps: number;
  particleRadius: number;
  sleepVelocityThreshold: number;
  activePileTargetCount: number;
  enableFrustumCulling: boolean;
  enableOcclusionCulling: boolean;
  enableDistanceCulling: boolean;
  enableBackfaceCulling: boolean;
  enablePhysicsCulling: boolean;
  enableTickThrottling: boolean;
  distanceCullRadius: number;
  physicsCullRadius: number;
  enableHlod: boolean;
  hlodDetailRadius: number;
  hlodProxyRadius: number;
  debugSecretKey?: string;
}

export const DEFAULT_WORLD_TUNING_CONFIG: WorldTuningConfig = {
  truckIntervalSec: 90,
  truckDumpTons: 7,
  initialMountainKg: 55000000000,
  baseDayDurationSec: 86400,
  minDayDurationSec: 57600,
  daySpeedProgressionScale: 0.0006,
  gravity: -38,
  variantCount: 4,
  sizeScaleMin: 1.0,
  sizeScaleMax: 4.0,
  maxPileParticles: 0,
  fatiguePerPickup: 1.6,
  fatiguePerMoveMeter: 0.14,
  fatigueMaxCapPenalty: 62,
  minEffectiveMaxStamina: 35,
  sharpInjuryPenalty: 18,
  sharpLockedInjuryPenalty: 12,
  maxInjuryPenalty: 65,
  sinkTriggerChancePerSec: 0.22,
  sinkMinDepthMeters: 0.45,
  sinkBasePressesNeeded: 6,
  sinkInjuryPerSec: 4.5,
  sinkSharpMultiplier: 1.9,
  sinkCooldownSec: 8,
  spatialGridCellSize: 1.6,
  verletSubsteps: 2,
  particleRadius: 0.34,
  sleepVelocityThreshold: 0.04,
  activePileTargetCount: 550000,
  enableFrustumCulling: false,
  enableOcclusionCulling: false,
  enableDistanceCulling: false,
  enableBackfaceCulling: false,
  enablePhysicsCulling: false,
  enableTickThrottling: false,
  distanceCullRadius: 160,
  physicsCullRadius: 52,
  enableHlod: true,
  hlodDetailRadius: 200,
  hlodProxyRadius: 500,
  debugSecretKey: 'aduhai',
};

export interface WorldTuningRow {
  id: string;
  config: WorldTuningConfig;
  is_published: boolean;
  updated_at?: string;
}

export type AssetKind = 'procedural' | 'glb';
export type AnimationContract = 'rigid-instanced' | 'hero-mixer';
export type Vec3Tuple = [number, number, number];

export interface AssetManifestRow {
  id: string;
  kind: AssetKind;
  animation_contract: AnimationContract;
  storage_path: string | null;
  public_url: string | null;
  scale_xyz: Vec3Tuple;
  offset_xyz: Vec3Tuple;
  rotation_xyz: Vec3Tuple;
  is_published: boolean;
  updated_at?: string;
}

export type ConfigVersionStatus = 'draft' | 'published' | 'archived';

export interface ConfigVersionRow {
  id: string;
  version_number: number;
  status: ConfigVersionStatus;
  notes: string;
  snapshot: Record<string, unknown>;
  published_at: string | null;
  created_at?: string;
}

export type StudioModuleId =
  | 'waste'
  | 'upgrades'
  | 'world'
  | 'assets'
  | 'value_chain'
  | 'stations'
  | 'satire_events';
