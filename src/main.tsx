import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AppErrorBoundary } from './components/AppErrorBoundary.tsx';
import { installTransientFirestoreErrorHandlers } from './lib/firestoreResilience.ts';
import './index.css';

installTransientFirestoreErrorHandlers();

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);
