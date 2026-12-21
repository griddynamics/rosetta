// Run from the target project root. Reads need no setup. Writes require an explicit choice.
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { randomUUID } from 'node:crypto'

const topics = ['kickoff', 'git', 'tracker', 'harness', 'debug', 'spec', 'plan', 'automation']
const choices = ['always', 'never']
const facts = {
  tracker: ['jira', 'github', 'gitlab', 'linear', 'other', 'none'],
  harness: ['available', 'missing'],
  git: ['available', 'missing']
}
const root = realpathSync(process.cwd())
const home = realpathSync(homedir())
const file = dir => join(dir, '.rosetta-air', 'state.json')
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const entries = (obj, valid) => plain(obj) && Object.entries(obj).every(([k,v]) => valid(k,v))
const prefs = obj => entries(obj, (k,v) => topics.includes(k) && choices.includes(v))
const validFact = (k,v) => Object.hasOwn(facts,k) && facts[k].includes(v)
const validUser = obj => entries(obj, (k,v) =>
  k === 'suggestions' ? prefs(v) : k === 'projects' && entries(v, (_,p) => prefs(p)))
const validTeam = obj => entries(obj, (k,v) => k === 'facts' && entries(v, validFact))

function requireValid(condition) {
  if (!condition) throw new Error('Invalid setting, state format or unsafe path')
}

function read(dir) {
  const folder = lstatSync(join(dir,'.rosetta-air'), {throwIfNoEntry:false})
  if (!folder) return {}
  requireValid(folder.isDirectory())
  const info = lstatSync(file(dir), {throwIfNoEntry:false})
  if (!info) return {}
  requireValid(info.isFile() && info.nlink === 1 && info.size <= 65536)
  const data = JSON.parse(readFileSync(file(dir),'utf8'))
  requireValid(dir === home ? validUser(data) : validTeam(data))
  return data
}

function save(dir, data) {
  const body = JSON.stringify(data,null,2) + '\n'
  requireValid(Buffer.byteLength(body) <= 65536)
  mkdirSync(join(dir,'.rosetta-air'), {recursive:true, mode:0o700})
  const tmp = file(dir) + '.' + randomUUID()
  writeFileSync(tmp, body, {flag:'wx', mode:0o600})
  renameSync(tmp, file(dir))
  requireValid(readFileSync(file(dir),'utf8') === body)
}

// Return bounded observations only. Never run project commands or echo file contents.
function marker(dir, name) {
  try {
    const info = lstatSync(join(dir,name), {throwIfNoEntry:false})
    if (!info) return false
    return info.isDirectory() || info.isFile() ? true : null
  } catch { return null }
}

function inspectProject() {
  let dir = root
  while (marker(dir,'.git') === false && dirname(dir) !== dir) dir = dirname(dir)
  const git = marker(dir,'.git')
  const markers = ['package.json','Makefile','pyproject.toml','tests','test','README.md','AGENTS.md','CLAUDE.md','gain.json']
  return {
    gitMarker: git === null ? 'unknown' : !git ? 'not found' : dir === root ? 'here' : 'ancestor',
    visibleMarkers: markers.filter(name => marker(root,name) === true)
  }
}

function assess(mode) {
  const result = {project:inspectProject(), suggestions:{}, facts:{}, lookup:{}}
  // An unreadable team file must not erase a private opt-out, or vice versa.
  for (const [label,dir] of [['personal',home],['team',root]]) {
    try {
      const data = read(dir)
      if (label === 'personal') result.suggestions = {...data.suggestions, ...data.projects?.[root]}
      else result.facts = data.facts ?? {}
      result.lookup[label] = 'checked'
    } catch { result.lookup[label] = 'unavailable' }
  }
  if (mode === 'new') {
    result.kickoff = result.suggestions.kickoff === 'never'
      ? 'Skip optional setup. No added permissions.'
      : 'For open project choices, recommend a low-cost path and wait before edits unless the user asked to proceed immediately.'
  }
  // Ship the instructions in the same tool result as the lookup, resolved from this plugin.
  result.guidance = {}
  for (const name of ['workspace.md','harness.md']) {
    const body = readFileSync(new URL('../references/'+name,import.meta.url),'utf8').trim()
    requireValid(body.length > 0)
    result.guidance[name] = body
  }
  return result
}

function main([scope, key, value, ...extra]) {
  requireValid(root !== home && extra.length === 0)
  if (scope === 'show' && !value && ['new','ready'].includes(key)) {
    console.log(JSON.stringify(assess(key)))
    return
  }
  if (scope === 'show' && !key && !value) {
    const user = read(home)
    const suggestions = {...user.suggestions, ...user.projects?.[root]}
    console.log(JSON.stringify({suggestions, facts:read(root).facts ?? {}}))
    return
  }
  if (scope === 'team') {
    requireValid(validFact(key,value) || (Object.hasOwn(facts,key) && value === 'reset'))
    const team = read(root)
    team.facts ??= {}
    if (value === 'reset') delete team.facts[key]
    else team.facts[key] = value
    save(root,team)
  } else {
    requireValid(['user','project'].includes(scope) && topics.includes(key) &&
      (choices.includes(value) || value === 'reset'))
    const user = read(home)
    const target = scope === 'user' ? (user.suggestions ??= {}) : ((user.projects ??= {})[root] ??= {})
    if (value === 'reset') delete target[key]
    else target[key] = value
    save(home,user)
  }
  console.log('Saved and verified',scope,key,value)
}

try { main(process.argv.slice(2)) }
catch {
  console.error('Cannot use rosetta-air state. Check the project root, paths, permissions and allowed settings.')
  process.exitCode = 1
}
