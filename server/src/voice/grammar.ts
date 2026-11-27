import type { Intent, RuleSpec } from '@sidecar/shared'

// Works on the output of normalize(): lower-case words, digits, symbols like ETHUSDT, " , " separators.
const SYM = '([A-Z0-9]+USDT)'
const NUM = '(\\d+(?:\\.\\d+)?)'
const FRACTION = '(half|a third|one third|a quarter|one quarter|' + NUM + ' percent)'

function fraction(word: string): number {
  if (word === 'half') return 0.5
  if (word.endsWith('third')) return 1 / 3
  if (word.endsWith('quarter')) return 0.25
  return Number(word.replace(' percent', '')) / 100
}

const re = (s: string) => new RegExp(s)

const N = '\\d+(?:\\.\\d+)?'
const TRIGGER = '(?:at |for |(?:if|when|once) (?:it )?(?:(?:goes|gets|hits|reaches|rises|drops|falls|trades|is) )?(?:(?:up|down) )?(?:(?:to|above|below|over|under|at) )?)'
// Alerts, the way people say them and Whisper writes them: "alert me when SOL goes above $80",
// "set an alert for the SOL price at 80", "remind me when SOL falls below 70", "alert SOL above 80".
const ALERT_LEAD = '(?:please )?(?:(?:set|create|add|make|put|place)(?: up)? (?:an? )?(?:price )?alert(?: for| on)?|alert(?: me)?|ping(?: me)?|tell me|notify(?: me)?|warn(?: me)?|let me know|remind me|give me a heads up)(?: when| if| once| that)?'
const ALERT_VERB = '(?:(?:is|goes|gets|trades|moves|rises|climbs|jumps|drops|falls|dips|sinks)(?: back)?(?: up| down)?(?: above| over| below| under| to| at| past| beyond| through)?|above|over|below|under|at|hits|reaches|touches|crosses|gets to)'
const ALERT = new RegExp(`^${ALERT_LEAD} (?:the )?(?<sym>[A-Z0-9]+USDT)(?: price)? (?<verb>${ALERT_VERB}) (?<price>${N})(?: dollars?| usdt| bucks)?$`)
const alertDir = (verb: string) => /above|over|up|rises|climbs|jumps|past|beyond/.test(verb) ? 'above' : /below|under|down|drops|falls|dips|sinks/.test(verb) ? 'below' : 'touch'
const LIMIT = new RegExp(
  `^(?:(?:place |put in |set )?(?:a )?limit )?(?<side>buy|long|go long|sell|short|go short)(?: limit)? (?<amt>${N})(?<dollars> dollars?(?: worth)?(?: of)?| of)? (?<sym>[A-Z0-9]+USDT)(?: limit)? ${TRIGGER}(?<price>${N})(?: limit)?$`,
)

function matchOrder(s: string): Intent | null {
  let m: RegExpMatchArray | null

  if (/^(cancel|never ?mind|forget it|no|stop listening)$/.test(s)) return { kind: 'cancel' }
  if (/^(status|desk|show (me )?(my )?positions?)$/.test(s)) return { kind: 'status' }
  if (/^(i m back|i am back|im back|back|back at (my )?desk)$/.test(s)) return { kind: 'back' }
  if (/^((flatten|close|flat|exit) (everything|all|all positions|it all)|panic|flatten)$/.test(s)) return { kind: 'flatten' }

  // Alerts: alert me when SOLUSDT goes above 80 · tell me if ETHUSDT drops below 1600 · ping me when BTCUSDT hits 70000
  if ((m = s.match(ALERT))) {
    const { sym, verb, price } = m.groups!
    return { kind: 'alert', symbol: sym, dir: alertDir(verb), price: Number(price) }
  }

  if ((m = s.match(re(`^move ${NUM}( dollars)?( usdt)?( from (the )?funding( account)?)? to (the )?trading( account)?$`)))) {
    return { kind: 'transfer', usd: Number(m[1]) }
  }

  // Limits: sell 1 SOLUSDT at 70 · sell 1 SOLUSDT if it goes to 70 · buy 0.1 ETHUSDT when it drops to 1650 · limit buy 200 dollars of BTCUSDT at 60000
  if ((m = s.match(LIMIT))) {
    const { side, amt, dollars, sym, price } = m.groups!
    const s2 = /buy|long/.test(side) ? 'Buy' : 'Sell'
    const amount = Number(amt)
    return dollars ? { kind: 'limit', symbol: sym, side: s2, usd: amount, price: Number(price) } : { kind: 'limit', symbol: sym, side: s2, qty: amount, price: Number(price) }
  }

  // buy 0.1 ETHUSDT · long 500 dollars of SOLUSDT · short 300 dollars worth of ETHUSDT
  if ((m = s.match(re(`^(buy|long|go long|sell|short|go short) ${NUM}( dollars?( worth)?( of)?| of)? ${SYM}$`)))) {
    const side = /buy|long/.test(m[1]) ? 'Buy' : 'Sell'
    const amount = Number(m[2])
    return m[3]?.includes('dollar') ? { kind: 'open', symbol: m[6], side, usd: amount } : { kind: 'open', symbol: m[6], side, qty: amount }
  }

  // trim ETHUSDT by half · trim a third of SOLUSDT · trim BTCUSDT 25 percent
  if ((m = s.match(re(`^(trim|reduce|cut|take off) ${SYM} (by )?${FRACTION}$`)))) {
    return { kind: 'reduce', symbol: m[2], fraction: fraction(m[4]) }
  }
  if ((m = s.match(re(`^(trim|reduce|cut|take off) ${FRACTION} (of|off) (my )?${SYM}( position)?$`)))) {
    return { kind: 'reduce', symbol: m[6], fraction: fraction(m[2]) }
  }

  // close ETHUSDT · flat SOLUSDT · close my ETHUSDT position
  if ((m = s.match(re(`^(close|flat|flatten|exit|get out of) (my |the )?${SYM}( position| trade)?$`)))) {
    return { kind: 'reduce', symbol: m[3], fraction: 1 }
  }

  // stop ETHUSDT at 3100 · set stop on ETHUSDT to 3100
  if ((m = s.match(re(`^(set |move )?(my )?stop( loss)?( for| on)? ${SYM} (at|to) ${NUM}$`)))) {
    return { kind: 'set_stop', symbol: m[5], price: Number(m[7]) }
  }
  if ((m = s.match(re(`^(set |move )?(my )?stop( loss)? (to |at )?break ?even (on|for) ${SYM}$`)))) {
    return { kind: 'set_stop', symbol: m[6], price: 'breakeven' }
  }
  if ((m = s.match(re(`^(move )?${SYM} stop (to |at )?break ?even$`)))) {
    return { kind: 'set_stop', symbol: m[2], price: 'breakeven' }
  }
  return null
}

function matchRule(clause: string): RuleSpec | null {
  const s = clause.replace(/^(and|then|also|please)\s+/, '').trim()
  let m: RegExpMatchArray | null
  if ((m = s.match(re(`^(close|exit|flat) (my )?${SYM}( position)? (if |when )?(it )?(drops |falls |goes |trades )?(below|under) ${NUM}$`)))) {
    return { kind: 'close_below', symbol: m[3], price: Number(m[9]) }
  }
  if ((m = s.match(re(`^(close|exit|flat) (my )?${SYM}( position)? (if |when )?(it )?(goes |rises |trades )?(above|over) ${NUM}$`)))) {
    return { kind: 'close_above', symbol: m[3], price: Number(m[9]) }
  }
  if ((m = s.match(re(`^(take|trim|sell) ${FRACTION}( profit)? (on|of) ${SYM} (at|above) ${NUM}$`)))) {
    return { kind: 'reduce_at', symbol: m[6], price: Number(m[8]), fraction: fraction(m[2]) }
  }
  if ((m = s.match(re(`^(alert|ping|tell) (me )?(if |when )?${SYM} (hits|reaches|is at|at|crosses) ${NUM}$`)))) {
    return { kind: 'alert_at', symbol: m[4], price: Number(m[6]) }
  }
  return null
}

const RULE_START = /^(also |please )?(close|exit|flat|take|trim|sell|alert|ping|tell)\b/

function matchHandoff(s: string): Intent | null {
  const m = s.match(re(`^(i m |i am )?(going |stepping )?(away|out|leaving)( for)? (an?|${NUM}) (hours?|minutes?|mins?)\\b(.*)$`))
  if (!m) return null
  const n = m[5] === 'a' || m[5] === 'an' ? 1 : Number(m[6])
  const minutes = /^h/.test(m[7]) ? n * 60 : n
  // Whisper scatters commas inside clauses ("close ETH, below, 1678"): a fragment that doesn't start a new rule joins the previous one.
  const clauses: string[] = []
  for (const part of m[8].split(/ , | and | then /).map(c => c.replace(/^,\s*|\s*,$/g, '').trim()).filter(c => c && c !== ',')) {
    if (clauses.length && !RULE_START.test(part)) clauses[clauses.length - 1] += ` ${part}`
    else clauses.push(part)
  }
  const rules: RuleSpec[] = []
  for (const c of clauses) {
    const r = matchRule(c.replace(/^,\s*/, ''))
    if (!r) return null // an unparsed rule must never be silently dropped
    rules.push(r)
  }
  return rules.length ? { kind: 'handoff', minutes, rules } : null
}

/** Deterministic command grammar. Returns null when nothing matches exactly. */
export function matchGrammar(norm: string): Intent | null {
  const s = norm.trim()
  return matchHandoff(s) ?? matchOrder(s.replace(/\s*,\s*/g, ' ').replace(/\s+/g, ' ').trim())
}
