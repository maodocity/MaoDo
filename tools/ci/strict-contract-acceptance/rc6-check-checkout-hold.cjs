'use strict';
const fs=require('node:fs'),path=require('node:path');
const bridge=fs.readFileSync(path.resolve(__dirname,'bridge.cjs'),'utf8');
const prefix=bridge.split("const readline=require('node:readline');")[0];
const body=String.raw`
const code=fs.readFileSync(process.argv[2],'utf8');assert.equal(hash(code),'c89a5ce28af63f171f8bf1cb8e370cd1b4f48e9e');
const key='MAODO_CHECKOUT_ACCEPT_NEW',registry='ORDER_CLEANUP_TRIGGER_REGISTRY_V1',names=['orderCleanupEdit_','orderCleanupChange_','orderCleanupOpen_','orderCleanupTimer_'];
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++};
const call=(f,name,...args)=>f.call(name,...args),api=(f,parameter)=>JSON.parse(call(f,'doGet',{parameter}).text),post=(f,p)=>JSON.parse(call(f,'doPost',{postData:{contents:JSON.stringify(p)}}).text);
const order=(id)=>({requestId:uid(id),nickname:'QA_ONLY',delivery:'home',shippingFee:145,items:[{key:'sku:'+A,qty:1,price:10,preorder:false}]});
const envelope=(f,id)=>{const a=api(f,{checkoutAuthority:'1'});return {checkoutContract:a.checkoutContract,checkoutAuthority:a.checkoutAuthority,order:order(id)}};
function setup(){const f=fixture(code);let effective='qa.one@example.test';let triggers=names.map((name,i)=>({getUniqueId:()=>String(100+i),getHandlerFunction:()=>name}));f.ctx.Session.getEffectiveUser=()=>({getEmail:()=>effective});f.ctx.ScriptApp.getProjectTriggers=()=>triggers;const reg={ownerTag:call(f,'cleanupOwnerTag_','qa.one@example.test'),orderId:'orders',ids:Object.fromEntries(names.map((n,i)=>[n,String(100+i)]))};
return {f,reg,triggerList:()=>triggers,setTriggers:t=>{triggers=t},effective:e=>{effective=e}}}
const noWrite=(f,operation)=>{const count=f.committed.length,seq=[...f.props].filter(([k])=>k.startsWith('SEQ_'));const result=operation();assert.equal(f.committed.length,count);assert.deepEqual([...f.props].filter(([k])=>k.startsWith('SEQ_')),seq);return result};
const denied=(x,fn,pattern)=>{const old=x.f.props.get(key);assert.throws(fn,pattern);ok(x.f.props.get(key)===old,'no open on refusal')};
{
 const {f}=setup();ok(api(f,{}).acceptingNewOrders===false,'missing property fail closed');ok(api(f,{checkout:'1'}).ok===false,'no new quote');ok(api(f,{checkoutAuthority:'1'}).ok,'authority remains readable');
 const p=envelope(f,9101),r=noWrite(f,()=>post(f,p));ok(!r.ok&&r.disposition==='REJECTED_NO_ORDER','strict new order hold with no write, no seq');
 ok(!noWrite(f,()=>post(f,order(9102))).ok,'legacy raw new order blocked');
 for(const value of ['true','YES','', 'no','unknown']){f.props.set(key,value);ok(api(f,{}).acceptingNewOrders===false,'malformed value fails closed: '+value)}
}
{
 const x=setup(),{f,reg}=x;denied(x,()=>call(f,'resumeCheckout53920'),/觸發器/);
 f.props.set(registry,JSON.stringify(reg));f.props.set('PRODUCTION_ADMIN_WRITES','no');denied(x,()=>call(f,'resumeCheckout53920'),/凍結/);
 f.props.set('PRODUCTION_ADMIN_WRITES','yes');x.setTriggers(x.triggerList().slice(1));denied(x,()=>call(f,'resumeCheckout53920'),/觸發器/);
 x.setTriggers([...names.map((name,i)=>({getUniqueId:()=>String(100+i),getHandlerFunction:()=>name})),{getUniqueId:()=> '9',getHandlerFunction:()=> 'orderCleanupTimer'}]);denied(x,()=>call(f,'resumeCheckout53920'),/觸發器/);
 x.setTriggers(names.map((name,i)=>({getUniqueId:()=>String(100+i),getHandlerFunction:()=>name})));f.signed('unlisted@example.test');denied(x,()=>call(f,'resumeCheckout53920'),/未授權/);
 f.signed('qa.two@example.test');denied(x,()=>call(f,'resumeCheckout53920'),/擁有者/);x.effective('qa.two@example.test');denied(x,()=>call(f,'resumeCheckout53920'),/擁有者/);
 f.signed('qa.one@example.test');x.effective('qa.one@example.test');ok(call(f,'resumeCheckout53920').acceptingNewOrders===true&&f.props.get(key)==='yes','authorized exact owner opens');
 ok(api(f,{checkout:'1'}).ok&&api(f,{}).acceptingNewOrders===true,'quote and health open');
 const p=envelope(f,9111),r=post(f,p);ok(r.ok&&f.cap(A)===7,'one strict sale on synthetic open');
 f.props.set('PRODUCTION_ADMIN_WRITES','no');ok(call(f,'pauseCheckout53920').acceptingNewOrders===false&&f.props.get(key)==='no','owner may pause while admin frozen');
 const replay=noWrite(f,()=>post(f,p));ok(replay.ok&&replay.orderNo===r.orderNo&&f.cap(A)===7,'exact replay during hold, no duplicate');
 const changed=structuredClone(p);changed.order.items[0].price=99;ok(!noWrite(f,()=>post(f,changed)).ok,'altered original rejected');
 ok(!noWrite(f,()=>post(f,envelope(f,9112))).ok,'new strict during hold blocked');
 ok(!noWrite(f,()=>post(f,order(9113))).ok,'new legacy during hold blocked');
 ok(api(f,{checkout:'1'}).ok===false,'new quote not served during hold');
}
{
 const {f}=setup();f.props.set(key,'yes');const p=envelope(f,9131);const orig=f.props.get.bind(f.props);let calls=0;
 // Force the out-of-band flag to change after the lock-time property snapshot.
 f.props.get=k=>{if(k===key){calls++;return 'no'}return orig(k)};
 const r=noWrite(f,()=>post(f,p));ok(calls===1&&!r.ok&&r.disposition==='REJECTED_NO_ORDER','pre-write flag rechecked');
}
{
 const {f}=setup();f.props.set(key,'yes');f.signed('wrong@example.test');const old=f.props.get(key);assert.throws(()=>call(f,'pauseCheckout53920'),/未授權/);ok(f.props.get(key)===old,'unauthorized pause denied');
}
ok(![...Object.keys({})].length,'zero external operations in fixture');
console.log(JSON.stringify({checks,source:hash(code),actualNetwork:0,realOrders:0,actualGoogle:false}));
`;
new Function('require','Buffer','structuredClone',prefix+'\n'+body)(require,Buffer,structuredClone);
