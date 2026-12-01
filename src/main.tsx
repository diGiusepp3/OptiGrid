import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { CustomerBookingPage } from './components/CustomerBookingPage';
import './index.css';

const bookingMatch = window.location.pathname.match(/^\/boeken\/([^/]+)\/?$/);
let page = <App />;
if (bookingMatch) {
  try {
    page = <CustomerBookingPage token={decodeURIComponent(bookingMatch[1])} />;
  } catch {
    page = <CustomerBookingPage token={bookingMatch[1]} />;
  }
}

createRoot(document.getElementById('root')!).render(page);
