import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// No StrictMode: it double-invokes effects in dev, which here means opening a
// second real microphone + WebSocket connection against the server's
// single-active-call state -- causing a spurious "already connected" rejection.
// StrictMode's double-invoke is dev-only and has no effect on production builds.
createRoot(document.getElementById('root')!).render(<App />);
