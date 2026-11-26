import type { ParseResult } from '@sidecar/shared'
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
  const d = await llmDraft(text, cfg, fetchFn)
  return d ? { text, intent: d, source: 'llm' } : none
}
