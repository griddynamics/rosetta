import json,glob,re,sys,os,collections
# Usage: python3 metrics.py <run_dir_with_rollouts/> [workspace_root]
# Prices per 1M tokens (uncached, cached, output); update when models or prices change.
AG=os.path.expanduser('~/.agents/')
WS=(sys.argv[2].rstrip('/')+'/') if len(sys.argv)>2 else None
from datetime import datetime
P={'gpt-6.1-sol':(2.00,0.10,10.00),'gpt-6.1-terra':(1.00,0.05,5.00),'gpt-6-luna':(0.10,0.01,0.50)}
def ts(s): return datetime.fromisoformat(s.replace('Z','+00:00'))
READ=re.compile(r"(?:cat|sed -n '[^']*'|head(?: -n ?\d+)?|tail(?: -n ?\d+)?|nl -ba|wc -l)\s+((?:[^\s;&|'\"]+\s*)+)")
def paths(cmd):
    out=[]
    for m in READ.finditer(cmd):
        for p in m.group(1).split():
            if '/' in p or p.endswith(('.md','.toml','.json','.py','.yml','.txt')): out.append(p.replace(WS,'') if WS and p.startswith(WS) else p.replace(AG,'~agents/'))
    for m in re.finditer(r"Path\('([^']+)'\)\.read_text",cmd): out.append(m.group(1))
    return out
run=sys.argv[1]; agents={}
for f in sorted(glob.glob(run+'/rollouts/*.jsonl')):
    rows=[json.loads(l) for l in open(f)]; meta=rows[0]['payload']; tid=meta['id']
    role=meta.get('agent_path') or '/root'
    own=0
    if meta.get('agent_role'): own=next((i for i,r in enumerate(rows) if r['type']=='inter_agent_communication_metadata' and r['payload'].get('trigger_turn')),0)
    a=dict(out_instr=0,out_proj=0,reads=collections.Counter(),instr=collections.Counter(),waits=[],msgs_out=0,msgs_in=0,fails=0,gaps=[],cost=collections.Counter(),turns=0,first_in=None,fork=None,span=0)
    seen=set(); prev=None; t=[]
    for r in rows[own:]:
        p=r['payload']; tt=ts(r['timestamp']) if r.get('timestamp') else None
        if tt: t.append(tt)
        if r['type']=='token_usage_record' and p.get('thread_id')==tid and p['response_id'] not in seen:
            seen.add(p['response_id']); u=p['usage']; pi,pc,po=P[p['model']]; a['turns']+=1
            if a['first_in'] is None: a['first_in']=u['input_tokens']
            a['cost']['uncached']+=(u['input_tokens']-u['cached_input_tokens'])*pi/1e6; a['cost']['cached']+=u['cached_input_tokens']*pc/1e6; a['cost']['output']+=u['output_tokens']*po/1e6
        if r['type']=='response_item':
            ty=p.get('type')
            if ty in('function_call','custom_tool_call'):
                if prev and tt and (tt-prev).total_seconds()>60: a['gaps'].append((prev.strftime('%H:%M:%S'),int((tt-prev).total_seconds())))
                nm=p.get('name'); arg=p.get('arguments') or p.get('input') or ''
                if nm=='wait_agent': a['waits'].append(json.loads(arg).get('timeout_ms'))
                elif nm in('send_message','followup_task'): a['msgs_out']+=1
                elif nm=='spawn_agent': pass
                else:
                    last_kind='instr' if AG in arg else 'proj'
                    for x in paths(arg):
                        (a['instr'] if x.startswith('~agents') else a['reads'])[x]+=1
            elif ty in('function_call_output','custom_tool_call_output'):
                prev=tt; o=json.dumps(p.get('output'))
                if 'last_kind' in dir() and last_kind: a['out_'+last_kind]+=len(o); last_kind=None
                if re.search(r'exit code[: ]+[1-9]|Process exited with code [1-9]|Traceback|No such file|command not found|\\u0003',o,re.I): a['fails']+=1
            elif ty=='agent_message': a['msgs_in']+=1
    a['span']=int((t[-1]-t[0]).total_seconds()) if t else 0
    agents[role]=a
print('#',run)
tot=0
for k,a in agents.items():
    c=sum(a['cost'].values()); tot+=c
    w=a['waits']
    print(f"{k:28} ${c:.3f} (unc {a['cost']['uncached']:.3f} cach {a['cost']['cached']:.3f} out {a['cost']['output']:.3f}) turns={a['turns']} span={a['span']}s first_in={a['first_in']} waits={len(w)}{sorted(set(w)) if w else ''} msgs out/in={a['msgs_out']}/{a['msgs_in']} fails={a['fails']} gaps>60s={a['gaps']} tool-output KB instr/proj={a['out_instr']//1024}/{a['out_proj']//1024}")
    print('   instr:',dict(a['instr']))
    print('   project reads:',dict(a['reads']))
print(f"TOTAL ${tot:.3f}")
dup=collections.defaultdict(list)
for k,a in agents.items():
    for x in a['reads']: dup[x].append(k)
print('NOTE: read lists are regex-detected and undercount; use tool-output KB as the exact volume measure')
print('E1 same file read by >1 agent:',{x:v for x,v in dup.items() if len(v)>1})
print('E1 re-read within agent:',{k:{x:n for x,n in a['reads'].items() if n>1} for k,a in agents.items()})
