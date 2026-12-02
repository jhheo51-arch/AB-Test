"""Check release aggregate metadata against exact runtime files and real logs."""
from pathlib import Path
import json,hashlib,re,argparse
from release_status import STORAGE, STARTSCREEN_CHANGES, PROFILE_CHANGES, compare_controls

def verify(root):
 root=Path(root)
 def load(n):return json.loads((root/n).read_text(encoding='utf-8'))
 def sha(n):return hashlib.sha256((root/n).read_bytes()).hexdigest()
 s=load('verification.json');run=load('integration_verification.json');baseline=load('conditions-evidence/BASELINE_CONTROLS.json')
 assert s['status']==run['status']=='PASS' and all(r['exit_code']==0 for r in run['checks'])
 assert s['integration_suite']['scripts']==len(run['checks']) and s['timestamp_utc']==run['timestamp_utc']
 expected=({p.name for pattern in ['*.js','*.css'] for p in root.glob(pattern)}|{'index.html','server.py','advisor.py','launch.py','launch.cmd','engine-issue-codes.json'})
 assert set(s['source_sha256'])==expected,'runtime manifest omits files'
 assert all(sha(n)==h for n,h in s['source_sha256'].items()),'stale runtime SHA-256'
 assert s['baseline']==baseline,'historical baseline changed/rewritten in aggregate'
 changed=s['intentional_baseline_control_changes'];preserved=s['preserved_baseline_bytes']
 assert set(changed)=={'engine.js','workflow.css','column-mapping.js','workflow.js','design-ui.js','help/walkthrough.mp4'} and set(preserved)==set(baseline['controls'])-set(changed)
 assert all(v and sha(n)==baseline['controls'][n]['sha256'] for n,v in preserved.items())
 assert all(v['current_sha256']==sha(n) and v['historical_sha256']==baseline['controls'][n]['sha256'] and v['reason'] for n,v in changed.items())
 from validate_walkthrough_media import EXPECTED
 video=s['video'];decode=load('evidence/tutorial_media_validation.json')
 assert video['sha256']==sha('help/walkthrough.mp4')==EXPECTED
 assert set(video['asset_sha256'])=={'help/walkthrough.mp4','help/walkthrough.ko.srt','help/walkthrough.timeline.json'}
 assert all(sha(n)==h for n,h in video['asset_sha256'].items())
 assert video['full_decode']==decode and decode['status']=='PASS' and decode['sha256']==EXPECTED and decode['full_decode_returncode']==0
 assert video['design_feature_tutorial_added'] and video['conditions_tutorial_added']
 assert all(abs(row['duration']-160.16)<.05 and row['width']==1280 and row['height']==900 for row in video['current_metadata'])
 units=[]
 for r in run['checks']:
  if r['test'].endswith('_smoke'):units.append(len(re.findall(r'^PASS ',(root/r['log']).read_text(encoding='utf-8'),re.M)))
 assert sum(units)==s['unit_group_total']==sum(r['groups'] for r in s['unit_groups'])
 for n,count in s['browser_checks'].items():
  record=load(n)
  assert len(record['checks'])==record['count']==count and record['status']=='PASS' and all(row['pass'] is True for row in record['checks'])
 assert s['browser_check_total']==sum(s['browser_checks'].values())
 from release_status import verify as verify_status,counts
 status_check=verify_status(root,s)
 assert s['current_verified_counts']==counts(s),'stale current release counts'
 assert load('r08-evidence/ENVIRONMENT_VERIFICATION.json')['status']=='PASS'
 semantic=s['semantic_regressions'];text=(root/semantic['log']).read_text(encoding='utf-8')
 match=re.search(r'^RESULT (\d+) semantic assertions passed \((\d+) engine gate cases;',text,re.M);assert match
 assert tuple(map(int,match.groups()))==(semantic['cases'],semantic['engine_gate_cases_included'])
 assert len(re.findall(r'^PASS ',text,re.M))==semantic['cases']
 upstream=load('startscreen-evidence/BASELINE.json');current=s['upstream_integration']
 assert current['base_commit']==upstream['base_commit']=='ff6d463adbafa5b5525204ab9bc3adb6a8f10465'
 assert current['baseline_sha256']==sha('startscreen-evidence/BASELINE.json')
 preserved, changes=compare_controls(root,upstream['controls'],upstream['preserved_controls'],STARTSCREEN_CHANGES)
 assert current['preserved_bytes']==dict.fromkeys(preserved,True) and current['intentional_changes']==changes
 assert s['storage']==STORAGE
 for row in load('integration-evidence/PROVIDED_EXAMPLES.json'):assert sha('examples/projects/'+row['name'])==row['sha256']
 profile=s['column_profile']
 assert {k:v for k,v in profile.items() if k not in {'fixture_sha256','baseline_commit','preserved_sha256','intentional_changes'}}=={'format':'ab-column-profile','version':1,'max_bytes':8192,'raw_headers_stored':False,'raw_rows_stored':False,'arm_values_stored':False,'automatic_persistence':False,'conditions_inherited':False,'project_schema':8,'csv_plan_schema':7,'rollout_schema':8,'tutorial_covers_profiles':False,'browser_record':'column_profile_verification.json','node_log':'evidence/integration/column_profile_smoke.log'}
 assert profile['fixture_sha256']==sha('examples/SYNTHETIC_CRM_MAPPING.csv')
 pb=load('profile-evidence/BASELINE.json');assert profile['baseline_commit']==pb['commit']=='ce355644e9a58165494b13f8192aee13dd09ef2e'
 pc={'worker.js','design.js','design-ui.js','conditions.js','help/walkthrough.mp4','help/walkthrough.ko.srt','help/walkthrough.timeline.json','tests/semantic_edges.cjs'}
 preserved, changes=compare_controls(root,{n:pb['files']['app/'+n] for n in pc},pc,PROFILE_CHANGES)
 assert profile['preserved_sha256']==preserved and profile['intentional_changes']==changes
 assert load(profile['browser_record'])['status']=='PASS' and any(r['test']=='verify_column_profiles' for r in run['checks'])
 assert any(r['test']=='column_profile_smoke' for r in run['checks'])
 return {'status':'PASS','current_status':status_check,'runtime_hashes_checked':len(s['source_sha256']),'historical_baseline_sha256':sha('conditions-evidence/BASELINE_CONTROLS.json'),'scripts':len(run['checks']),'unit_groups':s['unit_group_total'],'separate_semantic_cases':semantic['cases'],'engine_gate_cases_included':semantic['engine_gate_cases_included'],'browser_checks':s['browser_check_total'],'preserved_control_count':len(preserved),'intentional_changed_controls':list(changed),'scope':'actual metadata/file hashes and retained execution logs; no invented execution or remote readback'}
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--root',default=str(Path(__file__).resolve().parents[1]));a.add_argument('--output');args=a.parse_args();result=verify(args.root)
 if args.output:Path(args.output).write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8')
 print(json.dumps(result,ensure_ascii=False,indent=2))
