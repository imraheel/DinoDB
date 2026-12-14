import React from 'react';
import ReactDOM from 'react-dom/client';
import AppShell from './layout/AppShell';
import { AppProvider } from './context/AppState';
import ErrorBoundary from './components/app/ErrorBoundary';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
