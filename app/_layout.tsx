import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import 'react-native-reanimated';

import { AppProvider, useAppContext } from '../src/context/AppContext';
import { colors, radii, spacing, typography } from '../src/theme/tokens';

export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  anchor: 'index',
};

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const GYM_DARK_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: colors.bgBase,
    card: colors.bgBase,
    text: colors.textPrimary,
    border: colors.border,
    primary: colors.accent,
  },
};

export default function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return null;
  }

  return <RootLayoutNav />;
}

function HeaderStatusPill() {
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

function RootLayoutNav() {
  return (
    <AppProvider>
      <ThemeProvider value={GYM_DARK_THEME}>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.bgBase },
            headerTintColor: colors.textPrimary,
            headerTitleStyle: { fontWeight: '700' },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.bgBase },
            headerRight: () => <HeaderStatusPill />,
          }}
        >
          <Stack.Screen
            name="index"
            options={{ title: 'Gym Companion' }}
          />
          <Stack.Screen
            name="builder"
            options={{ title: 'Custom Workout Builder' }}
          />
          <Stack.Screen
            name="workout/[id]"
            options={{ title: 'Live Workout' }}
          />
          <Stack.Screen
            name="coach"
            options={{ title: 'AI Fitness Coach' }}
          />
          <Stack.Screen
            name="settings"
            options={{ title: 'Settings & Pro' }}
          />
        </Stack>
      </ThemeProvider>
    </AppProvider>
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
  },
  statusPillText: {
    color: colors.textPrimary,
    ...typography.caption,
    fontWeight: '600',
  },
});
