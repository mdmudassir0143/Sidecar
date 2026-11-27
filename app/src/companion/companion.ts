import { coin, fmtQty, fmtUsd, type ChainStep, type InputKind, type MirrorData, type ScreenModel } from '@sidecar/shared'
import { createLens } from './mirror'
import { createPov } from '../pov/pov'
import { clock, ruleStatus, ruleText } from './format'

export interface CompanionHooks {
  input(i: InputKind): void
  holdStart(): void
  holdEnd(): void
  unlock(word: string): Promise<string | null>
  /** Hide on-screen controls when real glasses (or the simulator) provide input. */
  hasGlasses: boolean
}

const STEPS: { key: Exclude<ChainStep, 'idle' | 'rejected'>; label: string; hint: string }[] = [
  { key: 'hear', label: 'Hear', hint: 'Push-to-talk audio' },
  { key: 'parse', label: 'Parse', hint: 'Local Whisper and grammar' },
  { key: 'confirm', label: 'Confirm', hint: 'One tap on the glasses' },
  { key: 'filled', label: 'Filled', hint: 'Bybit testnet' },
]

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text !== undefined) e.textContent = text
  return e
}

export function mountCompanion(root: HTMLElement, hooks: CompanionHooks) {
  root.innerHTML = `
    <header class="top">
      <span class="mark">Sidecar</span>
      <span class="status">
        <span class="badge" data-mode>testnet</span>
        <span class="live" data-live>Connecting</span>
      </span>
    </header>
    <main class="grid">
      <section class="deck" aria-label="Glasses">
        <div class="view-switch" role="group" aria-label="View">
          <button type="button" aria-pressed="true" data-view="lens">Lens</button>
          <button type="button" aria-pressed="false" data-view="pov">Through the glasses</button>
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
        <section><h2>Positions</h2><ul class="rows" data-positions></ul></section>
        <section><h2>Away rules</h2><ul class="rows" data-rules></ul></section>
        <section class="tilt"><h2>Tilt</h2><div data-tilt></div></section>
        <section><h2>Activity</h2><ol class="rows log" data-log></ol></section>
      </div>
    </main>`

  const $ = (sel: string) => root.querySelector(sel) as HTMLElement
  const lens = createLens()
  const pov = createPov()
  pov.el.classList.add('close')
  const slot = $('[data-lens-slot]')
  slot.append(lens.frame)
  root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b =>
    b.addEventListener('click', () => {
      const wearing = b.dataset.view === 'pov'
      slot.replaceChildren(wearing ? pov.el : lens.frame)
      root.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(x => x.setAttribute('aria-pressed', String(x === b)))
    }),
  )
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

  const renderTilt = (t: MirrorData['tilt'], now: number) => {
    const box = $('[data-tilt]')
    box.replaceChildren()
    const locked = t.lockedUntil && t.lockedUntil > now
    const head = el('div', 'tilt-head')
    head.append(el('span', 'score', String(t.score)), el('span', 'tilt-state', locked ? `Locked, ${Math.ceil((t.lockedUntil! - now) / 60_000)} min left` : t.score >= 40 ? 'Heating up' : 'Calm'))
    box.append(head)
    const pts = t.history.length > 1 ? t.history : [0, 0]
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 100 24')
    svg.setAttribute('preserveAspectRatio', 'none')
    svg.setAttribute('class', 'spark')
    svg.setAttribute('aria-hidden', 'true')
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline')
    line.setAttribute('points', pts.map((v, i) => `${(i / (pts.length - 1)) * 100},${24 - (v / 100) * 22 - 1}`).join(' '))
    const limit = document.createElementNS('http://www.w3.org/2000/svg', 'line')
    Object.entries({ x1: '0', x2: '100', y1: String(24 - 0.7 * 22 - 1), y2: String(24 - 0.7 * 22 - 1), class: 'limit' }).forEach(([k, v]) => limit.setAttribute(k, v))
    svg.append(limit, line)
    box.append(svg)
    box.append(el('p', 'note', locked ? 'New positions are paused. Reducing and closing still work.' : 'Locks new positions for 10 minutes at 70.'))
    if (locked) {
      const form = el('form', 'unlock')
      const input = el('input') as HTMLInputElement
      input.placeholder = 'Type unlock'
      input.setAttribute('aria-label', 'Type unlock to lift the lock early')
      input.autocomplete = 'off'
      const btn = el('button', undefined, 'Lift lock') as HTMLButtonElement
      btn.type = 'submit'
      const msg = el('p', 'note')
      form.append(input, btn, msg)
      form.addEventListener('submit', async e => {
        e.preventDefault()
        msg.textContent = (await hooks.unlock(input.value)) ?? ''
      })
      box.append(form)
    }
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
      const now = Date.now()
      $('[data-mode]').textContent = d.mode
      setChain(d.chain)

      const pos = $('[data-positions]')
      pos.replaceChildren(...(d.positions.length
        ? d.positions.map(p => {
            const li = el('li')
            li.append(el('span', undefined, `${coin(p.symbol)} ${p.side === 'Buy' ? 'long' : 'short'} ${fmtQty(p.size)}`), el('span', 'num', fmtUsd(p.unrealisedPnl)))
            return li
          })
        : [el('li', 'empty', 'No open positions.')]))

      const rules = $('[data-rules]')
      rules.replaceChildren(...(d.rules.length
        ? d.rules.map(r => {
            const li = el('li')
            li.append(el('span', undefined, ruleText(r.spec)), el('span', `tag${r.firedAt ? ' fired' : ''}`, ruleStatus(r, now)))
            return li
          })
        : [el('li', 'empty', 'None armed. Hold to talk and say “away 1 hour, close ETH below 3,100”.')]))

      renderTilt(d.tilt, now)

      const log = $('[data-log]')
      log.replaceChildren(...(d.log.length
        ? d.log.slice(0, 12).map(e => {
            const li = el('li', e.ok ? undefined : 'failed')
            li.append(el('time', 'num', clock(e.at)), el('span', undefined, e.text))
            if (e.orderId) li.append(el('span', 'id', e.orderId.slice(0, 8)))
            return li
          })
        : [el('li', 'empty', 'Orders and rule hits show up here.')]))
    },
  }
}
