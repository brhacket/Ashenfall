import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the production build works under any subpath (e.g. GitHub Pages /Ashenfall/)
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
});
