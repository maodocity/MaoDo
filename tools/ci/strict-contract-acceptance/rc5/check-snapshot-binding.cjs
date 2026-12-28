'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
if(process.argv.length!==3)throw Error('expected isolated candidate path');
const bridge=fs.readFileSync(path.join(__dirname,'../bridge.cjs'));
if(crypto.createHash('sha1').update('blob '+bridge.length+'\0').update(bridge).digest('hex')!=='94e298e7c8397dca2a3eb2da226f457f8048abba')throw Error('unexpected bridge fixture');
const prefix=bridge.toString('utf8').split("const readline=require('node:readline');")[0];
const body=String.raw`
const rc2=fs.readFileSync(require('node:path').resolve(process.argv[2]),'utf8');
assert.equal(hash(rc2),'fea2f450028ce53f30cfeaf10612ec0d0cf50699');
let checks=0;const pass=(v,m)=>{assert.ok(v,m);checks++};
const api=(f,parameter)=>JSON.parse(f.call('doGet',{parameter}).text);
const binding=f=>api(f,{checkoutAuthority:'1'});
const req=f=>({...((({checkoutContract,checkoutAuthority})=>({checkoutContract,checkoutAuthority}))(binding(f))),order:{requestId:uid(9761),nickname:'QA_ONLY',items:[{key:'sku:'+A,qty:1,price:10,preorder:false}],delivery:'home',shippingFee:145}});
const post=(f,p)=>JSON.parse(f.call('doPost',{postData:{contents:JSON.stringify(p)}}).text);
const orderWrites=f=>f.committed.filter(r=>r.db==='orders'||r.db==='orders-alt').length;
for(const property of ['ORDER_SHEET_ID','PRODUCT_SHEET_ID','PUBLIC_STOCK_SHEET_ID']){
 const f=fixture(rc2),original=binding(f),p=req(f);
 f.props.set(property,'synthetic-changed-'+property);
 const next=binding(f);pass(next.ok===true&&next.checkoutAuthority!==original.checkoutAuthority,property+' changes opaque binding');
 pass(post(f,p).ok===false&&orderWrites(f)===0,property+' mismatch refuses prior envelope before write');
}
for(const [key,value] of [['ORDER_SHEET_ID',null],['PUBLIC_STOCK_SHEET_ID','products'],['PRODUCT_SHEET_ID','orders']]){
 const f=fixture(rc2),p=req(f);if(value===null)f.props.delete(key);else f.props.set(key,value);
 pass(binding(f).ok===false,key+' missing/duplicate identity refused');
 pass(post(f,p).ok===false&&orderWrites(f)===0,'bad config no write');
}
const f=fixture(rc2),p=req(f);
f.tabs['orders-alt']=structuredClone(f.tabs.orders);
// Deterministic simulated configuration A->B->A while doPost and lock acquisition are separated.
// bind() sees A, createOrder_ captures B before lock, lock-time bind() sees A again.
const rawGet=f.props.get.bind(f.props);let reads=0;
f.props.get=function(k){if(k==='ORDER_SHEET_ID'&&++reads===2)return 'orders-alt';return rawGet(k)};
const result=post(f,p);
pass(result.ok===true&&result.checkoutAuthority===p.checkoutAuthority,'fixed original authority reply');
pass(!f.committed.some(x=>x.db==='orders-alt')&&f.committed.some(x=>x.db==='orders'),'fixed: captured validated original workbook only');
pass(f.tabs['orders-alt'].find(t=>t.name==='訂單總表').rows.length===1,'alternate ledger remains empty');
console.log('PASS same original 15 checks; transient individual property getter cannot redirect captured workbook');
assert.equal(checks,15);

function changedSnapshot(){
 const f=fixture(rc2),p=req(f);
 f.tabs['orders-alt']=structuredClone(f.tabs.orders);
 const getScript=f.ctx.PropertiesService.getScriptProperties;
 let reads=0;
 f.ctx.PropertiesService.getScriptProperties=()=>{const x=getScript();return {...x,getProperties:()=>{const values=x.getProperties();if(++reads===2)values.ORDER_SHEET_ID='orders-alt';return values}}};
 const r=post(f,p);
 pass(r.ok===false&&r.disposition==='VERIFY_REQUIRED','actual lock-time map B denied');
 pass(orderWrites(f)===0&&f.tabs['orders-alt'].find(t=>t.name==='訂單總表').rows.length===1,'lock-time mismatch no rows anywhere');
}
function changedBeforeWrite(){
 const f=fixture(rc2),p=req(f);f.tabs['orders-alt']=structuredClone(f.tabs.orders);
 const open=f.ctx.SpreadsheetApp.openById;
 f.ctx.SpreadsheetApp.openById=id=>{if(id==='stock')f.props.set('ORDER_SHEET_ID','orders-alt');return open(id)};
 const r=post(f,p);
 pass(r.ok===false&&r.disposition==='VERIFY_REQUIRED','post-snapshot config change unconfirmed');
 pass(orderWrites(f)===0&&f.attempts.length===0&&!f.props.has('SEQ_20261211'),'no batch or sequence write on drift');
}
function quoteConsistent(){
 const f=fixture(rc2),expected=binding(f);
 f.tabs['products-alt']=structuredClone(f.tabs.products);
 const get=f.props.get.bind(f.props);
 f.props.get=function(k){if(k==='PRODUCT_SHEET_ID')return 'products-alt';return get(k)};
 const q=api(f,{checkout:'1'});
 pass(q.ok===true&&q.checkoutAuthority===expected.checkoutAuthority&&new Map(q.weights).get(A)===100,'quote data and marker use same snapshot');
}
function exactRecovery(){
 const f=fixture(rc2),p=req(f);f.failAfter('orders');
 const first=post(f,p);pass(first.ok===false&&first.disposition==='VERIFY_REQUIRED'&&orderWrites(f)===1,'postcommit uncertain remains');
 const replay=post(f,p);pass(replay.ok===true&&replay.disposition==='DELIVERED'&&orderWrites(f)===1&&f.cap(A)===7,'same envelope exact recovery one write');
 const changed=structuredClone(p);changed.order.items[0].qty=2;
 pass(post(f,changed).disposition==='VERIFY_REQUIRED'&&orderWrites(f)===1,'same UUID different payload never clears original');
 pass(f.save(replay.orderNo,'已取消').ok&&f.cap(A)===8,'cancel restores');
 const g=fixture(rc2),bad=req(g);bad.order.items[0].price=99;
 const rejected=post(g,bad);pass(rejected.ok===false&&rejected.disposition==='REJECTED_NO_ORDER'&&orderWrites(g)===0,'bound known rejection unchanged');
 const legacy=post(g,req(g).order);pass(legacy.ok===true&&!Object.hasOwn(legacy,'checkoutAuthority'),'legacy raw client unchanged');
}
changedSnapshot();changedBeforeWrite();quoteConsistent();exactRecovery();
console.log(JSON.stringify({checks,original:15,new:checks-15,actualNetwork:0,realOrders:0,backend:hash(rc2)}));

`;
new Function('require','Buffer','structuredClone',prefix+'\n'+body)(require,Buffer,structuredClone);
