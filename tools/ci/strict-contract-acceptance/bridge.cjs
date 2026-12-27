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
  Session:{getActiveUser:()=>({getEmail:()=>signed})},ScriptApp:{getScriptId:()=>props.get('QA_PROJECT')||'synthetic-project-a'},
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

const readline=require('node:readline');
const strict=fs.readFileSync(process.argv[2],'utf8'),old=fs.readFileSync(process.argv[3],'utf8');assert.equal(hash(old),'7c2aa766edbe2e46884bc2a0ae80df55dd2cb19c');
assert.equal(hash(strict),'b7dd078b66b6db7949583548002374f2df66d975');
let f,legacy,readAt=0;
function seed(code){
 const x=fixture(code),rows=x.rows('products',BRAND),stock=x.rows('stock',BRAND);
 rows[1][3]='合成貓咪單包';rows[2][3]='合成備用商品';rows[3][3]='合成待盤點';
 stock[1][1]=rows[1][3];stock[1][3]=8;stock[2][1]=rows[2][3];stock.splice(3,1);
 const sync=x.rows('products','網站同步');sync.splice(1,sync.length-1,...structuredClone(rows.slice(1)));
 x.cache.clear();return x;
}
function get(x,parameter){return JSON.parse(x.call('doGet',{parameter}).text)}
function state(){return {backend:hash(strict),authority:get(f,{checkoutAuthority:'1'}),orderWrites:f.committed.filter(r=>r.db==='orders').length,available:f.cap(A),fetchCalls:f.fetchCalls.length+legacy.fetchCalls.length}}
function reset(){f=seed(strict);legacy=seed(old);readAt=0;return state()}
function catalog(){const rows=f.rows('products','網站同步');return {ok:true,version:45,readAt:Date.now()+(++readAt),count:rows.length-1,csv:rows.map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\n')}}
function dispatch(m){assert(m&&typeof m.action==='string');switch(m.action){
 case 'reset':return reset();case 'state':return state();case 'catalog':return catalog();case 'stock':return get(f,{stock:'1'});
 case 'checkout':return m.mode==='legacy'?get(legacy,{checkout:'1'}):m.mode==='badAuthority'?{...get(f,{checkout:'1'}),checkoutAuthority:'bad'}:get(f,{checkout:'1'});
 case 'authority':return get(f,{checkoutAuthority:'1'});case 'gallery':return get(f,{gallery:'1',index:'1'});
 case 'changeAuthority':f.props.set('QA_PROJECT','synthetic-project-b');return state();
 case 'restoreAuthority':f.props.delete('QA_PROJECT');return state();
 case 'post':{const p=m.body;assert.deepEqual(Object.keys(p).sort(),['checkoutAuthority','checkoutContract','order']);assert.equal(p.checkoutContract,'maodo-integrity-order-envelope-v1');assert.equal(p.checkoutAuthority,get(f,{checkoutAuthority:'1'}).checkoutAuthority);assert.match(p.order.requestId,/^[0-9a-f-]{36}$/i);assert.deepEqual({...p.order,requestId:'fixed'},{requestId:'fixed',nickname:'QA_ONLY',delivery:'home',shippingFee:145,items:[{key:'sku:'+A,qty:1,price:10,preorder:false}]});return JSON.parse(f.call('doPost',{postData:{contents:JSON.stringify(p)}}).text)}
 case 'cancel':return f.save(m.orderNo,'已取消');
 default:throw Error('unapproved bridge action');}}
reset();readline.createInterface({input:process.stdin,terminal:false}).on('line',line=>{try{const data=dispatch(JSON.parse(line));process.stdout.write(JSON.stringify({ok:true,data})+'\n')}catch(e){process.stdout.write(JSON.stringify({ok:false,error:String(e.message)})+'\n')}});
