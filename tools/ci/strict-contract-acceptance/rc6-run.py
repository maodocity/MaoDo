"""RC6 isolated regression and browser acceptance, no external network or real records."""
import argparse, contextlib, hashlib, importlib.util, io, json, os, subprocess, tempfile, inspect
from pathlib import Path
HERE=Path(__file__).resolve().parent
PARENT=HERE
spec=importlib.util.spec_from_file_location('rc5',PARENT/'rc5/run-rc5.py')
rc5=importlib.util.module_from_spec(spec);spec.loader.exec_module(rc5);rc2=rc5.rc2
CODE='c89a5ce28af63f171f8bf1cb8e370cd1b4f48e9e'
ADMIN='304d698ff12bf71a018c3f2e737c06a453f27425'
HASHES={'rc6-checkout-hold.patch':'3f70b7ef6c729d94346bb4bd67e5f6734f5c906d6ad67d7c292b93d0ec27e309','rc6-check-checkout-hold.cjs':'7bf0d341282ec4f512b403c733b9899c66af8cfee3f236f3815c96b3c38efa64'}
def replace_once(b,old,new):
    assert b.count(old)==1,old
    return b.replace(old,new)
class Bridge(rc2.Bridge):
    def __init__(self,d):
        env={k:os.environ[k] for k in ('PATH','HOME','LANG','LC_ALL','SYSTEMROOT') if k in os.environ}
        script=(PARENT/'bridge.cjs').read_bytes();assert rc2.blob(script)=='94e298e7c8397dca2a3eb2da226f457f8048abba'
        script=replace_once(script,b'91e6e347d99d25d9a2a57a459bac57a877e06a53',CODE.encode())
        script=replace_once(script,b"const x=fixture(code),rows=",b"const x=fixture(code);x.props.set('MAODO_CHECKOUT_ACCEPT_NEW','yes');const rows=")
        script=replace_once(script,b"case 'restoreAuthority':",b"case 'hold':f.props.set('MAODO_CHECKOUT_ACCEPT_NEW','no');return state();case 'open':f.props.set('MAODO_CHECKOUT_ACCEPT_NEW','yes');return state();case 'restoreAuthority':")
        fixture=d/'bridge-rc6.cjs';fixture.write_bytes(script)
        self.proc=subprocess.Popen(['node',str(fixture),str(d/'Code.gs'),str(d/'old-Code.gs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',env=env)
def held_browser(d,endpoints,bridge):
    # Preserve the original browser assertions. Only add a synthetic hold before initial checkout and before retry.
    src=inspect.getsource(rc2.browser_test)
    src=replace_once(src,'def browser_test(', 'def held_browser_impl(')
    src=replace_once(src,"bridge.call('reset');routes=Routes(d,endpoints,bridge)","bridge.call('reset');bridge.call('hold');routes=Routes(d,endpoints,bridge);routes.mode='strict'")
    src=replace_once(src,"routes.mode='badAuthority';before=", "bridge.call('open');routes.mode='badAuthority';before=")
    src=replace_once(src,"page.reload(wait_until='domcontentloaded');expect", "bridge.call('hold');page.reload(wait_until='domcontentloaded');expect")
    src=replace_once(src,"'legacy_quote_blocked':True", "'held_quote_blocked':True,'hold_exact_retry':True")
    ns=dict(rc2.__dict__);exec(compile(src,'<held_browser_variant>','exec'),ns);ns['held_browser_impl'](d,endpoints,bridge)
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--self-test',action='store_true');a=ap.parse_args()
    for name,h in HASHES.items():assert hashlib.sha256((HERE/name).read_bytes()).hexdigest()==h,name
    for name,h in rc5.HASHES.items():assert hashlib.sha256((PARENT/'rc5'/name).read_bytes()).hexdigest()==h,name
    with tempfile.TemporaryDirectory(prefix='maodo-rc6-browser-') as path:
        d=Path(path);endpoints=rc2.materialize(d)
        old=(rc2.BASE/'tools/orders/Admin.html').read_bytes();assert rc2.blob(old)=='bdc294478b47a1999c6bc78a68db983499bf2a52';(d/'Admin.html').write_bytes(old)
        for patch,code,admin in ((PARENT/'rc5/ledger-overlay.patch',rc5.CODE,rc5.ADMIN),(HERE/'rc6-checkout-hold.patch',CODE,ADMIN)):
            for args in (['--check'],[]):subprocess.run(['git','apply',*args,str(patch)],cwd=d,check=True)
            assert rc2.blob((d/'Code.gs').read_bytes())==code;assert rc2.blob((d/'Admin.html').read_bytes())==admin
        env={k:os.environ[k] for k in ('PATH','HOME','LANG','LC_ALL','SYSTEMROOT') if k in os.environ}
        r=subprocess.run(['node',str(HERE/'rc6-check-checkout-hold.cjs'),str(d/'Code.gs')],cwd=d,env=env,check=True,timeout=60,capture_output=True,text=True);output=json.loads(r.stdout.strip().splitlines()[-1]);assert output.get('checks',output.get('pass'))==29,output;print(json.dumps({'hold':output}))
        # The only fixture change is explicit open state required by the new fail-closed contract; preserve assertions.
        regress=d/'regression';regress.mkdir();(d/'bridge.cjs').write_bytes((PARENT/'bridge.cjs').read_bytes())
        tests=[('check-claim-ledger-integrity.cjs',[str(d/'Code.gs')],46),('check-strict-batch.cjs',[str(d/'Code.gs'),str(d/'Admin.html'),CODE,ADMIN],53),('check-strict-batch-ui.cjs',[str(d/'Code.gs'),str(d/'Admin.html'),CODE,ADMIN],40),('check-snapshot-binding.cjs',[str(d/'Code.gs')],26),('check-maintenance-gate.cjs',[str(d/'Code.gs'),CODE],74)]
        total=0
        for name,args,expected in tests:
            s=(PARENT/'rc5'/name).read_text();s=s.replace(rc5.CODE,CODE)
            s=replace_once(s,'const body=String.raw`\n','const body=String.raw`\nconst originalFixture53920=fixture;fixture=function(code){const f=originalFixture53920(code);f.props.set("MAODO_CHECKOUT_ACCEPT_NEW","yes");return f;};\n')
            dest=regress/name;dest.write_text(s)
            r=subprocess.run(['node',str(dest),*args],cwd=d,env=env,check=True,timeout=60,capture_output=True,text=True)
            output=json.loads(r.stdout.strip().splitlines()[-1]);count=output.get('pass',output.get('checks'));assert count==expected,(name,output);total+=count;print(json.dumps({'test':name,'checks':count}))
        assert total==239
        bridge=Bridge(d)
        try:
            report=io.StringIO()
            with contextlib.redirect_stdout(report):rc2.self_test(d,endpoints,bridge)
            state=json.loads(report.getvalue().strip().splitlines()[-1]);assert state['self_test'] and state['actual_network']==0;state['snapshot_backend']=CODE;print(json.dumps(state))
            if not a.self_test:rc2.browser_test(d,endpoints,bridge);held_browser(d,endpoints,bridge)
        finally:bridge.close()
        print(json.dumps({'rc6_candidate':CODE,'admin':ADMIN,'assertions':total+29,'actual_browser':not a.self_test,'real_google':False,'physical_iphone':False,'real_orders':0}))
if __name__=='__main__':main()
