import { renderScreen } from '@sidecar/shared'
import { createLens } from '../companion/mirror'
import { createPov } from '../pov/pov'
import { hero, steps, type Frame } from './fixtures'
import './story.css'

// Filled in for the submission (README has the same links). Empty links are not shown.
const REPO_URL = ''
const VIDEO_URL = ''

const root = document.getElementById('story')!
const screen = (f: Frame) => renderScreen(f.view, f.ctx)

const link = (href: string, text: string) => (href ? `<a href="${href}">${text}</a>` : '')

root.innerHTML = `
  <section class="wear" data-wear aria-label="Wearing Sidecar">
    <div class="wear-stage">
      <div class="wear-pov" data-pov></div>
      <div class="wear-tint"></div>
      <div class="wear-title">
        <p class="wordmark">Sidecar</p>
        <h1>Your trading desk, when you leave it.</h1>
        <p class="lede">A hands-free trading desk for Even G2 glasses. Tell it what to do before you step away. While you're out, every decision is one glance and one tap.</p>
        <p class="fine">Built for the Heads Up hackathon. Exchanges and Stocks track. Bybit testnet only.</p>
      </div>
      <p class="cue" data-cue>Scroll to take the glasses off</p>
    </div>
  </section>

  <section class="story" aria-label="How a trade happens while you're away">
    <ol class="steps">
      ${steps
        .map(
          (s, i) => `
        <li class="step" data-i="${i}">
          <span class="n">${i + 1}</span>
          <h2>${s.title}</h2>
          ${s.said ? `<p class="said">“${s.said}”</p>` : ''}
          <p>${s.body}</p>
          <div class="step-lens" data-step-lens="${i}"></div>
        </li>`,
        )
        .join('')}
    </ol>
    <div class="pin" aria-hidden="true">
      <div class="pin-inner">
        <div data-pin-lens></div>
        <p class="pin-caption" data-caption>${steps[0].title}</p>
      </div>
    </div>
  </section>

  <section class="how" id="how">
    <h2>How it's built</h2>
    <ol class="flow">
      <li><strong>Even G2 and R1 ring</strong><span>One card on the lens. Tap, swipe, hold to talk.</span></li>
      <li><strong>Sidecar server, on your Mac</strong><span>Whisper and Llama run locally. Rules run here, all day.</span></li>
      <li><strong>Bybit testnet</strong><span>Real orders, test money. Keys never leave the server.</span></li>
      <li><strong>Telegram</strong><span>The same yes or no when the glasses app is closed.</span></li>
    </ol>
    <ul class="facts">
      <li>Nothing is sent without a tap, except a rule you armed yourself.</li>
      <li>Every order waits 3 seconds so a mis-tap can be cancelled.</li>
      <li>The local model only drafts orders. A draft still needs your tap.</li>
    </ul>
  </section>

  <footer class="foot">
    <span>Testnet only. No keys in the app.</span>
    <span class="links">${link(REPO_URL, 'Source code')}${link(VIDEO_URL, 'Demo video')}<a href="/">Open the desk</a></span>
  </footer>`

// Opening: you're wearing the glasses. The display cycles through a rule firing; scrolling takes the glasses off.
const pov = createPov('Wearing the glasses: the display floats over the street')
root.querySelector('[data-pov]')!.append(pov.el)
const reel = [hero, steps[1].frame, steps[2].frame]
let shot = 0
pov.show(screen(reel[0]))
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
if (!still) setInterval(() => pov.show(screen(reel[(shot = (shot + 1) % reel.length)])), 2600)

const wear = root.querySelector<HTMLElement>('[data-wear]')!
const onScroll = () => {
  const r = wear.getBoundingClientRect()
  const p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)))
  wear.style.setProperty('--p', p.toFixed(3))
}
addEventListener('scroll', () => requestAnimationFrame(onScroll), { passive: true })
onScroll()
requestAnimationFrame(() => wear.classList.add('on'))

// Mobile and reduced motion: each step carries its own lens.
root.querySelectorAll<HTMLElement>('[data-step-lens]').forEach(el => {
  const l = createLens(`Lens: ${steps[Number(el.dataset.stepLens)].title}`)
  el.append(l.frame)
  l.show(screen(steps[Number(el.dataset.stepLens)].frame))
})

// Desktop: one pinned lens that follows the step in the middle of the screen.
const pin = createLens()
root.querySelector('[data-pin-lens]')!.append(pin.frame)
const caption = root.querySelector<HTMLElement>('[data-caption]')!
const items = [...root.querySelectorAll<HTMLElement>('.step')]
const activate = (i: number) => {
  items.forEach((el, j) => el.classList.toggle('on', j === i))
  pin.show(screen(steps[i].frame))
  caption.textContent = `${i + 1} of ${steps.length}: ${steps[i].title}`
}
activate(0)
const io = new IntersectionObserver(
  entries => entries.filter(e => e.isIntersecting).forEach(e => activate(Number((e.target as HTMLElement).dataset.i))),
  { rootMargin: '-45% 0px -45% 0px' },
)
items.forEach(el => io.observe(el))
