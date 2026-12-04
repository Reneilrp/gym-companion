export const SCHEMA_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS user_profile (
    id TEXT PRIMARY KEY,
    goal TEXT NOT NULL CHECK (goal IN ('cut', 'maintain', 'bulk')),
    experience TEXT NOT NULL CHECK (experience IN ('beginner', 'intermediate', 'advanced')),
    preferred_split TEXT NOT NULL CHECK (preferred_split IN ('PPL', 'Upper/Lower', 'Full Body', 'Custom')),
    daily_calorie_target INTEGER NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS calorie_snapshots (
    date TEXT PRIMARY KEY,
    active_calories INTEGER NOT NULL,
    resting_calories INTEGER NOT NULL,
    intake_calories INTEGER,
    source TEXT NOT NULL CHECK (source IN ('health_connect', 'healthkit', 'manual')),
    synced_at INTEGER NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS exercises (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    primary_muscle TEXT NOT NULL CHECK (primary_muscle IN ('chest', 'back', 'shoulders', 'legs', 'arms', 'core')),
    secondary_muscles TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('compound', 'isolation', 'cardio')),
    default_rest_sec INTEGER NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS workout_sessions (
    id TEXT PRIMARY KEY,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    mode TEXT NOT NULL CHECK (mode IN ('recommended', 'user_custom')),
    primary_muscles TEXT NOT NULL,
    calorie_context TEXT,
    notes TEXT,
    sync_status TEXT NOT NULL CHECK (sync_status IN ('local_only', 'pending_sync', 'synced'))
  );`,

  `CREATE TABLE IF NOT EXISTS workout_sets (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    set_number INTEGER NOT NULL,
    weight REAL NOT NULL,
    reps INTEGER NOT NULL,
    rpe REAL,
    rest_taken_sec INTEGER,
    completed_at INTEGER NOT NULL,
    FOREIGN KEY (session_id) REFERENCES workout_sessions(id),
    FOREIGN KEY (exercise_id) REFERENCES exercises(id)
  );`,

  `CREATE TABLE IF NOT EXISTS entitlements (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    online_pro_unlocked INTEGER NOT NULL DEFAULT 0,
    purchase_token TEXT,
    verified_at INTEGER
  );`,

  `CREATE TABLE IF NOT EXISTS coach_usage (
    date TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0
  );`,

  `CREATE TABLE IF NOT EXISTS session_plans (
    session_id TEXT PRIMARY KEY,
    exercise_ids_json TEXT NOT NULL,
    rest_adjustment_sec INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL
  );`,
];
