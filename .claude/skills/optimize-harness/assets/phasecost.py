import json,glob,sys,collections
# Usage: python3 phasecost.py <run_dir> [<run_dir> ...]   (cost per workflow phase; root cost split by phase spawn time)
from datetime import datetime
P={'gpt-6.1-sol':(2.00,0.10,10.00),'gpt-6.1-terra':(1.00,0.05,5.00),'gpt-6-luna':(0.10,0.01,0.50)}
def ts(s): return datetime.fromisoformat(s.replace('Z','+00:00'))
def c(u,m):
    pi,pc,po=P[m]; return (u['input_tokens']-u['cached_input_tokens'])*pi/1e6+u['cached_input_tokens']*pc/1e6+u['output_tokens']*po/1e6
PH=['prep/context','discovery','codegraph','documentation','verification','other']
def phase_of(path):
    for k in ('discovery','documentation','verif','review','codegraph','context'):
        if k in path: return {'verif':'verification','review':'verification','context':'prep/context'}.get(k,k)
    return 'other'
print(f"{'run':10}"+''.join(f"{p:>14}" for p in PH)+f"{'total':>9}")
for d in sys.argv[1:]:
    cost=collections.Counter(); spawns=[]
    files=glob.glob(d+'/rollouts/*.jsonl')
    for f in files:
        rows=[json.loads(l) for l in open(f)]; m=rows[0]['payload']; tid=m['id']; path=m.get('agent_path') or '/root'
        seen=set()
        if path=='/root':
            for r in rows:
                p=r['payload']
                if r['type']=='response_item' and p.get('type')=='function_call' and p.get('name')=='spawn_agent':
                    spawns.append((ts(r['timestamp']),phase_of(json.loads(p['arguments']).get('task_name',''))))
        for r in rows:
            p=r['payload']
            if r['type']=='token_usage_record' and p.get('thread_id')==tid and p['response_id'] not in seen:
                seen.add(p['response_id'])
                if path=='/root': cost[('root',ts(r['timestamp']))]+=c(p['usage'],p['model'])
                else: cost[phase_of(path)]+=c(p['usage'],p['model'])
    spawns.sort()
    tot=collections.Counter()
    for k,v in cost.items():
        if isinstance(k,tuple):
            t=k[1]; ph='prep/context'
            for st,phn in spawns:
                if t>=st: ph=phn
            tot[ph]+=v
        else: tot[k]+=v
    print(f"{d.split('/')[-1]:10}"+''.join(f"{tot[p]:>14.3f}" for p in PH)+f"{sum(tot.values()):>9.3f}")
