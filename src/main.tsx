import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { CustomerBookingPage } from './components/CustomerBookingPage';
import { DemoApp } from './demo/DemoApp';
import './index.css';

const bookingMatch = window.location.pathname.match(/^\/boeken\/([^/]+)\/?$/);
let page = <App />;
if (bookingMatch) {
  try {
    page = <CustomerBookingPage token={decodeURIComponent(bookingMatch[1])} />;
  } catch {
    page = <CustomerBookingPage token={bookingMatch[1]} />;
  }
} else if (/^\/demo(?:\/|$)/.test(window.location.pathname)) {
  // The demonstration uses synthetic, browser-local state only. It deliberately
  // bypasses the operational app shell and does not initialize production APIs.
  page = <DemoApp />;
}

createRoot(document.getElementById('root')!).render(page);
