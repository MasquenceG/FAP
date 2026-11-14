import { defineConfig, minimal2023Preset } from '@vite-pwa/assets-generator/config'

// Le fond par défaut des icônes « maskable » et Apple est blanc : sur l'écran d'accueil, ça fait un cadre blanc
// autour du logo. On remplit avec l'aubergine du thème, et le logo reste dans la zone sûre d'Android.
const background = '#1c1220'

export default defineConfig({
  preset: {
    ...minimal2023Preset,
    maskable: { sizes: [512], padding: 0.15, resizeOptions: { background } },
    apple: { sizes: [180], padding: 0, resizeOptions: { background } },
  },
  images: ['public/logo.svg'],
})
