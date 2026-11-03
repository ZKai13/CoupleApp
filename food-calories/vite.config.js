import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// --host:手机和电脑连同一个 Wi-Fi 时,手机也能打开电脑上的开发版
export default defineConfig({
  plugins: [react()],
  server: { host: true },
})
