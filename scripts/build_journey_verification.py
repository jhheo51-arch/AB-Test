"""Publish only the names and statuses from the recorded 30-scenario check."""
import json
from pathlib import Path

root=Path(__file__).resolve().parents[1]/'tool/journey-comparator'
data=json.loads((root/'qa/crm-30-rerun.json').read_text(encoding='utf8'))
groups=[('시작과 설계',1,6),('집계와 승자 판단',7,17),('확대 기준과 고객 보호',18,24),('기록과 내보내기',25,29),('모바일과 화면 구성',30,30)]
result={'date':'2026-12-07','checks':[{'id':int(k),'name':v['name'],'status':v['status']} for k,v in data.items()],
        'groups':[{'name':name,'ids':list(range(a,b+1))} for name,a,b in groups]}
assert sorted(c['id'] for c in result['checks'])==list(range(1,31))
(root/'verification.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
