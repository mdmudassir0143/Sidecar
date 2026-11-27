# Sidecar

**Your trading desk, when you leave it.** A hands-free trading desk for Even Realities G2 glasses. Before you step away, tell it what to do ("away 1 hour, close ETH below 3,100"). While you're out, every decision is one glance and one tap on the temple or the R1 ring, and orders are real orders on **Binance Spot testnet** (Bybit testnet is supported too).

Built for **Heads Up: Even Realities Hackathon** (TVM Ventures × Daos Hub), track **03 · Exchanges & Stocks**, also entered for **Best Telegram integration**.

- Landing page: `app/story.html` (run the app, open `http://localhost:5173/story.html`)
- Desk (phone page): `http://localhost:5173`
- Demo video: _link added at submission_

Everything runs on your own Mac and costs nothing: speech is transcribed by a local Whisper model, unusual phrasing is drafted by a local Llama model, and orders go to exchange testnets.

## What it does

| | |
|---|---|
| **Desk** | One card per holding on the lens: the coin, what it's worth, the price, away status. Swipe between them. |
| **Tap to act** | Tap a holding for *Sell half · Sell all* (spot) or *Trim half · Close · Stop to break even* (Bybit). A confirm card, a 3-second window to cancel, then a real testnet order. |
| **Voice** | Hold the temple or ring and speak. Transcribed **locally** by whisper.cpp; a fixed grammar turns it into an order. A local Llama model only *drafts* unusual phrasing, and a draft still needs your tap. |
| **Limit orders** | "Sell 1 SOL at 70", "buy 0.1 ETH if it drops to 1,650". A good-till-cancelled limit on the exchange. The lens says *Placed*, and the order shows under Open Orders until it fills or you cancel it. |
| **Price alerts** | "Alert me when SOL goes above 80", or the Alerts panel on the desk. Above, below or touches. A note on both lenses and in Telegram when it crosses; never an order. Fires once, survives restarts. |
| **Away rules** | "Away 1 hour, close ETH below 3,100, take half on SOL at 190". Tap once to arm, or set them from the desk. Rules run on the server, so they keep working when the glasses app is closed. When one fires, the lens and Telegram both ask; no answer in 10 s and it does what you said. |
| **Tilt Breaker** | Fast, loud, heated speech ("come on, double it!") and revenge-sized orders raise a tilt score. At 70, new orders pause for 10 minutes. Reducing and closing still work. |
| **Flatten** | Double tap: one card, one tap, 3-second cancel window, every position closed and open orders cancelled. |
| **Telegram** | Rule hits with *Do it / Skip* buttons, fills, alerts, `/status`, `/flatten`, `/back`. The fallback for when the glasses can't show anything. |
| **Desk page** | The page the Even app shows on your phone: a live mirror of the lens (or the view *through* the glasses, full screen with *Wear*), order progress, a Binance-style card with **Spot** (asset, amount, available, value) and **Orders** (open orders with *Cancel*, order history), Alerts, Away rules and Tilt. |

## Safety model

- Nothing is sent without a tap, except a rule you armed yourself. Alerts never send anything.
- Every order has a 3-second grace window; reduce-only orders are re-checked against the live position before sending (a position closed meanwhile sends nothing).
- New risk (buys, new shorts, limit buys): max $5,000 per order, max 3 per minute, blocked during a tilt lock. Selling what you hold is never blocked.
- A limit price more than 50% away from the market is refused ("Limit 700.00 is far from SOL at 73.19. Say it again?"): it is almost always a misheard number.
- The LLM may not draft away rules or flatten, and a draft may only use a coin and numbers you actually said.
- Testnet only: Binance Spot testnet (`testnet.binance.vision`) by default, Bybit testnet with `EXCHANGE=bybit`. API keys live in `server/.env` (gitignored) and never reach the glasses or the phone.
- On Binance spot, your coin balances on the watched pairs are the positions: close and trim sell the coin. Spot has no shorts or stop-loss orders, and Sidecar says so instead of pretending.

## Run it

Requirements: macOS (Apple silicon tested) or Linux, **Node 22**, plus the local models below.

```bash
npm install
cp server/.env.example server/.env   # add your Binance Spot testnet key and secret (see below)

npm run dev:server    # Sidecar server on http://localhost:8787
npm run dev:app       # app on http://localhost:5173 (desk) and /story.html (landing page)
npm run simulate      # Even Hub simulator (uses your Mac's mic for push-to-talk)
npm test              # 332 tests across shared, server and app
```

No keys yet? `EXCHANGE=paper npm run dev:server` keeps a pretend account in memory with live testnet prices.

Without the simulator, open `http://localhost:5173` in a browser: the on-screen buttons or keys (`Enter` tap, `↑`/`↓` swipe, `Backspace` double tap, hold `Space` to talk) drive the same lens.

Scripted demo (voice lines spoken by macOS `say` and sent like push-to-talk): `cd server && npx tsx scripts/demo.ts`.

## Local models

Both models run on your Mac. No audio or text leaves it.

### Speech to text: whisper.cpp with `small.en`

```bash
brew install whisper-cpp
mkdir -p ~/.cache/whisper-cpp
curl -L -o ~/.cache/whisper-cpp/ggml-small.en.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin
```

- Model: **`ggml-small.en`** (English-only, about 470 MB). It runs in well under a second for a short command on an M-series Mac.
- Called as `whisper-cli` with a **prompt of trading words** (buy, sell, trim, away one hour, alert me when, Ethereum, SOL…) so it spells coins and commands the way the grammar expects.
- Push-to-talk audio arrives as 16 kHz PCM from the glasses' mic, only while you hold the temple or ring, and is capped at 8 seconds.
- Common mishearings are mapped back: "soul", "sole", "Solano" → SOL; "etherium" → ETH; "bit coin" → BTC. Spoken numbers become digits ("three thousand one hundred" → 3100).
- Other paths: `WHISPER_BIN` and `WHISPER_MODEL` in `server/.env`.

### Command drafts: Ollama with Llama 3.2

```bash
brew install ollama   # or the app from ollama.com
ollama pull llama3.2  # 3B, about 2 GB
ollama serve          # if the Ollama app isn't already running
```

- Model: **`llama3.2`** (3B). `llama3.2:1b` also works on smaller machines (`OLLAMA_MODEL=llama3.2:1b`).
- **Optional.** The fixed grammar handles every command in the table below. The model only runs when the grammar misses, and only drafts one simple order, limit, stop or alert.
- Runs at temperature 0 with a JSON schema, an 8-second timeout, and a warm-up on server start. A draft is thrown away unless its coin and every number were actually said, and the lens marks it **draft, check it**.
- Without Ollama the server logs "voice uses the grammar only" and everything else works.

## Binance Spot testnet

1. Go to **https://testnet.binance.vision** and log in with GitHub.
2. Choose **Generate HMAC_SHA256 Key**, give it a name, and copy the **API key** and **secret key**. The secret is shown once.
3. Put them in `server/.env`:
   ```
   EXCHANGE=binance
   BINANCE_KEY=your-testnet-api-key
   BINANCE_SECRET=your-testnet-secret
   ```
4. Check the keys: `npm run smoke -w server` buys and sells 0.01 ETH on the testnet and prints both order ids.

Notes:
- The testnet account comes with test balances of many coins. Sidecar watches **BTCUSDT, ETHUSDT and SOLUSDT** (change with `SYMBOLS=`); your balances of those coins are your holdings.
- Requests go only to `testnet.binance.vision` (REST) and `stream.testnet.binance.vision` (prices). The live exchange is never called.
- Binance rejects orders below its minimum value (about 10 USDT on these pairs) with its own error, which Sidecar shows as is.
- The testnet resets balances from time to time. If holdings look empty, check the testnet site.

For **Bybit testnet** instead: create keys at https://testnet.bybit.com (API management, read and trade), then `EXCHANGE=bybit`, `BYBIT_KEY`, `BYBIT_SECRET`. Sidecar switches the account to one-way mode when it has no positions.

### Telegram (optional)

Create a bot with **@BotFather**, put the token in `TELEGRAM_BOT_TOKEN`, restart the server, and send `/start` to your bot. That chat then gets rule hits with *Do it / Skip*, fills and alerts.

## Real G2 glasses

Sidecar was built and tested in the **Even Hub simulator**; it has not been run on G2 hardware yet. These steps use only the Even Hub tools and settings that ship with this repo.

The glasses run the app inside the Even app on your phone, so the phone must reach your Mac over Wi-Fi.

1. **Find your Mac's LAN address**, e.g. `ipconfig getifaddr en0` → `<mac-ip>`.
2. **Let the server accept the phone.** In `server/.env`:
   ```
   HOST=0.0.0.0
   SIDECAR_TOKEN=pick-a-long-random-string
   APP_ORIGIN=http://<mac-ip>:5173
   ```
3. **Point the app at the server.** Create `app/.env.local`:
   ```
   VITE_SERVER=ws://<mac-ip>:8787/ws
   VITE_SIDECAR_TOKEN=pick-a-long-random-string
   ```
4. Start both: `npm run dev:server` and `npm run dev:app` (Vite already listens on the LAN).
5. **Log in and load it on the glasses:**
   ```bash
   npx evenhub login
   npx evenhub qr --ip <mac-ip> --port 5173
   ```
   Scan the QR code with the Even app (developer mode). The app opens on the G2 and the desk page shows on the phone.
6. Inputs: tap a temple or the R1 ring to act, swipe to move, double tap to flatten, **hold** to talk (the mic is on only while you hold).

To install it as an app instead of the dev QR, add `http://<mac-ip>:8787` to the `network` whitelist in `app/app.json`, then:

```bash
npm run pack -w app                  # builds and writes the .ehpk
npx evenhub create <file>.ehpk       # first upload; later versions: npx evenhub upload <file>.ehpk
```

## Settings (`server/.env`)

| Variable | Default | |
|---|---|---|
| `EXCHANGE` | `binance` | `binance`, `bybit` or `paper` |
| `BINANCE_KEY`, `BINANCE_SECRET` | | Binance Spot testnet keys |
| `BYBIT_KEY`, `BYBIT_SECRET` | | Bybit testnet keys (with `EXCHANGE=bybit`) |
| `TELEGRAM_BOT_TOKEN` | | Optional Telegram bot |
| `SYMBOLS` | `BTCUSDT,ETHUSDT,SOLUSDT` | Pairs to watch |
| `MAX_NOTIONAL_USD` | `5000` | Cap on any new order |
| `MAX_OPENS_PER_MIN` | `3` | New orders per minute |
| `WHISPER_BIN`, `WHISPER_MODEL` | `whisper-cli`, `~/.cache/whisper-cpp/ggml-small.en.bin` | Speech to text |
| `OLLAMA_URL`, `OLLAMA_MODEL` | `http://localhost:11434`, `llama3.2` | Drafts |
| `HOST`, `PORT` | `127.0.0.1`, `8787` | Server address |
| `SIDECAR_TOKEN`, `APP_ORIGIN` | none, `http://localhost:5173` | Needed to reach the server from another device |
| `DB_PATH` | `sidecar.sqlite` | Rules, alerts, decisions and the log |

## Voice commands

| Say | Does |
|---|---|
| "buy 0.1 ETH", "long 500 dollars of SOL", "short $300 of ETH" | Market order |
| "sell 1 SOL at 70", "sell 1 SOL if it goes to 70", "buy 0.1 ETH when it drops to 1,650", "limit buy $200 of BTC at 60,000" | Limit order (good till cancelled) |
| "alert me when SOL goes above 80", "tell me if ETH drops below 1,600", "ping me when BTC hits 70,000", "set an alert for SOL at 80" | Price alert |
| "trim ETH by half", "trim a third of SOL", "trim BTC 25 percent" | Sell part |
| "close ETH", "flat SOL" | Sell all / close |
| "stop ETH at 3100", "move stop to break even on ETH" | Stop loss (Bybit only) |
| "away 1 hour, close ETH below 3,100, take half on SOL at 190, alert me when BTC hits 70000" | Arm away rules |
| "I'm back" | Disarm rules, show a summary |
| "flatten everything" | Flatten card |
| "never mind", "status" | Back to the desk |

## How it's built

```
G2 + R1 ──BLE── Even app WebView (app/) ──WebSocket── server/ (Node 22, your Mac)
                 lens renderer, inputs,                ├─ Binance Spot testnet (REST + ticker WS), or Bybit v5 testnet
                 mic PCM, desk page                    ├─ orders: market, limit, cancel; open orders
                                                       ├─ rules engine + decision queue, price alerts (run 24/7)
                                                       ├─ whisper.cpp + grammar + Ollama drafts
                                                       ├─ tilt score
                                                       └─ Telegram bot (long polling)
```

- `shared/` – wire types and `renderScreen(view, ctx)`: one pure function draws every lens screen. The glasses, the desk page and the landing page all use it.
- `server/` – owns all state (SQLite via `node:sqlite`). Fastify + WebSocket, zod-checked routes, bound to `127.0.0.1` with an origin allow-list.
- `app/` – Vite + Even Hub SDK 0.0.16. Text containers only (the spike in `docs/notes/simulator-spike.md` covers glyphs, gestures and audio).
- Design and plan: `docs/superpowers/specs/`, `docs/superpowers/plans/`.

## What existed before Nov 23

Only the `evenhub-templates/minimal` scaffold. Everything else was built during the hackathon.

## Feature requests for the platform

1. A way to show a short card or alert while another app is in front (rule hits currently rely on Telegram).
2. A reliable foreground/background event so apps can re-sync state.
3. `eventSource` on long-press events, to tell the ring from the temples.
4. A monospace or tabular-number font option for prices.
5. Server push into a backgrounded Even Hub app (WebSockets drop on Android).
