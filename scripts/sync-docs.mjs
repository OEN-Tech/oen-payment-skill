#!/usr/bin/env node
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { assets, read, sha, site, verifySnapshot } from './contract.mjs'

const args=process.argv.slice(2)
if(args.length!==2) throw Error('用法為 scripts/sync-docs.sh <文件匯出目錄> <網站建置目錄>')
const [bundle,dist]=args.map(f=>resolve(f))
const root=fileURLToPath(new URL('../',import.meta.url))
const ref=join(root,'references')
const staging=mkdtempSync(join(root,'.sync-'))
const next=join(staging,'next')
const backup=join(staging,'previous')
const dest=join(next,'docs')
let restoring=false
try {
  const manifest=JSON.parse(read(bundle,'manifest.json'))
  assert.equal(manifest.siteUrl,site)
  manifest.pages=manifest.pages.filter(p=>!p.path.startsWith('ai/'))
  mkdirSync(next)
  const pages={}
  for(const {path} of manifest.pages) {
    assert.match(path,/^(api|developers|products|start)\/[a-z0-9/-]+\.md$/)
    const value=read(bundle,path)
    pages[path]=sha(value)
    mkdirSync(dirname(join(dest,path)),{recursive:true})
    writeFileSync(join(dest,path),value)
  }
  const index=read(bundle,'INDEX.md').split('\n').filter(line=>!/^\|\s*ai\s*\|/.test(line))
  writeFileSync(join(dest,'INDEX.md'),index.join('\n'))
  const json=data=>JSON.stringify(data,null,2)+'\n'
  writeFileSync(join(dest,'manifest.json'),json(manifest))
  const raw=read(dist,'openapi/payment-api.json')
  const publicFiles=Object.fromEntries(assets.map(f=>[f,sha(read(dist,f))]))
  const summary=read(dist,'llms.txt')
  assert(summary.includes('OenPay-Signature') && summary.includes('7 天'),'AI 摘要未更新')
  assert.doesNotMatch(summary,/舊的立即失效/)
  writeFileSync(join(next,'payment-api.json'),raw)
  writeFileSync(join(next,'snapshot.json'),json({
    sourceCommit:manifest.sourceCommit, apiVersion:JSON.parse(raw).info.version, publicFiles, pages
  }))
  verifySnapshot(next)
  // 保留其他手寫參考資料。任何步驟失敗都不拿半份快照覆蓋舊版。
  mkdirSync(backup)
  const swapped=[]
  try {
    for(const name of ['docs','payment-api.json','snapshot.json']){
      if(existsSync(join(ref,name))) renameSync(join(ref,name),join(backup,name))
      swapped.push(name)
      renameSync(join(next,name),join(ref,name))
    }
    verifySnapshot(ref)
  } catch(error) {
    restoring=true
    for(const name of swapped.reverse()){
      if(existsSync(join(ref,name))) renameSync(join(ref,name),join(next,name))
      if(existsSync(join(backup,name))) renameSync(join(backup,name),join(ref,name))
    }
    restoring=false
    throw error
  }
  console.log('同步完成，已驗證', manifest.pages.length,'頁及 OpenAPI。來源',manifest.sourceCommit)
} finally {
  // 還原程序若被檔案系統中斷，保留備份供人工恢復。
  if(!restoring) rmSync(staging,{recursive:true,force:true})
  else console.error('請核對暫存備份', staging)
}
