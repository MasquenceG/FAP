import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// En local, le serveur Vite relaie vers l'API tout ce qui lui appartient.
const proxy = { '/api': { target: process.env.API_PROXY_TARGET ?? 'http://localhost:8000' } }

// Donnés par le workflow de déploiement : le sous-dossier du site, et son adresse complète pour l'aperçu Messenger.
const base = `${process.env.BASE_PATH ?? ''}/`
process.env.VITE_PUBLIC_URL ??= base

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        // Relatif au service worker généré, qui est dans le même dossier.
        importScripts: ['push-sw.js'],
      },
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'logo.svg', 'icons/*.png'],
      manifest: {
        name: 'FAP',
        short_name: 'FAP',
        description: "L'outil d'organisation de la FAP",
        lang: 'fr',
        display: 'standalone',
        start_url: base,
        scope: base,
        background_color: '#1c1220',
        theme_color: '#1c1220',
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
