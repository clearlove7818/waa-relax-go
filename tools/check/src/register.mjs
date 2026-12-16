// G23: formal documents and customer-facing pages use the written register.
// Hits from dictionary/register.yaml are always non-blocking warnings for context review.
import { asciiQuotePairs, isCodeFile, isJsonFile } from './extract.mjs';

const EVERY_SCOPE = new Set(['俚语', '比喻']);
const HAS_HAN = /[\u4e00-\u9fff]/;
const CHINESE_QUOTES = /“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|『[^』\n]*』/g;
const blank = (s) => ' '.repeat(s.length);

/**
 * Determine G23 scope by profile and file type.
 * JSON stays protected-json (null). 'formal' checks all register types; 'interface' checks slang and metaphors only.
 */
export function registerScope(profile, path = '') {
  if (isJsonFile(path)) return null;
  if (profile === 'for-document') return 'formal';
  if (profile !== 'for-web-dev') return null;
  const interfaceStrings = isCodeFile(path) && !/\.html?$/i.test(path);
  return interfaceStrings ? 'interface' : 'formal';
}

export function compileRegister(entries = [], scope) {
  if (!scope) return [];
  return entries
    .filter((entry) => scope === 'formal' || EVERY_SCOPE.has(entry.type))
    .flatMap((entry) => entry.word.split(' / ').map((word) => ({ entry, word: word.trim() })))
    .sort((a, b) => b.word.length - a.word.length);
}

function excepted(text, index, word, exceptions = []) {
  return exceptions.some((longer) => {
    for (let at = longer.indexOf(word); at >= 0; at = longer.indexOf(word, at + 1)) {
      if (index - at >= 0 && text.startsWith(longer, index - at)) return true;
    }
    return false;
  });
}

function maskChineseAsciiQuotes(text) {
  if (!text.includes('"')) return text;
  const pairs = asciiQuotePairs(text);
  let out = '';
  let last = 0;
  for (const pair of pairs) {
    if (HAS_HAN.test(pair.text)) {
      out += text.slice(last, pair.index) + blank(pair.text);
      last = pair.index + pair.text.length;
    }
  }
  return last === 0 ? text : out + text.slice(last);
}

/** Return [{ index, match, entry }] sorted by position; overlapping hits keep the longer word. */
export function registerHits(source, compiled, { chineseQuotesMasked = false } = {}) {
  if (!compiled.length) return [];
  // Mask Chinese quotes before pairing ASCII quotes so a stray " inside 「」 cannot pair outside.
  let text = chineseQuotesMasked ? source : source.replace(CHINESE_QUOTES, blank);
  text = maskChineseAsciiQuotes(text);
  const hits = [];
  for (const { entry, word } of compiled) {
    if (!word) continue;
    for (let index = text.indexOf(word); index >= 0; index = text.indexOf(word, index + 1)) {
      const end = index + word.length;
      if (excepted(text, index, word, entry.except)) continue;
      if (hits.some((hit) => index < hit.index + hit.match.length && end > hit.index)) continue;
      hits.push({ index, match: word, entry });
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}
