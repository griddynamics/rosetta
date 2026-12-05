import json,glob,sys,re,collections
# Usage: python3 docdiag.py <run_dir> [...]   (one agent, default /root/documentation: read$ write$ replay$ turns, reads by kind, rewrites)
P={'gpt-6.1-sol':(2.00,0.10,10.00),'gpt-6.1-terra':(1.00,0.05,5.00),'gpt-6-luna':(0.10,0.01,0.50)}
print(f"{'run':9} {'turns':>5} {'read$':>6} {'write$':>6} {'replay$':>7} {'arch$':>6} {'srcKB':>6} {'instrKB':>7} {'docKB':>6} {'patches':>7} {'rewrites':>8} {'nested':>6}")
for d in sys.argv[1:]:
    for f in glob.glob(d+'/rollouts/*.jsonl'):
        rows=[json.loads(l) for l in open(f)]; m=rows[0]['payload']
        if m.get('agent_path')!='/root/documentation': continue
        tid=m['id']; own=next((i for i,r in enumerate(rows) if r['type']=='inter_agent_communication_metadata' and r['payload'].get('trigger_turn')),0)
        seen=set(); read=write=replay=0; turns=0; src=instr=doc=0; patches=0; files=collections.Counter(); nested=0; kind=None
        for r in rows[own:]:
            p=r['payload']
            if r['type']=='token_usage_record' and p.get('thread_id')==tid and p['response_id'] not in seen:
                seen.add(p['response_id']); u=p['usage']; pi,pc,po=P[p['model']]; turns+=1
                read+=(u['input_tokens']-u['cached_input_tokens'])*pi/1e6; replay+=u['cached_input_tokens']*pc/1e6; write+=u['output_tokens']*po/1e6
            if r['type']=='response_item' and p.get('type') in('function_call','custom_tool_call'):
                a=p.get('arguments') or p.get('input') or ''
                if p.get('name')=='spawn_agent': nested+=1
                if 'apply_patch' in a or '*** Begin Patch' in a or "write_text" in a or "cat >" in a:
                    patches+=1
                    for fn in re.findall(r'\*\*\* (?:Add|Update) File: \S*/((?:docs|agents)/[\w.-]+|README\.md)',a): files[fn]+=1
                kind='instr' if '/.agents/' in a else ('doc' if re.search(r'docs/|agents/|README',a) and not re.search(r'saleor/|\.github|pyproject|Dockerfile',a) else 'src')
            if r['type']=='response_item' and p.get('type') in('function_call_output','custom_tool_call_output') and kind:
                n=len(json.dumps(p.get('output')))//1024
                if kind=='instr': instr+=n
                elif kind=='doc': doc+=n
                else: src+=n
                kind=None
        rw=sum(v-1 for v in files.values() if v>1)
        print(f"{d.split('/')[-1]:9} {turns:>5} {read:>6.3f} {write:>6.3f} {replay:>7.3f} {read+write+replay:>6.3f} {src:>6} {instr:>7} {doc:>6} {patches:>7} {rw:>8} {nested:>6}")
