import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join, posix } from 'node:path'

export const site='https://developer.oen.tw'
export const assets=['llms.txt','llms-full.txt','openapi/payment-api.json']
const operations=['checkout','checkout-subscription','checkout-schedule','checkout-token',
  'token-transactions','token-subscriptions','refund','cancel-subscription',
  'get-transaction','list-transactions','list-order-transactions','get-subscription',
  'list-subscriptions','change-card-checkout']
const codes=['R0002','R0003','T0011','T0012','C026','I0001','I0002','I0003','A0002']
const purposes=['charge','token','schedule_subscription','refund','subscription_cancelled',
  'subscription_retry','invoice_issued','invoice_voided','subscription_card_changed']
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
export function read(dir,file) {
  let resolved=dir
  for(const part of file.split('/')) {
    assert(part && part!=='.' && part!=='..' && !part.includes('\\'),'檔案路徑不正確')
    resolved=join(resolved,part)
    assert(!lstatSync(resolved).isSymbolicLink(), '不可使用符號連結')
  }
  assert(lstatSync(resolved).isFile(),'只接受一般檔案')
  return readFileSync(resolved,'utf8')
}
function requires(text,words,where){
  for (const word of words) assert(text.includes(word),where+' 缺少 '+word)
}
export function verifySnapshot(dir) {
  const docs=join(dir,'docs')
  const meta=JSON.parse(read(dir,'snapshot.json'))
  const manifest=JSON.parse(read(docs,'manifest.json'))
  const raw=read(dir,'payment-api.json')
  const api=JSON.parse(raw)
  const items=Object.values(api.paths).flatMap(path=>Object.values(path))
  assert.equal(items.length,14,'預期 14 個公開操作，請審查差異')
  assert.deepEqual(items.map(op=>op.operationId).sort(),[...operations].sort())
  for (const op of items) {
    const page=read(docs,'api/'+op.operationId+'.md')
    const keyed=op.parameters?.some(p=>p.in==='header' && p.name==='Idempotency-Key')??false
    assert.equal(keyed,operations.slice(0,8).includes(op.operationId),op.operationId)
    if(keyed) requires(page,['Idempotency-Key','I0001','I0002'],op.operationId)
    for(const status of keyed?[200,409,422]:[200]) {
      const r=op.responses[status]
      assert(r?.content?.['application/json']?.schema || r?.$ref,op.operationId+' 缺少 '+status+' schema')
    }
  }
  requires(raw,[...codes,'strictPaymentMethods','requestId','invoice'], 'OpenAPI')
  requires(read(docs,'api/error-codes.md'),codes,'錯誤碼')
  requires(read(docs,'api/objects/webhook.md'),purposes.map(p=>'`'+p+'`'),'通知')
  requires(read(docs,'developers/webhooks.md'),['OenPay-Signature','OenPay-Event-Id','OenPay-Delivery-Attempt'],'通知驗證')
  requires(read(docs,'developers/authentication.md'),['7 天','A0002'],'token')
  assert.equal(meta.apiVersion,api.info.version)
  assert.equal(sha(raw),meta.publicFiles['openapi/payment-api.json'],'OpenAPI 摘要不符')
  for(const name of assets) assert.match(meta.publicFiles[name],/^[0-9a-f]{64}$/)
  assert.equal(manifest.siteUrl,site)
  assert(manifest.linksRewritten)
  assert.match(manifest.sourceCommit,/^[0-9a-f]{7,40}$/)
  assert.equal(meta.sourceCommit,manifest.sourceCommit)
  const names=manifest.pages.map(p=>p.path).sort()
  assert.equal(new Set(names).size,39,'文件數量變更時請逐頁確認')
  assert.deepEqual(readdirSync(docs,{recursive:true}).filter(n=>n.endsWith('.md')&&n!=='INDEX.md').map(n=>n.replaceAll('\\','/')).sort(),names)
  assert.deepEqual(Object.keys(meta.pages).sort(),names)
  const index=read(docs,'INDEX.md')
  const rows=index.split('\n').filter(row=>row.startsWith('| ') && row.includes('.md |')).map(row=>row.split('|').at(-3).trim())
  assert.deepEqual(rows.sort(),names,'索引與 manifest 不符')
  for(const file of manifest.pages) {
    assert.match(file.path,/^(api|developers|products|start)\/[a-z0-9/-]+\.md$/)
    const text=read(docs,file.path)
    assert.equal(file.bytes,Buffer.byteLength(text),file.path)
    assert.equal(sha(text),meta.pages[file.path],file.path)
    for(const [,href] of text.matchAll(/\]\(([^)\s]+)\)/g)){
      if(/^(https?:|mailto:|#)/i.test(href)) continue
      const target=decodeURIComponent(href.split(/[?#]/)[0])
      assert(names.includes(posix.join(posix.dirname(file.path),target))&&!target.startsWith('/'),file.path+' 連結失效 '+target)
    }
  }
  return meta
}

export function checkRubrics(root) {
  const rules=read(root,'SKILL.md')
  requires(rules,['firstPeriodDiscount','firstPeriodAmount','首期 269 元','第二期起 299 元','逐期核對'],'首期優惠與補查')
  const {evals}=JSON.parse(read(root,'evals/evals.json'))
  const triggers=JSON.parse(read(root,'evals/trigger_eval.json'))
  assert(evals.length>=29 && new Set(evals.map(e=>e.id)).size===evals.length)
  for(const e of evals) assert(e.prompt && e.expected_output && e.expectations?.length, '評測缺欄位 '+e.id)
  const rubric=evals.map(e=>[e.expected_output,...e.expectations].join(' ')).join('\n')
  const stale=/重新產生後舊的立刻失效|舊的會立刻失效|\*\*付款通知沒有簽章|\*\*沒有 Idempotency-Key|the payment api has no idempotency-key|states that notifications are unsigned|does not invent signature or hmac|test card numbers must be requested/i
  assert.doesNotMatch(rules+'\n'+read(root,'README.md')+'\n'+rubric,stale)
  for (const body of [rules,rubric]) requires(body,[...codes,'OenPay-Signature','Idempotency-Key','strictPaymentMethods','requestId'],'手寫規則與評測')
  for(const expected of [true,false])assert(triggers.filter(q=>q.query&&q.should_trigger===expected).length>=12)
}
export async function verifySite(meta, get=fetch) {
  const differences=await Promise.all(assets.map(async file=>{
    const response=await get(site+'/'+file,{redirect:'error',signal:AbortSignal.timeout(20000)})
    if(!response.ok)throw new Error(file+' HTTP '+response.status)
    return sha(new Uint8Array(await response.arrayBuffer()))===meta.publicFiles[file]?null:file
  }))
  const changed=differences.filter(Boolean)
  if(changed.length)throw new Error('線上文件與本版不一致，請比對來源和上線順序。'+changed.join('、'))
}
