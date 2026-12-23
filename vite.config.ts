import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

/** Runs the Vercel functions in api/ inside the dev server, with settings from .env.local. */
function devApi(env: Record<string, string>): Plugin {
  return {
    name: 'dev-api',
    apply: 'serve',
    configureServer(server) {
      for (const key of ['ANTHROPIC_API_KEY', 'APP_PASSCODE', 'CLAUDE_MODEL', 'DATABASE_URL', 'GEMINI_API_KEY']) if (env[key]) process.env[key] ??= env[key]
      const handle = async (req: IncomingMessage, res: ServerResponse) => {
        const name = /^\/(login|grade|learn|backup|transcribe|roleplay|situation)(?:\?|$)/.exec(req.url ?? '')?.[1]
        const handler = name && (await server.ssrLoadModule(`/api/${name}.ts`))[req.method ?? 'GET']
        if (!handler) { res.statusCode = 404; res.end(); return }
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk)
        const headers = new Headers(Object.entries(req.headers).map(([k, v]): [string, string] => [k, String(v)]))
        const response: Response = await handler(new Request(`http://${req.headers.host}/api${req.url}`, {
          method: req.method, headers, ...(chunks.length && { body: Buffer.concat(chunks) }),
        }))
        res.writeHead(response.status, Object.fromEntries(response.headers))
        res.end(await response.text())
      }
      server.middlewares.use('/api', (req, res, next) => { handle(req, res).catch(next) })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    devApi(loadEnv(mode, process.cwd(), '')),
    VitePWA({
      disable: mode === 'android',
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: '/',
        name: 'Japanese Flashcards',
        short_name: 'Flashcards',
        description:
          'Practise saying everyday Japanese out loud, with feedback and spaced review.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        // Long-press the home-screen icon.
        shortcuts: [{ name: "I couldn't say it", short_name: 'Note', url: '/?note', icons: [{ src: 'pwa-192.png', sizes: '192x192' }] }],
        background_color: '#191c27',
        theme_color: '#191c27',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'pwa-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/index.html',
        // No runtime caching on purpose. Precaching covers the app shell, so
        // practice opens offline from the on-device collection. Calls to /api
        // match no route here, so they always hit the network.
        runtimeCaching: [],
      },
      // The service worker is intentionally off in dev: it adds nothing to the
      // edit/reload loop and its caching makes changes look stale. Verify PWA
      // behaviour against a production build (`npm run preview`).
      devOptions: {
        enabled: false,
      },
    }),
  ],
}))
