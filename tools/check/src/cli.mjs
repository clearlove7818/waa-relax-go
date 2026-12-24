// The check command: checks Chinese text in files, directories or stdin against waa-relax-go.
import { lstatSync, readdirSync, readFileSync, readlinkSync, readSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, parse, isAbsolute, sep } from 'node:path';
import { lintText, loadDictionary, PROFILES, STYLES, QUOTES, REGISTERS, quoteStyle } from './core.mjs';
import { isCodeFile } from './extract.mjs';
import { formatReport } from './report.mjs';
import { antiEchoFingerprint, parseReviewDecisions, reviewAntiEcho } from './anti-echo.mjs';

// Directories skipped when walking a directory: dependencies, build output, and names that start with ".".
const SKIP_DIRS = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'target']);
const isTextFile = (path) => /\.(md|mdx|markdown|txt)$/i.test(path) || isCodeFile(path);

const checkHelp = (usage) => `用法：${usage} [选项] <文件或目录...>
  不给路径时读标准输入。
  给目录时，逐层检查其中的 Markdown、文本和代码文件，
  跳过以“.”开头的目录和 node_modules、dist、build 等目录。

选项：
  --profile <场景>   for-chat | for-document | for-web-dev | for-instruction-writing
                     不指定时按文件判断：AGENTS.md、CLAUDE.md、SKILL.md 用 for-instruction-writing，
                      代码文件用 for-web-dev（只查字符串和 JSX 文字），其余用 for-document
  --style <风格>     relax-go（默认弯引号）| tech-doc（直角引号与技术语境提示）
  --quotes <约定>    auto（按风格）| curly | corner | preserve（保留两类引号）
  --register <范围>  auto（按场景与文件）| formal | interface | none（JSON 始终保护）
  --format <格式>    text（默认）或 markdown；Markdown 可保存为审查报告
  --json             输出 JSON，供程序或 Agent 读取
  --jit              附带命中的不推荐或语体词条与动作辨析提示，退出码不变
  --max-errors <n>   错误超过 n 个时返回退出码 1，默认 0
  --no-warnings      只显示错误
  --anti-echo        有未复核的 G20 疑点时返回 1
  --review-decisions <文件>  读取 Anti-Echo 保留理由，与 --anti-echo 一起用
  --stdin-filename <名>  标准输入使用的虚拟文件名（如 App.tsx），用于识别代码或场景
  --                 后续参数都作为路径；输入路径及父目录不得经过符号链接
  --help             显示本说明

跳过检查：在要跳过的那一行上方写一行含 stc-disable-next-line 的注释。
Markdown 里含“✗”的行（规则文档里的反例）不检查。
只读，无安装或改写功能。词表匹配与句长仅供语境复核；代码提取不代表渲染覆盖。`;

function parseArgs(argv) {
  const opts = {
    paths: [],
    json: false,
    jit: false,
    maxErrors: 0,
    warnings: true,
    format: 'text',
    style: 'relax-go',
    quotes: 'auto',
    register: 'auto',
  };
  let pathsOnly = false;
  const seen = new Set();
  const setError = (message) => {
    if (!opts.error) opts.error = message;
  };
  let i = 0;
  const takeValue = (flag) => {
    if (seen.has(flag)) setError(`选项不能重复指定：${flag}`);
    seen.add(flag);
    const item = argv[++i];
    if (!item || !item.trim() || item.startsWith('--')) {
      setError(`${flag} 后面必须写有效值。`);
      return undefined;
    }
    return item;
  };
  for (; i < argv.length; i += 1) {
    const a = argv[i];
    if (pathsOnly) {
      if (!a.trim()) setError('路径不能为空。');
      else opts.paths.push(a);
      continue;
    }
    if (a === '--') { pathsOnly = true; continue; }
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--jit') opts.jit = true;
    else if (a === '--no-warnings') opts.warnings = false;
    else if (a === '--anti-echo') opts.antiEcho = true;
    else if (a === '--review-decisions') {
      const val = takeValue(a);
      if (val !== undefined) opts.reviewDecisions = val;
    } else if (a === '--stdin-filename') {
      const val = takeValue(a);
      if (val !== undefined) {
        if (val.includes('\0')) setError('--stdin-filename 不能包含空字节。');
        else opts.stdinFilename = val;
      }
    } else if (a === '--profile') {
      const val = takeValue(a);
      if (val !== undefined) {
        if (!PROFILES.includes(val)) setError(`未知场景：${val}。可选：${PROFILES.join('、')}`);
        else opts.profile = val;
      }
    } else if (a === '--format') {
      const val = takeValue(a);
      if (val !== undefined) {
        if (!['text', 'markdown'].includes(val)) setError('--format 必须为 text 或 markdown。');
        else opts.format = val;
      }
    } else if (a === '--style') {
      const val = takeValue(a);
      if (val !== undefined) {
        if (!STYLES.includes(val)) setError(`未知风格：${val}。可选：${STYLES.join('、')}`);
        else opts.style = val;
      }
    } else if (a === '--quotes') {
      const val = takeValue(a);
      if (val !== undefined) {
        if (!QUOTES.includes(val)) setError(`未知引号约定：${val}。可选：${QUOTES.join('、')}`);
        else opts.quotes = val;
      }
    } else if (a === '--register') {
      const val = takeValue(a);
      if (val !== undefined) {
        if (!REGISTERS.includes(val)) setError(`未知语体检查范围：${val}。可选：${REGISTERS.join('、')}`);
        else opts.register = val;
      }
    } else if (a === '--max-errors') {
      const raw = takeValue(a);
      if (raw !== undefined) {
        const parsed = Number(raw);
        if (!/^\d+$/.test(raw) || !Number.isSafeInteger(parsed) || parsed < 0) {
          setError('--max-errors 必须为非负安全整数。');
        } else {
          opts.maxErrors = parsed;
        }
      }
    } else if (a.startsWith('-')) setError(`未知选项：${a}`);
    else if (!a.trim()) setError('路径不能为空。');
    else opts.paths.push(a);
  }
  if (opts.reviewDecisions && !opts.antiEcho) setError('--review-decisions 必须与 --anti-echo 一起使用。');
  if (opts.stdinFilename !== undefined && opts.paths.length) {
    setError('--stdin-filename 仅用于标准输入，不能与文件或目录路径同时使用。');
  }
  return opts;
}

function resolveSelectedPath(path) {
  // Check each original component before resolve() can erase a symlink via "..".
  const absolute = isAbsolute(path) ? path : `${process.cwd()}${sep}${path}`;
  const root = parse(absolute).root;
  const parts = absolute.slice(root.length).split(/[\\/]+/).filter(Boolean);
  let current = root;
  let info = lstatSync(root);
  let aliasRoot = null;
  for (const [index, part] of parts.entries()) {
    if (part === '..' && aliasRoot && current === aliasRoot) {
      throw new Error(`路径经过符号链接，未读取：${path}`);
    }
    const next = join(current, part);
    const nextInfo = lstatSync(next);
    if (nextInfo.isSymbolicLink()) {
      if (
        process.platform === 'darwin'
        && current === root
        && (part === 'tmp' || part === 'var')
        && readlinkSync(next) === `private/${part}`
      ) {
        current = join(root, 'private', part);
        info = lstatSync(current);
        if (info.isSymbolicLink()) throw new Error(`路径经过符号链接，未读取：${path}`);
        aliasRoot = current;
      } else {
        throw new Error(`路径经过符号链接，未读取：${path}`);
      }
    } else {
      current = next;
      info = nextInfo;
    }
    if (index < parts.length - 1 && !info.isDirectory()) throw new Error(`父路径不是目录，未读取：${path}`);
  }
  return { info, resolvedPath: resolve(current) };
}

function readSelectedFile(path) {
  const { info, resolvedPath } = resolveSelectedPath(path);
  if (!info.isFile()) throw new Error(`不是普通文件，未读取：${path}`);
  return readFileSync(resolvedPath, 'utf8');
}

const STDIN_WAIT = new Int32Array(new SharedArrayBuffer(4));

function readStdinUtf8() {
  const chunks = [];
  const buf = Buffer.allocUnsafe(65536);
  let backoffMs = 1;
  while (true) {
    try {
      const n = readSync(0, buf, 0, buf.length, null);
      if (n === 0) break;
      chunks.push(Buffer.from(buf.subarray(0, n)));
      backoffMs = 1;
    } catch (error) {
      if (error?.code === 'EAGAIN') {
        Atomics.wait(STDIN_WAIT, 0, 0, backoffMs);
        if (backoffMs < 16) backoffMs *= 2;
        continue;
      }
      if (error?.code === 'EOF') break;
      throw error;
    }
  }
  return Buffer.concat(chunks).toString('utf8');
}

function collectFiles(dir, out) {
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    const info = lstatSync(path);
    // A selected directory must not expand through a symlink into unrelated files.
    if (info.isSymbolicLink()) continue;
    if (info.isDirectory()) {
      if (!name.startsWith('.') && !SKIP_DIRS.has(name)) collectFiles(path, out);
    } else if (info.isFile() && isTextFile(name)) {
      out.push(path);
    }
  }
  return out;
}

function mergeJitHints(target, next) {
  if (!next) return;
  for (const item of next.avoid) {
    const key = `${item.avoid}\0${item.rule}`;
    const prev = target.avoid.get(key);
    if (prev) prev.count += item.count;
    else target.avoid.set(key, { ...item });
  }
  for (const item of next.register) {
    const prev = target.register.get(item.word);
    if (prev) prev.count += item.count;
    else target.register.set(item.word, { ...item });
  }
  for (const item of next.recommended) {
    if (!target.recommended.has(item.word)) target.recommended.set(item.word, { ...item });
  }
}

// Returns the exit code: 0 passed, 1 more errors than --max-errors, 2 bad arguments or paths.
export function runCheck(argv, { usage = 'node <技能目录>/tools/check.mjs' } = {}) {
  const opts = parseArgs(argv);
  if (opts.error) {
    console.error(opts.error);
    return 2;
  }
  if (opts.help) {
    console.log(checkHelp(usage));
    return 0;
  }

  let dictionary;
  let decisions;
  let errors = 0;
  let warnings = 0;
  const report = [];
  const chosenQuotes = quoteStyle(opts.style, opts.quotes);
  const jitAgg = opts.jit ? { avoid: new Map(), register: new Map(), recommended: new Map() } : null;

  try {
    let sources;
    if (opts.paths.length) {
      const files = new Map();
      for (const path of opts.paths) {
        const { info, resolvedPath } = resolveSelectedPath(path);
        if (!info.isDirectory() && !info.isFile()) throw new Error(`不是普通文件或目录，未读取：${path}`);
        if (info.isDirectory()) {
          for (const file of collectFiles(resolvedPath, [])) files.set(file, file);
        } else {
          files.set(resolvedPath, resolvedPath);
        }
      }
      if (!files.size) throw new Error('所选目录没有可检查的文件；未完成内容检查。');
      sources = [...files.values()];
    } else if (process.stdin.isTTY) {
      throw new Error(`请指定文件或目录，或通过标准输入传入文字。\n\n${checkHelp(usage)}`);
    } else {
      sources = null;
    }

    dictionary = loadDictionary();
    if (opts.reviewDecisions) {
      decisions = parseReviewDecisions(JSON.parse(readSelectedFile(opts.reviewDecisions)));
    }

    // Stream file-by-file to avoid retaining every file's raw text in memory simultaneously,
    // while still checking emptiness and read errors before emitting any report output.
    let hasNonEmpty = false;
    const processOne = (path, text) => {
      if (text.replace(/\0/g, '').trim()) hasNonEmpty = true;
      const { profile, issues, extraction, jit } = lintText(text, {
        path,
        profile: opts.profile,
        dictionary,
        style: opts.style,
        quotes: opts.quotes,
        register: opts.register,
        jit: opts.jit,
      });
      if (jitAgg) mergeJitHints(jitAgg, jit);
      const shown = opts.warnings ? issues : issues.filter((x) => x.level === 'error' || (opts.antiEcho && x.rule === 'G20'));
      for (const issue of issues) {
        if (issue.level === 'error') errors += 1;
        else if (issue.level === 'warning') warnings += 1;
      }
      report.push({
        path, profile, style: opts.style, quotes: chosenQuotes, extraction, issues: shown,
        ...(opts.antiEcho ? { contentHash: createHash('sha256').update(text).digest('hex') } : {}),
      });
    };

    if (sources) {
      for (const path of sources) {
        processOne(path, readFileSync(path, 'utf8'));
      }
    } else {
      processOne(opts.stdinFilename ?? 'stdin.md', readStdinUtf8());
    }

    if (!hasNonEmpty) throw new Error('输入为空；未完成内容检查。');
  } catch (error) {
    console.error(`无法检查输入或复核数据：${error.message}`);
    return 2;
  }

  const antiEcho = opts.antiEcho ? reviewAntiEcho(report, decisions) : undefined;
  if (!opts.warnings && antiEcho?.accepted.length) {
    const acceptedIds = new Set(antiEcho.accepted.map((item) => item.id));
    for (const file of report) {
      file.issues = file.issues.filter(
        (x) => x.level === 'error' || x.rule !== 'G20' || !acceptedIds.has(antiEchoFingerprint(file.path, x, file.contentHash)),
      );
    }
  }
  const jit = jitAgg
    ? {
        avoid: [...jitAgg.avoid.values()],
        register: [...jitAgg.register.values()],
        recommended: [...jitAgg.recommended.values()],
      }
    : undefined;
  const result = {
    style: opts.style,
    quotes: chosenQuotes,
    errors,
    warnings,
    files: report,
    ...(antiEcho ? { antiEcho } : {}),
    ...(jit ? { jit } : {}),
  };
  if (opts.json) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(formatReport(result, { format: opts.format, showWarnings: opts.warnings }));
  }
  return errors > opts.maxErrors || antiEcho?.pending.length ? 1 : 0;
}
