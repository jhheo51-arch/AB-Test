"""Build 50 explicitly synthetic, editable campaign examples, never real results."""
import json
from pathlib import Path

# Category, audience, goal, event source, observation days, five independently varied interventions.
topics = [
 ('정기점검','점검 예정일이 다가온 수신 동의 고객','정기점검 예약','정비 예약 원장',28,[
  ('재안내 시점','첫 안내 다음 날 재안내','첫 안내 이틀 뒤 재안내'),
  ('예약 동선','센터 전화번호 안내','예약 페이지 바로가기 안내'),
  ('예약 시간 정보','센터 운영 시간 안내','예약 가능한 시간대 안내'),
  ('안내 강조점','정기점검 필요성 안내','예상 점검 소요 시간 안내'),
  ('제목 표현','정기점검 대상 안내','차량 점검 일정 확인 요청')]),
 ('시승','아직 시승하지 않은 수신 동의 잠재 고객','시승 완료','시승 방문 원장',28,[
  ('메시지 강조점','차량 가치 소개','시승 예약 편의 소개'),
  ('신청 단계','상담 신청 후 예약','시간 선택 후 예약'),
  ('예약 확인','방문 주소만 안내','방문 주소와 주차 방법 안내'),
  ('재안내 시점','예약 하루 전 안내','예약 이틀 전 안내'),
  ('체험 정보','차량 주요 사양 안내','시승 코스와 소요 시간 안내')]),
 ('온라인 쇼핑','장바구니를 남긴 수신 동의 고객','주문 완료','결제 완료 원장',7,[
  ('재안내 시점','장바구니 이탈 1시간 뒤 안내','장바구니 이탈 24시간 뒤 안내'),
  ('상품 정보','상품명만 표시','상품명과 사이즈 정보 표시'),
  ('버튼 문구','자세히 보기','장바구니 이어 보기'),
  ('배송 정보','상품 가격 강조','예상 도착일 강조'),
  ('메시지 제목','담아둔 상품 안내','구매를 이어서 진행하세요')]),
 ('콘텐츠 구독','무료 체험 종료가 다가온 수신 동의 회원','유료 구독 전환','구독 결제 원장',14,[
  ('종료 알림','체험 종료 하루 전 알림','체험 종료 사흘 전 알림'),
  ('혜택 표현','전체 콘텐츠 수 소개','회원이 이용한 분야의 콘텐츠 소개'),
  ('가격 표현','월 결제 금액 표시','동일한 월 금액과 이용 항목 표시'),
  ('버튼 문구','구독하기','계속 이용하기'),
  ('설명 순서','가격을 먼저 설명','이용 혜택을 먼저 설명')]),
 ('업무용 소프트웨어','무료 체험 중인 수신 동의 업무 계정 담당자','핵심 기능 첫 사용','제품 사용 이벤트 기록',14,[
  ('온보딩 방식','기능 목록 안내','첫 작업 체크리스트 안내'),
  ('도움말 형식','문서 도움말 연결','같은 내용의 짧은 영상 연결'),
  ('재안내 시점','가입 다음 날 안내','가입 사흘 뒤 안내'),
  ('시작 템플릿','빈 작업 공간 제시','예시 템플릿 제시'),
  ('상담 요청','문의 메일 주소 표시','상담 시간 선택 링크 표시')]),
 ('온라인 교육','강의를 신청하고 아직 시작하지 않은 수신 동의 학습자','첫 강의 수강 완료','학습 완료 이벤트 기록',14,[
  ('학습 안내','전체 커리큘럼 안내','첫 15분 학습 순서 안내'),
  ('재안내 시점','신청 다음 날 알림','신청 이틀 뒤 알림'),
  ('목표 표현','강의 학습 목표 설명','첫 강의에서 만들 결과물 설명'),
  ('버튼 문구','강의 보기','첫 강의 시작하기'),
  ('학습 시간','강의 총 시간 안내','오늘 필요한 학습 시간 안내')]),
 ('호텔 예약','숙박 검색을 마친 수신 동의 회원','숙박 예약 완료','숙박 결제 원장',7,[
  ('정보 강조','객실 사진 안내','같은 객실의 편의 시설 안내'),
  ('취소 안내','취소 규정을 링크로 안내','동일한 취소 규정을 본문 요약'),
  ('후속 알림','검색 당일 재안내','검색 다음 날 재안내'),
  ('지역 정보','호텔 주소만 표시','주소와 주요 교통편 표시'),
  ('예약 버튼','객실 알아보기','날짜별 객실 확인')]),
 ('멤버십 매장','최근 60일 동안 구매하지 않은 수신 동의 회원','매장 재구매','멤버십 구매 원장',28,[
  ('혜택 안내','적립 포인트 잔액 안내','동일한 포인트 사용 방법 안내'),
  ('상품 소개','이번 주 인기 상품 소개','이전 구매 분야의 신상품 소개'),
  ('매장 정보','가까운 매장 주소 안내','같은 매장의 운영 시간과 주소 안내'),
  ('재안내 시점','첫 안내 사흘 뒤 재안내','첫 안내 일주일 뒤 재안내'),
  ('제목 문구','회원 혜택 안내','남은 포인트를 확인하세요')]),
 ('기업 상담','자료를 내려받고 연락에 동의한 기업 담당자','상담 일정 확정','상담 예약 기록',21,[
  ('상담 안내','제품 기능 설명','담당자 업무별 사용 사례 설명'),
  ('일정 선택','가능한 시간 회신 요청','일정 선택 링크 제공'),
  ('후속 연락','자료 다운로드 다음 날 안내','자료 다운로드 사흘 뒤 안내'),
  ('자료 구성','전체 기능 소개 자료','동일 제품의 도입 절차 자료'),
  ('제목 표현','서비스 소개 후속 안내','검토 중인 업무의 질문 확인')]),
 ('행사와 커뮤니티','행사에 관심을 표시한 수신 동의 회원','행사 실제 참석','체크인 완료 기록',14,[
  ('참여 안내','행사 전체 일정 안내','관심 세션의 상세 일정 안내'),
  ('길 안내','행사장 주소 안내','주소와 입장 동선 안내'),
  ('사전 알림','행사 하루 전 알림','행사 이틀 전 알림'),
  ('참여 버튼','행사 정보 보기','참석 일정 확인하기'),
  ('준비 안내','참여 준비물 목록','준비물과 예상 진행 시간 안내')])
]
profiles=[
 ('확대 검토','B안 승자','확대 검토 가능'),
 ('차이 불확실','판단 보류','최종 확대 보류'),
 ('철회 증가','B안 승자','최종 확대 보류'),
 ('A안 우세','A안 승자','최종 확대 보류'),
 ('집계 전','결과 대기','최종 판단 대기'),
 ('개선폭 미달','B안 승자','최종 확대 보류'),
 ('관측 중','판단 보류','최종 판단 대기'),
 ('표본 미달','판단 보류','최종 확대 보류'),
 ('철회 미입력','B안 승자','최종 판단 대기'),
 ('기준 미설정','B안 승자','최종 판단 대기')]
cases=[]
for t,(category,audience,goal,source,days,variants) in enumerate(topics):
 for v,(change,a,b) in enumerate(variants):
  i=t*5+v;profile=i%10;label,winner,rollout=profiles[profile]
  total=1000+20*i;base=round(total*.12);better=round(total*.175)
  counts=dict(totalA=total,hitsA=base,totalB=total,hitsB=better,withdrawA=0,withdrawB=0)
  criteria=dict(sampleSize=total,minLift=.5,maxOptOut=2)
  complete=profile not in (4,6,7)
  if profile==1:counts['hitsB']=base+2
  if profile==2:counts['withdrawB']=round(total*.03)
  if profile==3:counts['hitsA'],counts['hitsB']=better,base
  if profile==4:counts={}
  if profile==5:criteria['minLift']=5
  if profile==7:criteria['sampleSize']=total+300
  if profile==8:counts['withdrawA']=counts['withdrawB']=''
  if profile==9:criteria={}
  question=f'{category}의 변경 요소는 {change}입니다. 두 안내가 {goal} 비율에 영향을 주는지 비교합니다.'
  condition=f'{goal}을 아직 하지 않았고 수신 동의를 유지한 경우만 안내합니다.'
  timing=change in ('재안내 시점','종료 알림','후속 알림','후속 연락','사전 알림')
  wait_a,wait_b=(a,b) if timing else ('공통 첫 안내 후 1일 동안 기다립니다.','A안과 같은 1일 동안 기다립니다.')
  action_a,action_b=('동일한 내용과 채널로 재안내합니다.','A안과 동일한 내용과 채널로 재안내합니다.') if timing else (a,b)
  plan=dict(hypothesis=question,
   a=[f'{audience}을 A안에 무작위 배정하고 공통 첫 안내를 보냅니다.',wait_a,condition,action_a],
   b=[f'같은 조건의 고객을 B안에 무작위 배정하고 같은 첫 안내를 보냅니다.',wait_b,condition,action_b],
   assignment='고객 단위 1:1 무작위 배정이며 같은 고객은 한 그룹에만 포함합니다. 이미 목표를 달성했거나 수신에 동의하지 않은 고객은 진입 전 제외합니다.',
   metric=f'주지표는 배정 고객 중 {days}일 내 {goal} 비율입니다. 보호 지표는 같은 기간의 수신 철회율입니다.',
   stopping=f'사전에 정한 각 안의 목표 표본 수에 도달하고 마지막 배정 고객의 {days}일 관측이 끝나면 종료합니다. 결과가 비슷하다는 이유로 임의 종료하지 않습니다.',
   data=[f'캠페인 배정 명부: 고객 ID, A/B 그룹, 배정 시각과 배정 고객 수',f'{source}: 같은 고객의 {goal} 여부와 완료 시각, 배정 후 {days}일 내 고유 달성 인원','수신 동의 이력: 동일 고객과 관측 기간의 고유 수신 철회 인원'])
  cases.append(dict(id=f'case-{i+1:03}',name=f'{category} / {change}',category=category,scenario=label,synthetic=True,demo=False,origin='library',
   inputs=dict(situation=question,a=a,b=b),plan=plan,customer='none',step=0,criteria=criteria,
   provenance=dict(location=f'가상 사례 {i+1:02} / {source}를 가정한 교육용 집계',period=f'가상 배정 후 {days}일',owner='가상 사례 작성'),
   counts=dict(values=counts,source='library',complete=complete),expected=dict(winner=winner,rollout=rollout)))
assert len(cases)==50 and len({x['name'] for x in cases})==50
target=Path(__file__).resolve().parents[1]/'tool/journey-comparator/cases.json'
target.write_text(json.dumps(dict(synthetic=True,description='10개 분야의 가상 캠페인 50개입니다. 실제 성과나 Gemini 응답이 아닙니다. 표본 수와 기준은 설명용 가정이며 실제 실험에서는 사전에 산정합니다.',cases=cases),ensure_ascii=False,indent=2),encoding='utf8')
print('가상 캠페인 사례 50개 생성')
