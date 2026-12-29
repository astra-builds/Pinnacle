import { StrictMode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import Landing from './landing/Landing.tsx';
import './styles/base.css';
import './styles/app.css';

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

/** `#/...` is the app; anything else is the landing page. */
function Root() {
  const inApp = useSyncExternalStore(subscribe, () => window.location.hash.startsWith('#/'));
  return inApp ? <App /> : <Landing />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
