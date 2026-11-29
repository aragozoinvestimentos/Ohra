import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
// 29/11/2026 (check-up): React e Supabase num arquivo próprio — quase nunca mudam,
// então depois de cada atualização do app o navegador baixa só o código do app.
const vendor = (id) => {
  if (!id.includes('node_modules')) return undefined
  if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react'
  if (id.includes('node_modules/@supabase/')) return 'supabase'
  return undefined
}

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: { output: { manualChunks: vendor } },
    rollupOptions: { output: { manualChunks: vendor } },
  },
})
