# Future Optimizations & Enhancements Checklist

This document tracks the prioritized **Feature** and **UI/UX** optimizations for **Gym Companion** beyond the Phase 1 MVP (`feat/gym-companion-mvp`).

---

## 1. Feature Optimizations

- [ ] **Last-Session Pre-fill & Auto-Progression**
  - **Target Files:** `src/services/workoutLogger.ts`, `app/workout/[id].tsx`, `src/engine/recommendationEngine.ts`
  - **Details:** Query the most recent `workout_sets` row per `exerciseId` from SQLite to display `Last: 80 kg × 8` and pre-fill weight/reps steppers. Auto-suggest `+2.5 kg` or `+1 rep` when `intensityMode === 'surplus_overload'`, and hold weight on `moderate_deficit`.

- [ ] **1-Tap "Swap Exercise" Mid-Workout**
  - **Target Files:** `app/workout/[id].tsx`, `src/context/AppContext.tsx`
  - **Details:** Add a **Swap** action on the active exercise card that filters `SEED_EXERCISES` by the same `primaryMuscle` so lifters can switch around occupied gym equipment without restarting the session.

- [ ] **Persist Daily AI Cap & Active Session Plans in SQLite**
  - **Target Files:** `src/db/schema.ts`, `src/context/AppContext.tsx`
  - **Details:** Move `coachDailyCount` (keyed by `YYYY-MM-DD`) and active/draft `sessionPlansRef` from in-memory React state into SQLite so cold restarts or deep links to `/workout/[id]` never lose state or reset the 25/day fair-use cap.

- [ ] **Real Connectivity Detection & Auto-Sync**
  - **Target Files:** `app/coach.tsx`, `app/settings.tsx`, `src/context/AppContext.tsx`, `src/services/cloudSync.ts`
  - **Details:** Replace `navigator.onLine` with `@react-native-community/netinfo` for accurate offline/online detection on Android and iOS, and automatically trigger `syncPendingSessions()` when connectivity returns for Online Pro users.

- [ ] **Barbell Plate Calculator**
  - **Target Files:** `app/workout/[id].tsx`
  - **Details:** Show an inline plate breakdown under the weight stepper (e.g., `100 kg → 2×20 + 2×20 per side` on a 20 kg bar) so lifters don't need to leave the app for gym math.

---

## 2. UI / UX Optimizations

- [ ] **Focused Active-Exercise View in Live Workout**
  - **Target Files:** `app/workout/[id].tsx`
  - **Details:** Replace the long vertical list of all exercises with a compact horizontal exercise pill strip at the top (showing completed checkmarks) and dedicate the main viewport to **one active exercise** at a time—keeping weight/reps steppers and **Complete Set** permanently in the thumb zone.

- [ ] **Rest Timer Progress Bar & Haptic Feedback**
  - **Target Files:** `src/hooks/useRestTimer.ts`, `app/workout/[id].tsx`
  - **Details:** Add a thin `#D4FF33` progress bar across the top of the sticky bottom `restBar` to visualize remaining rest at a glance, and trigger `expo-haptics` (`impactAsync` on set completion, `notificationAsync` when rest reaches `0`).

- [ ] **Tap-to-Type Weight/Reps & Keep Screen Awake**
  - **Target Files:** `app/workout/[id].tsx`
  - **Details:** Keep the 48pt `+` / `-` steppers for fine adjustments while allowing users to tap the weight/reps number directly to type large jumps (e.g., `20 kg → 100 kg`). Enable `expo-keep-awake` during active workouts so the screen never dims or locks mid-set.

- [ ] **1-Tap Calorie Quick-Chips on Home**
  - **Target Files:** `app/index.tsx`
  - **Details:** Add quick-select calorie context chips (`Deficit`, `Maintenance`, `Surplus`) and a compact `Intake vs. Burn` bar directly on the Home calorie card for 1-tap updates without opening the full modal.

- [ ] **Persistent Sync & Mode Status Pill in Header**
  - **Target Files:** `app/_layout.tsx`, `src/context/AppContext.tsx`
  - **Details:** Display a subtle, persistent status badge (`Offline • Local` / `Online Pro • N Pending` / `Synced`) in the header so users always know their workouts are safely saved locally and see when cloud sync is queued.
