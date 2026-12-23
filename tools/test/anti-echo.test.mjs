import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as antiEchoModule from '../check/src/anti-echo.mjs';
import { antiEchoCandidates, antiEchoFingerprint, isRecordFile, isRecordHeading } from '../check/src/anti-echo.mjs';
import { workspace, report, issuesFor } from './helpers.mjs';

const source = '报价 100 元（不含税）。\n';
const reason = '报价不含税，删去范围会让客户按含税总价安排预算。';

test('Anti-Echo pending cannot be bypassed by warning hiding or error thresholds', (t) => {
  const w = workspace(t);
  const plain = report(w.run(['--json'], source));
  assert.equal(issuesFor(plain, 'G20').length, 1);
  assert.equal(plain.antiEcho, undefined);
  const r = report(w.run(['--json', '--anti-echo', '--no-warnings', '--max-errors', '999'], source), 1);
  assert.equal(r.antiEcho.pending.length, 1);
  assert.equal(r.antiEcho.accepted.length, 0);
  assert.equal(issuesFor(r, 'G20').length, 1);
  assert.match(r.antiEcho.pending[0].id, /^[a-f0-9]{64}$/);
  const clean = report(w.run(['--json', '--anti-echo'], '报价 100 元。'));
  assert.equal(clean.files[0].extraction.segments, 1);
  assert.equal(clean.antiEcho.pending.length, 0);
});

test('keep needs a reason and exact current content/path binding, with unchanged input bytes', (t) => {
  const w = workspace(t);
  const path = w.write('doc.md', source);
  const pending = report(w.run(['--json', '--anti-echo', 'doc.md']), 1).antiEcho.pending;
  assert.equal(pending.length, 1);
  const decision = { version: 1, decisions: [{ id: pending[0].id, decision: 'keep', reason }] };
  const review = w.write('review.json', JSON.stringify(decision));
  const before = [readFileSync(path), readFileSync(review)];
  const args = ['--json', '--anti-echo', '--review-decisions', 'review.json'];
  const accepted = report(w.run([...args, 'doc.md']));
  assert.equal(accepted.antiEcho.pending.length, 0);
  assert.equal(accepted.antiEcho.accepted.length, 1);
  assert.equal(accepted.antiEcho.accepted[0].reason, reason);
  assert.deepEqual([readFileSync(path), readFileSync(review)], before);
  // Unrelated edits leave the excerpt unchanged but must invalidate the decision.
  w.write('doc.md', source + '联系人：张三。\n');
  const changed = report(w.run([...args, 'doc.md']), 1);
  assert.equal(changed.antiEcho.pending.length, 1);
  assert.equal(changed.antiEcho.accepted.length, 0);
  assert.notEqual(changed.antiEcho.pending[0].id, pending[0].id);
  w.write('moved.md', source);
  const moved = report(w.run([...args, 'moved.md']), 1);
  assert.equal(moved.antiEcho.pending.length, 1);
  assert.notEqual(moved.antiEcho.pending[0].id, pending[0].id);
  // A valid but unknown id is stale data, not a malformed id or a global allowlist.
  w.write('review.json', JSON.stringify({ version: 1, decisions: [{ id: '0'.repeat(64), decision: 'keep', reason }] }));
  assert.equal(report(w.run([...args, 'moved.md']), 1).antiEcho.accepted.length, 0);
});

test('review records reject malformed JSON, invalid versions, missing reasons and duplicate ids', (t) => {
  const w = workspace(t);
  w.write('doc.md', source);
  const item = { id: 'a'.repeat(64), decision: 'keep', reason };
  const invalid = [
    null, {}, { version: 2, decisions: [] }, { version: '1', decisions: [] }, { version: 1, decisions: {} },
    ...[null, {}, { ...item, id: 'example' }, { ...item, decision: 'drop' },
      { ...item, reason: '' }, { ...item, reason: ' \n' }, { ...item, reason: 1 },
    ].map((entry) => ({ version: 1, decisions: [entry] })),
    { version: 1, decisions: [item, item] },
  ];
  for (const data of invalid) {
    w.write('review.json', JSON.stringify(data));
    const r = w.run(['--json', '--anti-echo', '--review-decisions', 'review.json', 'doc.md']);
    assert.equal(r.status, 2, JSON.stringify(data));
    assert.notEqual(r.stderr.trim(), '');
  }
  w.write('review.json', '{ broken');
  assert.equal(w.run(['--anti-echo', '--review-decisions', 'review.json', 'doc.md']).status, 2);
});

test('review ids must be strings, not arrays coercible to a valid hash', (t) => {
  const w = workspace(t);
  w.write('doc.md', source);
  w.write('review.json', JSON.stringify({ version: 1, decisions: [
    { id: ['a'.repeat(64)], decision: 'keep', reason },
  ] }));
  const r = w.run(['--json', '--anti-echo', '--review-decisions', 'review.json', 'doc.md']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /有效的 id/);
});

test('for-web-dev flags operation tips, position words and internal voice, and honors keep binding', (t) => {
  const w = workspace(t);
  const cases = [
    ['点击任意一行可以查看明细。', '操作提示'],
    ['列表支持拖动排序。', '操作提示'],
    ['左右滑动查看更多。', '操作提示'],
    ['悬停查看说明。', '操作提示'],
    ['下面是团队成员列表。', '指位置'],
    ['右上角切换语言。', '指位置'],
    ['在这里可以管理权限。', '指位置'],
    ['当前页面仅用于展示功能布局。', '写给内部'],
    ['本模块仅供演示。', '写给内部'],
    ['设计意图见说明。', '写给内部'],
  ];
  for (const [text, label] of cases) {
    const r = report(w.run(['--json', '--profile', 'for-web-dev', '--anti-echo'], text), 1);
    assert.ok(r.antiEcho.pending.length >= 1, `${label}: ${text}`);
    const g20 = issuesFor(r, 'G20');
    assert.ok(g20.length >= 1, `${label}: ${text}`);
    assert.match(g20[0].suggestion, /W9/, `${label}: ${g20[0].suggestion}`);
  }

  // Keep binding works on the new UI echo candidates.
  const uiFile = w.write('page.md', '点击任意一行可以查看明细。\n');
  const pending = report(w.run(['--json', '--profile', 'for-web-dev', '--anti-echo', uiFile]), 1).antiEcho.pending;
  assert.equal(pending.length, 1);
  const review = w.write('ui-review.json', JSON.stringify({
    version: 1,
    decisions: [{ id: pending[0].id, decision: 'keep', reason: '无障碍与键盘用户需要明确整行可展开。' }],
  }));
  const kept = report(w.run(['--json', '--profile', 'for-web-dev', '--anti-echo', '--review-decisions', review, uiFile]));
  assert.equal(kept.antiEcho.pending.length, 0);
  assert.equal(kept.antiEcho.accepted.length, 1);
});

test('for-web-dev UI echo negative guards stay clean and do not leak into for-document', (t) => {
  const w = workspace(t);
  const safeUi = [
    '点击率上升 5%。',
    '图标左边界已对齐。',
    '悬停提示说明统计口径。',
    '完成第一次诊断后，报告会出现在这里。',
    '该数值在这里是 0 次。',
    '列表不支持拖动排序。',
  ];
  for (const text of safeUi) {
    const r = report(w.run(['--json', '--profile', 'for-web-dev', '--anti-echo'], text));
    assert.equal(r.files[0].extraction.segments, 1, text);
    assert.equal(issuesFor(r, 'G20').length, 0, text);
  }
  const doc = report(w.run(['--json', '--profile', 'for-document', '--anti-echo'], '点击任意一行可以查看明细。下面是说明。'));
  assert.equal(doc.files[0].extraction.segments, 1);
  assert.equal(issuesFor(doc, 'G20').length, 0);
});

test('clock times do not trigger G20 while numbered/imperative 点 still triggers (B17), and --no-warnings header stays accurate (B20)', (t) => {
  const w = workspace(t);
  for (const safe of ['下午3点可以查看结果。', '下午 3 点可以查看结果。', '上午 9 点进入系统。']) {
    const r = report(w.run(['--json', '--profile', 'for-web-dev', '--anti-echo'], safe), 0);
    assert.equal(r.files[0].extraction.segments, 1, safe);
    assert.equal(issuesFor(r, 'G20').length, 0, safe);
  }
  for (const hit of ['1. 点任一环节进去。', '请点这里。']) {
    const r = report(w.run(['--json', '--profile', 'for-web-dev', '--anti-echo'], hit), 1);
    assert.ok(issuesFor(r, 'G20').length >= 1, hit);
  }

  const textReport = w.run(['--no-warnings', '--anti-echo'], source);
  assert.equal(textReport.status, 1);
  assert.match(textReport.stdout, /本次只展示需修改项与待复核的 Anti-Echo 项。/);
  assert.doesNotMatch(textReport.stdout, /本次只展示需修改项。/);

  // Lock 7-tuple fingerprint format compatibility (including empty issue.field slot).
  const fp = antiEchoFingerprint('docs\\a.md', { line: 1, col: 9, match: '（不含税）', context: '报价 100 元（不含税）。' }, 'abc');
  const expectedFp = createHash('sha256')
    .update(JSON.stringify(['docs/a.md', 'abc', '', 1, 9, '报价 100 元（不含税）。', '（不含税）']))
    .digest('hex');
  assert.equal(fp, expectedFp);
});

test('HISTORY_CORE flags narrow provenance tripwires as non-blocking G20 warnings and scopes 起因/事故经过 to instructions (R-06 T1)', (t) => {
  const w = workspace(t);
  const generalCases = [
    '版本沿革：最初使用轮询拉取。\n',
    '历史背景：该规则最初为内部后台制定。\n',
    '评审会上拍板改为周五发周报。\n',
    '周报周五发（产品负责人 2026-03-02 拍板）。\n',
    '原方案采用轮询，现改为长连接。\n',
    '此前用 XML 配置，现已换为 YAML。\n',
    '原先周一发，现在改成周五发。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of generalCases) {
      const res = w.run(['--json', '--profile', profile], text);
      assert.equal(res.status, 0, `${profile} default run must be non-blocking: ${text}`);
      const r = report(res, 0);
      const hist = issuesFor(r, 'G20').filter((i) => i.kind === 'history');
      assert.ok(hist.length >= 1, `${profile}: ${text}`);
      assert.equal(hist[0].level, 'warning');
      assert.match(hist[0].suggestion, /上下文判断|复盘|ADR|变更记录/);
    }
  }

  // 起因 / 事故经过 only fire in for-instruction-writing, never in for-document/for-chat/for-web-dev.
  for (const text of ['起因：周一没人看周报。\n', '事故经过：发布漏同步环境变量。\n']) {
    const inst = report(w.run(['--json', '--profile', 'for-instruction-writing'], text), 0);
    assert.equal(issuesFor(inst, 'G20').filter((i) => i.kind === 'history').length, 1, text);
    for (const profile of ['for-document', 'for-chat', 'for-web-dev']) {
      const other = report(w.run(['--json', '--profile', profile], text), 0);
      assert.ok(other.files[0].extraction.segments >= 1, `${profile}: ${text}`);
      assert.equal(issuesFor(other, 'G20').filter((i) => i.kind === 'history').length, 0, `${profile}: ${text}`);
    }
  }
});

test('HISTORY_CORE locks the 85/15 boundary against broad business, SOP, pointer and narrative false positives (R-06 T2)', (t) => {
  const w = workspace(t);
  const safe = [
    // Whole-line external pointer exemption (including >28 chars before pointer):
    '改动沿革：为了兼容旧接口调整了重试策略与超时窗口，详见 CHANGELOG.md。\n',
    '版本沿革：见提交记录。\n',
    '起因：详见事件单 INC-204 复盘报告。\n',
    // Bare dates, version notes and attribution citations:
    '2026-03-02 起改为周五发。\n',
    'v2.0 新增深色模式。\n',
    '自 v2.0 起改为 Bearer Token 认证。\n',
    '（林默 2026-02-14 实测数据）\n',
    '（v2.0 起，按自然日聚合）\n',
    '监管部门 2026-01-15 要求留存日志 180 天。\n',
    // SOP approvals, runtime migrations, imperative instructions:
    '发版前需经负责人确认，确认无误后继续发布。\n',
    '升级脚本会将原先配置改为新格式。\n',
    '如果旧版插件导致启动失败，请改为安装新版插件。\n',
    '系统会自动将旧版回调地址换为 HTTPS。\n',
    '以前置条件满足为前提，现改为异步执行。\n',
    // Natural narrative evolution intentionally left to the 85% rule layer (C6):
    '之前用轮询太耗流量，后来改成了 WebSocket。\n',
    '为了解决之前的并发冲突问题，这里改用了乐观锁。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of safe) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.ok(r.files[0].extraction.segments >= 1, `${profile}: ${text}`);
      const hist = issuesFor(r, 'G20').filter((i) => i.kind === 'history');
      assert.deepEqual(hist, [], `${profile}: ${text}`);
    }
  }
});

test('HISTORY_CORE exempts record files and Chinese/English record headings including skipped heading levels (R-06 T3)', (t) => {
  const w = workspace(t);
  for (const path of [
    'CHANGELOG.md', 'UPGRADE.md', 'docs/adr/001.md', 'postmortem.md',
    '02-升级记录.md', '复盘.md', 'docs/变更记录.md', 'logs/2026-03-02.md',
  ]) {
    assert.equal(isRecordFile(path), true, path);
  }
  for (const path of ['AGENTS.md', 'SKILL.md', 'README.md', 'guide.md', 'docs/复盘方法.md', 'docs/日志系统设计.md']) {
    assert.equal(isRecordFile(path), false, path);
  }

  // Pure-English ## Changelog & ## Usage reset + skipped level # -> ### (C5):
  const engDoc = [
    '# 使用指南',
    '',
    '### Changelog',
    '',
    '原方案采用轮询，现改为长连接。',
    '',
    '## Usage',
    '',
    '原方案采用轮询，现改为长连接。',
    '',
  ].join('\n');
  w.write('guide.md', engDoc);
  const r1 = report(w.run(['--json', 'guide.md']), 0);
  assert.deepEqual(issuesFor(r1, 'G20').filter((i) => i.kind === 'history').map((i) => i.line), [9]);

  // Chinese ## 变更记录 closed by pure-English ## Usage, plus fake heading in HTML comment ignored:
  const mixDoc = [
    '# 规范',
    '',
    '## 变更记录',
    '',
    '原方案采用轮询，现改为长连接。',
    '',
    '## Usage',
    '',
    '<!--',
    '## Changelog',
    '-->',
    '原方案采用轮询，现改为长连接。',
    '',
  ].join('\n');
  w.write('mix.md', mixDoc);
  const r2 = report(w.run(['--json', 'mix.md']), 0);
  assert.deepEqual(issuesFor(r2, 'G20').filter((i) => i.kind === 'history').map((i) => i.line), [12]);
});

test('HISTORY_CORE keeps 7-tuple fingerprint compatibility and deterministic date behavior (R-06 T4)', (t) => {
  const w = workspace(t);
  const doc = '周报周五发（产品负责人 2099-01-01 拍板）。\n';
  w.write('policy.md', doc);
  const first = report(w.run(['--json', '--anti-echo', 'policy.md']), 1);
  assert.equal(first.antiEcho.pending.length, 1);
  assert.equal(first.antiEcho.pending[0].kind, 'history');

  // Verify 7-tuple fingerprint matches exact contract (kind does not alter hash).
  const issue = issuesFor(first, 'G20')[0];
  const fileHash = createHash('sha256').update(doc).digest('hex');
  const expected = antiEchoFingerprint(first.files[0].path, issue, fileHash);
  assert.equal(first.antiEcho.pending[0].id, expected);

  w.write('review.json', JSON.stringify({
    version: 1,
    decisions: [{ id: expected, decision: 'keep', reason: '按用户要求临时保留拍板记录，待迁移至决策日志。' }],
  }));
  const kept = report(w.run(['--json', '--anti-echo', '--review-decisions', 'review.json', 'policy.md']), 0);
  assert.equal(kept.antiEcho.pending.length, 0);
  assert.equal(kept.antiEcho.accepted.length, 1);
  assert.equal(kept.antiEcho.accepted[0].kind, 'history');
});

test('HISTORY_CORE enforces Chinese word boundaries, deadline/future SOP guards, explicit pointers and exact bold/comma offsets (F1)', (t) => {
  const w = workspace(t);
  const safe = [
    // 定下 left/right compound boundaries:
    '评审会后确定下一步测试范围。\n',
    '评审会后确定下周发布计划。\n',
    '2026-03-02 指定下线旧接口。\n',
    '2026-03-02 设定下限为 10。\n',
    '评审会确定下游依赖范围。\n',
    '安全评审规定下列字段脱敏。\n',
    '2026-03-02 约定下次复盘。\n',
    '2026-03-02 商定下月排期。\n',
    '2026-03-02 决定下阶段目标。\n',
    '2026-03-02 核定下载配额。\n',
    // Future SOP & deadlines:
    '产品讨论结束后由负责人拍板。\n',
    '评审会结束后再拍板。\n',
    '每周五例会前必须敲定下周排期。\n',
    '2026-04-30 前须敲定交付清单。\n',
    '计划于 2026-04-30 评审会敲定方案。\n',
    '预计下周例会拍板。\n',
    '拟于 2026-04-30 敲定清单。\n',
    '准备在讨论会上敲定范围。\n',
    '将于 2026-04-30 敲定排期。\n',
    '须于 2026-04-30 敲定排期。\n',
    // 现 & 以前 compound boundaries:
    '如果旧版接口出现改为 404 的报错，请检查路由。\n',
    '旧版服务发现改由新网关转发时请排查。\n',
    '上一版实现换为异步队列后需验证。\n',
    '服务默认以前端参数为准，发现改为后端校验时报错。\n',
    '以前者为准，现改为新流程。\n',
    '以前台样式为准，现改为暗色主题。\n',
    '以前提条件为准，现改为同步执行。\n',
    '以前景规划为准，现改为分期交付。\n',
    '以前辈经验为准，现改为自动测试。\n',
    '以前驱节点为准，现改为并行调度。\n',
    '以前缀匹配为准，现改为精确匹配。\n',
    '以前述方案为准，现改为增量发布。\n',
    '以前文约定为准，现改为统一模板。\n',
    '旧版模块复现改为同步调用时失败。\n',
    '指令模板字段起因是默认值。\n',
    // Explicit cross-reference pointers (including G19 spaces before ASCII targets):
    '版本沿革：见 CHANGELOG.md。\n',
    '版本沿革：见 [变更记录](CHANGELOG.md)。\n',
    '版本沿革：参考文档《迁移指南》。\n',
    '版本沿革：已迁至变更日志。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of safe) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.ok(r.files[0].extraction.segments >= 1, `${profile}: ${text}`);
      assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], `${profile}: ${text}`);
    }
  }

  // Common words containing 见/参考 never bypass G20, __bold__ matches, and col/match never drift left:
  const mustCatch = [
    ['历史背景：因常见并发问题才改写此模块。\n', 'for-document', 1, '历史背景：因常见并发问题才改写此模块。'],
    ['起因：上线前未见报错，发布后才暴露。\n', 'for-instruction-writing', 1, '起因：上线前未见报错，发布后才暴露。'],
    ['起因：上线前未见日志，发布后才暴露。\n', 'for-instruction-writing', 1, '起因：上线前未见日志，发布后才暴露。'],
    ['历史背景：团队意见分歧较大，最终采用方案 B。\n', 'for-document', 1, '历史背景：团队意见分歧较大，最终采用方案 B。'],
    ['历史背景：早期版本性能可见瓶颈。\n', 'for-document', 1, '历史背景：早期版本性能可见瓶颈。'],
    ['历史背景：参考其他团队经验后调整。\n', 'for-document', 1, '历史背景：参考其他团队经验后调整。'],
    ['__版本沿革__：最初使用轮询。\n', 'for-document', 3, '版本沿革__：最初使用轮询。'],
    ['__起因__：周一没人看周报。\n', 'for-instruction-writing', 3, '起因__：周一没人看周报。'],
    ['**起因**：周一没人看周报。\n', 'for-instruction-writing', 3, '起因**：周一没人看周报。'],
    ['补充，版本沿革：最初使用轮询。\n', 'for-document', 4, '版本沿革：最初使用轮询。'],
    ['2026-03-02 评审会定下改为周五发。\n', 'for-document', 1, '2026-03-02 评审会定下'],
    ['以前用轮询，现改为长连接。\n', 'for-document', 1, '以前用轮询，现改为'],
  ];
  for (const [text, profile, expectedCol, expectedMatch] of mustCatch) {
    const r = report(w.run(['--json', '--profile', profile], text), 0);
    const hist = issuesFor(r, 'G20').filter((i) => i.kind === 'history');
    assert.equal(hist.length, 1, text);
    assert.equal(hist[0].col, expectedCol, text);
    assert.equal(hist[0].match, expectedMatch, text);
  }
});

test('Markdown comments, Setext headings, disable-next-line headings, record heading scope and nested record dirs stay accurate (F4)', (t) => {
  const w = workspace(t);

  // Fence marker inside HTML comment must not swallow the rest of the file:
  const commentFence = report(w.run(['--json'], '<!--\n```\n-->\n## 正文\n\n进行检查。\n'), 0);
  assert.equal(commentFence.files[0].extraction.segments, 2);
  assert.deepEqual(issuesFor(commentFence, 'G4').map((i) => i.line), [6]);

  // Comment-closing line "-->## Changelog" is not a real ATX heading:
  const fakeHeading = report(w.run(['--json'], '<!--\n注释\n-->## Changelog\n\n原方案采用轮询，现改为长连接。\n'), 0);
  assert.deepEqual(issuesFor(fakeHeading, 'G20').filter((i) => i.kind === 'history').map((i) => i.line), [5]);

  // stc-disable-next-line skips linting the heading itself while still updating headingStack:
  const skipHeading = report(w.run(['--json'], [
    '## 变更记录',
    '',
    '原方案采用轮询，现改为长连接。',
    '',
    '<!-- stc-disable-next-line -->',
    '## API接口使用',
    '',
    '原方案采用轮询，现改为长连接。',
    '',
  ].join('\n')), 0);
  assert.deepEqual(issuesFor(skipHeading, 'G20').filter((i) => i.kind === 'history').map((i) => i.line), [8]);
  assert.equal(issuesFor(skipHeading, 'G19').length, 0);

  // Setext headings push/pop headingStack; bare horizontal rule does not reset a record section:
  const setextDoc = report(w.run(['--json'], [
    '变更记录',
    '--------',
    '',
    '原方案采用轮询，现改为长连接。',
    '',
    '---',
    '',
    '原方案采用轮询，现改为长连接。',
    '',
    'Usage',
    '=====',
    '',
    '原方案采用轮询，现改为长连接。',
    '',
  ].join('\n')), 0);
  assert.deepEqual(issuesFor(setextDoc, 'G20').filter((i) => i.kind === 'history').map((i) => i.line), [13]);

  // Tightened RECORD_HEADING_RE exempts true record sections and does not suppress normal doc sections:
  for (const heading of [
    '事故复盘', '复盘', '会议纪要', '纪要', '历史沿革', '架构决策', '决策记录',
    'ADR-001', 'History', 'Postmortem', 'Decisions', 'Migration Log', 'Migration Notes',
  ]) {
    const r = report(w.run(['--json'], `## ${heading}\n\n原方案采用轮询，现改为长连接。\n`), 0);
    assert.ok(r.files[0].extraction.segments >= 1, heading);
    assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], heading);
  }
  for (const heading of [
    '说明', '参数说明', '版本说明', 'Database Migration Rules',
    'Immigration Policy', '变更记录表设计', '如何自动更新说明文档', '复盘方法',
  ]) {
    const r = report(w.run(['--json'], `## ${heading}\n\n原方案采用轮询，现改为长连接。\n`), 0);
    assert.equal(issuesFor(r, 'G20').filter((i) => i.kind === 'history').length, 1, heading);
  }

  // Nested record directories:
  for (const path of ['docs/adr/2026/001.md', 'logs/2026/03/01.md', 'a/b/adrs/001.md', 'team/daily_log/2026/03.md']) {
    assert.equal(isRecordFile(path), true, path);
  }
  assert.equal(isRecordFile('docs/adr/README.md'), false);
});

test('--no-warnings --anti-echo --review-decisions suppresses already-kept items while keeping pending items visible (F9)', (t) => {
  const w = workspace(t);
  const twoLines = '报价 100 元（不含税）。\n周报周五发（产品负责人 2026-03-02 拍板）。\n';
  w.write('doc.md', twoLines);
  const initial = report(w.run(['--json', '--anti-echo', 'doc.md']), 1);
  assert.equal(initial.antiEcho.pending.length, 2);

  // Accept only the first item: --no-warnings --anti-echo shows ONLY the second (pending) item.
  const firstId = initial.antiEcho.pending[0].id;
  const secondId = initial.antiEcho.pending[1].id;
  w.write('review.json', JSON.stringify({
    version: 1,
    decisions: [{ id: firstId, decision: 'keep', reason }],
  }));
  const partial = report(w.run(['--json', '--no-warnings', '--anti-echo', '--review-decisions', 'review.json', 'doc.md']), 1);
  assert.equal(partial.antiEcho.pending.length, 1);
  assert.equal(partial.antiEcho.accepted.length, 1);
  assert.deepEqual(issuesFor(partial, 'G20').map((i) => i.line), [2]);

  // Accept both items: pending === 0 -> --no-warnings hides all kept items in both JSON and text output.
  w.write('review.json', JSON.stringify({
    version: 1,
    decisions: [
      { id: firstId, decision: 'keep', reason },
      { id: secondId, decision: 'keep', reason: '按用户要求临时保留拍板记录。' },
    ],
  }));
  const allKeptJson = report(w.run(['--json', '--no-warnings', '--anti-echo', '--review-decisions', 'review.json', 'doc.md']), 0);
  assert.equal(allKeptJson.antiEcho.pending.length, 0);
  assert.equal(allKeptJson.antiEcho.accepted.length, 2);
  assert.equal(allKeptJson.files[0].issues.length, 0);

  const allKeptText = w.run(['--no-warnings', '--anti-echo', '--review-decisions', 'review.json', 'doc.md']);
  assert.equal(allKeptText.status, 0);
  assert.match(allKeptText.stdout, /本次只展示需修改项与待复核的 Anti-Echo 项。/);
  assert.match(allKeptText.stdout, /当前筛选条件下没有待展示的问题。/);
  assert.doesNotMatch(allKeptText.stdout, /第 1 行|第 2 行/);
});

test('HISTORY_CORE blocks approval gates, SOP deadlines, X定/下Y/提现 compounds and isolates sentence-scoped pointers (N1)', (t) => {
  const w = workspace(t);
  const safe = [
    // Approval gates, SOP deadlines, conditional/negated/question phrasing:
    '未经架构评审拍板不得上线。\n',
    '重大改动须经安全评审敲定后再发布。\n',
    '需求变更必须通过产品讨论拍板。\n',
    '重大变更需要架构评审敲定。\n',
    '重大事项由架构评审拍板。\n',
    '待架构评审拍板后再推进。\n',
    '这次架构评审能拍板吗？\n',
    '截止 2026-04-30 必须敲定交付清单。\n',
    '请在 2026-04-30 之前把交付清单敲定。\n',
    '2026-04-30 前尚未敲定则顺延一周。\n',
    '如果例会尚未敲定方案，先冻结发布。\n',
    '提交安全评审并敲定修复窗口后方可合入。\n',
    // Expanded X定 / 下Y compounds:
    '评审会制定下半年的交付目标。\n',
    '例会制定下午的压测安排。\n',
    '2026-03-02 制定下发安全规范。\n',
    '评审会要求接口契约固定下来后再联调。\n',
    '评审会后如果系统稳定下来就可以切流。\n',
    '安全评审划定下属模块边界。\n',
    '2026-03-02 界定下级权限范围。\n',
    '2026-03-02 绑定下方配置项。\n',
    // Conditional/imperative/negated Pattern 3/4 & 提现/返现/兑现:
    '如果原方案超时，请改为异步处理。\n',
    '若发现原方案不满足要求，建议改为分批执行。\n',
    '原方案不会改为异步执行。\n',
    '如果旧版商户提现改为 T+1，请更新风控阈值。\n',
    '当旧版活动返现改为积分时，同步提示用户。\n',
    '旧版券兑现改为次日到账。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of safe) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.ok(r.files[0].extraction.segments >= 1, `${profile}: ${text}`);
      assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], `${profile}: ${text}`);
    }
  }

  // Must still catch true provenance (including 没见/不见, trailing-sentence pointer, 当时定下来的方案, 定下方案):
  const mustCatch = [
    ['起因：上线前没见日志报错，发布后才暴露。\n', 'for-instruction-writing'],
    ['起因：上线前不见记录异常，发布后才暴露。\n', 'for-instruction-writing'],
    ['版本沿革：最初用轮询，后来改用长连接。详细配置参考文档《配置手册》。\n', 'for-document'],
    ['版本沿革：最初用轮询；详细配置参考文档《配置手册》。\n', 'for-document'],
    ['2026-03-02 评审会当时定下来的方案。\n', 'for-document'],
    ['2026-03-02 评审会定下方案。\n', 'for-document'],
    ['需求评审会敲定采用单表方案。\n', 'for-document'],
    ['应用架构评审会拍板采用 Go。\n', 'for-document'],
    ['2026-03-02 评审会拍板：未登录不得访问。\n', 'for-document'],
    ['当时原方案太慢，后来改成异步。\n', 'for-document'],
  ];
  for (const [text, profile] of mustCatch) {
    const r = report(w.run(['--json', '--profile', profile], text), 0);
    assert.equal(issuesFor(r, 'G20').filter((i) => i.kind === 'history').length, 1, `${profile}: ${text}`);
  }
});

test('HISTORY_CORE structurally filters directive/runtime changes, pre-event/periodic/responsibility SOPs and preserves 前端/未登录/屡见/定下 recall (R2-1)', (t) => {
  const w = workspace(t);
  const safe = [
    // Pattern 3/4 directive, prohibition, question and runtime behavior:
    '请将原方案中的同步任务改为异步队列。\n',
    '请把原方案中的同步调用改为异步。\n',
    '建议将原方案的轮询方式改为长连接。\n',
    '升级时需要将原方案改为异步处理。\n',
    '不要把原方案改为同步阻塞调用。\n',
    '禁止将原方案中的权限校验改为前端判断。\n',
    '切勿把原方案的鉴权逻辑改为前端校验。\n',
    '如需降级，可将原方案改为本地缓存。\n',
    '是否需要将原方案改为分批执行？\n',
    '原方案在并发超限时自动改为降级模式。\n',
    '原方案支持按配置改为异步执行。\n',
    '请将旧版接口现在改为新版路径。\n',
    // Pattern 2 pre-event, periodic, responsibility and milestone SOPs:
    '上线前安全评审会拍板是否放行。\n',
    '发版前架构评审会敲定回滚方案。\n',
    '变更发布前安全评审拍板。\n',
    '每周一上午，例会敲定本周上线清单。\n',
    '每轮迭代结束后例会敲定下轮目标。\n',
    '发布前须经评审，并在例会上敲定回滚方案。\n',
    '重大架构变更，架构评审会负责拍板。\n',
    '遇到高风险改动，安全评审有权拍板中止发布。\n',
    '里程碑：2026-06-01 敲定核心接口，2026-06-15 完成联调。\n',
    // Morpheme collisions resolved structurally:
    '例会排定下期迭代范围。\n',
    '2026-03-02 初定下版发布窗口。\n',
    '架构评审厘定下辖服务边界。\n',
    '旧版账单取现改为次日到账。\n',
    '旧版门店收现改为扫码支付。\n',
    '旧版订单付现改为线上支付。\n',
    '以前期数据为准，现改为实时统计。\n',
    '以前后一致为原则，现改为统一模板。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of safe) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.ok(r.files[0].extraction.segments >= 1, `${profile}: ${text}`);
      assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], `${profile}: ${text}`);
    }
  }

  // Must preserve true provenance recall (前端, 未登录, 屡见, 曾见, 评审定下, 不支持->改为, 过去锚点+把/将):
  const mustCatch = [
    ['2026-03-02 评审会就前端架构拍板采用 React。\n', 'for-document'],
    ['2026-03-02 评审会针对未登录场景拍板采用短信验证。\n', 'for-document'],
    ['起因：上线后屡见日志报错，排查发现连接池泄露。\n', 'for-instruction-writing'],
    ['起因：上线前曾见日志异常，但未阻断。\n', 'for-instruction-writing'],
    ['安全评审定下默认开启 TLS。\n', 'for-document'],
    ['产品负责人评审会上拍板改为周五发。\n', 'for-document'],
    ['原方案不支持分页，现改为游标分页。\n', 'for-document'],
    ['2026-03-02 已将原方案改为长连接。\n', 'for-document'],
  ];
  for (const [text, profile] of mustCatch) {
    const r = report(w.run(['--json', '--profile', profile], text), 0);
    assert.equal(issuesFor(r, 'G20').filter((i) => i.kind === 'history').length, 1, `${profile}: ${text}`);
  }
});

test('HISTORY_CORE separates unconditional directives from past disposal, generalizes <stage>前 SOPs and preserves 当前/此前 recall (R3-1)', (t) => {
  const w = workspace(t);
  const safe = [
    // Directives/prohibitions combined with dates or 已X (must not be overridden by 20xx/已):
    '请在 2026-06-01 前将原方案改为长连接。\n',
    '2026-06-01 前必须将原方案改为异步处理。\n',
    '建议在 2026-06-01 之前把原方案改为分布式缓存。\n',
    '请把已有的原方案改为异步执行。\n',
    '建议将已上线的原方案改为流式处理。\n',
    '不要把已验证的原方案改为实验性实现。\n',
    '禁止将已冻结的原方案改为其他协议。\n',
    '升级指南：务必在 2026-06-01 前把旧版接口现在改为 v2。\n',
    '2026-06-01 前将原方案改为长连接。\n',
    '把已上线的原方案改为流式处理。\n',
    // Generalized <stage>前 SOPs & cross-comma / periodic SOPs:
    '各业务线在双周例会上敲定下个迭代的联调排期。\n',
    '跨团队依赖评审：方案定稿前，架构评审会统一敲定接口契约与错误码。\n',
    '开发前，架构评审会敲定接口设计。\n',
    '提测前，评审会敲定验收用例与通过标准。\n',
    '封版前安全评审会拍板遗留缺陷处理方式。\n',
    '联调前例会敲定字段格式与错误码。\n',
    '立项前产品讨论拍板预算与交付范围。\n',
    '排期前产品讨论敲定需求优先级。\n',
    '接入前安全评审会拍板权限边界。\n',
    '迁移前架构评审会敲定切流步骤。\n',
    '交付前评审会敲定验收清单。\n',
    '部署前安全评审会拍板高风险项。\n',
    '升级前例会敲定维护窗口。\n',
    '需求评审结束后，例会敲定最终上线窗口。\n',
    '常规评审会敲定接口变更清单。\n',
    '请在 2026-06-01 前将原方案改为长连接，开发前架构评审会敲定接口设计。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of safe) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.ok(r.files[0].extraction.segments >= 1, `${profile}: ${text}`);
      assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], `${profile}: ${text}`);
    }
  }

  // Must preserve recall for 当前/此前/目前/之前 + past disposal:
  const mustCatch = [
    ['2026-03-02 评审会就当前方案拍板改为异步。\n', 'for-document'],
    ['2026-03-02 评审会就此前问题拍板改为异步。\n', 'for-document'],
    ['之前讨论会拍板改为周五发。\n', 'for-document'],
    ['2026-03-02 已将已上线的原方案改为长连接。\n', 'for-document'],
  ];
  for (const [text, profile] of mustCatch) {
    const r = report(w.run(['--json', '--profile', profile], text), 0);
    assert.equal(issuesFor(r, 'G20').filter((i) => i.kind === 'history').length, 1, `${profile}: ${text}`);
  }
});

test('HISTORY_CORE handles subject-first change directives, prevents 已/了 from hijacking hasPastAnchor, and covers 周度/月度/季度/年度 SOPs (R4-1)', (t) => {
  const w = workspace(t);
  const safe = [
    // R4-1a: subject-first directives, prohibitions, deadlines & verb-clause disposal:
    '原方案建议统一改为读从库。\n',
    '原方案必须在 2026-09-30 前改为 TLS 1.3。\n',
    '原方案不得直接改为单节点内存队列。\n',
    '原方案需按模块逐步改为异步消息通知。\n',
    '原方案禁止随意改为同步阻塞调用。\n',
    '原方案请统一改为 HTTPS 协议。\n',
    '原方案应尽快改为异步执行。\n',
    '原方案不能直接改为前端校验。\n',
    '原方案不要随意改为本地文件存储。\n',
    '原方案不支持高并发，建议统一改为异步队列。\n',
    '原方案在 2026-06-01 前将改为长连接。\n',
    '原方案切勿直接改为明文传输。\n',
    // R4-1b: object/context 已/了 must not hijack hasPastAnchor on stage-before / periodic SOPs:
    '开发前，架构评审会敲定已有接口的兼容方案。\n',
    '封版前，评审会拍板已提交缺陷的处理方式。\n',
    '常规评审会敲定已评审的接口变更清单。\n',
    '上线前，安全评审会针对已发现的权限隐患拍板整改优先级。\n',
    '定期评审会就已上线模块的风险拍板整改顺序。\n',
    '常规安全评审会对已发现漏洞拍板修复期限。\n',
    '例行评审会就已提单变更敲定发布窗口。\n',
    '需求评审结束后，例会针对已冻结需求敲定上线窗口。\n',
    '每周五，例会针对已提单需求敲定下周排期。\n',
    '开发前，评审会了解业务背景后敲定接口方案。\n',
    '常规评审会了解风险详情后拍板处理方式。\n',
    // Periodic meeting cadence adjectives:
    '周度例会上敲定下周联调依赖。\n',
    '月度架构评审会敲定公共组件重构方案。\n',
    '季度技术规划例会上敲定核心治理项。\n',
    '年度安全评审会拍板合规整改计划。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of safe) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.ok(r.files[0].extraction.segments >= 1, `${profile}: ${text}`);
      assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], `${profile}: ${text}`);
    }
  }

  // Must preserve 100% recall on true past history sentences:
  const mustCatch = [
    ['原方案不支持分页，现改为游标分页。\n', 'for-document'],
    ['原方案不能满足高并发，现改为异步队列。\n', 'for-document'],
    ['原方案需要人工介入，现已改为自动触发。\n', 'for-document'],
    ['评审会已敲定改为周五发。\n', 'for-document'],
    ['评审会拍板了周五发周报。\n', 'for-document'],
    ['评审会拍板过这个方案。\n', 'for-document'],
    ['周报每周五发，评审会已敲定。\n', 'for-document'],
    ['周报每周五发，评审会拍板了。\n', 'for-document'],
    ['2026-03-02 已将原方案改为长连接。\n', 'for-document'],
  ];
  for (const [text, profile] of mustCatch) {
    const r = report(w.run(['--json', '--profile', profile], text), 0);
    assert.equal(issuesFor(r, 'G20').filter((i) => i.kind === 'history').length, 1, `${profile}: ${text}`);
  }
});

test('Anti-Echo exports surface and 7-tuple SHA-256 fingerprint parity stay locked (Mod-C)', () => {
  assert.deepEqual(Object.keys(antiEchoModule).sort(), [
    'antiEchoCandidates',
    'antiEchoFingerprint',
    'isRecordFile',
    'isRecordHeading',
    'parseReviewDecisions',
    'reviewAntiEcho',
  ]);
  assert.equal('UI_ECHO_ADVICE' in antiEchoModule, false);
  assert.equal('HISTORY_ADVICE' in antiEchoModule, false);

  // issue.kind must never alter the 7-tuple fingerprint hash.
  const baseIssue = { line: 3, col: 1, match: '2026-03-02 评审会定下', context: '2026-03-02 评审会定下灰度比例。' };
  const fpWithoutKind = antiEchoFingerprint('docs\\spec.md', baseIssue, 'hash123');
  const fpWithKind = antiEchoFingerprint('docs\\spec.md', { ...baseIssue, kind: 'history' }, 'hash123');
  const expected = createHash('sha256')
    .update(JSON.stringify(['docs/spec.md', 'hash123', '', 3, 1, baseIssue.context, baseIssue.match]))
    .digest('hex');
  assert.equal(fpWithoutKind, expected);
  assert.equal(fpWithKind, expected);
});

test('HISTORY_CORE rawText pointer checks exempt backtick/quote/path/URL pointers without breaking lookbehinds or clause isolation (Mod-C #1)', (t) => {
  const maskInline = (raw) => raw
    .replace(/`[^`]+`/g, (s) => ' '.repeat(s.length))
    .replace(/https?:\/\/[^\s。！？；;，,）)]+/g, (s) => ' '.repeat(s.length))
    .replace(/\.\.?\/[^\s。！？；;，,）)]+/g, (s) => ' '.repeat(s.length))
    .replace(/「[^」\n]*」|“[^”\n]*”/g, (s) => ' '.repeat(s.length));

  const pointerCases = [
    ['版本沿革：见 `CHANGELOG.md`。', 'for-document'],
    ['版本沿革：见`CHANGELOG.md`。', 'for-document'],
    ['版本沿革：参考 `README.md`。', 'for-document'],
    ['版本沿革：见 `./UPGRADE.md`。', 'for-document'],
    ['版本沿革：见 ./UPGRADE.md。', 'for-document'],
    ['版本沿革：见 ../CHANGELOG.md。', 'for-document'],
    ['版本沿革：见 https://example.com/changelog。', 'for-document'],
    ['版本沿革：见 `https://example.com/changelog`。', 'for-document'],
    ['版本沿革：参考 https://example.com/rfc。', 'for-document'],
    ['版本沿革：参考 "README.md"。', 'for-document'],
    ['版本沿革：参考「02-升级记录.md」。', 'for-document'],
    ['版本沿革：见 `docs/变更记录.md`。', 'for-document'],
    ['版本沿革：见 `tools/check/src/anti-echo.mjs`。', 'for-document'],
    ['起因：见 `docs/adr/001.md`。', 'for-instruction-writing'],
    // Semicolon/pipe inside masked inline code must not split the sentence prematurely before the pointer:
    ['版本沿革：`a;b|c` 改动说明，见 `CHANGELOG.md`。', 'for-document'],
    ['改动沿革：为了兼容旧接口调整了重试策略与超时窗口，见 `CHANGELOG.md`。', 'for-document'],
  ];
  for (const [rawText, profile] of pointerCases) {
    const masked = maskInline(rawText);
    assert.equal(masked.length, rawText.length, rawText);
    const hits = antiEchoCandidates(masked, profile, { rawText }).filter((c) => c.kind === 'history');
    assert.deepEqual(hits, [], `${profile}: ${rawText}`);
  }

  // Backward compatibility when rawText is omitted (defaults to text):
  assert.deepEqual(antiEchoCandidates('版本沿革：见 ./UPGRADE.md。', 'for-document').filter((c) => c.kind === 'history'), []);
  assert.equal(antiEchoCandidates('版本沿革：最初使用轮询。', 'for-document').filter((c) => c.kind === 'history').length, 1);

  // Real clause boundaries, 见 negative lookbehinds, and non-pointer 参考 must still catch:
  const mustCatchUnit = [
    ['版本沿革：最初用轮询；详细说明见 `CHANGELOG.md`。', 'for-document'],
    ['版本沿革：最初用轮询。详细说明参考 `README.md`。', 'for-document'],
    ['起因：上线前未见 `CHANGELOG.md` 更新。', 'for-instruction-writing'],
    ['起因：上线前没见 `error.log` 报错。', 'for-instruction-writing'],
    ['起因：上线前不见 `README.md` 说明。', 'for-instruction-writing'],
    ['起因：上线后屡见 `error.log` 报错。', 'for-instruction-writing'],
    ['起因：上线前曾见 `error.log` 异常。', 'for-instruction-writing'],
    ['历史背景：参考其他团队经验后调整。', 'for-document'],
    ['历史背景：参考其他团队经验调整了config.yaml的默认值。', 'for-document'],
    ['历史背景：参考 Node.js 社区方案后调整。', 'for-document'],
    ['历史背景：参考 React/Vue 经验后调整。', 'for-document'],
  ];
  for (const [rawText, profile] of mustCatchUnit) {
    const masked = maskInline(rawText);
    const hits = antiEchoCandidates(masked, profile, { rawText }).filter((c) => c.kind === 'history');
    assert.equal(hits.length, 1, `${profile}: ${rawText}`);
  }

  // CLI end-to-end check for unmasked quoted/filename pointer forms (backtick/URL/Chinese-quoted masking relies on B+D rawText wiring):
  const w = workspace(t);
  for (const text of ['版本沿革：参考 "README.md"。\n', '版本沿革：参考 README.md。\n']) {
    const r = report(w.run(['--json', '--profile', 'for-document'], text), 0);
    assert.ok(r.files[0].extraction.segments >= 1, text);
    assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], text);
  }
});

test('HISTORY_CORE restores old-plan 支持/允许/自动 -> 后来改为 recall while preserving runtime exemptions (Mod-C #2)', (t) => {
  const w = workspace(t);
  const mustCatch = [
    '原方案支持轮询，后来改为长连接。\n',
    '原方案允许并发写入，后来改为单写队列。\n',
    '原方案自动重连，现已改为手动触发。\n',
    '原方案支持动态扩缩容，后来改为固定池。\n',
  ];
  const safe = [
    '原方案支持按配置改为异步执行。\n',
    '原方案在并发超限时自动改为降级模式。\n',
    '原方案按配置改为异步执行。\n',
    '原方案动态改为长连接。\n',
    '原方案在运行期，动态改为降级模式。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of mustCatch) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.equal(issuesFor(r, 'G20').filter((i) => i.kind === 'history').length, 1, `${profile}: ${text}`);
    }
    for (const text of safe) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.ok(r.files[0].extraction.segments >= 1, `${profile}: ${text}`);
      assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], `${profile}: ${text}`);
    }
  }
});

test('HISTORY_CORE catches open-vocabulary 定下 objects while blocking directional/temporal 下X compounds (Mod-C #3)', (t) => {
  const w = workspace(t);
  const mustCatch = [
    '2026-03-02 评审会定下灰度比例。\n',
    '2026-03-02 评审会定下重试次数。\n',
    '架构评审定下冷启动指标。\n',
    '2026-03-02 例会定下熔断口径与降级开关。\n',
    '安全评审定下审计留存周期。\n',
    '2026-03-02 评审会定下架构。\n',
    '2026-03-02 评审会定下版本。\n',
    '2026-03-02 评审会定下周期。\n',
    '2026-03-02 评审会定下发布节奏。\n',
  ];
  const safe = [
    '2026-03-02 评审会框定下游接口边界。\n',
    '2026-03-02 评审会框定下周发布窗口。\n',
    '2026-03-02 评审会框定下一步范围。\n',
    '2026-03-02 评审会框定下方配置区域。\n',
    '2026-03-02 评审会决定下沉公共逻辑。\n',
    '2026-03-02 评审会商定下调超时阈值。\n',
    '2026-03-02 评审会约定下放审批权限。\n',
    '2026-03-02 评审会决定下架旧模板。\n',
    '2026-03-02 评审会拟定下行带宽上限。\n',
    '2026-03-02 评审会确定下季度交付目标。\n',
    '2026-03-02 评审会制定下旬压测窗口。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of mustCatch) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.equal(issuesFor(r, 'G20').filter((i) => i.kind === 'history').length, 1, `${profile}: ${text}`);
    }
    for (const text of safe) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
      assert.ok(r.files[0].extraction.segments >= 1, `${profile}: ${text}`);
      assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], `${profile}: ${text}`);
    }
  }
});

test('Tightened RECORD_HEADING_RE and RECORD_NAME_RE accurately separate records from technical docs/guides (Mod-C #4 & #5)', (t) => {
  const recordHeadings = [
    '变更记录与说明',
    '版本历史一览',
    '演进与防重踩记录',
    '滚动演进简账',
    '来源能力落点与演进台账',
    '事故复盘',
    '复盘报告',
    '会议纪要',
    '历史沿革',
    '架构决策',
    '决策记录',
    '### Changelog',
    '## History',
    '## Postmortem',
    '## Decisions',
    '## ADR-001',
    '## ADR-001: Switch to YAML',
    '## Migration Log',
    '## Migration Notes',
    '## Release Notes',
    '## 1. Changelog',
    '## 2.3 Migration Notes',
  ];
  const nonRecordHeadings = [
    '变更记录表设计',
    '复盘方法',
    '说明',
    '参数说明',
    '版本说明',
    '如何自动更新说明文档',
    '## 浏览器 History API',
    '## Router History Mode',
    '## Database Migration Rules',
    '## Immigration Policy',
    'History API',
    'ADR Template',
    'Postmortem Guide',
    'Decision Matrix',
    '复盘模板',
    '系统日志',
  ];
  for (const heading of recordHeadings) {
    assert.equal(isRecordHeading(heading), true, heading);
  }
  for (const heading of nonRecordHeadings) {
    assert.equal(isRecordHeading(heading), false, heading);
  }

  const recordFiles = [
    'CHANGELOG.md',
    'UPGRADE.md',
    'UPSTREAM-BASELINE.md',
    'postmortem.md',
    '02-升级记录.md',
    '复盘.md',
    'docs/变更记录.md',
    'migration-log.md',
    'decision-log.md',
    'logs/2026-03-02.md',
    'docs/adr/001.md',
    'adr-001.md',
    'adr-001-use-yaml.md',
    'release-notes-v2.0.md',
    '2026-03-02-postmortem.md',
    '演进台账.md',
  ];
  const nonRecordFiles = [
    'upgrade-guide.md',
    'database-migration.md',
    'adr-template.md',
    'decisions-matrix.md',
    'docs/复盘方法.md',
    'docs/日志系统设计.md',
    'AGENTS.md',
    'SKILL.md',
    'README.md',
    'docs/adr/README.md',
    'postmortem-template.md',
    'migration-guide.md',
    'history-api.md',
    'docs/变更记录表设计.md',
  ];
  for (const path of recordFiles) {
    assert.equal(isRecordFile(path), true, path);
  }
  for (const path of nonRecordFiles) {
    assert.equal(isRecordFile(path), false, path);
  }

  // CLI heading scope integration: composite Chinese & numbered English record headings exempt, technical headings still flag.
  const w = workspace(t);
  for (const heading of ['变更记录与说明', '版本历史一览', '演进与防重踩记录', '滚动演进简账', '来源能力落点与演进台账', '1. Changelog', 'Release Notes']) {
    const r = report(w.run(['--json'], `## ${heading}\n\n原方案采用轮询，现改为长连接。\n`), 0);
    assert.ok(r.files[0].extraction.segments >= 1, heading);
    assert.deepEqual(issuesFor(r, 'G20').filter((i) => i.kind === 'history'), [], heading);
  }
  for (const heading of ['浏览器 History API', 'Router History Mode', 'Database Migration Rules', 'Immigration Policy', '变更记录表设计', '复盘方法']) {
    const r = report(w.run(['--json'], `## ${heading}\n\n原方案采用轮询，现改为长连接。\n`), 0);
    assert.equal(issuesFor(r, 'G20').filter((i) => i.kind === 'history').length, 1, heading);
  }
});
