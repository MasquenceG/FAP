import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// En local, le serveur Vite relaie vers l'API tout ce qui lui appartient.
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:8080'
// `xfwd` transmet l'hôte d'origine : l'API s'en sert pour fabriquer les liens de partage.
const proxy = {
  '/api': { target: apiTarget, xfwd: true },
  // Expression régulière : `/s` tout court attraperait aussi `/sondages` et `/src`.
  '^/s/': { target: apiTarget, xfwd: true },
}

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        importScripts: ['/push-sw.js'],
        // Ces chemins appartiennent à l'API : le service worker ne doit pas y répondre avec l'appli.
        navigateFallbackDenylist: [/^\/api\//, /^\/s\//],
      },
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'logo.svg', 'icons/*.png'],
      manifest: {
        name: 'FAP',
        short_name: 'FAP',
        description: "L'outil d'organisation de la FAP",
        lang: 'fr',
        display: 'standalone',
        start_url: '/',
        background_color: '#0e0f13',
        theme_color: '#0e0f13',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  server: {
    host: true,
    port: 5173,
    // Le dépôt est monté dans le conteneur depuis Windows : les événements de fichiers ne passent pas.
    watch: { usePolling: true },
    proxy,
  },
  // `npm run preview` sert le build de production : c'est là que le service worker tourne.
  preview: {
    host: true,
    port: 5173,
    proxy,
  },
})
