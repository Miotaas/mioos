import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {randomBytes} from "node:crypto";
import {existsSync,mkdtempSync,mkdirSync,readFileSync,realpathSync,rmSync,statSync,writeFileSync} from "node:fs";
import {createServer} from "node:net";
import {homedir,tmpdir} from "node:os";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {setTimeout as delay} from "node:timers/promises";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const smoke=process.argv.includes("--smoke");
const cleanSmoke=process.argv.includes("--smoke-clean");
if(smoke&&cleanSmoke)throw new Error("Choose one smoke mode.");
const temporary=smoke||cleanSmoke;
const mode=0o700;
process.umask(0o077);
const socketHost="127.0.0.1";
const defaults={user:"pilot",password:randomBytes(24).toString("base64url"),secret:randomBytes(32).toString("hex")};
let temp,lock;
const processes=new Set();
let stopping=false;
const onSignal=()=>{stopping=true;for(const p of processes) p.kill("SIGTERM");};
for(const signal of ["SIGINT","SIGTERM"]) process.on(signal,onSignal);

function child(args,env) {
  const p=spawn(process.execPath,args,{cwd:root,env,stdio:"inherit"});
  processes.add(p);
  const done=new Promise((yes,no)=>{
    p.once("exit",(code,signal)=>yes({code,signal}));
    p.once("error",no);
  }).finally(()=>processes.delete(p));
  return {p,done};
}
async function stop(nodes) {
  for(const {p} of nodes) if(processes.has(p)) p.kill("SIGTERM");
  const done=Promise.allSettled(nodes.map(n=>n.done));
  const timeout=await Promise.race([done.then(()=>false),delay(5000, true,{ref:false})]);
  if(timeout) {
    for(const {p} of nodes) if(processes.has(p)) p.kill("SIGKILL");
    await done;
  }
}
async function freePort() {
  const server=createServer();
  return new Promise((ok,no)=>{
    server.once("error",no);
    server.listen(0,socketHost,()=>{const {port}=server.address();server.close(e=>e?no(e):ok(port));});
  });
}
function prepare(data) {
  mkdirSync(data,{recursive:true,mode});
  const base=realpathSync(data);
  const database=join(base,"pilot.db");
  const marker=join(base,".mioos-pilot");
  lock=join(base,".launch-lock");
  try { mkdirSync(lock,{mode}); }
  catch { lock=undefined;throw new Error("Pilot is already starting/running, or a stale .launch-lock needs operator review."); }
  if(!existsSync(marker)) {
    if(existsSync(database)) throw new Error("Refusing to use an existing database without a pilot marker.");
    writeFileSync(marker,"mioos-pilot-v1\n",{flag:"wx",mode:0o600});
  }
  if(readFileSync(marker,"utf8")!=="mioos-pilot-v1\n") throw new Error("Invalid pilot marker.");
  if(existsSync(database)&&(!statSync(database).isFile()||realpathSync(database)!==database)) throw new Error("pilot.db must be a regular file, not a symlink.");
  return database;
}
async function response(url,opts) {
  return fetch(url,{...opts,signal:AbortSignal.timeout(6000)});
}
async function until(check,max=50) {
  let last;
  for(let i=0;i<max&&!stopping;i++){
    try {const value=await check();if(value)return value;}catch(e){last=e;}
    await delay(250);
  }
  throw last??new Error("Pilot readiness timed out.");
}
async function verifyScout(url,headers){
  const route=url+"/api/pilot/solutions-scout",cases=url+"/api/pilot/solutions-workbench";
  assert.equal((await response(route)).status,401);
  assert.equal((await response(route,{method:"POST",headers})).status,403);
  const post=body=>response(route,{method:"POST",headers:{...headers,"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"solutions-scout","content-type":"application/json"},body:JSON.stringify(body)});
  const before=await (await response(route,{headers})).json();
  assert.equal(before.directory,undefined);
  assert.equal((await post({action:"from-directory",domain:"example.org"})).status,409);
  const scout={action:"save",company:"TEST fictieve verkenning",sourceUrl:"https://www.example.org/aanvragen?token=never-store",observation:"De fictieve website toont een openbaar aanvraagformulier."};
  const created=await post(scout);
  assert.equal(created.status,before.items.length?200:201);
  const {item}=await created.json();
  assert.equal(item.signal.sourceUrl,"https://www.example.org/aanvragen");
  assert.match(item.brief.questions[0],/aanvraag/);
  const duplicate=await post({...scout,sourceUrl:"https://example.org/andere-pagina"});
  assert.equal((await duplicate.json()).item.id,item.id);
  if(!before.items.length){
    const noCase=await (await response(cases,{headers})).json();
    assert.ok(!noCase.cases.some(record=>record.id===item.id));
    assert.equal((await post({action:"send",domain:item.signal.domain})).status,400);
    assert.equal((await post({action:"handoff",domain:item.signal.domain,conversationHappened:false})).status,422);
  }
  const transfer={action:"handoff",domain:item.signal.domain,conversationHappened:true,conversation:"Fictieve oefening op 8 december, telefonisch.",
    problem:"Aanvragen komen in verschillende werkbakken.",example:"Twee aanvragen werden tijdens de test dubbel afgehandeld.",impact:"Handmatig uitzoekwerk."};
  const attached=await post(transfer);
  assert.equal(attached.status,before.items.length?200:201);
  const link=(await attached.json()).item.handoff;
  assert.equal(link.caseId,item.id);
  assert.equal((await post(transfer)).status,200);
  const list=await (await response(cases,{headers})).json();
  const drafts=list.cases.filter(record=>record.id===link.caseId);
  const exact=cases+"?"+new URLSearchParams({caseId:link.caseId});
  assert.equal((await response(exact)).status,401);
  assert.equal((await (await response(exact,{headers})).json()).case.id,link.caseId);
  assert.equal(drafts.length,1);
  assert.deepEqual([drafts[0].confirmed,drafts[0].notes.success,drafts[0].proposal,drafts[0].researchJob],[false,"",null,null]);
  const attempt=await response(cases,{method:"POST",headers:{...headers,"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"solutions-workbench","content-type":"application/json"},body:JSON.stringify({action:"propose",id:link.caseId,revision:1})});
  assert.equal(attempt.status,409);
  console.log("Solutions scout: source-only briefing, one draft after a documented conversation, survives restart.");
}

async function verify(url,env,since) {
  await until(async()=>{
    const r=await response(url+"/api/health");
    if(!r.ok)return false;
    const h=await r.json();
    return h.db.ok&&h.auth.configured&&h.autonomy.state==="paused"&&!h.scheduler.enabled;
  });
  assert.equal((await response(url+"/api/company/command-center")).status,401);
  const login=await response(url+"/api/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({username:env.MIOOS_USERNAME,password:env.MIOOS_PASSWORD})});
  assert.equal(login.status,200);
  const raw=login.headers.get("set-cookie");
  assert.match(raw??"",/; Secure\b/);
  const cookie=raw.split(";")[0];
  const headers={cookie};
  await until(async()=>{
    const r=await response(url+"/api/runtime/status",{headers});
    assert.equal(r.status,200);
    const worker=await r.json();
    return worker.status==="running"&&Date.parse(worker.lastHeartbeat)>=since;
  });
  const result=await response(url+"/api/company/command-center",{headers});
  assert.equal(result.status,200);
  const view=await result.json();
  assert.equal(view.stopState,"paused");
  assert.equal((await response(url+"/api/pilot/solutions-workbench")).status,401);
  const opportunities=url+"/api/pilot/opportunities";
  assert.equal((await response(opportunities)).status,401);
  assert.equal((await response(opportunities,{headers})).status,200);
  const readiness=url+"/api/pilot/readiness";
  assert.equal((await response(readiness)).status,401);
  const local=(await (await response(readiness,{headers})).json()).divisions;
  assert.equal(local.length,4);
  if(smoke)assert.ok(local.every(item=>item.state==="model_missing"));
  if(smoke){
    const snapshot=await (await response(url+"/api/pilot/opportunities",{headers})).json();
    assert.equal(snapshot.market,null);
    assert.ok(!snapshot.items.some(item=>item.source.scope==="public-market"));
  }
  const lab=url+"/api/pilot/division-lab?division=mio-media";
  assert.equal((await response(lab)).status,401);
  assert.equal((await response(lab,{method:"POST",headers})).status,403);
  if(smoke)assert.deepEqual(await (await response(lab,{headers})).json(),{enabled:false,jobs:[]});
  const workbench=url+"/api/pilot/solutions-workbench";
  assert.equal((await response(workbench,{headers})).status,200);
  assert.equal((await response(workbench,{method:"POST",headers})).status,403);
  if(smoke){
    assert.equal((await (await response(workbench,{headers})).json()).enabled,false);
    const caseHeaders={...headers,"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"solutions-workbench","content-type":"application/json"};
    const change=body=>response(workbench,{method:"POST",headers:caseHeaders,body:JSON.stringify(body)});
    const snapshot=await (await response(workbench,{headers})).json();
    const list={cases:snapshot.cases.filter(item=>item.notes.label==="Proefcase zonder persoonsgegevens")};
    const notes={label:"Proefcase zonder persoonsgegevens",source:"Proefgesprek",problem:"Handleidingen raken kwijt.",
      evidence:"De handleiding ontbrak bij twee leveringen.",impact:"Klanten moeten nabellen.",success:"Iedere levering bevat automatisch een handleiding.",questions:""};
    if(!list.cases.length){
      assert.equal((await change({action:"save",notes:{...notes,questions:"Wat is het juiste document?"},confirmed:true})).status,422);
      const draft=await change({action:"save",notes,confirmed:false});
      assert.equal(draft.status,201);
      const stored=(await draft.json()).case;
      const reviewUrl=workbench+"?"+new URLSearchParams({reviewId:stored.id,revision:String(stored.revision)});
      assert.equal((await response(reviewUrl)).status,401);
      assert.equal((await response(reviewUrl,{headers})).status,409);
      const blockerUrl=workbench+"?"+new URLSearchParams({blockerId:stored.id,revision:String(stored.revision)});
      assert.equal((await response(blockerUrl)).status,401);
      assert.equal((await response(blockerUrl,{headers})).status,409);

      const dossier=await (await response(opportunities,{headers})).json();
      assert.equal(dossier.decisions,0);
      assert.equal(dossier.items.find(item=>item.reference===stored.id).source.observation,notes.evidence);
      assert.equal(dossier.items.find(item=>item.reference===stored.id).receivedPaymentCents,null);
      assert.equal((await change({action:"propose",id:stored.id,revision:stored.revision})).status,409);
      const verified=await change({action:"save",id:stored.id,revision:stored.revision,notes,confirmed:true});
      const item=(await verified.json()).case;
      assert.equal(item.confirmed,true);
      assert.equal((await change({action:"approve-build",id:item.id,revision:item.revision,
        scope:"Maak een eerste versie met fictieve gegevens.",approved:true})).status,409);
      assert.equal((await change({action:"propose",id:item.id,revision:item.revision})).status,503);
    }else{
      assert.equal(list.cases.length,1);
      assert.equal(list.cases[0].notes.evidence,notes.evidence);
      assert.equal(list.cases[0].confirmed,true);
    }
  }
  if(smoke)await verifyScout(url,headers);
  assert.equal(view.divisions.length,4);
  assert.equal((await response(url+"/api/autonomy/status",{method:"POST",headers:{...headers,"content-type":"application/json"},body:'{"paused":false}'})).status,423);
  if(cleanSmoke){
    const read=async path=>{
      const result=await response(url+path,{headers});
      assert.equal(result.status,200,path);
      return result.json();
    };
    assert.deepEqual(view.approvals,{total:0,items:[]});
    assert.deepEqual(view.queue,{total:0,counts:{queued:0,running:0,blocked:0,completed:0},items:[]});
    const strategy=await read("/api/company/dashboard");
    assert.equal(strategy.revenue.total,0);
    assert.equal(strategy.revenue.potential,0);
    assert.deepEqual(strategy.revenue.entries,[]);
    assert.equal(strategy.approvals.pendingCount,0);
    assert.equal(strategy.opportunities.totalActive,0);
    assert.equal(strategy.projects.count,0);
    assert.deepEqual(await read("/api/workforce-approvals?status=pending"),[]);
    const approval=await response(url+"/api/workforce-approvals/clean-smoke-no-record",{
      method:"PATCH",headers:{...headers,"content-type":"application/json"},body:'{"status":"approved"}',
    });
    assert.equal(approval.status,423);
    assert.equal((await approval.json()).code,"PILOT_READ_ONLY");
    assert.deepEqual(await read("/api/drafts?limit=50"),[]);
    assert.deepEqual((await read("/api/pilot/solutions-workbench")).cases,[]);
    assert.deepEqual((await read("/api/pilot/opportunities")).items,[]);
    const demo=url+"/api/pilot/solutions-rehearsal";
    assert.equal((await response(demo,{headers})).status,404);
    assert.equal((await response(demo,{method:"POST",headers:{...headers,"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"solutions-rehearsal"}})).status,404);
    console.log("Clean start verified: no business records or revenue and the fictional rehearsal is unavailable.");
  }
  if(smoke){
    assert.equal(view.queue.counts.queued,1);
    assert.ok(view.approvals.items.some(row=>row.title==="Pilot smoke: interne beoordeling"));
    const rehearsal=url+"/api/pilot/solutions-rehearsal";
    assert.equal((await response(rehearsal,{method:"POST",headers})).status,403);
    assert.equal((await response(rehearsal,{method:"POST",headers:{"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"solutions-rehearsal"}})).status,401);
    const run=()=>response(rehearsal,{method:"POST",headers:{...headers,"sec-fetch-site":"same-origin","X-MioOS-Pilot-Action":"solutions-rehearsal"}});
    const [first,second]=await Promise.all([run(),run()]);
    assert.ok(first.ok&&second.ok);
    const [{result:initial},{result:repeated}]=await Promise.all([first.json(),second.json()]);
    assert.equal(initial.founderReviewId,repeated.founderReviewId);
    assert.equal(initial.checks.foundConflicts,1);
    assert.equal(initial.steps.length,5);
    assert.equal(initial.solution.title,"Reserveringscheck vóór bevestiging");
    assert.equal(initial.solution.workflow.length,3);
    assert.match(initial.solution.notBuilt,/niet aangesloten/);
    const final=await (await response(url+"/api/company/command-center",{headers})).json();
    assert.equal(final.approvals.items.filter(item=>item.id===initial.founderReviewId).length,1);
    assert.equal(final.approvals.total,2);
    const held=await (await response(rehearsal,{headers})).json();
    assert.equal(held.result.founderReviewId,initial.founderReviewId);
    console.log("Offline rehearsal: five steps, one review, idempotent and readable after restart.");
  }
}
async function start(env,port,localModel,autoresearch,labs,ted,osm) {
  const nodes=[child(["--import","tsx","runtime/runtime-worker.ts"],env),child(["node_modules/next/dist/bin/next","start","--hostname",socketHost,"--port",String(port)],localModel?{...env,MIOOS_PILOT_LOCAL_MODEL:localModel,MIOOS_PILOT_AUTORESEARCH:String(autoresearch),MIOOS_PILOT_LAB_DIVISIONS:labs}:env)];
  if(localModel&&(autoresearch||labs))nodes.push(child(["--import","tsx","scripts/pilot-solutions-worker.ts"],{PATH:env.PATH,HOME:env.HOME,NODE_ENV:env.NODE_ENV,DATABASE_URL:env.DATABASE_URL,MIOOS_PILOT:"true",MIOOS_PILOT_LOCAL_MODEL:localModel,MIOOS_PILOT_AUTORESEARCH:String(autoresearch),MIOOS_PILOT_LAB_DIVISIONS:labs,MIOOS_PILOT_BOOT_ID:env.MIOOS_PILOT_BOOT_ID}));
  if(ted||osm){
    // Respect the operator's network and CA settings, without forwarding application credentials.
    const transport=Object.fromEntries(["NODE_USE_ENV_PROXY","HTTPS_PROXY","HTTP_PROXY","NO_PROXY","https_proxy","http_proxy","no_proxy","NODE_EXTRA_CA_CERTS","SSL_CERT_FILE"]
      .filter(key=>process.env[key]!==undefined).map(key=>[key,process.env[key]]));
    if(ted) nodes.push(child(["--import","tsx","scripts/pilot-solutions-market.ts"],{...transport,PATH:env.PATH,HOME:env.HOME,NODE_ENV:env.NODE_ENV,DATABASE_URL:env.DATABASE_URL,MIOOS_PILOT:"true",MIOOS_PILOT_TED:"true",...(env.MIOOS_PILOT_TED_QUALIFY?{MIOOS_PILOT_TED_QUALIFY:"true",MIOOS_PILOT_LOCAL_MODEL:localModel}:{})}));
    if(osm) nodes.push(child(["--import","tsx","scripts/pilot-solutions-directory.ts"],{...transport,PATH:env.PATH,HOME:env.HOME,NODE_ENV:env.NODE_ENV,DATABASE_URL:env.DATABASE_URL,MIOOS_PILOT:"true",MIOOS_PILOT_OSM:"true",...(env.MIOOS_PILOT_SITE_CHECK?{MIOOS_PILOT_SITE_CHECK:"true"}:{})}));
  }
  return nodes;
}
async function main() {
  for(const file of [".env",".env.local",".env.production",".env.production.local"]){
    if(existsSync(join(root,file))) throw new Error(`Pilot requires a clean checkout: move ${file} outside it.`);
  }
  if(!existsSync(join(root,".next","BUILD_ID"))) throw new Error("Run npm run build before starting the pilot.");
  const username=temporary?defaults.user:process.env.MIOOS_USERNAME;
  const password=temporary?defaults.password:process.env.MIOOS_PASSWORD;
  const secret=temporary?defaults.secret:process.env.SESSION_SECRET;
  if(!username||!password||password.length<16||!secret||secret.length<32) throw new Error("Set MIOOS_USERNAME, MIOOS_PASSWORD (16+ characters), and SESSION_SECRET (32+ characters) outside the checkout.");
  const data=temporary?(temp=mkdtempSync(join(tmpdir(),"mioos-pilot-"))):(process.env.MIOOS_PILOT_DATA_DIR??join(homedir(),".local","share","mioos-pilot"));
  const database=prepare(data);
  const env={PATH:process.env.PATH??"",HOME:homedir(),NODE_ENV:"production",NEXT_TELEMETRY_DISABLED:"1",DATABASE_URL:`file:${database}`,MIOOS_PILOT:"true", MIOOS_PILOT_BOOT_ID:randomBytes(16).toString("hex"), MIOOS_PILOT_FIXTURE:String(smoke),MIOOS_USERNAME:username,MIOOS_PASSWORD:password,SESSION_SECRET:secret,RUNTIME_INTERVAL_MS:temporary?"1000":"60000"};
  // Opt in to a local model for the web process only. No provider keys are forwarded.
  const localModel=process.env.MIOOS_PILOT_LOCAL_MODEL;
  if(!temporary&&localModel){
    if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,80}$/.test(localModel))throw new Error("Invalid MIOOS_PILOT_LOCAL_MODEL.");
  }
  const port=temporary?await freePort():Number(process.env.MIOOS_PILOT_PORT??"3100");
  if(!Number.isInteger(port)||port<1024||port>65535) throw new Error("Invalid MIOOS_PILOT_PORT.");
  const run=args=>execFileSync(process.execPath,args,{cwd:root,env,stdio:"inherit"});
  const url=`http://${socketHost}:${port}`;
  if(existsSync(database)) {
    // Reuse the pilot DB without implicitly applying new schema on restart.
    run(["--import","tsx","scripts/pilot-bootstrap.ts"]);
  } else {
    run(["node_modules/prisma/build/index.js","db","push","--skip-generate"]);
    run(["--import","tsx","scripts/pilot-bootstrap.ts"]);
  }
  const ted=!temporary&&process.env.MIOOS_PILOT_TED==="true",osm=!temporary&&process.env.MIOOS_PILOT_OSM==="true";
  if(osm)env.MIOOS_PILOT_OSM="true";
  if(osm&&process.env.MIOOS_PILOT_SITE_CHECK==="true")env.MIOOS_PILOT_SITE_CHECK="true";
  if(ted)env.MIOOS_PILOT_TED="true";
  if(ted&&localModel&&process.env.MIOOS_PILOT_TED_QUALIFY==="true")env.MIOOS_PILOT_TED_QUALIFY="true";
  for(let round=1;round<=(temporary?2:1);round++){
    const since=Date.now();
    const labs=temporary?"":(process.env.MIOOS_PILOT_LAB_DIVISIONS??"").split(",").map(x=>x.trim()).filter(x=>["mio-media","mio-commerce","mio-capital"].includes(x)).join(",");
    const nodes=await start(env,port,temporary?undefined:localModel,!temporary&&process.env.MIOOS_PILOT_AUTORESEARCH==="true"&&!!localModel,labs,ted,osm);
    try {
      const premature=Promise.race(nodes.map(n=>n.done)).then(({code,signal})=>{
        if(!stopping)throw new Error(`Pilot process exited before expected shutdown (${signal??code}).`);
      });
      await Promise.race([verify(url,env,since),premature]);
      console.log(temporary?`Pilot smoke ${round}/2 succeeded: auth, dashboard, SQLite, worker heartbeat, read-only gate.`:`MioOS pilot ready on ${url}; use HTTPS for browser login. Business execution remains off.`);
      if(!temporary) await premature;
    }finally{await stop(nodes);}
  }
}
main().catch(error=>{if(!stopping){console.error(error);process.exitCode=1;}}).finally(()=>{
  if(lock) rmSync(lock,{recursive:true,force:true});
  if(temp) rmSync(temp,{recursive:true,force:true});
});
