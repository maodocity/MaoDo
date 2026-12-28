'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix=fs.readFileSync(path.resolve(__dirname,'../bridge.cjs'),'utf8').split("const readline=require('node:readline');")[0];
const body=String.raw`
const code=fs.readFileSync(process.argv[2],'utf8');assert.equal(hash(code),process.argv[3]);
let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++};
const key='ORDER_CLEANUP_TRIGGER_REGISTRY_V1', legacy=['orderCleanupEdit','orderCleanupChange','orderCleanupOpen','orderCleanupTimer'], priv=legacy.map(s=>s+'_');
function triggerFixture(){
 const f=fixture(code);let effective='qa.one@example.test',seq=0,createFailsAt=0,deleteFails=false;
 const triggers=legacy.map((name,i)=>({getHandlerFunction:()=>name,getUniqueId:()=>String(i+1)}));
 f.ctx.Session.getEffectiveUser=()=>({getEmail:()=>effective});
 f.ctx.ScriptApp.getProjectTriggers=()=>triggers.slice();
 f.ctx.ScriptApp.newTrigger=name=>{const builder={forSpreadsheet:id=>{assert.equal(id,'orders');return builder},onEdit:()=>builder,onChange:()=>builder,onOpen:()=>builder,timeBased:()=>builder,everyMinutes:n=>{assert.equal(n,1);return builder},create:()=>{
  seq++;if(seq===createFailsAt)throw Error('synthetic trigger quota');
  const t={getHandlerFunction:()=>name,getUniqueId:()=>String(100+seq)};triggers.push(t);return t;
 }};return builder;};
 f.ctx.ScriptApp.deleteTrigger=t=>{if(deleteFails)throw Error('synthetic delete failure');const i=triggers.indexOf(t);assert(i>=0);triggers.splice(i,1);};
 return {f,triggers,setEffective:v=>{effective=v},createFail:v=>{createFailsAt=v},deleteFail:v=>{deleteFails=v}};
}
const orphan=f=>{f.rows('orders','訂單明細').push(['MD20261211-9999',A,BRAND,'Alpha','100g',1,10,10]);};
const noWrite=f=>f.committed.length===0&&f.rows('orders','訂單明細').length===2&&!f.props.has('ORDER_SYNC_LAST');
const event=(r,h,extra={})=>({triggerUid:r.ids[h],...extra});
{
 const {f}=triggerFixture();orphan(f);
 for(const actor of ['', 'qa.unlisted@example.test','qa.one@example.test']){
  f.signed(actor);for(const name of legacy){check(f.call(name,{triggerUid:'legacy'})===false,'public inactive');check(noWrite(f),'no public write');}
 }
 f.signed('');for(const name of ['checkSetup','showOrderSyncTime','checkOrderConsistency','setupPublicStock','installOrderCleanup']){assert.throws(()=>f.call(name),/未授權/);checks++}
 f.signed('qa.one@example.test');f.props.set('PRODUCTION_ADMIN_WRITES','no');for(const name of ['setupPublicStock','installOrderCleanup','archiveNow']){assert.throws(()=>f.call(name),/尚未開放寫入/);checks++}
}
{
 const {f,triggers,setEffective}=triggerFixture();orphan(f);f.signed('qa.two@example.test');
 assert.throws(()=>f.call('installOrderCleanup'),/擁有者/);checks++;
 check(triggers.length===4&&!f.props.has(key)&&noWrite(f),'secondary cannot install as owner');
 f.signed('qa.one@example.test');f.call('installOrderCleanup');let r=JSON.parse(f.props.get(key));
 check(triggers.length===4&&triggers.every(t=>priv.includes(t.getHandlerFunction())),'four new private registered only');
 check(Object.values(r.ids).length===4&&r.orderId==='orders'&&/^[a-f0-9]{64}$/.test(r.ownerTag),'registry exact');
 f.signed('');for(const h of priv){check(f.call(h,{triggerUid:'unknown'})===false,'wrong uid refused');check(noWrite(f),'no writes');}
 f.props.set('PRODUCTION_ADMIN_WRITES','no');check(f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'))===false&&noWrite(f),'private trigger frozen');
 f.props.set('PRODUCTION_ADMIN_WRITES','yes');setEffective('qa.unlisted@example.test');
 check(f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'))===false&&noWrite(f),'revoked effective owner blocked');
 setEffective('qa.two@example.test');check(f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'))===false&&noWrite(f),'other admin not bound owner');
 setEffective('qa.one@example.test');
 f.props.set('ADMIN_EMAILS','qa.two@example.test');check(f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'))===false&&noWrite(f),'removed owner blocked');
 f.props.set('ADMIN_EMAILS','qa.one@example.test,qa.two@example.test');f.props.set('ORDER_SHEET_ID','alternate');
 check(f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'))===false&&noWrite(f),'workbook mismatch blocked');
 f.props.set('ORDER_SHEET_ID','orders');
 f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'));
 check(f.committed.length===1&&f.rows('orders','訂單明細').length===1&&f.rows('orders','明細刪除備份').length===2,'actual owner private trigger with blank active identity works');
 f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'));check(f.committed.length===1,'repeat owner event idempotent on cleaned row');
 f.signed('qa.one@example.test');f.call('installOrderCleanup');const next=JSON.parse(f.props.get(key));check(Object.values(next.ids).every(x=>!Object.values(r.ids).includes(x)),'migration rotates ids');
 f.signed('');check(f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'))===false,'old private id inert');
 f.props.set(key,'bad-json');check(f.call('orderCleanupOpen_',event(next,'orderCleanupOpen_'))===false,'malformed registry denies');
}
{
 const {f,triggers,createFail}=triggerFixture();orphan(f);createFail(3);
 assert.throws(()=>f.call('installOrderCleanup'),/quota/);checks++;
 check(triggers.length===4&&triggers.every(t=>legacy.includes(t.getHandlerFunction()))&&!f.props.has(key),'partial migration cleans new triggers, old inert');
 check(noWrite(f),'migration failure no order changes');
}
{
 const {f,triggers,deleteFail}=triggerFixture();orphan(f);deleteFail(true);f.call('installOrderCleanup');
 const r=JSON.parse(f.props.get(key));check(triggers.length===8,'post-publication delete failure leaves inert legacy');
 f.signed('');for(const h of legacy)check(f.call(h,{triggerUid:'1'})===false,'legacy no-op');
 check(noWrite(f),'leftovers do not mutate');f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'));check(f.committed.length===1,'new set active despite cleanup failure');
}
{
 const {f,triggers}=triggerFixture();orphan(f);const originalSet=f.props.set.bind(f.props);
 f.props.set=(k,v)=>{if(k===key){originalSet(k,v);throw Error('synthetic registry response lost');}return originalSet(k,v)};
 assert.throws(()=>f.call('installOrderCleanup'),/response lost/);checks++;
 const r=JSON.parse(f.props.get(key));check(triggers.length===8,'postcommit response lost preserves selected new set');
 f.signed('');f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'));check(f.committed.length===1,'selected set works after unknown response');
}
{
 const {f,triggers}=triggerFixture();orphan(f);const originalSet=f.props.set.bind(f.props);
 f.props.set=(k,v)=>{if(k===key)throw Error('synthetic registry prewrite error');return originalSet(k,v)};
 assert.throws(()=>f.call('installOrderCleanup'),/prewrite/);checks++;
 check(triggers.length===4&&!f.props.has(key)&&noWrite(f),'registry prewrite failure removes staged set');
}
{
 const {f}=triggerFixture();orphan(f);f.call('archiveNow');check(f.committed.length>=1&&f.rows('orders','訂單明細').length===1,'authenticated manual archive button still works');
}
{
 // Recheck trigger registry after lock acquisition: invalidate an event between initial authorization and actual writes.
 const {f}=triggerFixture();orphan(f);f.call('installOrderCleanup');const r=JSON.parse(f.props.get(key));f.signed('');
 const getLock=f.ctx.LockService.getScriptLock;
 f.ctx.LockService.getScriptLock=()=>{const lock=getLock(),wait=lock.waitLock;lock.waitLock=()=>{wait();f.props.delete(key)};return lock;};
 f.call('orderCleanupOpen_',event(r,'orderCleanupOpen_'));check(noWrite(f),'registry changed at lock acquisition, no write');
}
for(const h of ['orderCleanupEdit_','orderCleanupChange_','orderCleanupTimer_']){
 const {f}=triggerFixture();orphan(f);f.call('installOrderCleanup');const r=JSON.parse(f.props.get(key));f.signed('');
 if(h==='orderCleanupEdit_'){
  f.ctx.qaEvent={triggerUid:r.ids[h],range:{getSheet:()=>({getName:()=>'訂單總表'}),getColumn:()=>1,getLastRow:()=>2}};
  vm.runInContext('orderCleanupEdit_(qaEvent)',f.ctx);
 }else f.call(h,event(r,h,h==='orderCleanupChange_'?{changeType:'REMOVE_ROW'}:{}));
 check(f.committed.some(x=>x.db==='orders')&&f.rows('orders','訂單明細').length===1,'valid owner '+h+' executes maintenance');
}
console.log(JSON.stringify({checks,source:hash(code),actualRpcExposure:'UNVERIFIED',actualTriggerRuntime:'UNVERIFIED',network:0,realOrders:0}));
`;
new Function('require','Buffer','structuredClone',prefix+'\n'+body)(require,Buffer,structuredClone);
