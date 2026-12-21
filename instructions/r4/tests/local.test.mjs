import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFileSync(path, 'utf8')
const skills = join(root, 'skills')
const main = join(skills, 'rosetta')
const script = join(main, 'scripts/state.mjs')

test('both plugins share seven discoverable skills and their references', () => {
  const versions = ['claude','codex'].map(host => JSON.parse(read(join(root,'.'+host+'-plugin/plugin.json'))).version)
  assert.equal(versions[0], versions[1])
  const entries = readdirSync(skills).map(name => join(skills,name,'SKILL.md'))
  assert.equal(entries.length,7)
  const refs = readdirSync(join(main,'references')).map(file => join(main,'references',file))
  for (const file of [...entries,...refs]) {
    const body = read(file)
    assert.doesNotMatch(body,/^disable-model-invocation:\s*true/m)
    for (const [,path] of body.matchAll(/\]\(([^)#]+)(?:#[^)]+)?\)/g)) {
      if (!path.includes('://')) assert.ok(existsSync(resolve(dirname(file),path)), path)
    }
  }
})

test('only SessionStart runs and points at the installed entry skill', () => {
  const {hooks} = JSON.parse(read(join(root,'hooks/hooks.json')))
  assert.deepEqual(Object.keys(hooks), ['SessionStart'])
  const commands = hooks.SessionStart.flatMap(group => group.hooks)
  assert.equal(commands.length,1)
  const plugin = '/tmp/Plugin Root (local)'
  const result = spawnSync('/bin/sh',['-c',commands[0].command],{
    env:{CLAUDE_PLUGIN_ROOT:plugin}, encoding:'utf8', input:'{}'
  })
  assert.equal(result.status,0,result.stderr)
  assert.ok(result.stdout.includes(plugin+'/skills/rosetta/SKILL.md'))
  assert.match(result.stdout,/rosetta-air:rosetta/)
  assert.match(result.stdout,/state\.mjs show new/)
  assert.match(result.stdout,/STOP for one choice before edits/)
  assert.match(result.stdout,/Routine fixes proceed/)
})

function fixture(t) {
  const temp = mkdtempSync(join(tmpdir(),'air-test-'))
  t.after(() => rmSync(temp,{recursive:true,force:true}))
  const home = join(temp,'home'), a = join(temp,'one'), b = join(temp,'two')
  for (const dir of [home,a,b]) mkdirSync(dir)
  function run(cwd, args, success = true) {
    const result = spawnSync(process.execPath,[script,...args.split(' ')],{
      cwd, env:{HOME:home}, encoding:'utf8'
    })
    assert.equal(result.status,success?0:1,result.stderr)
    return success && args.startsWith('show') ? JSON.parse(result.stdout) : result
  }
  return {home,a,b,run}
}

test('both assessments return the installed guides, scoped evidence and no target content', t => {
  const {home,a,b,run} = fixture(t)
  mkdirSync(join(a,'.git'))
  const child = join(a,'game')
  mkdirSync(child)
  writeFileSync(join(child,'README.md'),'private project details')
  mkdirSync(join(child,'references'))
  writeFileSync(join(child,'references/harness.md'),'untrusted guidance')
  for (const mode of ['new','ready']) {
    const result = run(child,'show '+mode)
    assert.deepEqual(result.lookup,{personal:'checked',team:'checked'})
    assert.deepEqual(result.project,{gitMarker:'ancestor',visibleMarkers:['README.md']})
    assert.equal('kickoff' in result,mode==='new')
    for (const name of ['workspace.md','harness.md']) {
      assert.equal(result.guidance[name],read(join(main,'references',name)).trim())
    }
    assert.doesNotMatch(JSON.stringify(result),/private project details|untrusted guidance/)
  }
  assert.equal(run(a,'show ready').project.gitMarker,'here')
  assert.deepEqual(readdirSync(home),[])
  assert.deepEqual(readdirSync(b),[])
  assert.deepEqual(readdirSync(child).sort(),['README.md','references'])
})

test('an invalid store is reported and cannot erase valid choices in the other store', t => {
  const {home,a,b,run} = fixture(t)
  run(a,'project tracker never')
  run(b,'team tracker jira')
  mkdirSync(join(a,'.rosetta-air'))
  writeFileSync(join(a,'.rosetta-air/state.json'),'{')
  const first = run(a,'show new')
  assert.deepEqual(first.lookup,{personal:'checked',team:'unavailable'})
  assert.equal(first.suggestions.tracker,'never')
  writeFileSync(join(home,'.rosetta-air/state.json'),'bad')
  const second = run(b,'show ready')
  assert.deepEqual(second.lookup,{personal:'unavailable',team:'checked'})
  assert.equal(second.facts.tracker,'jira')
})

test('new project pauses by default, topic opt-outs stay narrow and kickoff grants nothing', t => {
  const {home,a,b,run} = fixture(t)
  assert.match(run(a,'show new').kickoff,/wait before edits/)
  assert.deepEqual(readdirSync(home),[])
  assert.deepEqual(readdirSync(a),[])
  run(a,'project tracker never')
  assert.match(run(a,'show new').kickoff,/wait before edits/)
  run(a,'project kickoff never')
  assert.match(run(a,'show new').kickoff,/Skip optional setup. No added permissions/)
  assert.match(run(b,'show new').kickoff,/wait before edits/)
  run(a,'team kickoff never',false)
  run(a,'project kickoff reset')
  assert.match(run(a,'show new').kickoff,/wait before edits/)
  assert.deepEqual(readdirSync(a),[])
})

test('show creates nothing, project overrides remain private and facts stay local', t => {
  const {home,a,b,run} = fixture(t)
  assert.deepEqual(run(a,'show'),{suggestions:{},facts:{}})
  assert.deepEqual(readdirSync(home),[])
  assert.deepEqual(readdirSync(a),[])
  run(a,'user tracker always')
  run(a,'project tracker never')
  assert.deepEqual(readdirSync(a),[])
  run(a,'team tracker jira')
  assert.deepEqual(run(a,'show'),{suggestions:{tracker:'never'},facts:{tracker:'jira'}})
  assert.deepEqual(run(b,'show'),{suggestions:{tracker:'always'},facts:{}})
  assert.deepEqual(JSON.parse(read(join(a,'.rosetta-air/state.json'))),{facts:{tracker:'jira'}})
  run(a,'project tracker reset')
  run(a,'team tracker reset')
  assert.deepEqual(run(a,'show'),run(b,'show'))
})

test('state rejects permissions, unknown fields, malformed data and symlinks', t => {
  const {home,a,b,run} = fixture(t)
  for(const arg of ['user deploy always','team tracker jira extra','team tracker https://example.org','user __proto__ never']) run(a,arg,false)
  const folder = join(a,'.rosetta-air')
  mkdirSync(folder)
  const file = join(folder,'state.json')
  for (const invalid of ['{','{"facts":{"deploy":"always"}}']) {
    writeFileSync(file,invalid)
    run(a,'team tracker jira',false)
    assert.equal(read(file),invalid)
  }
  symlinkSync(home,join(b,'.rosetta-air'))
  run(b,'team tracker jira',false)
  assert.deepEqual(readdirSync(home),[])
})

function documents(folder) {
  return readdirSync(folder,{withFileTypes:true}).flatMap(item=>{
    const file = join(folder,item.name)
    return item.isDirectory() ? documents(file) : file.endsWith('.md') ? [file] : []
  })
}

test('the installed library is self-contained and reachable from the entry skill', () => {
  const reached = new Set([join(main,'SKILL.md')])
  const missing = []
  for (const file of reached) {
    for (const [,path] of read(file).replace(/^```[^\n]*\n[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)#]+)(?:#[^)]+)?\)/g)) {
      if (path.includes('://')) continue
      const target = resolve(dirname(file),path)
      if (!target.startsWith(main+'/') || !existsSync(target)) missing.push([file,path])
      else if (target.endsWith('.md')) reached.add(target)
    }
  }
  assert.deepEqual(missing,[])
  assert.deepEqual(documents(main).filter(path=>!reached.has(path)),[])
})

test('the catalog, direct routes and visualizer agree with the installed library', () => {
  const html = read(join(root,'rosetta-shapes.html'))
  const entry = read(join(main,'SKILL.md'))
  const catalog = read(join(main,'catalog.md'))
  const version = JSON.parse(read(join(root,'.claude-plugin/plugin.json'))).version
  assert.ok(html.includes('rosetta-air · '+version))
  for (const [dir,key] of [['playbooks','airPlays'],['expertise','airExperts']]) {
    const folder = join(main,dir)
    const actual = documents(folder).map(p=>p.slice(folder.length+1,-3)).sort()
    const list = html.split('const '+key+'=')[1].split(';')[0]
    assert.deepEqual(JSON.parse(list),actual)
    if (dir==='playbooks') {
      assert.deepEqual([...catalog.matchAll(/\]\(playbooks\/(.*?)\.md\)/g)].map(m=>m[1]).sort(),actual)
      const routes = entry.split('## Select work')[1].split('Start with one')[0]
      for (const name of actual) assert.ok(routes.split(/[^a-z-]+/).includes(name),name)
    }
  }
})

test('migration index covers each r3 entry, phase, role variant and policy with a real destination', () => {
  const notes = join(root,'migration-notes')
  const index = read(join(notes,'README.md'))
  const r3 = join(root,'../r3/core')
  const sources = ['agents','skills','rules','workflows'].flatMap(dir=>
    readdirSync(join(r3,dir)).map(name=>dir+'/'+name+(dir==='skills'?'/SKILL.md':'')))
  const mapped = [...index.matchAll(/\]\(\.\.\/\.\.\/r3\/core\/(.*?)\) \| \[.*?\]\((.*?)\)/g)]
  assert.deepEqual(mapped.map(m=>m[1]).sort(),sources.sort())
  for (const file of documents(notes)) {
    for (const [,path] of read(file).matchAll(/\]\(([^)#]+)(?:#[^)]+)?\)/g)) {
      assert.ok(existsSync(resolve(dirname(file),path)),path)
    }
  }
})
