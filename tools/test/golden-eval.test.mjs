import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lintText, loadDictionary } from '../check/src/core.mjs';
import { antiEchoFingerprint } from '../check/src/anti-echo.mjs';
import { parseSimpleYamlList } from '../check/src/yaml.mjs';
import { workspace, report, issuesFor } from './helpers.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const STOP_LINE_QUOTE = '> 以下为研发、运维与跨会话 AI 查阅的技术契约与维护红线；产品阅读可到此结束。';

const ALL_MD_FILES = [
  'SKILL.md',
  'README.md',
  'UPGRADE.md',
  'UPSTREAM-BASELINE.md',
  'THIRD_PARTY_NOTICES.md',
  'dictionary/SCHEMA.md',
  'tools/README.md',
  'rules/for-all.md',
  'rules/for-chat.md',
  'rules/for-document.md',
  'rules/for-web-dev.md',
  'rules/for-instruction-writing.md',
  'references/activation-and-scope.md',
  'references/editing-workflow.md',
  'references/interaction.md',
  'references/tech-doc-compatibility.md',
];

const RUNTIME_MD_FILES = [
  'SKILL.md',
  'rules/for-all.md',
  'rules/for-chat.md',
  'rules/for-document.md',
  'rules/for-web-dev.md',
  'rules/for-instruction-writing.md',
  'references/activation-and-scope.md',
  'references/editing-workflow.md',
  'references/interaction.md',
  'references/tech-doc-compatibility.md',
];

function walkRepoFiles(dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    if (name === '.git' || name === '.DS_Store') continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkRepoFiles(full, out);
    else out.push(relative(REPO_ROOT, full).replaceAll('\\', '/'));
  }
  return out;
}

function stripFencedCode(markdown) {
  const lines = markdown.split(/\r?\n/);
  const out = [];
  let fence = null;
  for (const line of lines) {
    if (fence) {
      const m = line.match(/^ {0,3}(`+|~+)[ \t]*$/);
      if (m && m[1][0] === fence.ch && m[1].length >= fence.len) fence = null;
      out.push('');
      continue;
    }
    const open = line.match(/^ {0,3}(?:(`{3,})[^`]*$|(~{3,}))/);
    if (open) {
      const token = open[1] ?? open[2];
      fence = { ch: token[0], len: token.length };
      out.push('');
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}

function gfmSlug(rawHeading) {
  const cleaned = rawHeading
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .trim()
    .toLowerCase();
  return cleaned
    .replace(/[^\p{L}\p{N}\u4e00-\u9fff -]/gu, '')
    .replace(/ /g, '-');
}

function collectAnchors(markdown) {
  const stripped = stripFencedCode(markdown);
  const anchors = new Set();
  for (const m of stripped.matchAll(/<a\s+id="([^"]+)"\s*>/g)) {
    anchors.add(m[1]);
  }
  const slugCounts = new Map();
  for (const line of stripped.split('\n')) {
    const hm = line.match(/^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+[ \t]*)?$/);
    if (!hm) continue;
    const base = gfmSlug(hm[1]);
    if (!base) continue;
    const count = slugCounts.get(base) ?? 0;
    slugCounts.set(base, count + 1);
    anchors.add(count === 0 ? base : `${base}-${count}`);
  }
  return anchors;
}

function collectRelativeLinks(markdown) {
  const stripped = stripFencedCode(markdown)
    .replace(/(`+)[\s\S]*?\1/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  const links = [];
  for (const m of stripped.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const target = m[1];
    if (/^(?:https?:|mailto:|tel:)/i.test(target)) continue;
    links.push(target);
  }
  return links;
}

// Suite 1: Inventory, 58 rules, 93 YAML entries, 100% relative link/anchor resolution & zero local path leak.
test('Suite 1: repo inventory (42 files, 58 rules, 93 YAML), 100% relative links/anchors, and zero local path leaks', () => {
  const files = walkRepoFiles(REPO_ROOT);
  assert.equal(files.length, 42, `expected 42 active repo files, got ${files.length}: ${files.join(', ')}`);
  assert.equal(files.filter((f) => f.endsWith('.md')).length, 16);
  assert.equal(files.filter((f) => f.startsWith('dictionary/') && f.endsWith('.yaml')).length, 4);
  assert.equal(files.filter((f) => f.startsWith('tools/check') && f.endsWith('.mjs')).length, 9);
  assert.equal(files.filter((f) => f.startsWith('tools/test/') && f.endsWith('.mjs')).length, 7);
  for (const compliance of [
    'LICENSE', 'LICENSE-CODE', 'THIRD_PARTY_NOTICES.md',
    'licenses/STC-MIT.txt', 'licenses/i-have-adhd-MIT.txt', 'licenses/tech-doc-MIT.txt',
  ]) {
    assert.ok(files.includes(compliance), `missing compliance file: ${compliance}`);
  }

  // Verify 58 rule anchors exist across rules/*.md.
  const expectedRuleIds = [
    ...Array.from({ length: 23 }, (_, i) => `g${i + 1}`),
    ...Array.from({ length: 10 }, (_, i) => `c${i + 1}`),
    ...Array.from({ length: 8 }, (_, i) => `d${i + 1}`),
    ...Array.from({ length: 9 }, (_, i) => `w${i + 1}`),
    ...Array.from({ length: 8 }, (_, i) => `i${i + 1}`),
  ];
  const ruleAnchors = new Set();
  for (const rel of ['rules/for-all.md', 'rules/for-chat.md', 'rules/for-document.md', 'rules/for-web-dev.md', 'rules/for-instruction-writing.md']) {
    for (const a of collectAnchors(readFileSync(join(REPO_ROOT, rel), 'utf8'))) ruleAnchors.add(a);
  }
  assert.equal(expectedRuleIds.length, 58);
  for (const id of expectedRuleIds) assert.ok(ruleAnchors.has(id), `missing rule anchor #${id}`);

  // Verify 93 YAML entries (51 + 29 + 10 + 3) by actually parsing all 4 controlled YAML files.
  const dict = loadDictionary();
  const terms = parseSimpleYamlList(
    readFileSync(join(REPO_ROOT, 'dictionary/terms.example.yaml'), 'utf8'),
    'dictionary/terms.example.yaml',
  );
  assert.equal(terms.length, 3);
  assert.equal(dict.avoid.length + dict.recommended.length + dict.register.length + terms.length, 93);

  // Verify 100% relative links and anchors across all 16 Markdown files and zero local absolute path leaks.
  const anchorCache = new Map();
  const getAnchors = (absPath) => {
    if (!anchorCache.has(absPath)) anchorCache.set(absPath, collectAnchors(readFileSync(absPath, 'utf8')));
    return anchorCache.get(absPath);
  };
  let totalLinks = 0;
  for (const rel of ALL_MD_FILES) {
    const abs = join(REPO_ROOT, rel);
    const content = readFileSync(abs, 'utf8');
    assert.doesNotMatch(content, /\/Users\/|C:\\Users\\|\/home\/[a-z]/i, `local machine path leaked in ${rel}`);
    for (const target of collectRelativeLinks(content)) {
      totalLinks += 1;
      const [filePart, hashPart] = target.split('#');
      const dest = filePart ? resolve(dirname(abs), filePart) : abs;
      assert.ok(existsSync(dest), `broken relative link in ${rel}: ${target}`);
      if (hashPart) {
        const decoded = decodeURIComponent(hashPart);
        const anchors = getAnchors(dest);
        assert.ok(anchors.has(decoded) || anchors.has(decoded.toLowerCase()), `broken anchor in ${rel}: ${target}`);
      }
    }
  }
  assert.ok(totalLinks >= 100, `expected >= 100 verified relative links, got ${totalLinks}`);
});

// Suite 2: doc-vibe-map 6-gate mechanical validation on README.md, UPGRADE.md, and UPSTREAM-BASELINE.md.
test('Suite 2: doc-vibe-map living-document 6-gate contract holds on README.md, UPGRADE.md, and UPSTREAM-BASELINE.md', () => {
  const mapDocs = ['README.md', 'UPGRADE.md', 'UPSTREAM-BASELINE.md'];
  const allExplicitIds = [];

  for (const rel of mapDocs) {
    const raw = readFileSync(join(REPO_ROOT, rel), 'utf8');
    const lines = raw.split(/\r?\n/);
    assert.match(lines[0], /^# /, `${rel} must start with single H1`);
    assert.ok(lines.slice(1, 5).some((l) => l.includes('<!-- doc-vibe-map')), `${rel} missing <!-- doc-vibe-map header`);

    const stripped = stripFencedCode(raw);
    for (const m of stripped.matchAll(/<a\s+id="([^"]+)"\s*>/g)) {
      allExplicitIds.push(`${rel}#${m[1]}`);
    }

    if (rel === 'README.md' || rel === 'UPGRADE.md') {
      const stopIdx = lines.indexOf('---');
      assert.ok(stopIdx > 6, `${rel} missing physical stop-line ---`);
      assert.equal(lines[stopIdx + 1], STOP_LINE_QUOTE, `${rel} missing verbatim stop-line quote`);

      const upper = lines.slice(0, stopIdx).join('\n').replace(/<!--[\s\S]*?-->/g, '');
      assert.doesNotMatch(upper, /`/, `${rel} upper zone must not contain backticks`);
      assert.doesNotMatch(upper, /\[[^\]]+\]\([^)]+\)/, `${rel} upper zone must not contain clickable links`);
      assert.doesNotMatch(upper, /\b[0-9a-f]{7,40}\b/, `${rel} upper zone must not contain commit SHAs`);

      // Verify every upper-zone table satisfies >= 3 columns and >= 3 data rows.
      const upperLines = upper.split('\n');
      for (let i = 0; i < upperLines.length; i += 1) {
        if (/^\|.*\|$/.test(upperLines[i].trim()) && /^\|(?:\s*:?-+:?\s*\|)+$/.test((upperLines[i + 1] ?? '').trim())) {
          const cols = upperLines[i].trim().slice(1, -1).split('|').length;
          let rows = 0;
          let j = i + 2;
          while (j < upperLines.length && /^\|.*\|$/.test(upperLines[j].trim())) {
            rows += 1;
            j += 1;
          }
          assert.ok(cols >= 3 && rows >= 3, `${rel} upper table must be >= 3x3, got ${cols}x${rows}`);
          i = j - 1;
        }
      }
    }

    if (rel === 'UPGRADE.md' || rel === 'UPSTREAM-BASELINE.md') {
      assert.match(raw, /\(README\.md#baseline\)/, `${rel} must link to README.md#baseline`);
    }
  }

  assert.deepEqual(allExplicitIds, ['README.md#baseline'], 'only README.md#baseline may declare <a id> in the map-doc tree');
});

// Suite 3: Whole-repo 16-file dogfooding (--anti-echo) + 10 runtime docs I1/I2 zero-violation gate.
test('Suite 3: all 16 active Markdown docs pass --anti-echo with 0 errors/0 pending, and 10 runtime docs have 0 I1/I2 issues', (t) => {
  const w = workspace(t);
  const absPaths = ALL_MD_FILES.map((rel) => join(REPO_ROOT, rel));
  const res = report(w.run(['--anti-echo', '--json', ...absPaths]), 0);
  assert.equal(res.errors, 0);
  assert.equal(res.antiEcho.pending.length, 0);
  assert.equal(res.warnings, 1, `expected only the sole for-all.md 像素对齐 example warning, got ${res.warnings}: ${JSON.stringify(res.files.flatMap((f) => f.issues.map((i) => `${f.path}:${i.line}[${i.rule}:${i.match}]`)))}`);
  assert.equal(res.files.length, 16);
  for (const file of res.files) {
    assert.ok(file.extraction.segments >= 1, `empty extraction on ${file.path}`);
  }

  const dict = loadDictionary();
  for (const rel of RUNTIME_MD_FILES) {
    const content = readFileSync(join(REPO_ROOT, rel), 'utf8');
    const instRes = lintText(content, { path: rel, profile: 'for-instruction-writing', dictionary: dict });
    assert.ok(instRes.extraction.segments >= 1, `empty extraction on ${rel}`);
    const i12 = instRes.issues.filter((i) => i.rule === 'I1' || i.rule === 'I2');
    assert.deepEqual(i12, [], `unexpected I1/I2 in ${rel}: ${JSON.stringify(i12)}`);
  }
});

// Suite 4: 100 KB odd-quote & 500 KB mixed payload linear performance gate.
test('Suite 4: 100 KB odd-quote inch line (< 100 ms) and 500 KB mixed payload (< 800 ms) stay strictly linear', () => {
  const dict = loadDictionary();
  const oddQuoteLine = '12" '.repeat(25001) + '支持 "保存"。\n';
  assert.ok(Buffer.byteLength(oddQuoteLine, 'utf8') >= 100_000);
  const t0 = performance.now();
  const r1 = lintText(oddQuoteLine, { path: 'odd.md', profile: 'for-document', dictionary: dict });
  const dt1 = performance.now() - t0;
  assert.ok(dt1 < 100, `odd-quote 100 KB took ${dt1.toFixed(1)} ms (limit 100 ms)`);
  assert.deepEqual(r1.issues.filter((i) => i.rule === 'G17').map((i) => i.match), ['"保存"']);

  const block = [
    '# 系统模块说明',
    '用户保存草稿后系统按配置同步状态，记录日志并保留上下文。',
    '```js',
    'const re = /[/*]/g; const label = "跳过代码围栏";',
    '```',
    '<!-- 注释 ` 反引号 --> 报价 100 元，包含税费说明。',
    '',
  ].join('\n');
  const repeats = Math.ceil((512 * 1024) / Buffer.byteLength(block, 'utf8'));
  const bigDoc = block.repeat(repeats) + '\n需要对其进行检查。\n';
  assert.ok(Buffer.byteLength(bigDoc, 'utf8') >= 500 * 1024);
  const t1 = performance.now();
  const r2 = lintText(bigDoc, { path: 'big.md', profile: 'for-document', dictionary: dict });
  const dt2 = performance.now() - t1;
  assert.ok(dt2 < 800, `500 KB mixed doc took ${dt2.toFixed(1)} ms (limit 800 ms)`);
  assert.ok(r2.issues.some((i) => i.rule === 'G4' && i.match === '进行'));
});

// Suite 5: 12 Canonical Mother-Cases (M01-M12).
test('Suite 5: 12 canonical mother-cases (M01-M12) lock mechanisms, compatibility, and bugfixes', (t) => {
  const w = workspace(t);

  // M01: One-screen decision layer presence + for-chat rule enforcement.
  const skillText = readFileSync(join(REPO_ROOT, 'SKILL.md'), 'utf8');
  const chatRuleText = readFileSync(join(REPO_ROOT, 'rules/for-chat.md'), 'utf8');
  const interText = readFileSync(join(REPO_ROOT, 'references/interaction.md'), 'utf8');
  assert.ok(Buffer.byteLength(skillText, 'utf8') < 8192);
  assert.match(skillText, /价值决策卡/);
  assert.match(chatRuleText, /价值决策卡/);
  assert.match(interText, /价值决策卡/);
  const m01Bad = report(w.run(['--json', '--profile', 'for-chat'], '按 for-chat 处理！'), 1);
  assert.equal(issuesFor(m01Bad, 'C3').length, 1);
  assert.equal(issuesFor(m01Bad, 'G20').length, 1);
  assert.match(skillText, /--profile for-chat --register interface --jit/);
  assert.match(chatRuleText, /--profile for-chat --register interface --jit/);
  const m01Auto = report(w.run(['--json', '--profile', 'for-chat'], '全部一起买，先补信任底子。\n'), 0);
  assert.equal(issuesFor(m01Auto, 'G23').length, 0);
  const m01Iface = report(w.run(['--json', '--profile', 'for-chat', '--register', 'interface', '--jit'], '全部一起买，先补信任底子。\n'), 0);
  assert.deepEqual(issuesFor(m01Iface, 'G23').map((i) => i.match), ['底子']);
  assert.deepEqual(m01Iface.jit.register.map((x) => x.word), ['底子']);

  // M02: Tax/permission/irreversible boundary + Anti-Echo 7-tuple keep parity.
  const m02Doc = '报价 1200 元（不含税）。删除后数据不能恢复。\n';
  const m02File = w.write('quote.md', m02Doc);
  const m02First = report(w.run(['--json', '--anti-echo', m02File]), 1);
  assert.equal(m02First.antiEcho.pending.length, 1);
  const m02Issue = issuesFor(m02First, 'G20')[0];
  const m02Hash = createHash('sha256').update(m02Doc).digest('hex');
  assert.equal(m02First.antiEcho.pending[0].id, antiEchoFingerprint(m02First.files[0].path, m02Issue, m02Hash));
  const m02Rev = w.write('m02-rev.json', JSON.stringify({
    version: 1,
    decisions: [{ id: m02First.antiEcho.pending[0].id, decision: 'keep', reason: '不含税为计价边界，删去会误导报价预期。' }],
  }));
  const m02Kept = report(w.run(['--json', '--anti-echo', '--review-decisions', m02Rev, m02File]), 0);
  assert.equal(m02Kept.antiEcho.pending.length, 0);

  // M03: Draft-without-YAML + --jit feeding without altering issues[]/counts/exit code.
  const m03Input = '进行保存并删除记录，系统异常。警告：注意备份。\n';
  const m03Base = report(w.run(['--json', '--profile', 'for-web-dev'], m03Input), 0);
  const m03Jit = report(w.run(['--json', '--profile', 'for-web-dev', '--jit'], m03Input), 0);
  assert.equal(m03Base.jit, undefined);
  assert.deepEqual(m03Jit.files[0].issues, m03Base.files[0].issues);
  assert.equal(m03Jit.errors, m03Base.errors);
  assert.equal(m03Jit.warnings, m03Base.warnings);
  assert.ok(m03Jit.jit.avoid.some((x) => x.avoid.includes('进行')));
  assert.ok(m03Jit.jit.avoid.some((x) => x.avoid.includes('异常')));
  assert.deepEqual(
    m03Jit.jit.recommended.map((x) => x.word).sort(),
    ['保存', '删除', '注意', '警告'].sort(),
  );

  // M04: Single-pass .tsx & .js JSX UI + formal register via --register formal --jit (disk and zero-tempfile --stdin-filename parity).
  const m04Src = 'export const View = () => <section><p>点击这里可以查看多少钱，先补信任底子。</p></section>;\n';
  for (const fname of ['Landing.tsx', 'Card.js']) {
    const fp = w.write(fname, m04Src);
    const r = report(w.run(['--json', '--register', 'formal', '--jit', fp]), 0);
    assert.equal(r.files[0].profile, 'for-web-dev', fname);
    assert.ok(issuesFor(r, 'G20').length >= 1, `${fname} should keep UI-echo`);
    assert.deepEqual(issuesFor(r, 'G23').map((i) => i.match), ['多少钱', '底子'], fname);
    assert.deepEqual(r.jit.register.map((x) => x.word), ['多少钱', '底子'], fname);
  }
  const m04Stdin = report(w.run(['--json', '--stdin-filename', 'Landing.tsx', '--register', 'formal', '--jit'], m04Src), 0);
  assert.equal(m04Stdin.files[0].path, 'Landing.tsx');
  assert.equal(m04Stdin.files[0].profile, 'for-web-dev');
  assert.equal(m04Stdin.files[0].extraction.kind, 'code-strings');
  assert.ok(issuesFor(m04Stdin, 'G20').length >= 1);
  assert.deepEqual(issuesFor(m04Stdin, 'G23').map((i) => i.match), ['多少钱', '底子']);
  assert.deepEqual(m04Stdin.jit.register.map((x) => x.word), ['多少钱', '底子']);

  // M05: Literary & quoted dialogue G23 exemption vs unquoted formal flagging.
  const m05Quoted = report(w.run(['--json', '--profile', 'for-document'], '受访者说“这是产品的护城河，一共多少钱”。\n'), 0);
  assert.equal(issuesFor(m05Quoted, 'G23').length, 0);
  const m05Formal = report(w.run(['--json', '--profile', 'for-document'], '这是产品的护城河，一共多少钱。\n'), 0);
  assert.deepEqual(issuesFor(m05Formal, 'G23').map((i) => i.match), ['护城河', '多少钱']);

  // M06: Activation vs stop disambiguation, <= 12-line resident micro-contract & .git-less installed-copy upgrade guard.
  const actText = readFileSync(join(REPO_ROOT, 'references/activation-and-scope.md'), 'utf8');
  const stopMatches = [...actText.matchAll(/不要用这个表达模式/g)];
  assert.equal(stopMatches.length, 1);
  assert.ok(actText.indexOf('## 停止与手动开启') < stopMatches[0].index);
  const microBlock = actText.match(/全局常驻微契约模板[\s\S]*?```text\r?\n([\s\S]*?)\r?\n```/);
  assert.ok(microBlock, 'missing 全局常驻微契约模板 block');
  assert.ok(microBlock[1].split(/\r?\n/).length <= 12);
  const upgradeText = readFileSync(join(REPO_ROOT, 'UPGRADE.md'), 'utf8');
  assert.match(skillText, /无 Git 源仓不在安装副本改文件/);
  assert.match(upgradeText, /跳过 `git` 命令/);
  assert.match(upgradeText, /不得在无 `\.git` 的宿主安装副本原地改文件/);

  // M07: Backtick/path/URL provenance pointer G20 exemption.
  const m07 = report(w.run(['--json', '--profile', 'for-document'], '版本沿革：详见 `CHANGELOG.md` 与 ./UPGRADE.md。\n'), 0);
  assert.equal(issuesFor(m07, 'G20').length, 0);

  // M08: Old-plan 支持->改为 recall vs runtime exemption + open-vocab 定下.
  const m08Hit = report(w.run(['--json', '--profile', 'for-document'], '原方案支持轮询，后来改为长连接。\n2026-03-02 评审会定下灰度比例。\n'), 0);
  assert.equal(issuesFor(m08Hit, 'G20').filter((i) => i.kind === 'history').length, 2);
  const m08Safe = report(w.run(['--json', '--profile', 'for-document'], '原方案支持按配置改为异步执行。\n'), 0);
  assert.equal(issuesFor(m08Safe, 'G20').length, 0);

  // M09: Record heading & filename precision.
  const m09Headings = report(w.run(['--json', '--profile', 'for-document'], [
    '## 变更记录与说明',
    '原方案采用轮询，现改为长连接。',
    '## 浏览器 History API',
    '原方案采用轮询，现改为长连接。',
  ].join('\n') + '\n'), 0);
  assert.deepEqual(issuesFor(m09Headings, 'G20').map((i) => i.line), [4]);
  for (const name of ['upgrade-guide.md', 'adr-template.md']) {
    const fp = w.write(name, '原方案采用轮询，现改为长连接。\n');
    const r = report(w.run(['--json', fp]), 0);
    assert.equal(issuesFor(r, 'G20').filter((i) => i.kind === 'history').length, 1, name);
  }

  // M10: 4-space indented fence inside outer fence + backtick inside comment + prose `✗`.
  const m10 = report(w.run(['--json', '--profile', 'for-document'], [
    '```md',
    '    ```',
    '围栏内进行检查。',
    '```',
    '<!-- 注释 ` 反引号 --> 正文进行检查。',
    '说明文档中提及 `✗` 符号并进行复核。',
  ].join('\n') + '\n'), 0);
  assert.deepEqual(issuesFor(m10, 'G4').map((i) => i.line), [5, 6]);

  // M11: Vue <script> regex literals + JSX bare-text stc-disable-next-line.
  const vueFile = w.write('M11.vue', [
    '<script>',
    'const r1 = /[/*]/;',
    'const r2 = /`+/g;',
    '</script>',
    '<template>',
    '<div>',
    '  <!-- stc-disable-next-line -->',
    '  进行跳过',
    '  进行检查',
    '</div>',
    '</template>',
  ].join('\n') + '\n');
  const m11 = report(w.run(['--json', vueFile]), 0);
  assert.deepEqual(issuesFor(m11, 'G4').map((i) => i.line), [9]);

  // M12: CLI empty-path guard, duplicate-flag guard, multi-file --jit rule separation, double-comment disable, nested YAML array & UTF-8 BOM col-1.
  assert.equal(w.run(['--json', '']).status, 2);
  assert.equal(w.run(['--json', '--', '']).status, 2);
  assert.equal(w.run(['--json', '--style', 'relax-go', '--style', 'tech-doc'], '保存。\n').status, 2);
  const bom = report(w.run(['--json'], '\ufeff进行检查。\n'), 0);
  assert.deepEqual(issuesFor(bom, 'G4').map((i) => [i.line, i.col]), [[1, 1]]);
  const dFile = w.write('m12-doc.md', '大家看报告。\n');
  const uFile = w.write('m12-ui.tsx', 'const msg = "大家看按钮";\n');
  const jitAB = report(w.run(['--json', '--jit', dFile, uFile]), 0);
  const jitBA = report(w.run(['--json', '--jit', uFile, dFile]), 0);
  assert.deepEqual(jitAB.jit.avoid.map((x) => `${x.avoid}:${x.rule}`).sort(), ['大家:D1', '大家:W1']);
  assert.deepEqual(jitBA.jit.avoid.map((x) => `${x.avoid}:${x.rule}`).sort(), ['大家:D1', '大家:W1']);
  const dblComment = report(w.run(['--json'], '<!-- a --> 进行检查 <!-- stc-disable-next-line -->\n下一行进行检查。\n'), 0);
  assert.deepEqual(issuesFor(dblComment, 'G4').map((i) => i.line), [1, 2]);
  assert.throws(() => parseSimpleYamlList('- word: 保存\n  profiles: [a, [b]]\n', 'nested.yaml'), /nested\.yaml:2.*嵌套括号/);
  assert.equal(w.run(['--json', '--stdin-filename', 'App.tsx', dFile]).status, 2);
  if (process.platform === 'darwin') {
    const macDir = mkdtempSync('/private/tmp/relax-go-m12-');
    try {
      const macFile = join(macDir, 'probe.md');
      writeFileSync(macFile, '进行检查。\n');
      const macAlias = join('/tmp', basename(macDir), 'probe.md');
      const macRes = report(w.run(['--json', macAlias]), 0);
      assert.equal(macRes.files[0].path, macFile);
      assert.equal(issuesFor(macRes, 'G4').length, 1);
      assert.equal(w.run(['--json', '/tmp/..']).status, 2);
    } finally {
      rmSync(macDir, { recursive: true, force: true });
    }
  }
});
