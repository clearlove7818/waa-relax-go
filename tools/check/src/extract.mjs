// Turns a file into text segments to check. Each segment keeps its position in the file.

const CJK = /[\u4e00-\u9fff]/;
const DISABLE = 'stc-disable-next-line';

const mask = (s) => s.replace(/[^\r\n]/g, ' ');
const MD_IMAGE_BANG_RE = /!(?=\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\]))/g;
const MD_LINK_TARGET_RE = /\]\([^)]*\)/g;
const BARE_URL_RE = /https?:\/\/(?:[A-Za-z0-9._~:%+-]+|\[[0-9A-Fa-f:]+\])(?::\d+)?(?:[/?#][^\s<>"'()[\]\u2000-\u206f\u3000-\u303f\uff00-\uffef]*)?/g;
const INLINE_COMMENT_RE = /<!--.*?-->/g;
const BRACE_VAR_RE = /\{[^{}]*\}/g;
const PATH_LITERAL_RE = /(?<=^|[\s([（"'“‘「『：:,;、，；。=|])(?:\.{0,2}\/|~\/|\/)[A-Za-z0-9_\u4e00-\u9fff./%?=&#+\-]+/g;

const VOID_HTML_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);
const RAW_HTML_TAGS = new Set(['script', 'style']);
const TAG_ABORT_CHARS = ';),?+&|';
const IDENT_BEFORE_LT = /[A-Za-z0-9_$)\]]/;
const TS_DECL_BEFORE_LT_RE = /(?:^|[^\w$])(?:function(?:\s*\*)?(?:\s+[A-Za-z_$][\w$]*)?|class(?:\s+[A-Za-z_$][\w$]*)?|new)\s*$/;
const TS_GENERIC_HEAD_RE = /^(?:const\s+)?[A-Za-z_$][\w$]*(?:\s+(?:extends|in)\b|\s*=|\s*,)/;
const TS_SINGLE_GENERIC_RE = /^(?:const\s+)?[A-Za-z_$][\w$]*\s*>\s*\(/;
const RAW_CLOSE_RE = /^<\/(script|style)\s*>/i;
const REGEX_PREV_PUNCT = new Set([
  '(', '[', '{', '}', ',', ';', ':', '=', '?', '!', '&', '|', '^', '~', '*', '%', '<', '>', '+', '-',
]);
const REGEX_KEYWORDS = new Set([
  'return', 'case', 'throw', 'delete', 'void', 'typeof', 'in', 'instanceof',
  'new', 'of', 'yield', 'await', 'else', 'do', 'export', 'default',
]);
const REGEX_PAREN_KEYWORDS = new Set(['if', 'while', 'for', 'with']);

const HTML_TAGS_RE = /<[A-Za-z][\w:-]*(?:\s+[^\s<>"'=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>"'=]+))?)*\s*\/?>/g;
const HTML_ATTRS_RE = /(\s+[^\s<>"'=]+\s*=\s*)(["'])([\s\S]*?)\2/g;

const LIST_MARKER_RE = /^([ \t]*)([-+*]|\d+[.)])([ \t]+)(.*)$/;
const FENCE_OPEN_RE = /^(?:(`{3,})[^`]*$|(~{3,}))/;
const FENCE_CLOSE_RE = /^(`+|~+)[ \t]*$/;
const BAD_EXAMPLE_RE = /^\s*(?:(?:[-+*]|\d+[.)])\s+)?✗/;
const ATX_HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
const SETEXT_UNDERLINE_RE = /^ {0,3}(=+|-+)[ \t]*$/;
const NON_HEADING_RULE_RE = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,}|[=\-*_]+[ \t]*)$/;

function maskInlineCode(text) {
  if (!text.includes('`')) return text;
  let out = '';
  let last = 0;
  let i = 0;
  const n = text.length;
  while (i < n) {
    const tick = text.indexOf('`', i);
    if (tick === -1) break;
    let runEnd = tick;
    while (runEnd < n && text[runEnd] === '`') runEnd += 1;
    const runLen = runEnd - tick;
    let closeEnd = -1;
    let scan = runEnd;
    while (scan < n) {
      const nextTick = text.indexOf('`', scan);
      if (nextTick === -1) break;
      let nextEnd = nextTick;
      while (nextEnd < n && text[nextEnd] === '`') nextEnd += 1;
      if (nextEnd - nextTick === runLen) {
        closeEnd = nextEnd;
        break;
      }
      scan = nextEnd;
    }
    if (closeEnd !== -1) {
      out += text.slice(last, tick) + mask(text.slice(tick, closeEnd));
      last = closeEnd;
      i = closeEnd;
    } else {
      i = runEnd;
    }
  }
  return last === 0 ? text : out + text.slice(last);
}

const protectNonInlineLiterals = (text) => text
  .replace(MD_IMAGE_BANG_RE, ' ')
  .replace(MD_LINK_TARGET_RE, (s) => ']' + mask(s.slice(1)))
  .replace(BARE_URL_RE, mask)
  .replace(BRACE_VAR_RE, mask)
  .replace(PATH_LITERAL_RE, mask);

const protectLiterals = (text) => protectNonInlineLiterals(
  maskInlineCode(text).replace(INLINE_COMMENT_RE, mask),
);

function visualWidth(str, startCol = 0) {
  let col = startCol;
  for (let i = 0; i < str.length; i += 1) {
    col += str[i] === '\t' ? 4 - (col % 4) : 1;
  }
  return col - startCol;
}

function leadingIndent(line) {
  let col = 0;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === ' ') col += 1;
    else if (ch === '\t') col += 4 - (col % 4);
    else break;
  }
  return col;
}

function parseListItem(line, listStack) {
  if (NON_HEADING_RULE_RE.test(line)) return null;
  const m = LIST_MARKER_RE.exec(line);
  if (!m) return null;
  const markerIndent = visualWidth(m[1], 0);
  let parentIndent = 0;
  for (let k = listStack.length - 1; k >= 0; k -= 1) {
    if (listStack[k] <= markerIndent) {
      parentIndent = listStack[k];
      break;
    }
  }
  if (markerIndent > parentIndent + 3) return null;
  const afterMarkerCol = markerIndent + m[2].length;
  const spaceWidth = visualWidth(m[3], afterMarkerCol);
  const contentIndent = afterMarkerCol + (spaceWidth > 4 ? 1 : spaceWidth);
  return { markerIndent, extraSpaceAfterMarker: spaceWidth - 1, contentIndent, rest: m[4] };
}

// Single-pass left-to-right Markdown inline scanner: whichever opens first (`...` or <!--) wins.
// Code spans close only at an exact-length backtick run (CommonMark §6.1) and are masked in codeMasked only,
// leaving commentMaskedRaw intact for rawText provenance while HTML comments are masked in both.
function scanMarkdownInline(lineSource) {
  if (!lineSource.includes('`') && !lineSource.includes('<!--')) {
    return { commentMaskedRaw: lineSource, codeMasked: lineSource, openedComment: false };
  }
  const n = lineSource.length;
  let rawOut = '';
  let rawLast = 0;
  let codeOut = '';
  let codeLast = 0;
  let openedComment = false;
  let i = 0;

  while (i < n) {
    const ch = lineSource[i];
    if (ch === '`') {
      let runEnd = i;
      while (runEnd < n && lineSource[runEnd] === '`') runEnd += 1;
      const runLen = runEnd - i;
      let closeEnd = -1;
      let scan = runEnd;
      while (scan < n) {
        const nextTick = lineSource.indexOf('`', scan);
        if (nextTick === -1) break;
        let nextEnd = nextTick;
        while (nextEnd < n && lineSource[nextEnd] === '`') nextEnd += 1;
        if (nextEnd - nextTick === runLen) {
          closeEnd = nextEnd;
          break;
        }
        scan = nextEnd;
      }
      if (closeEnd !== -1) {
        codeOut += lineSource.slice(codeLast, i) + mask(lineSource.slice(i, closeEnd));
        codeLast = closeEnd;
        i = closeEnd;
      } else {
        i = runEnd;
      }
      continue;
    }
    if (ch === '<' && lineSource.startsWith('<!--', i)) {
      const end = lineSource.indexOf('-->', i + 4);
      if (end === -1) {
        const maskedTail = mask(lineSource.slice(i));
        rawOut += lineSource.slice(rawLast, i) + maskedTail;
        rawLast = n;
        codeOut += lineSource.slice(codeLast, i) + maskedTail;
        codeLast = n;
        openedComment = true;
        break;
      }
      const closeEnd = end + 3;
      const maskedComment = mask(lineSource.slice(i, closeEnd));
      rawOut += lineSource.slice(rawLast, i) + maskedComment;
      rawLast = closeEnd;
      codeOut += lineSource.slice(codeLast, i) + maskedComment;
      codeLast = closeEnd;
      i = closeEnd;
      continue;
    }
    i += 1;
  }

  const commentMaskedRaw = rawLast === 0 ? lineSource : rawOut + lineSource.slice(rawLast);
  const codeMasked = codeLast === 0 ? lineSource : codeOut + lineSource.slice(codeLast);
  return { commentMaskedRaw, codeMasked, openedComment };
}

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

/** Markdown and plain text: skip code, URLs, comments, and rule-doc bad examples (lines starting with ✗). */
export function segmentsFromMarkdown(text) {
  text = text.replace(/^\ufeff/, '');
  const segments = [];
  const quotationLines = markdownQuotationLines(text);
  let fence = null;
  let inComment = false;
  let skipNext = false;
  let frontmatter = false;
  const listStack = [];
  const headingStack = [];
  let headingTexts = null;
  let pendingSetext = null;
  const popListTo = (indent) => {
    while (listStack.length && indent < listStack.at(-1)) listStack.pop();
  };
  const pushHeading = (level, headingText) => {
    while (headingStack.length && headingStack.at(-1).level >= level) headingStack.pop();
    headingStack.push({ level, text: headingText });
    headingTexts = headingStack.map((item) => item.text);
  };
  const rawLines = text.split(/\r?\n/);
  for (let i = 0; i < rawLines.length; i += 1) {
    const raw = rawLines[i];
    const trimmed = raw.trim();
    if (i === 0 && trimmed === '---') { frontmatter = true; listStack.length = 0; pendingSetext = null; continue; }
    if (frontmatter) { if (trimmed === '---' || trimmed === '...') frontmatter = false; continue; }
    if (fence) {
      const closeIndent = leadingIndent(raw);
      if (closeIndent <= fence.maxCloseIndent) {
        const close = FENCE_CLOSE_RE.exec(raw.replace(/^[ \t]*/, ''));
        if (close && close[1][0] === fence.ch && close[1].length >= fence.len) fence = null;
      }
      continue;
    }

    let lineSource = raw;
    let closedCommentHere = false;
    if (inComment) {
      const end = lineSource.indexOf('-->');
      if (end === -1) continue;
      inComment = false;
      closedCommentHere = true;
      lineSource = mask(lineSource.slice(0, end + 3)) + lineSource.slice(end + 3);
    }

    if (!closedCommentHere && trimmed) {
      const rawIndent = leadingIndent(raw);
      const listItem = parseListItem(raw, listStack);
      if (listItem && listItem.extraSpaceAfterMarker <= 3) {
        const open = FENCE_OPEN_RE.exec(listItem.rest);
        if (open) {
          popListTo(listItem.markerIndent);
          if (listStack.at(-1) !== listItem.contentIndent) listStack.push(listItem.contentIndent);
          fence = {
            ch: open[1] ? '`' : '~',
            len: (open[1] ?? open[2]).length,
            maxCloseIndent: listItem.contentIndent + 3,
          };
          pendingSetext = null;
          continue;
        }
      } else {
        let effectiveListIndent = 0;
        for (let k = listStack.length - 1; k >= 0; k -= 1) {
          if (listStack[k] <= rawIndent) {
            effectiveListIndent = listStack[k];
            break;
          }
        }
        if (rawIndent <= effectiveListIndent + 3) {
          const open = FENCE_OPEN_RE.exec(raw.replace(/^[ \t]*/, ''));
          if (open) {
            popListTo(rawIndent);
            fence = {
              ch: open[1] ? '`' : '~',
              len: (open[1] ?? open[2]).length,
              maxCloseIndent: effectiveListIndent + 3,
            };
            pendingSetext = null;
            continue;
          }
        }
      }
    }

    if (/^\s*<!--(?:(?!-->).)*stc-disable-next-line(?:(?!-->).)*-->\s*$/.test(lineSource)) {
      skipNext = true;
      pendingSetext = null;
      continue;
    }
    const skipped = skipNext;
    if (skipNext) skipNext = false;

    const { commentMaskedRaw, codeMasked, openedComment } = scanMarkdownInline(lineSource);
    if (openedComment) inComment = true;

    if (BAD_EXAMPLE_RE.test(commentMaskedRaw)) {
      listStack.length = 0;
      pendingSetext = null;
      continue;
    }
    if (!commentMaskedRaw.trim()) {
      if (trimmed) popListTo(leadingIndent(raw));
      pendingSetext = null;
      continue;
    }
    if (!closedCommentHere && /^\s*\[[^\]]+\]:\s*\S+/.test(commentMaskedRaw)) {
      listStack.length = 0;
      pendingSetext = null;
      continue;
    }
    if (!closedCommentHere && /^\s*>/.test(commentMaskedRaw)) {
      popListTo(leadingIndent(raw));
      pendingSetext = null;
      continue;
    }

    if (!closedCommentHere) {
      const indent = leadingIndent(raw);
      const listItem = parseListItem(commentMaskedRaw, listStack);
      if (listItem) {
        popListTo(listItem.markerIndent);
        if (listStack.at(-1) !== listItem.contentIndent) listStack.push(listItem.contentIndent);
      } else {
        popListTo(indent);
        const listContentIndent = listStack.at(-1) ?? 0;
        if (indent >= listContentIndent + 4) {
          pendingSetext = null;
          continue;
        }
      }
    }

    if (!closedCommentHere && pendingSetext) {
      const setextMatch = SETEXT_UNDERLINE_RE.exec(commentMaskedRaw);
      if (setextMatch) {
        const level = setextMatch[1][0] === '=' ? 1 : 2;
        pushHeading(level, pendingSetext.text);
        if (pendingSetext.segIndex >= 0) {
          segments[pendingSetext.segIndex].headings = headingTexts;
          segments[pendingSetext.segIndex].markdownHeading = true;
        }
        pendingSetext = null;
        listStack.length = 0;
        continue;
      }
    }

    const headingMatch = !closedCommentHere ? ATX_HEADING_RE.exec(commentMaskedRaw) : null;
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = (headingMatch[2] ?? '')
        .replace(/[ \t]+#+[ \t]*$/, '')
        .trim();
      pushHeading(level, headingText);
      pendingSetext = null;
    }

    let pushedIndex = -1;
    if (!skipped) {
      const line = protectNonInlineLiterals(codeMasked);
      if (CJK.test(line)) {
        const segment = { line: i + 1, col: 1, text: line, rawText: commentMaskedRaw };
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
        pushedIndex = segments.length;
        segments.push(segment);
      }
    }

    if (!headingMatch) {
      const candidate = !closedCommentHere && listStack.length === 0 && !NON_HEADING_RULE_RE.test(commentMaskedRaw)
        ? commentMaskedRaw.trim()
        : '';
      if (candidate && !candidate.startsWith('|') && !candidate.startsWith('<') && !/[。！？；]$/.test(candidate)) {
        pendingSetext = { text: candidate, segIndex: pushedIndex };
      } else {
        pendingSetext = null;
      }
    }
  }
  return segments;
}

function canStartRegex(text, pos, prevCodePos = -2) {
  const next = text[pos + 1];
  if (!next || next === '/' || next === '*' || next === '\n' || next === '\r') return false;
  let j = prevCodePos === -2 ? pos - 1 : prevCodePos;
  if (prevCodePos === -2) {
    const minJ = Math.max(0, pos - 512);
    while (j >= minJ) {
      while (j >= minJ && (text[j] === ' ' || text[j] === '\t' || text[j] === '\r' || text[j] === '\n')) j -= 1;
      if (j > minJ && text[j] === '/' && text[j - 1] === '*') {
        const open = text.lastIndexOf('/*', j - 2);
        if (open === -1 || open < minJ) return false;
        j = open - 1;
        continue;
      }
      break;
    }
    if (j >= 0 && j < minJ) return false;
  }
  if (j < 0) return true;
  const prev = text[j];
  if (prev === '+' || prev === '-') {
    return text[j - 1] !== prev;
  }
  if ((prev === '<' || prev === '*') && j === pos - 1) return false;
  if (REGEX_PREV_PUNCT.has(prev)) return true;
  if (prev === ')') {
    let depth = 1;
    let k = j - 1;
    const parenFloor = Math.max(0, j - 256);
    while (k >= parenFloor && depth > 0) {
      if (text[k] === ')') depth += 1;
      else if (text[k] === '(') depth -= 1;
      k -= 1;
    }
    if (depth !== 0) return false;
    while (k >= parenFloor && (text[k] === ' ' || text[k] === '\t')) k -= 1;
    let wStart = k;
    while (wStart >= 0 && /[A-Za-z0-9_$]/.test(text[wStart])) wStart -= 1;
    const word = text.slice(wStart + 1, k + 1);
    return REGEX_PAREN_KEYWORDS.has(word) && text[wStart] !== '.';
  }
  if (/[A-Za-z_$]/.test(prev)) {
    let wStart = j;
    while (wStart >= 0 && /[A-Za-z0-9_$]/.test(text[wStart])) wStart -= 1;
    const word = text.slice(wStart + 1, j + 1);
    return REGEX_KEYWORDS.has(word) && text[wStart] !== '.';
  }
  return false;
}

// Same-line JS regex literal peek: returns exclusive end index (including flags) or -1 if unclosed on this line.
function tryScanRegexLiteral(text, start, rawTag = null) {
  const next = text[start + 1];
  if (!next || next === '/' || next === '*' || next === '\n' || next === '\r') return -1;
  let k = start + 1;
  let inClass = false;
  const n = text.length;
  while (k < n) {
    const c = text[k];
    if (c === '\n' || c === '\r') return -1;
    if (rawTag && c === '<' && text[k + 1] === '/') {
      const closeMatch = RAW_CLOSE_RE.exec(text.slice(k, k + 20));
      if (closeMatch && closeMatch[1].toLowerCase() === rawTag) return -1;
    }
    if (c === '\\') {
      if (k + 1 >= n || text[k + 1] === '\n' || text[k + 1] === '\r') return -1;
      k += 2;
      continue;
    }
    if (inClass) {
      if (c === ']') inClass = false;
      k += 1;
      continue;
    }
    if (c === '[') {
      inClass = true;
      k += 1;
      continue;
    }
    if (c === '/') {
      k += 1;
      while (k < n && /[A-Za-z]/.test(text[k])) k += 1;
      return k;
    }
    k += 1;
  }
  return -1;
}

function isTsGenericHead(text, pos) {
  const ahead = text.slice(pos, pos + 80);
  if (TS_GENERIC_HEAD_RE.test(ahead)) return true;
  const single = TS_SINGLE_GENERIC_RE.exec(ahead);
  if (!single) return false;
  // Confirm balanced (...) followed by '=>' or TS return-type annotation (=>, ;, }) so <p>(说明)</p> stays JSX.
  const parenStart = pos + single[0].length;
  let k = parenStart;
  const limit = Math.min(text.length, k + 512);
  let parenDepth = 1;
  while (k < limit && parenDepth > 0) {
    const c = text[k];
    if (c === "'" || c === '"' || c === '`') {
      k += 1;
      while (k < limit && text[k] !== c && text[k] !== '\n') {
        if (text[k] === '\\') k += 1;
        k += 1;
      }
      k += 1;
      continue;
    }
    if (c === '(') {
      parenDepth += 1;
      if (parenDepth > 8) return false;
    } else if (c === ')') {
      parenDepth -= 1;
    }
    k += 1;
  }
  if (parenDepth !== 0) return false;
  const paramsHaveCjk = CJK.test(text.slice(parenStart, k));
  const wsLimit = Math.min(text.length, k + 40);
  while (k < wsLimit && /\s/.test(text[k])) k += 1;
  if (text[k] === '=' && text[k + 1] === '>') return true;
  if (text[k] !== ':') return false;
  k += 1;
  const retLimit = Math.min(text.length, k + 512);
  let angle = 0;
  let brace = 0;
  let paren = 0;
  let bracket = 0;
  let retHasCjk = false;
  while (k < retLimit) {
    const c = text[k];
    if (c === '/' && text[k + 1] === '/') {
      while (k < retLimit && text[k] !== '\n') k += 1;
      continue;
    }
    if (c === '/' && text[k + 1] === '*') {
      k += 2;
      while (k < retLimit && !(text[k] === '*' && text[k + 1] === '/')) k += 1;
      k += 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      k += 1;
      while (k < retLimit && text[k] !== c && text[k] !== '\n') {
        if (text[k] === '\\') k += 1;
        k += 1;
      }
      k += 1;
      continue;
    }
    const atTop = angle === 0 && brace === 0 && paren === 0 && bracket === 0;
    if (c === '=' && text[k + 1] === '>') {
      if (atTop) return true;
      k += 2;
      continue;
    }
    if (atTop) {
      if (c === '<' && text[k + 1] === '/') return false;
      if (c === ';' || c === '}') return !paramsHaveCjk && !retHasCjk;
    }
    if (!retHasCjk && c >= '\u4e00' && c <= '\u9fff') retHasCjk = true;
    if (c === '<') { angle += 1; if (angle > 12) return false; }
    else if (c === '>' && angle > 0) angle -= 1;
    else if (c === '{') { brace += 1; if (brace > 12) return false; }
    else if (c === '}' && brace > 0) brace -= 1;
    else if (c === '(') { paren += 1; if (paren > 12) return false; }
    else if (c === ')' && paren > 0) paren -= 1;
    else if (c === '[') { bracket += 1; if (bracket > 12) return false; }
    else if (c === ']' && bracket > 0) bracket -= 1;
    k += 1;
  }
  return false;
}

function skipTemplateExpr(text, startIndex, advance) {
  let i = startIndex;
  advance(text[i++]);
  advance(text[i++]);
  const stack = [{ type: 'expr', depth: 1, prevCodePos: i - 1 }];
  while (i < text.length && stack.length > 0) {
    const top = stack.at(-1);
    const c = text[i];
    const n = text[i + 1];
    if (top.type === 'tmpl') {
      if (c === '\\') {
        advance(c);
        advance(n ?? '');
        i += n === undefined ? 1 : 2;
        continue;
      }
      if (c === '$' && n === '{') {
        advance(c);
        advance(n);
        i += 2;
        stack.push({ type: 'expr', depth: 1, prevCodePos: i - 1 });
        continue;
      }
      advance(c);
      i += 1;
      if (c === '`') {
        stack.pop();
        if (stack.length > 0 && stack.at(-1).type === 'expr') stack.at(-1).prevCodePos = i - 1;
      }
      continue;
    }
    if (c === '/' && n === '/') {
      while (i < text.length && text[i] !== '\n') { advance(text[i]); i += 1; }
      continue;
    }
    if (c === '/' && n === '*') {
      advance(c);
      advance(n);
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) { advance(text[i]); i += 1; }
      if (i < text.length) {
        advance(text[i++]);
        if (i < text.length) advance(text[i++]);
      }
      continue;
    }
    if (c === '/' && canStartRegex(text, i, top.prevCodePos)) {
      const end = tryScanRegexLiteral(text, i);
      if (end !== -1) {
        while (i < end) { advance(text[i]); i += 1; }
        top.prevCodePos = end - 1;
        continue;
      }
    }
    if (c === "'" || c === '"') {
      const q = c;
      advance(c);
      i += 1;
      while (i < text.length && text[i] !== q && text[i] !== '\n') {
        if (text[i] === '\\') {
          advance(text[i]);
          advance(text[i + 1] ?? '');
          i += text[i + 1] === undefined ? 1 : 2;
          continue;
        }
        advance(text[i]);
        i += 1;
      }
      if (i < text.length && text[i] === q) {
        advance(q);
        i += 1;
        top.prevCodePos = i - 1;
      } else {
        top.prevCodePos = -1;
      }
      continue;
    }
    if (c === '`') {
      advance(c);
      i += 1;
      stack.push({ type: 'tmpl' });
      continue;
    }
    if (c === '{') top.depth += 1;
    else if (c === '}') {
      top.depth -= 1;
      if (top.depth === 0) stack.pop();
    }
    if (c !== ' ' && c !== '\t' && c !== '\r' && c !== '\n') top.prevCodePos = i;
    advance(c);
    i += 1;
  }
  return i;
}

/** Code files: keep string literals and JSX/template text that contain Chinese; skip comments. */
export function segmentsFromCode(text, { jsx = true, html = false } = {}) {
  text = text.replace(/^\ufeff/, '');
  const segments = [];
  let line = 1;
  let col = 1;
  let disabledLine = -1;
  let i = 0;
  let jsxElements = [];
  let currentTag = null;
  let rawTag = null;
  let prevCodePos = -1;
  const braceStack = [];

  const advance = (ch) => {
    if (ch === '\n') {
      line += 1;
      col = 1;
    } else {
      col += 1;
    }
  };
  const push = (startLine, startCol, value) => {
    let rawValue = value;
    if (disabledLine >= startLine) {
      if (!rawValue.includes('\n')) {
        if (startLine === disabledLine) return;
      } else {
        const offset = disabledLine - startLine;
        const lines = rawValue.split('\n');
        if (offset < lines.length) {
          lines[offset] = mask(lines[offset]);
          rawValue = lines.join('\n');
        }
      }
    }
    if (!CJK.test(rawValue)) return;
    segments.push({ line: startLine, col: startCol, text: protectLiterals(rawValue), rawText: rawValue });
  };
  const skipLineComment = () => {
    const end = text.indexOf('\n', i);
    const comment = text.slice(i, end === -1 ? text.length : end);
    if (comment.includes(DISABLE)) disabledLine = line + 1;
    col += comment.length;
    i += comment.length;
  };
  const skipBlockComment = () => {
    const end = text.indexOf('*/', i + 2);
    const comment = text.slice(i, end === -1 ? text.length : end + 2);
    if (comment.includes(DISABLE)) disabledLine = line + comment.split('\n').length;
    for (let k = 0; k < comment.length; k += 1) advance(comment[k]);
    i += comment.length;
  };
  const skipHtmlComment = () => {
    const end = text.indexOf('-->', i + 4);
    const comment = text.slice(i, end === -1 ? text.length : end + 3);
    if (comment.includes(DISABLE)) disabledLine = line + comment.split('\n').length;
    for (let k = 0; k < comment.length; k += 1) advance(comment[k]);
    i += comment.length;
  };
  const openTagAt = () => {
    const prev = text[i - 1] ?? '';
    const next = text[i + 1];
    if (next === '>') {
      currentTag = { closing: false, name: '', isLower: true, canTypeArg: false, typeArgDepth: 0 };
    } else if (next === '/' && (text[i + 2] === '>' || /[A-Za-z]/.test(text[i + 2] ?? ''))) {
      const rawName = text.slice(i + 2, i + 130).match(/^[A-Za-z][\w:.-]*/)?.[0] ?? '';
      currentTag = { closing: true, name: rawName.toLowerCase(), isLower: rawName.length > 0 && rawName[0] >= 'a' && rawName[0] <= 'z', canTypeArg: false, typeArgDepth: 0 };
    } else if (/[A-Za-z]/.test(next ?? '') && (jsxElements.length > 0 || !IDENT_BEFORE_LT.test(prev))) {
      if (jsxElements.length > 0 || (!TS_DECL_BEFORE_LT_RE.test(text.slice(Math.max(0, i - 48), i)) && !isTsGenericHead(text, i + 1))) {
        const rawName = text.slice(i + 1, i + 129).match(/^[A-Za-z][\w:.-]*/)?.[0] ?? '';
        currentTag = { closing: false, name: rawName.toLowerCase(), isLower: rawName.length > 0 && rawName[0] >= 'a' && rawName[0] <= 'z', canTypeArg: true, typeArgDepth: 0 };
      }
    }
  };
  const scanString = (quote) => {
    const startLine = line;
    const startCol = col;
    advance(quote);
    i += 1;
    let chunkStart = i;
    let chunks = null;
    while (i < text.length && text[i] !== quote) {
      if (text[i] === '\\') {
        if (!chunks) chunks = [];
        if (i > chunkStart) chunks.push(text.slice(chunkStart, i));
        const hasNext = i + 1 < text.length;
        chunks.push(mask(text.slice(i, i + (hasNext ? 2 : 1))));
        advance(text[i]);
        if (hasNext) advance(text[i + 1]);
        i += hasNext ? 2 : 1;
        chunkStart = i;
        continue;
      }
      if (quote === '`' && text[i] === '$' && text[i + 1] === '{') {
        if (!chunks) chunks = [];
        if (i > chunkStart) chunks.push(text.slice(chunkStart, i));
        const exprStart = i;
        i = skipTemplateExpr(text, i, advance);
        chunks.push(mask(text.slice(exprStart, i)));
        chunkStart = i;
        continue;
      }
      if (quote !== '`' && text[i] === '\n') break;
      advance(text[i]);
      i += 1;
    }
    const value = chunks ? (i > chunkStart ? chunks.push(text.slice(chunkStart, i)) : null, chunks.join('')) : text.slice(chunkStart, i);
    if (i < text.length && text[i] === quote) {
      advance(quote);
      i += 1;
      prevCodePos = i - 1;
    } else {
      prevCodePos = -1;
    }
    push(startLine, startCol + 1, value);
  };

  while (i < text.length) {
    const ch = text[i];
    const next = text[i + 1];

    if (rawTag) {
      if (ch === '<' && next === '/') {
        const closeMatch = RAW_CLOSE_RE.exec(text.slice(i, i + 20));
        if (closeMatch && closeMatch[1].toLowerCase() === rawTag) {
          for (let k = 0; k < closeMatch[0].length; k += 1) advance(closeMatch[0][k]);
          i += closeMatch[0].length;
          rawTag = null;
          prevCodePos = -1;
          continue;
        }
      }
      if (rawTag === 'script' && ch === '/' && next === '/') {
        skipLineComment();
        continue;
      }
      if (ch === '/' && next === '*') {
        skipBlockComment();
        continue;
      }
      if (rawTag === 'script' && ch === '/' && canStartRegex(text, i, prevCodePos)) {
        const end = tryScanRegexLiteral(text, i, rawTag);
        if (end !== -1) {
          col += end - i;
          i = end;
          prevCodePos = end - 1;
          continue;
        }
      }
      if (ch === "'" || ch === '"' || (rawTag === 'script' && ch === '`')) {
        scanString(ch);
        continue;
      }
      if (ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n') prevCodePos = i;
      advance(ch);
      i += 1;
      continue;
    }

    if (jsx && jsxElements.length > 0 && !currentTag) {
      if (ch === '<') {
        if (text.startsWith('<!--', i)) {
          skipHtmlComment();
          continue;
        }
        openTagAt();
        advance(ch);
        i += 1;
        continue;
      }
      if (ch === '{') {
        braceStack.push({ savedElements: jsxElements, savedTag: null });
        jsxElements = [];
        prevCodePos = i;
        advance(ch);
        i += 1;
        continue;
      }
      if (ch === '}') {
        if (braceStack.length > 0) {
          const frame = braceStack.pop();
          jsxElements = frame.savedElements;
          currentTag = frame.savedTag;
        }
        prevCodePos = i;
        advance(ch);
        i += 1;
        continue;
      }
      const startLine = line;
      const startCol = col;
      const textStart = i;
      while (i < text.length && text[i] !== '<' && text[i] !== '{' && text[i] !== '}') {
        advance(text[i]);
        i += 1;
      }
      push(startLine, startCol, text.slice(textStart, i));
      continue;
    }

    if (ch === '/' && next === '/' && !(currentTag && text[i - 1] === ':')) {
      skipLineComment();
      continue;
    }
    if (ch === '/' && next === '*') {
      skipBlockComment();
      continue;
    }
    if (!currentTag && ch === '/' && canStartRegex(text, i, prevCodePos)) {
      const end = tryScanRegexLiteral(text, i);
      if (end !== -1) {
        col += end - i;
        i = end;
        prevCodePos = end - 1;
        continue;
      }
    }
    if (jsx && !currentTag && ch === '<' && text.startsWith('<!--', i)) {
      skipHtmlComment();
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      scanString(ch);
      continue;
    }
    if (ch === '{') {
      braceStack.push({ savedElements: jsxElements, savedTag: currentTag });
      jsxElements = [];
      currentTag = null;
      prevCodePos = i;
      advance(ch);
      i += 1;
      continue;
    }
    if (ch === '}') {
      currentTag = null;
      const frame = braceStack.pop();
      if (frame) {
        jsxElements = frame.savedElements;
        currentTag = frame.savedTag;
      } else {
        jsxElements = [];
      }
      prevCodePos = i;
      advance(ch);
      i += 1;
      continue;
    }
    if (jsx && ch === '<' && !currentTag) {
      openTagAt();
      if (!currentTag) prevCodePos = i;
      advance(ch);
      i += 1;
      continue;
    }
    if (currentTag) {
      if (!currentTag.closing && ch === '<') {
        if (currentTag.canTypeArg || currentTag.typeArgDepth > 0) {
          currentTag.typeArgDepth += 1;
          currentTag.canTypeArg = false;
          advance(ch);
          i += 1;
          continue;
        }
        // Unquoted, unbraced '<' after attributes signals an unclosed tag; recover by starting fresh.
        currentTag = null;
        openTagAt();
        if (!currentTag) prevCodePos = i;
        advance(ch);
        i += 1;
        continue;
      }
      if (currentTag.typeArgDepth > 0) {
        if (ch === '=' && next === '>') {
          advance(ch);
          advance(next);
          i += 2;
          continue;
        }
        if (ch === '>') {
          currentTag.typeArgDepth -= 1;
          advance(ch);
          i += 1;
          continue;
        }
        if (ch === ';') {
          currentTag = null;
          prevCodePos = i;
        }
        advance(ch);
        i += 1;
        continue;
      }
      if (currentTag.canTypeArg && !/[A-Za-z0-9_:.-]/.test(ch)) {
        currentTag.canTypeArg = false;
      }
      if (ch === '>') {
        const tag = currentTag;
        currentTag = null;
        const selfClosing = !tag.closing && text[i - 1] === '/';
        const htmlElement = tag.isLower || html;
        if (!tag.closing && !selfClosing && htmlElement && RAW_HTML_TAGS.has(tag.name)) {
          rawTag = tag.name;
          prevCodePos = -1;
        } else if (tag.closing) {
          if (jsxElements.length > 0) {
            const floor = Math.max(0, jsxElements.length - 16);
            let matchIdx = -1;
            for (let k = jsxElements.length - 1; k >= floor; k -= 1) {
              if (jsxElements[k] === tag.name) { matchIdx = k; break; }
            }
            if (matchIdx !== -1) jsxElements.length = matchIdx;
          }
          prevCodePos = i;
        } else if (!selfClosing && !(htmlElement && VOID_HTML_TAGS.has(tag.name))) {
          jsxElements.push(tag.name);
        } else {
          prevCodePos = i;
        }
        advance(ch);
        i += 1;
        continue;
      }
      if (TAG_ABORT_CHARS.includes(ch)) {
        currentTag = null;
        prevCodePos = i;
      }
    }
    if (!currentTag && ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n') prevCodePos = i;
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
 * do not mis-pair across Chinese text between them. On odd-count lines, use an O(M)
 * suffix-DP pass to pick the post-digit inch mark skip with the exact minimum score.
 */
export function asciiQuotePairs(source) {
  if (!source.includes('"')) return [];
  const result = [];
  let start = 0;
  for (const line of source.split('\n')) {
    if (line.includes('"')) {
      const marks = [];
      for (let pos = line.indexOf('"'); pos !== -1; pos = line.indexOf('"', pos + 1)) marks.push(pos);
      const K = marks.length;
      let bestSkip = -1;
      if (K % 2) {
        const inch = new Uint8Array(K);
        const suffPairs = new Int32Array(K + 1);
        for (let t = K - 1; t >= 0; t -= 1) {
          const isInch = inchLike(line, marks[t]);
          inch[t] = isInch ? 1 : 0;
          suffPairs[t] = isInch ? suffPairs[t + 1] : (t + 1 < K ? 1 + suffPairs[t + 2] : 0);
        }
        let prefPairs = 0;
        let prefOpen = -1;
        let bestScore = (K - 2 * suffPairs[0]) * 2;
        for (let j = 0; j < K; j += 1) {
          const pos = marks[j];
          if (afterDigit(line, pos)) {
            const totalPairs = prefOpen < 0
              ? prefPairs + suffPairs[j + 1]
              : (j + 1 < K ? prefPairs + 1 + suffPairs[j + 2] : prefPairs);
            const spanPenalty = prefOpen >= 0 && j + 1 < K ? 1 : 0;
            const s = (K - 1 - 2 * totalPairs) * 2 + spanPenalty;
            if (s < bestScore) {
              bestScore = s;
              bestSkip = pos;
              if (bestScore === 0) break;
            }
          }
          if (prefOpen >= 0) {
            prefPairs += 1;
            prefOpen = -1;
          } else if (!inch[j]) {
            prefOpen = pos;
          }
        }
      }
      for (const [a, b] of pairLine(line, marks, bestSkip)) {
        result.push({ index: start + a, text: line.slice(a, b + 1) });
      }
    }
    start += line.length + 1;
  }
  return result;
}

export function maskChineseAsciiQuotes(text) {
  if (!text.includes('"')) return text;
  const pairs = asciiQuotePairs(text);
  let out = '';
  let last = 0;
  for (const pair of pairs) {
    if (CJK.test(pair.text)) {
      out += text.slice(last, pair.index) + mask(pair.text);
      last = pair.index + pair.text.length;
    }
  }
  return last === 0 ? text : out + text.slice(last);
}

export function isJsonFile(path) {
  return /\.json$/i.test(path);
}

export function isJsxFile(path) {
  return /\.(tsx|jsx?|mjs|cjs|vue|svelte|astro|html?)$/i.test(path);
}

export function isHtmlFile(path) {
  return /\.html?$/i.test(path);
}

export function isCodeFile(path) {
  return /\.(tsx?|jsx?|mjs|cjs|vue|svelte|astro|html?)$/i.test(path);
}
