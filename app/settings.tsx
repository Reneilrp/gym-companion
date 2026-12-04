import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useAppContext } from '../src/context/AppContext';
import {
  colors,
  radii,
  spacing,
  touchTarget,
  typography,
} from '../src/theme/tokens';

export default function SettingsScreen() {
  const {
    entitlement,
    recentSessions,
    calories,
    upgradeToOnlinePro,
    syncWorkoutsToCloud,
    refreshData,
  } = useAppContext();

  const [isUpgrading, setIsUpgrading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [healthSensorEnabled, setHealthSensorEnabled] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const pendingCount = recentSessions.filter(
    (s) => s.syncStatus === 'pending_sync'
  ).length;

  const isOnline =
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true;

  const handleUpgrade = async () => {
    if (isUpgrading) {
      return;
    }
    setIsUpgrading(true);
    setStatusMessage(null);
    try {
      const next = await upgradeToOnlinePro();
      setStatusMessage(
        next.onlineProUnlocked
          ? 'Online Pro unlocked and cached locally.'
          : 'Purchase did not complete. Store billing may be unavailable in this environment.'
      );
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to complete upgrade.'
      );
    } finally {
      setIsUpgrading(false);
    }
  };

  const handleSync = async () => {
    if (isSyncing) {
      return;
    }
    setIsSyncing(true);
    setStatusMessage(null);
    try {
      const result = await syncWorkoutsToCloud(isOnline);
      if (result.syncedCount > 0) {
        setStatusMessage(
          `Synced ${result.syncedCount} workout session(s) to the cloud.`
        );
      } else if (result.skippedReason === 'not_pro') {
        setStatusMessage(
          'Cloud sync requires the one-time Online Pro upgrade.'
        );
      } else if (result.skippedReason === 'offline') {
        setStatusMessage(
          'You are offline. Pending workouts remain safely stored locally.'
        );
      } else {
        setStatusMessage('All workouts are already synced.');
      }
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Cloud sync failed.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleToggleHealthSensor = async (nextValue: boolean) => {
    setHealthSensorEnabled(nextValue);
    if (nextValue) {
      await refreshData();
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      {statusMessage ? (
        <View style={styles.statusNotice} accessibilityRole="alert">
          <Text style={styles.statusNoticeText}>{statusMessage}</Text>
        </View>
      ) : null}

      {/* Base Play Store Offline Card */}
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.sectionLabel}>BASE LICENSE</Text>
          <View style={styles.activeBadge}>
            <Text style={styles.activeBadgeText}>Active Forever</Text>
          </View>
        </View>
        <Text style={styles.cardTitle}>Base Play Store Offline</Text>
        <Text style={styles.cardBody}>
          Local SQLite workout logging, rest timer, manual calories, and the
          smart split engine work 100% offline with zero subscriptions.
        </Text>
      </View>

      {/* Online Pro Upgrade Card */}
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.sectionLabel}>OPTIONAL UPGRADE</Text>
          <View
            style={[
              styles.proBadge,
              entitlement.onlineProUnlocked
                ? styles.proBadgeUnlocked
                : styles.proBadgeLocked,
            ]}
          >
            <Text
              style={[
                styles.proBadgeText,
                entitlement.onlineProUnlocked
                  ? styles.proBadgeTextUnlocked
                  : styles.proBadgeTextLocked,
              ]}
            >
              {entitlement.onlineProUnlocked ? 'Unlocked' : 'Not Unlocked'}
            </Text>
          </View>
        </View>
        <Text style={styles.cardTitle}>Online Pro</Text>
        <Text style={styles.cardBody}>
          One-time lifetime purchase for cloud workout backup and the
          cost-capped AI Fitness Coach (25 messages/day).
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            pressed && styles.pressed,
            (isUpgrading || entitlement.onlineProUnlocked) &&
              styles.disabledButton,
          ]}
          onPress={() => void handleUpgrade()}
          disabled={isUpgrading || entitlement.onlineProUnlocked}
          accessibilityRole="button"
          accessibilityLabel="Upgrade to Online Pro (One-Time Fee)"
        >
          {isUpgrading ? (
            <ActivityIndicator size="small" color={colors.accentText} />
          ) : (
            <Text style={styles.primaryButtonText}>
              {entitlement.onlineProUnlocked
                ? 'Online Pro Active'
                : 'Upgrade to Online Pro (One-Time Fee)'}
            </Text>
          )}
        </Pressable>
      </View>

      {/* Cloud Sync Card */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>CLOUD BACKUP</Text>
        <Text style={styles.cardTitle}>Workout Sync</Text>
        <Text style={styles.cardBody}>
          Pending sessions waiting for sync: {pendingCount}
        </Text>

        <Pressable
          style={({ pressed }) => [
            styles.secondaryButton,
            pressed && styles.pressed,
            isSyncing && styles.disabledButton,
          ]}
          onPress={() => void handleSync()}
          disabled={isSyncing}
          accessibilityRole="button"
          accessibilityLabel="Sync Pending Workouts"
        >
          {isSyncing ? (
            <ActivityIndicator size="small" color={colors.textPrimary} />
          ) : (
            <Text style={styles.secondaryButtonText}>
              Sync Pending Workouts
            </Text>
          )}
        </Pressable>
      </View>

      {/* Health Sensor Sync Card */}
      <View style={styles.card}>
        <View style={styles.toggleRow}>
          <View style={styles.toggleInfo}>
            <Text style={styles.sectionLabel}>HEALTH SENSORS</Text>
            <Text style={styles.cardTitle}>Health Sensor Sync</Text>
            <Text style={styles.cardBody}>
              Status:{' '}
              {healthSensorEnabled
                ? `Enabled (${calories?.source ?? 'manual'})`
                : 'Manual fallback only'}
            </Text>
          </View>
          <Switch
            value={healthSensorEnabled}
            onValueChange={(val) => void handleToggleHealthSensor(val)}
            trackColor={{ false: colors.border, true: colors.accent }}
            thumbColor={colors.textPrimary}
            accessibilityLabel="Toggle Health Sensor Sync"
          />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgBase,
  },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  statusNotice: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
  },
  statusNoticeText: {
    ...typography.body,
    color: colors.textPrimary,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionLabel: {
    ...typography.badge,
    color: colors.textSecondary,
  },
  activeBadge: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.success,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  activeBadgeText: {
    ...typography.caption,
    color: colors.success,
  },
  proBadge: {
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderWidth: 1,
  },
  proBadgeUnlocked: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.accent,
  },
  proBadgeLocked: {
    backgroundColor: colors.warningSurface,
    borderColor: colors.warningBorder,
  },
  proBadgeText: {
    ...typography.caption,
  },
  proBadgeTextUnlocked: {
    color: colors.accent,
  },
  proBadgeTextLocked: {
    color: colors.warning,
  },
  cardTitle: {
    ...typography.title,
    color: colors.textPrimary,
  },
  cardBody: {
    ...typography.body,
    color: colors.textSecondary,
  },
  primaryButton: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.accent,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
  primaryButtonText: {
    ...typography.subtitle,
    color: colors.accentText,
  },
  secondaryButton: {
    minHeight: touchTarget.minHeight,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.xs,
  },
  secondaryButtonText: {
    ...typography.subtitle,
    color: colors.textPrimary,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  toggleInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  pressed: {
    opacity: 0.85,
  },
  disabledButton: {
    opacity: 0.65,
  },
});
