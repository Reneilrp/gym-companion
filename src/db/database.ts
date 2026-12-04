import { SQLiteExecutor } from '../types/domain';
import { SCHEMA_STATEMENTS } from './schema';
import { SEED_EXERCISES } from './seedExercises';

/**
 * Initializes the local SQLite database schema and seeds the default exercise library
 * idempotently when the exercises table is empty.
 */
export async function initDatabase(db: SQLiteExecutor): Promise<void> {
  for (const statement of SCHEMA_STATEMENTS) {
    await db.execAsync(statement);
  }

  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) as count FROM exercises'
  );

  if (row && row.count > 0) {
    return;
  }

  for (const exercise of SEED_EXERCISES) {
    await db.runAsync(
      `INSERT INTO exercises (id, name, primary_muscle, secondary_muscles, category, default_rest_sec)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        exercise.id,
        exercise.name,
        exercise.primaryMuscle,
        JSON.stringify(exercise.secondaryMuscles),
        exercise.category,
        exercise.defaultRestSec,
      ]
    );
  }
}
