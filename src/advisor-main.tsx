import { createRoot } from 'react-dom/client';
import { AdvisorApp } from './components/AdvisorApp';
import './index.css';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/adviseur/sw.js').catch(() => undefined);
  });
}

createRoot(document.getElementById('root')!).render(<AdvisorApp />);
