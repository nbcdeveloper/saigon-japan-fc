import { useState, useEffect } from 'react'
import { supabase } from '../supabase'

// SJFC会員証（マイページ用）。スマホ画面をお店のスタッフに見せて、スポンサー特典（割引）を受けるためのもの。
// ・在籍中（status='active'）のときだけ「有効」。休止中・退会は「無効」と表示する
// ・現在の日付と時刻（秒まで）を動かして表示し、スクリーンショットとの区別がつくようにする
// ・表示する情報は、氏名・ローマ字・チーム・部員番号・在籍状況のみ（電話番号などは出さない）

const pad = (n) => String(n).padStart(2, '0')
const fmtNow = (d) => `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}  ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`

const statusView = (status) => {
  if (status === 'active') return { label: '在籍中', valid: true, bg: '#27ae60', color: '#fff' }
  if (status === 'inactive') return { label: '休止中（現在は無効）', valid: false, bg: '#e8c84a', color: '#2a2220' }
  return { label: '退会（無効）', valid: false, bg: '#c0392b', color: '#fff' }
}


export default function MemberCard() {
  const [p, setP] = useState(null)
  const [state, setState] = useState('loading') // loading | ok | error
  const [now, setNow] = useState(new Date())

  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { if (alive) setState('error'); return }
      const { data, error } = await supabase
        .from('profiles').select('name, name_romaji, team, member_no, status').eq('id', user.id).single()
      if (!alive) return
      if (error || !data) setState('error')
      else { setP(data); setState('ok') }
    })()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  if (state === 'loading') return <div style={{ color: '#8a7f7a', fontSize: '13px', padding: '12px 0' }}>会員証を読み込み中...</div>
  if (state === 'error') return <div style={{ color: '#c0392b', fontSize: '13px', padding: '12px 0' }}>会員証を表示できませんでした。ログインし直してください。</div>

  const st = statusView(p.status)
  const team = p.team === 'u40' ? 'U-40' : 'O-40'

  return (
    <div style={{ marginBottom: '18px' }}>
      <style>{`
        @keyframes sjfcShine { 0% { transform: translateX(-120%) skewX(-20deg); } 60%, 100% { transform: translateX(260%) skewX(-20deg); } }
        @keyframes sjfcPulse { 0%, 100% { opacity: 1; } 50% { opacity: .25; } }
        @keyframes sjfcFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
      `}</style>
      <div style={{
        position: 'relative', overflow: 'hidden', maxWidth: '380px', margin: '0 auto',
        borderRadius: '16px', background: '#14111f',
        border: '1.5px solid #e8c84a', boxShadow: '0 6px 18px rgba(0,0,0,.25)',
        color: '#fff',
        filter: st.valid ? 'none' : 'grayscale(.8)'
      }}>
        {/* チーム写真（文字をかぶせず、全員の顔が見えるようにする） */}
        <div style={{ position: 'relative', aspectRatio: '1280 / 620', overflow: 'hidden' }}>
          <img src="/member-card-team.jpg" alt="" onError={e => { e.currentTarget.style.display = 'none' }}
            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center 36%', display: 'block' }} />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(10,8,20,.92) 0%, rgba(10,8,20,.55) 18%, rgba(10,8,20,0) 33%, rgba(10,8,20,0) 82%, #14111f 100%)' }} />
          <div style={{ position: 'absolute', top: '10px', left: '16px', right: '16px', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', textShadow: '0 1px 6px rgba(0,0,0,.9)' }}>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '19px', letterSpacing: '2px', color: '#e8c84a' }}>SAIGON JAPAN FC</div>
            <div style={{ fontSize: '10px', letterSpacing: '2px', color: 'rgba(255,255,255,.85)' }}>MEMBER CARD</div>
          </div>
        </div>

        {/* 写真と情報欄の境目に浮かぶロゴ */}
        <div style={{ position: 'relative', height: 0 }}>
          <img src="/member-card-logo.png" alt="SJFC" style={{ position: 'absolute', right: '10px', top: '-32px', width: '100px', zIndex: 2, filter: 'drop-shadow(0 0 3px rgba(0,0,0,.9)) drop-shadow(0 7px 8px rgba(0,0,0,.6))', animation: 'sjfcFloat 4s ease-in-out infinite' }} />
        </div>

        <div style={{ padding: '12px 18px 16px' }}>
          <div style={{ paddingRight: '100px', minHeight: '46px', marginBottom: '10px' }}>
            <div style={{ fontSize: '22px', fontWeight: '700', lineHeight: 1.25 }}>{p.name}</div>
            {p.name_romaji && <div style={{ fontSize: '12px', letterSpacing: '2px', color: '#e8c84a', marginTop: '2px' }}>{p.name_romaji}</div>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
            <span style={{ background: p.team === 'u40' ? '#ede8f7' : '#dceeff', color: p.team === 'u40' ? '#7b5ea7' : '#2a5fa5', fontSize: '11px', fontWeight: '700', padding: '2px 8px', borderRadius: '4px' }}>{team}</span>
            {p.member_no && <span style={{ fontSize: '12px', color: 'rgba(255,255,255,.85)' }}>部員番号 <b style={{ fontSize: '15px', color: '#fff' }}>No.{p.member_no}</b></span>}
            <span style={{ marginLeft: 'auto', background: st.bg, color: st.color, fontSize: '12px', fontWeight: '700', padding: '3px 10px', borderRadius: '999px' }}>{st.label}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'rgba(255,255,255,.75)', fontVariantNumeric: 'tabular-nums' }}>
            <span style={{ width: '7px', height: '7px', borderRadius: '50%', background: st.valid ? '#27ae60' : '#c0392b', animation: 'sjfcPulse 1s linear infinite' }} />
            {fmtNow(now)}
          </div>
        </div>

        {/* 光の帯（動いていることで、スクリーンショットと区別できる） */}
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '35%', background: 'linear-gradient(90deg, transparent, rgba(232,200,74,.18), transparent)', animation: 'sjfcShine 3.2s ease-in-out infinite', pointerEvents: 'none', zIndex: 3 }} />
      </div>
      <div style={{ maxWidth: '380px', margin: '8px auto 0', fontSize: '11.5px', color: '#8a7f7a', lineHeight: 1.7, textAlign: 'center' }}>
        スポンサー店でのご利用の際に、この画面をスタッフの方にご提示ください。<br />
        時刻が動いている画面のみ有効です（スクリーンショットは無効）。
      </div>
    </div>
  )
}
