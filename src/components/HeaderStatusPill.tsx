import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppContext } from '../context/AppContext';
import { colors, radii, spacing, typography } from '../theme/tokens';

export function HeaderStatusPill() {
  const { isOnline, entitlement, pendingSyncCount } = useAppContext();

  let statusLabel = 'Online • Local';
  if (!isOnline) {
    statusLabel = 'Offline • Local';
  } else if (entitlement.onlineProUnlocked && pendingSyncCount > 0) {
    statusLabel = `Online Pro • ${pendingSyncCount} Pending`;
  } else if (entitlement.onlineProUnlocked) {
    statusLabel = 'Online Pro • Synced';
  }

  return (
    <View
      style={styles.statusPill}
      accessible
      accessibilityRole="text"
      accessibilityLabel={`Connection and sync status: ${statusLabel}`}
    >
      <Text style={styles.statusPillText}>{statusLabel}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  statusPill: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginRight: spacing.md,
  },
  statusPillText: {
    color: colors.textPrimary,
    ...typography.caption,
    fontWeight: '600',
  },
});
