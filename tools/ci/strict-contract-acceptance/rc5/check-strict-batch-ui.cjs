'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix=fs.readFileSync(path.resolve(__dirname,'../bridge.cjs'),'utf8').split("const readline=require('node:readline');")[0];
const body=String.raw`
const code=fs.readFileSync(process.argv[2],'utf8'),admin=fs.readFileSync(process.argv[3],'utf8');
assert.equal(hash(code),process.argv[4]);assert.equal(hash(admin),process.argv[5]);
const helper=admin.slice(admin.indexOf('// Product-batch only:'),admin.indexOf('function batchAddDialog() {'));
assert(helper.includes('batchStrictRun53919'));
let checks=0,n=9800;
const check=(v,m)=>{assert.ok(v,m);checks++};
const item={tab:BRAND,category:CAT,name:'QA_ONLY NEW',spec:'100g',price:'10',status:'下架'},items=()=>[structuredClone(item)],key='maodo-admin-batch-pending-v1';
const count=f=>f.rows('products',BRAND).filter(x=>x[3]===item.name).length;
const shared=()=>({storage:new Map(),busy:false});
function client(f,b,{confirmValue=true,wrap=null,storageFault='',noLocks=false}={}){
 const calls=[];
 const context=vm.createContext({
  navigator:noLocks?{}:{locks:{request:async(name,opt,fn)=>{assert.equal(name,'maodo-admin-batch-v1');assert.deepEqual(JSON.parse(JSON.stringify(opt)),{mode:'exclusive',ifAvailable:true});if(b.busy)return fn(null);b.busy=true;try{return await fn({name})}finally{b.busy=false}}}},
  crypto:{randomUUID:()=>uid(++n)},
  localStorage:{getItem:k=>{if(storageFault==='read')throw Error('read');return b.storage.has(k)?b.storage.get(k):null;},setItem:(k,v)=>{if(storageFault==='write')throw Error('write');if(storageFault!=='ignore')b.storage.set(k,v);},removeItem:k=>{if(storageFault==='remove')throw Error('remove');b.storage.delete(k)}},
  productMediaCall:async(method,...args)=>{const data=JSON.parse(JSON.stringify(args));calls.push({method,args:data});return wrap?wrap(method,data,()=>f.call(method,...data)):f.call(method,...data)},
  confirm:()=>confirmValue,
  qaItems:items()
 });
 vm.runInContext(helper,context);
 return {calls,run:retry=>vm.runInContext('batchStrictRun53919(qaItems,'+retry+')',context)};
}
const num=(c,m)=>c.calls.filter(x=>x.method===m).length;
async function reject(p,re){await assert.rejects(p,re);checks++}
return (async()=>{
{
 const f=fixture(code),b=shared();let postLost=true;
 const c=client(f,b,{wrap:(m,args,run)=>{const r=run();if(m==='batchAddMixed53919'&&postLost){postLost=false;throw Error('lost after commit')}return r}});
 await reject(c.run(false),/結果待核對/);
 check(count(f)===1&&b.storage.has(key),'lost result retains exact envelope');
 const pending=b.storage.get(key),first=c.calls.find(x=>x.method==='batchAddMixed53919').args[0];
 check(JSON.stringify(first)===pending,'stored envelope equals actual POST');
 const reload=client(f,b);
 await reject(reload.run(false),/先前批次尚未確認/);check(num(reload,'batchAddMixed53919')===0,'new batch refused before RPC');
 const result=await reload.run(true);check(result.acknowledged&&count(f)===1&&!b.storage.has(key),'reload exact retry ack no duplicates');
 check(JSON.stringify(reload.calls.find(x=>x.method==='batchAddMixed53919').args[0])===pending,'exact identity replay');
}
{
 const f=fixture(code),b=shared();const c=client(f,b,{confirmValue:false});
 await reject(c.run(false),/尚未確認/);check(count(f)===1&&b.storage.has(key)&&num(c,'batchAddAcknowledge53919')===0,'visible person acknowledgment required');
 const other=client(f,b);f.signed('qa.two@example.test');await reject(other.run(true),/管理者已變更/);check(num(other,'batchAddMixed53919')===0,'account switch no POST');
 f.signed('qa.one@example.test');f.props.set('QA_PROJECT','different');const changed=client(f,b);await reject(changed.run(true),/管理者已變更/);check(num(changed,'batchAddMixed53919')===0,'authority switch no POST');
 f.props.delete('QA_PROJECT');const clearedDevice=client(f,shared());await reject(clearedDevice.run(false),/伺服器已有待核對批次/);check(num(clearedDevice,'batchAddMixed53919')===0,'server durable claim blocks new device/storage loss');
 check((await client(f,b).run(true)).acknowledged&&count(f)===1,'same actor exact repair');
}
{
 const f=fixture(code),b=shared(),c=client(f,b,{wrap:(m,args,run)=>{const r=run();if(m==='batchAddAcknowledge53919')throw Error('ack lost');return r}});
 await reject(c.run(false),/確認結果不明/);check(count(f)===1&&b.storage.has(key),'ack lost retains pending');
 check((await client(f,b).run(true)).acknowledged&&count(f)===1&&!b.storage.has(key),'ack recovery no duplicate');
}
{
 const f=fixture(code),b=shared(),c=client(f,b,{wrap:(m,args,run)=>{const r=run();return m==='batchAddMixed53919'?{...r,requestId:uid(2)}:r}});
 await reject(c.run(false),/收據無法核對/);check(count(f)===1&&num(c,'batchAddAcknowledge53919')===0&&b.storage.has(key),'malformed success no ack or clear');
}
{
 const f=fixture(code),b=shared(),c=client(f,b,{wrap:(m,args,run)=>{const r=run();return m==='batchAddAcknowledge53919'?{...r,skus:['M99-9999']}:r}});
 await reject(c.run(false),/確認收據無法核對/);check(count(f)===1&&b.storage.has(key),'ACK SKU mismatch does not clear');
 check((await client(f,b).run(true)).acknowledged&&count(f)===1,'exact prior receipt safely recovers ACK mismatch');
}
for(const fault of ['read','write','ignore']){
 const f=fixture(code),b=shared(),c=client(f,b,{storageFault:fault});
 await reject(c.run(false),/儲存無法核對|無法保存原批次/);check(!f.committed.length&&num(c,'batchAddMixed53919')===0,'storage failure no write');
}
{
 const f=fixture(code),b=shared(),c=client(f,b,{storageFault:'remove'});await reject(c.run(false),/本機紀錄未能清除/);
 check(count(f)===1&&b.storage.has(key),'confirmed server but storage retained');
 check((await client(f,b).run(true)).acknowledged&&count(f)===1&&!b.storage.has(key),'idempotent cleanup retry');
}
{
 const f=fixture(code),b=shared(),c=client(f,b,{noLocks:true});await reject(c.run(false),/無法安全保存/);check(c.calls.length===0,'no cross-tab lock no write');
 const old=client(f,b,{wrap:(m)=>{if(m==='batchAddBinding53919')return undefined;throw Error('unexpected write')}});
 await reject(old.run(false),/服務版本無法核對/);check(!f.committed.length,'legacy binding missing no write');
}
{
 const f=fixture(code),b=shared();let unblock;
 const held=new Promise(resolve=>unblock=resolve);
 const first=client(f,b,{wrap:async(m,args,run)=>{if(m==='batchAddBinding53919')await held;return run()}});
 const second=client(f,b);const running=first.run(false);
 await reject(second.run(false),/另一個分頁/);check(second.calls.length===0,'cross-tab collision refuses before RPC');
 unblock();check((await running).acknowledged&&count(f)===1,'one tab creates one batch');
}
console.log(JSON.stringify({checks,source:hash(code),admin:hash(admin),actualIframe:false,actualBrowser:false,actualGoogle:false,actualNetwork:0}));
})()
`;
new Function('require','Buffer','structuredClone',prefix+'\n'+body)(require,Buffer,structuredClone).catch(e=>{console.error(e);process.exitCode=1});
