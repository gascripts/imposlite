import React from 'react';
import ReactDOM from 'react-dom/client';
import AppLite from './AppLite.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import './index.css';

// Register Service Worker for Offline Mode
if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <AppLite />
    </ErrorBoundary>
  </React.StrictMode>
);
