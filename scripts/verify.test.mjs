import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, rmSync, cpSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifySnapshot, verifySite, checkRubrics } from './contract.mjs'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const refs=join(root,'references')
const read=f=>readFileSync(join(refs,f),'utf8')
test('驗證文件、OpenAPI 與評分標準',()=>{
  verifySnapshot(refs)
  checkRubrics(root)
})
test('文件中途改動、刪除端點、遺漏重送回應時驗證失敗', t=>{
  const dir=mkdtempSync(join(tmpdir(),'oen-snapshot-'))
  t.after(()=>rmSync(dir,{recursive:true}))
  cpSync(refs,dir,{recursive:true})
  const file=join(dir,'docs/api/checkout.md')
  writeFileSync(file,read('docs/api/checkout.md').replace('merchantId','merchantXX'))
  assert.throws(()=>verifySnapshot(dir),/checkout.md/)
  writeFileSync(file,read('docs/api/checkout.md'))
  const api=JSON.parse(read('payment-api.json'))
  delete api.paths['/checkout'].post.responses[422]
  writeFileSync(join(dir,'payment-api.json'), JSON.stringify(api))
  assert.throws(()=>verifySnapshot(dir),/422/)
  delete api.paths['/checkout']
  writeFileSync(join(dir,'payment-api.json'), JSON.stringify(api))
  assert.throws(()=>verifySnapshot(dir),/14/)
})
test('線上差異只讀取指定的公開文件，偵測摘要不同',async()=>{
  const snapshot=JSON.parse(read('snapshot.json'))
  const seen=[]
  await assert.rejects(verifySite(snapshot,async url=>{
    assert.equal(new URL(url).origin,'https://developer.oen.tw')
    seen.push(new URL(url).pathname)
    return new Response('不同的文件')
  }),/llms.txt/)
  assert.deepEqual(seen.sort(),['/llms-full.txt','/llms.txt','/openapi/payment-api.json'])
})
