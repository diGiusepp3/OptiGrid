import { createRoot } from 'react-dom/client';
import './index.css';

const root = createRoot(document.getElementById('root')!);
const pathname = window.location.pathname;
const bookingMatch = pathname.match(/^\/boeken\/([^/]+)\/?$/);

if ('serviceWorker' in navigator && import.meta.env.PROD && !/^\/demo(?:\/|$)/.test(pathname) && !bookingMatch) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

if (/^\/demo(?:\/|$)/.test(pathname)) {
  // Keep the presentation bundle separate from operational APIs and views.
  void import('./demo/DemoApp').then(({ DemoApp }) => root.render(<DemoApp />));
} else if (bookingMatch) {
  let token = bookingMatch[1];
  try {
    token = decodeURIComponent(token);
  } catch { /* Keep the raw path token for the existing invalid-token screen. */ }
  void import('./components/CustomerBookingPage').then(({ CustomerBookingPage }) => root.render(<CustomerBookingPage token={token} />));
} else {
  void import('./App.tsx').then(({ default: App }) => root.render(<App />));
}
