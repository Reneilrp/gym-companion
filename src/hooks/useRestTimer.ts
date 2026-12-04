import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { Exercise } from '../types/domain';

export interface RestTimerState {
  remainingSec: number;
  isRunning: boolean;
  progress: number;
  startRest: (seconds: number) => void;
  adjustRest: (deltaSec: number) => void;
  skipRest: () => void;
}

/**
 * Computes remaining whole seconds (rounded up) until `targetEndMs`,
 * returning 0 when `targetEndMs` is null or already elapsed.
 */
export function calculateRemainingSeconds(
  targetEndMs: number | null,
  nowMs: number
): number {
  if (targetEndMs === null) {
    return 0;
  }
  return Math.max(0, Math.ceil((targetEndMs - nowMs) / 1000));
}

/**
 * Returns the recommended rest duration in seconds for an exercise,
 * applying any calorie-derived adjustment and clamping to at least 15s.
 */
export function getRecommendedRestSeconds(
  exercise: Exercise,
  restAdjustmentSec = 0
): number {
  return Math.max(15, exercise.defaultRestSec + restAdjustmentSec);
}

export async function triggerHaptic(
  kind: 'set_complete' | 'rest_done'
): Promise<void> {
  try {
    const Haptics = await import('expo-haptics');
    if (kind === 'rest_done') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
  } catch {
    // Unavailable haptic runtime (e.g. Node/Jest or simulator) should not disrupt a workout.
  }
}

async function cancelRestNotification(
  notificationIdRef: { current: string | null }
): Promise<void> {
  const existingId = notificationIdRef.current;
  if (!existingId) {
    return;
  }
  notificationIdRef.current = null;

  try {
    const Notifications = await import('expo-notifications');
    await Notifications.cancelScheduledNotificationAsync(existingId);
  } catch {
    // Missing permissions or unavailable notification runtime should not disrupt a workout.
  }
}

async function scheduleRestNotification(
  notificationIdRef: { current: string | null },
  targetEndMs: number
): Promise<void> {
  await cancelRestNotification(notificationIdRef);

  if (targetEndMs <= Date.now()) {
    return;
  }

  try {
    const Notifications = await import('expo-notifications');
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Rest Complete',
        body: 'Time for your next set.',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: targetEndMs,
      },
    });
    notificationIdRef.current = id;
  } catch {
    // Missing permissions or unavailable notification runtime should not disrupt a workout.
  }
}

/**
 * Drift-free rest timer hook anchored to a wall-clock `targetEndMs` timestamp.
 * Re-syncs immediately when the app returns to foreground and lazily manages
 * a local `expo-notifications` alert.
 */
export function useRestTimer(): RestTimerState {
  const [targetEndMs, setTargetEndMs] = useState<number | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [totalDurationSec, setTotalDurationSec] = useState<number>(0);

  const targetEndMsRef = useRef<number | null>(null);
  const notificationIdRef = useRef<string | null>(null);

  const syncRemaining = useCallback(() => {
    const endMs = targetEndMsRef.current;
    if (endMs === null) {
      return;
    }

    const next = calculateRemainingSeconds(endMs, Date.now());
    setRemainingSec(next);

    if (next === 0) {
      targetEndMsRef.current = null;
      setTargetEndMs(null);
      setTotalDurationSec(0);
      notificationIdRef.current = null;
      void triggerHaptic('rest_done');
    }
  }, []);

  const skipRest = useCallback(() => {
    targetEndMsRef.current = null;
    setTargetEndMs(null);
    setRemainingSec(0);
    setTotalDurationSec(0);
    void cancelRestNotification(notificationIdRef);
  }, []);

  const startRest = useCallback(
    (seconds: number) => {
      if (seconds <= 0) {
        skipRest();
        return;
      }

      const now = Date.now();
      const endMs = now + seconds * 1000;
      const initialRemaining = calculateRemainingSeconds(endMs, now);
      targetEndMsRef.current = endMs;
      setTargetEndMs(endMs);
      setTotalDurationSec(initialRemaining);
      setRemainingSec(initialRemaining);
      void scheduleRestNotification(notificationIdRef, endMs);
    },
    [skipRest]
  );

  const adjustRest = useCallback(
    (deltaSec: number) => {
      const currentEndMs = targetEndMsRef.current;
      if (currentEndMs === null) {
        return;
      }

      const now = Date.now();
      const nextEndMs = currentEndMs + deltaSec * 1000;
      const nextRemaining = calculateRemainingSeconds(nextEndMs, now);

      if (nextRemaining <= 0) {
        skipRest();
        return;
      }

      targetEndMsRef.current = nextEndMs;
      setTargetEndMs(nextEndMs);
      setTotalDurationSec((prev) => Math.max(prev, nextRemaining));
      setRemainingSec(nextRemaining);
      void scheduleRestNotification(notificationIdRef, nextEndMs);
    },
    [skipRest]
  );

  useEffect(() => {
    if (targetEndMs === null) {
      return;
    }

    const intervalId = setInterval(syncRemaining, 500);
    return () => clearInterval(intervalId);
  }, [targetEndMs, syncRemaining]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (nextState === 'active') {
          syncRemaining();
        }
      }
    );

    return () => {
      subscription.remove();
    };
  }, [syncRemaining]);

  const progress =
    totalDurationSec > 0
      ? Math.min(1, Math.max(0, remainingSec / totalDurationSec))
      : 0;

  return {
    remainingSec,
    isRunning: targetEndMs !== null && remainingSec > 0,
    progress,
    startRest,
    adjustRest,
    skipRest,
  };
}
