import { CalorieSnapshot, WorkoutSession } from '../types/domain';

export const AI_COACH_DAILY_CAP = 25;

/**
 * Builds a compact summary of recommendation, calories, and recent workouts for the AI Coach prompt.
 */
export function buildCoachContextSummary(input: {
  recommendation?: { recommendedSplitTag: string; reason: string };
  calories: CalorieSnapshot | null;
  recentSessions: WorkoutSession[];
}): string {
  const parts: string[] = [];

  if (input.recommendation) {
    parts.push(
      `Recommended split: ${input.recommendation.recommendedSplitTag}. Reason: ${input.recommendation.reason}`
    );
  }

  if (input.calories) {
    const intakePart =
      input.calories.intakeCalories !== undefined
        ? `, intake=${input.calories.intakeCalories} kcal`
        : '';
    parts.push(
      `Today's calories (${input.calories.source}): active=${input.calories.activeCalories} kcal, resting=${input.calories.restingCalories} kcal${intakePart}.`
    );
  } else {
    parts.push('Today\'s calories: unavailable.');
  }

  if (input.recentSessions.length > 0) {
    const latest = input.recentSessions[0];
    parts.push(
      `Recent sessions: ${input.recentSessions.length} logged. Latest muscles: ${latest.primaryMuscles.join(', ') || 'general'}.`
    );
  } else {
    parts.push('Recent sessions: none logged yet.');
  }

  return parts.join(' ');
}

/**
 * Sends a message to the cost-capped AI Fitness Coach after enforcing Online Pro, network, and daily cap checks.
 */
export async function sendCoachMessage(input: {
  message: string;
  isOnline: boolean;
  hasPro: boolean;
  dailyCount: number;
  contextSummary: string;
  callApi: (payload: {
    message: string;
    contextSummary: string;
  }) => Promise<string>;
}): Promise<{
  reply: string;
  incremented: boolean;
  reason?: 'not_pro' | 'offline' | 'daily_cap' | 'ok';
}> {
  if (!input.hasPro) {
    return {
      reply:
        'AI Fitness Coach requires the one-time Online Pro upgrade. Unlock Online Pro in Settings to access AI coaching and cloud sync.',
      incremented: false,
      reason: 'not_pro',
    };
  }

  if (!input.isOnline) {
    return {
      reply:
        'You are currently offline. Connect to the internet to ask the AI Fitness Coach—your local workout logging continues to work offline.',
      incremented: false,
      reason: 'offline',
    };
  }

  if (input.dailyCount >= AI_COACH_DAILY_CAP) {
    return {
      reply: `Daily limit of ${AI_COACH_DAILY_CAP} AI Coach messages reached. Your quota resets tomorrow.`,
      incremented: false,
      reason: 'daily_cap',
    };
  }

  const reply = await input.callApi({
    message: input.message,
    contextSummary: input.contextSummary,
  });

  return {
    reply,
    incremented: true,
    reason: 'ok',
  };
}
