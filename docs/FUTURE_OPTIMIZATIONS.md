# Future Optimizations & Enhancements Checklist

This document tracks the prioritized **Feature** and **UI/UX** optimizations for **Gym Companion** beyond the Phase 1 MVP (`feat/gym-companion-mvp`).

All 10 items below have been implemented and verified on `feat/gym-companion-mvp`.

---

## 1. Feature Optimizations

- [x] **Last-Session Pre-fill & Auto-Progression**
  - **Target Files:** `src/services/workoutLogger.ts`, `app/workout/[id].tsx`, `src/engine/progressionHelper.ts`
  - **Details:** Query the most recent `workout_sets` row per `exerciseId` from SQLite (`getLastSetByExercise`) to display `Last: ...` and pre-fill weight/reps steppers. Suggest `+2.5 kg` on `surplus_overload`, `+1 rep` on `standard`, and hold weight on `moderate_deficit` via `suggestNextTarget`.

- [x] **1-Tap "Swap Exercise" Mid-Workout**
  - **Target Files:** `app/workout/[id].tsx`, `src/context/AppContext.tsx`
  - **Details:** Added a **Swap** button on the active exercise card that opens a modal filtered to `allExercises` by the same `primaryMuscle` and persists the replacement via `swapSessionExercise`.

- [x] **Persist Daily AI Cap & Active Session Plans in SQLite**
  - **Target Files:** `src/db/schema.ts`, `src/services/workoutLogger.ts`, `src/context/AppContext.tsx`
  - **Details:** Added `coach_usage` (keyed by `YYYY-MM-DD`) and `session_plans` SQLite tables so cold restarts or deep links to `/workout/[id]` preserve state and enforce the 25/day fair-use cap.

- [x] **Real Connectivity Detection & Auto-Sync**
  - **Target Files:** `src/services/networkStatus.ts`, `app/coach.tsx`, `app/settings.tsx`, `src/context/AppContext.tsx`
  - **Details:** Replaced `navigator.onLine` with `@react-native-community/netinfo` (`useNetworkOnline` / `fetchIsOnline`) and auto-triggered `syncPendingSessions()` when connectivity returns for Online Pro users.

- [x] **Barbell Plate Calculator**
  - **Target Files:** `src/engine/progressionHelper.ts`, `app/workout/[id].tsx`
  - **Details:** Added `calculateBarbellPlates(weight)` to show an inline per-side plate breakdown under the weight stepper for compound exercises.

---

## 2. UI / UX Optimizations

- [x] **Focused Active-Exercise View in Live Workout**
  - **Target Files:** `app/workout/[id].tsx`
  - **Details:** Added a compact horizontal exercise pill strip at the top (showing completed checkmarks) and dedicated the main viewport to one active exercise at a time in the thumb zone.

- [x] **Rest Timer Progress Bar & Haptic Feedback**
  - **Target Files:** `src/hooks/useRestTimer.ts`, `app/workout/[id].tsx`
  - **Details:** Added a `#D4FF33` progress bar across the top of the sticky bottom `restBar` and `expo-haptics` feedback (`triggerHaptic('set_complete')` and `triggerHaptic('rest_done')`).

- [x] **Tap-to-Type Weight/Reps & Keep Screen Awake**
  - **Target Files:** `app/workout/[id].tsx`
  - **Details:** Added tap-to-type numeric inputs alongside the 48pt `+` / `-` steppers for fast weight/rep jumps, and enabled `expo-keep-awake` during active workouts.

- [x] **1-Tap Calorie Quick-Chips on Home**
  - **Target Files:** `app/index.tsx`
  - **Details:** Added `Deficit`, `Maintenance`, and `Surplus` 1-tap quick-chips and an `Intake vs. Burn` progress bar directly on the Home calorie card.

- [x] **Persistent Sync & Mode Status Pill in Header**
  - **Target Files:** `app/_layout.tsx`, `src/context/AppContext.tsx`
  - **Details:** Added `HeaderStatusPill` (`Offline • Local` / `Online Pro • N Pending` / `Online Pro • Synced` / `Online • Local`) across the Stack header.
