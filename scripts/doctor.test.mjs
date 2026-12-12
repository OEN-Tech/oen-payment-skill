import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('doctor.mjs', import.meta.url))
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'oen-doctor-'))
  t.after(() => rmSync(dir, { recursive: true }))
  return dir
}
function run(dir, flags = [], env = {}) {
  const result = spawnSync(process.execPath, [script, dir, '--json', ...flags], {env, encoding: 'utf8'})
  assert.doesNotMatch(result.stdout + result.stderr, /sensitive-example/)
  return {status:result.status, ...JSON.parse(result.stdout)}
}

test('只讀相依名稱，不輸出密鑰、不執行專案腳本', t => {
  const dir = fixture(t)
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    dependencies:{next:'latest',express:'latest'},scripts:{test:'sensitive-example'}
  }))
  writeFileSync(join(dir,'.env'),'OEN_API_TOKEN=sensitive-example')
  const info = run(dir, [], {OEN_API_TOKEN:'sensitive-example'})
  assert.equal(info.status, 0)
  assert.deepEqual(info.frameworks,['Next.js','Express'])
  assert.ok(!info.ready)
  assert.equal(info.mode,'offline')
})
test('啟用正式檢查時缺項會擋下，拒絕瀏覽器環境變數與未核對欄位', t => {
  const dir=fixture(t)
  const first=run(dir,['--production'])
  assert.equal(first.status,1)
  assert.equal(first.missing.length,8)
  const answers=Object.fromEntries(first.missing.map(k=>[k,true]))
  writeFileSync(join(dir,'oen-launch.json'),JSON.stringify(answers))
  const ready=run(dir,['--production'])
  assert.equal(ready.status,0)
  assert.equal(ready.ready,true)
  assert.equal(run(dir,['--production'],{NEXT_PUBLIC_OEN_API_TOKEN:'sensitive-example'}).status,1)
  answers[first.missing[0]]='true'
  writeFileSync(join(dir,'oen-launch.json'),JSON.stringify(answers))
  assert.equal(run(dir,['--production']).status,1)
})
test('無法解析或為符號連結時不讀出內容', t => {
  const dir=fixture(t)
  writeFileSync(join(dir,'package.json'),'{sensitive-example')
  assert.equal(run(dir).status,2)
  symlinkSync('package.json',join(dir,'oen-launch.json'))
  writeFileSync(join(dir,'package.json'),'{}')
  assert.equal(run(dir,['--production']).status,2)
})
