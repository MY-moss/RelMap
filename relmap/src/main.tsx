import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import App from './App.tsx'
import ErrorBoundary from './components/common/ErrorBoundary'
import './index.css'
import './i18n'
import { mayStartReporter } from './shared/sentry-consent'

const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN || ''
const isDev = import.meta.env.DEV

void mayStartReporter(SENTRY_DSN, () => window.electronAPI.app.getConfig()).then(async enabled => {
  if (!enabled) return
  const Sentry = await import('@sentry/electron/renderer')
  Sentry.init({
    environment: isDev ? 'development' : 'production',
    tracesSampleRate: isDev ? 1.0 : 0.2,
  })
}).catch(() => { /* Diagnostic startup must not prevent the application from loading. */ })

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </QueryClientProvider>
  </React.StrictMode>,
)


