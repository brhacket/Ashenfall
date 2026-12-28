import { defineConfig } from 'vite';

// Demo-only server: serves the pop-up book demo as the homepage on port 5174.
// The real game server keeps running on 5173 (npm run dev). Safe to delete.
export default defineConfig({
  root: 'popbook',
  publicDir: '../public', /* R32: /audio/* comes from repo public/audio (burn loop etc.) */
  server: {
    host: '0.0.0.0',
    port: 5174,
    strictPort: true,
    allowedHosts: true,
    headers: { 'Cache-Control': 'no-cache' }, /* Round21: stop 1-year immutable JS caching in the preview tab */
    fs: { allow: ['/home/user/Ashenfall'] },
  },
});
