"""Check architecture, not the product. Run from project root; no network or SDK."""
from pathlib import Path
import json, re, sys, graphlib, shlex
ROOT=Path("docs/superpowers")
SPEC="docs/superpowers/specs/2026-12-21-leash-design.md"
MARK="2026-12-21-leash-"
def need(v,m):
    if not v: raise ValueError(m)
def parse():
    tasks=[]; ids={}; edges={}
    for p in sorted((ROOT/"plans").glob(MARK+"*.md")):
        s=p.stem.removeprefix(MARK); raw=p.read_text()
        subspec=ROOT/"specs"/(MARK+s+"-design.md")
        need(subspec.is_file() and f"**Source spec:** {subspec}" in raw,"spec path "+str(p))
        blocks=re.split(r'(?m)^### Task (\d+): ([^\n]+)\n',raw)
        for i in range(1,len(blocks),3):
            n,title,b=blocks[i:i+3]; key=f"{s}:{n}"
            need(n not in ids,"duplicate task "+n); ids[n]=key
            def field(label,req=True):
                a=re.findall(r"(?m)^\*\*"+re.escape(label)+r":\*\* ([^\n]+)$",b)
                need(len(a)==1 if req else len(a)<=1,"ambiguous/missing "+label+" in "+key)
                return a[0] if a else ""
            deps=field("Depends on",False)
            de=[] if not deps else [re.fullmatch(r"Task (\d+)",v).group(1) for v in deps.split(", ")]
            fl={k:re.findall(r"(?m)^- "+k.capitalize()+r":\s+`([^`]+)`$",b) for k in ("create","modify","test")}
            flat=sum(fl.values(),[]);need(flat and len(set(flat))==len(flat),"scope "+key)
            need(all(".." not in Path(f).parts and not Path(f).is_absolute() for f in flat),"path "+key)
            lvl=field("Effort"); tier=field("Model tier")
            need(lvl in ("low","medium","high","xhigh","max") and tier in ("standard","top","fast"),"routing "+key)
            p1=field("Provides"); q=field("Requires")
            prov=[] if p1=="None" else re.findall(r"`([^`]+)`",p1)
            req=[] if q=="None" else re.findall(r"`([^`]+)`",q)
            steps=b.split("- [ ] **Step 1:",1)[1]
            need(all(x in steps for x in req),"inline signatures "+key)
            g=re.findall(r"(?m)^Run: `(.+)`\nExpected: PASS$",b)
            c=re.findall(r"(?m)^Message: `(.+)`$",b)
            need(len(g)==len(c)==1,"gate or message "+key)
            need(len(re.findall(r'(?m)^- \[ \] \*\*Step [1-5]:',b))==5,"TDD steps "+key)
            profile={"8":"deploy","9":"wallet","10":"wallet"}.get(n)
            security=n in ("2","3","4","5","6","7")
            need(not(profile or security or lvl in ("xhigh","max")) or tier=="top","under-tier "+key)
            need(bool(profile)==any(i.startswith("evidence/testnet/") for i in flat),"uncovered live record "+key)
            row=dict(id=key,subsystem=s,title=title,plan=str(p),depends_on=[],effort=lvl,model_tier=tier,files=fl,
                     provides=prov,requires=req,gate={"run":g[0],"expect":"PASS"},commit=c[0],human_gate=bool(profile),
                     allow_empty=False,status="pending")
            if profile: row["gate_profile"]=profile
            tasks.append(row);edges[key]=de
    need(set(ids)=={str(i) for i in range(1,13)},"missing task")
    for t in tasks:t["depends_on"]=[ids[i] for i in edges[t["id"]]]
    by={t["id"]:t for t in tasks}; graph={k:v["depends_on"] for k,v in by.items()}
    order=list(graphlib.TopologicalSorter(graph).static_order())
    for t in tasks:
        upstream={sig for dep in t["depends_on"] for sig in by[dep]["provides"]}
        need(set(t["requires"])<=upstream,"unsatisfied signatures "+t["id"])
        need(shlex.split(t["gate"]["run"]),"empty command")
    anc={}
    for k in order: anc[k]=set(graph[k]).union(*(anc[p] for p in graph[k]))
    for k in ("delivery:11","delivery:12"):
        need(not any(by[p]["human_gate"] for p in anc[k]),"offline path waits for funds")
    return {"project":"leash","spec":SPEC,"subsystems":["contracts","payments","evidence","delivery"],
            "tasks":sorted(tasks,key=lambda t:int(t["id"].split(":")[1]))}
if __name__=="__main__":
    obj=parse(); target=ROOT/"manifest.json"
    if sys.argv[1:]==["--generate"]:target.write_text(json.dumps(obj,indent=2,ensure_ascii=False)+"\n")
    need(target.exists() and json.loads(target.read_text())==obj,"manifest differs from parsed plans")
    print(f"PASS: {len(obj['tasks'])} tasks, 4 subsystems, 3 live gates; graph, fields, routing, signatures and offline path validated")
