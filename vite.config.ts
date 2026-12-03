import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: { chunkSizeWarningLimit: 1200 },
  // Allow access through Tailscale (tailscale serve → https://<machine>.<tailnet>.ts.net)
  server: { allowedHosts: ['.ts.net'] },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Memorep',
        short_name: 'Memorep',
        description: 'Drill your chess opening repertoire from your Lichess studies',
        lang: 'en',
        theme_color: '#262421',
        background_color: '#161512',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        navigateFallbackDenylist: [/^\/__/],
      },
    }),
  ],
});
