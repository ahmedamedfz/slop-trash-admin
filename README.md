# Bantar Gebang Trash Tycoon — Developer Control Studio (`slop-trash-admin`)

Standalone Developer Control Panel & Tuning Studio for the Three.js game **Bantar Gebang Trash Tycoon** ([`slop-trash-maxxing`](https://github.com/ahmedamedfz/slop-trash-maxxing)).

## Modules

1. **Waste Catalog & 11-Tag Manager** — Full CRUD for `waste_tags` and `waste_items` (group A–E filters, bilingual ID/EN encyclopedia copy, live tag chips, economy & spawn weights, and structured `recipes[]` editor).
2. **Upgrade Route & Warung P3K Healing Editor** — Full CRUD for `upgrade_routes` across `bag`, `tool`, `machine`, and `healing` (Warung Kopi & P3K), with level cost arrays, prerequisites, and dual-mode structured/JSON `stats` editor.
3. **World & Physics Tuning Studio + Snapshots** — Synced sliders for all 21 `world_tuning.config` parameters (truck inflow, fatigue/injury caps, Terjeblos QTE, Verlet & Spatial Grid) plus 5-table **Publish Snapshot** and confirmed **1-click Restore** via `config_versions`.
4. **Asset Manager & 3D Previewer** — Manage `asset_manifest`, upload `.glb`/`.gltf`/`.webp`/`.png`/`.jpg`/`.ktx2` files to Supabase Storage (`game-assets`), and live-preview `.glb` models in a Three.js viewport (`OrbitControls`, 1.7m human scale silhouette, live `scale_xyz`/`offset_xyz`/`rotation_xyz` sliders).

## Auth & Password Management

- Email/password sign-in, sign-up, **Forgot Password** email recovery (`PASSWORD_RECOVERY` screen), and in-app **Change Password** modal (`supabase.auth.updateUser`).
- Invokes `supabase.rpc('claim_first_admin')` after sign-in for `admin_users` RLS access.

## Local Development

```bash
cp .env.example .env.local
pnpm install
pnpm dev
```

## Production Build & Verification

```bash
pnpm lint
pnpm build
```
