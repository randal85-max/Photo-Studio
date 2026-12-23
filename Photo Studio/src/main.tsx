import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

// Test builds only (vite build --mode test): lets the automated tests inspect pixels.
if (import.meta.env.MODE === 'test') {
  Promise.all([import('./engine/Engine'), import('./store/editorStore')]).then(([e, s]) => Object.assign(window, { ps: { engine: e.engine, store: s.useEditor } }));
}
