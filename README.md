<div align="center">

<img src="app/public/favicon.svg" width="72" alt="Sidecar logo: G2 glasses with the display lit">

# Sidecar

### Your trading desk, when you leave it.

A hands-free trading desk for **Even Realities G2** glasses.<br>
Rules you set before you step away, a yes or no in both lenses when one fires, and the order on your exchange.

[![Even G2](https://img.shields.io/badge/Even%20Realities-G2%20%2B%20R1-5d6b5f?style=flat-square)](https://www.evenrealities.com)
[![Binance Spot testnet](https://img.shields.io/badge/Binance-Spot%20testnet-F0B90B?style=flat-square&logo=binance&logoColor=white)](https://testnet.binance.vision)
[![Whisper](https://img.shields.io/badge/speech-whisper.cpp%20(local)-161a17?style=flat-square)](#local-models)
[![Ollama](https://img.shields.io/badge/drafts-Llama%203.2%20via%20Ollama-161a17?style=flat-square&logo=ollama&logoColor=white)](#local-models)
[![Node 22](https://img.shields.io/badge/Node-22-5fa04e?style=flat-square&logo=nodedotjs&logoColor=white)](#run-it)
[![Tests](https://img.shields.io/badge/tests-332%20passing-2f7d43?style=flat-square)](#how-its-built)

**[Demo video](https://youtu.be/kIt5eIS_ILY)** · **[Landing page](#run-it)** · **[Desk](#the-desk)** · **[Voice commands](#voice-commands)** · **[Setup](#run-it)** · **[Real G2](#real-g2-glasses)**

<br>

<img src="docs/media/landing.jpg" width="900" alt="Sidecar landing page: the G2 glasses with a price in the left lens and holdings in the right">

<br><br>

### ▶ Watch the demo

<a href="https://youtu.be/kIt5eIS_ILY"><img src="https://img.youtube.com/vi/kIt5eIS_ILY/maxresdefault.jpg" width="720" alt="Sidecar demo video on YouTube"></a>

<sub>4 minutes: voice orders, price alerts, an away rule firing, and the safety rails.</sub>

</div>

<br>

## The idea

Positions keep trading after you stand up. Your stop doesn't care that you're in a meeting.

So before you leave, you tell Sidecar what to do: *"away one hour, close ETH below 3,100."* When ETH breaks the level on the train home, both lenses ask once and count down from ten. **Tap** to send it now, **swipe** to skip, or let it run the way you said. No phone, no chart, one glance.

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/notes/day2-handoff.png" alt="Lens: away rules review card, then a rule firing with a 8 second countdown"><br>
<sub><b>Away rules on the lens.</b> Arm with one tap; when a rule fires, it asks and counts down.</sub>
</td>
<td width="50%" valign="top">
<img src="docs/notes/day1-flow.png" alt="Lens: action menu, confirm card, 3 second grace window, filled"><br>
<sub><b>One tap to trade.</b> Pick, confirm, 3 seconds to cancel, filled with the exchange's order id.</sub>
</td>
</tr>
</table>

<sub>Screens from the Even Hub simulator, drawn by the same renderer the glasses use.</sub>

## What it does

| | Feature | |
|:-:|---|---|
| 🎙️ | **Voice orders** | Hold the temple or ring and speak. Whisper transcribes **on your Mac**, a fixed grammar turns it into one card to confirm. |
| 🎯 | **Limit orders** | *"Sell 1 SOL at 70"*, *"buy 0.1 ETH if it drops to 1,650"*. Good-till-cancelled on the exchange; the lens says **Placed**. |
| 🔔 | **Price alerts** | *"Alert me when SOL goes above 80"*. Above, below or touches. A note on both lenses and in Telegram, never an order. |
| 🚶 | **Away rules** | Close below or above a price, take part at a level, or alert. They run on your server, so they work with the glasses app closed. |
| 👆 | **Tap to act** | Tap a holding for *Sell half · Sell all*. Confirm, a 3-second window to cancel, then a real testnet order. |
| 🧯 | **Flatten** | Double tap: one card with every position and its total. Tap again and everything closes, open orders cancelled. |
| 🌡️ | **Tilt Breaker** | Fast, loud speech and revenge-sized orders raise a score. At 70, new orders pause for 10 minutes. Closing still works. |
| ✈️ | **Telegram** | The same yes or no with *Do it / Skip* buttons, plus fills, alerts, `/status`, `/flatten`, `/back`. Whichever you answer first wins. |

## The desk

The page the Even app shows on your phone. A live mirror of the lens (or the view *through* the glasses, full screen with **Wear**), the order progress, and a Binance-style card: **Spot** for your holdings and **Orders** for open orders (with *Cancel*) and order history. Below it: **Alerts**, **Away rules** and **Tilt**.

<div align="center">
<img src="docs/media/desk.jpg" width="820" alt="Sidecar desk: lens mirror on the left; Binance Spot card, alerts and away rules on the right">
</div>

## Safety model

> [!IMPORTANT]
> **Testnet only.** Binance Spot testnet (`testnet.binance.vision`) by default, Bybit testnet with `EXCHANGE=bybit`. The live exchange is never called. API keys live in `server/.env` (gitignored) and never reach the glasses or the phone.

- **Nothing is sent without a tap**, except a rule you armed yourself. Alerts never send anything.
- **3-second grace window** on every order. Reduce-only orders are re-checked against the live position first; a position closed meanwhile sends nothing.
- **Caps on new risk** (buys, new shorts, limit buys): $5,000 per order, 3 per minute, blocked during a tilt lock. Selling what you hold is never blocked.
- **Misheard numbers are caught.** A limit price more than 50% from the market is refused: *"Limit 700.00 is far from SOL at 73.19. Say it again?"*
- **The LLM only drafts.** It may not arm away rules or flatten, a draft may only use a coin and numbers you actually said, and the lens marks it *draft, check it*.
- **Spot is honest.** Your coin balances on the watched pairs are the positions; close and trim sell the coin. Spot has no shorts or stops, and Sidecar says so instead of pretending.

## Run it

**Needs:** macOS (Apple silicon tested) or Linux · Node 22 · the [local models](#local-models).

```bash
npm install
cp server/.env.example server/.env   # add your Binance Spot testnet key and secret (see below)

npm run dev:server    # Sidecar server  → http://localhost:8787
npm run dev:app       # desk            → http://localhost:5173
                      # landing page    → http://localhost:5173/story.html
npm run simulate      # Even Hub simulator (your Mac's mic is push-to-talk)
npm test              # 332 tests across shared, server and app
```

> [!TIP]
> **No keys yet?** `EXCHANGE=paper npm run dev:server` keeps a pretend account in memory with live testnet prices.<br>
> **No simulator?** Open `http://localhost:5173` in a browser: on-screen buttons or keys drive the same lens (`Enter` tap, `↑` `↓` swipe, `Backspace` double tap, hold `Space` to talk).<br>
> **Scripted demo:** `cd server && npx tsx scripts/demo.ts` speaks the voice lines with macOS `say` and sends them like push-to-talk.

## Local models

Both run on your Mac. No audio or text leaves it.

<table>
<tr>
<th width="50%">🎙️ Speech to text · whisper.cpp <code>small.en</code></th>
<th width="50%">🧠 Command drafts · Ollama <code>llama3.2</code></th>
</tr>
<tr>
<td valign="top">

```bash
brew install whisper-cpp
mkdir -p ~/.cache/whisper-cpp
curl -L -o ~/.cache/whisper-cpp/ggml-small.en.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.en.bin
```

- **`ggml-small.en`**, English only, about 470 MB. Well under a second for a short command on an M-series Mac.
- Run as `whisper-cli` with a **prompt of trading words** (buy, sell, trim, away one hour, alert me when, SOL…) so coins and commands come out spelled the way the grammar expects.
- Audio is 16 kHz PCM from the glasses' mic, sent **only while you hold**, capped at 8 seconds.
- Mishearings are mapped back: *soul, sole, Solano* → SOL · *etherium* → ETH · *bit coin* → BTC. Spoken numbers become digits.

</td>
<td valign="top">

```bash
brew install ollama      # or the app from ollama.com
ollama pull llama3.2     # 3B, about 2 GB
ollama serve             # if the app isn't running
```

- **`llama3.2`** (3B). On smaller machines: `OLLAMA_MODEL=llama3.2:1b`.
- **Optional.** The grammar handles every command below; the model runs only when it misses, and drafts one order, limit, stop or alert.
- Temperature 0, a JSON schema, an 8-second timeout, warmed up on server start.
- A draft is dropped unless its coin and every number were actually said.
- Without Ollama the server logs *voice uses the grammar only* and everything else works.

</td>
</tr>
</table>

## Binance Spot testnet

1. Open **[testnet.binance.vision](https://testnet.binance.vision)** and log in with GitHub.
2. **Generate HMAC_SHA256 Key**, name it, copy the **API key** and **secret** (shown once).
3. Add them to `server/.env`:
   ```ini
   EXCHANGE=binance
   BINANCE_KEY=your-testnet-api-key
   BINANCE_SECRET=your-testnet-secret
   ```
4. Check them: `npm run smoke -w server` buys and sells 0.01 ETH on the testnet and prints both order ids.

<details>
<summary><b>Notes on the testnet</b></summary>

<br>

- The testnet account comes with test balances of many coins. Sidecar watches **BTCUSDT, ETHUSDT and SOLUSDT** (change with `SYMBOLS=`); your balances of those coins are your holdings.
- Requests go only to `testnet.binance.vision` (REST) and `stream.testnet.binance.vision` (prices).
- Binance rejects orders below its minimum value (about 10 USDT on these pairs) with its own error, which Sidecar shows as is.
- The testnet resets balances from time to time. If holdings look empty, check the testnet site.

</details>

<details>
<summary><b>Bybit testnet instead</b></summary>

<br>

Create keys at [testnet.bybit.com](https://testnet.bybit.com) (API management, read and trade), then set `EXCHANGE=bybit`, `BYBIT_KEY` and `BYBIT_SECRET`. Sidecar switches the account to one-way mode when it has no positions. Bybit adds shorts and stop-loss orders (*Stop to break even*).

</details>

<details>
<summary><b>Telegram (optional)</b></summary>

<br>

Create a bot with **@BotFather**, put the token in `TELEGRAM_BOT_TOKEN`, restart the server, and send `/start` to your bot. That chat then gets rule hits with *Do it / Skip*, fills and alerts.

</details>

## Real G2 glasses

> [!NOTE]
> Sidecar was built and tested in the **Even Hub simulator**; it has not run on G2 hardware yet. These steps use only the Even Hub tools and settings in this repo.

The glasses run the app inside the Even app on your phone, so the phone must reach your Mac over Wi-Fi.

1. **Find your Mac's address on your Wi-Fi network** (System Settings → Wi-Fi → Details). It's written as `<mac-ip>` below.
2. **Let the server accept the phone** in `server/.env`:
   ```ini
   HOST=0.0.0.0
   SIDECAR_TOKEN=pick-a-long-random-string
   APP_ORIGIN=http://<mac-ip>:5173
   ```
3. **Point the app at the server** in `app/.env.local`:
   ```ini
   VITE_SERVER=ws://<mac-ip>:8787/ws
   VITE_SIDECAR_TOKEN=pick-a-long-random-string
   ```
4. **Start both:** `npm run dev:server` and `npm run dev:app` (Vite already listens on the LAN).
5. **Load it on the glasses:**
   ```bash
   npx evenhub login
   npx evenhub qr --ip <mac-ip> --port 5173
   ```
   Scan the QR code with the Even app (developer mode). The app opens on the G2 and the desk shows on the phone.
6. **Use it:** tap a temple or the R1 ring to act, swipe to move, double tap to flatten, **hold** to talk.

<details>
<summary><b>Install as an app instead of the dev QR</b></summary>

<br>

Add `http://<mac-ip>:8787` to the `network` whitelist in `app/app.json`, then:

```bash
npm run pack -w app                  # builds and writes the .ehpk
npx evenhub create <file>.ehpk       # first upload; later versions: npx evenhub upload <file>.ehpk
```

</details>

## Voice commands

| Say | Does |
|---|---|
| *"buy 0.1 ETH"* · *"long 500 dollars of SOL"* · *"short $300 of ETH"* | Market order |
| *"sell 1 SOL at 70"* · *"sell 1 SOL if it goes to 70"* · *"buy 0.1 ETH when it drops to 1,650"* · *"limit buy $200 of BTC at 60,000"* | Limit order (good till cancelled) |
| *"alert me when SOL goes above 80"* · *"tell me if ETH drops below 1,600"* · *"ping me when BTC hits 70,000"* · *"set an alert for SOL at 80"* | Price alert |
| *"trim ETH by half"* · *"trim a third of SOL"* · *"trim BTC 25 percent"* | Sell part |
| *"close ETH"* · *"flat SOL"* | Sell all / close |
| *"stop ETH at 3100"* · *"move stop to break even on ETH"* | Stop loss (Bybit only) |
| *"away 1 hour, close ETH below 3,100, take half on SOL at 190, alert me when BTC hits 70000"* | Arm away rules |
| *"I'm back"* | Disarm rules, show a summary |
| *"flatten everything"* | Flatten card |
| *"never mind"* · *"status"* | Back to the desk |

## How it's built

```mermaid
flowchart LR
  G2["G2 glasses + R1 ring"] -- BLE --> EA["Even app WebView<br/><b>app/</b><br/>lens renderer · inputs · mic · desk"]
  EA -- WebSocket --> S["<b>server/</b> on your Mac<br/>Node 22 · Fastify · SQLite"]
  S --> EX["Binance Spot testnet<br/>or Bybit testnet"]
  S --> V["whisper.cpp + grammar<br/>+ Ollama drafts"]
  S --> R["rules · decisions · alerts<br/>tilt score (24/7)"]
  S --> TG["Telegram bot"]
```

<details>
<summary><b>When a rule fires</b></summary>

<br>

```mermaid
sequenceDiagram
  participant P as Price feed
  participant S as Sidecar server
  participant L as Both lenses
  participant T as Telegram
  participant X as Binance testnet
  P->>S: ETH 3,098 (below 3,100)
  S->>L: Rule hit · SELL 0.5 ETH · 10s
  S->>T: Same card · Do it / Skip
  alt you tap (or answer in Telegram)
    L->>S: tap
  else no answer in 10 s
    S->>S: run as you said
  end
  S->>X: market sell 0.5 ETH
  X-->>S: order id
  S->>L: Filled · order id
```

</details>

| Package | What's in it |
|---|---|
| `shared/` | Wire types and `renderScreen(view, ctx)`: one pure function draws every lens screen. The glasses, the desk and the landing page all use it. |
| `server/` | Owns all state (SQLite via `node:sqlite`). Fastify + WebSocket, zod-checked routes, bound to `127.0.0.1` with an origin allow-list. |
| `app/` | Vite + Even Hub SDK 0.0.16. Text containers only; the spike in `docs/notes/simulator-spike.md` covers glyphs, gestures and audio. |

Design and plan: `docs/superpowers/specs/` and `docs/superpowers/plans/`.

<details>
<summary><b>Settings (<code>server/.env</code>)</b></summary>

<br>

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

</details>

## Built during the hackathon

Only the `evenhub-templates/minimal` scaffold existed before Nov 23; everything else was built during the hackathon.

<details>
<summary><b>Feature requests for the Even Hub platform</b></summary>

<br>

1. A way to show a short card or alert while another app is in front (rule hits currently rely on Telegram).
2. A reliable foreground/background event so apps can re-sync state.
3. `eventSource` on long-press events, to tell the ring from the temples.
4. A monospace or tabular-number font option for prices.
5. Server push into a backgrounded Even Hub app (WebSockets drop on Android).

</details>

<br>

<div align="center">
<sub>G2 product image by Even Realities. Product names are trademarks of their owners. Testnet only, not financial advice.</sub>
</div>
