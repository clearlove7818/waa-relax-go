import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as core from '../check/src/core.mjs';
import * as cli from '../check/src/cli.mjs';
import { antiEchoFingerprint } from '../check/src/anti-echo.mjs';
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
    ...['--profile', '--style', '--quotes', '--format', '--max-errors', '--review-decisions', '--stdin-filename'].map((x) => [x]),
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
  assert.match(help.stdout, /--stdin-filename/);

  const cliPath = fileURLToPath(new URL('../check/src/cli.mjs', import.meta.url));
  const cliLint = report(w.run(['--json', cliPath]));
  assert.ok(cliLint.files[0].extraction.segments >= 1);
  for (const rule of ['G17', 'G19', 'G4', 'G5', 'G6', 'G7', 'G23', 'G12']) {
    assert.deepEqual(issuesFor(cliLint, rule), [], `cli.mjs self-lint ${rule}`);
  }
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
    ['--stdin-filename', 'a.tsx', '--stdin-filename', 'b.tsx'],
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

test('CLI --stdin-filename drives code extraction, profile inference, record exemption, protected-json and error boundaries without touching disk', (t) => {
  const w = workspace(t);

  // LandingCard.tsx with --register formal --jit --json:
  const landingTsx = [
    'export function LandingCard() {',
    '  return (',
    '    <section>',
    '      <p>点击这里查看详情，他们先进行复核，补齐底子，全部一起买，删除后保存草稿。</p>',
    '    </section>',
    '  );',
    '}',
    '',
  ].join('\n');
  const landing = report(w.run(['--stdin-filename', 'LandingCard.tsx', '--register', 'formal', '--jit', '--json'], landingTsx));
  assert.equal(landing.files[0].path, 'LandingCard.tsx');
  assert.equal(landing.files[0].profile, 'for-web-dev');
  assert.equal(landing.files[0].extraction.kind, 'code-strings');
  assert.equal(landing.files[0].extraction.segments, 1);
  assert.ok(issuesFor(landing, 'G20').some((i) => i.match.includes('点击这里')));
  assert.ok(issuesFor(landing, 'W1').some((i) => i.match === '他们'));
  assert.ok(issuesFor(landing, 'G4').some((i) => i.match === '进行'));
  const g23Issues = issuesFor(landing, 'G23');
  const g23Matches = g23Issues.map((i) => i.match);
  assert.ok(g23Matches.includes('底子'), JSON.stringify(g23Matches));
  assert.ok(g23Matches.includes('买'), JSON.stringify(g23Matches));
  assert.equal(g23Issues.find((i) => i.match === '底子')?.lexicon?.type, '比喻');
  assert.equal(g23Issues.find((i) => i.match === '买')?.lexicon?.type, '口语');
  assert.ok(landing.jit.avoid.some((item) => item.rule === 'G4'));
  assert.ok(landing.jit.register.some((item) => item.word === '底子'));
  assert.ok(landing.jit.register.some((item) => item.word === '买'));
  assert.deepEqual(landing.jit.recommended.map((item) => item.word), ['删除', '保存']);

  // Confirm default --register auto on .tsx stays in interface scope (flags metaphor 底子, not spoken 买):
  const landingAuto = report(w.run(['--stdin-filename', 'LandingCard.tsx', '--json'], landingTsx));
  assert.deepEqual(issuesFor(landingAuto, 'G23').map((i) => i.match), ['底子']);

  // Card.js: code-strings extraction skips JS comments and checks string literals:
  const cardJs = '// 进行检查\nconst label = "点击这里打开，进行检查。";\n';
  const card = report(w.run(['--stdin-filename', 'Card.js', '--json'], cardJs));
  assert.equal(card.files[0].path, 'Card.js');
  assert.equal(card.files[0].profile, 'for-web-dev');
  assert.equal(card.files[0].extraction.kind, 'code-strings');
  assert.equal(card.files[0].extraction.segments, 1);
  assert.equal(issuesFor(card, 'G4').length, 1);
  assert.ok(issuesFor(card, 'G20').length >= 1);

  // App.vue: code-strings extraction covers template text and script strings:
  const appVue = '<template><p>点击这里查看，他们已保存。</p></template>\n<script>const msg = "进行检查";</script>\n';
  const vue = report(w.run(['--stdin-filename', 'App.vue', '--json'], appVue));
  assert.equal(vue.files[0].path, 'App.vue');
  assert.equal(vue.files[0].profile, 'for-web-dev');
  assert.equal(vue.files[0].extraction.kind, 'code-strings');
  assert.ok(issuesFor(vue, 'G20').length >= 1);
  assert.ok(issuesFor(vue, 'W1').some((i) => i.match === '他们'));
  assert.equal(issuesFor(vue, 'G4').length, 1);

  // SKILL.md: infers for-instruction-writing profile:
  const skillText = '必须尽量保留原意。起因：最初使用轮询。\n';
  const skill = report(w.run(['--stdin-filename', 'SKILL.md', '--json'], skillText));
  assert.equal(skill.files[0].path, 'SKILL.md');
  assert.equal(skill.files[0].profile, 'for-instruction-writing');
  assert.equal(skill.files[0].extraction.kind, 'markdown-visible');
  assert.equal(issuesFor(skill, 'I2').length, 1);
  assert.ok(issuesFor(skill, 'G20').some((i) => i.kind === 'history'));

  // CHANGELOG.md: record-file exemption skips G20 history (unlike default stdin.md):
  const historyText = '版本沿革：最初使用轮询。\n';
  const defaultStdin = report(w.run(['--json'], historyText));
  assert.equal(defaultStdin.files[0].path, 'stdin.md');
  assert.equal(issuesFor(defaultStdin, 'G20').filter((i) => i.kind === 'history').length, 1);
  const changelog = report(w.run(['--stdin-filename', 'CHANGELOG.md', '--json'], historyText));
  assert.equal(changelog.files[0].path, 'CHANGELOG.md');
  assert.equal(changelog.files[0].profile, 'for-document');
  assert.equal(changelog.files[0].extraction.segments, 1);
  assert.deepEqual(issuesFor(changelog, 'G20').filter((i) => i.kind === 'history'), []);

  // locale.json: protected-json yields 0 segments, empty issues and exit 0:
  const locale = report(w.run(['--stdin-filename', 'locale.json', '--json'], '{"title":"进行检查，点击「保存」"}\n'), 0);
  assert.equal(locale.files[0].path, 'locale.json');
  assert.equal(locale.files[0].extraction.kind, 'protected-json');
  assert.equal(locale.files[0].extraction.segments, 0);
  assert.deepEqual(locale.files[0].issues, []);
  assert.equal(locale.errors, 0);
  assert.equal(locale.warnings, 0);

  // Error boundaries (exit 2, empty stdout):
  w.write('doc.md', '保存。\n');
  w.write('-draft.md', '保存。\n');
  for (const [args, pattern] of [
    [['--json', '--stdin-filename', 'App.tsx', 'doc.md'], /仅用于标准输入/],
    [['--json', 'doc.md', '--stdin-filename', 'App.tsx'], /仅用于标准输入/],
    [['--json', '--stdin-filename', 'App.tsx', '--', '-draft.md'], /仅用于标准输入/],
    [['--json', '--stdin-filename'], /有效值/],
    [['--json', '--stdin-filename', ''], /有效值/],
    [['--json', '--stdin-filename', '   '], /有效值/],
    [['--json', '--stdin-filename', '--json'], /有效值/],
    [['--json', '--stdin-filename', 'a.tsx', '--stdin-filename', 'b.tsx'], /重复/],
    [['--json', '--unknown', '--stdin-filename', 'App.tsx', 'doc.md'], /--unknown/],
  ]) {
    const r = w.run(args, '保存。\n');
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.equal(r.stdout, '', JSON.stringify(args));
    assert.match(r.stderr, pattern, JSON.stringify(args));
  }

  // Empty stdin with --stdin-filename fails with exit 2 and empty stdout:
  for (const emptyInput of ['', ' \n\t']) {
    const r = w.run(['--json', '--stdin-filename', 'App.tsx'], emptyInput);
    assert.equal(r.status, 2);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /输入为空/);
  }

  // NUL byte in --stdin-filename (tested via runCheck because spawnSync forbids NUL in argv):
  const origLog = console.log;
  const origErr = console.error;
  const outLogs = [];
  const errLogs = [];
  let nulStatus;
  console.log = (...items) => outLogs.push(items.join(' '));
  console.error = (...items) => errLogs.push(items.join(' '));
  try {
    nulStatus = cli.runCheck(['--json', '--stdin-filename', 'App\0.tsx']);
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
  assert.equal(nulStatus, 2);
  assert.deepEqual(outLogs, []);
  assert.match(errLogs.join('\n'), /空字节/);
});

test('macOS system-root aliases /tmp and /var resolve cleanly while rejecting escapes and inner symlinks', { skip: process.platform !== 'darwin' }, (t) => {
  const w = workspace(t);
  const macReal = mkdtempSync('/private/tmp/relax-go-mac-');
  const tmpdirRoot = mkdtempSync(join(tmpdir(), 'relax-go-tmpdir-'));
  let varReal = null;
  try {
    varReal = mkdtempSync('/private/var/tmp/relax-go-var-');
  } catch (error) {
    if (!['EACCES', 'EPERM', 'EROFS'].includes(error?.code)) throw error;
  }
  t.after(() => {
    rmSync(macReal, { recursive: true, force: true });
    rmSync(tmpdirRoot, { recursive: true, force: true });
    if (varReal) rmSync(varReal, { recursive: true, force: true });
  });

  try {
    const macName = basename(macReal);
    const macAlias = join('/tmp', macName);
    const docReal = join(macReal, 'doc.md');
    const docAlias = join(macAlias, 'doc.md');
    const revReal = join(macReal, 'rev.json');
    const revAlias = join(macAlias, 'rev.json');
    const tmpdirDoc = join(tmpdirRoot, 'doc.md');

    writeFileSync(docReal, '版本沿革：最初使用轮询。进行检查。\n');
    writeFileSync(tmpdirDoc, '进行检查。\n');

    // /tmp/<dir>/doc.md and /tmp/<dir> succeed and resolve to /private/tmp/...:
    const single = report(w.run(['--json', docAlias]));
    assert.equal(single.files.length, 1);
    assert.equal(single.files[0].path, docReal);
    assert.equal(issuesFor(single, 'G4').length, 1);

    const dirWalk = report(w.run(['--json', macAlias]));
    assert.equal(dirWalk.files.length, 1);
    assert.equal(dirWalk.files[0].path, docReal);

    // Un-realpathed tmpdir() succeeds regardless of TMPDIR override:
    const tmpdirRealDoc = realpathSync(tmpdirDoc);
    const tmpdirRes = report(w.run(['--json', tmpdirDoc]));
    assert.equal(tmpdirRes.files.length, 1);
    assert.equal(tmpdirRes.files[0].path, tmpdirRealDoc);
    assert.equal(issuesFor(tmpdirRes, 'G4').length, 1);

    // Explicitly verify /var -> private/var alias (prefers /private/var/tmp so custom TMPDIR=/tmp cannot silently skip /var):
    const varTargetReal = varReal
      ? join(varReal, 'doc.md')
      : (tmpdirRealDoc.startsWith('/private/var/') ? tmpdirRealDoc : null);
    if (varReal) writeFileSync(varTargetReal, '进行检查。\n');
    if (varTargetReal) {
      const explicitVarAlias = varTargetReal.slice('/private'.length);
      assert.ok(explicitVarAlias.startsWith('/var/'), explicitVarAlias);
      const explicitVarRes = report(w.run(['--json', explicitVarAlias]));
      assert.equal(explicitVarRes.files.length, 1);
      assert.equal(explicitVarRes.files[0].path, varTargetReal);
      assert.equal(issuesFor(explicitVarRes, 'G4').length, 1);
    } else {
      // Only possible inside a restricted sandbox where /private/var/tmp is non-writable AND TMPDIR was redirected outside /var:
      t.diagnostic('skipped /var positive alias check: /private/var/tmp not writable and TMPDIR outside /var');
    }

    // Passing both /tmp/<dir>/doc.md and /private/tmp/<dir>/doc.md deduplicates and matches 7-tuple Anti-Echo id:
    const pendingAlias = report(w.run(['--json', '--anti-echo', docAlias]), 1);
    const pendingReal = report(w.run(['--json', '--anti-echo', docReal]), 1);
    const dedup = report(w.run(['--json', '--anti-echo', docAlias, docReal]), 1);
    assert.equal(dedup.files.length, 1);
    assert.equal(dedup.files[0].path, docReal);
    assert.equal(pendingAlias.antiEcho.pending.length, 1);
    const pendingId = pendingAlias.antiEcho.pending[0].id;
    assert.equal(pendingReal.antiEcho.pending[0].id, pendingId);
    assert.equal(dedup.antiEcho.pending[0].id, pendingId);
    const g20Issue = dedup.files[0].issues.find((i) => i.rule === 'G20');
    assert.equal(antiEchoFingerprint(docReal, g20Issue, dedup.files[0].contentHash), pendingId);

    // --review-decisions /tmp/<dir>/rev.json succeeds with exit 0:
    writeFileSync(revReal, JSON.stringify({
      version: 1,
      decisions: [{ id: pendingId, decision: 'keep', reason: '测试 macOS 路径解析保留理由' }],
    }));
    const reviewed = report(w.run(['--json', '--anti-echo', '--review-decisions', revAlias, docAlias]), 0);
    assert.equal(reviewed.antiEcho.pending.length, 0);
    assert.equal(reviewed.antiEcho.accepted.length, 1);
    assert.equal(reviewed.antiEcho.accepted[0].id, pendingId);

    // Escapes out of /tmp alias and inner/parent symlinks still fail with exit 2 and /符号链接/:
    symlinkSync(docReal, join(macReal, 'inner-link.md'));
    mkdirSync(join(macReal, 'real'));
    writeFileSync(join(macReal, 'real', 'doc.md'), '进行检查。\n');
    symlinkSync(join(macReal, 'real'), join(macReal, 'linked-parent'));

    for (const badPath of [
      '/tmp/..',
      '/tmp/../private/tmp',
      '/var/..',
      `/tmp/${macName}/../../etc`,
      `/tmp/${macName}/inner-link.md`,
      `/tmp/${macName}/linked-parent/../real/doc.md`,
    ]) {
      const r = w.run(['--json', badPath]);
      assert.equal(r.status, 2, badPath);
      assert.equal(r.stdout, '', badPath);
      assert.match(r.stderr, /符号链接/, badPath);
    }
  } finally {
    rmSync(macReal, { recursive: true, force: true });
    rmSync(tmpdirRoot, { recursive: true, force: true });
    if (varReal) rmSync(varReal, { recursive: true, force: true });
  }

  assert.equal(existsSync(macReal), false);
  assert.equal(existsSync(tmpdirRoot), false);
  if (varReal) assert.equal(existsSync(varReal), false);
});
