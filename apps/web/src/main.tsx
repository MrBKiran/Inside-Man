// First, before any schema is built.
import './lib/noEval.js';
import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/big-shoulders';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
