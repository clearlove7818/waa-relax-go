import test from 'node:test';
import assert from 'node:assert/strict';
import { lintText, loadDictionary } from '../check/src/core.mjs';
import { compileRegister, registerHits } from '../check/src/register.mjs';
import { workspace, report, issuesFor } from './helpers.mjs';

test('G23 flags spoken words, slang and metaphors in formal documents as non-blocking warnings', (t) => {
  const w = workspace(t);
  const cases = [
    ['写清每项服务交付什么、多少钱。', ['多少钱']],
    ['三项服务全部一起买。', ['买']],
    ['人和钱都在。', ['钱']],
    ['让建档的人再来。', ['再来']],
    ['推广前先补信任底子。', ['底子']],
    ['账号开通的事已经搞定。', ['搞定']],
    ['下季度换一套推广打法。', ['打法']],
    ['数据积累是产品的护城河。', ['护城河']],
    ['用一套组合拳提高复购率。', ['组合拳']],
    ['文案要更接地气。', ['接地气']],
  ];
  for (const [text, expected] of cases) {
    const r = report(w.run(['--json', '--profile', 'for-document', '--anti-echo'], text), 0);
    assert.equal(r.files[0].extraction.segments, 1, text);
    const hits = issuesFor(r, 'G23');
    assert.deepEqual(hits.map((i) => i.match), expected, text);
    assert.ok(hits.every((i) => i.level === 'warning'), text);
  }

  // Longest match wins: 多少钱 does not also report 钱.
  const longest = report(w.run(['--json', '--profile', 'for-document'], '每项服务多少钱？'));
  assert.deepEqual(issuesFor(longest, 'G23').map((i) => [i.match, i.col]), [['多少钱', 5]]);
});

test('G23 skips except compounds and every register example before hits while after stays clean', (t) => {
  const w = workspace(t);
  const safe = [
    '用户购买会员后可导出报告。买方与买卖双方已确认。',
    '钱包余额不足。反洗钱核查耗时 2 天。门店位于杭州钱塘区钱江路。',
    '比价参考什么值得买。不再来回确认权限。',
  ].join('\n');
  const r = report(w.run(['--json', '--profile', 'for-document'], safe));
  assert.equal(r.files[0].extraction.segments, 3);
  assert.equal(issuesFor(r, 'G23').length, 0);

  const entries = loadDictionary().register;
  for (const entry of entries) {
    for (const { before, after } of entry.examples) {
      const hitBefore = report(w.run(['--json', '--profile', 'for-document'], before));
      assert.ok(issuesFor(hitBefore, 'G23').some((i) => i.match === entry.word), `${entry.word}: ${before}`);
      const hitAfter = report(w.run(['--json', '--profile', 'for-document'], after));
      assert.equal(issuesFor(hitAfter, 'G23').length, 0, `${entry.word}: ${after}`);
    }
  }
});

test('G23 exempts same-line quotes while checking text between English quotes and cross-line spans', (t) => {
  const w = workspace(t);
  const quoted = [
    '客户问“服务多少钱”。',
    '客户问‘应该买哪个’。',
    '原话是「帮我搞定」和『护城河』。',
    '客户问 "二手车买哪个保值"。',
  ].join('\n');
  const safe = report(w.run(['--json', '--profile', 'for-document', '--quotes', 'preserve'], quoted));
  assert.equal(safe.files[0].extraction.segments, 4);
  assert.equal(issuesFor(safe, 'G23').length, 0);

  const betweenEnglish = report(w.run(['--json', '--profile', 'for-document'], '定义 "AI" 品类，本方案打法在 "API" 中生效。'));
  assert.deepEqual(issuesFor(betweenEnglish, 'G23').map((i) => i.match), ['打法']);

  const cornerWithAscii = report(w.run(['--json', '--profile', 'for-document', '--quotes', 'preserve'], '客户说「这是 "AI」；方案打法称为 "ChatGPT"。'));
  assert.deepEqual(issuesFor(cornerWithAscii, 'G23').map((i) => i.match), ['打法']);

  const crossLine = report(w.run(['--json', '--profile', 'for-document'], '访谈原话：“人和\n钱都在”。'));
  assert.deepEqual(issuesFor(crossLine, 'G23').map((i) => i.match), ['钱']);

  // Standalone registerHits() keeps Chinese-quote protection enabled by default.
  const compiled = compileRegister(loadDictionary().register, 'formal');
  assert.deepEqual(registerHits('客户说「帮我搞定」和“多少钱”。', compiled), []);
  assert.deepEqual(registerHits('客户说「这是 "AI」；方案打法称为 "ChatGPT"。', compiled).map((h) => h.match), ['打法']);
});

test('G23 checks Markdown HTML attribute prose while keeping nested quotes exempt (B10)', (t) => {
  const w = workspace(t);
  const attr = report(w.run(['--json', '--profile', 'for-document'], '<img alt="全部一起买" title="多少钱">'));
  assert.equal(attr.files[0].extraction.segments, 1);
  assert.deepEqual(issuesFor(attr, 'G23').map((i) => i.match), ['买', '多少钱']);

  const nestedQuote = report(w.run(['--json', '--profile', 'for-document'], '<img alt=\'点击"买"\'>'));
  assert.equal(nestedQuote.files[0].extraction.segments, 1);
  assert.equal(issuesFor(nestedQuote, 'G23').length, 0);
  assert.equal(issuesFor(nestedQuote, 'G17').length, 1);
});

test('G23 skips for-chat and for-instruction-writing profiles', (t) => {
  const w = workspace(t);
  for (const profile of ['for-chat', 'for-instruction-writing']) {
    const r = report(w.run(['--json', '--profile', profile], '全部一起买，护城河更深，方案很接地气。'));
    assert.equal(r.files[0].extraction.segments, 1, profile);
    assert.equal(issuesFor(r, 'G23').length, 0, profile);
  }
});

test('for-web-dev distinguishes formal pages from code interface strings, and JSON stays protected', (t) => {
  const w = workspace(t);
  w.write('proposal.md', '全部一起买，先补信任底子。\n');
  w.write('share.html', '<section><h2>方案</h2><p>全部一起买，先补信任底子。</p></section>\n');
  w.write('App.tsx', 'const a = "全部一起买，再来一单，多少钱";\nconst b = "先补信任底子，文案要接地气";\n');
  w.write('locale.json', '{"buy":"全部一起买","tip":"先补信任底子"}\n');

  const md = report(w.run(['--json', '--profile', 'for-web-dev', 'proposal.md']));
  assert.deepEqual(issuesFor(md, 'G23').map((i) => i.match), ['买', '底子']);

  const html = report(w.run(['--json', '--profile', 'for-web-dev', 'share.html']));
  assert.deepEqual(issuesFor(html, 'G23').map((i) => i.match), ['买', '底子']);

  const tsx = report(w.run(['--json', 'App.tsx']));
  assert.equal(tsx.files[0].profile, 'for-web-dev');
  assert.deepEqual(issuesFor(tsx, 'G23').map((i) => i.match), ['底子', '接地气']);

  const tsxAsDoc = report(w.run(['--json', '--profile', 'for-document', 'App.tsx']));
  assert.deepEqual(issuesFor(tsxAsDoc, 'G23').map((i) => i.match), ['买', '再来', '多少钱', '底子', '接地气']);

  for (const profile of ['for-web-dev', 'for-document']) {
    const json = report(w.run(['--json', '--profile', profile, 'locale.json']));
    assert.deepEqual(json.files[0].extraction, { kind: 'protected-json', segments: 0, rendered: false });
    assert.equal(issuesFor(json, 'G23').length, 0);
  }
});

test('compileRegister trims single words without splitting on slash delimiters', () => {
  const compiled = compileRegister([
    { word: '  买  ', type: '口语', why: 'w', use: 'u' },
    { word: '甲 / 乙', type: '比喻', why: 'w', use: 'u' },
  ], 'formal');
  assert.deepEqual(compiled.map((item) => item.word), ['甲 / 乙', '买']);
  const iface = compileRegister([
    { word: '  买  ', type: '口语', why: 'w', use: 'u' },
    { word: '甲 / 乙', type: '比喻', why: 'w', use: 'u' },
  ], 'interface');
  assert.deepEqual(iface.map((item) => item.word), ['甲 / 乙']);
});

test('--register overrides G23 scope in a single pass while keeping JSON always protected', (t) => {
  const w = workspace(t);
  w.write('App.tsx', 'const a = "全部一起买，再来一单，多少钱";\nconst b = "先补信任底子，文案要接地气";\n');
  w.write('doc.md', '全部一起买，先补信任底子，文案要接地气。\n');
  w.write('locale.json', '{"buy":"全部一起买","tip":"先补信任底子"}\n');

  // Single-pass --register formal on code keeps for-web-dev profile while catching spoken + slang/metaphor G23:
  const tsxFormal = report(w.run(['--json', '--register', 'formal', 'App.tsx']));
  assert.equal(tsxFormal.files[0].profile, 'for-web-dev');
  assert.deepEqual(issuesFor(tsxFormal, 'G23').map((i) => i.match), ['买', '再来', '多少钱', '底子', '接地气']);

  // --register interface on formal document catches slang/metaphor only:
  const docInterface = report(w.run(['--json', '--register', 'interface', 'doc.md']));
  assert.equal(docInterface.files[0].profile, 'for-document');
  assert.deepEqual(issuesFor(docInterface, 'G23').map((i) => i.match), ['底子', '接地气']);

  // --register none disables G23 completely:
  const docNone = report(w.run(['--json', '--register', 'none', 'doc.md']));
  assert.equal(docNone.files[0].extraction.segments, 1);
  assert.equal(issuesFor(docNone, 'G23').length, 0);

  // --register formal enables G23 even on for-chat / for-instruction-writing:
  for (const profile of ['for-chat', 'for-instruction-writing']) {
    const r = report(w.run(['--json', '--profile', profile, '--register', 'formal'], '全部一起买，先补信任底子。\n'));
    assert.deepEqual(issuesFor(r, 'G23').map((i) => i.match), ['买', '底子'], profile);
  }

  // JSON stays protected-json regardless of --register override (CLI and lintText):
  for (const reg of ['formal', 'interface', 'none', 'auto']) {
    const jsonCli = report(w.run(['--json', '--register', reg, 'locale.json']));
    assert.deepEqual(jsonCli.files[0].extraction, { kind: 'protected-json', segments: 0, rendered: false });
    assert.equal(issuesFor(jsonCli, 'G23').length, 0, reg);
    const jsonApi = lintText('{"buy":"全部一起买","tip":"先补信任底子"}\n', { path: 'locale.json', register: reg });
    assert.deepEqual(jsonApi.extraction, { kind: 'protected-json', segments: 0, rendered: false });
    assert.equal(jsonApi.issues.length, 0, reg);
  }

  assert.throws(() => lintText('保存。', { register: 'invalid' }), /未知语体检查范围/);
});
