import type { Intent, ParseResult } from '@sidecar/shared'
import type { Config } from '../config'
import { isJunk } from '../stt/whisper'
import { normalize } from './normalize'
import { matchGrammar } from './grammar'
import { llmDraft } from './llm'

/** Grammar first; the local LLM only drafts when the grammar misses and the utterance looks like real speech. */
export async function parse(text: string, cfg: Pick<Config, 'ollamaUrl' | 'ollamaModel'>, fetchFn: typeof fetch = fetch): Promise<ParseResult> {
  const none: ParseResult = { text, intent: null, source: 'none' }
  if (isJunk(text)) return none
  const norm = normalize(text)
  const g = matchGrammar(norm)
  if (g) return { text, intent: g, source: 'grammar' }
  if (norm.split(' ').length < 2) return none
  if (/^(i m |i am )?(going |stepping )?(away|leaving)\b/.test(norm)) return none // handoffs come from the grammar only
  const d = await llmDraft(text, cfg, fetchFn)
  return d && grounded(d, norm) ? { text, intent: d, source: 'llm' } : none
}

/** An LLM draft may only use a coin and numbers the trader actually said. */
export function grounded(i: Intent, norm: string): boolean {
  const tokens = norm.split(' ')
  const said = new Set(tokens.filter(t => /^\d+(\.\d+)?$/.test(t)).map(Number))
  if ('symbol' in i && !tokens.includes(i.symbol)) return false
  for (const n of [('qty' in i ? i.qty : undefined), ('usd' in i ? i.usd : undefined), ('price' in i && typeof i.price === 'number' ? i.price : undefined)]) {
    if (n !== undefined && !said.has(n)) return false
  }
  if (i.kind === 'reduce' && i.fraction !== 1 && !/\b(half|third|quarter|percent)\b/.test(norm)) return false
  return true
}
