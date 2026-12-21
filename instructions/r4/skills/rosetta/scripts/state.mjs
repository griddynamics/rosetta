// Run from the target project root. Reads need no setup. Writes require an explicit choice.
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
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

function main([scope, key, value, ...extra]) {
  requireValid(root !== home && extra.length === 0)
  if (scope === 'show' && (!key || key === 'new') && !value) {
    const user = read(home)
    const suggestions = {...user.suggestions, ...user.projects?.[root]}
    const result = {suggestions, facts:read(root).facts ?? {}}
    if (key === 'new') {
      result.kickoff = suggestions.kickoff === 'never'
        ? 'Skip optional setup. No added permissions.'
        : 'For open project choices, recommend a low-cost path and wait before edits unless the user asked to proceed immediately.'
    }
    console.log(JSON.stringify(result))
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
