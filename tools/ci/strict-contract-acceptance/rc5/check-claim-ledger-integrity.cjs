'use strict';
const fs=require('node:fs'),path=require('node:path');
const prefix=fs.readFileSync(path.resolve(__dirname,'../bridge.cjs'),'utf8').split("const readline=require('node:readline');")[0];
const body=String.raw`
const code=fs.readFileSync(process.argv[2],'utf8');assert.equal(hash(code),'fea2f450028ce53f30cfeaf10612ec0d0cf50699');
const claim='商品批次處理狀態',receipt='商品批次新增摘要';let pass=0;const findings=[];
const bind=f=>f.call('batchAddBinding53919');const row=(name='QA_ONLY NEW')=>({tab:BRAND,category:CAT,name,spec:'100g',price:'10',status:'下架'});
const req=(f,n,items=[row()])=>{const{batchContract,batchAuthority,accountTag}=bind(f);return {batchContract,batchAuthority,accountTag,requestId:uid(n),items};};
const send=(f,p)=>f.call('batchAddMixed53919',p),ack=(f,p)=>f.call('batchAddAcknowledge53919',p);
const check=(v,m)=>{assert.ok(v,m);pass++};const reject=(f,fn,re)=>{const old=f.committed.length;assert.throws(fn,re);assert.equal(f.committed.length,old,'rejected case must write no rows');pass++};
// Existing receipts cannot be silently claimed by another account; each authorized actor has its own pending slot.
{
 const f=fixture(code);const a=req(f,8901,[row('QA_ONLY A')]), ar=send(f,a);
 f.signed('qa.two@example.test');const b=req(f,8902,[row('QA_ONLY B')]);check(bind(f).pendingRequestId===null,'independent actor pending slot');const br=send(f,b);
 check(ar.skus[0]!==br.skus[0],'one sequence across two actors');check(bind(f).pendingRequestId===b.requestId,'second actor own pending');
 reject(f,()=>send(f,a),/管理者不符/);reject(f,()=>ack(f,a),/管理者不符/);check(ack(f,b).acknowledged,'second ack');
 f.signed('qa.one@example.test');check(bind(f).pendingRequestId===a.requestId,'first remains pending');check(ack(f,a).acknowledged,'first ack');
 check(f.rows('products',receipt).length===3&&f.rows('products',claim).length===3,'two unique durable receipts and claims');
}
// Damaged ledger must fail closed in both the writer and acknowledgment entry points.
for(const [label,mutate,re] of [
 ['duplicate claim',f=>f.rows('products',claim).push(structuredClone(f.rows('products',claim)[1])),/待確認紀錄/],
 ['invalid claim status',f=>f.rows('products',claim)[1][5]='RESET',/待確認紀錄/],
 ['claim count type drift',f=>f.rows('products',claim)[1][4]='1',/待確認紀錄/],
 ['duplicate receipt',f=>f.rows('products',receipt).push(structuredClone(f.rows('products',receipt)[1])),/新增紀錄/],
 ['corrupt SKU JSON',f=>f.rows('products',receipt)[1][2]='[not-json',/新增紀錄/],
 ['wrong receipt hash',f=>f.rows('products',receipt)[1][1]='v1:'+'a'.repeat(43),/識別碼已使用/],
 ['missing original receipt',f=>f.rows('products',receipt).splice(1),/收據尚無法確認/]
]){
 const f=fixture(code),p=req(f,8903);send(f,p);mutate(f);reject(f,()=>ack(f,p),re);
 if(label!=='missing original receipt')reject(f,()=>send(f,p),re);
}
// Missing claim with retained receipt is blocked, including replay.
{
 const f=fixture(code),p=req(f,8904);send(f,p);f.rows('products',claim).splice(1);
 reject(f,()=>send(f,p),/收據缺少待核對紀錄/);reject(f,()=>ack(f,p),/待確認紀錄不符/);
}
// Confirmed ledger without receipt never regenerates rows.
{
 const f=fixture(code),p=req(f,8905);send(f,p);ack(f,p);f.rows('products',receipt).splice(1);reject(f,()=>send(f,p),/已提交批次收據缺失/);
}
// Actual 200-item upper bound, 201 refused, distinguish exact price representations.
{
 const f=fixture(code);reject(f,()=>send(f,req(f,8906,Array.from({length:201},(_,i)=>row('QA_ONLY '+i)))),/每批限/);
 const p=req(f,8907,Array.from({length:200},(_,i)=>row('QA_ONLY '+i)));const r=send(f,p);
 check(r.skus.length===200&&new Set(r.skus).size===200,'200 exact distinct SKU');check(f.rows('products',BRAND).length===204,'200 exact product rows');
 check(JSON.stringify(send(f,p).skus)===JSON.stringify(r.skus),'200 replay exact sequence');check(ack(f,p).acknowledged,'200 ack');
}
// Explicitly test out-of-band human/other-writer edits; do not assume writable ledgers are trusted.
{
 const f=fixture(code),p=req(f,8908);const r=send(f,p);f.rows('products',receipt)[1][2]=JSON.stringify(['M99-9999']);
 let observed;try{observed=ack(f,p)}catch(error){observed={blocked:true,message:error.message}}
 if(observed.acknowledged&&observed.skus[0]!==r.skus[0])findings.push('SYNTHETIC_RECEIPT_TAMPER_VALID_FORMAT_ACK_ACCEPTED');else check(observed.blocked,'valid-looking tampered receipt blocked');
}
{
 const f=fixture(code),p=req(f,8909);const r=send(f,p);f.rows('products',receipt).splice(1);
 let observed;try{observed=send(f,p)}catch(error){observed={blocked:true,message:error.message}}
 if(observed.ok&&observed.skus[0]!==r.skus[0]&&f.rows('products',BRAND).filter(x=>x[3]==='QA_ONLY NEW').length===2)findings.push('SYNTHETIC_PENDING_RECEIPT_REMOVAL_REPLAY_DUPLICATED_PRODUCT');else if(observed.blocked)check(true,'tampered receipt missing blocks replay');else throw Error('unexpected missing receipt behavior');
}

// The added column is deliberately incompatible with any already-existing prototype claim ledger.
{
 const f=fixture(code),p=req(f,8910);send(f,p);const r=f.rows('products',claim);for(const a of r)a.splice(6);
 reject(f,()=>send(f,p),/待確認紀錄欄位不符/);reject(f,()=>ack(f,p),/待確認紀錄欄位不符/);
}
// The claim's independent committed list must also match the receipt (and malformed committed rows fail closed).
for(const [label,edit,re] of [
 ['substituted claim SKU',r=>r[6]='["M99-9999"]',/提交清單不符/],
 ['malformed claim JSON',r=>r[6]='[not-json',/已提交清單無法核對/],
 ['empty committed list',r=>r[6]='[]',/已提交清單無法核對/],
 ['pending with list',r=>r[5]='PENDING',/不應含已提交清單/],
 ['pending with cleared list, original receipt exists',r=>{r[5]='PENDING';r[6]='';},/提交清單不符/]
]){
 const f=fixture(code),p=req(f,8911);send(f,p);edit(f.rows('products',claim)[1]);reject(f,()=>ack(f,p),re);reject(f,()=>send(f,p),re);
}
// The exact same transaction contains all three writes. There is no intermediate COMMITTED-only update.
{
 const f=fixture(code),p=req(f,8912);send(f,p);const a=f.committed.filter(x=>x.db==='products');check(a.length===2,'one initial claim and one product/receipt/commit transaction');
 const ids=new Set([f.tabs.products.find(x=>x.name===BRAND).id,f.tabs.products.find(x=>x.name===claim).id,f.tabs.products.find(x=>x.name===receipt).id]);
 const touched=new Set(a[1].requests.map(x=>x.updateCells?.start?.sheetId??x.appendCells?.sheetId).filter(x=>x));check([...ids].every(id=>touched.has(id)),'product receipt and claim commit belong to same atomic request');
}

assert.deepEqual(findings,[],'release blocker reproduced');console.log(JSON.stringify({pass,findings,actualGoogle:false,actualNetwork:0,source:hash(code)}));
`;
new Function('require','Buffer','structuredClone',prefix+'\n'+body)(require,Buffer,structuredClone);
