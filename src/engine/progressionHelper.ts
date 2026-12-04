import { IntensityMode } from './recommendationEngine';

export interface BarbellPlateBreakdown {
  perSide: number[];
  remainderKg: number;
  label: string;
}

export interface NextTargetSuggestion {
  suggestedWeight: number;
  suggestedReps: number;
  hint: string;
}

const STANDARD_PLATES_KG = [20, 15, 10, 5, 2.5, 1.25] as const;

/**
 * Computes a greedy per-side barbell plate breakdown for a target total weight
 * using standard metric plates [20, 15, 10, 5, 2.5, 1.25] kg.
 */
export function calculateBarbellPlates(
  targetWeightKg: number,
  barWeightKg = 20
): BarbellPlateBreakdown {
  if (targetWeightKg <= barWeightKg) {
    return {
      perSide: [],
      remainderKg: 0,
      label: `Bar only (${barWeightKg} kg)`,
    };
  }

  let remainingPerSide = (targetWeightKg - barWeightKg) / 2;
  const perSide: number[] = [];

  for (const plate of STANDARD_PLATES_KG) {
    while (remainingPerSide + 1e-9 >= plate) {
      perSide.push(plate);
      remainingPerSide -= plate;
    }
  }

  const remainderKg = Math.max(0, Math.round(remainingPerSide * 2 * 1000) / 1000);
  const label =
    perSide.length > 0
      ? `Per side: ${perSide.join(' + ')} kg`
      : `Bar only (${barWeightKg} kg)`;

  return {
    perSide,
    remainderKg,
    label,
  };
}

/**
 * Suggests the next target weight and reps based on the previous set and
 * the current calorie-derived intensity mode.
 */
export function suggestNextTarget(
  lastSet: { weight: number; reps: number } | null,
  intensityMode: IntensityMode
): NextTargetSuggestion {
  if (lastSet === null) {
    return {
      suggestedWeight: 20,
      suggestedReps: 8,
      hint: 'Starter target',
    };
  }

  if (intensityMode === 'surplus_overload') {
    return {
      suggestedWeight: lastSet.weight + 2.5,
      suggestedReps: lastSet.reps,
      hint: 'Surplus: +2.5 kg vs last',
    };
  }

  if (intensityMode === 'moderate_deficit') {
    return {
      suggestedWeight: lastSet.weight,
      suggestedReps: lastSet.reps,
      hint: 'Deficit: match last set',
    };
  }

  return {
    suggestedWeight: lastSet.weight,
    suggestedReps: lastSet.reps + 1,
    hint: 'Standard: +1 rep vs last',
  };
}
