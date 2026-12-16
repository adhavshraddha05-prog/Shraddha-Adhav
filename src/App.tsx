import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AppProvider, useApp } from './context/AppContext.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { FinancialLabView } from './components/FinancialLabView.tsx';
import { IdeaAnalyzerView } from './components/IdeaAnalyzerView.tsx';
import { InterviewSimulatorView } from './components/InterviewSimulatorView.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { MlModelLabView } from './components/MlModelLabView.tsx';
import { PitchDeckStudioView } from './components/PitchDeckStudioView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { ProjectsHistoryView } from './components/ProjectsHistoryView.tsx';
import { WorkspaceLayout } from './components/WorkspaceLayout.tsx';

const AppRouter: React.FC = () => {
  const { route, user, authLoading } = useApp();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#060918]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-400 animate-pulse" />
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Initializing PitchPilot AI...
          </div>
        </div>
      </div>
    );
  }

  if (route === 'landing') {
    return <LandingPage />;
  }

  if (!user || route === 'auth') {
    return <AuthScreen />;
  }

  const renderWorkspacePage = () => {
    switch (route) {
      case 'dashboard':
        return <DashboardView />;
      case 'analyzer':
        return <IdeaAnalyzerView />;
      case 'financial':
        return <FinancialLabView />;
      case 'interview':
        return <InterviewSimulatorView />;
      case 'pitchdeck':
        return <PitchDeckStudioView />;
      case 'mllab':
        return <MlModelLabView />;
      case 'projects':
        return <ProjectsHistoryView />;
      case 'profile':
        return <ProfileView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <WorkspaceLayout>
      <AnimatePresence mode="wait">
        <motion.div
          key={route}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.16 }}
        >
          {renderWorkspacePage()}
        </motion.div>
      </AnimatePresence>
    </WorkspaceLayout>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppRouter />
    </AppProvider>
  );
}
