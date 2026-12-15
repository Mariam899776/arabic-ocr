import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// الـ base لازم يطابق اسم المستودع عشان GitHub Pages يخدم الملفات من تحت مسار فرعي.
export default defineConfig({
  base: '/arabic-ocr/',
  plugins: [react()],
  build: {
    // البناء بيتكتب في docs/ عشان GitHub Pages يخدمه من الفرع نفسه.
    outDir: 'docs',
    emptyOutDir: true,
    target: 'es2022',
    assetsInlineLimit: 0,
  },
});
