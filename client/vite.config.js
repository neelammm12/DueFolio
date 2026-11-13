import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    // Emit fonts as files. The server's Content-Security-Policy blocks data: fonts.
    assetsInlineLimit: filePath => /\.woff2?$/i.test(filePath) ? false : undefined,
  },
  server: {
    host: 'localhost',
    port: 5174,
    strictPort: true,
    proxy: { '/api': 'http://localhost:5173' },
  },
})
