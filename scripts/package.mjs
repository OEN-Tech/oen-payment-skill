#!/usr/bin/env node
// 僅封裝已提交的檔案。發布由維護者在核對網站與評測後建立版本標籤。
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sha } from './contract.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'})
const version=git('show','HEAD:VERSION').trim()
if(!/^\d+\.\d+\.\d+$/.test(version)) throw Error('版本號格式錯誤')
if(process.env.GITHUB_REF_TYPE==='tag' && process.env.GITHUB_REF_NAME!=='v'+version) throw Error('版本與標籤不符')
if(git('status','--porcelain','--untracked-files=no').trim()) throw Error('請先完成變更審查並提交')
const out=resolve(process.argv[2] || 'dist')
const filename='oen-payment-'+version+'.tar.gz'
const paths=['SKILL.md','README.md','LICENSE','VERSION','MAINTAINERS.md','evals','references','scripts']
if(git('ls-tree','HEAD','examples/payment-starter').trim()) paths.push('examples/payment-starter')
if(process.env.GITHUB_REF_TYPE==='tag' && !paths.includes('examples/payment-starter')) throw Error('完整發行需先整合範例')
mkdirSync(out,{recursive:true})
git('archive','--format=tar.gz','--prefix=oen-payment/','-o',join(out,filename),'HEAD','--',...paths)
const digest=sha(readFileSync(join(out,filename)))
writeFileSync(join(out,filename+'.sha256'),digest+'  '+filename+'\n')
console.log(filename,digest)
