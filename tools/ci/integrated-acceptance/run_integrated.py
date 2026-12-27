"""Actual-source browser fixture with isolated synthetic backend VM bridge, no network forwarding.
--self-test performs source/route/real Node bridge checks without Chromium.
Browser path requires preinstalled functional Chromium/Playwright; never installs or uses real services.
"""
import argparse,hashlib,importlib.util,json,os,re,subprocess,tempfile,shutil
from pathlib import Path
from urllib.parse import parse_qs,urlsplit
HERE=Path(__file__).resolve().parent; ROOT=HERE.parents[2]
BASE=ROOT
GATE=HERE/'audited_gate.py'
H={'index.html':'c8624ff66cd7655451d0a3a669cec465b869f124','catalog.css':'14416f28b816a4b7eda2757813d35bdd4bf3d651','tools/orders/Admin.html':'bdc294478b47a1999c6bc78a68db983499bf2a52'}
MODE={'baseline':('8d5dfc61ab821e89e038a1b7f010be92691e49b3','7c2aa766edbe2e46884bc2a0ae80df55dd2cb19c'),'candidate':('c6ec28ecf863e2345b640a67fc8816bca49ac416','f6eb6da8b3f641149ddf5c08b11478128168c166')}
SITE='https://maodo-ci-fixture.invalid'; NICK='QA_ONLY'; A='M90-0001'; B='M90-0002'; C='M90-0003'; RECEIPT='MD20261211-0001'
NAMES=['合成貓咪單包','合成貓咪箱裝','合成待盤點']
BODY={'requestId':'00000000-0000-4000-8000-000000002001','nickname':NICK,'delivery':'home','shippingFee':145,'items':[{'key':'sku:'+A,'qty':1,'price':10,'preorder':False},{'key':'sku:'+B,'qty':2,'price':80,'preorder':False}]}
def blob(data):return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
assert blob(GATE.read_bytes())=='3c1a8ebe97d1d3db5b498e90abf296010f797194'
spec=importlib.util.spec_from_file_location('audited_gate',GATE);gate=importlib.util.module_from_spec(spec);spec.loader.exec_module(gate)
def materialize(mode,d):
    base_hashes=H|{'catalog.js':MODE['baseline'][0],'tools/orders/Code.gs':MODE['baseline'][1]}
    for rel,h in base_hashes.items():
        data=(BASE/rel).read_bytes();assert blob(data)==h,rel
        target=d/rel;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
    if mode=='candidate':
        for patch in ('frontend.patch','backend.patch'):
            p=HERE/patch
            subprocess.run(['git','apply','--check',str(p)],cwd=d,check=True)
            subprocess.run(['git','apply',str(p)],cwd=d,check=True)
    hashes=H|{'catalog.js':MODE[mode][0],'tools/orders/Code.gs':MODE[mode][1]}
    assert {str(f.relative_to(d)) for f in d.rglob('*') if f.is_file()}==set(hashes)
    for rel,h in hashes.items():assert blob((d/rel).read_bytes())==h,rel
    v,fn,e,css,js=gate.source_contract(d);assert (v,css,js)==('V539.17','53928','53929')
    return v,fn,e
class Bridge:
    def __init__(self,mode,d):
        env={k:os.environ[k] for k in ('PATH','HOME','LANG','LC_ALL','SYSTEMROOT') if k in os.environ}
        self.proc=subprocess.Popen(['node',str(HERE/'bridge.cjs'),mode,str(d/'tools/orders/Code.gs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',env=env)
    def call(self,action,**data):
        self.proc.stdin.write(json.dumps({'action':action,**data},ensure_ascii=False)+'\n');self.proc.stdin.flush();line=self.proc.stdout.readline();assert line,'bridge closed';r=json.loads(line);assert r['ok'],r.get('error');return r['data']
    def close(self):
        self.proc.stdin.close();assert self.proc.wait(timeout=5)==0
class Routes(gate.OfflineRoutes):
    def __init__(self,root,endpoints,bridge):super().__init__(root,endpoints);self.bridge=bridge;self.actual_results=[]
    def __call__(self,route):
        req=route.request;u=urlsplit(req.url);params=parse_qs(u.query,keep_blank_values=True);method=req.method
        if u.scheme=='https' and u.netloc==urlsplit(SITE).netloc:
            stamps={'/index.html':{},'/admin.html':{},'/favicon.ico':{},'/catalog.js':{'v':['53929']},'/catalog.css':{'v':['53928']}}
            if method!='GET' or u.path not in stamps or params!=stamps[u.path]:return self.deny(route,'local asset/method/stamp not allowlisted')
            if u.path=='/favicon.ico':return self.text(route,204)
            rel,mime={'/index.html':('index.html','text/html'),'/catalog.css':('catalog.css','text/css'),'/catalog.js':('catalog.js','application/javascript'),'/admin.html':('tools/orders/Admin.html','text/html')}[u.path]
            self.kinds.append(rel);return self.text(route,200,(self.root/rel).read_bytes(),mime+'; charset=utf-8')
        api,order,brand=(self.endpoints[k] for k in ('apiEndpoint','orderEndpoint','brandSource'))
        if gate.same_path(u,api) and method=='GET' and set(params)<={'_'}:
            self.kinds.append('catalog');return self.j(route,200,self.bridge.call('catalog'))
        if gate.same_path(u,brand) and method=='GET':
            base=parse_qs(brand.query)
            if set(params)<=set(base)|{'_'} and all(params.get(k)==v for k,v in base.items()):
                self.kinds.append('brands');return self.text(route,200,'品牌\nQA_BRAND\n','text/csv; charset=utf-8')
        if gate.same_path(u,order):
            if method=='GET':
                for kind in ('stock','checkout'):
                    if params.get(kind)==['1'] and set(params)<={kind,'_'}:
                        self.kinds.append(kind);return self.j(route,200,self.bridge.call(kind))
                if params=={'gallery':['1'],'index':['1']}:
                    self.kinds.append('gallery');return self.j(route,200,self.bridge.call('gallery'))
            if method=='OPTIONS' and not params:return self.text(route,204)
            if method=='POST' and not params:
                try:
                    body=json.loads(req.post_data or '{}');assert set(body)==set(BODY)
                    assert isinstance(body['requestId'],str) and re.fullmatch(r'[0-9a-fA-F-]{36}',body['requestId'])
                    assert {k:v for k,v in body.items() if k not in ('requestId','items')}=={k:v for k,v in BODY.items() if k not in ('requestId','items')}
                    assert sorted(body['items'],key=lambda i:i['key'])==BODY['items']
                    assert not self.posted or len(self.posted)==1 and body==self.posted[0]
                except (AssertionError,TypeError,ValueError,KeyError):return self.deny(route,'not the exact synthetic checkout or retry')
                result=self.bridge.call('post',body=body);self.posted.append(body);self.actual_results.append(result);self.reserved_ids.add(body['requestId']);self.kinds.append('mock-order')
                assert result['ok'] and result['orderNo']==RECEIPT and result['grandTotal']==315
                return self.j(route,503,{'ok':False,'message':'synthetic response lost after in-memory commit'}) if len(self.posted)==1 else self.j(route,200,result)
        return self.deny(route,'unexpected outbound path blocked')
class FakeRequest:
    def __init__(self,url,method='GET',body=None):self.url=url;self.method=method;self.post_data=json.dumps(body) if body is not None else None
class FakeRoute:
    def __init__(self,*args):self.request=FakeRequest(*args);self.blocked=False;self.response=None
    def fulfill(self,**kw):self.response=kw
    def abort(self,*args):self.blocked=True

def self_test(mode,d,endpoints,bridge):
    base=bridge.call('reset');assert base['backend']==MODE[mode][1] and base['caps']==[17,2,None] and base['fetchCalls']==0 and base['orderWrites']==0
    routes=Routes(d,endpoints,bridge)
    good=FakeRoute(SITE+'/catalog.js?v=53929');routes(good);assert good.response['status']==200 and blob(good.response['body'])==MODE[mode][0]
    api=endpoints['apiEndpoint'].geturl().split('?')[0];order=endpoints['orderEndpoint'].geturl().split('?')[0]
    for url,tag in [(api+'?_=1','catalog'),(order+'?stock=1&_=1','stock'),(order+'?checkout=1&_=1','checkout'),(order+'?gallery=1&index=1','gallery')]:
        r=FakeRoute(url);routes(r);assert r.response['status']==200 and json.loads(r.response['body'])['ok']
    for url,method,body in [('https://foreign.invalid/x','GET',None),(SITE+'/catalog.js?v=999','GET',None),(SITE+'/catalog.js?v=53929','POST',None),(order+'?stock=1&x=1','GET',None),(order,'POST',{'nickname':'NOT_QA'}),(order+'/unapproved','GET',None)]:
        r=FakeRoute(url,method,body);routes(r);assert r.blocked and not r.response
    assert len(routes.unexpected)==6
    pending=bridge.call('pending');assert (pending['quote'].get('pendingSkus')==[A])==(mode=='candidate')
    if mode=='candidate':
        denied=bridge.call('post',body=BODY);assert not denied['ok'] and bridge.call('state')['orderWrites']==0
    bridge.call('resolvePending');first=FakeRoute(order,'POST',BODY);routes(first);assert first.response['status']==503
    state=bridge.call('state');assert state['caps']==[0,0,None] and state['orderWrites']==1
    second=FakeRoute(order,'POST',BODY);routes(second);assert second.response['status']==200
    assert bridge.call('state')['orderWrites']==1 and routes.actual_results[0]==routes.actual_results[1]
    third=FakeRoute(order,'POST',BODY);routes(third);assert third.blocked and not third.response and len(routes.posted)==2
    assert bridge.call('cancel',orderNo=RECEIPT)['ok'];final=bridge.call('state');assert final['caps']==[17,2,None] and final['fetchCalls']==0
    print(json.dumps({'mode':mode,'self_test':True,'source_hashes':5,'allowlisted_routes':5,'denied_routes':7,'pending_backend_rejected_no_write':mode=='candidate','backend_pending':pending['quote'].get('pendingSkus','not implemented baseline'),'mock_posts':2,'unique_order_writes':1,'cancel_restored':True,'actual_network':0,'actual_browser':False},ensure_ascii=False))

def storefront(context,routes,mode,device):
    from playwright.sync_api import expect
    page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    mobile=device=='mobile';act=lambda locator: locator.tap() if mobile else locator.click()
    try:
        page.goto(SITE+'/index.html',wait_until='domcontentloaded');expect(page.locator('#syncStatus')).to_contain_text('商品與庫存更新')
        assert page.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth+1')
        def card(name):return page.locator('article').filter(has=page.get_by_role('heading',name=name,exact=True))
        expect(page.locator('article')).to_have_count(3)
        original_card=card(NAMES[0]).element_handle();assert original_card
        stock_before=routes.kinds.count('stock')
        # Observe routine interval sync from the user entry point, no private function calls.
        page.wait_for_timeout(10500)
        assert routes.kinds.count('stock')>stock_before
        if mode=='candidate':assert original_card.evaluate('(el)=>el.isConnected'), 'unchanged card replaced during polling'
        original_card.dispose()
        if mobile:act(page.locator('#filterOpen'))
        search=page.locator('#search');search.fill('貓咪');expect(page.locator('article')).to_have_count(2)
        # Browser composition events are simulated, not OS IME. Assert committed result; intermediate behavior recorded separately.
        search.dispatch_event('compositionstart',{'data':''});search.fill('ㄇ');intermediate=page.locator('article').count();search.dispatch_event('compositionend',{'data':'貓咪'});search.fill('貓咪');expect(page.locator('article')).to_have_count(2)
        search.fill('');expect(page.locator('article')).to_have_count(3)
        if mobile:act(page.locator('#filterDone'))
        def purchase(name,limit=None):
            if mobile:
                action=card(name).locator('.purchase button')
                if limit is None:expect(action).to_be_disabled();return
                act(action);panel=page.get_by_role('dialog',name='選擇購買數量');confirm=panel.get_by_role('button',name='確認加入')
            else:
                act(card(name).get_by_role('button',name='查看詳情',exact=True));detail=page.locator('#detail');panel=detail.locator('.detailPurchase');confirm=panel.get_by_role('button',name='加入購物車',exact=True)
                if limit is None:expect(confirm).to_be_disabled();act(detail.get_by_role('button',name='關閉商品詳情'));return
            qty=panel.get_by_role('spinbutton',name='購買數量');expect(qty).to_have_attribute('max',str(limit))
            qty.fill('4');expect(qty).to_have_value(str(limit));act(confirm)
        purchase(NAMES[2]);purchase(NAMES[1],2);purchase(NAMES[0],1)
        act(page.locator('#cartOpen'));expect(page.locator('#cartTotal')).to_contain_text('3 件');expect(page.locator('#deliveryHome')).to_be_enabled();page.locator('#deliveryHome').check();page.locator('#nickname').fill(NICK)
        submit=page.locator('#submitOrder');expect(submit).to_be_enabled()
        if mode=='candidate':
            routes.bridge.call('pending');act(submit);expect(page.locator('#orderStatus')).to_contain_text('同步尚未完成');assert not routes.posted;expect(submit).to_be_disabled()
            routes.bridge.call('resolvePending');act(page.locator('#shippingRetry'));expect(submit).to_be_enabled()
        act(submit);expect(submit).to_have_text('重試確認原訂單');assert len(routes.posted)==1
        act(submit);expect(page.locator('#receipt')).to_be_visible();expect(page.locator('#receiptNo')).to_have_text(RECEIPT);expect(page.locator('#cartCount')).to_have_text('0')
        assert len(routes.posted)==2 and routes.posted[0]==routes.posted[1] and len(routes.reserved_ids)==1
        state=routes.bridge.call('state');assert state['orderWrites']==1 and state['caps']==[0,0,None] and state['fetchCalls']==0
        assert not errors and not routes.unexpected
        print(json.dumps({'mode':mode,'device':device,'actual_browser':True,'touch_emulation':mobile,'synthetic_composition_intermediate_count':intermediate,'ime_committed_search':True,'pending_gate':mode=='candidate','synthetic_order_once':True,'real_network':0,'actual_iPhone':False},ensure_ascii=False))
    finally:page.close()

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--self-test',action='store_true');args=ap.parse_args()
    with tempfile.TemporaryDirectory(prefix='maodo-integrated-isolation-') as t:
        for mode in MODE:
            d=Path(t)/mode;v,fn,endpoints=materialize(mode,d);bridge=Bridge(mode,d)
            try:
                self_test(mode,d,endpoints,bridge)
                if args.self_test:continue
                from playwright.sync_api import sync_playwright
                with sync_playwright() as p:
                    browser=p.chromium.launch(headless=True)
                    try:
                        for name,w,h,mobile in [('desktop',1280,800,False),('mobile',390,844,True)]:
                            bridge.call('reset');ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=mobile,is_mobile=mobile,service_workers='block');routes=Routes(d,endpoints,bridge);ctx.route('**/*',routes)
                            try:storefront(ctx,routes,mode,name)
                            finally:ctx.close()
                            ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=mobile,is_mobile=mobile,service_workers='block');routes=Routes(d,endpoints,bridge);ctx.route('**/*',routes)
                            try:gate.admin_test(ctx,routes,v,fn,name)
                            finally:ctx.close()
                    finally:browser.close()
            finally:bridge.close()
if __name__=='__main__':main()
