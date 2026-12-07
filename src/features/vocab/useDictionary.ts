import { useQuery } from '@tanstack/react-query'
import { dictionaryService } from '@/lib/vocabService'
import { lookupKey, type DictEntry } from '../../../server/src/utils/dictionaryRules'

const CHUNK = 200 // server limit per request

/** Dictionary entries for these words, keyed by lookupKey. Empty map while loading / on error. */
export function useDictionaryEntries(words: string[]) {
  const key = words.map(lookupKey).join('\n')
  const query = useQuery({
    queryKey: ['dictionary', key],
    enabled: words.length > 0,
    staleTime: Infinity,
    queryFn: async () => {
      const chunks: string[][] = []
      for (let i = 0; i < words.length; i += CHUNK) chunks.push(words.slice(i, i + CHUNK))
      const results = (await Promise.all(chunks.map((c) => dictionaryService.lookup(c)))).flat()
      return new Map<string, DictEntry>(results.map((r) => [lookupKey(r.word), { us: r.us, uk: r.uk, pos: r.pos }]))
    },
  })
  return { entries: query.data ?? new Map<string, DictEntry>(), loading: query.isFetching, error: query.error }
}
