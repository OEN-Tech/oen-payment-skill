#!/usr/bin/env node
// @ts-check
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const checks = {
  merchantApproved: '確認正式商家、交易網站、API 與所用付款方式已核准',
  fixedEgress: '從實際後端核對固定出口、CRM 綁定狀態與查詢結果',
  credentials: '測試與正式憑證分離，只在伺服器使用，記錄輪替與緊急撤銷方法',
  verifiedDelivery: '確認 HTTPS 通知、原文驗簽、時間戳及密鑰輪替',
  durableInbox: '確認先可靠保存再回覆，重啟、重送及亂序不會重複履約',
  reconciledOrders: '回查交易核對訂單與金額，測試漏通知補查及對帳',
  safeRetries: '驗證同一操作沿用原 key，結果未明不另建訂單或改 key',
  refundPlan: '確認退款通路、權限、發票與異常時人工處理方式'
}

/** @param {string} file */
function readObject(file) {
  if (!existsSync(file)) return {}
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > 1_048_576) throw new Error()
  const obj = JSON.parse(readFileSync(file, 'utf8'))
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error()
  return obj
}
const json = process.argv.includes('--json')
try {
  const { positionals, values } = parseArgs({allowPositionals:true, options:{
    production:{type:'boolean'},json:{type:'boolean'},help:{type:'boolean'}
  }})
  if (values.help) {
    console.log('node scripts/doctor.mjs [專案目錄] [--production] [--json]')
    process.exit(0)
  }
  if (positionals.length>1) throw new Error()
  const dir = resolve(positionals[0] || '.')
  if (!lstatSync(dir).isDirectory()) throw new Error()
  const pkg=readObject(join(dir,'package.json'))
  const deps={...pkg.dependencies,...pkg.devDependencies}
  const frameworks = Object.entries({next:'Next.js',express:'Express',fastify:'Fastify',nuxt:'Nuxt',vite:'Vite'})
    .filter(([key])=>Object.hasOwn(deps,key)).map(([,label])=>label)
  const exposed = Object.keys(process.env).some(k=>/^(NEXT_PUBLIC_|VITE_|REACT_APP_|NUXT_PUBLIC_|PUBLIC_).*OEN.*(TOKEN|SECRET|PRIVATE_KEY)/i.test(k))
  const answers=values.production ? readObject(join(dir,'oen-launch.json')) : {}
  const missing=Object.keys(checks).filter(k=>answers[k]!==true)
  const issues=exposed?['偵測到前端公開前綴的應援敏感變數名稱，請移除並檢查是否須撤銷。']:[]
  const mode=values.production?'production-checklist':'offline'
  const ready=!!values.production && !issues.length && !missing.length
  const note='離線檢查只核對專案相依與人工確認項，未連線驗證金流或批准上線。'
  if (json) console.log(JSON.stringify({mode,frameworks,issues,ready,missing,checks,template:Object.fromEntries(Object.keys(checks).map(k=>[k,false])),note}))
  else {
    console.log(frameworks.length?frameworks.join(' / '):'未辨識到已知框架，請依專案結構確認伺服器入口。')
    if (!values.production) console.log('先執行離線測試。Next.js 使用原始 Request，Express 使用 express.raw()。')
    for (const issue of issues) console.error(issue)
    for (const [key,item] of Object.entries(checks)) console.log(missing.includes(key)?'□':'✓',key,item)
    console.log(note)
  }
  if (issues.length || (values.production && !ready)) process.exitCode=1
} catch {
  const error='請檢查目錄、參數及 JSON 檔案。只接受 1 MiB 以內的一般檔案。'
  if (json) console.log(JSON.stringify({ready:false,error}))
  else console.error(error)
  process.exitCode=2
}
