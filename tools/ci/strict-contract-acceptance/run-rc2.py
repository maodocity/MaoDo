"""Narrow actual Chromium fixture. No installation or external routes; self-test available without browser."""
import argparse,hashlib,importlib.util,json,os,re,subprocess,tempfile
from urllib.parse import parse_qs,urlsplit
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[2]
BASE=ROOT
GATE=HERE.parent/'integrated-acceptance/audited_gate.py'
SITE='https://maodo-rc2-fixture.invalid';STAMP='53938-rc2-62cbcd0f'
H={'index.html':'c8624ff66cd7655451d0a3a669cec465b869f124','catalog.css':'14416f28b816a4b7eda2757813d35bdd4bf3d651','catalog.js':'62cbcd0fa532630c005b9daa5e0c3cce395d3253','Code.gs':'b7dd078b66b6db7949583548002374f2df66d975'}
def blob(data):return hashlib.sha1(b'blob '+str(len(data)).encode()+b'\0'+data).hexdigest()
assert blob(GATE.read_bytes())=='3c1a8ebe97d1d3db5b498e90abf296010f797194'
spec=importlib.util.spec_from_file_location('audited_gate',GATE);gate=importlib.util.module_from_spec(spec);spec.loader.exec_module(gate)
def materialize(d):
    for name,orig,h in [('index.html','index.html',H['index.html']),('catalog.css','catalog.css',H['catalog.css']),('catalog.js','catalog.js','8d5dfc61ab821e89e038a1b7f010be92691e49b3'),('Code.gs','tools/orders/Code.gs','7c2aa766edbe2e46884bc2a0ae80df55dd2cb19c')]:
        data=(BASE/orig).read_bytes();assert blob(data)==h,name
        (d/name).write_bytes(data)
    (d/'old-Code.gs').write_bytes((d/'Code.gs').read_bytes())
    for patch in ('frontend.patch','backend.patch'):
        subprocess.run(['git','apply','--check',str(HERE/patch)],cwd=d,check=True)
        subprocess.run(['git','apply',str(HERE/patch)],cwd=d,check=True)
    for name,h in H.items():assert blob((d/name).read_bytes())==h,name
    # Preserve the exact already-reviewed RC2 baseline before applying the narrow overlay.
    snapshot=HERE/'snapshot-binding.patch'
    assert hashlib.sha256(snapshot.read_bytes()).hexdigest()=='33e1dbf40299a4c1aecec0cd6a6464b5e5d9075474fdfbf8172f4902b0aeff9b'
    subprocess.run(['git','apply','--check',str(snapshot)],cwd=d,check=True)
    subprocess.run(['git','apply',str(snapshot)],cwd=d,check=True)
    assert blob((d/'Code.gs').read_bytes())=='91e6e347d99d25d9a2a57a459bac57a877e06a53'
    data=(d/'index.html').read_bytes();assert data.count(b'catalog.js?v=53929')==1
    (d/'index.html').write_bytes(data.replace(b'catalog.js?v=53929',('catalog.js?v='+STAMP).encode()))
    endpoints={}
    front=(d/'catalog.js').read_text();base=(BASE/'catalog.js').read_text()
    for name in ('apiEndpoint','orderEndpoint','brandSource'):
        pat=r"const\s+"+name+r"\s*=\s*(['\"])([^'\"]+)\1"
        a,b=re.search(pat,front),re.search(pat,base);assert a and b and a.group(2)==b.group(2)
        endpoints[name]=urlsplit(a.group(2))
    return endpoints
class Bridge:
    def __init__(self,d):
        env={k:os.environ[k] for k in ('PATH','HOME','LANG','LC_ALL','SYSTEMROOT') if k in os.environ}
        self.proc=subprocess.Popen(['node',str(HERE/'bridge.cjs'),str(d/'Code.gs'),str(d/'old-Code.gs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',env=env)
    def call(self,action,**kw):
        self.proc.stdin.write(json.dumps({'action':action,**kw},ensure_ascii=False)+'\n');self.proc.stdin.flush()
        line=self.proc.stdout.readline();assert line,'bridge unavailable'
        r=json.loads(line);assert r['ok'],r.get('error');return r['data']
    def close(self):self.proc.stdin.close();assert self.proc.wait(timeout=5)==0
class Routes(gate.OfflineRoutes):
    def __init__(self,d,endpoints,bridge):
        super().__init__(d,endpoints);self.bridge=bridge;self.mode='legacy';self.receipts=[]
    def __call__(self,route):
        req=route.request;u=urlsplit(req.url);p=parse_qs(u.query,keep_blank_values=True);method=req.method
        if u.scheme=='https' and u.netloc==urlsplit(SITE).netloc:
            stamps={'/index.html':{},'/favicon.ico':{},'/catalog.js':{'v':[STAMP]},'/catalog.css':{'v':['53928']}}
            if method!='GET' or u.path not in stamps or p!=stamps[u.path]:return self.deny(route,'asset/method/stamp not allowlisted')
            if u.path=='/favicon.ico':return self.text(route,204)
            name=u.path[1:];mime={'index.html':'text/html','catalog.js':'application/javascript','catalog.css':'text/css'}[name]
            self.kinds.append(name);return self.text(route,200,(self.root/name).read_bytes(),mime+'; charset=utf-8')
        api,order,brand=(self.endpoints[k] for k in ('apiEndpoint','orderEndpoint','brandSource'))
        if gate.same_path(u,api) and method=='GET' and set(p)<={'_'}:
            self.kinds.append('catalog');return self.j(route,200,self.bridge.call('catalog'))
        if gate.same_path(u,brand) and method=='GET':
            original=parse_qs(brand.query)
            if set(p)<=set(original)|{'_'} and all(p.get(k)==v for k,v in original.items()):
                self.kinds.append('brands');return self.text(route,200,'品牌\nQA_BRAND\n','text/csv; charset=utf-8')
        if gate.same_path(u,order):
            if method=='GET':
                for k,a in [('stock','stock'),('checkout','checkout'),('checkoutAuthority','authority')]:
                    if p.get(k)==['1'] and set(p)<={k,'_'}:
                        self.kinds.append(a);return self.j(route,200,self.bridge.call(a,**({'mode':self.mode} if a=='checkout' else {})))
                if p=={'gallery':['1'],'index':['1']}:
                    self.kinds.append('gallery');return self.j(route,200,self.bridge.call('gallery'))
            if method=='OPTIONS' and not p:return self.text(route,204)
            if method=='POST' and not p:
                try:
                    value=json.loads(req.post_data or '{}')
                    assert set(value)=={'checkoutContract','checkoutAuthority','order'} and value['checkoutContract']=='maodo-integrity-order-envelope-v1'
                    assert re.fullmatch('[a-f0-9]{64}',value['checkoutAuthority'])
                    q=value['order'];assert re.fullmatch('[a-f0-9-]{36}',q['requestId'])
                    assert {k:v for k,v in q.items() if k!='requestId'}=={'nickname':'QA_ONLY','delivery':'home','shippingFee':145,'items':[{'key':'sku:M90-0001','qty':1,'price':10,'preorder':False}]}
                    assert self.mode=='strict' and (not self.posted or len(self.posted)==1 and value==self.posted[0])
                except (AssertionError,TypeError,ValueError,KeyError):return self.deny(route,'not exact allowed synthetic envelope/retry')
                result=self.bridge.call('post',body=value);assert result['ok'] and result['disposition']=='DELIVERED'
                self.posted.append(value);self.receipts.append(result);self.kinds.append('mock-order')
                return self.j(route,503,{'ok':False,'message':'synthetic response lost after mock commit'}) if len(self.posted)==1 else self.j(route,200,result)
        return self.deny(route,'unexpected outbound path blocked')
class Request:
    def __init__(self,url,method='GET',body=None):self.url=url;self.method=method;self.post_data=json.dumps(body) if body is not None else None
class FakeRoute:
    def __init__(self,*a):self.request=Request(*a);self.blocked=False;self.response=None
    def fulfill(self,**kw):self.response=kw
    def abort(self,*args):self.blocked=True
def self_test(d,endpoints,bridge):
    initial=bridge.call('reset');assert initial['available']==8 and initial['orderWrites']==0
    routes=Routes(d,endpoints,bridge);order=endpoints['orderEndpoint'].geturl()
    def call(url,method='GET',body=None):
        r=FakeRoute(url,method,body);routes(r);assert r.response and not r.blocked;return r.response
    assert 'checkoutContract' not in json.loads(call(order+'?checkout=1&_=1')['body'])
    routes.mode='badAuthority';assert json.loads(call(order+'?checkout=1&_=1')['body'])['checkoutAuthority']=='bad'
    routes.mode='strict';q=json.loads(call(order+'?checkout=1&_=1')['body']);assert q['checkoutAuthority']==initial['authority']['checkoutAuthority']
    bridge.call('changeAuthority');assert json.loads(call(order+'?checkoutAuthority=1&_=1')['body'])['checkoutAuthority']!=q['checkoutAuthority']
    bridge.call('restoreAuthority');assert json.loads(call(order+'?checkoutAuthority=1&_=1')['body'])['checkoutAuthority']==q['checkoutAuthority']
    payload={'checkoutContract':q['checkoutContract'],'checkoutAuthority':q['checkoutAuthority'],'order':{'requestId':'00000000-0000-4000-8000-000000009001','nickname':'QA_ONLY','delivery':'home','shippingFee':145,'items':[{'key':'sku:M90-0001','qty':1,'price':10,'preorder':False}]}}
    assert call(order,'POST',payload)['status']==503 and bridge.call('state')['orderWrites']==1
    success=json.loads(call(order,'POST',payload)['body']);assert success['ok'] and bridge.call('state')['orderWrites']==1 and bridge.call('state')['available']==7
    assert bridge.call('cancel',orderNo=success['orderNo'])['ok'] and bridge.call('state')['available']==8 and bridge.call('state')['fetchCalls']==0
    for url,method,body in [('https://foreign.invalid/','GET',None),(SITE+'/catalog.js?v=53929','GET',None),(order,'POST',{'nickname':'x'}),(order+'?checkoutAuthority=1&bad=1','GET',None)]:
        r=FakeRoute(url,method,body);routes(r);assert r.blocked and r.response is None
    print(json.dumps({'self_test':True,'source_hashes':4,'snapshot_backend':'91e6e347d99d25d9a2a57a459bac57a877e06a53','mock_post_calls':2,'unique_mock_order_writes':1,'deny_routes':4,'actual_browser':False,'actual_network':0}))
def browser_test(d,endpoints,bridge):
    from playwright.sync_api import sync_playwright,expect
    bridge.call('reset');routes=Routes(d,endpoints,bridge)
    def wait_kind(page,kind,before):
        for _ in range(100):
            if routes.kinds.count(kind)>before:return
            page.wait_for_timeout(50)
        raise AssertionError('bounded route wait failed: '+kind)
    with sync_playwright() as p:
        # Existing provisioned Chromium only; never install/download. Deny every page route.
        browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--disable-background-networking','--no-proxy-server'])
        context=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block')
        context.route('**/*',routes)
        page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        try:
            page.goto(SITE+'/index.html',wait_until='domcontentloaded')
            expect(page.locator('#syncStatus')).to_contain_text('商品與庫存更新')
            card=page.locator('article').filter(has=page.get_by_role('heading',name='合成貓咪單包',exact=True))
            card.locator('.purchase button').tap();panel=page.get_by_role('dialog',name='選擇購買數量')
            panel.get_by_role('button',name='確認加入').tap()
            page.locator('#cartOpen').tap();page.locator('#nickname').fill('QA_ONLY')
            submit=page.locator('#submitOrder')
            expect(page.locator('#shippingRetry')).to_be_visible();expect(submit).to_be_disabled();assert len(routes.posted)==0
            routes.mode='badAuthority';before=routes.kinds.count('checkout');page.locator('#shippingRetry').tap();wait_kind(page,'checkout',before)
            expect(page.locator('#shippingRetry')).to_be_visible();expect(submit).to_be_disabled();assert routes.kinds.count('checkout')>before and not routes.posted
            routes.mode='strict';page.locator('#shippingRetry').tap()
            expect(page.locator('#deliveryHome')).to_be_enabled();page.locator('#deliveryHome').check();expect(submit).to_be_enabled()
            submit.tap();expect(submit).to_have_text('重試確認原訂單');assert len(routes.posted)==1
            assert bridge.call('state')['orderWrites']==1 and bridge.call('state')['available']==7
            stored=page.evaluate("sessionStorage.getItem('maodo-pending-order')");assert json.loads(stored)==routes.posted[0]
            # Reload proves browser storage persists the exact wrapper without reconstructing request ID.
            page.reload(wait_until='domcontentloaded');expect(page.locator('#syncStatus')).to_contain_text('商品與庫存更新')
            page.locator('#cartOpen').tap();expect(submit).to_have_text('重試確認原訂單')
            bridge.call('changeAuthority');count=routes.kinds.count('authority');submit.tap();wait_kind(page,'authority',count)
            expect(page.locator('#orderStatus')).to_contain_text('勿重新下單')
            expect(submit).to_have_text('重試確認原訂單');assert routes.kinds.count('authority')>count and len(routes.posted)==1
            assert page.evaluate("sessionStorage.getItem('maodo-pending-order')")==stored
            bridge.call('restoreAuthority');submit.tap();expect(page.locator('#receipt')).to_be_visible()
            assert len(routes.posted)==2 and routes.posted[0]==routes.posted[1] and routes.receipts[0]==routes.receipts[1]
            assert page.evaluate("sessionStorage.getItem('maodo-pending-order')") is None
            assert bridge.call('state')['orderWrites']==1 and bridge.call('state')['available']==7
            assert bridge.call('cancel',orderNo=routes.receipts[0]['orderNo'])['ok'] and bridge.call('state')['available']==8
            assert not errors and not routes.unexpected and bridge.call('state')['fetchCalls']==0
            print(json.dumps({'actual_browser':True,'mobile_emulation':True,'actual_iPhone':False,'legacy_quote_blocked':True,'bad_authority_blocked':True,'stored_envelope_reload':True,'mismatched_retry_blocked':True,'same_authority_exact_retry':True,'mock_post_calls':2,'unique_order_writes':1,'actual_network':0}))
        finally:context.close();browser.close()
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--self-test',action='store_true');a=ap.parse_args()
    with tempfile.TemporaryDirectory(prefix='maodo-rc2-browser-') as tmp:
        d=Path(tmp);e=materialize(d)
        test=HERE/'check-snapshot-binding.cjs'
        assert hashlib.sha256(test.read_bytes()).hexdigest()=='c23b33727c4114701bb518c91584c504d6dc11049e255470a773e73cf0005e0a'
        env={k:os.environ[k] for k in ('PATH','HOME','LANG','LC_ALL','SYSTEMROOT') if k in os.environ}
        subprocess.run(['node',str(test),str(d/'Code.gs')],cwd=d,env=env,check=True,timeout=30)
        b=Bridge(d)
        try:
            self_test(d,e,b)
            if not a.self_test:browser_test(d,e,b)
        finally:b.close()
if __name__=='__main__':
    main()
    # Preserve the original RC2 checks, then run RC5 in the same offline CI namespace.
    import sys
    subprocess.run([sys.executable,'-B',str(HERE/'rc5/run-rc5.py'),*sys.argv[1:]],check=True,timeout=180)
    subprocess.run([sys.executable,'-B',str(HERE/'rc6-run.py'),*sys.argv[1:]],check=True,timeout=180)
