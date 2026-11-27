import { coin, fmtPrice, fmtQty, fmtUsd, type ChainStep, type InputKind, type MirrorData, type ScreenModel } from '@sidecar/shared'
import { createLens } from './mirror'
import { createG2View, SCENES, type Scene } from '../pov/g2view'
import { ruleStatus, ruleText } from './format'
import '@fontsource/geist-sans/400.css'
import '@fontsource/geist-sans/500.css'
import '@fontsource/geist-sans/600.css'

const COIN_NAMES: Record<string, string> = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', BNB: 'BNB' }

export interface CompanionHooks {
  input(i: InputKind): void
  holdStart(): void
  holdEnd(): void
  unlock(word: string): Promise<string | null>
  /** POST to the server; null on success, else the error message. */
  api(path: string, body?: unknown): Promise<string | null>
  /** Hide on-screen controls when real glasses (or the simulator) provide input. */
  hasGlasses: boolean
}

const STEPS: { key: Exclude<ChainStep, 'idle' | 'rejected'>; label: string; hint: string }[] = [
  { key: 'hear', label: 'Hear', hint: 'Push-to-talk audio' },
  { key: 'parse', label: 'Parse', hint: 'Local Whisper and grammar' },
  { key: 'confirm', label: 'Confirm', hint: 'One tap on the glasses' },
  { key: 'filled', label: 'Filled', hint: 'Exchange testnet' },
]

/** The Sidecar mark from the story page: G2 frames with the display lit. */
const MARK = `<svg class="mark" viewBox="0 0 34 16" aria-hidden="true"><path d="M2 5.2C2 2.6 4.3 1.5 8 1.5s6 1.1 6 3.7c0 4.6-2.4 8.3-6 8.3S2 9.8 2 5.2Zm18 0c0-2.6 2.3-3.7 6-3.7s6 1.1 6 3.7c0 4.6-2.4 8.3-6 8.3s-6-3.7-6-8.3Z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M14 4.6c1.8-1.1 4.2-1.1 6 0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M1.2 3.6H0M34 3.6h-1.2" stroke="currentColor" stroke-width="2.2"/><rect class="mark__lit" x="5" y="5" width="5" height="1.8" rx=".9"/></svg>`

/** Coin marks for the holdings list (files in public/icons). */
const COIN_ICONS: Record<string, string> = { BTC: '/icons/bitcoin.svg', ETH: '/icons/ethereum.svg', SOL: '/icons/solana.svg' }
const coinBadge = (c: string) => {
  const badge = document.createElement('span')
  badge.className = 'coin'
  const src = COIN_ICONS[c]
  if (src) {
    const img = document.createElement('img')
    img.src = src
    img.alt = ''
    img.width = 22
    img.height = 22
    badge.append(img)
    badge.classList.add('coin--icon')
  } else badge.textContent = c
  badge.title = c
  return badge
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

const pad = (n: number) => String(n).padStart(2, '0')
/** Binance-style timestamp, short: 11-27 14:02:05. */
const stamp = (t: number) => { const d = new Date(t); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` }
const emptyRow = (cols: number, text: string) => {
  const tr = el('tr', 'empty')
  const td = el('td', undefined, text)
  td.colSpan = cols
  tr.append(td)
  return tr
}
/** Reads an order line from the log ("SELL 1 SOL AT 70.00", "BUY 0.15 ETH", "STOP ETH 3,150.0", "CANCEL SOL order 7"). */
function parseLog(text: string): { pair?: string; type: string; side?: 'Buy' | 'Sell'; price?: string; qty?: string; status: string } {
  let m = /^(BUY|SELL) ([\d.]+) (\w+)(?: AT ([\d,.]+))?/.exec(text)
  if (m) return { pair: `${m[3]}/USDT`, type: m[4] ? 'Limit' : 'Market', side: m[1] === 'BUY' ? 'Buy' : 'Sell', price: m[4], qty: m[2], status: m[4] ? 'Placed' : 'Filled' }
  if ((m = /^STOP (\w+) ([\d,.]+)/.exec(text))) return { pair: `${m[1]}/USDT`, type: 'Stop loss', price: m[2], status: 'Set' }
  if ((m = /^CANCEL (\w+) order/.exec(text))) return { pair: `${m[1]}/USDT`, type: 'Cancel', status: 'Cancelled' }
  return { type: 'Note', status: 'Done' }
}

export function mountCompanion(root: HTMLElement, hooks: CompanionHooks) {
  root.innerHTML = `
    <header class="mast">
      <div class="mast__bar">
        <a class="mast__name" href="/story.html" title="About Sidecar">${MARK}Sidecar<span class="mast__desk">Desk</span></a>
        <span class="status">
          <span class="badge" data-mode>testnet</span>
          <span class="live" data-live>Connecting</span>
          <a class="mast__link" href="/story.html">The story</a>
        </span>
      </div>
    </header>
    <main class="grid">
      <section class="deck" aria-label="Glasses">
        <div class="deck__top">
          <span class="kicker kicker--night">What the lenses show</span>
          <div class="view-switch" role="group" aria-label="View">
            <button type="button" aria-pressed="true" data-view="lens">Lens</button>
            <button type="button" aria-pressed="false" data-view="pov">Through the glasses</button>
            <span class="wear-pick">
              <button type="button" class="wear" data-wear aria-haspopup="menu" aria-expanded="false" title="Full screen, as if you were wearing G2">Wear ⤢</button>
              <span class="wear-menu" role="menu" aria-label="Where are you wearing them?" hidden>
                ${(Object.keys(SCENES) as Scene[]).map(k => `<button type="button" role="menuitemradio" aria-checked="false" data-scene="${k}">${SCENES[k].label}</button>`).join('')}
              </span>
            </span>
          </div>
        </div>
        <div data-lens-slot></div>
        <ol class="chain" data-chain aria-label="Order progress"></ol>
        <div class="controls" data-controls hidden>
          <button type="button" data-in="up">Swipe up</button>
          <button type="button" data-in="down">Swipe down</button>
          <button type="button" data-in="tap">Tap</button>
          <button type="button" data-in="double">Double tap</button>
          <button type="button" class="talk" data-talk>Hold to talk</button>
        </div>
        <p class="keys" data-keys hidden>Keyboard: <kbd>Enter</kbd> tap, <kbd>↑</kbd> <kbd>↓</kbd> swipe, <kbd>Backspace</kbd> double tap, hold <kbd>Space</kbd> to talk.</p>
      </section>
      <div class="side">
        <section class="panel" data-pos-panel>
          <div class="bnb-bar" data-bnb hidden>
            <img src="/icons/binance.svg" alt="" width="20" height="20"><b>Binance</b><span class="bnb-chip">Spot</span><span class="bnb-chip bnb-chip--test">Testnet</span>
            <a href="https://testnet.binance.vision/" target="_blank" rel="noopener">Open testnet ↗</a>
          </div>
          <div class="tabs" role="tablist" aria-label="Account">
            <button type="button" role="tab" aria-selected="true" data-tab="spot" data-spot-tab>Spot</button>
            <button type="button" role="tab" aria-selected="false" data-tab="orders">Orders <span class="tabs__n num" data-open-n></span></button>
          </div>
          <div class="tab-pane" data-pane="spot">
            <header class="panel__head"><h2 data-pos-title>Holdings</h2><span class="panel__total num" data-total></span></header>
            <div class="tbl-wrap"><table class="tbl tbl--spot">
              <thead><tr><th>Asset</th><th class="r">Amount</th><th class="r">Available</th><th class="r">Value</th></tr></thead>
              <tbody data-positions></tbody>
            </table></div>
          </div>
          <div class="tab-pane" data-pane="orders" hidden>
            <div class="subtabs" role="tablist" aria-label="Orders">
              <button type="button" role="tab" aria-selected="true" data-sub="open">Open Orders</button>
              <button type="button" role="tab" aria-selected="false" data-sub="history">Order History</button>
            </div>
            <div class="tbl-wrap" data-subpane="open"><table class="tbl">
              <thead><tr><th>Date</th><th>Pair</th><th>Type</th><th>Side</th><th class="r">Price</th><th class="r">Amount</th><th class="r">Filled</th><th class="r">Total</th><th class="r">Action</th></tr></thead>
              <tbody data-open></tbody>
            </table></div>
            <div class="tbl-wrap" data-subpane="history" hidden><table class="tbl">
              <thead><tr><th>Date</th><th>Pair</th><th>Type</th><th>Side</th><th class="r">Price</th><th class="r">Amount</th><th>Status</th><th class="r">Order</th></tr></thead>
              <tbody data-log></tbody>
            </table></div>
            <p class="tbl-err" data-cancel-err hidden></p>
          </div>
        </section>
        <section class="panel panel--feature alerts">
          <header class="panel__head"><h2>Alerts</h2><span class="panel__meta" data-alerts-meta></span></header>
          <p class="panel__lede">A note on both lenses when a coin crosses your level. Nothing is bought or sold.</p>
          <form class="al-form" data-al-form novalidate>
            <div class="seg" role="radiogroup" aria-label="When">
              <label><input type="radio" name="al-dir" value="above" checked><span>Goes above</span></label>
              <label><input type="radio" name="al-dir" value="below"><span>Drops below</span></label>
              <label><input type="radio" name="al-dir" value="touch"><span>Touches</span></label>
            </div>
            <div class="al-row">
              <select class="field" data-al-coin aria-label="Coin"><option>BTC</option><option>ETH</option><option selected>SOL</option></select>
              <label class="field field--price"><span>$</span><input data-al-price type="number" inputmode="decimal" min="0" step="any" placeholder="Price" aria-label="Price"></label>
              <button type="submit" class="pbtn">Add alert <span aria-hidden="true">→</span></button>
            </div>
          </form>
          <p class="note al-msg" data-al-msg aria-live="polite"></p>
          <ul class="rows al-list" data-alerts></ul>
        </section>
        <section class="panel panel--feature">
          <header class="panel__head"><h2>Away rules</h2><span class="panel__meta" data-away></span></header>
          <p class="panel__lede">What Sidecar does while you are gone. Each rule asks once on the glasses, then acts.</p>
          <ul class="rows" data-rules></ul>
          <div data-rule-form></div>
        </section>
        <section class="panel panel--feature tilt">
          <header class="panel__head"><h2>Tilt</h2></header>
          <p class="panel__lede">Fast, loud speech and revenge-sized orders raise the score. At 70, new orders pause for ten minutes.</p>
          <div data-tilt></div>
        </section>
      </div>
    </main>`

  const $ = (sel: string) => root.querySelector(sel) as HTMLElement
  // Binance-style tabs: Spot | Orders, and Open Orders | Order History inside Orders.
  const tabs = (btnAttr: string, paneAttr: string) => root.querySelectorAll<HTMLButtonElement>(`[${btnAttr}]`).forEach(b =>
    b.addEventListener('click', () => {
      const key = b.getAttribute(btnAttr)
      root.querySelectorAll<HTMLButtonElement>(`[${btnAttr}]`).forEach(x => x.setAttribute('aria-selected', String(x === b)))
      root.querySelectorAll<HTMLElement>(`[${paneAttr}]`).forEach(p => (p.hidden = p.getAttribute(paneAttr) !== key))
    }))
  tabs('data-tab', 'data-pane')
  tabs('data-sub', 'data-subpane')

  // Alerts: a note on the lens when a coin crosses a level. Sidecar watches the price; no order is sent.
  const alForm = $('[data-al-form]') as HTMLFormElement
  const alPrice = $('[data-al-price]') as HTMLInputElement
  const alMsg = $('[data-al-msg]')
  alForm.addEventListener('submit', async e => {
    e.preventDefault()
    const price = Number(alPrice.value)
    if (!(price > 0)) { alMsg.textContent = 'Enter a price above 0.'; return }
    const btn = alForm.querySelector('button')!
    btn.disabled = true
    const err = await hooks.api('/alerts/add', { symbol: `${($('[data-al-coin]') as HTMLSelectElement).value}USDT`, dir: (alForm.querySelector('input[name=al-dir]:checked') as HTMLInputElement).value, price })
    btn.disabled = false
    alMsg.textContent = err ?? ''
    if (!err) alPrice.value = ''
  })
  const lens = createLens()
  const SCENE_KEY = 'sidecar.wear.scene'
  const saved = localStorage.getItem(SCENE_KEY) as Scene | null
  const pov = createG2View('What you see wearing the glasses', saved && saved in SCENES ? saved : 'train')
  const slot = $('[data-lens-slot]')
  slot.append(lens.frame)
  root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b =>
    b.addEventListener('click', () => {
      const wearing = b.dataset.view === 'pov'
      slot.replaceChildren(wearing ? pov.el : lens.frame)
      root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(x => x.setAttribute('aria-pressed', String(x === b)))
    }),
  )
  // Wear: the through-the-glasses view fills the window (and the screen, when the browser allows it).
  // Click = tap, scroll = swipe, Esc takes them off. Keyboard controls keep working underneath.
  const wearing = () => pov.el.classList.contains('wearing')
  const takeOff = () => {
    pov.el.classList.remove('wearing')
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
  }
  // Wear opens a short menu: pick where you are (café, street, train), then the view goes full screen there.
  const wearBtn = $('[data-wear]') as HTMLButtonElement
  const wearMenu = $('.wear-menu') as HTMLElement
  const sceneItems = [...wearMenu.querySelectorAll<HTMLButtonElement>('[data-scene]')]
  const markScene = () => sceneItems.forEach(b => b.setAttribute('aria-checked', String(b.dataset.scene === pov.scene())))
  const openMenu = (open: boolean) => {
    wearMenu.hidden = !open
    wearBtn.setAttribute('aria-expanded', String(open))
    if (open) { markScene(); (sceneItems.find(b => b.dataset.scene === pov.scene()) ?? sceneItems[0]).focus() }
  }
  wearBtn.addEventListener('click', e => {
    e.stopPropagation()
    openMenu(wearMenu.hidden)
  })
  sceneItems.forEach(b => b.addEventListener('click', e => {
    e.stopPropagation()
    const scene = b.dataset.scene as Scene
    pov.setScene(scene)
    localStorage.setItem(SCENE_KEY, scene)
    openMenu(false)
    root.querySelector<HTMLButtonElement>('[data-view="pov"]')!.click()
    pov.el.classList.add('wearing')
    void document.documentElement.requestFullscreen?.().catch(() => {})
  }))
  wearMenu.addEventListener('keydown', e => {
    const i = sceneItems.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      sceneItems[(i + (e.key === 'ArrowDown' ? 1 : sceneItems.length - 1)) % sceneItems.length].focus()
    } else if (e.key === 'Escape') { e.stopPropagation(); openMenu(false); wearBtn.focus() }
  })
  document.addEventListener('click', e => { if (!wearMenu.hidden && !wearMenu.contains(e.target as Node)) openMenu(false) })
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) pov.el.classList.remove('wearing')
  })
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && wearing()) takeOff()
  })
  pov.el.addEventListener('click', () => {
    if (wearing()) hooks.input('tap')
  })
  let wheelAt = 0
  pov.el.addEventListener('wheel', e => {
    if (!wearing() || Date.now() - wheelAt < 350) return
    wheelAt = Date.now()
    hooks.input(e.deltaY > 0 ? 'down' : 'up')
  }, { passive: true })
  const chain = $('[data-chain]')

  STEPS.forEach((s, i) => {
    const li = el('li', 'node')
    li.dataset.step = s.key
    li.style.setProperty('--i', String(i))
    li.append(el('span', 'node-label', s.label), el('span', 'node-hint', s.hint))
    chain.append(li)
  })

  if (!hooks.hasGlasses) {
    $('[data-controls]').hidden = false
    $('[data-keys]').hidden = false
    root.querySelectorAll<HTMLButtonElement>('[data-in]').forEach(b => b.addEventListener('click', () => hooks.input(b.dataset.in as InputKind)))
    const talk = $('[data-talk]')
    const end = () => {
      if (!talk.classList.contains('on')) return
      talk.classList.remove('on')
      hooks.holdEnd()
    }
    talk.addEventListener('pointerdown', e => {
      e.preventDefault()
      talk.classList.add('on')
      hooks.holdStart()
    })
    talk.addEventListener('pointerup', end)
    talk.addEventListener('pointerleave', end)
  }

  let lastChain: ChainStep = 'idle'
  const setChain = (c: ChainStep) => {
    if (c === lastChain) return
    lastChain = c
    const reached = c === 'rejected' ? 2 : STEPS.findIndex(s => s.key === c)
    chain.dataset.state = c
    chain.querySelectorAll<HTMLElement>('.node').forEach((n, i) => {
      n.classList.toggle('lit', i <= reached && c !== 'idle')
      n.classList.toggle('bad', c === 'rejected' && i === 2)
    })
  }

  // Tilt: the readout updates on every server push; the unlock form is built once so typing survives the updates.
  const tiltBox = $('[data-tilt]')
  const tiltView = el('div')
  const unlockForm = el('form', 'unlock')
  const unlockInput = el('input') as HTMLInputElement
  unlockInput.placeholder = 'Type unlock'
  unlockInput.setAttribute('aria-label', 'Type unlock to lift the lock early')
  unlockInput.autocomplete = 'off'
  unlockInput.spellcheck = false
  const unlockBtn = el('button', undefined, 'Lift lock') as HTMLButtonElement
  unlockBtn.type = 'submit'
  const unlockMsg = el('p', 'note')
  unlockMsg.setAttribute('aria-live', 'polite')
  unlockForm.append(unlockInput, unlockBtn, unlockMsg)
  unlockForm.hidden = true
  unlockForm.addEventListener('submit', async e => {
    e.preventDefault()
    unlockBtn.disabled = true
    const err = await hooks.unlock(unlockInput.value).catch(() => 'Could not reach the server')
    unlockBtn.disabled = false
    unlockMsg.textContent = err ?? 'Lock lifted.'
    if (!err) unlockInput.value = ''
  })
  tiltBox.append(tiltView, unlockForm)

  // Away rules form: built once (typing survives server pushes). Sends the rules to the lens as the review card;
  // one tap on the glasses arms them, exactly like saying "away 1 hour, close ETH below 3,100".
  type Kind = 'close_below' | 'close_above' | 'reduce_at' | 'alert_at'
  let spot = false
  let prices: Record<string, number> = {}
  const kinds = (): [Kind, string][] => [
    ['close_below', spot ? 'Sell all below' : 'Close below'],
    ['close_above', spot ? 'Sell all above' : 'Close above'],
    ['reduce_at', spot ? 'Sell half at' : 'Take half at'],
    ['alert_at', 'Alert at'],
  ]
  const coins = ['BTC', 'ETH', 'SOL']
  const ruleForm = el('form', 'rule-form')
  ruleForm.noValidate = true
  const ruleRows = el('div', 'rule-rows')
  const mins = el('select', 'rf-mins') as HTMLSelectElement
  mins.setAttribute('aria-label', 'How long you will be away')
  for (const [v, t] of [[30, '30 min'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [480, '8 hours']] as const) {
    const o = el('option', undefined, t) as HTMLOptionElement
    o.value = String(v)
    if (v === 60) o.selected = true
    mins.append(o)
  }
  const addBtn = el('button', 'rf-add', '+ Add rule') as HTMLButtonElement
  addBtn.type = 'button'
  const sendBtn = el('button', 'rf-send', 'Send to glasses') as HTMLButtonElement
  sendBtn.type = 'submit'
  const ruleMsg = el('p', 'note rf-msg')
  ruleMsg.setAttribute('aria-live', 'polite')
  const awayLine = el('label', 'rf-away')
  awayLine.append(el('span', undefined, 'Away for'), mins)
  const actions = el('div', 'rf-actions')
  actions.append(addBtn, sendBtn)
  ruleForm.append(awayLine, ruleRows, actions, ruleMsg)

  const backBtn = el('button', 'rf-back', 'I’m back · disarm') as HTMLButtonElement
  backBtn.type = 'button'
  backBtn.hidden = true
  backBtn.addEventListener('click', async () => {
    backBtn.disabled = true
    ruleMsg.textContent = (await hooks.api('/rules/disarm')) ?? ''
    backBtn.disabled = false
  })

  const fillPrice = (row: HTMLElement) => {
    const c = (row.querySelector('.rf-coin') as HTMLSelectElement).value
    const p = prices[`${c}USDT`]
    const input = row.querySelector('.rf-price') as HTMLInputElement
    input.placeholder = p ? fmtPrice(p) : 'price'
  }
  const addRow = (coinDefault = 'ETH', kindDefault: Kind = 'close_below') => {
    if (ruleRows.children.length >= 4) return
    const row = el('div', 'rf-row')
    const coinSel = el('select', 'rf-coin') as HTMLSelectElement
    coinSel.setAttribute('aria-label', 'Coin')
    coins.forEach(c => {
      const o = el('option', undefined, c) as HTMLOptionElement
      o.value = c
      if (c === coinDefault) o.selected = true
      coinSel.append(o)
    })
    const kindSel = el('select', 'rf-kind') as HTMLSelectElement
    kindSel.setAttribute('aria-label', 'What to do')
    kinds().forEach(([k, t]) => {
      const o = el('option', undefined, t) as HTMLOptionElement
      o.value = k
      if (k === kindDefault) o.selected = true
      kindSel.append(o)
    })
    const price = el('input', 'rf-price num') as HTMLInputElement
    price.type = 'text'
    price.inputMode = 'decimal'
    price.autocomplete = 'off'
    price.setAttribute('aria-label', 'Price in USDT')
    const del = el('button', 'rf-del', '×') as HTMLButtonElement
    del.type = 'button'
    del.setAttribute('aria-label', 'Remove this rule')
    del.addEventListener('click', () => {
      row.remove()
      addBtn.disabled = false
      if (!ruleRows.children.length) addRow()
    })
    coinSel.addEventListener('change', () => fillPrice(row))
    row.append(coinSel, kindSel, price, del)
    ruleRows.append(row)
    fillPrice(row)
    addBtn.disabled = ruleRows.children.length >= 4
  }
  addBtn.addEventListener('click', () => addRow('SOL', 'reduce_at'))
  addRow()

  ruleForm.addEventListener('submit', async e => {
    e.preventDefault()
    ruleMsg.classList.remove('bad')
    const rules: unknown[] = []
    for (const row of ruleRows.querySelectorAll<HTMLElement>('.rf-row')) {
      const c = (row.querySelector('.rf-coin') as HTMLSelectElement).value
      const kind = (row.querySelector('.rf-kind') as HTMLSelectElement).value as Kind
      const input = row.querySelector('.rf-price') as HTMLInputElement
      const price = Number(input.value.replace(/[,\s]/g, ''))
      if (!(price > 0)) {
        ruleMsg.textContent = `Enter a price for ${c}.`
        ruleMsg.classList.add('bad')
        input.focus()
        return
      }
      const symbol = `${c}USDT`
      rules.push(kind === 'reduce_at' ? { kind, symbol, price, fraction: 0.5 } : { kind, symbol, price })
    }
    sendBtn.disabled = true
    const err = await hooks.api('/rules/review', { minutes: Number(mins.value), rules })
    sendBtn.disabled = false
    ruleMsg.textContent = err ?? 'On the lens now: tap the glasses (or Tap) to arm.'
    ruleMsg.classList.toggle('bad', !!err)
  })
  $('[data-rule-form]').append(ruleForm, backBtn)

  const renderTilt = (t: MirrorData['tilt'], now: number) => {
    const locked = !!t.lockedUntil && t.lockedUntil > now
    const head = el('div', 'tilt-head')
    head.append(el('span', 'score', String(t.score)), el('span', 'tilt-state', locked ? `Locked, ${Math.ceil((t.lockedUntil! - now) / 60_000)} min left` : t.score >= 40 ? 'Heating up' : 'Calm'))
    // Meter: where the score sits, with the lock line at 70.
    const meter = el('div', `meter${locked ? ' meter--locked' : t.score >= 40 ? ' meter--warm' : ''}`)
    meter.setAttribute('role', 'meter')
    meter.setAttribute('aria-valuemin', '0')
    meter.setAttribute('aria-valuemax', '100')
    meter.setAttribute('aria-valuenow', String(t.score))
    meter.setAttribute('aria-label', 'Tilt score')
    meter.style.setProperty('--v', String(Math.min(100, Math.max(0, t.score)) / 100))
    meter.append(el('span', 'meter__fill'), el('span', 'meter__limit'))
    const scale = el('div', 'meter__scale')
    scale.append(el('span', undefined, 'Calm'), el('span', undefined, 'Heating up'), el('span', undefined, 'Lock 70'))
    tiltView.replaceChildren(head, meter, scale, ...(locked ? [el('p', 'note', 'New positions are paused. Reducing and closing still work. Type “unlock” to lift it early.')] : []))
    if (locked && unlockForm.hidden) unlockMsg.textContent = ''
    unlockForm.hidden = !locked
  }

  return {
    setLive(up: boolean) {
      const live = $('[data-live]')
      live.textContent = up ? 'Live' : 'Reconnecting'
      live.classList.toggle('up', up)
    },
    onScreen(s: ScreenModel) {
      if (s.layout === 'exit') return
      lens.show(s)
      pov.show(s)
    },
    onMirror(d: MirrorData) {
      pov.mirror(d)
      const now = Date.now()
      setChain(d.chain)

      $('[data-mode]').textContent = d.venue ?? d.mode
      // On Binance the panel reads like its Spot wallet: dark card, the mark, coin and amount columns.
      const binance = !!d.spot
      $('[data-pos-panel]').classList.toggle('panel--binance', binance)
      document.querySelectorAll<HTMLElement>('[data-bnb]').forEach(x => (x.hidden = !binance))
      $('[data-pos-title]').textContent = binance ? 'Est. total value' : 'Positions'
      const total = d.positions.reduce((sum, p) => sum + (d.spot ? p.size * p.markPrice : p.unrealisedPnl), 0)
      $('[data-total]').textContent = d.positions.length ? (d.spot ? `$${fmtPrice(total)}` : fmtUsd(total)) : ''
      root.querySelector('[data-spot-tab]')!.textContent = binance ? 'Spot' : 'Positions'
      const pos = $('[data-positions]')
      pos.replaceChildren(...(d.positions.length
        ? d.positions.map(p => {
            const c = coin(p.symbol)
            const tr = el('tr')
            const asset = el('td', 'asset')
            const name = el('span', 'asset__name')
            name.append(el('b', undefined, c), el('small', undefined, d.spot ? (COIN_NAMES[c] ?? c) : `${p.side === 'Buy' ? 'Long' : 'Short'} · entry ${fmtPrice(p.avgPrice)}`))
            asset.append(coinBadge(c), name)
            const amount = p.size + (p.locked ?? 0)
            const value = d.spot
              ? `≈ $${fmtPrice(amount * p.markPrice)}`
              : fmtUsd(p.unrealisedPnl)
            const v = el('td', `r num${!d.spot ? (p.unrealisedPnl < 0 ? ' neg' : ' pos') : ''}`, value)
            tr.append(asset, el('td', 'r num', fmtQty(amount)), el('td', 'r num', fmtQty(p.size)), v)
            return tr
          })
        : [emptyRow(4, d.spot ? 'No coins on the watched pairs.' : 'No open positions.')]))

      const open = d.openOrders ?? []
      $('[data-open-n]').textContent = open.length ? String(open.length) : ''
      $('[data-open]').replaceChildren(...(open.length
        ? open.map(o => {
            const tr = el('tr')
            const cancel = el('button', 'tbl-act', 'Cancel')
            cancel.type = 'button'
            cancel.addEventListener('click', async () => {
              cancel.disabled = true
              cancel.textContent = 'Cancelling'
              const err = await hooks.api('/orders/cancel', { symbol: o.symbol, id: o.id })
              const box = $('[data-cancel-err]')
              box.hidden = !err
              box.textContent = err ? `Not cancelled: ${err}` : ''
              if (err) { cancel.disabled = false; cancel.textContent = 'Cancel' }
            })
            const act = el('td', 'r')
            act.append(cancel)
            tr.append(
              el('td', 'num muted', stamp(o.createdAt)),
              el('td', undefined, `${coin(o.symbol)}/USDT`),
              el('td', undefined, o.type),
              el('td', o.side === 'Buy' ? 'buy' : 'sell', o.side),
              el('td', 'r num', fmtPrice(o.price)),
              el('td', 'r num', fmtQty(o.qty)),
              el('td', 'r num', `${o.qty ? ((o.filled / o.qty) * 100).toFixed(2) : '0.00'}%`),
              el('td', 'r num', `${fmtPrice(o.price * o.qty)} USDT`),
              act,
            )
            return tr
          })
        : [emptyRow(9, 'No open orders. Say “sell 1 SOL at 70” to place a limit.')]))

      // Keep the rule form in step with the account: labels for spot, live prices as placeholders.
      if (!!d.spot !== spot) {
        spot = !!d.spot
        ruleRows.querySelectorAll<HTMLSelectElement>('.rf-kind').forEach(sel =>
          kinds().forEach(([k, t], i) => { if (sel.options[i]?.value === k) sel.options[i].textContent = t }))
      }
      prices = Object.fromEntries(d.positions.map(p => [p.symbol, p.markPrice]))
      ruleRows.querySelectorAll<HTMLElement>('.rf-row').forEach(fillPrice)
      const active = d.rules.filter(r => !r.firedAt && r.expiresAt > now)
      const away = active.length > 0
      ruleForm.hidden = away
      backBtn.hidden = !d.rules.length
      const until = Math.max(0, ...active.map(r => r.expiresAt))
      $('[data-away]').textContent = away ? `Away · ${Math.max(1, Math.ceil((until - now) / 60_000))} min left` : ''
      const rules = $('[data-rules]')
      rules.replaceChildren(...(d.rules.length
        ? d.rules.map(r => {
            const li = el('li')
            li.append(el('span', undefined, ruleText(r.spec)), el('span', `tag${r.firedAt ? ' fired' : ''}`, ruleStatus(r, now)))
            return li
          })
        : [el('li', 'empty', 'None armed. Set them here, or hold to talk and say “away 1 hour, close ETH below 3,100”.')]))

      const al = d.alerts ?? []
      const waiting = al.filter(a => !a.firedAt).length
      $('[data-alerts-meta]').textContent = waiting ? `${waiting} watching` : ''
      $('[data-alerts]').replaceChildren(...(al.length
        ? al.map(a => {
            const li = el('li', a.firedAt ? 'fired' : undefined)
            const what = el('span', 'al-what')
            what.append(coinBadge(coin(a.symbol)), el('span', undefined, `${coin(a.symbol)} ${a.dir === 'above' ? 'goes above' : a.dir === 'below' ? 'drops below' : 'touches'} ${fmtPrice(a.price)}`))
            const tag = el('span', `tag${a.firedAt ? ' fired' : ''}`, a.firedAt ? `Fired ${stamp(a.firedAt).slice(6, 11)} at ${fmtPrice(a.firedPrice ?? a.price)}` : 'Watching')
            const rm = el('button', 'al-rm', '×')
            rm.type = 'button'
            rm.title = 'Remove alert'
            rm.setAttribute('aria-label', 'Remove alert')
            rm.addEventListener('click', async () => {
              rm.disabled = true
              const err = await hooks.api('/alerts/remove', { id: a.id })
              if (err) { rm.disabled = false; alMsg.textContent = err }
            })
            li.append(what, tag, rm)
            return li
          })
        : [el('li', 'empty', 'No alerts. Add one here, or hold to talk and say “alert me when SOL goes above 80”.')]))

      renderTilt(d.tilt, now)

      const log = $('[data-log]')
      log.replaceChildren(...(d.log.length
        ? d.log.slice(0, 20).map(e => {
            const [what, why] = e.text.split(/ failed: /)
            const h = parseLog(what)
            const tr = el('tr', e.ok ? undefined : 'failed')
            const status = el('td', `status ${e.ok ? '' : 'neg'}`, !e.ok ? 'Failed' : h.status)
            if (why) status.title = why
            if (!h.pair) {
              const note = el('td', undefined, what)
              note.colSpan = 5
              tr.append(el('td', 'num muted', stamp(e.at)), note, el('td', 'muted', '–'), status, el('td', 'r num muted', e.orderId ? e.orderId.slice(0, 8) : '–'))
              return tr
            }
            tr.append(
              el('td', 'num muted', stamp(e.at)),
              el('td', undefined, h.pair),
              el('td', undefined, h.type),
              el('td', h.side === 'Buy' ? 'buy' : h.side === 'Sell' ? 'sell' : 'muted', h.side ?? '–'),
              el('td', 'r num', h.price ?? 'Market'),
              el('td', 'r num', h.qty ?? '–'),
              status,
              el('td', 'r num muted', e.orderId ? e.orderId.slice(0, 8) : '–'),
            )
            return tr
          })
        : [emptyRow(8, 'Orders and rule hits show up here.')]))
    },
  }
}
