// Strict zero-dependency parser for waa-relax-go's controlled YAML dictionary lists.
// Supports comments, blank lines, "- key: value", "  key: value", inline "[a, b]" arrays,
// "  examples:" (- before / after pairs), and "  not_same_as:" maps. Fails fast on unknown syntax.

const BLOCK_SCALAR_RE = /^[|>](?:[+-]\d*|\d+[+-]?)?$/;

function isAsciiQuoteWrapped(value) {
  return value.length >= 2
    && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")));
}

function validateScalar(rawValue, file, lineNo, line) {
  const value = rawValue.trim();
  if (!value) {
    throw new Error(`${file}:${lineNo} 标量值不能为空：${line}`);
  }
  if (BLOCK_SCALAR_RE.test(value)) {
    throw new Error(`${file}:${lineNo} 不支持多行标量：${line}`);
  }
  if (isAsciiQuoteWrapped(value)) {
    throw new Error(`${file}:${lineNo} 不支持引号包裹标量：${line}`);
  }
  return value;
}

function parseInlineArray(raw, file, lineNo, line) {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];
  const parts = inner.split(',').map((part) => part.trim());
  if (parts.some((part) => !part)) {
    throw new Error(`${file}:${lineNo} 行内数组包含空项：${raw}`);
  }
  if (parts.some((part) => /[\[\]]/.test(part))) {
    throw new Error(`${file}:${lineNo} 行内数组不支持嵌套括号：${raw}`);
  }
  if (parts.some(isAsciiQuoteWrapped)) {
    throw new Error(`${file}:${lineNo} 不支持引号包裹标量：${line}`);
  }
  return parts;
}

export function parseSimpleYamlList(text, file = '<yaml>') {
  const items = [];
  let current = null;
  let block = null;
  let pendingBeforeLine = 0;

  const ensureCompleteExample = () => {
    if (pendingBeforeLine) {
      throw new Error(`${file}:${pendingBeforeLine} examples 条目缺少对应的 after`);
    }
  };

  const lines = String(text).replace(/^\ufeff/, '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    let m;
    if ((m = line.match(/^- ([a-z_]+): (.*)$/))) {
      ensureCompleteExample();
      const value = validateScalar(m[2], file, lineNo, line);
      current = { [m[1]]: value };
      items.push(current);
      block = null;
    } else if (current && (m = line.match(/^  (examples|not_same_as):[ \t]*$/))) {
      ensureCompleteExample();
      if (Object.hasOwn(current, m[1])) {
        throw new Error(`${file}:${lineNo} 重复字段：${m[1]}`);
      }
      block = m[1];
      current[block] = block === 'examples' ? [] : {};
    } else if (current && (m = line.match(/^  ([a-z_]+):$/))) {
      ensureCompleteExample();
      throw new Error(`${file}:${lineNo} 不支持的块字段：${m[1]}`);
    } else if (current && (m = line.match(/^  ([a-z_]+): (.*)$/))) {
      ensureCompleteExample();
      if (Object.hasOwn(current, m[1])) {
        throw new Error(`${file}:${lineNo} 重复字段：${m[1]}`);
      }
      const value = m[2].trim();
      if (!value) {
        throw new Error(`${file}:${lineNo} 标量值不能为空：${line}`);
      }
      if (value.startsWith('[')) {
        if (!value.endsWith(']')) {
          throw new Error(`${file}:${lineNo} 行内数组未闭合：${line}`);
        }
        current[m[1]] = parseInlineArray(value, file, lineNo, line);
      } else {
        current[m[1]] = validateScalar(m[2], file, lineNo, line);
      }
      block = null;
    } else if (current && block === 'examples' && (m = line.match(/^    - before: (.*)$/))) {
      ensureCompleteExample();
      const value = validateScalar(m[1], file, lineNo, line);
      current.examples.push({ before: value });
      pendingBeforeLine = lineNo;
    } else if (current && block === 'examples' && pendingBeforeLine && (m = line.match(/^      after: (.*)$/))) {
      const value = validateScalar(m[1], file, lineNo, line);
      current.examples.at(-1).after = value;
      pendingBeforeLine = 0;
    } else if (current && block === 'not_same_as' && (m = line.match(/^    ([^:\s]+): (.*)$/))) {
      if (Object.hasOwn(current.not_same_as, m[1])) {
        throw new Error(`${file}:${lineNo} not_same_as 重复键：${m[1]}`);
      }
      const value = validateScalar(m[2], file, lineNo, line);
      current.not_same_as[m[1]] = value;
    } else {
      throw new Error(`${file}:${lineNo} 无法解析 YAML 行：${line}`);
    }
  }
  ensureCompleteExample();
  return items;
}
