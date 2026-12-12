#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { verifySnapshot, verifySite, checkRubrics } from './contract.mjs'

const base=fileURLToPath(new URL('../',import.meta.url))
const args=process.argv.slice(2)
if (args.length>1 || args.some(v=>v!=='--live')) throw Error('用法為 node scripts/verify.mjs [--live]')
const meta=verifySnapshot(fileURLToPath(new URL('../references/',import.meta.url)))
checkRubrics(base)
console.log('文件、OpenAPI、主指令及評分規則檢查通過。來源',meta.sourceCommit)
if (args.includes('--live')) {
  await verifySite(meta)
  console.log('公開文件摘要、完整文字與 OpenAPI 同步。')
}
