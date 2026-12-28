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


// カードの背景：夜のサッカーのピッチ（ゴールとペナルティエリア）。その奥に、ホーチミンのスカイライン（ランドマーク81・ビテクスコ）
// すべてSVGで描いているので、外部の画像は使わない
const HY = 156 // 地平線（ピッチと、スタンド・ビルの境目）のy座標
const BOTTOM = 240
const windowsOf = (x, w, top, seed) => {
  const out = []
  for (let r = 0, y = top + 6; y < HY - 12; r++, y += 7) {
    for (let c = 0, xx = x + 3; xx < x + w - 3; c++, xx += 5) {
      if (((r * 7 + c * 13 + seed * 5) % 5) < 2) out.push({ x: xx, y, k: (r + c + seed) % 4 })
    }
  }
  return out
}
const BLOCKS = [ // [x, 幅, 上端]
  [6, 30, 132], [40, 24, 124], [68, 32, 128], [104, 26, 120], [134, 28, 126], [166, 22, 130], [196, 24, 124],
  [262, 24, 116], [326, 24, 112], [352, 30, 100],
]
const LANDMARK = '289,156 289,128 291,100 293,72 296,48 298,34 299,20 300,6 301,20 302,34 304,48 307,72 309,100 311,128 311,156'
const BITEXCO = '226,156 226,108 234,90 248,84 254,88 254,156'
const STARS = [[30, 18], [70, 34], [120, 12], [165, 40], [210, 22], [260, 30], [350, 14], [18, 70], [150, 70], [240, 60]]
const CROWD_COLORS = ['#e8c84a', '#ffffff', '#e0554f', '#5fb3e8', '#e8c84a']
const edgeX = (y, base, spread) => base + ((y - HY) / (BOTTOM - HY)) * spread // 遠近法：近づくほど横に広がる
const BAND_Y = Array.from({ length: 9 }, (_, i) => HY + (BOTTOM - HY) * Math.pow(i / 8, 1.7))

function CardBackground() {
  const wins = [
    ...BLOCKS.flatMap(([x, w, top], i) => windowsOf(x, w, top, i)),
    ...windowsOf(226, 28, 94, 11),
    ...windowsOf(291, 18, 60, 12),
  ]
  const crowd = Array.from({ length: 70 }, (_, i) => ({ x: 4 + i * 5.4 + ((i * 7) % 3), y: HY - 9 + ((i * 5) % 7), c: CROWD_COLORS[(i * 3) % CROWD_COLORS.length] }))
  const nets = []
  for (let x = 166; x <= 214; x += 4) nets.push(<line key={'v' + x} x1={x} y1={HY - 17} x2={x} y2={HY} />)
  for (let y = HY - 13; y < HY; y += 4) nets.push(<line key={'h' + y} x1="162" y1={y} x2="218" y2={y} />)
  return (
    <svg viewBox="0 0 380 240" preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden="true">
      <defs>
        <linearGradient id="sjSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b0e2a" /><stop offset="0.5" stopColor="#2e2a5e" /><stop offset="0.8" stopColor="#8e4a78" /><stop offset="1" stopColor="#e8905a" />
        </linearGradient>
        <radialGradient id="sjGlow" cx="0.5" cy="1" r="0.7"><stop offset="0" stopColor="#ffd27a" stopOpacity="0.7" /><stop offset="1" stopColor="#ffd27a" stopOpacity="0" /></radialGradient>
        <radialGradient id="sjLamp" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#fffbe6" stopOpacity="0.95" /><stop offset="0.35" stopColor="#fff2b0" stopOpacity="0.35" /><stop offset="1" stopColor="#fff2b0" stopOpacity="0" /></radialGradient>
        <linearGradient id="sjBeamL" x1="0" y1="0" x2="0.5" y2="1"><stop offset="0" stopColor="#fff6c8" stopOpacity="0.30" /><stop offset="1" stopColor="#fff6c8" stopOpacity="0" /></linearGradient>
        <linearGradient id="sjBeamR" x1="1" y1="0" x2="0.5" y2="1"><stop offset="0" stopColor="#fff6c8" stopOpacity="0.30" /><stop offset="1" stopColor="#fff6c8" stopOpacity="0" /></linearGradient>
        <linearGradient id="sjScrim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0a0814" stopOpacity="0" /><stop offset="1" stopColor="#0a0814" stopOpacity="0.8" /></linearGradient>
      </defs>
      <rect width="380" height="240" fill="url(#sjSky)" />
      <ellipse cx="190" cy={HY} rx="230" ry="70" fill="url(#sjGlow)" />
      {STARS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="0.9" fill="#fff" opacity="0.7" />)}
      {/* ホーチミンのスカイライン */}
      <g fill="#0c0a18">
        {BLOCKS.map(([x, w, top], i) => <rect key={i} x={x} y={top} width={w} height={HY - top} />)}
        <polygon points={LANDMARK} />
        <polygon points={BITEXCO} />
        <ellipse cx="248" cy="88" rx="9" ry="2.6" />
      </g>
      <line x1="300" y1="6" x2="300" y2="-6" stroke="#0c0a18" strokeWidth="1" />
      <circle cx="300" cy="8" r="1.6" fill="#ff5a4f" style={{ animation: 'sjfcPulse 1.6s linear infinite' }} />
      <g fill="#f6d36b">
        {wins.map((w, i) => <rect key={i} x={w.x} y={w.y} width="2" height="3" opacity={w.k === 0 ? 0.85 : 0.5} style={w.k === 0 ? { animation: 'sjfcTwinkle 3s ease-in-out infinite', animationDelay: (i % 7) * 0.4 + 's' } : undefined} />)}
      </g>
      {/* スタンド（観客） */}
      <rect x="0" y={HY - 11} width="380" height="11" fill="#17132b" />
      {crowd.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r="1.2" fill={d.c} opacity="0.75" />)}
      {/* ナイターの照明 */}
      <polygon points={`14,12 -30,${HY} 70,${HY}`} fill="url(#sjBeamL)" />
      <polygon points={`366,12 310,${HY} 410,${HY}`} fill="url(#sjBeamR)" />
      <g stroke="#0c0a18" strokeWidth="1.5"><line x1="14" y1="12" x2="14" y2={HY - 10} /><line x1="366" y1="12" x2="366" y2={HY - 10} /></g>
      <circle cx="14" cy="12" r="16" fill="url(#sjLamp)" /><circle cx="366" cy="12" r="16" fill="url(#sjLamp)" />
      {/* サッカーのピッチ（遠近法・芝の縞模様） */}
      {BAND_Y.slice(0, 8).map((y1, i) => {
        const y2 = BAND_Y[i + 1]
        return <polygon key={i} fill={i % 2 ? '#1f7a43' : '#2a8c4f'}
          points={`${edgeX(y1, 30, -150)},${y1} ${edgeX(y1, 350, 150)},${y1} ${edgeX(y2, 350, 150)},${y2} ${edgeX(y2, 30, -150)},${y2}`} />
      })}
      <g stroke="#fff" strokeOpacity="0.7" strokeWidth="1" fill="none">
        <polygon points={`${edgeX(HY, 30, -150)},${HY} ${edgeX(HY, 350, 150)},${HY} ${edgeX(BOTTOM, 350, 150)},${BOTTOM} ${edgeX(BOTTOM, 30, -150)},${BOTTOM}`} />
        {/* ペナルティエリア・ゴールエリア・ペナルティマーク・弧 */}
        <polyline points={`96,${HY} 80,${HY + 42} 300,${HY + 42} 284,${HY}`} />
        <polyline points={`150,${HY} 144,${HY + 15} 236,${HY + 15} 230,${HY}`} />
        <path d={`M150,${HY + 42} Q190,${HY + 56} 230,${HY + 42}`} />
      </g>
      <circle cx="190" cy={HY + 28} r="1.3" fill="#fff" opacity="0.9" />
      {/* ゴール */}
      <g stroke="#fff" strokeOpacity="0.4" strokeWidth="0.5">{nets}</g>
      <g stroke="#fff" strokeWidth="1.8" strokeLinecap="round" fill="none"><polyline points={`162,${HY} 162,${HY - 17} 218,${HY - 17} 218,${HY}`} /></g>
      <rect y="150" width="380" height="90" fill="url(#sjScrim)" />
      {/* ピッチ上のサッカーボール */}
      <ellipse cx="246" cy="187" rx="11" ry="3" fill="#000" opacity="0.35" />
      <path d="M196,178 Q212,170 232,174" stroke="#fff" strokeWidth="1.2" strokeDasharray="2 3" fill="none" opacity="0.55" />
      <g transform="translate(246,175)">
        <circle r="10" fill="#fff" stroke="#1a1620" strokeWidth="0.8" />
        <polygon points="0,-4 3.8,-1.2 2.3,3.2 -2.3,3.2 -3.8,-1.2" fill="#1a1620" />
        <g stroke="#1a1620" strokeWidth="0.7" fill="none"><path d="M0,-4 L0,-9.6 M3.8,-1.2 L9,-3 M2.3,3.2 L5.6,7.8 M-2.3,3.2 L-5.6,7.8 M-3.8,-1.2 L-9,-3" /></g>
      </g>
    </svg>
  )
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
        @keyframes sjfcTwinkle { 0%, 100% { opacity: .9; } 50% { opacity: .2; } }
      `}</style>
      <div style={{
        position: 'relative', overflow: 'hidden', maxWidth: '380px', margin: '0 auto', aspectRatio: '1.586 / 1',
        borderRadius: '16px', padding: '18px 20px', boxSizing: 'border-box',
        background: '#0b0e2a',
        border: '1.5px solid #e8c84a', boxShadow: '0 6px 18px rgba(0,0,0,.25)',
        color: '#fff', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        filter: st.valid ? 'none' : 'grayscale(.6)'
      }}>
        <CardBackground />
        {/* 光の帯（動いていることで、スクリーンショットと区別できる） */}
        <div style={{ position: 'absolute', top: 0, bottom: 0, width: '35%', background: 'linear-gradient(90deg, transparent, rgba(232,200,74,.18), transparent)', animation: 'sjfcShine 3.2s ease-in-out infinite', pointerEvents: 'none' }} />

        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div style={{ background: '#fff', borderRadius: '8px', padding: '3px 4px', display: 'flex', alignItems: 'center', boxShadow: '0 1px 6px rgba(0,0,0,.4)' }}><img src="/logo.jpg" alt="SJFC" style={{ width: '58px', height: 'auto', display: 'block' }} /></div>
          <div>
            <div style={{ fontFamily: "'Bebas Neue', sans-serif", fontSize: '17px', letterSpacing: '2px', color: '#e8c84a', lineHeight: 1.1 }}>SAIGON JAPAN FC</div>
            <div style={{ fontSize: '10.5px', letterSpacing: '2px', color: 'rgba(255,255,255,.7)' }}>MEMBER CARD ／ 会員証</div>
          </div>
        </div>

        <div style={{ position: 'relative', marginBottom: '16px', textShadow: '0 1px 6px rgba(0,0,0,.7)' }}>
          <div style={{ fontSize: '22px', fontWeight: '700', lineHeight: 1.25 }}>{p.name}</div>
          {p.name_romaji && <div style={{ fontSize: '12px', letterSpacing: '2px', color: '#e8c84a', marginTop: '2px' }}>{p.name_romaji}</div>}
        </div>

        <div style={{ position: 'relative' }}>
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
      </div>
      <div style={{ maxWidth: '380px', margin: '8px auto 0', fontSize: '11.5px', color: '#8a7f7a', lineHeight: 1.7, textAlign: 'center' }}>
        スポンサー店でのご利用の際に、この画面をスタッフの方にご提示ください。<br />
        時刻が動いている画面のみ有効です（スクリーンショットは無効）。
      </div>
    </div>
  )
}