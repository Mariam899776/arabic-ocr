import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { installNetworkGuard } from './ocr/netguard.js';

installNetworkGuard();

// السيرفس وركر هو اللي بيخلي الصفحة تفتح بدون نت بعد أول زيارة.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // لو التسجيل فشل التطبيق بيفضل شغال، بس محتاج نت في كل مرة.
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
