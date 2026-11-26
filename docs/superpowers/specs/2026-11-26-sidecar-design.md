# Sidecar — design

*Your trading desk, when you leave it.* A hands-free trading desk for Even Realities G2 smart glasses, acting on Bybit testnet.

- Hackathon: **Heads Up: Even Realities Hackathon** (DoraHacks, TVM Ventures × Daos Hub)
- Main track: **03 · Exchanges & Stocks** (Bybit is a listed app). Also eligible for **Best Telegram integration** (open to all tracks).
- Submission deadline: **Nov 29, 23:59 Dubai (GMT+4)** = Nov 30, 01:29 IST. Demo Day Dec 3 (remote allowed).
- Date of this doc: 2026-11-26.

---

## 1. Intent and why

**Who:** active crypto derivatives traders (and prop-firm traders) who hold open positions while away from their desk: commuting, gym, meetings, school run.

**The moment:** a position wicks toward the stop or liquidation while you can't look at a screen. Pulling out a phone in a meeting is rude and slow; prop-firm traders lose funded accounts to one panicked or rule-breaking click.

**What Sidecar does:** before you leave the desk you tell your glasses what to do ("away 1 hour, close ETH below 3,100"). While you're away, the glasses show one thing at a time, and every action is a short phrase plus one tap on the temple or the R1 ring. Orders are real orders on **Bybit testnet**, verifiable on the exchange's site.

**Why this wins** (mapped to the judging rubric):

| Criterion | Weight | How Sidecar scores |
|---|---|---|
| Usefulness on G2 | 30% | A real, recurring moment (away from desk with risk on). Glance + act, no phone. |
| Read and write | 25% | Every screen has an action: confirm, cancel, trim, flatten, approve a rule trigger. Real testnet orders, not in-app paper. |
| Technical execution | 20% | End-to-end: voice → local STT → deterministic parser → confirm → Bybit testnet fill → lens. Server-side rules keep working when the app is backgrounded. |
| UX for display and voice | 15% | One card, one number, designed for 576×288 monochrome. Push-to-talk with a short command grammar. |
| Business potential and safety | 10% | Confirm-before-send, undo window, size caps, Tilt Breaker lock, panic flatten. B2B angle: prop firms. |

Competitive context (pulled from DoraHacks on 2026-11-26): Exchanges & Stocks has 15 of 113 builds, mostly read-only Binance tickers and liquidation watchers using local paper trading. None do real testnet writes on Bybit as the core, voice-set rules that run while away, or voice-based tilt detection.

## 2. Goals, non-goals, anti-goals

**Goals (must ship)**
1. Desk view on the lens: open Bybit testnet USDT-perp positions, one card at a time, with PnL and distance to stop/liquidation.
2. Voice commands via push-to-talk → a confirm card → a real Bybit testnet order, with a short grace window to cancel before sending.
3. **Handoff**: speak rules before stepping away; rules run on the server 24/7; when one triggers, the lens and Telegram both get a Yes/No card; the pre-committed action runs by default after a timeout.
4. **Panic flatten**: one gesture → confirm card → close every open position and cancel open orders.
5. **Telegram backup**: rule triggers, fills and panic results also go to a Telegram bot, with inline Yes/No buttons that act on the same pending decision.
6. **Tilt Breaker**: a tilt score from voice and behaviour; above threshold, new risk is locked for 10 minutes (only risk-reducing orders allowed).
7. Phone companion screen (the WebView page the Even app shows on the phone) that mirrors the lens and shows rules and an activity log. Also used, in a desktop browser, as the demo-video "lens view".
8. Everything runs on free, local resources.

**Should have (if time)**
- "Move $N from funding to trading" transfer on Bybit testnet.
- Per-trade spoken journal ("why?") saved to a local file, optionally exported to Notion (would justify a second track: AI Assistants & Work).
- Second exchange (Binance testnet or OKX demo).

**Non-goals**
- Mainnet, real money, stocks / Interactive Brokers.
- Multiple users, accounts or sign-in. One trader, one server.
- Publishing to the Even Hub store.
- Charts, order books or any dashboard on the lens.

**Anti-goals (would count as failure even if it technically works)**
- Any order sent without an explicit tap, except handoff rules the user already confirmed when setting them.
- An LLM deciding what to trade. The LLM may only *draft* a parse that the user still confirms.
- API keys or secrets in the glasses/phone app, in the repo, or in the demo video.
- A lens that shows more than one decision at a time.

## 3. Constraints

**Hardware and SDK** (Even Hub SDK `@evenrealities/even_hub_sdk` 0.0.16, from the official docs and type definitions):
- Display 576×288, 4-bit greyscale green. One built-in font, no size or weight control; **unsupported glyphs are silently dropped**. No fills; borders are the only decoration.
- Per page: up to 8 text/list containers plus 4 image containers (12 total); exactly one container with `isEventCapture: 1`. `containerName` ≤ 16 chars. Text ≤ 1000 chars on create/rebuild, ≤ 2000 on `textContainerUpgrade`. Lists ≤ 20 items, ≤ 64 chars each, no in-place update.
- Images ≤ 288×144 and ~800 ms for a full refresh, so **cards are text, not images**.
- Inputs (same event types from the temples and the R1 ring, source in `sysEvent.eventSource`): `CLICK_EVENT` (0, often arrives as `undefined`), `DOUBLE_CLICK_EVENT`, `SCROLL_TOP_EVENT` / `SCROLL_BOTTOM_EVENT`, `LONG_PRESS_EVENT` / `LONG_PRESS_RELEASE_EVENT` (SDK ≥ 0.0.14, Even app ≥ 2.2.9). Taps may arrive on `sysEvent` or `textEvent`; handle both.
- Mic: `bridge.audioControl(true)` streams `audioEvent.audioPcm`, PCM s16le, 16 kHz, mono (~3200 B per 100 ms). Needs the `g2-microphone` permission.
- Only one app on screen. When backgrounded, the app can't draw; on Android the WebView may be suspended and WebSockets dropped. **Anything that must keep running lives on the server.**
- Network: every external origin must be in `app.json` `network.whitelist` as a full origin, **and** the server must send CORS headers. Plain `http://` only for local dev.

**Hackathon rules:** testnet / paper only, never hold user funds, no financial advice, never commit keys, public repo + README + demo video ≤ 3 min, say what existed before Nov 23.

**Budget:** $0. Available on the dev machine (Apple M3, 16 GB): `whisper-cli` (whisper.cpp) with `~/.cache/whisper-cpp/ggml-small.en.bin`; Ollama with `llama3.2` (3B) and `llama3.2:1b`. Node 22.15.

**Time:** ~3.5 days of build.

**No hardware (confirmed by the user):** there are no G2 glasses and no R1 ring. Everything is built and demoed in the Even Hub simulator (`@evenrealities/evenhub-simulator` 0.9.5):
- The simulator takes the Mac's microphone as the glasses mic (`--list-audio-input-devices`, `--aid <device>`).
- Gestures come from the simulator UI or its automation API (`POST /api/input` with `click`, `double_click`, `up`, `down`, `long_press`, `long_press_release`). The automation API is used to script the demo video.
- The simulator does not report which device sent an input (temple or ring). Code still reads `eventSource` but must not depend on it.
- There is no Cloudflare tunnel and no testing on real glasses. The README says the app was built and verified in the simulator.
- Day 1 includes a spike: confirm that long press, long-press release and audio frames all arrive in the simulator before the push-to-talk design is built on them. If long-press release doesn't arrive, push-to-talk becomes "tap the listening card to stop".

## 4. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | **Thin G2 app (Vite + TS) + Node/TypeScript server on the Mac** | One language end to end; keys stay server-side; rules run while the app is backgrounded. Server must be running for demos. | **Chosen** |
| B | Same split with a Python server | Fine technically; two languages and duplicated types in a 3-day build. | Rejected |
| C | Everything inside the WebView | Ships API keys in the app (rule violation) and nothing can watch rules when backgrounded. | Ruled out |

Within A, these free-resource choices were agreed with the user:

| Need | Choice | Rejected alternatives |
|---|---|---|
| Speech-to-text | **whisper.cpp locally** (`small.en`) | Groq / Deepgram free tiers (accounts, limits, network latency) |
| Voice → intent | **Deterministic command grammar** in code; **Ollama `llama3.2` fallback** only drafts a parse the user must confirm | Claude/OpenAI APIs (not free); LLM-first parsing (unpredictable with money) |
| Exchange | **Bybit testnet** (user already has an account) | — |
| Backup channel | **Telegram bot** (free, via BotFather) | — |
| Public HTTPS for real glasses | **Cloudflare quick tunnel** (`cloudflared`, no account) | Free hosts can't run whisper.cpp/Ollama |

## 5. Architecture

```
┌──────────── Even G2 + R1 ────────────┐
│ lens: 576×288 text cards             │
│ input: tap · double · swipe · hold   │
│ mic: PCM 16 kHz                      │
└──────────────┬───────────────────────┘
               │ Bluetooth (Even app)
┌──────────────▼───────────────────────┐        ┌───────────────────────────────┐
│ app/  (WebView in the Even app)      │  WSS   │ server/  (Node 22, on the Mac)│
│  • lens renderer (SDK containers)    │◄──────►│  • session + state (truth)    │
│  • input → intents                   │  JSON  │  • STT: whisper-cli           │
│  • PCM streaming while held          │  + PCM │  • parser (grammar → Ollama)  │
│  • phone companion UI (mirror)       │        │  • order service (Bybit REST) │
└──────────────────────────────────────┘        │  • market feed (Bybit WS)     │
                                                │  • rules engine (handoff)     │
                     Telegram ◄─────────────────│  • tilt score                 │
                     (bot, inline buttons)      │  • Telegram bot               │
                                                │  • store: node:sqlite         │
                                                └───────────────────────────────┘
```

**Principle: the server owns all state and decisions; the app is a renderer and an input device.** On (re)connect the app receives the full current screen model; nothing important lives only in the WebView.

### Repo layout (npm workspaces)

```
headsup/
  app/        Vite + TS: G2 lens renderer + phone companion UI   (scaffolded from evenhub-templates/minimal)
  server/     Fastify + ws: everything else
  shared/     TypeScript types for the wire protocol and screen model
  docs/
```

### Wire protocol (app ⇄ server, one WebSocket)

App → server: `hello` (client kind: `lens` | `mirror`), `input` (`tap` | `double` | `up` | `down` | `hold_start` | `hold_end`, plus source `glasses_l|glasses_r|ring`), `pcm` (binary frames between `hold_start` and `hold_end`).

Server → app: `screen` (the full lens model: a list of text containers with positions, borders, content, and which one captures events), `mirror` (extra data for the phone UI: positions, rules, log, tilt), `mic` (`on` | `off`).

Both the G2 renderer and the phone mirror render the **same `screen` model**, so the mirror is pixel-honest to the lens. `renderScreen(state)` on the server is a pure function and is unit-tested against the SDK limits (container count, name length, char limits, only supported glyphs).

### Server modules

- **bybit** — REST via the `bybit-api` npm package (`testnet: true`), v5 endpoints: positions (`/v5/position/list`, category `linear`, settle `USDT`), create/cancel order (`/v5/order/create`, `/v5/order/cancel-all`), instruments info (qty step, min qty), wallet balance, closed PnL. Public WebSocket tickers for watched symbols (BTCUSDT, ETHUSDT, SOLUSDT by default plus any symbol with a position or rule). Keys from `server/.env` only.
- **stt** — accumulate PCM for one hold; on release write a 16 kHz mono WAV to a temp dir and run `whisper-cli -m <model> -f <wav> -oj` (JSON with timestamps). Target < 1.5 s for a 3 s utterance on M3. Keep a single warm process if latency needs it (builder's call).
- **parser** — see §6. Returns a typed `Intent` or `unknown`.
- **orders** — turns an `Intent` into a concrete order (resolve "half" against live position size, round to qty step, compute notional), applies safety checks (§8), manages the pending → grace → sent → filled lifecycle, and logs everything with Bybit order IDs.
- **rules** — handoff rules (§7).
- **tilt** — tilt score (§9).
- **Account mode (my call):** the server needs a Unified Trading Account in **one-way** position mode, so "close ETH" always refers to a single position. At startup it checks the mode. If the account is in hedge mode and has no open positions, it switches to one-way (`/v5/position/switch-mode`). Otherwise it refuses to start and explains why.
- **telegram** — `grammy` bot, long polling (no public URL needed). Only talks to the single allowed chat ID from `.env`. Scope (my call): inline buttons on decisions and confirms, plus `/status`, `/flatten` (goes through the same confirm and grace window) and `/back` (disarms handoff rules). Voice notes and a pinned live message are left out. The project can win only one cash prize, and the $1,250 track prize is larger than the $1,000 Telegram prize, so effort goes to the track first.
- **store** — `node:sqlite` file: rules, pending decisions, activity log, tilt events.

## 6. Voice commands

**Push-to-talk:** hold (long press) on a temple or the ring → mic on, lens shows a listening card → release → transcribe → parse → confirm card. Max 8 s per hold.

**Grammar** (case-insensitive, numbers as digits or words, "eth/ether/ethereum" style aliases for BTC, ETH, SOL, plus any USDT perp ticker):

| Say | Intent |
|---|---|
| "buy 0.1 ETH" / "long 500 dollars of SOL" | open/increase, market |
| "sell 0.2 BTC" / "short …" | open/increase short, market |
| "trim ETH by half" / "trim a third of SOL" / "trim BTC 25 percent" | reduce-only partial close |
| "close ETH" / "flat SOL" | reduce-only full close |
| "stop ETH at 3100" / "move stop to break even" | set/amend position stop-loss (`/v5/position/trading-stop`) |
| "away 1 hour, close ETH below 3100, take half on SOL at 190" | handoff (§7) |
| "cancel" / "never mind" | dismiss current card |
| "status" | jump to desk overview |
| "flatten everything" | panic card (§10) |
| should-have: "move 500 from funding to trading" | inter-account transfer |

Pipeline: whisper text → normalise (numbers, aliases) → grammar match. If no match: send to Ollama `llama3.2` with a JSON schema for `Intent` (`format` = schema, temperature 0, 5 s timeout); its result is shown with a "draft" marker and still needs a tap. If Ollama fails or returns invalid JSON: "Didn't catch that. Hold and try again."

## 7. Handoff (rules while away)

1. User says "away 1 hour, close ETH below 3100, take half on SOL at 190".
2. Lens shows the parsed rule list (one rule per line, max 4) and "tap to arm · swipe to cancel".
3. Tap → rules are **armed** on the server with an expiry (the away duration). Arming is the confirmation for later automatic actions.
4. Rules engine watches Bybit public ticker last price (mark price for liquidation-related checks). Each rule fires once.
5. On trigger:
   - A pending **decision** is created: action, symbol, current price, size, PnL impact.
   - Lens (if connected) shows a decision card with a **10 s countdown**: tap = do it now, swipe = skip.
   - Telegram gets the same decision with inline buttons [Do it] [Skip] and the countdown.
   - First answer from either channel wins; the other updates to show the result.
   - **No answer by the deadline → the armed action runs** (the user pre-committed). The log says it ran on timeout.
6. Results (Bybit order ID, fill price, realised PnL) go to the lens, the log and Telegram.
7. "I'm back" or the expiry disarms the remaining rules; lens shows a summary: what fired, what didn't.

Rule kinds for v1: `close_below`, `close_above`, `reduce_at` (fraction at price), `alert_at` (notify only).

**Decision queue (my call).** An armed rule behaves like a stop order: it runs whether or not the user saw it.
- The 10 s countdown starts when the decision is **created**, not when its card is shown. The lens and Telegram both get it, but neither one has to be seen before it runs.
- At most one decision card is on the lens. Further decisions wait in a FIFO queue, and the card shows "+1 more". Each queued decision keeps its own timer and runs on time even while it is waiting.
- A decision card replaces the desk and listening screens. It never interrupts an open confirm card, an order's grace window or the panic card. It is shown as soon as that screen closes, with whatever time it has left.
- If the lens is disconnected, Telegram is the only place the decision appears, and the timer still runs.
- A decision is closed by the first of: tap on the lens, a Telegram button, or the timeout. The other channels then update to show the result. One decision can never send two orders: closing it is an atomic database update.

## 8. Order lifecycle and safety

```
intent ─► confirm card ─tap─► grace (3 s, "sending… tap to cancel") ─► sent ─► filled / rejected
             └─swipe─► dismissed            └─tap─► cancelled (never sent)
```

- **Grace window instead of undo** (my call): an order can't truly be undone after a market fill, so the 3 s window cancels it *before* it's sent. Reduce-only orders and panic flatten use the same window.
- **Caps** (in `.env`, defaults): max notional per order $5,000; max 3 new orders per minute; reduce-only orders are never capped.
- Opening orders are market IOC; closing orders are market with `reduceOnly: true`.
- Every action is logged: time, source (voice/rule/telegram/panic), intent text, Bybit order ID, status, fill price.
- Testnet badge is always visible on the phone UI and in every confirm card ("testnet").

## 9. Tilt Breaker

A tilt score 0–100 updated after every utterance and order event. Locked when ≥ 70.

| Signal | Source | Weight (starting point, tune during build) |
|---|---|---|
| Speech rate vs the user's own baseline (words/sec, from whisper timestamps; baseline = median of the first 5 utterances, default 2.5 w/s) | voice | up to 25 |
| Loudness vs baseline (RMS of the PCM) | voice | up to 15 |
| Tilt phrases: profanity, "come on", "again", "all in", "double it", repeated words | voice | up to 25 |
| Orders opened in the last 10 min (≥ 3) | behaviour | up to 15 |
| Increasing size right after a realised loss (revenge sizing) | behaviour | up to 20 |

Score decays toward 0 over ~5 minutes of calm. **Lock:** 10 minutes, only reduce-only orders, closes and panic allowed; opening orders show a lock card ("Tilt lock · 7:42 left · you can still reduce risk"). The lock can't be lifted by voice; it can be lifted early from the phone UI with a typed confirmation (deliberate friction).

## 10. Panic flatten

- Trigger: **double tap** (temple or ring) on any screen except an active confirm card, or the phrase "flatten everything".
- Card: `FLATTEN ALL? 3 positions · −$212 · tap = flatten · swipe = cancel` (no countdown default; it never auto-fires).
- On tap: 3 s grace, then `cancel-all` open orders + a reduce-only market close per position. Result card lists each close with fill price.
- Exit from the app is a "Exit Sidecar" entry at the end of the desk card cycle (calls `shutDownPageContainer(1)`), since double tap is taken by panic.

## 11. Lens UX (576×288)

Rules: one decision per screen; the most important number is first on the first line; actions are always on the bottom line in the same position; no more than ~5 short lines. Glyph set is limited to what the built-in font renders (verify `█ ▲ ▼ ● ○ ·` in the simulator on day 1; fall back to ASCII `# ^ v * o -`).

Input map:

| Gesture | Desk | Confirm / decision card | Listening |
|---|---|---|---|
| tap | open the action list for that position | confirm / do it | — |
| swipe up / down | previous / next position card | cancel / skip | — |
| hold | push-to-talk | push-to-talk (replaces card) | release to send |
| double tap | panic card | (ignored) | — |

**Tap path without voice (my call).** On the desk, a tap opens an action list for that position: `Trim half`, `Close`, `Stop to break even`, `Back`. It uses a list container: swipe moves the selection, tap picks an item, then the normal confirm card follows. This lets you trade in places where you can't speak. It is also how a real order is triggered on Day 1, before voice exists.

Screens (sketches; borders via container border, numbers right-aligned by padding):

```
Desk card                               Confirm card
┌──────────────────────────────────┐   ┌──────────────────────────────────┐
│ ETH  LONG 0.50        +$42.10    │   │ SELL 0.25 ETH  · market          │
│ 3,182 ▼0.8%   stop 3,100         │   │ ~ $795 · reduce only · testnet   │
│ to stop  [######----]  2.6%      │   │                                  │
│ AWAY 47m · 2 rules armed         │   │ tap = send   swipe = cancel      │
│ 1/3   hold = speak               │   │                                  │
└──────────────────────────────────┘   └──────────────────────────────────┘

Decision (rule fired)                   Tilt lock
┌──────────────────────────────────┐   ┌──────────────────────────────────┐
│ RULE  ETH < 3,100  hit 3,098     │   │ TILT LOCK  7:42                  │
│ close 0.50 ETH · −$41            │   │ new positions paused             │
│ doing it in 8s                   │   │ you can still reduce or close    │
│ tap = now   swipe = skip         │   │ swipe = desk                     │
└──────────────────────────────────┘   └──────────────────────────────────┘
```

## 12. Phone companion UI (and demo "lens view")

The WebView page is what the phone shows while Sidecar runs. It is also opened in a desktop browser for the demo video. Visual direction from the user's reference (finality-cardano.vercel.app): a deep forest-green panel inset on a light page, a faint grid, glowing node cards joined by dashed connectors, pill buttons. Adapted, not copied, and tied to the G2's own phosphor green.

**Tokens**

| Name | Hex | Use |
|---|---|---|
| Pine | `#0F2A20` | main panel |
| Canopy | `#17392C` | raised surfaces inside the panel |
| Phosphor | `#9BEA8F` | the lens colour; live values, active step |
| Mist | `#EEF2EC` | page background around the panel (cool, not cream) |
| Ink | `#0C1A14` | text on Mist |
| Flare | `#F07A4A` | danger only: panic, liquidation, tilt lock |

Type: **Instrument Sans** for the UI, with tabular numerals for every price. **Martian Mono** is used *only* inside the lens mirror, where it stands in for the glasses' bitmap font. Both are self-hosted via `@fontsource`, so there's no font CDN to whitelist. Scale: 13 / 15 / 18 / 24 / 40 / 64 px, weights 400 and 600 only.

**Clean, no AI slop: hard rules for both web surfaces.** The reference site leans on several stock patterns. Keep its *structure* and drop its *tics*:
- No tracked-out ALL-CAPS eyebrow labels and no `01 THE PROTOCOL ——` section markers. Headings stand on their own. Numbers appear only where content is a real sequence (the four story steps).
- No mono font for small labels outside the lens mirror.
- No `→` glued onto button text, and no meta strings joined with `·` on the web pages. The lens is the exception, because there it does real work in a tight space.
- No gradient washes and no glow on anything except the lens mirror. One radius scale: 6 px for controls, 16 px for panels, 28 px for the outer Pine panel. No soft grey drop shadows.
- Copy is plain and specific: "Close ETH below 3,100", not "Seamless AI-powered risk management". Errors say what happened and what to do next.
- One bold element per surface: the lens mirror. Everything else is quiet.

**Signature element (the one bold thing):** the **lens mirror**, a glowing 2:1 phosphor rectangle rendering the live `screen` model, above a **decision chain**: `HEAR → PARSE → CONFIRM → FILLED` as four small node cards joined by dashed connectors that light up in sequence as an order moves through its lifecycle (Flare on rejection). Everything else is quiet.

Layout (phone, single column; desktop: mirror left, rules/log right):

```
┌ Mist ───────────────────────────────┐
│ Sidecar            testnet ● live   │
│ ┌ Pine panel ─────────────────────┐ │
│ │ ┌ lens mirror 2:1 ────────────┐ │ │
│ │ │ ETH LONG 0.50   +$42.10     │ │ │
│ │ └─────────────────────────────┘ │ │
│ │ [HEAR]--[PARSE]--[CONFIRM]--[FILLED]
│ └─────────────────────────────────┘ │
│ Away rules            2 armed · 47m │
│  close ETH below 3,100       armed  │
│ Activity                            │
│  14:02 sold 0.25 ETH @3,182  #a1f…  │
│ Tilt  ▁▂▃▅ 41                       │
└─────────────────────────────────────┘
```

The companion screen is a working tool, so it has **no scroll effects**. Its only motion is the decision chain lighting up in response to real events.

Quality floor: responsive, visible focus, `prefers-reduced-motion` stops the chain animation, contrast AA on Mist and on Pine.

### 12b. Story page: the scroll piece (should-have, Day 3)

A single public page (`app/story.html`, built by the same Vite project) that judges open from the README and DoraHacks. It is also the B-roll for the demo video. This is where the reference site's scroll behaviour belongs. On the reference, scroll is hand-built (no GSAP or Lenis): headlines reveal line by line from behind a mask, content sharpens from a slight blur as it enters, a row of flow cards reveals left to right, a stack of cards stays pinned while you scroll, and a pinned "scrollytelling" block steps through stages.

Sidecar uses **one** of those ideas, the pinned scrollytelling block, because here the scroll *is* the product story:

```
┌ Mist ───────────────────────────────────────────────┐
│ Sidecar                               Try the demo  │
│ ┌ Pine (28px radius) ──────────────────────────────┐│
│ │ Your trading desk,          ┌ lens mirror ─────┐ ││
│ │ when you leave it.          │ ETH LONG +$42    │ ││
│ │                             └──────────────────┘ ││
│ └──────────────────────────────────────────────────┘│
│                                                     │
│ ┌ pinned while scrolling (≈ 4 screens tall) ───────┐│
│ │  1 Step away   "away 1h, close ETH below 3,100"  ││
│ │  2 It fires    lens: RULE ETH < 3,100 hit        ││  ← the lens mirror on the right
│ │  3 One tap     lens: FILLED #a1f… on testnet     ││    changes as each step scrolls
│ │  4 Tilt lock   lens: TILT LOCK 9:58              ││    into focus; the step list
│ └──────────────────────────────────────────────────┘│    on the left shows progress
│ How it's built: G2 → server → Bybit testnet         │
│ (the HEAR → PARSE → CONFIRM → FILLED chain)         │
│ Repo · demo video · testnet only, no keys in app    │
└─────────────────────────────────────────────────────┘
```

- The lens frames in the story are produced by the real `renderScreen` with fixture states. The page shows the product's actual screens, not drawings of them.
- Built with CSS `position: sticky` plus one `IntersectionObserver` (or CSS scroll-driven animations where the browser supports them). No animation library.
- The headline reveals once on load. Nothing else animates on entry: no blur-ins, no fade-up on every section.
- On mobile, the pinned block becomes a plain vertical list of the four steps, each with its lens frame.
- `prefers-reduced-motion` gives the same list with no pinning.

## 13. Demo video (≤ 3 min)

Split screen: left, the trader walking/meeting (real footage or staged); right, the lens mirror; bottom strip, Bybit testnet web UI showing the same orders appearing.

1. At the desk: "away 1 hour, close ETH below 3,100, take half on SOL at 190" → arm with a tap.
2. Walking: ETH dips (use a small testnet position near market and a rule price just under it) → decision card on lens + Telegram → tap → filled, order ID matches Bybit.
3. In a meeting: hold, "trim SOL by half" → confirm → grace → filled.
4. Tilt: "come on come on, double it, buy 2 ETH!" → tilt lock card.
5. Double tap → flatten all → done. Close on the phone mirror and the activity log.

## 14. Testing

- Unit (vitest): parser (table of utterances → intents, including number words and aliases), order sizing/rounding, safety caps, rules engine (price sequences → triggers, single fire, expiry), decision timeout race (lens vs Telegram vs timeout), tilt score, `renderScreen` against SDK limits.
- Integration: Bybit testnet smoke script (read positions, open + close a tiny position) behind an env flag.
- End-to-end: simulator with `--automation-port`, driving `POST /api/input` and grabbing `/api/screenshot/glasses` for each screen.

## 15. Build order (3.5 days)

1. **Day 1:** workspaces, shared types, server skeleton + WS, Bybit positions + market feed, `renderScreen` desk cards in the simulator, input mapping, confirm → grace → real testnet order (triggered by tap, no voice yet). Glyph check.
2. **Day 2:** mic streaming, whisper.cpp STT, grammar parser + Ollama fallback, handoff rules + decisions + timeout, Telegram bot with inline buttons.
3. **Day 3:** panic flatten, Tilt Breaker, phone companion UI (mirror + chain + rules + log), story page, polish lens copy.
4. **Day 3.5:** README (setup, what existed before Nov 23: nothing but the template), demo video recorded from the simulator with scripted inputs, packaged `.ehpk`, submit.

## 16. Left to the builder

- Exact whisper invocation (per-utterance process vs warm server), WAV writing details.
- Exact tilt weights and thresholds (starting points above).
- Container geometry and padding per screen, within the sketches.
- Reconnect/backoff strategy for the app WebSocket.
- Log/DB schema details.

## 17. Setup the user must do (secrets never pass through the assistant)

- Bybit testnet: create an API key (read + trade, derivatives) at testnet.bybit.com, put it in `server/.env` (`BYBIT_KEY`, `BYBIT_SECRET`). Fund via the testnet faucet if needed.
- Telegram: create a bot with @BotFather, put the token in `server/.env` (`TELEGRAM_BOT_TOKEN`), send it `/start` once; the server records that chat ID as the only allowed chat.
- Even Hub CLI login (`npx evenhub login`) for packing the `.ehpk`. Done on 2026-11-26.
