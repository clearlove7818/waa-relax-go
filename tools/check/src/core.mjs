// Derived from Daimonia STC (MIT); style findings are review evidence, never rewrite instructions.
import { readFileSync } from 'node:fs';
import { buildJitHints, issueAdvice } from './advice.mjs';
import { asciiQuotePairs, segmentsFromCode, segmentsFromMarkdown, isCodeFile, isHtmlFile, isJsxFile, isJsonFile } from './extract.mjs';
import { antiEchoCandidates, isRecordFile, isRecordHeading } from './anti-echo.mjs';
import { compileRegister, registerHits, registerScope } from './register.mjs';
import { parseSimpleYamlList } from './yaml.mjs';

export const PROFILES = ['for-chat', 'for-document', 'for-web-dev', 'for-instruction-writing'];
export const STYLES = ['relax-go', 'tech-doc'];
export const QUOTES = ['auto', 'curly', 'corner', 'preserve'];
export const REGISTERS = ['auto', 'formal', 'interface', 'none'];

const TYPE_RULE = {
  虚动词: 'G4',
  程度词: 'G5',
  模糊量词: 'G5',
  含糊动词: 'G5',
  营销词: 'G6',
  行话: 'G6',
  套话: 'G6',
  口号句式: 'G7',
  翻译腔: 'G3',
  冗余: 'G3',
  强度词: 'I1',
};

const MAX_SENTENCE = 40;
const CJK = '\\u4e00-\\u9fff';
const HAS_CJK = new RegExp(`[${CJK}]`);
const G19_RE = new RegExp(`[${CJK}](?=[A-Za-z0-9])|[A-Za-z0-9](?=[${CJK}])`, 'g');
const CHINESE_QUOTES_RE = /“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|『[^』\n]*』/g;
const W1_RE = /他们|她们|它们|咱们|(?<!其)[他她它](?!们)/g;
const D1_RE = /(?<!其)[他她它]们?/g;
const I2_RE = /必须(?:尽量|尽可能|考虑|避免)/g;
const C3_RE = /[！!]/g;
const WRONG_QUOTES_CURLY = /[「」『』]/g;
const WRONG_QUOTES_CORNER = /[“”‘’]/g;
const SENTENCE_SPLIT_RE = /[。！？；|\n]/;
const USES_NIN_RE = /您/;
const USES_NI_RE = /(?<!迷)你(?!们)/;
const TOPIC_HEADING_HASH_RE = /^ {0,3}#{1,6}[ \t]+/;
const TOPIC_HEADING_NUM_RE = /^[ \t]*(?:(?:[（(](?:\d+|[一二三四五六七八九十]+)[）)]|第[ \t]*(?:\d+|[一二三四五六七八九十]+)[ \t]*(?:部分|[章节篇])|(?:\d+(?:\.\d+)*|[一二三四五六七八九十]+)[.、)）])[ \t]*|(?:\d+(?:\.\d+)*|[一二三四五六七八九十]+)[ \t]+)+/;
const TOPIC_HEADING_OBJECT_RE = /[\u4e00-\u9fffA-Za-z]/;
const TOPIC_HEADING_VERB_RE = /^(?:优化|提升|改善)$/;
const TOPIC_HEADING_TAIL_RE = /^(?:评估|计划|方案|指南|手册)(?:[ \t]+#+)?[ \t]*$/;
const TOPIC_HEADING_CLAIM_RE = /(?:已|正在|显著|大幅|明显|全面|彻底|有效|成功|自动|持续|不断|进一步|如何|怎样|怎么)/;
const ELLIPSIS_RE = /(?<=[\u4e00-\u9fff])[ \t]?(\.{3})(?![.\w/>\]])/g;
const ALNUM_RE = /[A-Za-z0-9]/;
const ASCII_LETTER_RE = /[A-Za-z]/;

function ellipsisGuidance(corner) {
  const [o, c] = corner ? ['「', '」'] : ['“', '”'];
  return {
    message: `中文正文中的省略号宜使用${o}……${c}而非${o}...${c}`,
    advice: {
      title: `中文省略号宜用${o}……${c}`,
      reason: `GB/T 15834 规范中文省略号为六点${o}……${c}，而非三个半角句点${o}...${c}。`,
      suggestion: `可编辑中文正文改为${o}……${c}；代码、命令参数、固定原话或英文缩写保持原样。`,
    },
  };
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const blank = (s) => ' '.repeat(s.length);

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

function maskCjkPairs(text, pairs) {
  if (!pairs?.length) return text;
  let out = '';
  let last = 0;
  for (const pair of pairs) {
    if (HAS_CJK.test(pair.text)) {
      out += text.slice(last, pair.index) + blank(pair.text);
      last = pair.index + pair.text.length;
    }
  }
  return last === 0 ? text : out + text.slice(last);
}

function maskChineseSingleQuotes(text) {
  if (!text.includes("'")) return text;
  const lines = text.split('\n');
  let changed = false;
  for (let li = 0; li < lines.length; li += 1) {
    const line = lines[li];
    if (!line.includes("'")) continue;
    let open = -1;
    let out = '';
    let last = 0;
    for (let i = 0; i < line.length; i += 1) {
      if (line[i] !== "'") continue;
      const prevAlnum = i > 0 && ALNUM_RE.test(line[i - 1]);
      const nextLetter = i + 1 < line.length && ASCII_LETTER_RE.test(line[i + 1]);
      if (open === -1) {
        if (!prevAlnum) open = i;
      } else {
        if (prevAlnum && nextLetter) continue;
        const span = line.slice(open, i + 1);
        if (HAS_CJK.test(span)) {
          out += line.slice(last, open) + blank(span);
          last = i + 1;
        }
        open = -1;
      }
    }
    if (last > 0) {
      lines[li] = out + line.slice(last);
      changed = true;
    }
  }
  return changed ? lines.join('\n') : text;
}

const avoidCompileCache = new WeakMap();
const registerCompileCache = new WeakMap();

const readDictionaryYaml = (name) => {
  const url = new URL(`../../../dictionary/${name}.yaml`, import.meta.url);
  return deepFreeze(parseSimpleYamlList(readFileSync(url, 'utf8'), `dictionary/${name}.yaml`));
};

export function loadDictionary() {
  const dict = {
    avoid: readDictionaryYaml('avoid'),
    register: readDictionaryYaml('register'),
  };
  let recommendedCache;
  Object.defineProperty(dict, 'recommended', {
    enumerable: true,
    configurable: true,
    get() {
      if (recommendedCache === undefined) recommendedCache = readDictionaryYaml('recommended');
      return recommendedCache;
    },
  });
  return dict;
}

function compileAvoidForProfile(avoidList, profile) {
  let byProfile = Array.isArray(avoidList) ? avoidCompileCache.get(avoidList) : null;
  if (byProfile?.has(profile)) return byProfile.get(profile);

  const literalMap = new Map();
  const specials = [];
  for (const entry of avoidList ?? []) {
    if (entry.profiles?.length && !entry.profiles.includes(profile)) continue;
    const rule = entry.type === '人称代词' ? (profile === 'for-web-dev' ? 'W1' : 'D1') : TYPE_RULE[entry.type] ?? 'G3';
    for (let alt of entry.avoid.split(' / ')) {
      alt = alt.replace(/（[^）]*）/g, '').trim();
      alt = alt.split(' + ')[0].trim();
      if (!alt) continue;
      if (alt.startsWith('不是 X')) {
        specials.push({ entry, rule, pattern: /不是[^。！？\n]{1,30}?而是/g });
      } else if (alt.includes('……')) {
        const [head, tail] = alt.split('……');
        specials.push({ entry, rule, pattern: new RegExp(`${escape(head)}[^。！？\\n]{0,30}?${escape(tail)}`, 'g') });
      } else if (alt === '进行') {
        specials.push({ entry, rule, pattern: /进行(?!中)/g });
      } else if (alt === '应') {
        // Modal 应 only: skip 应用、对应、响应、应对 and the like, and 不应 (its own entry).
        specials.push({ entry, rule, pattern: /(?<![不对相响适回供答呼反])应(?![用对答急聘该当变])/g });
      } else if (alt === '务必') {
        // Nouns ending in 务 followed by 必须 are standard requirements.
        specials.push({ entry, rule, pattern: /务必(?!须)/g });
      } else if (alt === '不要') {
        // Skip common non-modal compounds such as 不要求 and 不要紧.
        specials.push({ entry, rule, pattern: /不要(?!求|紧)/g });
      } else {
        literalMap.set(alt, { entry, rule });
      }
    }
  }
  const literalKeys = [...literalMap.keys()].sort((a, b) => b.length - a.length);
  const literalRe = literalKeys.length ? new RegExp(literalKeys.map(escape).join('|'), 'g') : null;
  const compiled = { literalRe, literalMap, specials };

  if (Array.isArray(avoidList)) {
    if (!byProfile) {
      byProfile = new Map();
      avoidCompileCache.set(avoidList, byProfile);
    }
    byProfile.set(profile, compiled);
  }
  return compiled;
}

function getCompiledRegister(registerList, scope) {
  if (!scope) return [];
  if (!Array.isArray(registerList)) return compileRegister(registerList, scope);
  let byScope = registerCompileCache.get(registerList);
  if (byScope?.has(scope)) return byScope.get(scope);
  const compiled = compileRegister(registerList, scope);
  if (!byScope) {
    byScope = new Map();
    registerCompileCache.set(registerList, byScope);
  }
  byScope.set(scope, compiled);
  return compiled;
}

function detectProfile(path) {
  const base = path.split(/[\\/]/).pop() ?? '';
  if (/^(AGENTS|CLAUDE|SKILL)\.md$/i.test(base)) return 'for-instruction-writing';
  if (isCodeFile(base)) return 'for-web-dev';
  return 'for-document';
}

function segmentsFor(path, text) {
  if (isJsonFile(path)) return [];
  return isCodeFile(path) ? segmentsFromCode(text, { jsx: isJsxFile(path), html: isHtmlFile(path) }) : segmentsFromMarkdown(text);
}

export function quoteStyle(style = 'relax-go', quotes = 'auto') {
  return quotes === 'auto' ? (style === 'tech-doc' ? 'corner' : 'curly') : quotes;
}

function locate(segment, index) {
  if (!segment.text.includes('\n')) return { line: segment.line, col: segment.col + index };
  const before = segment.text.slice(0, index);
  const newlines = before.split('\n').length - 1;
  if (newlines === 0) return { line: segment.line, col: segment.col + index };
  return { line: segment.line + newlines, col: index - before.lastIndexOf('\n') };
}

function previewStart(text, maxCodePoints = 12) {
  let end = 0;
  let count = 0;
  while (end < text.length && count < maxCodePoints) {
    const cp = text.codePointAt(end);
    end += cp > 0xffff ? 2 : 1;
    count += 1;
  }
  return text.slice(0, end);
}

function sentenceLength(sentence) {
  let count = 0;
  let inWord = false;
  for (let i = 0; i < sentence.length; i += 1) {
    const c = sentence.charCodeAt(i);
    if (c >= 0x4e00 && c <= 0x9fff) {
      count += 1;
      inWord = false;
    } else if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
      if (!inWord) {
        count += 1;
        inWord = true;
      }
    } else {
      inWord = false;
    }
  }
  return count;
}

function isTopicHeading(original, segment, profile, rule, match, index) {
  if (profile !== 'for-document' || !segment.markdownHeading || rule !== 'G5' || !TOPIC_HEADING_VERB_RE.test(match)) {
    return false;
  }
  const rawPrefix = (original.rawText ?? original.text).slice(0, index);
  const objectText = rawPrefix
    .replace(TOPIC_HEADING_HASH_RE, '')
    .replace(/<[^>]*>/g, '')
    .replace(/`/g, '')
    .replace(TOPIC_HEADING_NUM_RE, '');
  return TOPIC_HEADING_OBJECT_RE.test(objectText)
    && TOPIC_HEADING_TAIL_RE.test(segment.text.slice(index + match.length))
    && !TOPIC_HEADING_CLAIM_RE.test(objectText);
}

/** Returns a sorted list of issues: { line, col, rule, level, message, match }. */
function lintSegments(segments, profile, dictionary, { style = 'relax-go', quotes = 'auto', register = registerScope(profile), record = false } = {}) {
  const issues = [];
  const { literalRe, literalMap, specials } = compileAvoidForProfile(dictionary.avoid, profile);
  const registerWords = getCompiledRegister(dictionary.register, register);
  const chosenQuotes = quoteStyle(style, quotes);
  const wrongQuotes = chosenQuotes === 'curly' ? WRONG_QUOTES_CURLY : WRONG_QUOTES_CORNER;
  const quoteSuggestion = chosenQuotes === 'corner' ? '可编辑中文按当前约定使用「」和嵌套『』。' : '可编辑中文按当前约定使用“”和嵌套‘’。';
  const ellipsis = ellipsisGuidance(chosenQuotes === 'corner' || (chosenQuotes === 'preserve' && style === 'tech-doc'));

  const add = (segment, index, rule, level, message, match, entry, advice, kind) => {
    const lexicon = entry
      ? (entry.avoid !== undefined ? { avoid: entry.avoid, type: entry.type } : { word: entry.word, type: entry.type })
      : undefined;
    const resolvedAdvice = advice && advice.title !== undefined && advice.reason !== undefined && advice.suggestion !== undefined
      ? advice
      : { ...issueAdvice(rule, message, entry, match, { style }), ...(advice ?? {}) };
    issues.push({
      ...locate(segment, index), rule, level, message, match,
      ...resolvedAdvice,
      ...(lexicon ? { lexicon } : {}),
      ...(kind ? { kind } : {}),
    });
  };
  const scan = (segment, regex, fn, text = segment.text) => {
    regex.lastIndex = 0;
    let m;
    while ((m = regex.exec(text))) fn(m);
  };

  let usesNi = false;
  let usesNin = false;

  for (const original of segments) {
    // Both Chinese quote families protect mentions; selected typography is checked separately.
    const maskedText = original.text.replace(CHINESE_QUOTES_RE, blank);
    const segment = { ...original, text: maskedText };
    const quoteSource = original.quotationText ?? original.text;
    const quotePairs = quoteSource.includes('"') ? asciiQuotePairs(quoteSource) : null;
    let maskedQuoteText;
    const getMaskedQuoteText = () => {
      if (maskedQuoteText === undefined) {
        maskedQuoteText = original.quotationText !== undefined
          ? original.quotationText.replace(CHINESE_QUOTES_RE, blank)
          : maskedText;
      }
      return maskedQuoteText;
    };

    if (literalRe) {
      scan(segment, literalRe, (m) => {
        const { entry, rule } = literalMap.get(m[0]);
        if (isTopicHeading(original, segment, profile, rule, m[0], m.index)) return;
        add(segment, m.index, rule, 'warning', `${entry.type}：${entry.why}。请核对语境，参考写法：${entry.use}`, m[0], entry);
      });
    }
    for (const { entry, rule, pattern } of specials) {
      scan(segment, pattern, (m) =>
        add(segment, m.index, rule, 'warning', `${entry.type}：${entry.why}。请核对语境，参考写法：${entry.use}`, m[0], entry),
      );
    }

    if (registerWords.length) {
      // Pass quotationText (HTML attribute quotes already masked) with Chinese quotes masked so G23 checks HTML attribute prose.
      for (const hit of registerHits(getMaskedQuoteText(), registerWords, { chineseQuotesMasked: true })) {
        add(segment, hit.index, 'G23', 'warning', `${hit.entry.type}：${hit.entry.why}。推荐写法：${hit.entry.use}`, hit.match, hit.entry);
      }
    }

    if (profile === 'for-web-dev') {
      scan(segment, W1_RE, (m) =>
        add(segment, m.index, 'W1', 'warning', '界面代词可能指代不清；核对对象、固定文本和项目称呼后决定是否写名称', m[0]),
      );
      if (!usesNin && USES_NIN_RE.test(segment.text)) usesNin = true;
      if (!usesNi && USES_NI_RE.test(segment.text)) usesNi = true;
    }
    if (profile === 'for-document') {
      scan(segment, D1_RE, (m) =>
        add(segment, m.index, 'D1', 'warning', '文档代词可能指代不清；核对上下文与固定引用后决定是否写名称', m[0]),
      );
    }
    if (profile === 'for-instruction-writing') {
      scan(segment, I2_RE, (m) =>
        add(segment, m.index, 'I2', 'warning', '可能混用要求与推荐；先确认原强度，不擅自升级或改变权限', m[0]),
      );
    }
    if (profile === 'for-chat') {
      scan(segment, C3_RE, (m) => add(segment, m.index, 'C3', 'error', '对话里不得使用感叹号', m[0]));
    }

    const inRecord = record || Boolean(original.headings?.some(isRecordHeading));
    for (const candidate of antiEchoCandidates(segment.text, profile, { record: inRecord, rawText: original.rawText ?? original.text })) {
      add(segment, candidate.index, 'G20', 'warning', candidate.message, candidate.match,
        undefined, candidate.suggestion ? { suggestion: candidate.suggestion } : undefined, candidate.kind);
    }

    if (chosenQuotes !== 'preserve') {
      scan(original, wrongQuotes, (m) =>
        add(original, m.index, 'G17', 'error', `与本次 ${chosenQuotes} 引号约定不同；固定引用或项目约定使用 --quotes 覆盖`, m[0], undefined,
          { title: '引号与选定约定不一致', reason: '这是显式选择的排版约定，不是普遍语言错误。', suggestion: quoteSuggestion + '固定引文保持原样，可用 --quotes preserve 单独复核。' }),
      );
    }
    if (quotePairs) {
      for (const pair of quotePairs) {
        if (HAS_CJK.test(pair.text)) {
          add(original, pair.index, 'G17', 'warning', '可编辑中文中的直引号需按项目与引用约定确认', pair.text, undefined,
            { title: '中文直引号待确认', reason: '可能是固定文本或机器字面量，不自动替换。', suggestion: chosenQuotes === 'preserve' ? '保持既有引文约定；先确认是否可编辑。' : quoteSuggestion });
        }
      }
    }
    if (segment.text.includes('...')) {
      const ellipsisBase = getMaskedQuoteText();
      const ellipsisPairs = ellipsisBase === quoteSource
        ? quotePairs
        : (ellipsisBase.includes('"') ? asciiQuotePairs(ellipsisBase) : null);
      const ellipsisText = maskChineseSingleQuotes(maskCjkPairs(ellipsisBase, ellipsisPairs));
      scan(segment, ELLIPSIS_RE, (m) => {
        add(original, m.index + m[0].length - 3, 'G17', 'warning', ellipsis.message, '...', undefined, ellipsis.advice);
      }, ellipsisText);
    }
    scan(original, G19_RE, (m) =>
      add(segment, m.index, 'G19', 'warning', '中文与英文、数字之间宜空一格', m[0] + original.text[m.index + 1]),
    );

    let start = 0;
    for (const part of original.text.split(SENTENCE_SPLIT_RE)) {
      const length = sentenceLength(part);
      if (length > MAX_SENTENCE) {
        add(original, start, 'G12', 'warning', `这一句 ${length} 个字，宜不超过 ${MAX_SENTENCE} 个字；这不是截断上限`, previewStart(part.trim(), 12) + '……');
      }
      start += part.length + 1;
    }
  }

  if (usesNi && usesNin) {
    const message = '所查文字混用“你”和“您”；核对项目称呼，未验证全站一致性';
    issues.push({
      line: segments[0]?.line ?? 1, col: 1, rule: 'W2', level: 'warning', message, match: '你 / 您',
      ...issueAdvice('W2', message, undefined, '你 / 您', { style }),
    });
  }

  return issues.sort((a, b) => a.line - b.line || a.col - b.col);
}

export function lintText(text, { path = 'stdin.md', profile, dictionary = loadDictionary(), style = 'relax-go', quotes = 'auto', register = 'auto', jit = false } = {}) {
  const chosen = profile ?? detectProfile(path);
  if (!PROFILES.includes(chosen)) throw new Error(`未知场景：${chosen}`);
  if (!STYLES.includes(style)) throw new Error(`未知风格：${style}`);
  if (!QUOTES.includes(quotes)) throw new Error(`未知引号约定：${quotes}`);
  if (!REGISTERS.includes(register)) throw new Error(`未知语体检查范围：${register}`);
  const cleanText = String(text).replace(/^\ufeff/, '');
  const lines = cleanText.split(/\r?\n/);
  const segments = segmentsFor(path, cleanText);
  const effectiveRegister = isJsonFile(path)
    ? null
    : (register === 'auto' ? registerScope(chosen, path) : (register === 'none' ? null : register));
  const issues = lintSegments(segments, chosen, dictionary, {
    style,
    quotes,
    register: effectiveRegister,
    record: isRecordFile(path),
  }).map((issue) => ({
    ...issue, context: lines[issue.line - 1] ?? '',
  }));
  return {
    profile: chosen, style, quotes: quoteStyle(style, quotes), issues,
    extraction: { kind: isJsonFile(path) ? 'protected-json' : isCodeFile(path) ? 'code-strings' : 'markdown-visible', segments: segments.length, rendered: false },
    ...(jit === true ? { jit: buildJitHints(segments, issues, chosen, dictionary) } : {}),
  };
}
