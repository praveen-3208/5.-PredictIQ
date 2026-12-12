import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api/client';
import { Header } from './components/Header';
import { ErrorBanner } from './components/LoadingEmptyError';
import { Sidebar } from './components/Sidebar';
import { AlertsPage } from './pages/AlertsPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { DigitalFactoryPage } from './pages/DigitalFactoryPage';
import { MachinesPage } from './pages/MachinesPage';
import { OverviewPage } from './pages/OverviewPage';
import { SelfLearningPage } from './pages/SelfLearningPage';
import { SimulatorPage } from './pages/SimulatorPage';

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [selectedMachineId, setSelectedMachineId] = useState('industrial-motor');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [overviewData, setOverviewData] = useState(null);
  const [machines, setMachines] = useState([]);
  const [unackAlerts, setUnackAlerts] = useState(0);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [lastUpdated, setLastUpdated] = useState('');
  const [refreshSignal, setRefreshSignal] = useState(0);

  const fetchCoreState = useCallback(async (manual = false) => {
    try {
      if (manual) setIsRefreshing(true);
      setError('');
      const [ov, machineList, alertsRes] = await Promise.all([
        api.getOverview(),
        api.getMachines(),
        api.getAlerts({ limit: 10 }),
      ]);
      setOverviewData(ov);
      setMachines(machineList);
      setUnackAlerts(alertsRes.unacknowledged_count || 0);
      setLastUpdated(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      setRefreshSignal((s) => s + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchCoreState(false);
    const timer = setInterval(() => {
      fetchCoreState(false);
    }, 3500);
    return () => clearInterval(timer);
  }, [fetchCoreState]);

  const handleOpenMachine = (machineId) => {
    setSelectedMachineId(machineId);
    setActiveTab('machines');
  };

  const handleToggleSimulator = async () => {
    try {
      if (overviewData?.simulator_running) {
        await api.pauseSimulator();
      } else {
        await api.startSimulator();
      }
      await fetchCoreState(true);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-screen flex bg-[#060B16] text-slate-100 grid-backdrop">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        unackAlerts={unackAlerts}
        simulatorRunning={Boolean(overviewData?.simulator_running)}
        modelVersion={overviewData?.active_model_version || 'v1.0.0'}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          activeTab={activeTab}
          simulatorRunning={Boolean(overviewData?.simulator_running)}
          onToggleSimulator={handleToggleSimulator}
          onRefresh={() => fetchCoreState(true)}
          isRefreshing={isRefreshing}
          onOpenMobile={() => setMobileOpen(true)}
          lastUpdated={lastUpdated}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto space-y-6">
          {error && <ErrorBanner error={error} onRetry={() => fetchCoreState(true)} />}

          {activeTab === 'overview' && (
            <OverviewPage
              data={overviewData}
              loading={loading}
              onOpenMachine={handleOpenMachine}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'factory' && (
            <DigitalFactoryPage
              machines={machines}
              loading={loading}
              onOpenMachine={handleOpenMachine}
            />
          )}

          {activeTab === 'machines' && (
            <MachinesPage
              machines={machines}
              selectedMachineId={selectedMachineId}
              onSelectMachine={setSelectedMachineId}
              refreshSignal={refreshSignal}
            />
          )}

          {activeTab === 'simulator' && (
            <SimulatorPage
              onDataChanged={() => fetchCoreState(false)}
              refreshSignal={refreshSignal}
            />
          )}

          {activeTab === 'alerts' && (
            <AlertsPage
              onDataChanged={() => fetchCoreState(false)}
              refreshSignal={refreshSignal}
            />
          )}

          {activeTab === 'self-learning' && (
            <SelfLearningPage
              onDataChanged={() => fetchCoreState(false)}
              refreshSignal={refreshSignal}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsPage refreshSignal={refreshSignal} />
          )}
        </main>
      </div>
    </div>
  );
}
