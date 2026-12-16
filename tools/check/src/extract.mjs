// Turns a file into text segments to check. Each segment keeps its position in the file.

const CJK = /[\u4e00-\u9fff]/;
const DISABLE = 'stc-disable-next-line';

const mask = (s) => s.replace(/[^\r\n]/g, ' ');
const INLINE_CODE_RE = /(`+)[\s\S]*?\1/g;
const MD_IMAGE_BANG_RE = /!(?=\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\]))/g;
const MD_LINK_TARGET_RE = /\]\([^)]*\)/g;
const BARE_URL_RE = /https?:\/\/(?:[A-Za-z0-9._~:%+-]+|\[[0-9A-Fa-f:]+\])(?::\d+)?(?:[/?#][^\s<>"'()[\]\u3000-\u303f\uff00-\uffef]*)?/g;
const INLINE_COMMENT_RE = /<!--.*?-->/g;
const BRACE_VAR_RE = /\{[^{}]*\}/g;
const PATH_LITERAL_RE = /(?<=^|[\s([（"'“‘「『：:,;、，；。])(?:\.{0,2}\/|~\/|\/)[A-Za-z0-9_\u4e00-\u9fff./%?=&#+\-]+/g;

const VOID_HTML_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);
const RAW_HTML_TAGS = new Set(['script', 'style']);
const TAG_ABORT_CHARS = ';),?+&|';
const IDENT_BEFORE_LT = /[A-Za-z0-9_$)]/;
const TS_GENERIC_HEAD_RE = /^(?:const\s+)?[A-Za-z_$][\w$]*(?:\s+(?:extends|in)\b|\s*=|\s*,)/;

const HTML_TAGS_RE = /<[A-Za-z][\w:-]*(?:\s+[^\s<>"'=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>"'=]+))?)*\s*\/?>/g;
const HTML_ATTRS_RE = /(\s+[^\s<>"'=]+\s*=\s*)(["'])([\s\S]*?)\2/g;
const HTML_ENTITY_RE = /^&(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]+);/;

const LIST_ITEM_RE = /^ {0,3}(?:[-+*]|\d+[.)])\s+/;
const INDENTED_LIST_RE = /^(?: {4,}|\t+)(?:[-+*]|\d+[.)])\s+/;
const ATX_HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;

const protectLiterals = (text) => text
  .replace(INLINE_CODE_RE, mask)
  .replace(MD_IMAGE_BANG_RE, ' ')
  .replace(MD_LINK_TARGET_RE, (s) => ']' + mask(s.slice(1)))
  .replace(BARE_URL_RE, mask)
  .replace(INLINE_COMMENT_RE, mask)
  .replace(BRACE_VAR_RE, mask)
  .replace(PATH_LITERAL_RE, mask);

// Adapted from STC's syntax-quote masking; metadata remains fully protected here.
// Unquoted HTML5 attribute values exclude quotes ([^\s<>"'=]+) to prevent exponential backtracking.
function markdownQuotationLines(text) {
  if (!text.includes('<')) return null;
  let out = '';
  let last = 0;
  let changed = false;
  HTML_TAGS_RE.lastIndex = 0;
  let tag;
  while ((tag = HTML_TAGS_RE.exec(text))) {
    const rawTag = tag[0];
    if (!rawTag.includes('"') && !rawTag.includes("'")) continue;
    let localChanged = false;
    const masked = rawTag.replace(HTML_ATTRS_RE, (_m, prefix, _q, value) => {
      localChanged = true;
      return `${prefix} ${value} `;
    });
    if (localChanged) {
      out += text.slice(last, tag.index) + masked;
      last = tag.index + rawTag.length;
      changed = true;
    }
  }
  if (!changed) return null;
  out += text.slice(last);
  return out.split(/\r?\n/);
}

/** Markdown and plain text: skip code, URLs, comments, and rule-doc bad examples (lines with ✗). */
export function segmentsFromMarkdown(text) {
  const segments = [];
  const quotationLines = markdownQuotationLines(text);
  let fence = null;
  let inComment = false;
  let skipNext = false;
  let frontmatter = false;
  let inList = false;
  const headingStack = [];
  let headingTexts = null;
  const rawLines = text.split(/\r?\n/);
  for (let i = 0; i < rawLines.length; i += 1) {
    const raw = rawLines[i];
    const trimmed = raw.trim();
    if (i === 0 && trimmed === '---') { frontmatter = true; inList = false; continue; }
    if (frontmatter) { if (trimmed === '---' || trimmed === '...') frontmatter = false; continue; }
    if (fence) {
      const close = trimmed.match(/^(`+|~+)\s*$/);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      continue;
    }
    const open = trimmed.replace(/^(?:[-+*]|\d+[.)])\s+/, '').match(/^(?:(`{3,})[^`]*$|(~{3,}))/);
    if (open) {
      fence = open[1] ?? open[2];
      inList = false;
      continue;
    }

    let lineSource = raw;
    if (inComment) {
      const end = lineSource.indexOf('-->');
      if (end === -1) continue;
      inComment = false;
      lineSource = mask(lineSource.slice(0, end + 3)) + lineSource.slice(end + 3);
    }
    if (/^\s*<!--.*stc-disable-next-line.*-->\s*$/.test(lineSource)) {
      skipNext = true;
      continue;
    }
    if (skipNext) {
      skipNext = false;
      continue;
    }
    if (lineSource.includes('✗')) {
      inList = false;
      continue;
    }
    if (lineSource.includes('<!--')) {
      const probe = lineSource.replace(INLINE_CODE_RE, mask).replace(INLINE_COMMENT_RE, mask);
      const openAt = probe.indexOf('<!--');
      if (openAt !== -1) {
        inComment = true;
        lineSource = lineSource.slice(0, openAt) + mask(lineSource.slice(openAt));
      }
    }
    if (!lineSource.trim()) {
      inList = false;
      continue;
    }
    if (/^\s*\[[^\]]+\]:\s*\S+/.test(lineSource)) {
      inList = false;
      continue;
    }
    if (/^\s*>/.test(lineSource)) {
      inList = false;
      continue;
    }
    if (/^\s*(?: {4}|\t)/.test(lineSource)) {
      if (!(inList && INDENTED_LIST_RE.test(lineSource))) {
        inList = false;
        continue;
      }
    } else {
      inList = LIST_ITEM_RE.test(lineSource);
    }

    const headingMatch = ATX_HEADING_RE.exec(lineSource);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = (headingMatch[2] ?? '')
        .replace(INLINE_COMMENT_RE, '')
        .replace(/[ \t]+#+[ \t]*$/, '')
        .trim();
      while (headingStack.length && headingStack.at(-1).level >= level) headingStack.pop();
      headingStack.push({ level, text: headingText });
      headingTexts = headingStack.map((item) => item.text);
    }

    const line = protectLiterals(lineSource);
    if (CJK.test(line)) {
      const segment = { line: i + 1, col: 1, text: line };
      if (headingMatch) segment.markdownHeading = true;
      if (headingTexts) segment.headings = headingTexts;
      const qLine = quotationLines?.[i];
      if (qLine !== undefined && qLine !== raw) {
        let quotationText = '';
        for (let col = 0; col < line.length; col += 1) {
          quotationText += qLine[col] !== raw[col] ? ' ' : line[col];
        }
        if (quotationText !== line) segment.quotationText = quotationText;
      }
      segments.push(segment);
    }
  }
  return segments;
}

/** Code files: keep string literals and JSX text that contain Chinese; skip comments. */
export function segmentsFromCode(text) {
  const segments = [];
  let line = 1;
  let col = 1;
  let disabledLine = -1;
  let i = 0;
  let braceDepth = 0;
  let jsxDepth = 0;
  const tagStack = [];

  const inTag = () => tagStack.length > 0 && tagStack.at(-1).braceDepth === braceDepth;

  const advance = (ch) => {
    if (ch === '\n') {
      line += 1;
      col = 1;
    } else {
      col += 1;
    }
  };
  const push = (startLine, startCol, value) => {
    if (CJK.test(value) && startLine !== disabledLine) segments.push({ line: startLine, col: startCol, text: protectLiterals(value) });
  };

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      const comment = text.slice(i, end === -1 ? text.length : end);
      if (comment.includes(DISABLE)) disabledLine = line + 1;
      col += comment.length;
      i += comment.length;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const comment = text.slice(i, end === -1 ? text.length : end + 2);
      if (comment.includes(DISABLE)) disabledLine = line + comment.split('\n').length;
      for (let k = 0; k < comment.length; k += 1) advance(comment[k]);
      i += comment.length;
      continue;
    }
    if (ch === '<' && text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      const comment = text.slice(i, end === -1 ? text.length : end + 3);
      if (comment.includes(DISABLE)) disabledLine = line + comment.split('\n').length;
      for (let k = 0; k < comment.length; k += 1) advance(comment[k]);
      i += comment.length;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const startLine = line;
      const startCol = col;
      advance(ch);
      i += 1;
      let chunkStart = i;
      let chunks = null;
      while (i < text.length && text[i] !== ch) {
        if (text[i] === '\\') {
          if (!chunks) chunks = [];
          if (i > chunkStart) chunks.push(text.slice(chunkStart, i));
          chunks.push(mask(text.slice(i, i + 2)));
          advance(text[i]);
          advance(text[i + 1] ?? '');
          i += 2;
          chunkStart = i;
          continue;
        }
        if (ch === '`' && text[i] === '$' && text[i + 1] === '{') {
          if (!chunks) chunks = [];
          if (i > chunkStart) chunks.push(text.slice(chunkStart, i));
          const start = i;
          advance(text[i++]);
          advance(text[i++]);
          let depth = 1;
          while (i < text.length) {
            if (text[i] === '{') depth += 1;
            if (text[i] === '}') depth -= 1;
            advance(text[i]);
            i += 1;
            if (depth === 0) break;
          }
          chunks.push(mask(text.slice(start, i)));
          chunkStart = i;
          continue;
        }
        if (ch !== '`' && text[i] === '\n') break;
        advance(text[i]);
        i += 1;
      }
      const value = chunks ? (i > chunkStart ? chunks.push(text.slice(chunkStart, i)) : null, chunks.join('')) : text.slice(chunkStart, i);
      if (i < text.length && text[i] === ch) {
        advance(ch);
        i += 1;
      }
      push(startLine, startCol + 1, value);
      continue;
    }
    if (ch === '{') {
      braceDepth += 1;
      advance(ch);
      i += 1;
      continue;
    }
    if (ch === '}') {
      while (tagStack.length && tagStack.at(-1).braceDepth === braceDepth) tagStack.pop();
      if (braceDepth > 0) braceDepth -= 1;
      advance(ch);
      i += 1;
      continue;
    }
    if (ch === '<' && !inTag()) {
      const prev = text[i - 1] ?? '';
      if (next === '>') {
        tagStack.push({ braceDepth, closing: false, name: '' });
      } else if (next === '/' && (text[i + 2] === '>' || /[A-Za-z]/.test(text[i + 2] ?? ''))) {
        const nameMatch = text.slice(i + 2, i + 40).match(/^[A-Za-z][\w:.-]*/);
        tagStack.push({ braceDepth, closing: true, name: (nameMatch?.[0] ?? '').toLowerCase() });
      } else if (/[A-Za-z]/.test(next ?? '') && !IDENT_BEFORE_LT.test(prev)) {
        const ahead = text.slice(i + 1, i + 80);
        if (!TS_GENERIC_HEAD_RE.test(ahead)) {
          const nameMatch = ahead.match(/^[A-Za-z][\w:.-]*/);
          tagStack.push({ braceDepth, closing: false, name: (nameMatch?.[0] ?? '').toLowerCase() });
        }
      }
      advance(ch);
      i += 1;
      continue;
    }
    if (inTag()) {
      if (ch === '>') {
        const tag = tagStack.pop();
        const selfClosing = !tag.closing && text[i - 1] === '/';
        let canScanJsxText = false;
        if (RAW_HTML_TAGS.has(tag.name)) {
          canScanJsxText = false;
        } else if (tag.closing) {
          if (jsxDepth > 0) jsxDepth -= 1;
          canScanJsxText = jsxDepth > 0;
        } else if (!selfClosing) {
          if (!VOID_HTML_TAGS.has(tag.name)) jsxDepth += 1;
          canScanJsxText = !VOID_HTML_TAGS.has(tag.name) || jsxDepth > 0;
        }
        if (canScanJsxText) {
          const startLine = line;
          const startCol = col + 1;
          let j = i + 1;
          while (j < text.length) {
            const c = text[j];
            if (c === '&') {
              const ent = HTML_ENTITY_RE.exec(text.slice(j, j + 40));
              if (ent) { j += ent[0].length; continue; }
            }
            if (c === '<' || c === '{' || c === '}' || c === ';') break;
            j += 1;
          }
          const value = text.slice(i + 1, j);
          if (CJK.test(value) && text[j] === '<') {
            push(startLine, startCol, value);
            for (let k = i; k < j; k += 1) advance(text[k]);
            i = j;
            continue;
          }
        }
        advance(ch);
        i += 1;
        continue;
      }
      if (TAG_ABORT_CHARS.includes(ch)) {
        tagStack.pop();
      }
    }
    advance(ch);
    i += 1;
  }
  return segments;
}

const afterDigit = (line, i) => {
  const code = line.charCodeAt(i - 1);
  return code >= 48 && code <= 57;
};
// 12"，or 12" at line end: a digit before the quote and no letter or digit after it.
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const inchLike = (line, i) => afterDigit(line, i) && !LETTER_OR_DIGIT.test(line[i + 1] ?? '');

// Pairs ASCII double quotes left to right, omitting `skip`. An inch-like mark never opens a pair but may close one ("版本 2").
function pairLine(line, marks, skip) {
  const pairs = [];
  let open = -1;
  for (const i of marks) {
    if (i === skip) continue;
    if (open >= 0) {
      pairs.push([open, i]);
      open = -1;
    } else if (!inchLike(line, i)) open = i;
  }
  return pairs;
}

/**
 * Pair ASCII double quotes left to right on each line so two English quotations
 * do not mis-pair across Chinese text between them. On odd-count lines, try each
 * post-digit quote as an inch mark and pick the pairing with the fewest leftovers.
 */
export function asciiQuotePairs(source) {
  if (!source.includes('"')) return [];
  const result = [];
  let start = 0;
  for (const line of source.split('\n')) {
    if (line.includes('"')) {
      const marks = [];
      for (let pos = line.indexOf('"'); pos !== -1; pos = line.indexOf('"', pos + 1)) marks.push(pos);
      const score = (pairs, skip) => (marks.length - (skip >= 0 ? 1 : 0) - 2 * pairs.length) * 2
        + (pairs.some(([a, b]) => a < skip && skip < b) ? 1 : 0);
      let best = pairLine(line, marks, -1);
      if (marks.length % 2) {
        let bestScore = score(best, -1);
        for (const skip of marks) {
          if (!afterDigit(line, skip)) continue;
          const pairs = pairLine(line, marks, skip);
          const s = score(pairs, skip);
          if (s < bestScore) {
            best = pairs;
            bestScore = s;
            if (bestScore === 0) break;
          }
        }
      }
      for (const [a, b] of best) result.push({ index: start + a, text: line.slice(a, b + 1) });
    }
    start += line.length + 1;
  }
  return result;
}

export function isJsonFile(path) {
  return /\.json$/i.test(path);
}

export function isCodeFile(path) {
  return /\.(tsx?|jsx?|mjs|cjs|vue|svelte|astro|html?)$/i.test(path);
}
