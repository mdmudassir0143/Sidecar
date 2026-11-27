const UNITS: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
}
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, k: 1000 }

const ALIASES: Record<string, string> = {
  eth: 'ETH', ether: 'ETH', ethereum: 'ETH', etherium: 'ETH', ethe: 'ETH', eath: 'ETH', ethereal: 'ETH',
  btc: 'BTC', bitcoin: 'BTC', bitcoins: 'BTC',
  sol: 'SOL', solana: 'SOL', soul: 'SOL', sole: 'SOL', solano: 'SOL', salana: 'SOL', solona: 'SOL', solanna: 'SOL',
  doge: 'DOGE', dogecoin: 'DOGE', xrp: 'XRP', ripple: 'XRP', bnb: 'BNB', ada: 'ADA', cardano: 'ADA',
  avax: 'AVAX', link: 'LINK', chainlink: 'LINK', ton: 'TON', sui: 'SUI', arb: 'ARB', hype: 'HYPE',
}

/** Maps a spoken coin name (or "ETH", "ETHUSDT") to a USDT perp symbol, else null. */
export function toSymbol(word: string): string | null {
  const w = word.toLowerCase().replace(/usdt$/, '')
  const c = ALIASES[w]
  return c ? `${c}USDT` : null
}

const isNumWord = (t: string) => t in UNITS || t in TENS || t in SCALES || /^\d+(\.\d+)?$/.test(t)

/** Collapses a run of number tokens ("three thousand one hundred", "zero point one", "3 thousand") into digits. */
function collapseNumbers(tokens: string[]): string[] {
  const out: string[] = []
  let i = 0
  while (i < tokens.length) {
    const t = tokens[i]
    const startsNumber = isNumWord(t) && !(t === 'k') || ((t === 'a' || t === 'an') && tokens[i + 1] in SCALES)
    if (!startsNumber) {
      out.push(t)
      i++
      continue
    }
    let total = 0
    let current = 0
    let any = false
    let decimals = ''
    while (i < tokens.length) {
      const w = tokens[i]
      if ((w === 'a' || w === 'an') && tokens[i + 1] in SCALES && !any) { current = 1; any = true; i++; continue }
      if (/^\d+(\.\d+)?$/.test(w)) { current += Number(w); any = true; i++; continue }
      if (w in UNITS) { current += UNITS[w]; any = true; i++; continue }
      if (w in TENS) { current += TENS[w]; any = true; i++; continue }
      if (w === 'hundred' && any) { current = (current || 1) * 100; i++; continue }
      if ((w === 'thousand' || w === 'k') && any) { total += (current || 1) * 1000; current = 0; i++; continue }
      if (w === 'and' && any && i + 1 < tokens.length && (tokens[i + 1] in UNITS || tokens[i + 1] in TENS)) { i++; continue }
      if (w === 'point' && any) {
        i++
        while (i < tokens.length && (tokens[i] in UNITS || /^\d$/.test(tokens[i]))) {
          decimals += tokens[i] in UNITS ? String(UNITS[tokens[i]]) : tokens[i]
          i++
        }
        break
      }
      break
    }
    const value = total + current
    out.push(decimals ? `${value}.${decimals}` : String(value))
  }
  return out
}

/** Lower-cases, strips punctuation, turns numbers into digits and coins into symbols. Clause commas become " , ". */
export function normalize(text: string): string {
  let s = text.toLowerCase()
  s = s.replace(/(\d),(?=\d{3}\b)/g, '$1') // 3,100 → 3100
  s = s.replace(/\$\s?(\d+(?:\.\d+)?)/g, '$1 dollars')
  s = s.replace(/(\d+(?:\.\d+)?)\s?%/g, '$1 percent')
  s = s.replace(/\bbit coins?\b/g, 'bitcoin') // Whisper sometimes splits the word
  s = s.replace(/[’']/g, ' ')
  s = s.replace(/(\d)\.(?!\d)/g, '$1') // sentence-final dot after a number
  s = s.replace(/,/g, ' , ')
  s = s.replace(/[^a-z0-9.,\s-]/g, ' ').replace(/-/g, ' ')
  s = s.replace(/\.(?!\d)/g, ' ')
  const tokens = collapseNumbers(s.split(/\s+/).filter(Boolean))
  return tokens.map(t => toSymbol(t) ?? t).join(' ')
}
