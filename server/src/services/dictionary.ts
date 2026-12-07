/**
 * Reads data/dictionary.tsv.gz (built by scripts/buildDictionary.ts) — on the first lookup,
 * not at start-up, so the server answers Render's health check at once after waking up.
 * ~236 000 lines kept as raw strings (~30 MB); a line is parsed only when asked for.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { parseDictLine, resolveEntry, type DictEntry } from '../utils/dictionaryRules.js'

// src/services → server/data ; dist/services → server/data
const DATA_FILE = path.resolve(import.meta.dirname, '../../data/dictionary.tsv.gz')

let lines: Map<string, string> | null = null

function load(): Map<string, string> {
  if (lines) return lines
  const text = zlib.gunzipSync(fs.readFileSync(DATA_FILE)).toString('utf8')
  const map = new Map<string, string>()
  for (const line of text.split('\n')) {
    const tab = line.indexOf('\t')
    if (tab > 0) map.set(line.slice(0, tab), line)
  }
  lines = map
  return map
}

function get(key: string): DictEntry | undefined {
  const line = load().get(key)
  return line ? parseDictLine(line)?.[1] : undefined
}

/** Pronunciation + part of speech for what was typed; empty fields when unknown. */
export function lookupWord(text: string): DictEntry {
  return resolveEntry(text, get)
}
