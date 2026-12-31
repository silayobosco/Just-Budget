import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, View, ActivityIndicator, TouchableOpacity } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BudgetProvider, useBudget } from './src/context/BudgetContext';
import { AuthProvider } from './src/context/AuthContext';
import { Header } from './src/components/Header';
import { BottomTabs, TabType } from './src/components/BottomTabs';
import { BudgetCycleModal } from './src/components/BudgetCycleModal';
import { OnboardingModal } from './src/components/OnboardingModal';
import { AppLockOverlay } from './src/components/AppLockOverlay';
import { AiAssistantModal } from './src/components/AiAssistantModal';
import { HomeScreen } from './src/screens/HomeScreen';
import { CalendarScreen } from './src/screens/HistoryScreen';
import { WalletsScreen } from './src/screens/WalletsScreen';
import { AnalyticsScreen } from './src/screens/AnalyticsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { lightTheme, darkTheme, M3Elevation } from './src/theme';

const MainApp: React.FC = () => {
  const {
    settings,
    isLoading,
    isCycleModalOpen,
    closeCycleModal,
    setSelectedCalendarDate,
    setSelectedCalendarCycle,
    getLastCalendarJumpAt,
  } = useBudget();
  const theme = settings.theme_mode === 'dark' ? darkTheme : lightTheme;

  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const [aiModalVisible, setAiModalVisible] = useState(false);
  const prevTabRef = useRef<TabType>('home');
  const leftHistoryAtRef = useRef<number | null>(null);

  // Reset History tab focus to today when returning after 30+ seconds on other pages (excluding explicit date jumps)
  useEffect(() => {
    const prev = prevTabRef.current;
    if (prev === 'calendar' && currentTab !== 'calendar') {
      leftHistoryAtRef.current = Date.now();
    } else if (currentTab === 'calendar' && prev !== 'calendar') {
      const leftAt = leftHistoryAtRef.current;
      const lastJumpAt = getLastCalendarJumpAt();
      if (leftAt !== null && Date.now() - leftAt >= 30_000 && lastJumpAt < leftAt) {
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        setSelectedCalendarDate(todayStr);
        setSelectedCalendarCycle(null);
      }
    }
    prevTabRef.current = currentTab;
  }, [currentTab, getLastCalendarJumpAt, setSelectedCalendarDate, setSelectedCalendarCycle]);

  if (isLoading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.surface }]} edges={['top', 'left', 'right']}>
      <StatusBar style={settings.theme_mode === 'dark' ? 'light' : 'dark'} />

      {/* Header */}
      <Header currentTab={currentTab} onNavigateTab={setCurrentTab} />

      {/* Main Tab Screen Content */}
      <View style={[styles.content, { backgroundColor: theme.background }]}>
        {currentTab === 'home' && (
          <HomeScreen onNavigateTab={setCurrentTab} onOpenAi={() => setAiModalVisible(true)} />
        )}
        {currentTab === 'calendar' && (
          <CalendarScreen onNavigateTab={setCurrentTab} onOpenAi={() => setAiModalVisible(true)} />
        )}
        {currentTab === 'wallets' && <WalletsScreen />}
        {currentTab === 'analytics' && (
          <AnalyticsScreen onNavigateTab={setCurrentTab} onOpenAi={() => setAiModalVisible(true)} />
        )}
        {currentTab === 'settings' && <SettingsScreen />}

        {/* Floating AI Assistant FAB on tabs without a + FAB (Wallets & Settings) */}
        {(currentTab === 'wallets' || currentTab === 'settings') && (
          <TouchableOpacity
            style={[
              styles.floatingAiBtn,
              {
                backgroundColor: theme.primaryContainer,
                borderColor: theme.primary + '55',
              },
              M3Elevation.level3,
            ]}
            onPress={() => setAiModalVisible(true)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Open Just Budget AI Assistant"
          >
            <MaterialCommunityIcons name="shimmer" size={22} color={theme.onPrimaryContainer} />
          </TouchableOpacity>
        )}
      </View>

      {/* Bottom Navigation */}
      <BottomTabs currentTab={currentTab} onSelectTab={setCurrentTab} />

      {/* Global Just Budget AI Assistant Modal (shared across all tabs) */}
      <AiAssistantModal
        visible={aiModalVisible}
        theme={theme}
        onClose={() => setAiModalVisible(false)}
      />

      {/* Global Cycle & Budget Manager Modal */}
      <BudgetCycleModal
        visible={isCycleModalOpen}
        theme={theme}
        onClose={closeCycleModal}
      />

      {/* Onboarding Currency & Setup Modal */}
      <OnboardingModal />

      {/* Security App Lock Screen */}
      <AppLockOverlay />
    </SafeAreaView>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <BudgetProvider>
        <AuthProvider>
          <MainApp />
        </AuthProvider>
      </BudgetProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  floatingAiBtn: {
    position: 'absolute',
    right: 18,
    bottom: 18,
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 99,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
