"""Share count derivation between release generation and verification.
Only source tool/STATUS.json or ZIP-owned app-root STATUS.json is eligible.
Never traverse to an arbitrary extraction parent or create a missing target.
"""
from pathlib import Path
from hashlib import sha256
import json

STORAGE = {
 'schema':10, 'csv_plan_schema':7, 'rollout_schema':8, 'guided_rollout_schema':9,
 'rollout_followup_schema':10, 'legacy_imports':[2,3,4,5,6,7,8,9], 'same_save_parse_normalization':True,
 'audience_guided_maxlength':300,
}

STARTSCREEN_CHANGES = {
 'design-ui.js':'Connect the guided design flow to rollout criteria.',
 'index.html':'Collect criteria before results and show decision-specific next actions.',
 'project-schema.js':'Accept guided rollout plans in format 9 and follow-up notes in format 10.',
 'rollout.js':'Support guided criteria, decision-specific next actions and follow-up notes.',
 'workflow.css':'Style the guided rollout flow.',
}

PROFILE_CHANGES = {'design-ui.js':STARTSCREEN_CHANGES['design-ui.js']}

def compare_controls(root, baseline, names, changes):
 assert set(changes) <= set(names), 'unknown historical control'
 preserved, changed = {}, {}
 for name in names:
  historical = baseline[name]['sha256']
  current = sha256((root/name).read_bytes()).hexdigest()
  if name in changes:
   assert current != historical, name
   changed[name] = {'historical_sha256':historical,'current_sha256':current,'reason':changes[name]}
  else:
   assert current == historical, f'unexpected change to historical control: {name}'
   preserved[name] = current
 return preserved, changed

def counts(summary):
 return {'scripts':summary['integration_suite']['scripts'],'smoke_unit_groups':summary['unit_group_total'],'separate_semantic_cases':summary['semantic_regressions']['cases'],'engine_gate_cases_included_in_semantic':summary['semantic_regressions']['engine_gate_cases_included'],'browser_checks':summary['browser_check_total']}

def storage(summary):
 s=summary['storage'];return {'storage_schema':s['schema'],'csv_plan_storage_schema':s['csv_plan_schema'],'rollout_storage_schema':s['rollout_schema'],'guided_rollout_storage_schema':s['guided_rollout_schema'],'rollout_followup_storage_schema':s['rollout_followup_schema'],'legacy_storage_versions':s['legacy_imports']}

def target(root):
 root=Path(root).resolve()
 if root.name=='app' and root.parent.name=='tool':candidate=root.parent/'STATUS.json'
 else:candidate=root/'STATUS.json'
 if not candidate.is_file():return None
 data=json.loads(candidate.read_text(encoding='utf-8'))
 assert data.get('app')=='tool/app' and data.get('release_metadata')=='tool/app/verification.json','unexpected STATUS contract'
 return candidate

def sync(root,summary):
 path=target(root)
 if path is None:return {'status':'ABSENT','written':False}
 data=json.loads(path.read_text(encoding='utf-8'));data['current_verified_counts']=counts(summary);data.setdefault('conditions',{}).update(storage(summary));data['current_base_commit']=summary['upstream_integration']['base_commit'];data['metadata_policy']='Current runtime SHA-256 and actual log-derived counts; historical controls unchanged, intentional changes tracked separately; CSV/plan format 7, basic rollout format 8, guided rollout format 9, and rollout follow-up format 10.'
 path.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
 return {'status':'SYNCED','written':True,'counts':data['current_verified_counts']}

def verify(root,summary):
 path=target(root)
 if path is None:return {'status':'ABSENT','written':False}
 data=json.loads(path.read_text(encoding='utf-8'))
 assert data.get('current_verified_counts')==counts(summary),'stale STATUS current_verified_counts'
 assert data.get('current_base_commit')==summary['upstream_integration']['base_commit'],'stale STATUS current base'
 assert all(data.get('conditions',{}).get(k)==v for k,v in storage(summary).items()),'stale STATUS storage contract'
 return {'status':'PASS','counts':data['current_verified_counts'],'storage':storage(summary)}
