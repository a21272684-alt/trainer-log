// CRM 이탈 위험 점수 — 화면에서 바로 계산 (트레이너 앱과 같은 computeRiskScore)
// DB 의 member_risk_scores 표는 채우는 곳이 없어 비어 있었음 (2026-12-04 확인) → 읽지 않는다.
// 트레이너 앱(TrainerApp loadRiskMap)과 같은 기준: 최근 60일 출석 · 건강기록.
import { supabase } from '@trainer-log/shared/lib/supabase'
import { computeRiskScore } from '@trainer-log/shared/lib/churnRisk'

const WINDOW_DAYS = 60
const ID_CHUNK = 150      // .in() 한 번에 넣을 회원 수 (주소 길이 제한)
const PAGE = 1000         // Supabase 한 번 응답 최대 행 수
const CACHE_MS = 60_000   // 탭을 오갈 때 같은 계산을 반복하지 않게 1분 보관

let cache = { key: '', at: 0, promise: null }

function cutoffDate() {
  const d = new Date(); d.setDate(d.getDate() - WINDOW_DAYS)
  return d.toISOString().slice(0, 10)
}

async function fetchRows(table, cols, dateCol, ids, since) {
  const out = []
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const chunk = ids.slice(i, i + ID_CHUNK)
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await supabase.from(table).select(cols)
        .in('member_id', chunk).gte(dateCol, since)
        .order(dateCol, { ascending: false }).range(from, from + PAGE - 1)
      if (error) throw error
      out.push(...(data || []))
      if (!data || data.length < PAGE) break
    }
  }
  return out
}

function toRow(member, r) {
  return {
    member_id: member.id,
    risk_score: r.riskScore,
    risk_level: r.riskLevel,
    attend_score: r.attendScore,
    health_score: r.healthScore,
    flags: r.flags,
  }
}

async function compute(members) {
  const ids = members.map(m => m.id)
  if (!ids.length) return {}
  const since = cutoffDate()
  const [health, attend] = await Promise.all([
    fetchRows('health_records', 'member_id,record_date,morning_weight,sleep_level', 'record_date', ids, since),
    fetchRows('attendance', 'member_id,attended_date', 'attended_date', ids, since),
  ])
  const hBy = {}, aBy = {}
  health.forEach(r => { (hBy[r.member_id] ||= []).push(r) })
  attend.forEach(r => { (aBy[r.member_id] ||= []).push(r) })
  const map = {}
  members.forEach(m => { map[m.id] = toRow(m, computeRiskScore(m, [], hBy[m.id] || [], aBy[m.id] || [])) })
  return map
}

// 회원 목록 → { [member_id]: { member_id, risk_score, risk_level, attend_score, health_score, flags } }
// 실패하면 빈 객체 (화면은 '위험 회원 없음'처럼 보이되 콘솔에 오류)
export async function loadRiskMap(members) {
  const key = (members || []).map(m => m.id).sort().join(',')
  if (cache.promise && cache.key === key && Date.now() - cache.at < CACHE_MS) return cache.promise
  const promise = compute(members || []).catch(e => { console.error('[loadRiskMap]', e); cache = { key: '', at: 0, promise: null }; return {} })
  cache = { key, at: Date.now(), promise }
  return promise
}

// 회원 한 명 (상세 패널) — 캐시 없이 바로 계산
export async function loadMemberRisk(member) {
  const map = await compute([member])
  return map[member.id] || null
}
