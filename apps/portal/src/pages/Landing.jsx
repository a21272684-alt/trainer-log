import { useState, useEffect, useRef, Fragment } from 'react'
import { Link } from 'react-router-dom'
import { trackEvent, detectPlatform } from '@trainer-log/shared/lib/analytics'
import { supabase } from '@trainer-log/shared/lib/supabase'
import { isNativeApp } from '../lib/nativeAuth'

// iOS 앱(Capacitor)에서 '오운 소개 보기'로 들어온 랜딩은 아래를 숨김
//  - 요금제 섹션, 가격·충전 FAQ (인앱결제 없이 심사 통과 조건 — 가이드라인 3.1.1 / 3.1.3(f))
//  - PWA·홈 화면 추가·브라우저 안내 FAQ, CRM '곧 출시' 카드·링크 (웹사이트 감싼 앱 인상 — 4.2)
const HIDE_PURCHASE = isNativeApp()
// 오운 앱(안드로이드 TWA · iOS · 홈 화면 앱) 안에서 연 랜딩 — 맨 아래 '앱 설치' 띠를 숨김
const IN_APP = detectPlatform() !== 'web'
const PURCHASE_FAQ_RE = /가격|요금|충전|구독|결제|유료|\bPro\b|프리미엄|Premium/i
const WEB_ONLY_FAQ_RE = /홈 화면|PWA|브라우저/i
// iOS 앱 소개 화면에선 앱에 없는 기능을 소개하지 않는다 (4.2 · 2.3.1)
//  - 커뮤니티: 웹 전용 · 아직 비공개 / PDF 저장: iOS 앱에선 숨김(#132)
const appMemberFeatures = list => list
  .filter(f => !/커뮤니티/.test(`${f.title || ''} ${f.desc || ''}`))
  .map(f => /PDF/i.test(f.desc || '') ? { ...f, desc: '트레이너가 보낸 수업일지를 앱에서 바로 확인해요' } : f)

// ── 데이터 ────────────────────────────────────────────────────

const TRAINER_FEATURES = [
  { icon: '✦', title: 'AI 수업일지 자동 생성', desc: '녹음 파일 업로드만 하면 AI가 완성된 수업일지를 작성해줘요' },
  { icon: '👥', title: '회원 관리 올인원', desc: '상태 배지·결제 내역·정지 이력·방문 경로까지 한 곳에' },
  { icon: '📅', title: '주간 스케줄', desc: '수업·개인 일정을 블록으로 관리하고 수업 전 푸시 알림 발송' },
  { icon: '📊', title: '매출 자동 분석', desc: '세션 단가 기반 수익·미진행 세션 잔존가치를 자동 계산' },
  { icon: '⏸', title: '정지(홀딩) 관리', desc: '기간·사유·사진까지 기록하고 회원 상태에 자동 반영' },
  { icon: '🔔', title: '브라우저 종료 알림', desc: '앱을 닫아도 VAPID 푸시로 수업 시작 전 미리 알림' },
]

const MEMBER_FEATURES = [
  { icon: '📋', title: '수업일지 열람', desc: 'PDF 저장·복사로 내 성장 기록을 언제든 꺼내볼 수 있어요' },
  { icon: '⚖️', title: '체중·건강 추적', desc: '공복/저녁 체중, 수면 레벨을 기록하고 14일 추이를 확인' },
  { icon: '🏃', title: '개인운동 일지', desc: '60+ 종목 자동완성, 세트·볼륨 계산, 운동 동작 일러스트' },
  { icon: '🤝', title: '회원 커뮤니티', desc: '같은 센터 회원들과 운동 일상을 사진·이모지로 공유' },
]

const PROBLEMS = [
  {
    icon: '😮‍💨',
    title: '수업 끝나고 일지 쓰는 데 30분씩 쓰고 계신가요?',
    desc: '운동 종목, 세트 수, 느낀 점… 기억에 의존해서 손으로 하나하나 적다 보면 하루가 다 가요. 정작 다음 회원 준비는 뒷전이 되고요.',
  },
  {
    icon: '👻',
    title: '연락 없이 사라지는 회원, 막을 방법이 없었나요?',
    desc: '재등록 시기가 됐는데도 아무 신호가 없어요. 출석이 줄고 있다는 걸 알면서도 어떻게 말을 꺼내야 할지 모르죠.',
  },
  {
    icon: '📉',
    title: '이번 달 매출이 얼마인지 바로 답할 수 있나요?',
    desc: '엑셀도, 메모장도, 카카오톡도 다 따로따로. 세션 단가 × 잔여 횟수 계산을 머릿속으로 하고 계신다면, 이미 시간을 낭비하고 있는 거예요.',
  },
]

const SOLUTIONS = [
  {
    icon: '✦',
    title: '녹음만 올리면 일지가 완성돼요',
    desc: 'AI가 수업 내용을 분석해 운동 종목·세트·피드백을 완성된 일지로 만들어줘요. 회원에게는 회원 앱으로 바로 발송.',
    tag: 'AI 수업일지',
  },
  {
    icon: '🔔',
    title: '이탈 징후를 미리 알려줘요',
    desc: '출석률·건강기록·수업 평점을 분석해 이탈위험 회원을 자동으로 감지해요. 연락 타이밍을 놓치지 마세요.',
    tag: '이탈위험 감지',
  },
  {
    icon: '📊',
    title: '매출이 실시간으로 계산돼요',
    desc: '결제를 등록하면 세션 단가·잔존가치·월 매출이 자동으로 집계돼요. 대관·프리랜서·정직원 고용형태별 세금 계산도 지원해요.',
    tag: '매출 자동 분석',
  },
]

const STATS = [
  { num: '3분', label: '첫 수업일지 완성까지', sub: '녹음 업로드부터 발송까지' },
  { num: '98%', label: '리포트 평균 열람률', sub: '회원이 실제로 확인하는 일지' },
  { num: '0원', label: '시작 비용', sub: '무료 플랜으로 지금 바로 시작' },
]

// certified: true 일 때만 "인증된 사용자" 뱃지 노출. 실명·인스타 확보된 실제 인증 후기에만 true.
// 아래 3개는 placeholder(가명) → false. admin / DB(landing_reviews) 로 실제 후기 교체 시 certified:true 지정.
const REVIEWS = [
  {
    name: '김O준 트레이너',
    location: '서울 마포구 · 1인샵',
    text: '수업 끝나고 일지 쓰는 게 제일 귀찮았는데, 녹음 올리면 알아서 써줘서 진짜 편해요. 회원들도 리포트 받으면 좋아해서 재등록률이 확실히 올라갔어요.',
    rating: 5,
    initial: '김',
    photo: '',
    instagram: '',
    certified: false,
  },
  {
    name: '이O현 트레이너',
    location: '경기 성남 · 프리랜서',
    text: '이탈위험 기능이 신기해요. 출석이 줄던 회원한테 미리 연락했더니 "연락 와줘서 감사하다"고 하더라고요. 그 회원 재등록했어요.',
    rating: 5,
    initial: '이',
    photo: '',
    instagram: '',
    certified: false,
  },
  {
    name: '박O영 트레이너',
    location: '부산 해운대 · 센터 소속',
    text: '매출 계산을 엑셀로 하다가 이걸로 바꿨는데 시간이 확 줄었어요. 세금 계산까지 해주는 건 몰랐는데 정산 탭 보고 깜짝 놀랐어요.',
    rating: 5,
    initial: '박',
    photo: '',
    instagram: '',
    certified: false,
  },
]

const KAKAO_MSGS = [
  { from: '회원', text: '트레이너님!! 리포트 너무 자세해서 깜짝 놀랐어요 ㅠㅠ 이렇게까지 신경 써주시다니 감동이에요 🥹', time: '오후 8:23' },
  { from: '회원', text: '오늘 운동 기록 딱 정리돼서 왔네요! 다음 수업도 기대돼요 💪', time: '오후 10:05' },
  { from: '회원', text: '와 선생님 이거 뭐예요?? 제 운동 내용이 다 정리돼있어요 ㅋㅋㅋ 친구한테도 자랑했어요', time: '오후 7:41' },
]

const TARGETS = [
  {
    type: '1인샵 운영 트레이너',
    icon: '🏠',
    color: '#c8f135',
    textColor: '#3f6212',
    bg: 'rgba(200,241,53,0.08)',
    border: 'rgba(200,241,53,0.3)',
    points: [
      '혼자 다 하느라 행정에 시간 다 빼앗기는 분',
      '회원 관리·매출·일지를 하나로 합치고 싶은 분',
      '더 많은 시간을 수업 품질에 쓰고 싶은 분',
    ],
  },
  {
    type: '프리랜서 트레이너',
    icon: '🧳',
    color: '#60a5fa',
    textColor: '#1d4ed8',
    bg: 'rgba(96,165,250,0.08)',
    border: 'rgba(96,165,250,0.3)',
    points: [
      '센터별 회원을 따로 관리하기 복잡한 분',
      '수수료·세금 계산이 번거로운 분',
      '이탈 걱정 없이 안정적인 수업을 원하는 분',
    ],
  },
  {
    type: '센터 소속 트레이너',
    icon: '🏢',
    color: '#a78bfa',
    textColor: '#7c3aed',
    bg: 'rgba(167,139,250,0.08)',
    border: 'rgba(167,139,250,0.3)',
    points: [
      '재등록률을 높여 인센티브를 늘리고 싶은 분',
      '회원과의 관계를 전문적으로 보여주고 싶은 분',
      '주간 리포트로 센터 내 신뢰를 쌓고 싶은 분',
    ],
  },
]

const PLANS = [
  {
    name: '무료 플랜',
    price: '0원',
    period: '영구 무료',
    highlight: false,
    tag: null,
    color: '#64748b',
    features: [
      'AI 수업일지 월 20회',
      '회원 관리 (최대 20명)',
      '수업 리포트 회원 앱 발송',
      '체중·건강 기록',
      '주간 스케줄',
      '매출 기본 분석',
    ],
    cta: '무료로 시작하기',
    ctaLink: '/trainer',
    note: '결제 수단 등록 불필요',
  },
  {
    name: 'Pro 플랜',
    price: '준비 중',
    period: '출시 예정',
    highlight: true,
    tag: '곧 출시',
    color: '#c8f135',
    features: [
      'AI 수업일지 무제한',
      '회원 관리 무제한',
      '이탈위험 자동 감지',
      '고용형태별 세금 계산',
      '주간 센터 리포트',
      '우선 고객 지원',
    ],
    cta: '출시 알림 받기',
    ctaLink: 'mailto:support@trainerlog.app?subject=Pro 플랜 출시 알림 신청',
    note: '얼리어답터 할인 예정',
  },
]

const COMPARISON = [
  { feature: 'AI 수업일지 작성',  legacy: '수기 메모 · 10~30분',      ours: 'AI 자동 생성 · 3분' },
  { feature: '회원 리포트 발송',  legacy: '별도 없음',                 ours: '회원 앱 자동 발송' },
  { feature: '이탈 회원 감지',    legacy: '감 또는 직접 연락',          ours: 'AI 이탈위험 자동 알림' },
  { feature: '매출 계산',         legacy: '엑셀·메모장 수기 집계',      ours: '결제 등록 시 자동 집계' },
  { feature: '건강 기록 추적',    legacy: '없음',                      ours: '체중·수면·체성분 추적' },
  { feature: '회원 전용 포털',    legacy: '없음',                      ours: '전용 포털 + 개인운동 일지' },
  { feature: '시작 비용',         legacy: '유료 구독 필요',             ours: '0원 (무료 플랜)' },
]

const FAQS = [
  {
    q: 'AI 수업일지를 만들려면 별도 비용이 드나요?',
    a: '크레딧 방식으로 운영돼요. 가입 시 기본 크레딧이 지급되며, 크레딧 1개로 AI 수업일지를 1회 생성할 수 있어요. 추가 크레딧은 합리적인 가격으로 충전할 수 있어요.',
  },
  {
    q: '회원이 별도로 앱을 설치해야 하나요?',
    a: '아니요. 회원은 회원 앱에서 바로 수업 리포트를 확인할 수 있어요. 앱 설치 없이 브라우저로 접속하면 되고, 홈 화면에 추가(PWA)하면 앱처럼 사용할 수 있어요.',
  },
  {
    q: '트레이너 여러 명이 함께 쓸 수 있나요?',
    a: '현재는 트레이너 개인 계정 단위로 운영돼요. 각 트레이너가 개별 계정을 만들어 사용하면 됩니다. 센터 단위 플랜은 Pro 출시와 함께 검토 중이에요.',
  },
  {
    q: '기존에 쓰던 데이터를 옮겨올 수 있나요?',
    a: '현재는 직접 입력 방식만 지원해요. 회원 등록은 간단한 양식으로 빠르게 입력할 수 있어요. 데이터 마이그레이션 기능은 Pro 플랜과 함께 제공될 예정이에요.',
  },
  {
    q: '스마트폰에서도 잘 되나요?',
    a: '네. 모바일 브라우저에 최적화되어 있어요. 홈 화면에 추가(PWA)하면 앱처럼 사용할 수 있고, 수업 전 푸시 알림도 받을 수 있어요.',
  },
  {
    q: 'Pro 플랜 가격은 얼마인가요?',
    a: '아직 확정되지 않았어요. 얼리어답터분들에게 더 합리적인 가격으로 제공할 예정이에요. 출시 알림을 신청해두시면 가장 먼저 안내드릴게요.',
  },
]


// ── 애니메이션 헬퍼 ───────────────────────────────────────────

// 뷰포트 진입 감지
function useInView(threshold = 0.12) {
  const ref = useRef(null)
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const obs = new IntersectionObserver(
      ([e]) => { if (e.isIntersecting) { setInView(true); obs.disconnect() } },
      { threshold }
    )
    if (ref.current) obs.observe(ref.current)
    return () => obs.disconnect()
  }, [])
  return [ref, inView]
}

// 섹션 전체: 아래에서 위로 페이드인
function FadeUp({ children, delay = 0 }) {
  const [ref, inView] = useInView(0.1)
  return (
    <div ref={ref} style={{
      opacity: inView ? 1 : 0,
      transform: inView ? 'translateY(0px)' : 'translateY(52px)',
      transition: `opacity 0.85s cubic-bezier(.22,1,.36,1) ${delay}ms, transform 0.85s cubic-bezier(.22,1,.36,1) ${delay}ms`,
    }}>
      {children}
    </div>
  )
}

// 카드: 왼쪽에서 슬라이드인 (delay로 순차 등장)
function SlideCard({ children, delay = 0 }) {
  const [ref, inView] = useInView(0.06)
  return (
    <div ref={ref} style={{
      opacity: inView ? 1 : 0,
      transform: inView ? 'translateX(0px)' : 'translateX(-52px)',
      transition: `opacity 0.65s ease ${delay}ms, transform 0.65s cubic-bezier(.22,1,.36,1) ${delay}ms`,
      height: '100%',
    }}>
      {children}
    </div>
  )
}

// 후기 카드 (옵션2 — 상단 큰 배너 이미지). marquee / 정적 양쪽에서 재사용.
function ReviewCard({ r, ariaHidden }) {
  return (
    <div className="ld-mq-card" role="listitem" aria-hidden={ariaHidden ? 'true' : undefined}>
      {/* 상단 큰 배너 이미지 — 사진 있으면 img, 없으면 이니셜 그라데이션 폴백 */}
      {r.photo
        ? <img src={r.photo} alt={r.name} className="ld-mq-photo"
            style={{ objectPosition: `50% ${typeof r.photo_focus_y === 'number' ? r.photo_focus_y : r.photo_position === 'center' ? 50 : r.photo_position === 'bottom' ? 100 : 0}%` }}
            onError={e => { e.target.style.display='none'; e.target.nextSibling.style.display='flex' }}
          />
        : null
      }
      <div className="ld-mq-photo ld-mq-photo-fallback" style={{display: r.photo ? 'none' : 'flex'}}>
        {r.initial || r.name?.[0] || '?'}
      </div>
      {/* 본문 */}
      <div className="ld-mq-body">
        {/* 별점 */}
        <div style={{display:'flex',marginBottom:'12px'}}>
          {[...Array(r.rating||5)].map((_, j) => (
            <span key={j} style={{color:'#f59e0b',fontSize:'14px'}}>★</span>
          ))}
        </div>
        {/* 후기 텍스트 */}
        <p style={{fontSize:'13px',color:'#334155',lineHeight:1.85,margin:'0 0 16px',flex:1}}>"{r.text}"</p>
        {/* 이름 · 지역 · 인스타 */}
        <div>
          <div style={{fontSize:'14px',fontWeight:700,color:'#0f172a',marginBottom:'2px'}}>{r.name}</div>
          <div style={{fontSize:'11px',color:'#94a3b8'}}>{r.location}</div>
          {r.instagram && (
            <a
              href={`https://instagram.com/${(r.instagram||'').replace('@','')}`}
              target="_blank" rel="noopener noreferrer"
              onClick={e => e.stopPropagation()}
              style={{display:'inline-flex',alignItems:'center',gap:'4px',
                fontSize:'11px',color:'#e1306c',fontWeight:600,
                textDecoration:'none',marginTop:'3px'}}
            >
              <span style={{fontSize:'12px'}}>📸</span>
              {r.instagram.startsWith('@') ? r.instagram : `@${r.instagram}`}
            </a>
          )}
        </div>
        {/* 인증 뱃지 — certified:true 일 때만 */}
        {r.certified && (
          <div style={{marginTop:'14px',paddingTop:'14px',borderTop:'1px solid #f1f5f9'}}>
            <span style={{display:'inline-flex',alignItems:'center',gap:'5px',
              fontSize:'11px',fontWeight:700,color:'#3f6212',
              background:'rgba(200,241,53,0.22)',border:'1px solid rgba(132,204,22,0.4)',
              padding:'4px 10px',borderRadius:'20px'}}>
              <span style={{fontSize:'12px'}}>✓</span> 인증된 사용자
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

// 후기 marquee — 등록된 N개 카드를 가로로 한 줄(복제 X)로 흘려보내고,
// 트랙 전체가 viewport 를 빠져나가면 처음부터 다시 시작.
// 한 트랙에 카드 복제가 없으므로 한 사이클 안에서 동일인이 동시 노출되는 일은 절대 없음.
// 한 사이클 끝 ↔ 다음 사이클 시작 사이에 viewport 폭만큼의 빈 간격이 자연스럽게 생김.
function ReviewMarquee({ reviews, paused, onToggle }) {
  const trackRef = useRef(null)
  const [dur, setDur] = useState(30) // 초 단위, 마운트 후 트랙/viewport 폭에 비례해 동적 계산

  useEffect(() => {
    const el = trackRef.current
    if (!el) return
    const compute = () => {
      const trackW = el.scrollWidth
      const viewW  = window.innerWidth
      const speed  = 130 // px/sec — 카드 한 장(≈520px) 4초 통과 기준
      setDur((trackW + viewW) / speed)
    }
    compute()
    window.addEventListener('resize', compute)
    return () => window.removeEventListener('resize', compute)
  }, [reviews.length])

  return (
    <div className="ld-mq" onClick={onToggle} role="region" aria-label="트레이너 후기">
      <div className="ld-mq-vp">
        <div ref={trackRef} className="ld-mq-track"
          style={{ animationDuration: `${dur}s`, animationPlayState: paused ? 'paused' : 'running' }}>
          {reviews.map((r, i) => (
            <div className="ld-mq-slot" key={i}>
              <ReviewCard r={r} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// 숫자 카운트업 (ex. "98%" → 0%…98%)
function CountUp({ value }) {
  const [ref, inView] = useInView(0.5)
  const [display, setDisplay] = useState('0')
  useEffect(() => {
    if (!inView) return
    const str = String(value)
    const match = str.match(/^(\D*)(\d+\.?\d*)(\D*)$/)
    if (!match) { setDisplay(str); return }
    const [, pre, numStr, post] = match
    const target = parseFloat(numStr)
    if (target === 0) { setDisplay(str); return }
    const duration = 1600
    const startTime = performance.now()
    const tick = (now) => {
      const t = Math.min((now - startTime) / duration, 1)
      const ease = 1 - Math.pow(1 - t, 3) // ease-out cubic
      const curr = Math.round(ease * target)
      setDisplay(`${pre}${curr}${post}`)
      if (t < 1) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, [inView, value])
  return <span ref={ref}>{display}</span>
}


const DEFAULT_HERO = {
  badge: 'FOR PERSONAL TRAINERS & MEMBERS',
  headline: '좋은 트레이너는',
  highlight: '기록',
  headlineAfter: '으로 증명합니다',
  subheadline: '수업일지 · 회원관리 · 매출분석을 하나의 앱으로',
  desc: 'AI가 수업일지를 대신 쓰고, 회원은 포털에서 기록을 확인해요. 트레이너의 전문성이 데이터로 쌓입니다.',
}

export default function Landing() {
  const [openFaq, setOpenFaq] = useState(null)
  const [hero,           setHero]           = useState(DEFAULT_HERO)
  const [stats,          setStats]          = useState(STATS)
  const [problems,       setProblems]       = useState(PROBLEMS)
  const [solutions,      setSolutions]      = useState(SOLUTIONS)
  const [reviews,        setReviews]        = useState(REVIEWS)
  const [reviewsPaused,  setReviewsPaused]  = useState(false) // 후기 marquee tap-to-pause (모바일)
  const [reviewsLoaded,  setReviewsLoaded]  = useState(false) // DB 로드 완료 전 기본 placeholder flash 방지
  const [kakao,          setKakao]          = useState(KAKAO_MSGS)
  const [targets,        setTargets]        = useState(TARGETS)
  const [memberFeatures, setMemberFeatures] = useState(MEMBER_FEATURES)
  const [landingPlans,   setLandingPlans]   = useState(PLANS)
  const [faqs,           setFaqs]           = useState(FAQS)
  const [comparison,     setComparison]     = useState(COMPARISON)
  const [portalButtons,  setPortalButtons]  = useState({ trainer: true, member: true, community: true, crm: true })
  const [aiHighlight,    setAiHighlight]    = useState({
    badge: 'AI POWERED',
    headline: '수업 후 녹음 파일만 올리면\n수업일지가 완성됩니다',
    desc: 'Gemini AI가 음성을 분석해 운동 종목·세트·느낀점을 자동으로 일지로 변환해요.\n완성된 일지는 회원 앱으로 회원에게 즉시 전달됩니다.',
    steps: '녹음 업로드,AI 분석,일지 완성,회원앱 발송',
  })

  useEffect(() => {
    // ── 안전 파싱 헬퍼 ───────────────────────────────────────────
    // app_settings.value 는 jsonb/string 양형 호환. 문자열이면 JSON.parse 시도, 실패 시 원본 반환.
    const parseValue = (raw) => {
      if (raw == null) return null
      if (typeof raw !== 'string') return raw
      try { return JSON.parse(raw) } catch { return raw }
    }

    // ── String Boolean 함정 차단 ─────────────────────────────────
    // boolean true 또는 문자열 'true' / 'TRUE' / 1 만 true 로 정규화.
    // 그 외(false, 'false', null, undefined, 0, 객체 등)는 모두 false.
    const toStrictBool = (v) => {
      if (v === true) return true
      if (typeof v === 'string') return v.trim().toLowerCase() === 'true'
      if (typeof v === 'number') return v === 1
      return false
    }

    // 포털 버튼 객체 정규화 — 3-way ('show' | 'coming_soon' | 'hidden') 와 legacy boolean 모두 지원.
    // 그동안 toStrictBool 로 강제 boolean 변환 → admin 이 새 string 값 저장해도 false 로 회귀 → 모두 "준비중" 표시되던 버그.
    // Fix: string 값은 유효하면 그대로 패스, boolean 도 그대로. 카드 렌더 시 IIFE 가 최종 매핑.
    const VALID_STATES = ['show', 'coming_soon', 'hidden']
    const normalizeOne = (v) => {
      if (v === true || v === false) return v
      if (typeof v === 'string' && VALID_STATES.includes(v)) return v
      // 알 수 없는 값 (undefined / null / 다른 string) → 기본값 'show' (안전한 기본 노출)
      return 'show'
    }
    const normalizePortals = (raw) => {
      const safe = (raw && typeof raw === 'object' && !Array.isArray(raw)) ? raw : {}
      return {
        trainer:   normalizeOne(safe.trainer),
        member:    normalizeOne(safe.member),
        community: normalizeOne(safe.community),
        crm:       normalizeOne(safe.crm),
      }
    }

    supabase.from('app_settings')
      .select('key, value')
      .in('key', [
        // 신규 통합 키 — AdminPortal 의 landing_v1 SoT
        'landing_v1',
        // 레거시 파편 키 — landing_v1 미존재 시점의 과거 데이터 호환 폴백
        'landing_hero', 'landing_stats', 'landing_problems', 'landing_solutions',
        'landing_ai_highlight',
        'landing_reviews', 'landing_kakao', 'landing_targets', 'landing_member_features',
        'landing_plans_landing', 'landing_faqs', 'landing_comparison',
        'landing_portal_buttons',
      ])
      .then(({ data }) => {
        if (!data) return

        // 1) landing_v1 통합 객체 — 최우선 적용 (admin SoT)
        // 적용된 섹션은 v1Applied 에 기록 → 2)의 레거시 폴백이 덮어쓰지 못하게 한다.
        // 이전 버그: 모든 레거시 키가 무조건 setX 를 호출해 v1 의 신규 값이 즉시 stale 데이터로 덮였음.
        const v1Row = data.find(r => r.key === 'landing_v1')
        const v1 = parseValue(v1Row?.value)
        const v1Applied = new Set()

        if (v1 && typeof v1 === 'object' && !Array.isArray(v1)) {
          if (v1.hero            && typeof v1.hero === 'object')         { setHero(v1.hero);                       v1Applied.add('hero') }
          if (Array.isArray(v1.stats))                                   { setStats(v1.stats);                     v1Applied.add('stats') }
          if (Array.isArray(v1.problems))                                { setProblems(v1.problems);               v1Applied.add('problems') }
          if (Array.isArray(v1.solutions))                               { setSolutions(v1.solutions);             v1Applied.add('solutions') }
          if (Array.isArray(v1.reviews))                                 { setReviews(v1.reviews);                 v1Applied.add('reviews') }
          if (Array.isArray(v1.kakao))                                   { setKakao(v1.kakao);                     v1Applied.add('kakao') }
          if (Array.isArray(v1.targets))                                 { setTargets(v1.targets);                 v1Applied.add('targets') }
          if (Array.isArray(v1.member_features))                         { setMemberFeatures(v1.member_features);  v1Applied.add('member_features') }
          if (Array.isArray(v1.plans_landing))                           { setLandingPlans(v1.plans_landing);      v1Applied.add('plans_landing') }
          if (Array.isArray(v1.faqs))                                    { setFaqs(v1.faqs);                       v1Applied.add('faqs') }
          if (Array.isArray(v1.comparison))                              { setComparison(v1.comparison);           v1Applied.add('comparison') }
          if (v1.ai_highlight    && typeof v1.ai_highlight === 'object') { setAiHighlight(v1.ai_highlight);        v1Applied.add('ai_highlight') }

          // ── 포털 ON/OFF — landing_v1 의 portals / portal_buttons 양형 호환 ──
          // AdminPortal SoT 키는 portal_buttons 이지만, 신규 표기(portals)도 동시 지원.
          const portalsRaw = (v1.portals && typeof v1.portals === 'object')
            ? v1.portals
            : (v1.portal_buttons && typeof v1.portal_buttons === 'object' ? v1.portal_buttons : null)
          if (portalsRaw) {
            setPortalButtons(normalizePortals(portalsRaw))
            v1Applied.add('portal_buttons')
          }
        }

        // 2) 레거시 파편 키 폴백 — v1 에서 적용 안 된 섹션만 보강
        data.forEach(row => {
          const v = parseValue(row.value)
          if (!v1Applied.has('hero')             && row.key === 'landing_hero'             && v && typeof v === 'object' && !Array.isArray(v)) setHero(v)
          if (!v1Applied.has('stats')            && row.key === 'landing_stats'            && Array.isArray(v)) setStats(v)
          if (!v1Applied.has('problems')         && row.key === 'landing_problems'         && Array.isArray(v)) setProblems(v)
          if (!v1Applied.has('solutions')        && row.key === 'landing_solutions'        && Array.isArray(v)) setSolutions(v)
          if (!v1Applied.has('reviews')          && row.key === 'landing_reviews'          && Array.isArray(v)) setReviews(v)
          if (!v1Applied.has('kakao')            && row.key === 'landing_kakao'            && Array.isArray(v)) setKakao(v)
          if (!v1Applied.has('targets')          && row.key === 'landing_targets'          && Array.isArray(v)) setTargets(v)
          if (!v1Applied.has('member_features')  && row.key === 'landing_member_features'  && Array.isArray(v)) setMemberFeatures(v)
          if (!v1Applied.has('plans_landing')    && row.key === 'landing_plans_landing'    && Array.isArray(v)) setLandingPlans(v)
          if (!v1Applied.has('faqs')             && row.key === 'landing_faqs'             && Array.isArray(v)) setFaqs(v)
          if (!v1Applied.has('comparison')       && row.key === 'landing_comparison'       && Array.isArray(v)) setComparison(v)
          if (!v1Applied.has('ai_highlight')     && row.key === 'landing_ai_highlight'     && v && typeof v === 'object' && !Array.isArray(v)) setAiHighlight(v)
          if (!v1Applied.has('portal_buttons')   && row.key === 'landing_portal_buttons'   && v && typeof v === 'object' && !Array.isArray(v)) setPortalButtons(normalizePortals(v))
        })
      })
      // 성공/실패 무관하게 로드 완료 표시 → 후기 섹션 렌더 게이트 해제 (DB 응답 전 placeholder flash 방지)
      .then(() => setReviewsLoaded(true), () => setReviewsLoaded(true))
  }, [])

  return (
    <div style={{background:'#ffffff',color:'#0f172a',minHeight:'100vh',fontFamily:"'Noto Sans KR',sans-serif",overflowX:'hidden',position:'relative'}}>
      {/* 4코너 라임 오버레이 — position:fixed 라 모바일 포함 스크롤 내내 화면 4모서리 일관.
          background-attachment:fixed 의 모바일 미지원 우회. pointerEvents:none 로 클릭 통과, zIndex:0 으로 콘텐츠 뒤. */}
      <div aria-hidden="true" style={{position:'fixed',inset:0,pointerEvents:'none',zIndex:0,
        background:'radial-gradient(ellipse 48% 40% at 100% 0%, #d9f99d 0%, rgba(217,249,157,0.38) 20%, transparent 50%), radial-gradient(ellipse 48% 40% at 0% 0%, #ecfccb 0%, rgba(236,252,203,0.4) 20%, transparent 50%), radial-gradient(ellipse 48% 40% at 0% 100%, #d9f99d 0%, rgba(217,249,157,0.38) 20%, transparent 50%), radial-gradient(ellipse 48% 40% at 100% 100%, #ecfccb 0%, rgba(236,252,203,0.4) 20%, transparent 50%)'}}/>
      {/* 콘텐츠 래퍼 — 오버레이 위 (zIndex:1) */}
      <div style={{position:'relative',zIndex:1}}>

      {/* ── STICKY NAV ── */}
      <nav style={{position:'sticky',top:0,zIndex:100,background:'rgba(248,250,252,0.92)',backdropFilter:'blur(16px)',borderBottom:'1px solid #e2e8f0',padding:'0 20px'}}>
        <div style={{maxWidth:'860px',margin:'0 auto',display:'flex',alignItems:'center',justifyContent:'space-between',height:'54px'}}>
          <div style={{fontSize:'17px',fontWeight:900,letterSpacing:'-0.5px',color:'#111'}}>
            오<span style={{background:'#c8f135',color:'#111',padding:'1px 7px',borderRadius:'5px',marginLeft:'2px'}}>운</span>
          </div>
          <div style={{display:'flex',gap:'8px',alignItems:'center'}}>
            <Link to="/trainer" onClick={() => trackEvent('cta_click', { cta: 'trainer', position: 'header' })} style={{fontSize:'13px',fontWeight:700,padding:'7px 16px',borderRadius:'9px',background:'#111827',color:'#fff',textDecoration:'none'}}>트레이너 앱</Link>
            <Link to="/member" onClick={() => trackEvent('cta_click', { cta: 'member', position: 'header' })} style={{fontSize:'13px',fontWeight:700,padding:'7px 16px',borderRadius:'9px',background:'#c8f135',color:'#111',textDecoration:'none'}}>회원 포털</Link>
          </div>
        </div>
      </nav>

      {/* ── HERO (리뉴얼 2026-05 — 라임 그라데이션 + 폰 목업 + 진입 모션) ── */}
      <section style={{position:'relative',minHeight:'100vh',display:'flex',alignItems:'center',
        overflow:'hidden',padding:'88px 24px 64px',
        background:'linear-gradient(135deg,#fafff0 0%,#ffffff 42%,#f0fdf4 100%)'}}>

        {/* 배경 floating blob (transform/opacity 만 — GPU 가속, 리플로우 0) */}
        <div className="ld-blob ld-blob-1" />
        <div className="ld-blob ld-blob-2" />

        <style>{`
          .ld-blob{position:absolute;border-radius:50%;filter:blur(72px);z-index:0;pointer-events:none}
          .ld-blob-1{width:400px;height:400px;background:rgba(200,241,53,0.34);top:-90px;right:-70px;animation:ldFloat1 15s ease-in-out infinite}
          .ld-blob-2{width:340px;height:340px;background:rgba(132,204,22,0.16);bottom:-110px;left:-90px;animation:ldFloat2 19s ease-in-out infinite}
          @keyframes ldFloat1{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(38px,-28px) scale(1.08)}}
          @keyframes ldFloat2{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-30px,38px) scale(1.1)}}
          @keyframes ldRise{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:translateY(0)}}
          .ld-rise{opacity:0;animation:ldRise .8s cubic-bezier(.22,1,.36,1) forwards}
          @keyframes ldPhoneIn{from{opacity:0;transform:translateX(56px) rotate(7deg) scale(.92)}to{opacity:1;transform:translateX(0) rotate(-3deg) scale(1)}}
          @keyframes ldPhoneFloat{0%,100%{transform:translateX(0) rotate(-3deg) translateY(0)}50%{transform:translateX(0) rotate(-3deg) translateY(-14px)}}
          .ld-phone{animation:ldPhoneIn 1s cubic-bezier(.22,1,.36,1) .3s both,ldPhoneFloat 5.5s ease-in-out 1.3s infinite}
          @media (max-width:880px){
            .ld-hero-grid{grid-template-columns:1fr !important;gap:8px !important;text-align:center}
            .ld-hero-cta,.ld-hero-checks{justify-content:center !important}
            .ld-phone-wrap{margin-top:36px !important}
            .ld-phone{transform:rotate(0deg) !important;animation:ldPhoneIn 1s cubic-bezier(.22,1,.36,1) .3s both !important}
          }
          @media (prefers-reduced-motion:reduce){
            .ld-blob,.ld-phone{animation:none !important}
            .ld-rise{animation:none !important;opacity:1 !important}
          }
        `}</style>

        <div className="ld-hero-grid" style={{position:'relative',zIndex:2,width:'100%',
          maxWidth:'1120px',margin:'0 auto',display:'grid',
          gridTemplateColumns:'1.08fr 0.92fr',gap:'52px',alignItems:'center'}}>

          {/* ── 좌: 텍스트 ── */}
          <div>
            <div className="ld-rise" style={{animationDelay:'0ms',display:'inline-block',
              fontSize:'11px',fontWeight:700,letterSpacing:'0.14em',color:'#3f6212',
              background:'rgba(200,241,53,0.32)',padding:'6px 15px',borderRadius:'20px',
              border:'1px solid rgba(132,204,22,0.45)',marginBottom:'22px'}}>
              {hero.badge}
            </div>
            <h1 className="ld-rise" style={{animationDelay:'90ms',
              fontSize:'clamp(36px,6.4vw,64px)',fontWeight:900,letterSpacing:'-2.5px',
              lineHeight:1.08,color:'#0f172a',margin:'0 0 18px'}}>
              {hero.headline}<br/>
              <span style={{color:'#65a30d'}}>{hero.highlight}</span>{hero.headlineAfter}
            </h1>
            <p className="ld-rise" style={{animationDelay:'170ms',
              fontSize:'clamp(15px,2.2vw,19px)',fontWeight:600,color:'#475569',
              margin:'0 0 30px',lineHeight:1.55,letterSpacing:'-0.3px',maxWidth:'440px'}}>
              {hero.subheadline}
            </p>
            <div className="ld-rise ld-hero-cta" style={{animationDelay:'250ms',
              display:'flex',gap:'10px',flexWrap:'wrap',marginBottom:'22px'}}>
              <Link to="/trainer" onClick={() => trackEvent('cta_click', { cta: 'trainer', position: 'hero' })} style={{background:'#c8f135',color:'#0f172a',
                padding:'15px 30px',borderRadius:'13px',fontWeight:800,fontSize:'15px',
                textDecoration:'none',boxShadow:'0 6px 24px rgba(200,241,53,0.5)',
                letterSpacing:'-0.3px'}}>
                무료로 시작하기 →
              </Link>
              <Link to="/member" onClick={() => trackEvent('cta_click', { cta: 'member', position: 'hero' })} style={{background:'transparent',color:'#0f172a',
                padding:'15px 26px',borderRadius:'13px',fontWeight:700,fontSize:'14px',
                textDecoration:'none',border:'1.5px solid #cbd5e1',letterSpacing:'-0.3px'}}>
                회원 포털
              </Link>
            </div>
            <div className="ld-rise ld-hero-checks" style={{animationDelay:'330ms',
              display:'flex',gap:'14px',flexWrap:'wrap',alignItems:'center'}}>
              {['✓ 무료 플랜으로 시작','✓ 3분이면 첫 리포트','✓ 카드 등록 불필요'].map((t,i) => (
                <span key={i} style={{fontSize:'12px',fontWeight:600,color:'#16a34a'}}>{t}</span>
              ))}
            </div>
          </div>

          {/* ── 우: 폰 목업 (AI 수업일지 작성 화면 CSS 재현) ── */}
          <div className="ld-phone-wrap" style={{display:'flex',justifyContent:'center'}}>
            <div className="ld-phone" style={{
              width:'288px',background:'#fff',borderRadius:'34px',padding:'10px',
              border:'9px solid #0f172a',
              boxShadow:'0 30px 70px rgba(15,23,42,0.28),0 8px 20px rgba(15,23,42,0.12)'}}>
              <div style={{borderRadius:'24px',overflow:'hidden',background:'#f8fafc'}}>

                {/* 상단바 */}
                <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',
                  padding:'11px 13px',background:'#fff',borderBottom:'1px solid #eef2f7'}}>
                  <div style={{display:'flex',alignItems:'center',gap:'4px',fontWeight:900,fontSize:'14px',color:'#0f172a'}}>
                    <span>🏠</span><span>오</span>
                    <span style={{background:'#c8f135',borderRadius:'5px',padding:'1px 5px'}}>운</span>
                  </div>
                  <span style={{fontSize:'9px',color:'#94a3b8',border:'1px solid #e2e8f0',
                    borderRadius:'12px',padding:'3px 8px'}}>⚙ AI 설정</span>
                </div>

                {/* 회원 정보 */}
                <div style={{padding:'11px 13px 0'}}>
                  <div style={{fontSize:'13px',fontWeight:800,color:'#0f172a'}}>오운(회원용)</div>
                  <div style={{fontSize:'9px',color:'#94a3b8',marginTop:'1px'}}>· 체형교정 · PT 진행 중</div>
                  {/* 세션 현황 */}
                  <div style={{marginTop:'9px',background:'#fff',border:'1px solid #eef2f7',
                    borderRadius:'10px',padding:'9px 10px'}}>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:'6px'}}>
                      <span style={{fontSize:'9px',fontWeight:700,color:'#475569'}}>세션 현황</span>
                      <span style={{fontSize:'8px',fontWeight:700,color:'#3f6212',
                        background:'rgba(200,241,53,0.35)',borderRadius:'8px',padding:'2px 7px'}}>6회 완료 · 4회 남음</span>
                    </div>
                    <div style={{height:'5px',borderRadius:'3px',background:'#eef2f7',overflow:'hidden'}}>
                      <div style={{width:'60%',height:'100%',background:'#84cc16',borderRadius:'3px'}}/>
                    </div>
                  </div>
                </div>

                {/* 탭 */}
                <div style={{display:'flex',gap:'2px',padding:'10px 13px 0',fontSize:'9px',fontWeight:700}}>
                  <span style={{color:'#0f172a',borderBottom:'2px solid #84cc16',padding:'5px 4px'}}>📝 수업일지</span>
                  <span style={{color:'#cbd5e1',padding:'5px 4px'}}>📋 출석부</span>
                  <span style={{color:'#cbd5e1',padding:'5px 4px'}}>💪 건강기록</span>
                </div>

                {/* 본문 — AI 음성 버튼 + 브리핑 + AI 관점 */}
                <div style={{padding:'11px 13px 14px',background:'#f8fafc'}}>
                  <div style={{background:'#eef4ff',border:'1px solid #dbe7ff',borderRadius:'10px',
                    padding:'12px',textAlign:'center',fontSize:'11px',fontWeight:800,
                    color:'#1d4ed8',marginBottom:'8px'}}>
                    🤖 AI 음성으로 일지 쓰기
                  </div>
                  <div style={{background:'#fff',border:'1px dashed #cbd5e1',borderRadius:'9px',
                    padding:'9px',textAlign:'center',fontSize:'8px',color:'#94a3b8',marginBottom:'8px'}}>
                    🖼️ 사진·영상 첨부 (최대 5개)
                  </div>
                  <div style={{fontSize:'8px',fontWeight:700,color:'#475569',marginBottom:'4px'}}>수업 내용 브리핑</div>
                  <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:'9px',
                    padding:'9px',fontSize:'8px',color:'#cbd5e1',lineHeight:1.6,minHeight:'46px',marginBottom:'10px'}}>
                    음성인식을 사용하면 분석 후 텍스트로 변환됩니다. 직접 입력도 가능해요.
                  </div>
                  <div style={{fontSize:'8px',fontWeight:700,color:'#94a3b8',textAlign:'center',marginBottom:'7px'}}>— AI 해석 관점 —</div>
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'5px',fontSize:'8px',fontWeight:700}}>
                    <div style={{background:'#fdf2f8',border:'1px solid #fbcfe8',color:'#be185d',
                      borderRadius:'8px',padding:'7px',textAlign:'center'}}>🩹 재활·부상 케어</div>
                    <div style={{background:'#fff',border:'1px solid #e2e8f0',color:'#64748b',
                      borderRadius:'8px',padding:'7px',textAlign:'center'}}>💪 동기부여·심리</div>
                    <div style={{background:'#fff',border:'1px solid #e2e8f0',color:'#64748b',
                      borderRadius:'8px',padding:'7px',textAlign:'center'}}>🏆 퍼포먼스·기술</div>
                    <div style={{background:'#fff',border:'1px solid #e2e8f0',color:'#64748b',
                      borderRadius:'8px',padding:'7px',textAlign:'center'}}>🥗 다이어트·체성분</div>
                  </div>
                </div>

              </div>
            </div>
          </div>

        </div>
      </section>

      {/* ── 숫자 기반 신뢰 지표 (CountUp) ── */}
      <section style={{background:'#fff',borderTop:'1px solid #f1f5f9',borderBottom:'1px solid #f1f5f9',padding:'40px 24px'}}>
        <div style={{maxWidth:'860px',margin:'0 auto',display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:'24px',textAlign:'center'}}>
          {stats.map((s,i) => (
            <SlideCard key={i} delay={i * 150}>
              <div style={{padding:'8px'}}>
                <div style={{fontSize:'clamp(28px,5vw,42px)',fontWeight:900,letterSpacing:'-2px',color:'#0f172a',lineHeight:1}}>
                  <CountUp value={s.num} />
                </div>
                <div style={{fontSize:'13px',fontWeight:700,color:'#334155',margin:'6px 0 4px'}}>{s.label}</div>
                <div style={{fontSize:'11px',color:'#94a3b8'}}>{s.sub}</div>
              </div>
            </SlideCard>
          ))}
        </div>
      </section>

      {/* ── 문제 인식 (PROBLEM) ── */}
      <section style={{background:'transparent',padding:'80px 24px'}}>
        <div style={{maxWidth:'860px',margin:'0 auto'}}>
          <FadeUp>
            <div style={{textAlign:'center',marginBottom:'48px'}}>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#dc2626',marginBottom:'10px'}}>PROBLEM</div>
              <h2 style={{fontSize:'clamp(22px,4vw,32px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 10px',lineHeight:1.3}}>
                이런 상황, 익숙하지 않으신가요?
              </h2>
              <p style={{fontSize:'14px',color:'#64748b',margin:0}}>트레이너라면 누구나 한 번쯤 겪어봤을 이야기</p>
            </div>
          </FadeUp>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(260px,1fr))',gap:'16px'}}>
            {problems.map((p,i) => (
              <SlideCard key={i} delay={i * 130}>
                <div style={{background:'#fff',border:'1px solid #fee2e2',borderRadius:'16px',padding:'24px',
                  boxShadow:'0 2px 12px rgba(239,68,68,0.06)',height:'100%',boxSizing:'border-box'}}>
                  <div style={{fontSize:'28px',marginBottom:'12px'}}>{p.icon}</div>
                  <div style={{fontSize:'14px',fontWeight:700,color:'#0f172a',marginBottom:'10px',lineHeight:1.4,letterSpacing:'-0.3px'}}>{p.title}</div>
                  <div style={{fontSize:'13px',color:'#64748b',lineHeight:1.75}}>{p.desc}</div>
                </div>
              </SlideCard>
            ))}
          </div>
        </div>
      </section>

      {/* ── 솔루션 (SOLUTION) — 좌 텍스트 / 우 폰 목업(완성된 AI 수업일지) ── */}
      <section style={{background:'#fff',padding:'88px 24px'}}>
        <style>{`
          @keyframes ldFloaty{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
          .ld-floaty{animation:ldFloaty 5.5s ease-in-out infinite}
          @media (max-width:880px){
            .ld-sx-grid{grid-template-columns:1fr !important;gap:36px !important}
            .ld-sx-mockup{order:2}
            .ld-sx-text{order:1;text-align:center}
            .ld-sx-list{text-align:left;max-width:420px;margin:0 auto}
          }
          @media (prefers-reduced-motion:reduce){.ld-floaty{animation:none !important}}
        `}</style>
        <div className="ld-sx-grid" style={{maxWidth:'1080px',margin:'0 auto',display:'grid',
          gridTemplateColumns:'1fr 0.86fr',gap:'56px',alignItems:'center'}}>

          {/* 좌: 텍스트 */}
          <div className="ld-sx-text">
            <FadeUp>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#16a34a',marginBottom:'12px'}}>SOLUTION</div>
              <h2 style={{fontSize:'clamp(24px,4vw,34px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 12px',lineHeight:1.25}}>
                녹음만 올리면<br/>AI가 일지를 완성해요
              </h2>
              <p style={{fontSize:'15px',color:'#64748b',margin:'0 0 28px',lineHeight:1.6}}>
                수업 후 1분 브리핑이면 끝. AI가 운동·세트·피드백·다음 목표까지
                완성된 일지로 만들어 회원에게 바로 전달돼요.
              </p>
            </FadeUp>
            <div className="ld-sx-list" style={{display:'flex',flexDirection:'column',gap:'14px'}}>
              {solutions.map((s,i) => (
                <FadeUp key={i} delay={i * 90}>
                  <div style={{display:'flex',gap:'12px',alignItems:'flex-start'}}>
                    <span style={{fontSize:'18px',flexShrink:0,marginTop:'1px'}}>{s.icon}</span>
                    <div>
                      <div style={{display:'flex',alignItems:'center',gap:'7px',marginBottom:'3px',flexWrap:'wrap'}}>
                        <span style={{fontSize:'14px',fontWeight:700,color:'#0f172a',letterSpacing:'-0.3px'}}>{s.title}</span>
                        <span style={{fontSize:'10px',fontWeight:700,color:'#16a34a',background:'rgba(22,163,74,0.1)',
                          padding:'2px 8px',borderRadius:'20px'}}>{s.tag}</span>
                      </div>
                      <div style={{fontSize:'12.5px',color:'#64748b',lineHeight:1.6}}>{s.desc}</div>
                    </div>
                  </div>
                </FadeUp>
              ))}
            </div>
          </div>

          {/* 우: 폰 목업 — 완성된 AI 수업일지 결과 화면 (CSS 재현, 이름은 '회원님' 일반화) */}
          <FadeUp delay={120}>
            <div className="ld-sx-mockup" style={{display:'flex',justifyContent:'center'}}>
              <div className="ld-floaty" style={{width:'278px',background:'#fff',borderRadius:'32px',
                padding:'9px',border:'9px solid #0f172a',
                boxShadow:'0 26px 60px rgba(15,23,42,0.24),0 6px 16px rgba(15,23,42,0.1)'}}>
                <div style={{borderRadius:'23px',overflow:'hidden',background:'#fff'}}>

                  {/* 상단바 */}
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',
                    padding:'10px 12px',borderBottom:'1px solid #f1f5f9'}}>
                    <span style={{fontWeight:900,fontSize:'13px',color:'#0f172a'}}>오운</span>
                    <span style={{fontSize:'8px',fontWeight:700,color:'#854d0e',background:'#fef08a',
                      borderRadius:'12px',padding:'3px 8px'}}>💬 1:1 문의</span>
                  </div>

                  <div style={{padding:'11px 12px 13px'}}>
                    {/* 회차 헤더 */}
                    <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'9px'}}>
                      <div style={{textAlign:'center',background:'#f1f5f9',borderRadius:'8px',padding:'4px 8px'}}>
                        <div style={{fontSize:'13px',fontWeight:900,color:'#0f172a',lineHeight:1}}>3</div>
                        <div style={{fontSize:'7px',color:'#94a3b8'}}>5월</div>
                      </div>
                      <div>
                        <div style={{fontSize:'9px',fontWeight:700,color:'#16a34a'}}>5회차 · ⭐ 5</div>
                        <div style={{fontSize:'8px',color:'#94a3b8'}}>오후 04:25</div>
                      </div>
                    </div>
                    <div style={{fontSize:'9px',color:'#475569',marginBottom:'2px'}}>📋 수업일지 · 회원님</div>
                    <div style={{fontSize:'8px',color:'#94a3b8',marginBottom:'10px'}}>📅 2026년 5월 4일 · 5/10회차</div>

                    {/* 오늘의 운동 */}
                    <div style={{fontSize:'9px',fontWeight:800,color:'#0f172a',marginBottom:'4px'}}>🐂 오늘의 운동</div>
                    <div style={{background:'#f8fafc',borderRadius:'8px',padding:'8px',marginBottom:'9px'}}>
                      <div style={{fontSize:'9px',fontWeight:700,color:'#0f172a'}}>바벨 스쿼트</div>
                      <div style={{fontSize:'8px',color:'#64748b',marginTop:'2px'}}>1세트 · 10회 (RIR 1)</div>
                      <div style={{fontSize:'8px',color:'#64748b',marginTop:'3px',lineHeight:1.5}}>
                        💪 발의 중심점을 단단히 유지하며 안정적인 자세를 보여주셨습니다.</div>
                    </div>

                    {/* 트레이너 코멘트 */}
                    <div style={{fontSize:'9px',fontWeight:800,color:'#0f172a',marginBottom:'4px'}}>💬 트레이너 코멘트</div>
                    <div style={{fontSize:'8px',color:'#64748b',lineHeight:1.6,marginBottom:'9px'}}>
                      회원님, 오늘 5회차 수업도 정말 수고 많으셨습니다 😊 무게 중심이
                      흔들리지 않아 동작 퍼포먼스가 한층 향상된 것을 느낄 수 있었습니다 👍</div>

                    {/* 다음 목표 */}
                    <div style={{fontSize:'9px',fontWeight:800,color:'#0f172a',marginBottom:'4px'}}>🎯 다음 수업 목표</div>
                    <div style={{fontSize:'8px',color:'#64748b',lineHeight:1.7}}>
                      · 엉덩이 근육 수축감 명확히 느끼도록 지도<br/>
                      · 웜업으로 코어 활성화 드릴 추가</div>
                  </div>

                  {/* 하단 탭 */}
                  <div style={{display:'flex',borderTop:'1px solid #f1f5f9',fontSize:'7px',
                    fontWeight:700,textAlign:'center'}}>
                    {['📄 수업일지','⚖️ 체중','🍱 식단','🏃 운동','💬 커뮤니티'].map((t,i)=>(
                      <span key={i} style={{flex:1,padding:'8px 2px',
                        color:i===0?'#16a34a':'#cbd5e1'}}>{t}</span>
                    ))}
                  </div>

                </div>
              </div>
            </div>
          </FadeUp>

        </div>
      </section>

      {/* ── AI 수업일지 하이라이트 ── */}
      <section style={{background:'transparent',padding:'0 24px 80px'}}>
        <div style={{maxWidth:'860px',margin:'0 auto'}}>
          <FadeUp>
            <div style={{background:'linear-gradient(135deg,#0f172a 0%,#14290a 100%)',borderRadius:'24px',padding:'40px 36px',color:'#fff',position:'relative',overflow:'hidden'}}>
              <div style={{position:'absolute',top:'-60px',right:'-60px',width:'240px',height:'240px',
                background:'radial-gradient(circle,rgba(200,241,53,0.18) 0%,transparent 70%)',pointerEvents:'none'}}/>
              <div style={{position:'absolute',bottom:'-40px',left:'30%',width:'180px',height:'180px',
                background:'radial-gradient(circle,rgba(132,204,22,0.08) 0%,transparent 70%)',pointerEvents:'none'}}/>
              <div style={{position:'relative',zIndex:1}}>
                <div style={{display:'flex',alignItems:'center',gap:'10px',marginBottom:'18px'}}>
                  <span style={{fontSize:'24px'}}>✦</span>
                  <span style={{fontSize:'12px',fontWeight:700,color:'#c8f135',letterSpacing:'0.1em'}}>{aiHighlight.badge || 'AI POWERED'}</span>
                </div>
                <div style={{fontSize:'clamp(20px,4vw,28px)',fontWeight:800,lineHeight:1.3,marginBottom:'16px',letterSpacing:'-0.5px'}}>
                  {(aiHighlight.headline || '').split('\\n').map((line, i, arr) => (
                    <span key={i}>{line}{i < arr.length - 1 && <br/>}</span>
                  ))}
                </div>
                <div style={{fontSize:'14px',color:'rgba(255,255,255,0.65)',lineHeight:1.85,marginBottom:'28px'}}>
                  {(aiHighlight.desc || '').split('\\n').map((line, i, arr) => (
                    <span key={i}>{line}{i < arr.length - 1 && <br/>}</span>
                  ))}
                </div>
                <div style={{display:'flex',gap:'10px',flexWrap:'wrap',alignItems:'center'}}>
                  {(aiHighlight.steps || '').split(',').filter(Boolean).map((step, i, arr) => (
                    <div key={i} style={{display:'flex',alignItems:'center',gap:'8px'}}>
                      <span style={{background:'rgba(200,241,53,0.18)',color:'#c8f135',borderRadius:'50%',
                        width:'24px',height:'24px',display:'flex',alignItems:'center',justifyContent:'center',
                        fontSize:'12px',fontWeight:700,flexShrink:0,border:'1px solid rgba(200,241,53,0.3)'}}>
                        {i+1}
                      </span>
                      <span style={{fontSize:'13px',color:'rgba(255,255,255,0.8)'}}>{step.trim()}</span>
                      {i < arr.length - 1 && <span style={{color:'#334155',fontSize:'16px'}}>›</span>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </FadeUp>
        </div>
      </section>

      {/* ── 회원 반응 (리포트 수신 후) ── */}
      <section style={{background:'#fff',padding:'80px 24px'}}>
        <div style={{maxWidth:'860px',margin:'0 auto'}}>
          <FadeUp>
            <div style={{textAlign:'center',marginBottom:'48px'}}>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#f59e0b',marginBottom:'10px'}}>MEMBER REACTION</div>
              <h2 style={{fontSize:'clamp(22px,4vw,32px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 10px',lineHeight:1.3}}>
                리포트를 받은 회원들의 반응
              </h2>
              <p style={{fontSize:'14px',color:'#64748b',margin:0}}>실제 회원들이 보내온 메시지예요</p>
            </div>
          </FadeUp>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(260px,1fr))',gap:'14px'}}>
            {kakao.map((msg, i) => (
              <SlideCard key={i} delay={i * 130}>
                <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:'16px',padding:'16px',
                  boxShadow:'0 2px 12px rgba(0,0,0,0.05)',height:'100%',boxSizing:'border-box'}}>
                  <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'12px'}}>
                    <div style={{width:'32px',height:'32px',borderRadius:'50%',background:'#fee2e2',
                      display:'flex',alignItems:'center',justifyContent:'center',fontSize:'16px',flexShrink:0}}>
                      🙋
                    </div>
                    <div>
                      <div style={{fontSize:'12px',fontWeight:700,color:'#0f172a'}}>회원</div>
                      <div style={{fontSize:'10px',color:'#94a3b8'}}>수업 리포트 수신 후</div>
                    </div>
                  </div>
                  <div style={{background:'#fff8e1',border:'1px solid #fde68a',borderRadius:'0px 12px 12px 12px',
                    padding:'10px 13px',fontSize:'13px',color:'#1c1917',lineHeight:1.7,position:'relative'}}>
                    {msg.text}
                    <div style={{textAlign:'right',fontSize:'10px',color:'#a8a29e',marginTop:'6px'}}>{msg.time}</div>
                  </div>
                </div>
              </SlideCard>
            ))}
          </div>
        </div>
      </section>

      {/* ── 트레이너 후기 (RESULTS) — 등록 갯수만 가로 marquee, 한 사이클 후 반복 ── */}
      <section style={{background:'transparent',padding:'80px 0',overflow:'hidden'}}>
        <div style={{maxWidth:'860px',margin:'0 auto',padding:'0 24px'}}>
          <FadeUp>
            <div style={{textAlign:'center',marginBottom:'40px'}}>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#7c3aed',marginBottom:'10px'}}>RESULTS</div>
              <h2 style={{fontSize:'clamp(22px,4vw,32px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 10px',lineHeight:1.3}}>
                이미 검증된 트레이너들의 선택
              </h2>
              <p style={{fontSize:'14px',color:'#64748b',margin:0}}>오운을 쓰고 달라진 점들 · <span style={{color:'#94a3b8'}}>카드를 탭하면 멈춰요</span></p>
            </div>
          </FadeUp>
        </div>

        {(() => {
          if (!reviewsLoaded) return <div style={{minHeight:'420px'}} aria-hidden="true" />
          const n = reviews.length
          if (n === 0) return null
          // 1장: 정적 가운데 (흐름 불필요)
          if (n === 1) {
            return (
              <div style={{display:'flex',justifyContent:'center',padding:'0 24px'}}>
                <ReviewCard r={reviews[0]} />
              </div>
            )
          }
          // 2장 이상: marquee (등록 갯수만, 한 사이클 끝나면 처음부터 반복)
          return <ReviewMarquee reviews={reviews} paused={reviewsPaused} onToggle={() => setReviewsPaused(p => !p)} />
        })()}

        <style>{`
          /* ── 후기 카드 (ReviewCard) 공통 스타일 — marquee slot 안 정렬용 ── */
          .ld-mq-card{
            width:min(520px,88vw);box-sizing:border-box;
            background:#fff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;
            box-shadow:0 4px 18px rgba(0,0,0,0.08);
            display:flex;flex-direction:column;
          }
          .ld-mq-photo{width:100%;height:280px;object-fit:cover;object-position:center top;display:block;flex-shrink:0}
          .ld-mq-photo-fallback{
            width:100%;height:280px;flex-shrink:0;
            background:linear-gradient(135deg,#c8f135,#84cc16);
            align-items:center;justify-content:center;
            font-weight:900;font-size:72px;color:#1a2e05;
          }
          .ld-mq-body{padding:22px 24px 24px;display:flex;flex-direction:column;flex:1}

          /* ── marquee ── */
          .ld-mq{position:relative;width:100%;cursor:pointer;overflow:hidden}
          .ld-mq-vp{width:100%;overflow:hidden}
          .ld-mq-track{
            display:flex;gap:24px;width:max-content;padding:4px 0;
            animation: ld-mq-scroll linear infinite;
            will-change:transform;
          }
          .ld-mq-slot{flex:0 0 auto;display:flex}

          @keyframes ld-mq-scroll {
            from { transform: translateX(100vw); }
            to   { transform: translateX(-100%); }
          }

          @media (max-width:880px){
            .ld-mq-photo,.ld-mq-photo-fallback{height:240px}
          }
          @media (prefers-reduced-motion:reduce){
            .ld-mq-track{animation:none}
          }
        `}</style>
      </section>

      {/* ── 기능 비교 (COMPARISON) ── */}
      <section style={{background:'transparent',padding:'80px 24px'}}>
        <div style={{maxWidth:'860px',margin:'0 auto'}}>
          <FadeUp>
            <div style={{textAlign:'center',marginBottom:'48px'}}>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#16a34a',marginBottom:'10px'}}>COMPARISON</div>
              <h2 style={{fontSize:'clamp(22px,4vw,32px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 10px',lineHeight:1.3}}>
                오운 vs 기존 방식
              </h2>
              <p style={{fontSize:'14px',color:'#64748b',margin:0}}>지금 쓰는 방법과 무엇이 다른지 확인해보세요</p>
            </div>
          </FadeUp>
          <FadeUp delay={100}>
            <div style={{borderRadius:'20px',overflow:'hidden',border:'1px solid #e5e7eb',background:'#fff',boxShadow:'0 2px 12px rgba(15,23,42,0.05)'}}>
              {/* 헤더 */}
              <div style={{display:'grid',gridTemplateColumns:'1.2fr 1fr 1fr'}}>
                <div style={{padding:'14px 20px',fontSize:'11px',fontWeight:700,letterSpacing:'0.08em',color:'#94a3b8',background:'#f8fafc',borderBottom:'1px solid #e5e7eb'}}>기능</div>
                <div style={{padding:'14px 20px',fontSize:'11px',fontWeight:700,letterSpacing:'0.08em',color:'#94a3b8',background:'#f8fafc',borderLeft:'1px solid #eef2f7',borderBottom:'1px solid #e5e7eb'}}>기존 방식</div>
                <div style={{padding:'14px 20px',fontSize:'11px',fontWeight:700,letterSpacing:'0.08em',color:'#16a34a',background:'#f0fdf4',borderLeft:'1px solid #bbf7d0',borderBottom:'1px solid #bbf7d0',display:'flex',alignItems:'center',gap:'5px'}}>
                  <span>✦</span> 오운
                </div>
              </div>
              {/* 행 */}
              {comparison.map((row, i) => (
                <div key={i} style={{
                  display:'grid',gridTemplateColumns:'1.2fr 1fr 1fr',
                  borderBottom: i < comparison.length - 1 ? '1px solid #f1f5f9' : 'none',
                  background: i % 2 === 0 ? '#fff' : '#fafbfc',
                }}>
                  <div style={{padding:'15px 20px',fontSize:'13px',fontWeight:600,color:'#334155',lineHeight:1.4}}>
                    {row.feature}
                  </div>
                  <div style={{padding:'15px 20px',fontSize:'13px',color:'#94a3b8',borderLeft:'1px solid #f1f5f9',display:'flex',alignItems:'center',gap:'8px',lineHeight:1.4}}>
                    <span style={{color:'#ef4444',fontSize:'13px',flexShrink:0,fontWeight:700}}>✗</span>
                    {row.legacy}
                  </div>
                  <div style={{padding:'15px 20px',fontSize:'13px',color:'#15803d',borderLeft:'1px solid #bbf7d0',background:'#f0fdf4',display:'flex',alignItems:'center',gap:'8px',fontWeight:600,lineHeight:1.4}}>
                    <span style={{color:'#16a34a',fontSize:'13px',flexShrink:0}}>✓</span>
                    {row.ours}
                  </div>
                </div>
              ))}
            </div>
          </FadeUp>
        </div>
      </section>

      {/* ── 타겟별 분기 ── */}
      <section style={{background:'#fff',padding:'80px 24px'}}>
        <div style={{maxWidth:'860px',margin:'0 auto'}}>
          <FadeUp>
            <div style={{textAlign:'center',marginBottom:'48px'}}>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#0284c7',marginBottom:'10px'}}>WHO IS IT FOR</div>
              <h2 style={{fontSize:'clamp(22px,4vw,32px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 10px',lineHeight:1.3}}>
                어떤 트레이너에게 맞을까요?
              </h2>
              <p style={{fontSize:'14px',color:'#64748b',margin:0}}>고용형태에 맞게 활용할 수 있어요</p>
            </div>
          </FadeUp>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(260px,1fr))',gap:'16px'}}>
            {targets.map((t,i) => (
              <SlideCard key={i} delay={i * 130}>
                <div style={{background:t.bg,border:`1px solid ${t.border}`,borderRadius:'16px',padding:'24px',height:'100%',boxSizing:'border-box'}}>
                  <div style={{fontSize:'28px',marginBottom:'12px'}}>{t.icon}</div>
                  <div style={{fontSize:'15px',fontWeight:800,color:'#0f172a',marginBottom:'14px',letterSpacing:'-0.3px'}}>{t.type}</div>
                  <div style={{display:'flex',flexDirection:'column',gap:'8px'}}>
                    {t.points.map((p,j) => (
                      <div key={j} style={{display:'flex',gap:'8px',alignItems:'flex-start'}}>
                        <span style={{color:t.color,fontWeight:700,fontSize:'14px',flexShrink:0,marginTop:'1px'}}>✓</span>
                        <span style={{fontSize:'13px',color:'#334155',lineHeight:1.6}}>{p}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </SlideCard>
            ))}
          </div>
        </div>
      </section>

      {/* ── 회원 포털 — 좌 폰 목업(개인운동 일지·근육 다이어그램) / 우 텍스트 (교차) ── */}
      <section style={{background:'transparent',padding:'88px 24px'}}>
        <style>{`
          @media (max-width:880px){
            .ld-mx-grid{grid-template-columns:1fr !important;gap:36px !important}
            .ld-mx-mockup{order:1}
            .ld-mx-text{order:2;text-align:center}
            .ld-mx-list{text-align:left;max-width:420px;margin:0 auto}
          }
        `}</style>
        <div className="ld-mx-grid" style={{maxWidth:'1080px',margin:'0 auto',display:'grid',
          gridTemplateColumns:'0.86fr 1fr',gap:'56px',alignItems:'center'}}>

          {/* 좌: 폰 목업 — 개인운동 일지 (근육 다이어그램) */}
          <FadeUp delay={120}>
            <div className="ld-mx-mockup" style={{display:'flex',justifyContent:'center'}}>
              <div className="ld-floaty" style={{width:'278px',background:'#fff',borderRadius:'32px',
                padding:'9px',border:'9px solid #0f172a',
                boxShadow:'0 26px 60px rgba(2,132,199,0.2),0 6px 16px rgba(15,23,42,0.1)'}}>
                <div style={{borderRadius:'23px',overflow:'hidden',background:'#fff'}}>

                  {/* 상단바 */}
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',
                    padding:'10px 12px',borderBottom:'1px solid #f1f5f9'}}>
                    <span style={{fontWeight:900,fontSize:'13px',color:'#0f172a'}}>오운</span>
                    <span style={{fontSize:'8px',color:'#94a3b8'}}>개인운동 일지</span>
                  </div>

                  <div style={{padding:'12px'}}>
                    {/* 근육 다이어그램 (앞/뒤 인체 SVG, 어깨 강조) */}
                    <div style={{display:'flex',justifyContent:'center',gap:'18px',
                      background:'#f8fafc',borderRadius:'10px',padding:'12px 0',marginBottom:'6px'}}>
                      {['앞면','뒷면'].map((label)=>(
                        <div key={label} style={{textAlign:'center'}}>
                          <svg width="44" height="92" viewBox="0 0 80 180">
                            <circle cx="40" cy="13" r="11" fill="#d1d5db"/>
                            <rect x="35" y="23" width="10" height="8" rx="2" fill="#d1d5db"/>
                            <ellipse cx="21" cy="39" rx="9" ry="8" fill="#8b5cf6"/>
                            <ellipse cx="59" cy="39" rx="9" ry="8" fill="#8b5cf6"/>
                            <path d="M30 33 Q40 38 50 33 L52 66 Q40 70 28 66 Z" fill="#e5e7eb"/>
                            <rect x="29" y="66" width="22" height="28" rx="3" fill="#e5e7eb"/>
                            <ellipse cx="32" cy="122" rx="11" ry="20" fill="#e5e7eb"/>
                            <ellipse cx="48" cy="122" rx="11" ry="20" fill="#e5e7eb"/>
                          </svg>
                          <div style={{fontSize:'7px',color:'#94a3b8',marginTop:'1px'}}>{label}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:'5px',
                      fontSize:'8px',color:'#64748b',marginBottom:'11px'}}>
                      <span style={{width:'8px',height:'8px',borderRadius:'50%',background:'#8b5cf6',display:'inline-block'}}/>
                      어깨
                    </div>

                    {/* 세트 표 */}
                    <div style={{display:'grid',gridTemplateColumns:'auto 1fr 1fr 1fr',gap:'5px 6px',
                      fontSize:'8px',color:'#64748b',alignItems:'center',marginBottom:'9px'}}>
                      <span style={{fontWeight:700,color:'#94a3b8'}}>세트</span>
                      <span style={{fontWeight:700,color:'#94a3b8',textAlign:'center'}}>kg</span>
                      <span style={{fontWeight:700,color:'#94a3b8',textAlign:'center'}}>횟수</span>
                      <span style={{fontWeight:700,color:'#94a3b8',textAlign:'center'}}>휴식</span>
                      {[1,2,3].map(n=>(
                        <Fragment key={n}>
                          <span style={{fontWeight:700,color:'#475569'}}>{n}</span>
                          <span style={{textAlign:'center',background:'#f8fafc',borderRadius:'4px',padding:'3px 0'}}>1.5</span>
                          <span style={{textAlign:'center',background:'#f8fafc',borderRadius:'4px',padding:'3px 0'}}>25</span>
                          <span style={{textAlign:'center',background:'#f8fafc',borderRadius:'4px',padding:'3px 0'}}>60</span>
                        </Fragment>
                      ))}
                    </div>

                    {/* 루틴 저장 */}
                    <div style={{display:'flex',gap:'5px'}}>
                      <div style={{flex:1,background:'#f1f5f9',borderRadius:'7px',padding:'7px',
                        fontSize:'8px',color:'#cbd5e1'}}>루틴 이름 입력</div>
                      <div style={{background:'#0284c7',color:'#fff',borderRadius:'7px',padding:'7px 11px',
                        fontSize:'8px',fontWeight:700}}>저장</div>
                    </div>
                  </div>

                </div>
              </div>
            </div>
          </FadeUp>

          {/* 우: 텍스트 */}
          <div className="ld-mx-text">
            <FadeUp>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#0284c7',marginBottom:'12px'}}>MEMBER PORTAL</div>
              <h2 style={{fontSize:'clamp(24px,4vw,34px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 12px',lineHeight:1.25}}>
                회원이 직접 기록하고<br/>확인하는 공간
              </h2>
              <p style={{fontSize:'15px',color:'#64748b',margin:'0 0 28px',lineHeight:1.6}}>
                트레이너와 연결된 나만의 건강 기록장. 운동·체중·식단을
                스스로 남기고, 트레이너 일지도 함께 확인해요.
              </p>
            </FadeUp>
            <div className="ld-mx-list" style={{display:'flex',flexDirection:'column',gap:'14px'}}>
              {(HIDE_PURCHASE ? appMemberFeatures(memberFeatures) : memberFeatures).map((f,i) => (
                <FadeUp key={i} delay={i * 90}>
                  <div style={{display:'flex',gap:'12px',alignItems:'flex-start'}}>
                    <span style={{fontSize:'20px',flexShrink:0}}>{f.icon}</span>
                    <div>
                      <div style={{fontSize:'14px',fontWeight:700,color:'#0f172a',marginBottom:'3px',letterSpacing:'-0.3px'}}>{f.title}</div>
                      <div style={{fontSize:'12.5px',color:'#64748b',lineHeight:1.6}}>{f.desc}</div>
                    </div>
                  </div>
                </FadeUp>
              ))}
            </div>
          </div>

        </div>
      </section>

      {/* ── 요금제 ── (iOS 앱에선 숨김) */}
      {!HIDE_PURCHASE && (
      <section style={{background:'transparent',padding:'80px 24px'}}>
        <div style={{maxWidth:'860px',margin:'0 auto'}}>
          <FadeUp>
            <div style={{textAlign:'center',marginBottom:'48px'}}>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#16a34a',marginBottom:'12px'}}>PRICING</div>
              <h2 style={{fontSize:'clamp(22px,4vw,32px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 10px',lineHeight:1.3}}>
                합리적인 요금제
              </h2>
              <p style={{fontSize:'14px',color:'#64748b',margin:0}}>무료 플랜으로 시작하고, 필요할 때 업그레이드하세요</p>
            </div>
          </FadeUp>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(280px,1fr))',gap:'16px',maxWidth:'640px',margin:'0 auto'}}>
            {landingPlans.map((plan, i) => (
              <SlideCard key={i} delay={i * 150}>
                <div style={{
                  background: plan.highlight ? '#f0fdf4' : '#fff',
                  border: plan.highlight ? '1.5px solid #84cc16' : '1px solid #e5e7eb',
                  borderRadius:'20px',
                  padding:'28px 24px',
                  position:'relative',
                  boxShadow: plan.highlight ? '0 8px 32px rgba(132,204,22,0.18)' : '0 2px 12px rgba(15,23,42,0.05)',
                  height:'100%',boxSizing:'border-box',
                }}>
                  {plan.tag && (
                    <div style={{position:'absolute',top:'-12px',left:'50%',transform:'translateX(-50%)',
                      background:'#84cc16',color:'#fff',fontSize:'11px',fontWeight:800,padding:'4px 14px',
                      borderRadius:'20px',letterSpacing:'0.05em',whiteSpace:'nowrap'}}>
                      {plan.tag}
                    </div>
                  )}
                  <div style={{fontSize:'13px',fontWeight:700,color: plan.highlight ? '#16a34a' : '#94a3b8',marginBottom:'8px'}}>{plan.name}</div>
                  <div style={{fontSize:'clamp(28px,5vw,38px)',fontWeight:900,color:'#0f172a',letterSpacing:'-2px',lineHeight:1,marginBottom:'4px'}}>{plan.price}</div>
                  <div style={{fontSize:'12px',color:'#94a3b8',marginBottom:'24px'}}>{plan.period}</div>
                  <div style={{display:'flex',flexDirection:'column',gap:'10px',marginBottom:'24px'}}>
                    {plan.features.map((f, j) => (
                      <div key={j} style={{display:'flex',gap:'8px',alignItems:'center'}}>
                        <span style={{color: plan.highlight ? '#16a34a' : '#84cc16',fontSize:'13px',flexShrink:0}}>✓</span>
                        <span style={{fontSize:'13px',color:'#475569'}}>{f}</span>
                      </div>
                    ))}
                  </div>
                  {plan.ctaLink.startsWith('/') ? (
                    <Link to={plan.ctaLink} style={{
                      display:'block',textAlign:'center',padding:'12px',
                      background: plan.highlight ? '#84cc16' : '#0f172a',
                      color:'#fff',
                      borderRadius:'10px',fontWeight:700,fontSize:'14px',textDecoration:'none',marginBottom:'8px'
                    }}>
                      {plan.cta}
                    </Link>
                  ) : (
                    <a href={plan.ctaLink} style={{
                      display:'block',textAlign:'center',padding:'12px',
                      background: plan.highlight ? '#84cc16' : '#0f172a',
                      color:'#fff',
                      borderRadius:'10px',fontWeight:700,fontSize:'14px',textDecoration:'none',marginBottom:'8px'
                    }}>
                      {plan.cta}
                    </a>
                  )}
                  <div style={{textAlign:'center',fontSize:'11px',color:'#94a3b8'}}>{plan.note}</div>
                </div>
              </SlideCard>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* ── FAQ ── */}
      <section style={{background:'transparent',padding:'80px 24px'}}>
        <div style={{maxWidth:'680px',margin:'0 auto'}}>
          <FadeUp>
            <div style={{textAlign:'center',marginBottom:'48px'}}>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#64748b',marginBottom:'10px'}}>FAQ</div>
              <h2 style={{fontSize:'clamp(22px,4vw,32px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 10px',lineHeight:1.3}}>
                자주 묻는 질문
              </h2>
            </div>
          </FadeUp>
          <div style={{display:'flex',flexDirection:'column',gap:'8px'}}>
            {(HIDE_PURCHASE ? faqs.filter(f => {
              const t = `${f.q || ''} ${f.a || ''}`
              return !PURCHASE_FAQ_RE.test(t) && !WEB_ONLY_FAQ_RE.test(t)
            }) : faqs).map((faq, i) => (
              <FadeUp key={i} delay={i * 60}>
                <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:'14px',overflow:'hidden',
                  boxShadow:'0 1px 4px rgba(0,0,0,0.04)'}}>
                  <button
                    onClick={() => setOpenFaq(openFaq === i ? null : i)}
                    style={{width:'100%',padding:'18px 20px',background:'none',border:'none',cursor:'pointer',
                      display:'flex',justifyContent:'space-between',alignItems:'center',gap:'12px',textAlign:'left'}}
                  >
                    <span style={{fontSize:'14px',fontWeight:600,color:'#0f172a',lineHeight:1.4}}>{faq.q}</span>
                    <span style={{fontSize:'18px',color:'#94a3b8',flexShrink:0,transition:'transform 0.2s',
                      transform: openFaq === i ? 'rotate(45deg)' : 'rotate(0deg)'}}>+</span>
                  </button>
                  {openFaq === i && (
                    <div style={{padding:'0 20px 18px',fontSize:'13px',color:'#475569',lineHeight:1.85,
                      borderTop:'1px solid #f1f5f9',paddingTop:'14px'}}>
                      {faq.a}
                    </div>
                  )}
                </div>
              </FadeUp>
            ))}
          </div>
        </div>
      </section>

      {/* ── 최하단 CTA ── */}
      <section style={{background:'transparent',padding:'80px 24px'}}>
        <div style={{maxWidth:'860px',margin:'0 auto'}}>
          <FadeUp>
            <div style={{textAlign:'center',marginBottom:'48px'}}>
              <div style={{fontSize:'11px',fontWeight:700,letterSpacing:'0.13em',color:'#16a34a',marginBottom:'12px'}}>GET STARTED</div>
              <h2 style={{fontSize:'clamp(24px,5vw,36px)',fontWeight:800,color:'#0f172a',letterSpacing:'-1px',margin:'0 0 10px'}}>
                어떤 역할로 시작할까요?
              </h2>
              <p style={{fontSize:'14px',color:'#64748b',margin:0}}>포털을 선택해 바로 시작할 수 있어요</p>
            </div>
          </FadeUp>

          {/* portal_buttons 3-way 정규화: 'show' | 'coming_soon' | 'hidden'.
              backward compat: boolean true → 'show', false → 'coming_soon'.
              'hidden' → 카드·푸터 링크 모두 완전 숨김 (조용한 출시용). */}
          {(() => { return null })()}
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'14px',marginBottom:'14px'}}>
            {/* 트레이너 앱 */}
            {(() => {
              const v = portalButtons.trainer
              const state = v === true ? 'show' : v === false ? 'coming_soon' : (v || 'show')
              if (state === 'hidden') return null
              // iOS 앱에선 '준비중' 카드 미노출 (미완성 기능 표시 — App Store 2.1·2.2)
              if (HIDE_PURCHASE && state === 'coming_soon') return null
              return (
            <SlideCard delay={0}>
              {state === 'show' ? (
                <Link to="/trainer" onClick={() => trackEvent('cta_click', { cta: 'trainer', position: 'bottom' })} style={{
                  background:'#ffffff',
                  border:'1px solid rgba(200,241,53,0.3)',borderRadius:'20px',padding:'32px 24px',
                  textAlign:'center',textDecoration:'none',color:'#0f172a',display:'block',
                  boxShadow:'0 4px 20px rgba(15,23,42,0.07)',height:'100%',boxSizing:'border-box'}}>
                  <div style={{fontSize:'36px',marginBottom:'14px'}}>💪</div>
                  <div style={{fontSize:'17px',fontWeight:800,marginBottom:'8px',letterSpacing:'-0.5px'}}>트레이너 앱</div>
                  <div style={{fontSize:'12px',color:'#64748b',lineHeight:1.7,marginBottom:'18px'}}>
                    수업일지 · 회원관리<br/>스케줄 · 매출 분석
                  </div>
                  <div style={{display:'inline-block',fontSize:'13px',color:'#15803d',fontWeight:700,
                    background:'#f0fdf4',padding:'7px 16px',borderRadius:'8px',
                    border:'1px solid #bbf7d0'}}>
                    무료로 시작하기 →
                  </div>
                </Link>
              ) : (
                <div style={{
                  background:'#ffffff',
                  border:'1px solid rgba(200,241,53,0.12)',borderRadius:'20px',padding:'32px 24px',
                  textAlign:'center',color:'#94a3b8',display:'block',
                  boxShadow:'0 8px 32px rgba(0,0,0,0.3)',height:'100%',boxSizing:'border-box',
                  cursor:'not-allowed',filter:'grayscale(0.4)'}}>
                  <div style={{fontSize:'36px',marginBottom:'14px',opacity:0.4}}>💪</div>
                  <div style={{fontSize:'17px',fontWeight:800,marginBottom:'8px',letterSpacing:'-0.5px'}}>트레이너 앱</div>
                  <div style={{fontSize:'12px',color:'#94a3b8',lineHeight:1.7,marginBottom:'18px'}}>
                    수업일지 · 회원관리<br/>스케줄 · 매출 분석
                  </div>
                  <div style={{display:'inline-block',fontSize:'12px',fontWeight:700,
                    background:'#f1f5f9',color:'#94a3b8',padding:'7px 16px',borderRadius:'8px',
                    border:'1px solid #e5e7eb'}}>
                    🔜 준비중
                  </div>
                </div>
              )}
            </SlideCard>
              )
            })()}

            {/* 회원 포털 */}
            {(() => {
              const v = portalButtons.member
              const state = v === true ? 'show' : v === false ? 'coming_soon' : (v || 'show')
              if (state === 'hidden') return null
              // iOS 앱에선 '준비중' 카드 미노출 (미완성 기능 표시 — App Store 2.1·2.2)
              if (HIDE_PURCHASE && state === 'coming_soon') return null
              return (
            <SlideCard delay={150}>
              {state === 'show' ? (
                <Link to="/member" onClick={() => trackEvent('cta_click', { cta: 'member', position: 'bottom' })} style={{
                  background:'#ffffff',
                  border:'1px solid rgba(79,195,247,0.3)',borderRadius:'20px',padding:'32px 24px',
                  textAlign:'center',textDecoration:'none',color:'#0f172a',display:'block',
                  boxShadow:'0 4px 20px rgba(15,23,42,0.07)',height:'100%',boxSizing:'border-box'}}>
                  <div style={{fontSize:'36px',marginBottom:'14px'}}>🏃</div>
                  <div style={{fontSize:'17px',fontWeight:800,marginBottom:'8px',letterSpacing:'-0.5px'}}>회원 포털</div>
                  <div style={{fontSize:'12px',color:'#64748b',lineHeight:1.7,marginBottom:'18px'}}>
                    수업일지 · 체중관리<br/>개인운동 · 커뮤니티
                  </div>
                  <div style={{display:'inline-block',fontSize:'13px',color:'#0284c7',fontWeight:700,
                    background:'#f0f9ff',padding:'7px 16px',borderRadius:'8px',
                    border:'1px solid #bae6fd'}}>
                    입장하기 →
                  </div>
                </Link>
              ) : (
                <div style={{
                  background:'#ffffff',
                  border:'1px solid rgba(79,195,247,0.1)',borderRadius:'20px',padding:'32px 24px',
                  textAlign:'center',color:'#94a3b8',display:'block',
                  boxShadow:'0 8px 32px rgba(0,0,0,0.3)',height:'100%',boxSizing:'border-box',
                  cursor:'not-allowed',filter:'grayscale(0.4)'}}>
                  <div style={{fontSize:'36px',marginBottom:'14px',opacity:0.4}}>🏃</div>
                  <div style={{fontSize:'17px',fontWeight:800,marginBottom:'8px',letterSpacing:'-0.5px'}}>회원 포털</div>
                  <div style={{fontSize:'12px',color:'#94a3b8',lineHeight:1.7,marginBottom:'18px'}}>
                    수업일지 · 체중관리<br/>개인운동 · 커뮤니티
                  </div>
                  <div style={{display:'inline-block',fontSize:'12px',fontWeight:700,
                    background:'#f1f5f9',color:'#94a3b8',padding:'7px 16px',borderRadius:'8px',
                    border:'1px solid #e5e7eb'}}>
                    🔜 준비중
                  </div>
                </div>
              )}
            </SlideCard>
              )
            })()}
          </div>

          {/* 커뮤니티 — 운영(prod)에선 숨김, 로컬 dev 에서만 노출 (개발용) */}
          {(() => {
            if (!import.meta.env.DEV) return null
            const state = 'show'
            return (
          <SlideCard delay={300}>
            {state === 'show' ? (
              <Link to="/community" style={{
                background:'#ffffff',
                border:'1px solid rgba(255,152,0,0.3)',borderRadius:'20px',padding:'26px 30px',
                textDecoration:'none',color:'#0f172a',display:'flex',alignItems:'center',
                justifyContent:'space-between',gap:'16px',boxShadow:'0 8px 32px rgba(0,0,0,0.3)'}}>
                <div style={{display:'flex',alignItems:'center',gap:'18px'}}>
                  <div style={{fontSize:'36px'}}>🤝</div>
                  <div>
                    <div style={{fontSize:'16px',fontWeight:800,marginBottom:'4px',letterSpacing:'-0.5px'}}>커뮤니티</div>
                    <div style={{fontSize:'12px',color:'#64748b'}}>트레이너 구인 · 구직 · 센터 매칭 · 수강생 모집</div>
                  </div>
                </div>
                <div style={{display:'inline-block',fontSize:'13px',color:'#ff9800',fontWeight:700,
                  background:'rgba(255,152,0,0.1)',padding:'7px 16px',borderRadius:'8px',
                  border:'1px solid rgba(255,152,0,0.25)',flexShrink:0}}>
                  입장하기 →
                </div>
              </Link>
            ) : (
              <div style={{
                background:'#ffffff',
                border:'1px solid rgba(255,152,0,0.1)',borderRadius:'20px',padding:'26px 30px',
                color:'#94a3b8',display:'flex',alignItems:'center',
                justifyContent:'space-between',gap:'16px',boxShadow:'0 8px 32px rgba(0,0,0,0.3)',
                cursor:'not-allowed',filter:'grayscale(0.4)'}}>
                <div style={{display:'flex',alignItems:'center',gap:'18px'}}>
                  <div style={{fontSize:'36px',opacity:0.4}}>🤝</div>
                  <div>
                    <div style={{fontSize:'16px',fontWeight:800,marginBottom:'4px',letterSpacing:'-0.5px'}}>커뮤니티</div>
                    <div style={{fontSize:'12px',color:'#94a3b8'}}>트레이너 구인 · 구직 · 센터 매칭 · 수강생 모집</div>
                  </div>
                </div>
                <div style={{display:'inline-block',fontSize:'12px',fontWeight:700,
                  background:'#f1f5f9',color:'#94a3b8',padding:'7px 16px',borderRadius:'8px',
                  border:'1px solid #e5e7eb',flexShrink:0}}>
                  🔜 준비중
                </div>
              </div>
            )}
          </SlideCard>
            )
          })()}

          {/* 헬스장 CRM (iOS 앱에선 '곧 출시' 페이지로 가므로 숨김) */}
          {(() => {
            const v = HIDE_PURCHASE ? 'hidden' : portalButtons.crm
            const state = v === true ? 'show' : v === false ? 'coming_soon' : (v || 'show')
            if (state === 'hidden') return null
            return (
          <SlideCard delay={450}>
            {state === 'show' ? (
              <Link to="/crm" style={{
                background:'#ffffff',
                border:'1px solid rgba(224,64,251,0.3)',borderRadius:'20px',padding:'26px 30px',
                textDecoration:'none',color:'#0f172a',display:'flex',alignItems:'center',
                justifyContent:'space-between',gap:'16px',boxShadow:'0 8px 32px rgba(0,0,0,0.3)'}}>
                <div style={{display:'flex',alignItems:'center',gap:'18px'}}>
                  <div style={{fontSize:'36px'}}>🏢</div>
                  <div>
                    <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'4px'}}>
                      <div style={{fontSize:'16px',fontWeight:800,letterSpacing:'-0.5px'}}>헬스장 CRM</div>
                      <span style={{fontSize:'10px',fontWeight:700,background:'rgba(224,64,251,0.15)',color:'#e040fb',padding:'2px 7px',borderRadius:'20px',border:'1px solid rgba(224,64,251,0.3)'}}>BETA</span>
                    </div>
                    <div style={{fontSize:'12px',color:'#64748b'}}>트레이너 관리 · 매출 현황 · 회원 CRM · 정산</div>
                  </div>
                </div>
                <div style={{display:'inline-block',fontSize:'13px',color:'#e040fb',fontWeight:700,
                  background:'rgba(224,64,251,0.1)',padding:'7px 16px',borderRadius:'8px',
                  border:'1px solid rgba(224,64,251,0.25)',flexShrink:0}}>
                  입장하기 →
                </div>
              </Link>
            ) : (
              <div style={{
                background:'#ffffff',
                border:'1px solid rgba(224,64,251,0.1)',borderRadius:'20px',padding:'26px 30px',
                color:'#94a3b8',display:'flex',alignItems:'center',
                justifyContent:'space-between',gap:'16px',boxShadow:'0 8px 32px rgba(0,0,0,0.3)',
                cursor:'not-allowed',filter:'grayscale(0.4)'}}>
                <div style={{display:'flex',alignItems:'center',gap:'18px'}}>
                  <div style={{fontSize:'36px',opacity:0.4}}>🏢</div>
                  <div>
                    <div style={{display:'flex',alignItems:'center',gap:'8px',marginBottom:'4px'}}>
                      <div style={{fontSize:'16px',fontWeight:800,letterSpacing:'-0.5px'}}>헬스장 CRM</div>
                    </div>
                    <div style={{fontSize:'12px',color:'#94a3b8'}}>트레이너 관리 · 매출 현황 · 회원 CRM · 정산</div>
                  </div>
                </div>
                <div style={{display:'inline-block',fontSize:'12px',fontWeight:700,
                  background:'#f1f5f9',color:'#94a3b8',padding:'7px 16px',borderRadius:'8px',
                  border:'1px solid #e5e7eb',flexShrink:0}}>
                  🔜 준비중
                </div>
              </div>
            )}
          </SlideCard>
            )
          })()}

          {/* 앱 설치 띠 — 웹에서만. 오운 앱(안드로이드 · iOS · 홈 화면 앱) 안에서는 숨김. 배지는 구글 · 애플 공식 그림 */}
          {!IN_APP && (
            <div style={{marginTop:'14px',background:'#0f172a',borderRadius:'20px',padding:'24px',color:'#fff',
              display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:'16px'}}>
              <div style={{display:'flex',alignItems:'center',gap:'12px',minWidth:0}}>
                <div style={{width:'48px',height:'48px',borderRadius:'12px',background:'#c8f135',color:'#111',flexShrink:0,
                  display:'flex',alignItems:'center',justifyContent:'center',fontSize:'24px',fontWeight:900}}>오</div>
                <div>
                  <div style={{fontSize:'17px',fontWeight:800,letterSpacing:'-0.4px'}}>휴대폰에 오운 앱 설치하기</div>
                  <div style={{fontSize:'12px',color:'#cbd5e1',marginTop:'3px'}}>홈 화면에서 바로 열고, 알림도 받아요</div>
                </div>
              </div>
              <div style={{display:'flex',alignItems:'center',gap:'10px'}}>
                <a href="https://play.google.com/store/apps/details?id=kr.ownapp.twa" target="_blank" rel="noopener noreferrer"
                  onClick={() => trackEvent('cta_click', { cta: 'play_store', position: 'bottom' })}
                  style={{display:'block',lineHeight:0}}>
                  <img src="/badges/google-play-ko.png" alt="Google Play에서 받기" style={{height:'58px',margin:'-9px'}} />
                </a>
                <a href="https://apps.apple.com/kr/app/id6821127302" target="_blank" rel="noopener noreferrer"
                  onClick={() => trackEvent('cta_click', { cta: 'app_store', position: 'bottom' })}
                  style={{display:'block',lineHeight:0}}>
                  <img src="/badges/app-store-ko.svg" alt="App Store에서 다운로드" style={{height:'40px'}} />
                </a>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── FOOTER ── */}
      <footer style={{background:'#0a0f1a',borderTop:'1px solid #1e293b',padding:'28px 24px',textAlign:'center'}}>
        <div style={{fontSize:'15px',fontWeight:900,letterSpacing:'-0.5px',marginBottom:'14px',color:'#94a3b8'}}>
          오<span style={{background:'#c8f135',color:'#111',padding:'0 5px',borderRadius:'4px',marginLeft:'2px',fontSize:'13px'}}>운</span>
        </div>
        {/* 푸터 포털 링크 — 'hidden' 인 항목은 완전히 숨김 (조용한 출시) */}
        <div style={{display:'flex',justifyContent:'center',gap:'24px',marginBottom:'12px'}}>
          {(() => {
            const linkStyle = {fontSize:'12px',color:'#475569',textDecoration:'none'}
            const items = [
              { key: 'trainer',   to: '/trainer',   label: '트레이너 앱' },
              { key: 'member',    to: '/member',    label: '회원 포털' },
              // 커뮤니티는 운영(prod)에선 숨김, 로컬 dev 에서만 노출
              ...(import.meta.env.DEV ? [{ key: 'community', to: '/community', label: '커뮤니티' }] : []),
              { key: 'crm',       to: '/crm',       label: '헬스장 CRM' },
            ]
            return items.map(it => {
              if (HIDE_PURCHASE && it.key === 'crm') return null
              const v = portalButtons[it.key]
              const state = v === true ? 'show' : v === false ? 'coming_soon' : (v || 'show')
              if (state === 'hidden') return null
              return <Link key={it.key} to={it.to} style={linkStyle}>{it.label}</Link>
            })
          })()}
        </div>
        <div style={{display:'flex',justifyContent:'center',gap:'20px',marginBottom:'14px'}}>
          <Link to="/terms" style={{fontSize:'11px',color:'#64748b',textDecoration:'none'}}>이용약관</Link>
          <Link to="/privacy" style={{fontSize:'11px',color:'#64748b',textDecoration:'none'}}>개인정보처리방침</Link>
          <Link to="/refund" style={{fontSize:'11px',color:'#64748b',textDecoration:'none'}}>환불정책</Link>
        </div>
        <div style={{fontSize:'11px',color:'#475569',lineHeight:1.7,marginBottom:'12px'}}>
          이루스케일즈 · 대표 윤준현<br/>
          문의 <a href="https://pf.kakao.com/_ZGTKX" target="_blank" rel="noopener noreferrer" style={{color:'#64748b',textDecoration:'none',fontWeight:600}}>카카오톡 @ownapp</a>
        </div>
        <div style={{fontSize:'11px',color:'#1e293b',fontVariantNumeric:'tabular-nums'}}>v2.0 · 오운</div>
      </footer>
      </div>
    </div>
  )
}
