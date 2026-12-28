'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix=fs.readFileSync(path.resolve(__dirname,'../bridge.cjs'),'utf8').split("const readline=require('node:readline');")[0];
const body=String.raw`
const code=fs.readFileSync(process.argv[2],'utf8'),admin=fs.readFileSync(process.argv[3],'utf8');
assert.equal(hash(code),process.argv[4]);assert.equal(hash(admin),process.argv[5]);
let checks=0;const check=(v,m)=>{assert.ok(v,m);checks++};
const item={tab:BRAND,category:CAT,name:'QA_ONLY NEW',spec:'100g',price:'10',status:'下架'};
const newItems=()=>[structuredClone(item)], bind=f=>f.call('batchAddBinding53919');
function req(f,id=9991,items=newItems()){const {batchContract,batchAuthority,accountTag}=bind(f);return {batchContract,batchAuthority,accountTag,requestId:uid(id),items};}
const send=(f,p)=>f.call('batchAddMixed53919',p), ack=(f,p)=>f.call('batchAddAcknowledge53919',p);
const skuCount=f=>f.rows('products',BRAND).filter(x=>x[3]===item.name).length;
const claimTab='商品批次處理狀態',receiptTab='商品批次新增摘要';
function reject(fn,re){assert.throws(fn,re);checks++;}
{
 const f=fixture(code),p=req(f),r=send(f,p);
 check(r.ok&&!r.acknowledged&&f.committed.length===2&&skuCount(f)===1,'claim + product/receipt');
 check(f.rows('products',claimTab).length===2&&f.rows('products',receiptTab).length===2,'one durable claim/receipt');
 check(bind(f).pendingRequestId===p.requestId,'pending known server-side');
 check(send(f,p).skus[0]===r.skus[0]&&f.committed.length===2,'exact replay one product write');
 const changed=structuredClone(p);changed.items[0].price='10.00';reject(()=>send(f,changed),/識別碼已使用/);
 reject(()=>send(f,req(f,9992)),/其他批次待核對/);
 f.signed('qa.two@example.test');reject(()=>send(f,p),/管理者不符/);reject(()=>ack(f,p),/管理者不符/);
 f.signed('qa.one@example.test');f.props.set('QA_PROJECT','other');reject(()=>send(f,p),/管理者不符/);reject(()=>ack(f,p),/管理者不符/);f.props.delete('QA_PROJECT');
 check(ack(f,p).acknowledged&&f.committed.length===3&&bind(f).pendingRequestId===null,'ack flips claim after exact receipt');
 check(ack(f,p).acknowledged&&f.committed.length===3&&send(f,p).acknowledged,'ack replay read-only');
 check(send(f,req(f,9992)).ok&&skuCount(f)===2,'new explicitly identified batch only after acknowledgement');
}
for(const mode of ['claim-before','claim-after','product-before','product-after']){
 const f=fixture(code),p=req(f);
 if(mode.startsWith('claim'))(mode.endsWith('before')?f.failBefore:f.failAfter)('products');
 else {
  const run=f.ctx.Sheets.Spreadsheets.batchUpdate;let calls=0;
  f.ctx.Sheets.Spreadsheets.batchUpdate=(payload,db)=>{if(++calls===2)(mode.endsWith('before')?f.failBefore:f.failAfter)(db);return run(payload,db)};
 }
 reject(()=>send(f,p),/mock error before|response lost/);
 check(skuCount(f)===(mode==='product-after'?1:0),'fault stage exact product count');
 const r=send(f,p);check(r.ok&&skuCount(f)===1,'exact retry one product despite fault '+mode);
 check(send(f,p).skus[0]===r.skus[0]&&skuCount(f)===1,'repeat receipt');
 check(ack(f,p).acknowledged,'ack exact');
}
{
 const f=fixture(code),p=req(f);send(f,p);f.failAfter('products');reject(()=>ack(f,p),/response lost/);
 check(ack(f,p).acknowledged&&skuCount(f)===1&&bind(f).pendingRequestId===null,'ack response lost recovered');
}
{
 const f=fixture(code),p=req(f),original=f.props.get.bind(f.props);
 f.props.get=k=>['ORDER_SHEET_ID','PRODUCT_SHEET_ID','PUBLIC_STOCK_SHEET_ID'].includes(k)?'WRONG':original(k);
 const open=f.ctx.SpreadsheetApp.openById,opened=[];
 f.ctx.SpreadsheetApp.openById=id=>{opened.push(id);return open(id)};
 check(send(f,p).ok&&opened.every(id=>['orders','products','stock'].includes(id))&&opened.includes('orders')&&opened.includes('stock'),'snapshot exact workbook IDs despite independent getter drift');
}
{
 const f=fixture(code),p=req(f);f.props.set('PRODUCT_SHEET_ID','other');reject(()=>send(f,p),/管理者不符/);
 check(!f.committed.length,'mismatch no write');
}
{
 const f=fixture(code),p=req(f);const seq=[...f.props.keys()].find(k=>k.startsWith('SKU_FIXED_'));f.props.delete(seq);
 reject(()=>send(f,p),/固定 SKU 初始化/);check(!f.committed.length&&!f.tabs.products.some(x=>x.name===claimTab),'uninitialized schema no auto-migration or claim');
}
{
 const f=fixture(code),p=req(f),seq=[...f.props.keys()].find(k=>k.startsWith('SKU_FIXED_'));
 const read=f.ctx.Sheets.Spreadsheets.Values.batchGet;let changed=false;
 f.ctx.Sheets.Spreadsheets.Values.batchGet=(...args)=>{if(!changed){changed=true;f.props.set(seq,JSON.stringify({prefix:'M90',next:111}));}return read(...args)};
 reject(()=>send(f,p),/編號已變更/);check(!f.committed.length,'sequence drift before claim blocks write');
}
{
 const f=fixture(code);for(const name of ['batchAddMixed535','batchAddProducts','batchAddMixed53918'])reject(()=>f.call(name,{}),/批次新增暫停/);
 f.signed('qa.unlisted@example.test');for(const name of ['batchAddBinding53919','batchAddMixed53919','batchAddAcknowledge53919'])reject(()=>f.call(name,{}),/未授權/);
 check(!f.committed.length,'legacy and unauthorized no writes');check(f.call('reservedProductTab53918_',claimTab),'claim tab name reserved');
}
const fingerprint=/const RELEASE_SOURCE_FINGERPRINT_='([a-f0-9]{64})';/.exec(code)[1];
check(crypto.createHash('sha256').update(code.replace(/const RELEASE_SOURCE_FINGERPRINT_='[a-f0-9]{64}';/,"const RELEASE_SOURCE_FINGERPRINT_='"+'0'.repeat(64)+"';")).digest('hex')===fingerprint&&admin.includes(fingerprint),'same normalized backend declaration pinned in admin');
const scripts=[...admin.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m=>m[1]);
for(const script of scripts){new vm.Script(script);checks++;}
check(!/\.batchAddMixed535\s*\(|\.batchAddMixed53918\s*\(|\.batchAddProducts\s*\(/.test(admin),'no legacy UI call');
console.log(JSON.stringify({checks,source:hash(code),admin:hash(admin),actualNetwork:0,actualGoogle:false,actualBrowser:false}));
`;
new Function('require','Buffer','structuredClone',prefix+'\n'+body)(require,Buffer,structuredClone);
