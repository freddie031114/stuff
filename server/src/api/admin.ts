import fs from 'node:fs';
import type { SimRuntime } from '../sim/runtime.js';
import { stats } from './views.js';

const TABLES = ['memories', 'events', 'diaries', 'newspapers', 'timeline', 'llm_calls'];

/** Everything the /admin page shows: the public stats plus process / database health and (redacted) config. */
export function adminView(rt: SimRuntime) {
  const w = rt.world;
  const mem = process.memoryUsage();
  const rows: Record<string, number> = {};
  let dbBytes = 0;
  if (w.db) {
    for (const t of TABLES) {
      try {
        rows[t] = (w.db.db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
      } catch {
        rows[t] = -1;
      }
    }
    try {
      if (w.db.file !== ':memory:') for (const suffix of ['', '-wal']) dbBytes += fs.existsSync(w.db.file + suffix) ? fs.statSync(w.db.file + suffix).size : 0;
    } catch {
      /* size is informational */
    }
  }
  const l = w.llm.stats;
  const cfg = rt.cfg;
  return {
    ...stats(rt),
    process: { node: process.version, rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576), pid: process.pid },
    db: { bytes: dbBytes, rows },
    llmExtra: { backoffSecondsLeft: Math.max(0, Math.round((l.backoffUntil - Date.now()) / 1000)), day: l.day },
    config: {
      provider: cfg.llmProvider === 'anthropic' && cfg.anthropicKey ? 'anthropic' : 'mock',
      model: cfg.model,
      modelSmart: cfg.modelSmart,
      dailyCallCap: cfg.dailyCallCap,
      tickMs: cfg.tickMs,
      idleSlowdown: cfg.idleSlowdown,
      maxCharacters: cfg.maxCharacters,
      keyConfigured: Boolean(cfg.anthropicKey),
    },
  };
}

/** A single self-contained page (no build step): paste the ADMIN_TOKEN once, it stays in sessionStorage. */
export const ADMIN_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tiny Town · admin</title>
<style>
:root{color-scheme:dark;--bg:#16171d;--card:#20222b;--fg:#ece8dc;--dim:#9a9aa6;--acc:#f2b45c;--bad:#e8715f;--ok:#7bc47f}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,sans-serif;padding:18px;max-width:980px;margin-inline:auto}
h1{font-size:20px;margin:0 0 4px}h2{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);margin:0 0 8px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px;margin-top:14px}
.card{background:var(--card);border-radius:10px;padding:12px 14px}
table{width:100%;border-collapse:collapse}td{padding:2px 0}td:last-child{text-align:right;font-variant-numeric:tabular-nums}
button,input,select{font:inherit;background:#2c2f3b;color:var(--fg);border:1px solid #3b3f4f;border-radius:6px;padding:6px 10px}
button{cursor:pointer}button:hover{border-color:var(--acc)}button.danger{border-color:var(--bad);color:var(--bad)}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:6px 0}.dim{color:var(--dim)}.bad{color:var(--bad)}.ok{color:var(--ok)}
.bar{height:8px;background:#2c2f3b;border-radius:4px;overflow:hidden}.bar i{display:block;height:100%;background:var(--acc)}
#msg{min-height:1.4em;margin-top:8px}a{color:var(--acc)}
</style></head><body>
<h1>Tiny Town · admin</h1>
<div class="dim">Server-side controls and health. <a href="/">Back to the town</a></div>
<div class="row" id="login"><input id="tok" type="password" placeholder="ADMIN_TOKEN" autocomplete="off" aria-label="Admin token"><button id="go">Connect</button></div>
<div id="msg" role="status" aria-live="polite"></div>
<div class="grid" id="cards"></div>
<div class="card" style="margin-top:12px" id="ctl" hidden>
 <h2>Controls</h2>
 <div class="row"><button data-a="pause">Pause</button><button data-a="resume">Resume</button><button data-a="step">Step 1 tick</button>
 <select id="speed"><option>0.5</option><option selected>1</option><option>2</option><option>5</option><option>20</option></select><button data-a="speed">Set speed</button></div>
 <div class="row"><select id="ev"></select><button data-a="event">Trigger event</button></div>
 <div class="row"><button class="danger" data-a="reset">Reset town…</button></div>
</div>
<script>
const $=s=>document.querySelector(s);let tok=sessionStorage.getItem('tt-admin')||'';$('#tok').value=tok;
const api=async(p,opt={})=>{const r=await fetch(p,{...opt,headers:{'content-type':'application/json',authorization:'Bearer '+tok}});
 const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||r.status);return j};
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const tbl=o=>'<table>'+Object.entries(o).map(([k,v])=>'<tr><td class="dim">'+esc(k)+'</td><td>'+esc(v)+'</td></tr>').join('')+'</table>';
const card=(t,b)=>'<div class="card"><h2>'+t+'</h2>'+b+'</div>';
function dur(s){const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h?h+'h '+m+'m':m+'m '+s%60+'s'}
async function refresh(){
 try{const d=await api('/api/admin/health');if(!$('#msg').querySelector('.ok'))$('#msg').textContent='';$('#ctl').hidden=false;
  const l=d.llm,pct=Math.min(100,Math.round(l.callsToday/Math.max(1,l.dailyCap)*100));
  $('#cards').innerHTML=
   card('World',tbl({time:d.time.label,tick:d.tick,characters:d.sim.characters,memories:d.sim.memories,visitors:d.sim.visitors,state:d.sim.paused?'paused':'running (x'+d.sim.speed+')',tick_interval_ms:Math.round(d.sim.realTickMs),avg_tick_ms:d.sim.avgTickDurationMs,uptime:dur(d.sim.uptimeSec),tick_errors:d.sim.errors}))+
   card('LLM',tbl({provider:d.config.provider,model:d.config.model,smart_model:d.config.modelSmart,real_calls_today:l.callsToday+' / '+l.dailyCap,mock_calls:l.mockCalls,real_calls:l.realCalls,fallbacks:l.fallbacks,api_errors:l.apiErrors,validation_errors:l.validationErrors,cap_hit:l.capHit,backoff_s:d.llmExtra.backoffSecondsLeft,est_cost_usd:l.costUsd,tokens_in:l.tokensIn,tokens_out:l.tokensOut})+'<div class="bar" style="margin-top:8px"><i style="width:'+pct+'%"></i></div>'+(l.lastError?'<div class="bad" style="margin-top:6px">'+esc(l.lastError)+'</div>':''))+
   card('Calls by kind',tbl(l.byKind))+
   card('Process',tbl({node:d.process.node,rss_mb:d.process.rssMb,heap_mb:d.process.heapMb,db_size_mb:(d.db.bytes/1048576).toFixed(2)}))+
   card('Database rows',tbl(d.db.rows))+
   card('Config',tbl(d.config))+(d.sim.lastError?card('Last tick error','<pre class="bad" style="white-space:pre-wrap">'+esc(d.sim.lastError)+'</pre>'):'');
 }catch(e){$('#ctl').hidden=true;$('#cards').innerHTML='';$('#msg').innerHTML='<span class="bad">'+esc(e.message)+'</span>'}
}
$('#go').onclick=()=>{tok=$('#tok').value.trim();sessionStorage.setItem('tt-admin',tok);refresh()};
$('#ctl').onclick=async e=>{const a=e.target.dataset?.a;if(!a)return;try{
 if(a==='reset'){if(!confirm('Wipe the whole town and start over? This cannot be undone.'))return;await api('/api/admin/reset',{method:'POST',body:JSON.stringify({confirm:true})})}
 else if(a==='speed')await api('/api/admin/speed',{method:'POST',body:JSON.stringify({multiplier:Number($('#speed').value)})});
 else if(a==='event')await api('/api/admin/event',{method:'POST',body:JSON.stringify({kind:$('#ev').value})});
 else await api('/api/admin/'+a,{method:'POST',body:'{}'});
 $('#msg').innerHTML='<span class="ok">done: '+esc(a)+'</span>';refresh()}catch(err){$('#msg').innerHTML='<span class="bad">'+esc(err.message)+'</span>'}};
fetch('/api/world-events').then(r=>r.json()).then(l=>{$('#ev').innerHTML=l.map(e=>'<option value="'+esc(e.id)+'">'+esc(e.label)+'</option>').join('')}).catch(()=>{});
if(tok)refresh();setInterval(()=>{if(tok&&!document.hidden)refresh()},5000);
</script></body></html>`;
