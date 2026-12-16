import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ChangeEvent,
} from 'react';
import {
  Box,
  Check,
  Copy,
  ExternalLink,
  FileUp,
  Link2,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  UploadCloud,
  X,
} from 'lucide-react';
import { GAME_ASSETS_BUCKET, supabase } from '../lib/supabase';
import { useToast } from '../components/ToastProvider';
import type {
  AnimationContract,
  AssetKind,
  AssetManifestRow,
  Vec3Tuple,
} from '../types/database';
import { ThreeGlbViewport } from './assets/ThreeGlbViewport';

type KindFilter = 'all' | AssetKind;
type ContractFilter = 'all' | AnimationContract;

const ACCEPTED_EXTENSIONS = ['.glb', '.gltf', '.png', '.jpg', '.jpeg', '.webp', '.ktx2'];
const MODEL_EXTENSIONS = new Set(['.glb', '.gltf']);
const RAD_TO_DEG = 180 / Math.PI;

function normalizeVec3(value: unknown, fallback: Vec3Tuple): Vec3Tuple {
  if (Array.isArray(value) && value.length === 3) {
    const x = Number(value[0]);
    const y = Number(value[1]);
    const z = Number(value[2]);
    return [
      Number.isFinite(x) ? x : fallback[0],
      Number.isFinite(y) ? y : fallback[1],
      Number.isFinite(z) ? z : fallback[2],
    ];
  }
  return [...fallback];
}

function normalizeRow(row: AssetManifestRow): AssetManifestRow {
  return {
    ...row,
    storage_path: row.storage_path ?? null,
    public_url: row.public_url ?? null,
    scale_xyz: normalizeVec3(row.scale_xyz, [1, 1, 1]),
    offset_xyz: normalizeVec3(row.offset_xyz, [0, 0, 0]),
    rotation_xyz: normalizeVec3(row.rotation_xyz, [0, 0, 0]),
  };
}

function createEmptyAsset(): AssetManifestRow {
  return {
    id: '',
    kind: 'procedural',
    animation_contract: 'rigid-instanced',
    storage_path: null,
    public_url: null,
    scale_xyz: [1, 1, 1],
    offset_xyz: [0, 0, 0],
    rotation_xyz: [0, 0, 0],
    is_published: false,
  };
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx === -1 ? '' : name.slice(idx).toLowerCase();
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function sanitizeSegment(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const AXIS_LABELS: readonly ['X', 'Y', 'Z'] = ['X', 'Y', 'Z'];
const AXIS_COLORS: readonly string[] = ['text-rose-400', 'text-emerald-400', 'text-sky-400'];

export function AssetManagerModule({ isAdmin }: { isAdmin: boolean }) {
  const { notify } = useToast();

  const [assets, setAssets] = useState<AssetManifestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [contractFilter, setContractFilter] = useState<ContractFilter>('all');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [draft, setDraft] = useState<AssetManifestRow>(createEmptyAsset);
  const [uniformScale, setUniformScale] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Staged local file preview before uploading to Supabase Storage
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedBlobUrl, setStagedBlobUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stagedUrlRef = useRef<string | null>(null);

  const clearStagedFile = useCallback(() => {
    if (stagedUrlRef.current) {
      URL.revokeObjectURL(stagedUrlRef.current);
      stagedUrlRef.current = null;
    }
    setStagedFile(null);
    setStagedBlobUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  // Revoke any active object URL on unmount
  useEffect(() => {
    return () => {
      if (stagedUrlRef.current) {
        URL.revokeObjectURL(stagedUrlRef.current);
        stagedUrlRef.current = null;
      }
    };
  }, []);

  const selectAsset = useCallback(
    (row: AssetManifestRow) => {
      clearStagedFile();
      setConfirmDelete(false);
      setIsNew(false);
      setSelectedId(row.id);
      const normalized = normalizeRow(row);
      setDraft(normalized);
      const [sx, sy, sz] = normalized.scale_xyz;
      setUniformScale(Math.abs(sx - sy) < 1e-4 && Math.abs(sy - sz) < 1e-4);
    },
    [clearStagedFile],
  );

  const fetchAssets = useCallback(
    async (preserveSelectionId?: string | null) => {
      setLoading(true);
      const { data, error } = await supabase
        .from('asset_manifest')
        .select('*')
        .order('id', { ascending: true });

      if (error) {
        notify('error', 'Failed to load asset manifest', error.message);
        setLoading(false);
        return;
      }

      const rows = ((data ?? []) as AssetManifestRow[]).map(normalizeRow);
      setAssets(rows);

      const targetId = preserveSelectionId !== undefined ? preserveSelectionId : selectedId;
      if (targetId) {
        const found = rows.find((r) => r.id === targetId);
        if (found) {
          setSelectedId(found.id);
          setDraft(found);
          setIsNew(false);
        } else if (rows.length > 0) {
          selectAsset(rows[0]);
        } else {
          setSelectedId(null);
          setDraft(createEmptyAsset());
          setIsNew(true);
        }
      } else if (rows.length > 0 && !isNew) {
        selectAsset(rows[0]);
      } else if (rows.length === 0) {
        setSelectedId(null);
        setDraft(createEmptyAsset());
        setIsNew(true);
      }

      setLoading(false);
    },
    [isNew, notify, selectAsset, selectedId],
  );

  useEffect(() => {
    void fetchAssets(null);
  }, []);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((item) => {
      if (kindFilter !== 'all' && item.kind !== kindFilter) return false;
      if (contractFilter !== 'all' && item.animation_contract !== contractFilter) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        (item.storage_path ?? '').toLowerCase().includes(q) ||
        (item.public_url ?? '').toLowerCase().includes(q)
      );
    });
  }, [assets, search, kindFilter, contractFilter]);

  const handleNewAsset = () => {
    clearStagedFile();
    setConfirmDelete(false);
    setSelectedId(null);
    setIsNew(true);
    setDraft(createEmptyAsset());
    setUniformScale(true);
  };

  const stageLocalFile = useCallback(
    (file: File) => {
      const ext = getFileExtension(file.name);
      if (!ACCEPTED_EXTENSIONS.includes(ext)) {
        notify(
          'error',
          'Unsupported file format',
          `Accepted formats: ${ACCEPTED_EXTENSIONS.join(', ')}`,
        );
        return;
      }

      if (stagedUrlRef.current) {
        URL.revokeObjectURL(stagedUrlRef.current);
      }

      const objectUrl = URL.createObjectURL(file);
      stagedUrlRef.current = objectUrl;
      setStagedFile(file);
      setStagedBlobUrl(objectUrl);

      notify(
        'info',
        'Local preview staged',
        `Previewing ${file.name}. Dial in transforms, then upload to ${GAME_ASSETS_BUCKET}.`,
      );
    },
    [notify],
  );

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      stageLocalFile(file);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      stageLocalFile(file);
    }
  };

  const handleUploadStagedFile = async () => {
    if (!isAdmin) {
      notify('error', 'Admin privileges required', 'Read-only mode cannot upload files.');
      return;
    }
    if (!stagedFile) return;

    const ext = getFileExtension(stagedFile.name);
    const isModel = MODEL_EXTENSIONS.has(ext);
    const safeAssetId = sanitizeSegment(draft.id) || 'unnamed-asset';
    const safeFileName = sanitizeSegment(stagedFile.name) || `asset${ext}`;
    const folder = isModel ? 'models' : 'textures';
    const storagePath = `${folder}/${safeAssetId}/${safeFileName}`;

    setUploading(true);
    const { error: uploadError } = await supabase.storage
      .from(GAME_ASSETS_BUCKET)
      .upload(storagePath, stagedFile, { upsert: true });

    if (uploadError) {
      setUploading(false);
      notify('error', `Upload to ${GAME_ASSETS_BUCKET} failed`, uploadError.message);
      return;
    }

    const { data: publicUrlData } = supabase.storage
      .from(GAME_ASSETS_BUCKET)
      .getPublicUrl(storagePath);

    const publicUrl = publicUrlData.publicUrl;

    setDraft((prev) => ({
      ...prev,
      storage_path: storagePath,
      public_url: publicUrl,
      kind: isModel ? 'glb' : prev.kind,
    }));

    clearStagedFile();
    setUploading(false);
    notify(
      'success',
      `Uploaded to ${GAME_ASSETS_BUCKET}`,
      `${storagePath} ready. Click Save Asset to persist manifest changes.`,
    );
  };

  const updateScaleAxis = (axisIndex: 0 | 1 | 2, rawValue: number) => {
    const val = Number.isFinite(rawValue) ? rawValue : 1;
    setDraft((prev) => {
      if (uniformScale) {
        return { ...prev, scale_xyz: [val, val, val] };
      }
      const next: Vec3Tuple = [...prev.scale_xyz];
      next[axisIndex] = val;
      return { ...prev, scale_xyz: next };
    });
  };

  const updateOffsetAxis = (axisIndex: 0 | 1 | 2, rawValue: number) => {
    const val = Number.isFinite(rawValue) ? rawValue : 0;
    setDraft((prev) => {
      const next: Vec3Tuple = [...prev.offset_xyz];
      next[axisIndex] = val;
      return { ...prev, offset_xyz: next };
    });
  };

  const updateRotationAxis = (axisIndex: 0 | 1 | 2, rawValue: number) => {
    const val = Number.isFinite(rawValue) ? rawValue : 0;
    setDraft((prev) => {
      const next: Vec3Tuple = [...prev.rotation_xyz];
      next[axisIndex] = val;
      return { ...prev, rotation_xyz: next };
    });
  };

  const handleResetTransform = () => {
    setDraft((prev) => ({
      ...prev,
      scale_xyz: [1, 1, 1],
      offset_xyz: [0, 0, 0],
      rotation_xyz: [0, 0, 0],
    }));
  };

  const handleCopyPublicUrl = async () => {
    if (!draft.public_url) return;
    try {
      await navigator.clipboard.writeText(draft.public_url);
      setCopiedUrl(true);
      notify('info', 'Copied public URL');
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      notify('error', 'Clipboard copy failed');
    }
  };

  const handleSave = async () => {
    if (!isAdmin) return;
    const trimmedId = draft.id.trim();
    if (!trimmedId) {
      notify('error', 'Asset ID is required', 'Enter a unique identifier (e.g. waste_plastic_bottle).');
      return;
    }

    setSaving(true);
    const payload: AssetManifestRow = {
      id: trimmedId,
      kind: draft.kind,
      animation_contract: draft.animation_contract,
      storage_path: draft.storage_path?.trim() ? draft.storage_path.trim() : null,
      public_url: draft.public_url?.trim() ? draft.public_url.trim() : null,
      scale_xyz: normalizeVec3(draft.scale_xyz, [1, 1, 1]),
      offset_xyz: normalizeVec3(draft.offset_xyz, [0, 0, 0]),
      rotation_xyz: normalizeVec3(draft.rotation_xyz, [0, 0, 0]),
      is_published: draft.is_published,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('asset_manifest')
      .upsert(payload, { onConflict: 'id' });

    setSaving(false);

    if (error) {
      notify('error', 'Failed to save asset', error.message);
      return;
    }

    notify('success', 'Asset manifest saved', trimmedId);
    await fetchAssets(trimmedId);
  };

  const handleDelete = async () => {
    if (!isAdmin || isNew || !selectedId) return;
    setDeleting(true);

    const { error } = await supabase
      .from('asset_manifest')
      .delete()
      .eq('id', selectedId);

    setDeleting(false);
    setConfirmDelete(false);

    if (error) {
      notify('error', 'Failed to delete asset', error.message);
      return;
    }

    notify('success', 'Asset deleted', selectedId);
    clearStagedFile();
    await fetchAssets(null);
  };

  // Priority for viewport: staged local blob URL > persisted public_url
  const activePreviewUrl = stagedBlobUrl ?? (draft.public_url?.trim() || null);
  const activePreviewFileName = stagedFile?.name ?? draft.storage_path ?? null;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
      {/* Left Column: Asset List & Filters */}
      <aside className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/70">
        <div className="border-b border-slate-800 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-100">Asset Manifest</h2>
              <p className="text-xs text-slate-400 tabular-nums">
                {filteredAssets.length} of {assets.length} entries
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void fetchAssets(selectedId)}
                disabled={loading}
                title="Refresh asset manifest"
                className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleNewAsset}
                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Asset</span>
              </button>
            </div>
          </div>

          {/* Search */}
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search id or storage path…"
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-1.5 pr-3 pl-8 text-xs text-slate-100 placeholder-slate-500 focus:border-amber-500/60 focus:outline-none"
            />
          </div>

          {/* Filters */}
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as KindFilter)}
              aria-label="Filter by asset kind"
              className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
            >
              <option value="all">Kind: All</option>
              <option value="procedural">Procedural</option>
              <option value="glb">GLB</option>
            </select>

            <select
              value={contractFilter}
              onChange={(e) => setContractFilter(e.target.value as ContractFilter)}
              aria-label="Filter by animation contract"
              className="rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
            >
              <option value="all">Anim: All</option>
              <option value="rigid-instanced">rigid-instanced</option>
              <option value="hero-mixer">hero-mixer</option>
            </select>
          </div>
        </div>

        {/* Asset List */}
        <div className="max-h-[340px] flex-1 space-y-1 overflow-y-auto p-2 xl:max-h-[780px]">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
              <span>Loading manifest…</span>
            </div>
          ) : filteredAssets.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-800 px-4 py-8 text-center text-xs text-slate-500">
              No assets match the current filter.
            </div>
          ) : (
            filteredAssets.map((item) => {
              const isSelected = !isNew && selectedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectAsset(item)}
                  className={`w-full rounded-lg border px-3 py-2.5 text-left transition ${
                    isSelected
                      ? 'border-amber-500/60 bg-amber-500/10 text-slate-100'
                      : 'border-transparent bg-slate-950/50 text-slate-300 hover:border-slate-800 hover:bg-slate-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono text-xs font-medium">{item.id}</span>
                    <span
                      title={item.is_published ? 'Published' : 'Draft'}
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        item.is_published ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        item.kind === 'glb'
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {item.kind === 'glb' ? (
                        <Box className="h-2.5 w-2.5" />
                      ) : (
                        <Sparkles className="h-2.5 w-2.5" />
                      )}
                      {item.kind}
                    </span>
                    <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
                      {item.animation_contract}
                    </span>
                    {item.public_url && (
                      <Link2 className="ml-auto h-3 w-3 text-sky-400" aria-label="Has public URL" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Column: 3D Staging Viewport + Dropzone + Form Editor */}
      <section className="flex min-w-0 flex-col gap-4">
        {/* Top: 3D Viewport + Drag-and-Drop Staging Bar */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
          <ThreeGlbViewport
            modelUrl={activePreviewUrl}
            fileName={activePreviewFileName}
            assetKind={draft.kind}
            assetId={draft.id || 'new-asset'}
            scale={draft.scale_xyz}
            offset={draft.offset_xyz}
            rotation={draft.rotation_xyz}
          />

          {/* Drag-and-Drop Staging & Upload Bar */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed px-3.5 py-2.5 transition ${
              isDragging
                ? 'border-amber-400 bg-amber-500/10'
                : stagedFile
                  ? 'border-amber-500/50 bg-slate-950/90'
                  : 'border-slate-700 bg-slate-950/60 hover:border-slate-600'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_EXTENSIONS.join(',')}
              onChange={handleFileInputChange}
              className="hidden"
            />

            <div className="flex min-w-0 items-center gap-3">
              <div
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                  stagedFile
                    ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                    : 'border-slate-800 bg-slate-900 text-slate-400'
                }`}
              >
                <FileUp className="h-4 w-4" />
              </div>

              {stagedFile ? (
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-mono text-xs font-medium text-amber-200">
                      {stagedFile.name}
                    </span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 tabular-nums">
                      {formatBytes(stagedFile.size)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Live local preview active — tune scale/offset/rotation before uploading to{' '}
                    <code className="text-slate-300">{GAME_ASSETS_BUCKET}</code>.
                  </p>
                </div>
              ) : (
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-200">
                    Drop <span className="font-mono text-amber-300">.glb / .gltf / .png / .jpg / .webp / .ktx2</span> here to preview locally
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Instant local blob preview before uploading to Supabase Storage bucket{' '}
                    <code className="text-slate-300">{GAME_ASSETS_BUCKET}</code>.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
              >
                <FileUp className="h-3.5 w-3.5" />
                <span>{stagedFile ? 'Replace File' : 'Browse File'}</span>
              </button>

              {stagedFile && (
                <>
                  <button
                    type="button"
                    onClick={clearStagedFile}
                    disabled={uploading}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-300 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Clear</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleUploadStagedFile()}
                    disabled={!isAdmin || uploading}
                    title={!isAdmin ? 'Admin access required to upload' : undefined}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {uploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="h-3.5 w-3.5" />
                    )}
                    <span>{uploading ? 'Uploading…' : `Upload to ${GAME_ASSETS_BUCKET}`}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Bottom: Asset Form Editor */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-100">
                  {isNew ? 'Create New Asset Manifest Entry' : 'Edit Asset Manifest Entry'}
                </h3>
                {!isAdmin && (
                  <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-medium text-slate-400">
                    Read-Only
                  </span>
                )}
              </div>
              {draft.updated_at && !isNew && (
                <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                  Last updated: {new Date(draft.updated_at).toLocaleString()}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isNew && selectedId && (
                confirmDelete ? (
                  <div className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-950/60 px-2 py-1">
                    <span className="text-xs text-rose-200">Delete?</span>
                    <button
                      type="button"
                      onClick={() => void handleDelete()}
                      disabled={!isAdmin || deleting}
                      className="rounded bg-rose-500 px-2 py-0.5 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:opacity-50"
                    >
                      {deleting ? 'Deleting…' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      disabled={deleting}
                      className="rounded px-2 py-0.5 text-xs text-slate-300 transition hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    disabled={!isAdmin}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:border-rose-500/50 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={!isAdmin || saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{saving ? 'Saving…' : 'Save Asset'}</span>
              </button>
            </div>
          </div>

          {/* Identity & Metadata Grid */}
          <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                Asset ID
              </span>
              <input
                type="text"
                value={draft.id}
                onChange={(e) => setDraft((prev) => ({ ...prev, id: e.target.value }))}
                readOnly={!isNew}
                placeholder="e.g. waste_pet_bottle"
                className={`rounded-lg border px-3 py-2 font-mono text-xs focus:outline-none ${
                  isNew
                    ? 'border-slate-700 bg-slate-950 text-slate-100 focus:border-amber-500/70'
                    : 'cursor-not-allowed border-slate-800 bg-slate-950/60 text-slate-400'
                }`}
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                Kind
              </span>
              <select
                value={draft.kind}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, kind: e.target.value as AssetKind }))
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-amber-500/70 focus:outline-none"
              >
                <option value="procedural">procedural</option>
                <option value="glb">glb</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                Animation Contract
              </span>
              <select
                value={draft.animation_contract}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    animation_contract: e.target.value as AnimationContract,
                  }))
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-amber-500/70 focus:outline-none"
              >
                <option value="rigid-instanced">rigid-instanced</option>
                <option value="hero-mixer">hero-mixer</option>
              </select>
            </label>

            <div className="flex flex-col justify-end">
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({ ...prev, is_published: !prev.is_published }))
                }
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition ${
                  draft.is_published
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-slate-700 bg-slate-950 text-slate-400 hover:border-slate-600'
                }`}
              >
                <span>Published</span>
                <span
                  className={`inline-flex h-4 w-8 items-center rounded-full p-0.5 transition ${
                    draft.is_published ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`h-3 w-3 rounded-full bg-white transition-transform ${
                      draft.is_published ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>

          {/* Storage Path & Public URL */}
          <div className="mt-3.5 grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                Storage Path ({GAME_ASSETS_BUCKET})
              </span>
              <input
                type="text"
                value={draft.storage_path ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, storage_path: e.target.value || null }))
                }
                placeholder="models/waste_pet_bottle/bottle.glb"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
              />
            </label>

            <div className="flex flex-col gap-1">
              <span className="text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                Public URL
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="url"
                  value={draft.public_url ?? ''}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, public_url: e.target.value || null }))
                  }
                  placeholder="https://…/storage/v1/object/public/game-assets/…"
                  className="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder-slate-600 focus:border-amber-500/70 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleCopyPublicUrl()}
                  disabled={!draft.public_url}
                  title="Copy public URL"
                  className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white disabled:opacity-40"
                >
                  {copiedUrl ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <a
                  href={draft.public_url || undefined}
                  target="_blank"
                  rel="noreferrer"
                  aria-disabled={!draft.public_url}
                  title="Open public URL in new tab"
                  className={`inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-950 p-2 text-slate-300 transition ${
                    draft.public_url
                      ? 'hover:border-slate-600 hover:bg-slate-800 hover:text-white'
                      : 'pointer-events-none opacity-40'
                  }`}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Transform Calibration Section */}
          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div>
                <h4 className="text-xs font-semibold tracking-wide text-slate-200 uppercase">
                  Live 3D Transform Calibration
                </h4>
                <p className="text-[11px] text-slate-400">
                  Changes apply directly to the viewport transform group without reloading GLB geometry.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUniformScale((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    uniformScale
                      ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {uniformScale ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                  <span>Uniform Scale</span>
                </button>
                <button
                  type="button"
                  onClick={handleResetTransform}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-slate-600 hover:bg-slate-800 hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset Transform</span>
                </button>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Scale XYZ */}
              <div className="space-y-2.5 rounded-lg border border-slate-800/80 bg-slate-900/50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">Scale (scale_xyz)</span>
                  <span className="text-[10px] text-slate-400">factor</span>
                </div>
                {([0, 1, 2] as const).map((idx) => (
                  <div key={`scale-${idx}`} className="flex items-center gap-2">
                    <span className={`w-4 font-mono text-xs font-bold ${AXIS_COLORS[idx]}`}>
                      {AXIS_LABELS[idx]}
                    </span>
                    <input
                      type="range"
                      min={0.05}
                      max={5}
                      step={0.01}
                      value={Math.min(Math.max(draft.scale_xyz[idx], 0.05), 5)}
                      onChange={(e) => updateScaleAxis(idx, parseFloat(e.target.value))}
                      className="h-1.5 flex-1 cursor-pointer accent-amber-500"
                    />
                    <input
                      type="number"
                      step={0.05}
                      value={draft.scale_xyz[idx]}
                      onChange={(e) => updateScaleAxis(idx, parseFloat(e.target.value))}
                      className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right font-mono text-xs text-slate-100 tabular-nums focus:border-amber-500/70 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              {/* Offset XYZ */}
              <div className="space-y-2.5 rounded-lg border border-slate-800/80 bg-slate-900/50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">Offset (offset_xyz)</span>
                  <span className="text-[10px] text-slate-400">meters</span>
                </div>
                {([0, 1, 2] as const).map((idx) => (
                  <div key={`offset-${idx}`} className="flex items-center gap-2">
                    <span className={`w-4 font-mono text-xs font-bold ${AXIS_COLORS[idx]}`}>
                      {AXIS_LABELS[idx]}
                    </span>
                    <input
                      type="range"
                      min={-5}
                      max={5}
                      step={0.05}
                      value={Math.min(Math.max(draft.offset_xyz[idx], -5), 5)}
                      onChange={(e) => updateOffsetAxis(idx, parseFloat(e.target.value))}
                      className="h-1.5 flex-1 cursor-pointer accent-amber-500"
                    />
                    <input
                      type="number"
                      step={0.05}
                      value={draft.offset_xyz[idx]}
                      onChange={(e) => updateOffsetAxis(idx, parseFloat(e.target.value))}
                      className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right font-mono text-xs text-slate-100 tabular-nums focus:border-amber-500/70 focus:outline-none"
                    />
                  </div>
                ))}
              </div>

              {/* Rotation XYZ (radians with degrees helper) */}
              <div className="space-y-2.5 rounded-lg border border-slate-800/80 bg-slate-900/50 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    Rotation (rotation_xyz)
                  </span>
                  <span className="text-[10px] text-slate-400">rad · deg helper</span>
                </div>
                {([0, 1, 2] as const).map((idx) => {
                  const rad = draft.rotation_xyz[idx];
                  const deg = rad * RAD_TO_DEG;
                  return (
                    <div key={`rot-${idx}`} className="flex items-center gap-2">
                      <span className={`w-4 font-mono text-xs font-bold ${AXIS_COLORS[idx]}`}>
                        {AXIS_LABELS[idx]}
                      </span>
                      <input
                        type="range"
                        min={-Math.PI}
                        max={Math.PI}
                        step={0.01}
                        value={Math.min(Math.max(rad, -Math.PI), Math.PI)}
                        onChange={(e) => updateRotationAxis(idx, parseFloat(e.target.value))}
                        className="h-1.5 flex-1 cursor-pointer accent-amber-500"
                      />
                      <input
                        type="number"
                        step={0.05}
                        value={Number(rad.toFixed(4))}
                        onChange={(e) => updateRotationAxis(idx, parseFloat(e.target.value))}
                        className="w-18 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-right font-mono text-xs text-slate-100 tabular-nums focus:border-amber-500/70 focus:outline-none"
                      />
                      <span className="w-12 text-right font-mono text-[11px] text-amber-300/90 tabular-nums">
                        {deg.toFixed(0)}°
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
