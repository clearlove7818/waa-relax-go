import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { antiEchoFingerprint, isRecordFile } from '../check/src/anti-echo.mjs';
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
    '以前置条件满足为前提执行下一步。\n',
    // Natural narrative evolution intentionally left to the 85% rule layer (C6):
    '之前用轮询太耗流量，后来改成了 WebSocket。\n',
    '为了解决之前的并发冲突问题，这里改用了乐观锁。\n',
  ];
  for (const profile of ['for-document', 'for-instruction-writing']) {
    for (const text of safe) {
      const r = report(w.run(['--json', '--profile', profile], text), 0);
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
