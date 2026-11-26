# SDD ledger — plan: docs/superpowers/plans/2026-11-26-sidecar.md
Branch: feat/sidecar from 1f0b587 (main). Executor: native (executing-plans).

## Pre-flight
- T7 consumes `Orders` (T8): Session needs Orders.prepare/startGrace. Ruling: execute T8 before T7 — T7's tests need real Orders — cost if wrong: none (order swap only).
- T12 consumes Orders: timeout path sends without grace. Ruling: Orders exposes `send(order): Promise<PlaceResult>` publicly; startGrace calls it — cost if wrong: small API addition.
- T14 consumes Orders grace: panic is multi-order. Ruling: Orders exposes generic `grace(fn: () => Promise<void>): {cancel(): boolean; endsAt}`; startGrace built on it — cost: none.
- T17 consumes T16 `renderMirror(el, s)`: consistent with T16 file mirror.ts. OK.
- T13 consumes Panic (T14) before it exists. Ruling: T13 receives `panic` as optional dep, wired in T14 — cost: none.
Task 1: complete (commits 1f0b587..1a435f1, spike only, no tests: notes in docs/notes/simulator-spike.md)
Task 1: Ruling: font is proportional — renderScreen must not rely on space-padding for alignment; use separate boxes for right-aligned values — cost if wrong: misaligned numbers on the lens.
Task 2: Ruling: MirrorData.tilt gains `history: number[]` for the Task 16 sparkline — plan T16 needs 30 samples but T2 type lacked them — cost: none.
Task 2: complete (commits 1a435f1..e9df065, tests: npm test -w shared →    Duration  323ms (transform 50ms, setup 0ms, collect 55ms, tests 3ms, environment 0ms, prepare 71ms))
Task 3: Ruling: Store gains sessionRules() and getDecision(); buildHttp gains optional routes hook — needed by mirror (rules incl. fired), Telegram edits, and T16 POST /tilt/unlock — cost: none.
Task 3: complete (commits e9df065..3f54884, tests: npm test -w server →    Duration  508ms (transform 173ms, setup 0ms, collect 303ms, tests 69ms, environment 1ms, prepare 285ms))
Task 4: Ruling: LiveGateway.positionMode returns 'hedge' when there are no positions (Bybit has no read endpoint for mode) and switchToOneWay treats retCode 110025 as success — idempotent switch — cost: an extra API call at boot.
Task 4: Ruling: smoke-bybit (order placement) DEFERRED until the user adds testnet keys to server/.env; public ticker WS verified live (36 ticks/8s) — cost: order path unverified against real Bybit until then.
Task 4: complete (commits 3f54884..396c0cb, tests: npm test -w server →    Duration  623ms (transform 222ms, setup 0ms, collect 468ms, tests 103ms, environment 1ms, prepare 423ms))
Task 5: Ruling: startFeed takes an injectable clock (4th arg) — needed for deterministic tests — cost: none.
Task 5: complete (commits 396c0cb..622519a, tests: npm test -w server →    Duration  1.24s (transform 343ms, setup 0ms, collect 807ms, tests 131ms, environment 1ms, prepare 1.38s))
Task 6: Ruling: decision card shows Decision.note as the rule line (Decision has no RuleSpec) — Decisions (T12) must set note like 'ETH below 3,100, now 3,098' — cost: wording only. Desk layouts split into 'desk', 'desk-empty', 'desk-exit'; exit card = desk index == positions.length.
Task 6: complete (commits 622519a..2846e34, tests: npm test -w shared →    Duration  342ms (transform 87ms, setup 0ms, collect 158ms, tests 27ms, environment 0ms, prepare 114ms))
Task 8: Ruling: send() returns SendResult = PlaceResult & {label, order}; Orders.onSent hook for session/tilt; grace(fn, ms) generic — per pre-flight rulings — cost: none.
Task 8: complete (commits 2846e34..c5bfbf7, tests: npm test -w server →    Duration  821ms (transform 454ms, setup 0ms, collect 954ms, tests 200ms, environment 2ms, prepare 1.11s))
Task 7: Ruling: Session exposes extension points (handlers per view, onHold, onPcm, onDouble, onIdle, away(), mirrorExtra()) and isBlocking() — later tasks plug in without rewriting input() — cost: none. Exit = screen with layout 'exit' sent to lens clients only.
Task 7: complete (commits c5bfbf7..df556e6, tests: npm test -w server →    Duration  1.21s (transform 496ms, setup 0ms, collect 1.45s, tests 330ms, environment 1ms, prepare 1.55s))
Task 9: Ruling: ClientMsg input gains optional `index` (native list selection from listEvent.currentSelectItemIndex); session uses it over its own sel — G2 lists move selection natively — cost: none.
Task 9: Ruling: added BYBIT_MODE=paper (FakeGateway account + live testnet public prices, seeded 0.5 ETH long) so the simulator flow is verifiable before the user adds keys — cost: extra code path, clearly logged at boot.
Task 9: Ruling: browser-mic capture for mirror-only mode moved to Task 10 (only useful with STT) — cost: none.
Task 9: Day-1 checkpoint verified in simulator in PAPER mode (docs/notes/day1-flow.png); real-testnet order-id check DEFERRED until keys.
Task 9: complete (commits df556e6..944568a, tests: npm test →    Duration  318ms (transform 58ms, setup 0ms, collect 70ms, tests 7ms, environment 0ms, prepare 128ms))
Task 10: Ruling: push-to-talk lives in src/voice/capture.ts (wireVoice) using Session.onHold/onPcm rather than inside session.ts; junk filter isJunk() lives in stt/whisper.ts and runs before parsing (Review Focus 4) plus a <0.1 s minimum — cost: none.
Task 10: verified live in simulator: long press → mic audio → whisper → lens "Heard: ..." (jfk sample 11 s transcribed in 1.8 s).
Task 10: complete (commits 944568a..8a2e464, tests: npm test →    Duration  282ms (transform 81ms, setup 0ms, collect 101ms, tests 10ms, environment 0ms, prepare 192ms))
Task 11: Ruling: the LLM may NOT draft `flatten` (or handoffs); real llama3.2 turned "get me out of the ether trade" into flatten-all before this — anti-goal "LLM deciding" — cost: users must say "flatten everything" exactly.
Task 11: Ruling: a handoff with any unparseable rule clause returns null (never silently drop a rule) — cost: user re-says it.
Task 11: Ruling: routing lives in src/voice/route.ts; Session gains onBack hook — cost: none.
Task 11: Found+fixed (Task 9 code): LensDriver stuck after WebView reload (create returns 1) and on hung SDK promises — tests test/driver.test.ts RED→GREEN.
Task 11: dev helpers scripts/say.ts (push-to-talk a WAV over WS) and scripts/peek.mts (print server screen). Acoustic speaker→mic loop unreliable on laptop; e2e verified via say.ts: "Trim Ethereum by half." → confirm SELL 0.25 ETH on lens.
Task 11: complete (commits 8a2e464..74df985, tests: npm test →    Duration  322ms (transform 156ms, setup 0ms, collect 232ms, tests 18ms, environment 1ms, prepare 281ms))
Task 12: Ruling: Rules.disarmAll returns {fired, waiting} summary (plan said ArmedRule[]) — the lens summary needs counts — cost: none.
Task 12: Ruling: wiring lives in src/handoff.ts (wireHandoff); a closed decision shows the next queued one immediately instead of a result card; alert_at rules show a message only (no decision) — cost: no result card between queued decisions (log has it).
Task 12: Ruling: when the grace window ends with a pending decision, onIdle shows the decision right away (skips the result card) — cost: result visible only in the log/mirror.
Task 12: verified live: spoken "away one hour, close ethereum above 1600" → review card → tap → decision "RULE ETH above 1,600.0, now 1,671.0 / doing it in 8s" (docs/notes/day2-handoff.png).
Task 12: complete (commits 74df985..afa048f, tests: npm test →    Duration  317ms (transform 143ms, setup 0ms, collect 211ms, tests 15ms, environment 1ms, prepare 320ms))
Task 13: Ruling: decision message shows the order's notional ("about $1,549") instead of PnL impact — Decision carries no PnL — cost: wording.
Task 13: Ruling: panic is an optional dep (PanicLike: preview(), runWithGrace()) wired in Task 14; fills from tap/voice/panic are also posted; rule fills are reported by editing the decision message — cost: none.
Task 13: manual check with a real bot DEFERRED until the user adds TELEGRAM_BOT_TOKEN.
Task 13: complete (commits afa048f..adf2946, tests: npm test →    Duration  319ms (transform 138ms, setup 0ms, collect 201ms, tests 16ms, environment 1ms, prepare 319ms))
Task 14: Ruling: Panic.preview() is async and reads live positions (plan: sync from a list) so Telegram can call it; Session.startTask(label, fn) reuses the grace view for flatten — cost: none.
Task 14: complete (commits adf2946..e0c4a48, tests: npm test →    Duration  308ms (transform 138ms, setup 0ms, collect 195ms, tests 15ms, environment 1ms, prepare 301ms))
Task 15: Ruling: tuned starting weights so the demo phrase locks: rate ramp 1.2×→1.8× (max 25), loudness 1.3×→2.0× (max 15), phrases 15 each (cap 30), 3× repeated word +10 — spec allowed tuning — cost: false locks if a user naturally speaks fast and loud; lock only blocks opening orders.
Task 15: Ruling: realised PnL estimated at send time (position uPnL × closed fraction) for revenge-sizing; no closed-PnL API call — cost: approximate.
Task 15: Ruling: POST /tilt/unlock route (typed "unlock") added here instead of T16, since it's server code with a test — cost: none.
Task 15: complete (commits e0c4a48..2137d67, tests: npm test →    Duration  326ms (transform 142ms, setup 0ms, collect 207ms, tests 15ms, environment 1ms, prepare 328ms))
Task 16: Ruling: lens mirror uses Instrument Sans (light, pre-wrap) instead of Martian Mono — spike showed the G2 font is proportional and the spec requires the mirror to match the lens — cost: no mono "terminal" flavour; @fontsource/martian-mono not installed.
Task 16: Ruling: MirrorData gains `mode: 'testnet'|'paper'` so the badge is honest; on-screen gesture buttons shown only when no Even bridge — cost: none.
Task 16: verified visually in Chrome at 1440 and 400 px: desk, confirm, filled + chain + activity log.
Task 16: complete (commits 2137d67..388244d, tests: npm test →    Duration  965ms (transform 474ms, setup 0ms, collect 851ms, tests 66ms, environment 1ms, prepare 872ms))
Task 17: Ruling: shared tokens/fonts/lens styles moved to app/src/lens.css; createLens() helper used by both pages; repo and video links are constants in story.ts, hidden while empty (filled in T18) — cost: none.
Task 17: verified visually at 1440 px (pinned lens swaps across 4 steps) and 400 px (stacked list with a lens per step).
Task 17: complete (commits 388244d..04239d8, tests: npm test →    Duration  415ms (transform 264ms, setup 0ms, collect 459ms, tests 54ms, environment 1ms, prepare 630ms))
Task 18: Found+fixed during the scripted demo (each RED→GREEN): LLM invented coins ("close the three" → BTC) → grounded() requires said coin/numbers; no LLM for "away…" text; Whisper commas split handoff clauses → fragment merge; simulator lens mic audio mixed into a mirror client's hold → audio + mic messages only for the holding client; tilt card shown at lock and not overwritten by the retry message.
Task 18: Ruling: demo voice is macOS `say` sent over WS (scripts/demo.ts); tilt line uses rate 340 + gain 2.4 to stand in for shouting — disclosed in the script header — cost: judges may notice the robotic voice.
Task 18: Steps 5–6 (record video, submit) are the user's; .ehpk built (app/out.ehpk, whitelist localhost:8787 → works with the simulator/local server only).
Task 18: complete (commits 04239d8..4aa9aaa, tests: npm test →    Duration  432ms (transform 206ms, setup 0ms, collect 435ms, tests 52ms, environment 1ms, prepare 588ms))
Final: Ruling: re-graded reviewer Minor 4 (rule on a symbol outside SYMBOLS never gets a price feed, so it silently never fires) to Important — a silently dead stop is a money-safety failure — enters the fix pass.
Final review: fresh reviewer (opus) on 1f0b587..4aa9aaa — 2 Critical, 5 Important, 9 Minor.
Final: fixed C1 exchange errors crash server / decision marked run with no order — test/review-fixes.test.ts "C1" (5 tests) RED→GREEN, suite 245/245
Final: fixed C2 unauthenticated LAN socket — "C2" (5 tests) RED→GREEN; Ruling: default bind 127.0.0.1 + origin allow-list + hello gate; token optional (SIDECAR_TOKEN) only for LAN use — cost: LAN setup needs env on both sides.
Final: fixed I1 grace hidden by hold/back/second grace; spoken cancel — "I1" (4 tests) RED→GREEN
Final: fixed I2 open decisions after restart — "I2" (2 tests) RED→GREEN; Ruling: past-deadline decisions are EXPIRED (skipped, notified), not executed — a stale stop firing hours later is worse — cost: an armed rule may not run if the server was down at its deadline.
Final: fixed I3 flipped-side reduce — "I3" (2 tests) RED→GREEN
Final: fixed I4 stale taps — "I4" (2 tests) RED→GREEN (app echoes seq)
Final: fixed I5 Telegram flatten no cancel / stale buttons / blocking — "I5" (4 tests) RED→GREEN; superseded old tests updated to the new contract
Final: fixed M4 (re-graded Important) rule symbol not in feed — "M4" test RED→GREEN
Final: minor (deferred): close_below/above fire immediately if already true at arm time (stop-like; review card has no warning)
Final: minor (deferred): queued reduce_at qty fixed at fire time, may close more than the fraction after a manual trim
Final: minor (deferred): LLM `side` not grounded against buy/sell words (draft + tap + grace mitigate)
Final: minor (deferred): holder disconnect mid-hold leaves listening state until a swipe
Final: minor (deferred): Ollama timeout 8 s vs spec 5 s (cold model needed it)
Final: minor (deferred): Telegram pairing is first /start, not a chat id from .env
Final: minor (deferred): grace/decision timers use real setTimeout, not the injected clock
Final: minor (deferred): away-window end message not shown after a restart
