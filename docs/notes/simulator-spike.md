# Simulator capability spike (2026-11-26, simulator 0.9.5, SDK 0.0.16)

Run: Vite on :5173, `evenhub-simulator http://localhost:5173 --automation-port 9898 --aid coreaudio:BuiltInMicrophoneDevice`.
Note: with npm workspaces the `evenhub-simulator` bin link is not created; run `node node_modules/@evenrealities/evenhub-simulator/bin/index.js` (app script `simulate` does this).

## Glyphs (screenshot: spike-glyphs.png)
- Render: `█ ▒ ▲ ▼ ● ○ · — ± ≥ ≤ $ € % − → │ ■ □`
- Missing (LVGL "glyph dsc. not found", silently dropped): `▓ ░ ✓ ✕ ⏸`
- Font is **proportional**, ~18 px line height; padding with spaces does not align columns. Use separate containers (or a left and right box) when alignment matters.

## Input envelopes
| Gesture (automation action) | Envelope | eventType | eventSource |
|---|---|---|---|
| click | sysEvent | *absent* (= CLICK 0) | 1 |
| double_click | sysEvent | 3 | 1 |
| up | textEvent (capture container) | 1 | — |
| down | textEvent | 2 | — |
| long_press | sysEvent | 9 | absent |
| long_press_release | sysEvent | 10 | absent |
| (app foregrounded) | sysEvent | 4 | absent |

Long-press release **arrives** → push-to-talk as designed (no tap-to-stop fallback needed).
`eventSource` is 1 for click/double in the simulator; absent on long press. Don't depend on it.

## Audio
- `audioControl(true)` after LONG_PRESS → `audioEvent.audioPcm` frames of **3200 bytes every ~100 ms** (16 kHz s16le mono), real mic data (non-zero).
- `audioControl(false)` resolved `false` but frames stopped. Treat the return value as advisory.
- PCM arrives in console JSON as a number array; in code it's a `Uint8Array`.
