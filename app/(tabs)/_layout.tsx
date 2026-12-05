import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HeaderStatusPill } from '../../src/components/HeaderStatusPill';
import { colors } from '../../src/theme/tokens';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(8, insets.bottom);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.bgBase },
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '700' },
        headerShadowVisible: false,
        headerRight: () => <HeaderStatusPill />,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 58 + bottomInset,
          paddingTop: 6,
          paddingBottom: bottomInset,
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'IronPulse',
          tabBarLabel: 'Home',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              name="home"
              size={size}
              color={focused ? colors.accent : colors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="builder"
        options={{
          title: 'Custom Builder',
          tabBarLabel: 'Build',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              name="barbell"
              size={size}
              color={focused ? colors.accent : colors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="coach"
        options={{
          title: 'AI Coach',
          tabBarLabel: 'Coach',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              name="chatbubble-ellipses"
              size={size}
              color={focused ? colors.accent : colors.textSecondary}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings & Pro',
          tabBarLabel: 'Settings',
          tabBarIcon: ({ focused, size }) => (
            <Ionicons
              name="settings-outline"
              size={size}
              color={focused ? colors.accent : colors.textSecondary}
            />
          ),
        }}
      />
    </Tabs>
  );
}
