// Actual backend source, synthetic in-memory Google/GitHub mocks only. No real endpoints, credentials or data.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const hash=s=>crypto.createHash('sha1').update('blob '+Buffer.byteLength(s)+'\0'+s).digest('hex');
const A='M90-0001',B='M90-0002',C='M90-0003',BRAND='QA_BRAND',CAT='QA_CAT',OTHER='QA_OTHER';
const HEAD='訂單狀態|訂單編號|訂購日期時間|LINE暱稱|總件數|合計|運費|總金額|付款方式|備註|請求識別碼|請求摘要'.split('|');
const DETAIL=['訂單編號','商品編號','品牌','商品名稱','規格','數量','單價','小計'];
const PRODUCT='商品編號|品牌|大分類|商品名稱|上架狀態|規格|群組價格|圖片網址|商品介紹|排序|商品群組|選項名稱|有效期限|新增時間'.split('|');
const STATES=['待確認','待付款','已付款','備貨中','待出貨','已出貨','已完成','已取消'];
const TODAY='2026-12-11',STAMP='2026/12/11 16:35:00';
const col=s=>[...s].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const product=(sku,name,category=CAT,price=10,sort=1)=>[sku,BRAND,category,name,'上架','100g 單包',price,'','QA_ONLY',sort,'','','','2026-12-11T00:00:00Z'];
function fixture(code){
 let nextId=100,nextUuid=800,signed='qa.one@example.test',held=false,failBefore=null,failAfter=null;
 const props=new Map(Object.entries({ADMIN_EMAILS:' QA.ONE@example.test, QA.TWO@example.test ',PRODUCTION_ADMIN_WRITES:'yes',ORDER_SHEET_ID:'orders',PRODUCT_SHEET_ID:'products',PUBLIC_STOCK_SHEET_ID:'stock',ORDER_EMAIL_NOTIFY:'no'}));
 const committed=[],attempts=[],fetchCalls=[],fetchReplies=[],warnings=[],alerts=[],cache=new Map();
 const tabs={orders:[],products:[],stock:[]};
 const add=(db,name,rows=[])=>{const t={db,name,id:nextId++,rows:structuredClone(rows),maxRows:1000,maxCols:26};tabs[db].push(t);return t;};
 add('orders','訂單總表',[HEAD]);add('orders','訂單明細',[DETAIL]);add('orders','官網訂單庫存保留',[['訂單編號','商品編號','保留數量','實庫存已扣帳']]);add('orders','明細刪除備份',[['備份時間',...DETAIL]]);
 add('products','目錄',[[BRAND,'','']]);const brand=add('products',BRAND,[PRODUCT,product(A,'Alpha',CAT,10,1),product(B,'Beta',CAT,20,2),product(C,'Gamma',OTHER,30,3)]);
 add('products','網站同步',[PRODUCT,...brand.rows.slice(1)]);add('products','分類管理',[['分類名稱'],[CAT],[OTHER]]);
 props.set('SKU_FIXED_'+brand.id,JSON.stringify({prefix:'M90',next:100}));
 add('stock','目錄',[[BRAND]]);add('stock',BRAND,[['品牌','品項','規格','數量','效期'],[BRAND,'Alpha','100g 單包',8,'2026-12-14'],[BRAND,'Beta','100g 單包',6,'2026-12-14'],[BRAND,'Gamma','100g 單包',4,'']]);
 add('stock','官網共用庫存',[['商品 SKU','庫存 SKU','基礎單位']]);
 function data(db,name){const t=tabs[db].find(x=>x.name===name);assert.ok(t,'missing '+db+'/'+name);return t;}
 const last=t=>{for(let i=t.rows.length-1;i>=0;i--)if(t.rows[i]?.some(v=>v!==''&&v!==null&&v!==undefined))return i+1;return 0;};
 const raw=(t,r,c)=>t.rows[r]?.[c]??'';
 function value(t,r,c){const v=raw(t,r,c);if(typeof v==='string'&&v.startsWith('=IF(G')&&c===7){const fee={'宅配145':145,'賣貨便運費38':38,'面交免運':0,'滿額免運':0,'交貨便60':60,'交貨便免運':0,'宅配免運':0}[raw(t,r,6)];return fee===undefined?'':Number(raw(t,r,5))+fee;}return v;}
 function set(t,r,c,v){(t.rows[r]??=[])[c]=v;}
 function bounds(a){
  const m=/^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/.exec(a);assert.ok(m,a);
  return [m[2]?Number(m[2])-1:0,col(m[1]),m[4]?Number(m[4]):null,m[3]?col(m[3])+1:col(m[1])+1];
 }
 const grid=(t,r,c,n,m,mode='values')=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>mode==='formula'?raw(t,r+i,c+j):mode==='display'?String(value(t,r+i,c+j)):value(t,r+i,c+j)));
 function sheet(t){return {
  getName:()=>t.name,getSheetId:()=>t.id,getLastRow:()=>last(t),getMaxRows:()=>t.maxRows,getMaxColumns:()=>t.maxCols,
  getColumnWidth:()=>100,setColumnWidth(){},setFrozenRows(){},hideColumns(){},getConditionalFormatRules:()=>[],setConditionalFormatRules(){},
  insertRowsAfter(_,n){t.maxRows+=n;},appendRow(row){t.rows[last(t)]=structuredClone(row);},
  getRange(r,c,n=1,m=1){
    if(typeof r==='string'){const [rr,cc,end,ce]=bounds(r);r=rr+1;c=cc+1;n=(end??Math.max(last(t),r))-rr;m=ce-cc;}
    r--;c--;const vals=mode=>grid(t,r,c,n,m,mode);
    const write=rows=>rows.forEach((row,i)=>row.forEach((v,j)=>set(t,r+i,c+j,v)));
    return {getValues:()=>vals(),getDisplayValues:()=>vals('display'),getValue:()=>vals()[0][0],getDisplayValue:()=>vals('display')[0][0],
      getFormula:()=>{const v=raw(t,r,c);return typeof v==='string'&&v.startsWith('=')?v:''},
      getFormulas:()=>vals('formula').map(row=>row.map(v=>typeof v==='string'&&v.startsWith('=')?v:'')),
      setValue:v=>write([[v]]),setValues:write,setDataValidation(){},getDataValidation:()=>({getCriteriaType:()=>1,getCriteriaValues:()=>[STATES]}),copyTo(){},getA1Notation:()=> 'A1'};
  },
  getDataRange(){return this.getRange(1,1,Math.max(last(t),1),Math.max(1,...t.rows.map(r=>r?.length||0)));}
 };}
 function book(db){assert.ok(tabs[db]);return {getId:()=>db,getSheets:()=>tabs[db].map(sheet),getSheetByName:name=>{const t=tabs[db].find(x=>x.name===name);return t?sheet(t):null},insertSheet:name=>sheet(add(db,name))};}
 function valuesFor(db,address,format){
  const m=/^'((?:''|[^'])+)'!(.+)$/.exec(address);assert.ok(m,address);
  const t=data(db,m[1].replace(/''/g,"'"));const [r,c,end,ce]=bounds(m[2]);
  const mode=format==='FORMULA'?'formula':format==='FORMATTED_VALUE'?'display':'values';
  return {values:grid(t,r,c,Math.max(0,Math.min(end??last(t),last(t))-r),ce-c,mode)};
 }
 const cell=x=>x?.userEnteredValue===undefined?'':Object.values(x.userEnteredValue)[0];
 function apply(db,command){
   const sid=command.appendCells?.sheetId??command.updateCells?.start?.sheetId??command.updateCells?.range?.sheetId??command.deleteDimension?.range?.sheetId??command.sortRange?.range?.sheetId??command.copyPaste?.source?.sheetId??command.appendDimension?.sheetId;
   const t=tabs[db].find(x=>x.id===sid);assert.ok(t,JSON.stringify(command));
   const x=command.appendCells||command.updateCells;
   if(x){if(x.range&&!x.rows){for(let r=x.range.startRowIndex;r<Math.min(t.rows.length,x.range.endRowIndex);r++)for(let c=x.range.startColumnIndex;c<x.range.endColumnIndex;c++)set(t,r,c,'');return;}
     const r=x.start?.rowIndex??last(t),c=x.start?.columnIndex??0;
     x.rows.forEach((row,i)=>row.values.forEach((v,j)=>set(t,r+i,c+j,cell(v))));return;}
   if(command.deleteDimension){const d=command.deleteDimension.range;t.rows.splice(d.startIndex,d.endIndex-d.startIndex);return;}
   if(command.sortRange){const d=command.sortRange.range,part=t.rows.slice(d.startRowIndex,d.endRowIndex).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));t.rows.splice(d.startRowIndex,part.length,...part);return;}
   if(command.copyPaste){const {source:s,destination:d}=command.copyPaste, dest=tabs[db].find(x=>x.id===d.sheetId);
     assert.equal(command.copyPaste.pasteType,'PASTE_NORMAL');
     for(let i=0;i<s.endRowIndex-s.startRowIndex;i++)for(let j=0;j<s.endColumnIndex-s.startColumnIndex;j++){
       let v=raw(t,s.startRowIndex+i,s.startColumnIndex+j);
       // Mock relative formula rebasing to exercise payload structure; actual Google formula behavior untested.
       if(typeof v==='string'&&v.startsWith('='))v=v.replace(/([A-Z]+)(\d+)/g,(all,c,n)=>c+(Number(n)+d.startRowIndex-s.startRowIndex));
       set(dest,d.startRowIndex+i,d.startColumnIndex+j,v);
     }return;}
   if(command.appendDimension){const x=command.appendDimension;t[x.dimension==='ROWS'?'maxRows':'maxCols']+=x.length;return;}
   throw Error('unsupported mock batch request '+JSON.stringify(command));
 }
 const sandbox={
  console:{...console,warn:x=>warnings.push(String(x)),error:x=>warnings.push(String(x))},
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.has(k)?props.get(k):null,getProperties:()=>Object.fromEntries(props),setProperty:(k,v)=>props.set(k,v),deleteProperty:k=>props.delete(k),setProperties:o=>Object.entries(o).forEach(([k,v])=>props.set(k,v))})},
  Session:{getActiveUser:()=>({getEmail:()=>signed})},
  LockService:{getScriptLock:()=>({waitLock(){assert.equal(held,false);held=true;},releaseLock(){assert.equal(held,true);held=false;}})},
  SpreadsheetApp:{openById:book,flush(){},DataValidationCriteria:{VALUE_IN_LIST:1},CopyPasteType:{PASTE_FORMAT:1},getUi:()=>({alert:s=>alerts.push(s)})},
  Sheets:{Spreadsheets:{Values:{get:(db,range,o)=>valuesFor(db,range,o?.valueRenderOption),batchGet:(db,o)=>({valueRanges:o.ranges.map(range=>valuesFor(db,range,o.valueRenderOption))})},
    batchUpdate({requests},db){assert.equal(held,true);attempts.push({db,requests:structuredClone(requests)});
      if(failBefore===db){failBefore=null;throw Error('mock error before batch commit');}
      const previous=tabs[db].map(t=>({t,rows:structuredClone(t.rows),maxRows:t.maxRows,maxCols:t.maxCols}));
      try{for(const r of requests)apply(db,r);}catch(e){for(const x of previous){x.t.rows=x.rows;x.t.maxRows=x.maxRows;x.t.maxCols=x.maxCols}throw e;}
      committed.push({db,requests:structuredClone(requests)});
      if(failAfter===db){failAfter=null;throw Error('mock response lost after batch commit');}
    }
  }},
  Utilities:{DigestAlgorithm:{SHA_256:''},computeDigest:(_,x)=>crypto.createHash('sha256').update(x).digest(),base64EncodeWebSafe:x=>Buffer.from(x).toString('base64url'),getUuid:()=>uid(nextUuid++),
     formatDate:(_,__,fmt)=>fmt==='yyyyMMdd'?'20261211':fmt==='yyyy-MM-dd'?TODAY:STAMP,
     base64Decode:data=>{if(typeof data!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('invalid mock base64');return [...Buffer.from(data,'base64')];}},
  CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},
  ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({text,setMimeType(){return this}})},
  HtmlService:{createHtmlOutputFromFile:file=>({file,setTitle(title){this.title=title;return this}}),createHtmlOutput:text=>({text})},
  UrlFetchApp:{fetch(url,options){assert.match(url,/^https:\/\/api\.github\.com\/repos\/maodocity\/MaoDo\/contents\/images\/(?:products|product-details)\//);fetchCalls.push({url,options});assert.ok(fetchReplies.length,'unexpected mock fetch');const {status,body}=fetchReplies.shift();return {getResponseCode:()=>status,getContentText:()=>JSON.stringify(body||{})};}}
 };
 const ctx=vm.createContext(sandbox);vm.runInContext(code,ctx);
 const call=(name,...args)=>vm.runInContext(name+'(...'+JSON.stringify(args)+')',ctx);
 const order=(id,items)=>call('createOrder_',{requestId:uid(id),nickname:'QA_ONLY',delivery:'home',shippingFee:145,items:items.map(([sku,qty,price])=>({key:'sku:'+sku,qty,price}))});
 const save=(id,status)=>{const r=[...tabs.orders.filter(t=>t.name==='訂單總表'||t.name.startsWith('歷史(')).flatMap(t=>t.rows.slice(1))].find(r=>r[1]===id);assert.ok(r);
   return call('saveOrder',id,{status,shipping:r[6]||'',payment:r[8]||'',note:r[9]||''},JSON.stringify([r[0],r[6],r[8],r[9],r[5]]));};
 const rawProduct=sku=>call('listProductsRaw534_').find(p=>p.id===sku);
 const cap=sku=>new Map(call('publicStockGet_').available).get(sku);
 return {ctx,call,order,save,rawProduct,cap,data,add,props,tabs,committed,attempts,fetchCalls,fetchReplies,warnings,alerts,cache,brand,
   signed:x=>{signed=x},failBefore:x=>{failBefore=x},failAfter:x=>{failAfter=x},held:()=>held,
   rows:(db,name)=>data(db,name).rows};
}
const clone=v=>JSON.parse(JSON.stringify(v));
function imageAndAuth(code){
 const f=fixture(code),{call,props}=f;
 const jpeg=Buffer.from([255,216,255,224,0,0,0,0,0,0,0,0]).toString('base64');
 const png=Buffer.from([137,80,78,71,0,0,0,0,0,0,0,0]).toString('base64');
 const detailReq={sku:A,tab:BRAND,assetId:uid(33),data:jpeg};
 props.set('MAODO_GITHUB_TOKEN','synthetic-main-token');props.set('MAODO_GALLERY_GITHUB_TOKEN','synthetic-detail-token');
 const expectedPaths=[/\/contents\/images\/products\//,/\/contents\/images\/product-details\/M90-0001\//];
 for(const identity of ['qa.one@example.test',' QA.TWO@EXAMPLE.TEST ']){
   f.signed(identity);assert.match(call('inventoryVersion53917'),/V539.17/);
   assert.equal(call('doGet',{parameter:{admin:'1'}}).file,'Admin');
   assert.equal(call('listProductsRaw534_').length,3);
   f.fetchReplies.push({status:201},{status:201});
   assert.match(call('uploadProductImage',jpeg),/^https:\/\/raw\.githubusercontent\.com\/maodocity\/MaoDo\/main\/images\/products\//);
   assert.match(call('uploadProductDetailImage',detailReq),/^https:\/\/raw\.githubusercontent\.com\/maodocity\/MaoDo\/main\/images\/product-details\/M90-0001\//);
 }
 assert.equal(f.fetchCalls.length,4);
 f.fetchCalls.forEach((r,i)=>{assert.match(r.url,expectedPaths[i%2]);assert.equal(r.options.method,'put');assert.equal(JSON.parse(r.options.payload).branch,'main');assert.equal(r.options.headers.Authorization,'Bearer '+(i%2?'synthetic-detail-token':'synthetic-main-token'));});
 const before=f.fetchCalls.length;
 for(const identity of ['', 'qa.three@example.test','qa.two@example.test.attacker']){
   f.signed(identity);assert.match(call('doGet',{parameter:{admin:'1'}}).text,/未授權/);
   assert.throws(()=>call('listProductsRaw534_'),/未授權/);assert.throws(()=>call('uploadProductImage',jpeg),/未授權/);
   assert.throws(()=>call('uploadProductDetailImage',detailReq),/未授權/);
 }
 f.signed('qa.two@example.test');props.delete('PRODUCTION_ADMIN_WRITES');
 assert.throws(()=>call('uploadProductImage',jpeg),/驗收模式/);assert.throws(()=>call('uploadProductDetailImage',detailReq),/驗收模式/);
 props.set('PRODUCTION_ADMIN_WRITES','yes');
 for(const data of [png,Buffer.from([255,216,255]).toString('base64'),'x'.repeat(5500001),null])assert.throws(()=>call('uploadProductImage',data),/JPEG|圖片過大/);
 for(const req of [{...detailReq,data:png},{...detailReq,data:'bad%base64'},{...detailReq,data:'a'.repeat(800001)},{...detailReq,assetId:'../x.jpg'},{...detailReq,sku:'../x'},{...detailReq,tab:'網站同步'},{...detailReq,sku:'M90-9999'}])assert.throws(()=>call('uploadProductDetailImage',req),/JPEG|限制|資料不符|商品已變更/);
 // Actual productTab_ must reject a duplicate SKU, not upload an ambiguous target.
 f.brand.rows.push(clone(f.brand.rows[1]));assert.throws(()=>call('uploadProductDetailImage',detailReq),/商品已變更/);f.brand.rows.pop();
 props.delete('MAODO_GITHUB_TOKEN');assert.throws(()=>call('uploadProductImage',jpeg),/授權/);props.delete('MAODO_GALLERY_GITHUB_TOKEN');assert.throws(()=>call('uploadProductDetailImage',detailReq),/授權/);
 assert.equal(f.fetchCalls.length,before);assert.equal(f.committed.length,0);
 return {mockFetchSuccess:4,deniedMockFetch:0,workbookWrites:0,adminAllowlist:2,invalidIdentity:3};
}
function editAndTrash(code){
 const f=fixture(code),{call,props}=f;
 const original=f.rawProduct(A),before=f.committed.length;assert.equal(f.cap(A),8);
 const draft={...original,name:'Alpha-renamed',shippingGrams:'100',originalShippingGrams:'',price:'11',sortOrder:'1'};
 assert.equal(call('saveProduct',draft),true);const changed=f.rawProduct(A);assert.equal(changed.name,'Alpha-renamed');assert.equal(changed.price,'11');assert.equal(changed.shippingGrams,100);
 assert.ok(props.has('STOCK_SOURCE_'+A));
 // Mock website-sync formula output explicitly; not actual Sheets recalculation.
 f.rows('products','網站同步')[1]=clone(f.brand.rows[1]);assert.equal(f.cap(A),8);
 const c1=f.committed.length;assert.throws(()=>call('saveProduct',draft),/商品已變更/);assert.equal(f.committed.length,c1);
 const ra=f.rawProduct(A),rb=f.rawProduct(B);
 const good=[{tab:BRAND,id:A,revision:ra.revision,changes:{price:12,category:OTHER,shippingGrams:'120'},originalShippingGrams:'100'},{tab:BRAND,id:B,revision:rb.revision,changes:{status:'下架'}}];
 const stale=clone(good);stale[1].revision='stale';
 const snapshot=clone(f.brand.rows);assert.throws(()=>call('batchEditProducts53912',stale),/整批尚未儲存/);assert.deepEqual(f.brand.rows,snapshot);assert.equal(props.get('SHIP_G_'+A),'100');
 const badWeight=clone(good);badWeight[0].originalShippingGrams='stale';assert.throws(()=>call('batchEditProducts53912',badWeight),/整批尚未儲存/);assert.deepEqual(f.brand.rows,snapshot);
 const invalid=clone(good);invalid[1].changes.status='not-valid';assert.throws(()=>call('batchEditProducts53912',invalid),/欄位不符/);assert.deepEqual(f.brand.rows,snapshot);
 assert.deepEqual(clone(call('batchEditProducts53912',good)),{updated:2,trashed:0,already:0});assert.equal(f.rawProduct(A).price,'12');assert.equal(f.rawProduct(A).category,OTHER);assert.equal(props.get('SHIP_G_'+A),'120');assert.equal(f.rawProduct(B).status,'下架');
 // Re-enable via actual batch API, copy only here to emulate sync formula.
 const b2=f.rawProduct(B);call('batchProductStatus',[{tab:BRAND,id:B,revision:b2.revision,status:'上架'}]);f.rows('products','網站同步')[2]=clone(f.brand.rows[2]);
 const o=f.order(40,[[B,1,20]]);assert.equal(f.cap(B),5);
 const trash={tab:BRAND,id:B,revision:f.rawProduct(B).revision,trash:true},beforeTrash=f.committed.length;
 assert.throws(()=>call('batchEditProducts53912',[trash]),/仍有訂單保留/);assert.equal(f.committed.length,beforeTrash);assert.ok(f.rawProduct(B));
 assert.equal(f.save(o.orderNo,'已取消').ok,true);assert.equal(f.cap(B),6);
 assert.deepEqual(clone(call('batchEditProducts53912',[trash])),{updated:0,trashed:1,already:0});
 assert.equal(f.rawProduct(B),undefined);const bin=call('listTrash');assert.equal(bin.length,1);assert.equal(bin[0].product[0],B);assert.equal(bin[0].product[6],20);
 const trashedWrites=f.committed.length;assert.deepEqual(clone(call('batchEditProducts53912',[trash])),{updated:0,trashed:0,already:1});assert.equal(f.committed.length,trashedWrites);assert.equal(call('listTrash').length,1);
 assert.deepEqual(clone(call('batchTrash5347',[bin[0].key,bin[0].key],'restore')),[{key:bin[0].key,ok:true}]);assert.equal(f.rawProduct(B).id,B);assert.equal(f.rawProduct(B).price,'20');assert.equal(call('listTrash').length,0);
 assert.equal(f.held(),false);
 return {productWrites:f.committed.filter(r=>r.db==='products').length-before,staleAndInvalidBatchNoWrite:true,stockIdentityRetained:true,heldTrashBlocked:true,trashReplayAndRestore:true};
}
function batchAddReliability(code){
 const f=fixture(code),{call,props}=f,key='SKU_FIXED_'+f.brand.id;
 const items=[{tab:BRAND,name:'QA Draft A',category:CAT,spec:'100g 單包',status:'上架',price:'13.50'},{tab:BRAND,name:'QA Draft B',category:OTHER,spec:'100g 單包',status:'下架',price:'24'}];
 const seq=props.get(key),before=clone(f.brand.rows);
 const invalid=clone(items);invalid[1].category='BAD';assert.throws(()=>call('batchAddMixed535',invalid),/請確認商品名稱/);assert.deepEqual(f.brand.rows,before);assert.equal(props.get(key),seq);
 f.failBefore('products');assert.throws(()=>call('batchAddMixed535',items),/before batch commit/);assert.deepEqual(f.brand.rows,before);assert.equal(JSON.parse(props.get(key)).next,102);
 assert.equal(call('batchAddMixed535',items),true);const ids=f.brand.rows.slice(-2).map(r=>r[0]);assert.deepEqual(ids,['M90-0102','M90-0103']);assert.ok(ids.every(id=>f.rawProduct(id)));assert.equal(new Set(f.brand.rows.filter(r=>r[0]).map(r=>r[0])).size,f.brand.rows.length);
 // Existing API has no request ID. Simulate response loss after actual in-memory commit then repeat exact draft.
 f.failAfter('products');assert.throws(()=>call('batchAddMixed535',items),/response lost after batch commit/);
 const afterLoss=clone(f.brand.rows);assert.equal(afterLoss.length,before.length+4);
 assert.equal(call('batchAddMixed535',items),true);const retryIds=f.brand.rows.slice(-2).map(r=>r[0]);assert.deepEqual(retryIds,['M90-0106','M90-0107']);
 assert.equal(f.brand.rows.length,before.length+6);assert.equal(f.brand.rows.filter(r=>r[3]==='QA Draft A').length,3);assert.equal(f.brand.rows.filter(r=>r[3]==='QA Draft B').length,3);
 assert.equal(new Set(f.brand.rows.filter(r=>r[0]).map(r=>r[0])).size,f.brand.rows.length);
 return {precommitNoProductWrite:true,sequenceGapSafe:true,committedThenRetryCreatesDuplicates:true,afterLostResponseRows:2,additionalRetryRows:2,skuDuplicate:false};
}
function cleanupAndRestore(code){
 const f=fixture(code),{call,props}=f;
 const a=f.order(51,[[A,2,10]]),b=f.order(52,[[B,1,20]]);const orderHead=f.rows('orders','訂單總表'),detail=f.rows('orders','訂單明細'),bak=f.rows('orders','明細刪除備份');
 assert.equal(f.cap(A),6);assert.equal(f.cap(B),5);assert.equal(call('listTestOrders').length,2);
 // Corrupt partial header is never interpreted as deletion.
 const oldA=clone(orderHead.find(r=>r[1]===a.orderNo)),index=orderHead.findIndex(r=>r[1]===a.orderNo);
 orderHead[index][1]='';const stable=clone(detail),writes=f.committed.length;
 assert.throws(()=>call('cleanupOrphanDetails_'),/Incomplete order row/);assert.deepEqual(detail,stable);assert.equal(f.committed.length,writes);orderHead[index]=oldA;
 // Remove a valid head in the synthetic fixture to exercise orphan archival (not a real edit).
 orderHead.splice(index,1);const orphanDetail=clone(detail.find(r=>r[0]===a.orderNo));
 f.failBefore('orders');assert.throws(()=>call('cleanupOrphanDetails_'),/before batch commit/);assert.equal(detail.filter(r=>r[0]===a.orderNo).length,1);assert.equal(bak.length,1);
 assert.equal(f.cap(A),6); // orphan keeps reservation
 f.failAfter('orders');assert.throws(()=>call('cleanupOrphanDetails_'),/response lost after batch commit/);
 assert.equal(detail.filter(r=>r[0]===a.orderNo).length,0);assert.equal(bak.filter(r=>r[1]===a.orderNo).length,1);assert.equal(f.cap(A),6);
 const afterArchive=f.committed.length;call('cleanupOrphanDetails_');assert.equal(f.committed.length,afterArchive);assert.equal(bak.filter(r=>r[1]===a.orderNo).length,1);
 // Restore the original head, then perturb backup amount. Restore must not delete its only backup.
 orderHead.push(oldA);const backup=clone(bak[1]);bak[1][8]=999;
 call('cleanupOrphanDetails_');assert.equal(detail.filter(r=>r[0]===a.orderNo).length,0);assert.equal(bak.length,2);
 assert.throws(()=>call('listTestOrders'),/明細不一致/);bak[1]=backup;
 f.failBefore('orders');assert.throws(()=>call('cleanupOrphanDetails_'),/before batch commit/);assert.equal(bak.length,2);assert.equal(detail.filter(r=>r[0]===a.orderNo).length,0);
 call('cleanupOrphanDetails_');assert.deepEqual(detail.find(r=>r[0]===a.orderNo).slice(0,8),orphanDetail.slice(0,8));assert.equal(bak.length,1);
 assert.equal(call('listTestOrders').length,2);assert.equal(f.cap(A),6);call('checkOrderConsistency');assert.match(f.alerts.at(-1),/核對一致/);
 assert.equal(props.get('ORDER_SYNC_LAST'),STAMP);assert.equal(f.held(),false);
 return {partialCorruptHeaderBlocked:true,orphanReservationRetained:true,backupCommitLossRetrySafe:true,restoreAmountMismatchPreservedBackup:true,atomicRestoreRetrySafe:true,ordersReconciled:2};
}
function archiveReplay(code){
 const f=fixture(code),{call,props}=f;
 const a=f.order(61,[[A,1,10]]),b=f.order(62,[[B,1,20]]);
 assert.equal(f.save(a.orderNo,'已取消').ok,true);
 const row=clone(f.rows('orders','訂單總表').find(r=>r[1]===a.orderNo));assert.equal(f.cap(A),8);
 props.set('ORDER_ARCHIVE_ENABLED','yes');call('cleanupOrphanDetails_');
 const period=call('periodName_',a.orderNo);assert.equal(period,'歷史(115/11-12)');
 const history=f.rows('orders',period),active=f.rows('orders','訂單總表');
 assert.equal(history.filter(r=>r[1]===a.orderNo).length,1);assert.equal(active.filter(r=>r[1]===a.orderNo).length,0);
 const archived=history.find(r=>r[1]===a.orderNo);assert.equal(archived[10],row[10]);assert.equal(archived[11],row[11]);assert.match(archived[7],/^=IF\(G/);
 assert.equal(f.rows('orders','訂單明細').filter(r=>r[0]===a.orderNo).length,1);
 assert.ok(f.committed.at(-1).requests.some(r=>r.copyPaste?.pasteType==='PASTE_NORMAL'));
 assert.equal(call('listTestOrders').length,2);
 const count=f.committed.length;assert.equal(f.order(61,[[A,1,10]]).orderNo,a.orderNo);assert.equal(f.committed.length,count);
 assert.throws(()=>f.order(61,[[A,2,10]]),/識別碼已使用/);assert.equal(f.committed.length,count);
 const h=archived;assert.throws(()=>call('saveOrder',a.orderNo,{status:'待確認',shipping:h[6],payment:'',note:''},JSON.stringify([h[0],h[6],h[8],h[9],h[5]])),/已歸檔|移動/);
 call('cleanupOrphanDetails_');assert.equal(f.committed.length,count);assert.equal(history.filter(r=>r[1]===a.orderNo).length,1);
 // Simulate operator reopening historical status directly in a synthetic table; cleanup moves back.
 archived[0]='待確認';call('cleanupOrphanDetails_');assert.equal(history.filter(r=>r[1]===a.orderNo).length,0);assert.equal(active.filter(r=>r[1]===a.orderNo).length,1);
 assert.equal(f.cap(A),7);assert.equal(call('listTestOrders').length,2);assert.equal(f.held(),false);
 return {archiveHeaderAndDetailsRetained:true,copyPasteFormulaRequest:true,archivedRequestReplayNoDuplicate:true,reopenMovesBack:true};
}

const readline=require('node:readline');

const mode=process.argv[2];assert(['baseline','candidate'].includes(mode));
const backend=fs.readFileSync(process.argv[3],'utf8');
assert.equal(hash(backend),mode==='candidate'?'f6eb6da8b3f641149ddf5c08b11478128168c166':'7c2aa766edbe2e46884bc2a0ae80df55dd2cb19c');
if(mode==='candidate')assert.equal(crypto.createHash('sha256').update(backend).digest('hex'),'d11a5908e2fb304c7b23b4dc67e1c2e28f4f7015baf0909d1f0a671de533c5cf');
let f,readAt=0;
function reset(){f=fixture(backend);readAt=0;const rows=f.rows('products',BRAND),stock=f.rows('stock',BRAND);
 rows[1][3]='合成貓咪單包';rows[2][3]='合成貓咪箱裝';rows[2][5]='箱裝8入';rows[2][6]=80;rows[3][3]='合成待盤點';
 stock[1][1]=rows[1][3];stock[1][3]=17;stock[2][1]=rows[2][3];stock[2][2]=rows[2][5];stock[3][1]=rows[3][3];stock.splice(3,1);
 const sync=f.rows('products','網站同步');sync.splice(1,sync.length-1,...structuredClone(rows.slice(1)));
 f.rows('stock','官網共用庫存').push([B,A,8]);
 f.cache.clear();return state();}
function get(parameter){return JSON.parse(f.call('doGet',{parameter}).text)}
function state(){return {mode,backend:hash(backend),stock:get({stock:'1'}),quote:get({checkout:'1'}),caps:[f.cap(A),f.cap(B),f.cap(C)??null],orderWrites:f.committed.filter(x=>x.db==='orders').length,fetchCalls:f.fetchCalls.length};}
function catalog(){const rows=f.rows('products','網站同步');const csv=rows.map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\n');return {ok:true,version:45,readAt:Date.now()+(++readAt),count:rows.length-1,csv}}
function dispatch(m){assert(m&&typeof m==='object'&&typeof m.action==='string');switch(m.action){
 case 'reset':return reset();case 'state':return state();case 'catalog':return catalog();case 'stock':return get({stock:'1'});case 'checkout':return get({checkout:'1'});case 'gallery':return get({gallery:'1',index:'1'});
 case 'pending':f.rows('products',BRAND)[1][6]=12;f.cache.clear();return state();
 case 'cancel':return f.save(m.orderNo,'已取消');
 case 'resolvePending':f.rows('products',BRAND)[1][6]=10;f.cache.clear();return state();
 case 'post':{const p=m.body;assert.equal(p.nickname,'QA_ONLY');assert.equal(p.delivery,'home');assert.equal(p.shippingFee,145);assert(p.items.length===2);assert.deepEqual(p.items.map(i=>[i.key,i.qty,i.price]).sort(),[['sku:'+A,1,10],['sku:'+B,2,80]]);assert.equal(p.items.every(i=>i.preorder===false),true);assert.match(p.requestId,/^[0-9a-f-]{36}$/i);return JSON.parse(f.call('doPost',{postData:{contents:JSON.stringify(p)}}).text)}
 default:throw Error('unapproved bridge action');}}
reset();readline.createInterface({input:process.stdin,terminal:false}).on('line',line=>{try{const data=dispatch(JSON.parse(line));process.stdout.write(JSON.stringify({ok:true,data})+'\n')}catch(e){process.stdout.write(JSON.stringify({ok:false,error:String(e.message)})+'\n')}});

