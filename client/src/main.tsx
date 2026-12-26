import { createRoot } from 'react-dom/client';
import './fonts.css';
import './frames.css';
import './style.css';
import { lazy, Suspense } from 'react';
import App from './App';

const q = new URLSearchParams(location.search);
const Og = import.meta.env.DEV ? lazy(() => import('./og')) : null;
const Demo = import.meta.env.DEV ? lazy(() => import('./demo')) : null;
const view = Og && (q.has('og') || q.has('icon')) ? <Og icon={q.has('icon')} /> : Demo && q.has('demo') ? <Demo /> : <App />;
createRoot(document.getElementById('root')!).render(<Suspense>{view}</Suspense>);
