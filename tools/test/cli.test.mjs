import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as core from '../check/src/core.mjs';
import * as cli from '../check/src/cli.mjs';
import { formatReport } from '../check/src/report.mjs';
import { workspace, report, issuesFor } from './helpers.mjs';

test('CLI accepts documented options and rejects malformed arguments before reading', (t) => {
  const w = workspace(t);
  assert.equal(w.run(['--help']).status, 0);
  for (const profile of ['for-chat', 'for-document', 'for-web-dev', 'for-instruction-writing']) {
    const r = report(w.run(['--json', '--profile', profile], '保存。'));
    assert.equal(r.files[0].profile, profile);
    assert.equal(r.files[0].extraction.segments, 1);
  }
  for (const format of ['text', 'markdown']) {
    const r = w.run(['--format', format], '保存。');
    assert.equal(r.status, 0);
    assert.match(r.stdout, /waa-relax-go 中文审阅/);
    assert.equal(r.stdout.startsWith('# '), format === 'markdown');
  }
  report(w.run(['--json', '--format', 'markdown'], '保存。'));
  for (const args of [
    ['--unknown'], ['--profile', 'other'], ['--style', 'other'], ['--quotes', 'other'],
    ['--format', 'json'], ['--review-decisions', 'missing.json'],
    ...['--profile', '--style', '--quotes', '--format', '--max-errors', '--review-decisions'].map((x) => [x]),
    ...['-1', '1.5', 'NaN', 'Infinity', '1e2', '9007199254740992', ''].map((x) => ['--max-errors', x]),
    ['--max-errors', '--json'], ['--help', '--unknown'],
  ]) {
    const r = w.run(args, '保存。');
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.notEqual(r.stderr.trim(), '', JSON.stringify(args));
    assert.equal(r.stdout, '', JSON.stringify(args));
  }
  const bad = '点击「保存」。';
  report(w.run(['--json', '--max-errors', '1'], bad), 1);
  report(w.run(['--json', '--max-errors', '2'], bad));
  report(w.run(['--json', '--max-errors', '9007199254740991'], bad));
  const warnings = report(w.run(['--json', '--no-warnings'], '进行检查。'));
  assert.equal(warnings.errors, 0);
  assert.ok(warnings.warnings > 0);
  assert.equal(warnings.files[0].issues.length, 0);
  const chat = report(w.run(['--json', '--profile', 'for-chat'], '保存！'), 1);
  assert.equal(issuesFor(chat, 'C3').length, 1);
  assert.equal(issuesFor(report(w.run(['--json', '--profile', 'for-document'], '保存！')), 'C3').length, 0);
  const long = report(w.run(['--json'], '说明'.repeat(25) + '。'));
  assert.equal(issuesFor(long, 'G12').length, 1);
  assert.equal(issuesFor(long, 'G12')[0].level, 'warning');
});

test('empty stdin, empty file and empty/JSON-only directories are not passing checks', (t) => {
  const w = workspace(t);
  for (const input of ['', ' \n\t']) assert.equal(w.run(['--json'], input).status, 2);
  w.write('empty.md', '');
  mkdirSync(join(w.root, 'empty'));
  w.write('json-only/data.json', '{"值":"进行检查"}');
  for (const path of ['empty.md', 'empty', 'json-only', 'missing.md']) {
    const r = w.run(['--json', path]);
    assert.equal(r.status, 2, path);
    assert.notEqual(r.stderr.trim(), '');
  }
  const r = report(w.run(['--json'], '进行检查。'));
  assert.equal(r.files[0].extraction.segments, 1);
  assert.equal(issuesFor(r, 'G4').length, 1);
});

test('selected paths are deduplicated and directory walk stays within documented file types', (t) => {
  const w = workspace(t);
  const input = w.write('docs/a.md', '进行检查。');
  w.write('docs/b.txt', '保存。');
  w.write('docs/view.tsx', 'const view = <p>进行检查。</p>;');
  w.write('docs/data.json', '{"值":"进行检查"}');
  w.write('docs/image.bin', '进行检查。');
  for (const name of ['.hidden', 'node_modules', 'dist', 'build', 'out', 'coverage', 'vendor', 'target']) {
    w.write(`docs/${name}/excluded.md`, '点击「保存」。');
  }
  const r = report(w.run(['--json', 'docs', 'docs/a.md', input, './docs/../docs/a.md']));
  assert.equal(r.files.length, 3);
  assert.equal(new Set(r.files.map((f) => f.path)).size, 3);
  assert.equal(issuesFor(r, 'G4').length, 2);
  assert.equal(r.files.find((f) => f.path.endsWith('view.tsx')).profile, 'for-web-dev');
  for (const name of ['AGENTS.md', 'CLAUDE.md', 'SKILL.md']) {
    w.write(name, '保存。');
    assert.equal(report(w.run(['--json', name])).files[0].profile, 'for-instruction-writing');
  }
  w.write('-draft.md', '进行检查。');
  assert.equal(w.run(['--json', '-draft.md']).status, 2);
  assert.equal(issuesFor(report(w.run(['--json', '--', '-draft.md'])), 'G4').length, 1);
});

test('file links and linked parent directories are rejected; recursive links are not followed', (t) => {
  const w = workspace(t);
  const input = w.write('real/doc.md', '进行检查。');
  symlinkSync(input, join(w.root, 'file.md'));
  symlinkSync(join(w.root, 'real'), join(w.root, 'parent'));
  symlinkSync(join(w.root, 'missing'), join(w.root, 'broken.md'));
  for (const path of ['file.md', 'parent', 'parent/doc.md', 'broken.md']) {
    const r = w.run(['--json', path]);
    assert.equal(r.status, 2, path);
    assert.match(r.stderr, /符号链接/);
  }
  symlinkSync(w.root, join(w.root, 'real/loop'));
  symlinkSync(input, join(w.root, 'real/alias.md'));
  const r = report(w.run(['--json', 'real']));
  assert.equal(r.files.length, 1);
  assert.equal(issuesFor(r, 'G4').length, 1);
});

test('checker leaves all selected file bytes and directory entries unchanged on success and failure', (t) => {
  const w = workspace(t);
  const inputs = [
    w.write('doc.md', Buffer.from('\ufeff进行检查。\r\n点击「保存」。\r\n')),
    w.write('view.js', 'const title = "进行检查";\n'),
    w.write('data.json', '{"进行":"赋能"}\n'),
    w.write('review.json', '{"version":1,"decisions":[]}\n'),
  ];
  const before = inputs.map((path) => readFileSync(path));
  const names = readdirSync(w.root).sort();
  report(w.run(['--json', ...inputs, '--quotes', 'preserve']));
  report(w.run(['--json', ...inputs]), 1);
  assert.equal(w.run(['--quotes', 'bad', ...inputs]).status, 2);
  assert.deepEqual(inputs.map((path) => readFileSync(path)), before);
  assert.deepEqual(readdirSync(w.root).sort(), names);
});

test('a symlink followed by dot-dot is still rejected before path normalization', (t) => {
  const w = workspace(t);
  w.write('real/doc.md', '进行检查。');
  symlinkSync(join(w.root, 'real'), join(w.root, 'parent'));
  for (const path of ['parent/../real/doc.md', join(w.root, 'parent') + '/../real/doc.md']) {
    const r = w.run(['--json', path]);
    assert.equal(r.status, 2, path);
    assert.match(r.stderr, /符号链接/);
  }
  assert.equal(issuesFor(report(w.run(['--json', 'real/../real/doc.md'])), 'G4').length, 1);
  const invalidParent = w.run(['--json', 'real/doc.md/../doc.md']);
  assert.equal(invalidParent.status, 2);
  assert.match(invalidParent.stderr, /不是目录/);
});

test('review file paths use the same symlink checks as input files', (t) => {
  const w = workspace(t);
  const review = w.write('real/review.json', '{"version":1,"decisions":[]}');
  symlinkSync(review, join(w.root, 'review.json'));
  symlinkSync(join(w.root, 'real'), join(w.root, 'parent'));
  for (const path of ['review.json', 'parent/review.json', 'parent/../real/review.json']) {
    const r = w.run(['--json', '--anti-echo', '--review-decisions', path], '保存。');
    assert.equal(r.status, 2, path);
    assert.match(r.stderr, /符号链接/);
  }
  report(w.run(['--json', '--anti-echo', '--review-decisions', 'real/review.json'], '保存。'));
});

test('FIFO input is rejected without blocking, and is skipped during directory walks', { skip: process.platform === 'win32' }, (t) => {
  const w = workspace(t);
  const fifo = join(w.root, 'pipe.md');
  const created = spawnSync('mkfifo', [fifo], { encoding: 'utf8', timeout: 10000 });
  assert.ifError(created.error);
  assert.equal(created.status, 0, created.stderr);
  const r = w.run(['--json', fifo]);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /不是普通文件/);
  w.write('visible.md', '进行检查。');
  const walked = report(w.run(['--json', w.root]));
  assert.equal(walked.files.length, 1);
  assert.equal(issuesFor(walked, 'G4').length, 1);
});

test('report keeps emoji UTF-8 valid (B19), handles many backticks (E02), preserves first CLI error (E05) and streams all-empty files safely', (t) => {
  const w = workspace(t);
  const emojiOut = w.run(['--format', 'text'], '🚀'.repeat(25) + '进行检查。' + '🎉'.repeat(50) + '\n');
  assert.equal(emojiOut.status, 0);
  assert.equal(emojiOut.stdout.includes('\uFFFD'), false);

  const manyBackticks = w.run(['--format', 'markdown'], '`' + 'a`'.repeat(3000) + '进行检查。\n');
  assert.equal(manyBackticks.status, 0);

  const firstErr = w.run(['--unknown-first', '--max-errors', '-1'], '保存。\n');
  assert.equal(firstErr.status, 2);
  assert.match(firstErr.stderr, /--unknown-first/);

  w.write('all-empty/a.md', '  \n');
  w.write('all-empty/b.md', '\t\n');
  const allEmpty = w.run(['--json', 'all-empty']);
  assert.equal(allEmpty.status, 2);
  assert.equal(allEmpty.stdout, '');

  // Entry wrapper delays ESM import until after the Node 18+ check (E01).
  const entrySource = readFileSync(new URL('../check.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(entrySource, /^\s*import\s+.*from\s+['"]\.\/check\/src\/cli\.mjs['"]/m);
});

test('large (>150 KB) chunked piped stdin completes cleanly without macOS EAGAIN failures', async () => {
  const entry = fileURLToPath(new URL('../check.mjs', import.meta.url));
  const line = '系统按配置导出报表并记录日志，确保任务状态清晰可查。\n';
  const payload = line.repeat(2400) + '需要对其进行检查。\n'; // > 175 KB UTF-8
  assert.ok(Buffer.byteLength(payload, 'utf8') > 150 * 1024);

  const result = await new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [entry, '--json'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', reject);
    child.on('close', (status) => resolvePromise({ status, stdout, stderr }));

    // Write in 16 KB chunks spaced over ticks to exercise non-blocking pipe EAGAIN handling.
    const buf = Buffer.from(payload, 'utf8');
    let offset = 0;
    const pump = () => {
      if (offset >= buf.length) {
        child.stdin.end();
        return;
      }
      const next = buf.subarray(offset, offset + 16384);
      offset += next.length;
      if (child.stdin.write(next)) setTimeout(pump, 2);
      else child.stdin.once('drain', () => setTimeout(pump, 2));
    };
    pump();
  });

  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const parsed = JSON.parse(result.stdout);
  assert.equal(parsed.files[0].extraction.segments, 2401);
  assert.deepEqual(issuesFor(parsed, 'G4').map((i) => i.match), ['进行']);
});

test('module export surfaces are trimmed and CLI help documents --jit and --register with zero T009 hits', (t) => {
  assert.deepEqual(Object.keys(core).sort(), ['PROFILES', 'QUOTES', 'REGISTERS', 'STYLES', 'lintText', 'loadDictionary', 'quoteStyle']);
  assert.deepEqual(core.REGISTERS, ['auto', 'formal', 'interface', 'none']);
  assert.deepEqual(Object.keys(cli).sort(), ['runCheck']);

  const w = workspace(t);
  const help = w.run(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--jit/);
  assert.match(help.stdout, /--register/);

  const cliPath = fileURLToPath(new URL('../check/src/cli.mjs', import.meta.url));
  const cliLint = report(w.run(['--json', cliPath]));
  assert.ok(cliLint.files[0].extraction.segments >= 1);
  assert.deepEqual(issuesFor(cliLint, 'G17').filter((i) => i.match === '...'), []);
});

test('CLI rejects empty/whitespace paths, duplicate singleton flags, NUL-only input, and keeps first-error-wins', (t) => {
  const w = workspace(t);
  // Populate CWD so an accidental CWD fallback would falsely exit 0.
  w.write('doc.md', '保存。\n');
  for (const args of [['--json', ''], ['--json', '   '], ['--json', '--', ''], ['--json', '--', ' \t ']]) {
    const r = w.run(args);
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.match(r.stderr, /路径不能为空/, JSON.stringify(args));
    assert.equal(r.stdout, '', JSON.stringify(args));
  }

  for (const args of [
    ['--profile', 'for-document', '--profile', 'for-chat'],
    ['--style', 'relax-go', '--style', 'tech-doc'],
    ['--quotes', 'curly', '--quotes', 'corner'],
    ['--format', 'text', '--format', 'markdown'],
    ['--max-errors', '0', '--max-errors', '1'],
    ['--anti-echo', '--review-decisions', 'a.json', '--review-decisions', 'b.json'],
    ['--register', 'formal', '--register', 'none'],
  ]) {
    const r = w.run(args, '保存。\n');
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.match(r.stderr, /重复/, JSON.stringify(args));
    assert.equal(r.stdout, '', JSON.stringify(args));
  }

  for (const [args, expected] of [
    [['--profile', 'bad', '--unknown'], /未知场景/],
    [['--style', 'bad', '--unknown'], /未知风格/],
    [['--quotes', 'bad', '--unknown'], /未知引号约定/],
    [['--register', 'bad', '--unknown'], /未知语体检查范围/],
    [['--format', 'bad', '--unknown'], /--format/],
  ]) {
    const r = w.run(args, '保存。\n');
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.match(r.stderr, expected, JSON.stringify(args));
    assert.equal(r.stdout, '', JSON.stringify(args));
  }

  for (const args of [['--register'], ['--register', '--json'], ['--register', 'bad']]) {
    const r = w.run(args, '保存。\n');
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.equal(r.stdout, '', JSON.stringify(args));
  }

  for (const nulInput of ['\0', '\0\0\n']) {
    const r = w.run(['--json'], nulInput);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /输入为空/);
    assert.equal(r.stdout, '');
  }
  w.write('nul-only.md', '\0\0\n');
  const nulFile = w.run(['--json', 'nul-only.md']);
  assert.equal(nulFile.status, 2);
  assert.match(nulFile.stderr, /输入为空/);
});

test('core engine fixes BOM column alignment, isTopicHeading backticks/bare numerals, T009 single quotes, G19 lookahead and rawText G20 pointers', (t) => {
  const w = workspace(t);

  // Leading UTF-8 BOM stripped once before line splitting and extraction:
  const bom = core.lintText('\ufeff进行检查。\n');
  assert.equal(bom.issues.length, 1);
  assert.equal(bom.issues[0].col, 1);
  assert.equal(bom.issues[0].context, '进行检查。');
  const bomHeading = core.lintText('\ufeff# 数据库性能优化评估\n', { profile: 'for-document' });
  assert.equal(bomHeading.extraction.segments, 1);
  assert.deepEqual(bomHeading.issues.filter((i) => i.rule === 'G5'), []);

  // isTopicHeading: bare numerals flag G5 while backticked objects and real nouns exempt G5:
  for (const text of ['## 一 优化方案\n', '## 1 优化方案\n', '## 1.2 优化方案\n', '## <a id="x"></a>十二 优化方案\n']) {
    const r = report(w.run(['--json', '--profile', 'for-document'], text));
    assert.ok(issuesFor(r, 'G5').some((i) => i.match === '优化'), text);
  }
  for (const text of ['## `API` 优化方案\n', '## 一 接口优化方案\n', '## 一致性优化方案\n', '## 十分钟响应优化方案\n']) {
    const r = report(w.run(['--json', '--profile', 'for-document'], text));
    assert.equal(r.files[0].extraction.segments, 1, text);
    assert.deepEqual(issuesFor(r, 'G5').filter((i) => i.match === '优化'), [], text);
  }

  // T009 left-to-right maskChineseSingleQuotes:
  for (const text of [
    "'foo' 处理中... 'bar'\n",
    "'foo!' 处理中... 'bar'\n",
    "don't 处理中... can't\n",
    "长度 10' 处理中... 宽 20'\n",
    "'版本 2' 处理中... '版本 3'\n",
  ]) {
    const r = report(w.run(['--json', '--quotes', 'preserve'], text));
    assert.equal(issuesFor(r, 'G17').filter((i) => i.match === '...').length, 1, text);
  }
  for (const text of [
    "不要写 '加载中...'，应改用 “……”。\n",
    "不要写 'don't 加载中...'，应改用 “……”。\n",
    "don't '加载中...'\n",
  ]) {
    const r = report(w.run(['--json', '--quotes', 'preserve'], text));
    assert.deepEqual(issuesFor(r, 'G17').filter((i) => i.match === '...'), [], text);
  }

  // G19 lookahead captures consecutive boundaries on both sides of a single Han/ASCII character:
  const g19a = core.lintText('a中b');
  assert.deepEqual(
    g19a.issues.filter((i) => i.rule === 'G19').map((i) => [i.match, i.col]),
    [['a中', 1], ['中b', 2]],
  );
  const g19b = core.lintText('a中1文b');
  assert.deepEqual(
    g19b.issues.filter((i) => i.rule === 'G19').map((i) => [i.match, i.col]),
    [['a中', 1], ['中1', 2], ['1文', 3], ['文b', 4]],
  );

  // rawText propagation into antiEchoCandidates exempts backtick pointer end-to-end:
  const ptr = core.lintText('版本沿革：见 `CHANGELOG.md`。\n', { profile: 'for-document' });
  assert.equal(ptr.extraction.segments, 1);
  assert.deepEqual(ptr.issues.filter((i) => i.rule === 'G20'), []);
  const nonPtr = core.lintText('版本沿革：最初使用轮询。\n', { profile: 'for-document' });
  assert.equal(nonPtr.issues.filter((i) => i.rule === 'G20' && i.kind === 'history').length, 1);
});

test('CLI --jit aggregates avoid, register and recommended hints without altering default JSON, counts or exit codes', (t) => {
  const w = workspace(t);
  w.write('doc.md', '删除这份报告前先进行检查，补齐信任底子。用户问“清空”的含义。\n');
  w.write('App.tsx', 'const msg = "删除后保存草稿，再进行复核，先补底子，全部一起买";\n');

  const plainRes = w.run(['--json', 'doc.md', 'App.tsx']);
  const jitRes = w.run(['--json', '--jit', 'doc.md', 'App.tsx']);
  const plain = report(plainRes, 0);
  const withJit = report(jitRes, 0);

  assert.equal('jit' in plain, false);
  assert.deepEqual(Object.keys(plain), ['style', 'quotes', 'errors', 'warnings', 'files']);
  assert.equal(withJit.errors, plain.errors);
  assert.equal(withJit.warnings, plain.warnings);
  assert.deepEqual(withJit.files, plain.files);

  const avoidGo = withJit.jit.avoid.find((item) => item.avoid === '进行 + 动作名词');
  assert.ok(avoidGo);
  assert.equal(avoidGo.rule, 'G4');
  assert.equal(avoidGo.count, 2);
  assert.ok(avoidGo.why && avoidGo.use);

  const regBase = withJit.jit.register.find((item) => item.word === '底子');
  assert.ok(regBase);
  assert.equal(regBase.rule, 'G23');
  assert.equal(regBase.count, 2);
  assert.equal('except' in regBase, false);

  assert.deepEqual(withJit.jit.recommended.map((item) => item.word), ['删除', '检查', '保存']);
  assert.ok(withJit.jit.recommended[0].not_same_as.移除);

  // Exit code 1 (blocking G17 error) stays unchanged with --jit:
  const errPlain = w.run(['--json'], '点击「保存」。\n');
  const errJit = w.run(['--json', '--jit'], '点击「保存」。\n');
  assert.equal(errPlain.status, 1);
  assert.equal(errJit.status, 1);
  assert.deepEqual(JSON.parse(errJit.stdout).files, JSON.parse(errPlain.stdout).files);

  // Text & markdown reports render JIT section only when --jit is set and non-empty (including 0-issue files):
  const cleanWebText = w.run(['--profile', 'for-web-dev', '--jit'], '删除这份报告。\n');
  assert.equal(cleanWebText.status, 0);
  assert.match(cleanWebText.stdout, /JIT 词表与动作辨析提示/);
  assert.match(cleanWebText.stdout, /删除/);

  const cleanWebMd = w.run(['--profile', 'for-web-dev', '--format', 'markdown', '--jit'], '删除这份报告。\n');
  assert.equal(cleanWebMd.status, 0);
  assert.match(cleanWebMd.stdout, /## JIT 词表与动作辨析提示/);

  const noJitText = w.run(['--profile', 'for-web-dev'], '删除这份报告。\n');
  assert.equal(noJitText.status, 0);
  assert.doesNotMatch(noJitText.stdout, /JIT 词表与动作辨析提示/);

  const emptyJitText = w.run(['--profile', 'for-chat', '--jit'], '你好。\n');
  assert.equal(emptyJitText.status, 0);
  assert.doesNotMatch(emptyJitText.stdout, /JIT 词表与动作辨析提示/);
});

test('report excerpt adjusts for removed control bytes and clamps out-of-bounds columns cleanly', (t) => {
  const w = workspace(t);
  const ctrlInput = '\x00'.repeat(100) + '需要对其进行检查。\n';
  for (const format of ['text', 'markdown']) {
    const out = w.run(['--format', format], ctrlInput);
    assert.equal(out.status, 0);
    assert.match(out.stdout, /需要对其进行检查。/, format);
    assert.equal(/[\u0000-\u0008\u000b-\u001f\u007f]/.test(out.stdout), false, format);
  }

  const shifted = '\x01'.repeat(60) + '甲'.repeat(60) + '进行检查。' + '乙'.repeat(60) + '\n';
  const shiftedOut = w.run(['--format', 'text'], shifted);
  assert.equal(shiftedOut.status, 0);
  assert.match(shiftedOut.stdout, /进行检查。/);

  const synthetic = formatReport({
    style: 'relax-go',
    quotes: 'curly',
    errors: 0,
    warnings: 2,
    files: [{
      path: 'stdin.md',
      profile: 'for-document',
      issues: [
        { line: 1, col: 9999, rule: 'G4', level: 'warning', match: '进行', title: 't', reason: 'r', suggestion: 's', context: '需要对其进行检查。' },
        { line: 2, col: 500, rule: 'G4', level: 'warning', match: '进行', title: 't', reason: 'r', suggestion: 's' },
      ],
    }],
  });
  assert.match(synthetic, /需要对其进行检查。/);
  assert.match(synthetic, /原文：“进行”/);
});
