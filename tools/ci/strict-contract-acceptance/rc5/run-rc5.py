"""Exact RC5 candidate test, no live services, requires parent draft CI isolation."""
import argparse, contextlib, hashlib, importlib.util, io, json, os, subprocess, tempfile
from pathlib import Path
HERE=Path(__file__).resolve().parent
PARENT=HERE.parent
spec=importlib.util.spec_from_file_location('rc2',PARENT/'run-rc2.py')
rc2=importlib.util.module_from_spec(spec);spec.loader.exec_module(rc2)
CODE='fea2f450028ce53f30cfeaf10612ec0d0cf50699'
ADMIN='566dac6f7f7b957b3bf6a56bd89ecd9511664cbe'
HASHES={
'ledger-overlay.patch':'2c3edaad9e58b9c6712e3bf522942ba0a849db885dd3e5b6b1dcc340cf895aff',
'check-claim-ledger-integrity.cjs':'ebff3b7b7186a2ebcd4151cd334fc73de3d0db59dbf135bb1a91d5a18918c736',
'check-maintenance-gate.cjs':'17a5a1fb604b5266dbaa4384fe1c70c8f65d03425e2b9cba208d34043d3fe114',
'check-snapshot-binding.cjs':'efe35848d41e91e39be5ff29814c402ca48de8b692e7436acefd43ff8d852ecc',
'check-strict-batch-ui.cjs':'af1a2fa2c0b83595706c37b944592c28fec6d8bc2bfed43c37492c78d3b7ad93',
'check-strict-batch.cjs':'64b1ee576704c61001eb02c2169d4f6ec2250c94e6ec678877c48dde9f3618b2'}
class Bridge(rc2.Bridge):
    def __init__(self,d):
        env={k:os.environ[k] for k in ('PATH','HOME','LANG','LC_ALL','SYSTEMROOT') if k in os.environ}
        script=(PARENT/'bridge.cjs').read_bytes()
        assert rc2.blob(script)=='94e298e7c8397dca2a3eb2da226f457f8048abba'
        assert script.count(b'91e6e347d99d25d9a2a57a459bac57a877e06a53')==1
        fixture=d/'bridge-rc5.cjs'
        fixture.write_bytes(script.replace(b'91e6e347d99d25d9a2a57a459bac57a877e06a53',CODE.encode()))
        self.proc=subprocess.Popen(['node',str(fixture),str(d/'Code.gs'),str(d/'old-Code.gs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',env=env)
def main():
    ap=argparse.ArgumentParser();ap.add_argument('--self-test',action='store_true');a=ap.parse_args()
    for name, expected in HASHES.items():assert hashlib.sha256((HERE/name).read_bytes()).hexdigest()==expected,name
    with tempfile.TemporaryDirectory(prefix='maodo-rc5-browser-') as path:
        d=Path(path);endpoints=rc2.materialize(d)
        old=(rc2.BASE/'tools/orders/Admin.html').read_bytes()
        assert rc2.blob(old)=='bdc294478b47a1999c6bc78a68db983499bf2a52'
        (d/'Admin.html').write_bytes(old)
        patch=HERE/'ledger-overlay.patch'
        for args in (['--check'],[]):
            subprocess.run(['git','apply',*args,str(patch)],cwd=d,check=True)
        assert rc2.blob((d/'Code.gs').read_bytes())==CODE
        assert rc2.blob((d/'Admin.html').read_bytes())==ADMIN
        env={k:os.environ[k] for k in ('PATH','HOME','LANG','LC_ALL','SYSTEMROOT') if k in os.environ}
        testargs=[
            ('check-claim-ledger-integrity.cjs',[str(d/'Code.gs')],46),
            ('check-strict-batch.cjs',[str(d/'Code.gs'),str(d/'Admin.html'),CODE,ADMIN],53),
            ('check-strict-batch-ui.cjs',[str(d/'Code.gs'),str(d/'Admin.html'),CODE,ADMIN],40),
            ('check-snapshot-binding.cjs',[str(d/'Code.gs')],26),
            ('check-maintenance-gate.cjs',[str(d/'Code.gs'),CODE],74)]
        total=0
        for name,args,expected in testargs:
            result=subprocess.run(['node',str(HERE/name),*args],cwd=d,env=env,check=True,timeout=60,capture_output=True,text=True)
            output=json.loads(result.stdout.strip().splitlines()[-1]);count=output.get('pass',output.get('checks'));assert count==expected,(name,output)
            total+=count;print(json.dumps({'test':name,'checks':count,'report':output},ensure_ascii=False))
        assert total==239
        bridge=Bridge(d)
        try:
            report=io.StringIO()
            with contextlib.redirect_stdout(report):rc2.self_test(d,endpoints,bridge)
            state=json.loads(report.getvalue().strip().splitlines()[-1]);assert state['self_test'] and state['actual_network']==0
            state['snapshot_backend']=CODE;print(json.dumps(state))
            if not a.self_test:rc2.browser_test(d,endpoints,bridge)
        finally:bridge.close()
        print(json.dumps({'rc5_candidate':CODE,'admin':ADMIN,'assertions':total,'actual_browser':not a.self_test,'real_google':False,'physical_iphone':False,'real_orders':0}))
if __name__=='__main__':main()
