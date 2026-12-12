import { resolve } from 'node:path'

/** @type {import('next').NextConfig} */
export default {
  // 範例可離線執行，避免開發伺服器寫入 AGENTS.md 或查詢升級提醒。
  agentRules: false,
  experimental: { agentUpgrade: false, cpus: 2 },
  // 讓 Next.js 也能編譯上一層 src/ 的共用程式。
  turbopack: { root: resolve(import.meta.dirname, '..') },
}
