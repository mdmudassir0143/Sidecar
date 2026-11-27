# Sidecar

**Your trading desk, when you leave it.** A hands-free trading desk for Even Realities G2 glasses. Before you step away, tell it what to do ("away 1 hour, close ETH below 3,100"). While you're out, every decision is one glance and one tap on the temple or the R1 ring, and orders are real orders on **Binance Spot testnet** (Bybit testnet is supported too).

Built for **Heads Up: Even Realities Hackathon** (TVM Ventures × Daos Hub), track **03 · Exchanges & Stocks**, also entered for **Best Telegram integration**.

- Story page for judges: `app/story.html` (run the app, open `http://localhost:5173/story.html`)
- Demo video: _link added at submission_

## What it does

| | |
|---|---|
| **Desk** | One card per position: PnL, distance to stop or liquidation, away status. Swipe between positions. |
| **Tap to act** | Tap a position for *Trim half · Close · Stop to break even*. A confirm card, then a 3-second window to cancel, then a real Binance testnet order. |
| **Voice** | Hold the temple or ring and speak. Transcribed **locally** by whisper.cpp; a fixed grammar turns it into an order. A local Llama model only *drafts* unusual phrasing, and a draft still needs your tap. |
| **Away rules** | "Away 1 hour, close ETH below 3,100, take half on SOL at 190". Tap once to arm. Rules run on the server, so they keep working when the glasses app is closed. When one fires, the lens and Telegram both ask; no answer in 10 s and it does what you said. |
| **Tilt Breaker** | Fast, loud, heated speech ("come on, double it!") and revenge-sized orders raise a tilt score. At 70, new positions pause for 10 minutes. Reducing and closing still work. |
| **Flatten** | Double tap: one card, one tap, 3-second cancel window, every position closed and open orders cancelled. |
| **Telegram** | Rule hits with *Do it / Skip* buttons, fills, alerts, `/status`, `/flatten`, `/back`. The fallback for when the glasses can't show anything. |
| **Phone companion** | The page the Even app shows on your phone: a live mirror of the lens, the order progress, rules, tilt and activity. |

## Safety model

- Nothing is sent without a tap, except a rule you armed yourself.
- Every order has a 3-second grace window; reduce-only orders are re-checked against the live position before sending (a position closed meanwhile sends nothing).
- Opening orders: max $5,000 notional, max 3 per minute, blocked during a tilt lock. Reducing is never blocked.
- The LLM may not draft handoffs or flatten, and a draft may only use a coin and numbers you actually said.
- Testnet only: Binance Spot testnet (`testnet.binance.vision`) by default, Bybit testnet with `EXCHANGE=bybit`. API keys live in `server/.env` and never reach the glasses or phone app.
- On Binance spot, your coin balances on the watched pairs are the positions: close and trim sell the coin. Spot has no shorts or stop-loss orders, and Sidecar says so instead of pretending.

## Run it

Requirements: macOS or Linux, Node 22, [whisper.cpp](https://github.com/ggerganov/whisper.cpp) (`brew install whisper-cpp`) with `ggml-small.en.bin` in `~/.cache/whisper-cpp/`, [Ollama](https://ollama.com) with `llama3.2` (optional, for drafts).

```bash
npm install
cp server/.env.example server/.env   # paste your Binance Spot TESTNET key and secret (testnet.binance.vision)
                                     # optional: TELEGRAM_BOT_TOKEN from @BotFather, then send /start to the bot

npm run dev:server    # Sidecar server on http://localhost:8787
npm run dev:app       # app on http://localhost:5173
npm run simulate      # Even Hub simulator (uses your Mac's mic for push-to-talk)
```

No keys yet? `EXCHANGE=paper npm run dev:server` keeps a pretend account in memory with live testnet prices.

The server listens on `127.0.0.1` only and accepts the Sidecar app's origin. To reach it from another device (real glasses over the LAN), set `HOST=0.0.0.0` **and** `SIDECAR_TOKEN=<secret>` in `server/.env`, and give the app the same value as `VITE_SIDECAR_TOKEN` (plus `VITE_SERVER=ws://<mac-ip>:8787/ws`).

Without the simulator, open `http://localhost:5173` in a browser: the on-screen buttons or keys (`Enter` tap, `↑`/`↓` swipe, `Backspace` double tap, hold `Space` to talk) drive the same lens.

Scripted demo (spoken by macOS `say`, as in the video): `cd server && npx tsx scripts/demo.ts`.

Package for Even Hub: `npx evenhub login`, then `npm run pack -w app`.

## Voice commands

| Say | Does |
|---|---|
| "buy 0.1 ETH", "long 500 dollars of SOL", "short $300 of ETH" | Open or add, market |
| "trim ETH by half", "trim a third of SOL", "trim BTC 25 percent" | Reduce-only partial close |
| "close ETH", "flat SOL" | Reduce-only full close |
| "stop ETH at 3100", "move stop to break even on ETH" | Set the position's stop loss |
| "away 1 hour, close ETH below 3,100, take half on SOL at 190, alert me when BTC hits 70000" | Arm away rules |
| "I'm back" | Disarm rules, show a summary |
| "flatten everything" | Flatten card |
| "move 500 from funding to trading" | Testnet internal transfer |
| "never mind", "status" | Back to the desk |

## How it's built

```
G2 + R1 ──BLE── Even app WebView (app/) ──WebSocket── server/ (Node 22, your Mac)
                 lens renderer, inputs,                ├─ Binance Spot testnet (REST + ticker WS), or Bybit v5 testnet
                 mic PCM, phone companion              ├─ rules engine + decision queue (runs 24/7)
                                                       ├─ whisper.cpp + grammar + Ollama drafts
                                                       ├─ tilt score
                                                       └─ Telegram bot (long polling)
```

- `shared/` – wire types and `renderScreen(view, ctx)`: one pure function draws every lens screen. The glasses, the phone mirror and the story page all use it.
- `server/` – owns all state. `npm test -w server` runs 159 tests (orders, rules, decisions, parser, tilt, panic, session).
- `app/` – Vite + Even Hub SDK 0.0.16. Text containers only (the spike in `docs/notes/simulator-spike.md` covers glyphs, gestures and audio).
- Design and plan: `docs/superpowers/specs/`, `docs/superpowers/plans/`.

Built and tested in the Even Hub simulator; no G2 hardware was used.

## What existed before Nov 23

Only the `evenhub-templates/minimal` scaffold. Everything else was built during the hackathon.

## Feature requests for the platform

1. A way to show a short card or alert while another app is in front (rule hits currently rely on Telegram).
2. A reliable foreground/background event so apps can re-sync state.
3. `eventSource` on long-press events, to tell the ring from the temples.
4. A monospace or tabular-number font option for prices.
5. Server push into a backgrounded Even Hub app (WebSockets drop on Android).
