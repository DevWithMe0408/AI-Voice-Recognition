# AGENTS.md — Mobile App (`apps/mobile`, iPadOS & Web Companion)

This app is the **React Native + Expo SDK** frontend for **LectureSync AI**, targeting **iPadOS (Apple Silicon M-series)** with a Web dev companion mode on Windows. Always follow the root [../../AGENTS.md](../../AGENTS.md) in addition to these mobile-specific rules.

---

## 1. Expo Version & Documentation Policy

Expo ships breaking changes every SDK release. Before writing code against Expo, React Native, or native module APIs:

1. Check the pinned `expo` version in [package.json](./package.json) (currently **`~58.1.4`**, React Native `0.88.x`, React `19.3.x`).
2. Consult the matching versioned docs (`https://docs.expo.dev/versions/v58.0.0/`) or `https://docs.expo.dev/llms.txt` rather than relying on outdated memory.

---

## 2. Commands (Windows-Safe, `npm` Only)

- **ALWAYS** use `npx expo install <package>` (on Windows PowerShell: `npx.cmd expo install <package>`) instead of raw `npm install <package>` for Expo/React Native modules so versions match SDK 58.
- Do **NOT** use `bun`, `yarn`, or `pnpm`.

```powershell
# Typecheck (includes packages/shared-schemas)
Set-Location apps/mobile; .\node_modules\.bin\tsc.cmd --noEmit

# Start Metro for iPad Custom Dev Client (Wi-Fi Fast Refresh)
npm.cmd --prefix apps/mobile run start:dev

# Start Web companion on Windows for fast UI iteration
npm.cmd --prefix apps/mobile run web
```

---

## 3. Directory & Routing Rules (Strict)

- **Expo Router routes live in `apps/mobile/app/`** (NOT `src/app/`). Every file in `app/` is a route; `_layout.tsx` defines navigators.
- Keep all non-route code under `apps/mobile/src/`:
  - `src/audio/` — Background `.m4a` recording, interruption handling, Tap-to-Seek playback
  - `src/asr/` — Silero VAD + `whisper.rn` CoreML wrapper & on-demand model downloader
  - `src/db/` — `expo-sqlite` + Drizzle ORM schema, migrations, FTS5, `sync_queue`
  - `src/merge/` — Client-side Diff Review highlight & NFC normalization helpers
  - `src/components/` — Reusable UI (`FlashList` Spotify Lyrics, InlineTokenEditor, BookmarkBar)
  - `src/services/` — FastAPI client, Supabase auth, Resumable R2 uploader
- Import shared domain & API types from `packages/shared-schemas/src` instead of duplicating interfaces.

---

## 4. Native Build & iPadOS Hardware Rules

- **Continuous Native Generation (CNG):** `ios/` and `android/` are gitignored and generated during prebuild. NEVER create or hand-edit native project files; configure native permissions and plugins strictly in [app.config.ts](./app.config.ts) (do NOT re-create `app.json`).
- **Required iPadOS Capabilities in `app.config.ts`:**
  - `ios.supportsTablet: true`
  - `ios.infoPlist.UIBackgroundModes: ["audio"]`
  - `ios.infoPlist.UIRequiresFullScreen: false` (required for Split View / Slide Over / Stage Manager)
  - `ios.infoPlist.NSMicrophoneUsageDescription`
- **Custom Dev Client Build:** Because `whisper.rn`, `expo-sqlite`, and background audio require native code, Expo Go is NOT supported. Trigger [ios-dev-client-build.yml](../../.github/workflows/ios-dev-client-build.yml) on GitHub Actions (`macos-15`) only when native dependencies/plugins change, then install the unsigned `.ipa` via SideStore.
- **Performance & Model Packaging:**
  - ALWAYS use `@shopify/flash-list` (`FlashList`) for transcript rendering (must sustain 60/120fps up to 20,000 tokens). Never render full transcripts inside a plain `ScrollView`.
  - NEVER bundle Whisper GGML (`.bin`) or CoreML (`.mlmodelc`) model weights inside the `.ipa`. Always download them on demand into app storage via `expo-file-system`.
- **Zero Client Secrets:** Only `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, and `EXPO_PUBLIC_API_BASE_URL` are permitted in `apps/mobile`.
