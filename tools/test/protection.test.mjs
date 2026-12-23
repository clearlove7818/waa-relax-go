import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { workspace, report, issuesFor } from './helpers.mjs';
import { asciiQuotePairs, segmentsFromMarkdown, segmentsFromCode, isJsxFile } from '../check/src/extract.mjs';

test('both styles retain all four quote modes and expose real quote failures', (t) => {
  const w = workspace(t);
  for (const style of ['relax-go', 'tech-doc']) {
    for (const quotes of ['auto', 'curly', 'corner', 'preserve']) {
      const chosen = quotes === 'auto' ? (style === 'tech-doc' ? 'corner' : 'curly') : quotes;
      const r = report(w.run(['--json', '--style', style, '--quotes', quotes], '点击“保存”和「取消」。'), chosen === 'preserve' ? 0 : 1);
      assert.equal(r.style, style);
      assert.equal(r.quotes, chosen);
      assert.equal(r.files[0].extraction.segments, 1);
      assert.equal(issuesFor(r, 'G17').length, chosen === 'preserve' ? 0 : 2);
      const straight = report(w.run(['--json', '--style', style, '--quotes', quotes], '点击"保存"。'));
      assert.equal(issuesFor(straight, 'G17').length, 1);
      assert.equal(issuesFor(straight, 'G17')[0].level, 'warning');
    }
    const r = report(w.run(['--json', '--style', style], '进行检查。'));
    assert.equal(issuesFor(r, 'G4').length, 1);
    assert.equal(issuesFor(r, 'G4')[0].level, 'warning');
    assert.match(issuesFor(r, 'G4')[0].reason, /关键词匹配不能证明/);
  }
});

test('quoted mentions are protected but the same unquoted phrase is still a candidate', (t) => {
  const w = workspace(t);
  const r = report(w.run(['--json', '--quotes', 'preserve'], '“进行检查”「进行检查」‘进行检查’『进行检查』\n进行检查。'));
  assert.equal(r.files[0].extraction.segments, 2);
  assert.equal(issuesFor(r, 'G4').length, 1);
  assert.equal(issuesFor(r, 'G4')[0].line, 2);
});

test('JSON keys and values stay protected even when directly selected or malformed', (t) => {
  const w = workspace(t);
  for (const text of ['{"进行":"赋能「保存」"}', '{"进行": broken']) {
    w.write('data.json', text);
    const r = report(w.run(['--json', 'data.json']));
    assert.deepEqual(r.files[0].extraction, { kind: 'protected-json', segments: 0, rendered: false });
    assert.equal(r.files[0].issues.length, 0);
    assert.match(w.run(['data.json']).stdout, /键和值未做中文筛查/);
    assert.match(w.run(['data.json']).stdout, /空提取不证明内容正确/);
  }
  const prose = report(w.run(['--json'], '进行检查。'));
  assert.equal(issuesFor(prose, 'G4').length, 1);
});

test('Markdown protects literal regions without losing later editable text or its position', (t) => {
  const w = workspace(t);
  const text = [
    '---', 'title: "进行检查"', '---',
    '```md', '进行检查。', '```',
    '    进行检查。', '> 进行检查。', '`进行检查`',
    '[保存](https://example.test/进行检查)', '[ref]: /进行检查',
    'https://example.test/进行检查', '/进行检查 {进行检查}',
    '<!-- 进行检查 -->', '<!--', '进行检查。', '-->',
    '<!-- stc-disable-next-line -->', '进行检查。', '✗ 进行检查。',
    '正文：进行检查。',
  ];
  const r = report(w.run(['--json'], text.join('\r\n')));
  assert.ok(r.files[0].extraction.segments > 0);
  const candidates = issuesFor(r, 'G4');
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].line, text.length);
  assert.equal(candidates[0].col, 4);
  assert.equal(candidates[0].context, '正文：进行检查。');
  assert.equal(issuesFor(r, 'G17').length, 0);
});

test('code comments, paths, URLs, interpolation and escapes are masked while prose/JSX survive', (t) => {
  const w = workspace(t);
  w.write('view.tsx', [
    '// 进行检查。', '/* 进行检查。 */',
    'const path = "/进行检查";', 'const url = "https://example.test/进行检查";',
    'const tmpl = `保存${进行检查}。`;', 'const escape = "\\u8fdb\\u884c";',
    '// stc-disable-next-line', 'const ignored = "进行检查";',
    'const visible = "进行检查";', 'const view = <p>进行检查。</p>;',
  ].join('\n'));
  const r = report(w.run(['--json', 'view.tsx']));
  assert.equal(r.files[0].extraction.kind, 'code-strings');
  assert.equal(r.files[0].extraction.rendered, false);
  assert.deepEqual(issuesFor(r, 'G4').map((i) => [i.line, i.col]), [[9, 18], [10, 17]]);
  assert.equal(issuesFor(r, 'G17').length, 0);
});

test('profile-scoped dictionary findings do not become global semantic errors', (t) => {
  const w = workspace(t);
  const ui = report(w.run(['--json', '--profile', 'for-web-dev'], '系统异常。'));
  assert.ok(issuesFor(ui, 'G5').some((i) => i.match === '异常' && i.level === 'warning'));
  const doc = report(w.run(['--json', '--profile', 'for-document'], '系统异常。'));
  assert.equal(doc.files[0].extraction.segments, 1);
  assert.equal(issuesFor(doc, 'G5').length, 0);
});

test('HTML attribute delimiters are syntax, but attribute prose and real quotation marks are checked', (t) => {
  const w = workspace(t);
  const text = [
    '<img alt="进行检查" title="保存">',
    '<span title=\'先比较 > 后保存\' data-label="进行检查">保存</span>',
    '<img alt="保存"',
    ' title="进行检查">',
    '<img alt="第一行',
    '进行检查">',
    '<img alt=\'点击"保存"\'>',
    '<img alt="点击「保存」">',
    '正文说"保存"。',
  ];
  const r = report(w.run(['--json'], text.join('\n')), 1);
  assert.ok(r.files[0].extraction.segments > 0);
  assert.deepEqual(issuesFor(r, 'G4').map((i) => [i.line, i.col]), [[1, 11], [2, 37], [4, 9], [6, 1]]);
  assert.deepEqual(issuesFor(r, 'G17').map((i) => [i.line, i.match, i.level]), [
    [7, '"保存"', 'warning'], [8, '「', 'error'], [8, '」', 'error'], [9, '"保存"', 'warning'],
  ]);
  // Neither a broken tag nor prose resembling an assignment grants quote protection.
  for (const input of ['<img alt="进行检查"', '正文 alt="进行检查"。']) {
    const bad = report(w.run(['--json'], input));
    assert.equal(issuesFor(bad, 'G17').length, 1);
    assert.equal(issuesFor(bad, 'G4').length, 1);
  }
});

test('frontmatter end markers protect metadata without swallowing the following prose', (t) => {
  const w = workspace(t);
  for (const end of ['---', '...']) {
    const text = `\ufeff---\r\ntitle: "进行检查「保存」"\r\n${end}\r\n进行检查。\r\n`;
    const r = report(w.run(['--json'], text));
    assert.equal(r.files[0].extraction.segments, 1, end);
    assert.deepEqual(issuesFor(r, 'G4').map((i) => [i.line, i.col]), [[4, 1]], end);
    assert.equal(issuesFor(r, 'G17').length, 0, end);
  }
});

test('long malformed HTML remains bounded and does not suppress prose candidates', (t) => {
  const w = workspace(t);
  for (const prefix of ['a '.repeat(1500), ' '.repeat(2000), 'a= '.repeat(1500)]) {
    const r = report(w.run(['--json'], `<img ${prefix}title="进行检查"`));
    assert.equal(r.files[0].extraction.segments, 1);
    assert.equal(issuesFor(r, 'G4').length, 1);
    assert.equal(issuesFor(r, 'G17').length, 1);
  }
});

test('ASCII quotes pair left to right and ignore inch marks in G17 checks', (t) => {
  const w = workspace(t);
  const englishBetween = report(w.run(['--json'], '支持 "AI" 和 "API" 接口。'));
  assert.equal(englishBetween.files[0].extraction.segments, 1);
  assert.equal(issuesFor(englishBetween, 'G17').length, 0);

  const mixed = report(w.run(['--json'], '同时写 "AI" 和 "你好"。'));
  assert.deepEqual(issuesFor(mixed, 'G17').map((i) => i.match), ['"你好"']);

  const inch = report(w.run(['--json'], '屏幕 12" 支持 "保存" 功能。'));
  assert.deepEqual(issuesFor(inch, 'G17').map((i) => i.match), ['"保存"']);

  const twoInches = report(w.run(['--json'], '对比 12" 和 15" 两种屏幕。'));
  assert.equal(issuesFor(twoInches, 'G17').length, 0);

  const adjacentNumber = report(w.run(['--json'], '4-14"下一步"已确认。'));
  assert.deepEqual(issuesFor(adjacentNumber, 'G17').map((i) => i.match), ['"下一步"']);

  const nestedInch = report(w.run(['--json'], '客户说 "买 12" 屏幕多少钱"。'));
  assert.deepEqual(issuesFor(nestedInch, 'G17').map((i) => i.match), ['"买 12" 屏幕多少钱"']);
});

test('不要 in instruction profile ignores 不要求 and 不要紧 while flagging modal 不要', (t) => {
  const w = workspace(t);
  const safe = report(w.run(['--json', '--profile', 'for-instruction-writing'], '普通对话不要求运行工具。格式轻微差异不要紧。'));
  assert.equal(safe.files[0].extraction.segments, 1);
  assert.equal(issuesFor(safe, 'I1').length, 0);

  const modal = report(w.run(['--json', '--profile', 'for-instruction-writing'], '不要直接修改生产配置。'));
  assert.equal(modal.files[0].extraction.segments, 1);
  assert.deepEqual(issuesFor(modal, 'I1').map((i) => [i.match, i.level]), [['不要', 'warning']]);
});

test('unclosed HTML with many quoted attributes stays linear and avoids ReDoS (B01)', (t) => {
  const w = workspace(t);
  const input = '<a ' + 'x="1" '.repeat(40) + '进行检查\n';
  const t0 = performance.now();
  const r = report(w.run(['--json'], input));
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 500, `ReDoS regression: ${elapsed.toFixed(1)}ms`);
  assert.equal(issuesFor(r, 'G4').length, 1);
});

test('URLs, Markdown links, HTML anchors and Chinese slashes do not swallow editable prose (B02-B05)', (t) => {
  const w = workspace(t);
  const bareUrl = report(w.run(['--json'], '参考 https://example.com，请进行检查。'));
  assert.deepEqual(issuesFor(bareUrl, 'G4').map((i) => i.match), ['进行']);

  // Chinese path inside a bare URL remains protected.
  const chineseUrlPath = report(w.run(['--json'], 'https://example.test/进行检查'));
  assert.equal(issuesFor(chineseUrlPath, 'G4').length, 0);

  const mdLink = report(w.run(['--json'], '查看 [文档](https://example.com/doc)，请进行检查。'));
  assert.deepEqual(issuesFor(mdLink, 'G4').map((i) => i.match), ['进行']);

  const anchor = report(w.run(['--json'], '<a href="https://example.com">进行检查</a>'));
  assert.deepEqual(issuesFor(anchor, 'G4').map((i) => i.match), ['进行']);
  assert.equal(issuesFor(anchor, 'G17').length, 0);

  const slashes = report(w.run(['--json'], '支持开启/关闭并进行检查，方案A/方案B赋能用户。'));
  assert.deepEqual(issuesFor(slashes, 'G4').map((i) => i.match), ['进行']);
  assert.deepEqual(issuesFor(slashes, 'G6').map((i) => i.match), ['赋能']);

  const realPath = report(w.run(['--json'], '路径：/进行检查 与 ./进行检查'));
  assert.ok(realPath.files[0].extraction.segments >= 1);
  assert.equal(issuesFor(realPath, 'G4').length, 0);

  // Comma, Chinese enumeration comma and sentence punctuation before paths remain protected.
  const punctPaths = report(w.run(['--json'], '请看 ./配置.md、./进行.md 和 /tmp/赋能.md。参考，./进行检查.md；./落地.md。'));
  assert.ok(punctPaths.files[0].extraction.segments >= 1);
  assert.equal(issuesFor(punctPaths, 'G4').length, 0);
  assert.equal(issuesFor(punctPaths, 'G6').length, 0);
});

test('Markdown triple-backtick inline code, HTML comments and nested lists stay accurate (B06-B09)', (t) => {
  const w = workspace(t);
  const inlineTriple = report(w.run(['--json'], '```code``` 是行内代码。\n下一行进行检查。\n第三行赋能用户。'));
  assert.deepEqual(issuesFor(inlineTriple, 'G4').map((i) => i.line), [2]);
  assert.deepEqual(issuesFor(inlineTriple, 'G6').map((i) => i.line), [3]);

  const inlineComment = report(w.run(['--json'], '<!-- 注释 --> 请进行检查。'));
  assert.deepEqual(issuesFor(inlineComment, 'G4').map((i) => i.match), ['进行']);

  const midLineComment = report(w.run(['--json'], '说明 <!-- 开始注释\n这里进行检查。\n-->'));
  assert.equal(issuesFor(midLineComment, 'G4').length, 0);

  const backtickCommentGuard = report(w.run(['--json'], '说明 `<!--` 语法\n正文进行检查。'));
  assert.deepEqual(issuesFor(backtickCommentGuard, 'G4').map((i) => i.line), [2]);

  const nestedList = report(w.run(['--json'], '- 第一项\n    - 进行检查。\n    1. 赋能团队。'));
  assert.deepEqual(issuesFor(nestedList, 'G4').map((i) => i.line), [2]);
  assert.deepEqual(issuesFor(nestedList, 'G6').map((i) => i.line), [3]);

  const indentedCodeGuard = report(w.run(['--json'], '正文说明。\n\n    进行检查。'));
  assert.equal(indentedCodeGuard.files[0].extraction.segments, 1);
  assert.equal(issuesFor(indentedCodeGuard, 'G4').length, 0);
});

test('Markdown images do not trigger for-chat C3 while real exclamation marks still fail (B11)', (t) => {
  const w = workspace(t);
  const img = report(w.run(['--json', '--profile', 'for-chat'], '![架构图](arch.png) 见上图。'), 0);
  assert.equal(img.files[0].extraction.segments, 1);
  assert.equal(issuesFor(img, 'C3').length, 0);

  const bang = report(w.run(['--json', '--profile', 'for-chat'], '保存!'), 1);
  assert.equal(issuesFor(bang, 'C3').length, 1);
});

test('code scanner handles HTML entities, comments, JSX quotes, JS comparisons and unclosed quotes (B12-B14, B21)', (t) => {
  const w = workspace(t);
  w.write('entity.html', '<p>进行检查&nbsp;说明</p>\n<p>说明&nbsp;进行检查</p>\n');
  const entity = report(w.run(['--json', 'entity.html']));
  assert.deepEqual(issuesFor(entity, 'G4').map((i) => [i.line, i.col]), [[1, 4], [2, 12]]);

  w.write('comment.html', '<!-- <div>进行检查</div> -->\n<!-- stc-disable-next-line -->\n<p>进行检查</p>\n<p>保存。</p>\n');
  const comment = report(w.run(['--json', 'comment.html']));
  assert.equal(comment.files[0].extraction.segments, 1);
  assert.equal(issuesFor(comment, 'G4').length, 0);

  w.write('jsx.tsx', 'const v = <p>点击"进行检查"</p>;\nif (a > b && c < d) { const s = "赋能"; }\n');
  const jsx = report(w.run(['--json', 'jsx.tsx']));
  assert.equal(issuesFor(jsx, 'G4').length, 1);
  assert.equal(issuesFor(jsx, 'G17').length, 1);
  assert.deepEqual(issuesFor(jsx, 'G6').map((i) => i.line), [2]);

  w.write('unclosed.js', 'const a = "未闭合\nconst b = "进行检查";\n');
  const unclosed = report(w.run(['--json', 'unclosed.js']));
  assert.deepEqual(issuesFor(unclosed, 'G4').map((i) => [i.line, i.col]), [[2, 12]]);

  // Arrow functions and comparisons never masquerade as JSX closing '>' while real JSX tags & nested handlers work.
  const jsxCases = [
    ['const fn = () => "底子" + <p>保存</p>;\n', 'G23', ['底子']],
    ['const y = a > 1 ? "底子" : <p>保存</p>;\n', 'G23', ['底子']],
    ['const x = a > 1 ? "进行检查" : <p>保存</p>;\n', 'G4', ['进行']],
    ['const el = <button onClick={() => fn(a > b)}>进行检查</button>;\n', 'G4', ['进行']],
    ['const mix = <p>保存</p> + "底子" + <p>确认</p>;\n', 'G23', ['底子']],
    ['const frag = <>进行检查</>;\n', 'G4', ['进行']],
    ['const nested = <p><span>前缀</span> 进行检查</p>;\n', 'G4', ['进行']],
    ['const g1 = <T extends Foo>(x: T) => "底子" + <p>保存</p>;\n', 'G23', ['底子']],
    ['const g2 = <const T extends Foo>(x: T) => "底子" + <p>保存</p>;\n', 'G23', ['底子']],
    ['const g3 = <T = string>(x: T) => "底子" + <p>保存</p>;\n', 'G23', ['底子']],
    ['const g4 = <T,>(x: T) => "底子" + <p>保存</p>;\n', 'G23', ['底子']],
    ['const g5 = <T, U>(x: T) => "底子" + <p>保存</p>;\n', 'G23', ['底子']],
    ['const g6 = <T extends Record<string, unknown>>(x: T) => "底子" + <p>保存</p>;\n', 'G23', ['底子']],
    ['const btn = <Button disabled>进行检查</Button>;\n', 'G4', ['进行']],
    ['const box = <div className="a"><input value=1>进行检查</div>;\n', 'G4', ['进行']],
  ];
  for (const [idx, [code, rule, expected]] of jsxCases.entries()) {
    const fn = `jsx-state-${idx}.tsx`;
    w.write(fn, code);
    const res = report(w.run(['--json', fn]));
    assert.deepEqual(issuesFor(res, rule).map((i) => i.match), expected, code);
    assert.equal(issuesFor(res, 'G17').length, 0, code);
  }
  w.write('jsx-dialog.tsx', 'const d = <Dialog footer={<button onClick={() => fn(a > b)}>进行检查</button>}>弹窗底子</Dialog>;\n');
  const dialog = report(w.run(['--json', 'jsx-dialog.tsx']));
  assert.deepEqual(issuesFor(dialog, 'G4').map((i) => i.match), ['进行']);
  assert.deepEqual(issuesFor(dialog, 'G23').map((i) => i.match), ['底子']);
  assert.equal(issuesFor(dialog, 'G17').length, 0);

  // Raw HTML <script>/<style> tags keep body JS/CSS strings isolated from HTML text scanning (#1A).
  w.write('raw-script.html', '<br><script>const fn = () => "底子" + <p>保存</p>;</script><style>.a::after{content:"护城河"}</style><p>进行检查</p>\n');
  const rawHtml = report(w.run(['--json', '--profile', 'for-web-dev', 'raw-script.html']));
  assert.deepEqual(issuesFor(rawHtml, 'G23').map((i) => i.match), ['底子', '护城河']);
  assert.deepEqual(issuesFor(rawHtml, 'G4').map((i) => i.match), ['进行']);
  assert.equal(issuesFor(rawHtml, 'G17').length, 0);
});

test('G12 preview truncation keeps astral emoji code points intact without lone surrogates', (t) => {
  const w = workspace(t);
  const longEmoji = '这是一个用来测试的句子🚀' + '补充说明内容'.repeat(10) + '。\n';
  const r = report(w.run(['--json'], longEmoji));
  const g12 = issuesFor(r, 'G12');
  assert.equal(g12.length, 1);
  assert.equal(g12[0].match, '这是一个用来测试的句子🚀……');
  assert.equal(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(g12[0].match), false);
  const textOut = w.run(['--format', 'text'], longEmoji);
  assert.equal(textOut.status, 0);
  assert.equal(textOut.stdout.includes('\uFFFD'), false);
});

test('不应该/不应当 avoid double polarity hit (B15), 迷你 avoids W2 (B16), and 200-inch quote lines stay fast (E03)', (t) => {
  const w = workspace(t);
  const inst = report(w.run(['--json', '--profile', 'for-instruction-writing'], '不应该这样做，不应当跳过，但应该核对。'));
  assert.deepEqual(issuesFor(inst, 'I1').map((i) => i.match), ['不应', '不应', '应该']);

  const mini = report(w.run(['--json', '--profile', 'for-web-dev'], '迷你卡片，您好。'));
  assert.equal(mini.files[0].extraction.segments, 1);
  assert.equal(issuesFor(mini, 'W2').length, 0);
  const mixed = report(w.run(['--json', '--profile', 'for-web-dev'], '你的卡片，您好。'));
  assert.equal(issuesFor(mixed, 'W2').length, 1);

  const manyInches = '12" '.repeat(201) + '支持 "保存"。\n';
  const t0 = performance.now();
  const res = report(w.run(['--json'], manyInches));
  assert.ok(performance.now() - t0 < 500);
  assert.deepEqual(issuesFor(res, 'G17').map((i) => i.match), ['"保存"']);
});

test('topicHeading exempts plan/evaluation document headings from G5 (R-02 T5)', (t) => {
  const w = workspace(t);
  const topics = [
    '# 数据库性能优化评估\n',
    '## 查询性能提升计划\n',
    '### 网络连接改善方案 ###\n',
    '## 接口可靠性提升指南\n',
    '## 存储成本优化手册\n',
  ];
  for (const text of topics) {
    const r = report(w.run(['--json', '--profile', 'for-document'], text));
    assert.equal(r.files[0].extraction.segments, 1, text);
    assert.deepEqual(
      issuesFor(r, 'G5').filter((i) => /^(?:优化|提升|改善)$/.test(i.match)),
      [],
      text,
    );
  }
});

test('topicHeading stays scoped to non-claim document ATX headings and keeps JSON protected (R-02 T6)', (t) => {
  const w = workspace(t);
  const flaggedHeadings = [
    '# 数据库性能已显著优化\n',
    '# 已完成查询性能优化方案\n',
    '# 优化评估流程\n',
    '# 自动优化评估\n',
    '# 如何优化评估\n',
  ];
  for (const text of flaggedHeadings) {
    const r = report(w.run(['--json', '--profile', 'for-document'], text));
    assert.ok(issuesFor(r, 'G5').some((i) => /^(?:优化|提升|改善)$/.test(i.match)), text);
  }

  // Body prose and for-web-dev headings are never exempted.
  const prose = report(w.run(['--json', '--profile', 'for-document'], '数据库性能优化评估\n'));
  assert.ok(issuesFor(prose, 'G5').some((i) => i.match === '优化'));
  const web = report(w.run(['--json', '--profile', 'for-web-dev'], '# 数据库性能优化评估\n'));
  assert.ok(issuesFor(web, 'G5').some((i) => i.match === '优化'));

  // JSON stays protected-json (zero extraction).
  w.write('copy.json', '{"title":"# 数据库性能优化评估"}\n');
  const jsonRes = report(w.run(['--json', '--profile', 'for-document', 'copy.json']));
  assert.equal(jsonRes.files[0].extraction.kind, 'protected-json');
  assert.equal(jsonRes.files[0].extraction.segments, 0);
  assert.equal(jsonRes.files[0].issues.length, 0);
});

test('G17 flags Han-adjacent ASCII ellipsis with exact column and ellipsis-specific advice (R-07 T7)', (t) => {
  const w = workspace(t);
  const cases = [
    ['正在处理中...请稍候。\n', 6],
    ['保存中 ... 请等待。\n', 5],
    ['结果如下...\n', 5],
  ];
  for (const [text, expectedCol] of cases) {
    for (const extraArgs of [[], ['--quotes', 'preserve'], ['--style', 'tech-doc']]) {
      const r = report(w.run(['--json', ...extraArgs], text));
      const g17 = issuesFor(r, 'G17').filter((i) => i.match === '...');
      assert.equal(g17.length, 1, `${text} ${extraArgs.join(' ')}`);
      assert.equal(g17[0].level, 'warning');
      assert.equal(g17[0].col, expectedCol, text);
      assert.match(g17[0].title, /省略号/);
      assert.doesNotMatch(g17[0].title, /引号/);
    }
  }
});

test('G17 ellipsis guard avoids false positives on quotes, masked literals, CLI, tables and paths (R-07 T8)', (t) => {
  const w = workspace(t);
  const safe = [
    '不要在正文里写“处理中...”，请改用“……”。\n',
    '保留原话「加载中...」不改写。\n',
    '运行 `加载中...` 命令查看输出。\n',
    '传入 ...props 到子组件。\n',
    '执行 --profile for-document ... 检查。\n',
    '| 名称 | ... | 说明 |\n',
    '结果如下....\n',
    'Loading... 请稍候。\n',
    '查看 ../config.md 配置文件。\n',
    // C6 masked-space penetration guards (inline code / brace var leave >=3 spaces after masking):
    '运行 `cmd`...即可。\n',
    '模板 {a}... 结束。\n',
    '运行 `node check.mjs` ... 检查。\n',
  ];
  for (const text of safe) {
    const r = report(w.run(['--json', '--quotes', 'preserve'], text));
    assert.ok(r.files[0].extraction.segments >= 1, text);
    const hits = issuesFor(r, 'G17').filter((i) => i.match === '...');
    assert.deepEqual(hits, [], text);
  }
});

test('G17 ellipsis skips CLI placeholders, leading .../ paths and ASCII quotes, and aligns advice quotes with style (F5, F10)', (t) => {
  const w = workspace(t);
  const safe = [
    '用法：check [选项] <文件或目录...>。\n',
    '用法：check [文件路径...] 说明。\n',
    '请查看.../config.md 配置文件。\n',
    '不要写 "加载中..."，应改用 “……”。\n',
    "不要写 '加载中...'，应改用 “……”。\n",
  ];
  for (const text of safe) {
    const r = report(w.run(['--json', '--quotes', 'preserve'], text));
    assert.ok(r.files[0].extraction.segments >= 1, text);
    assert.deepEqual(issuesFor(r, 'G17').filter((i) => i.match === '...'), [], text);
  }

  // Own cli.mjs produces zero T009 false positives:
  const cliPath = fileURLToPath(new URL('../check/src/cli.mjs', import.meta.url));
  const cliRes = report(w.run(['--json', cliPath]));
  assert.ok(cliRes.files[0].extraction.segments >= 1);
  assert.deepEqual(issuesFor(cliRes, 'G17').filter((i) => i.match === '...'), []);

  // JS string literal '加载中...' (delimiters stripped) still flags T009, and advice matches active style:
  w.write('msg.js', "const s = '加载中...';\n");
  const jsRes = report(w.run(['--json', 'msg.js']));
  const jsEllipsis = issuesFor(jsRes, 'G17').filter((i) => i.match === '...');
  assert.equal(jsEllipsis.length, 1);
  assert.equal(jsEllipsis[0].col, 15);
  assert.match(jsEllipsis[0].title, /“……”/);

  const techRes = report(w.run(['--json', '--style', 'tech-doc'], '处理中...\n'));
  const techEllipsis = issuesFor(techRes, 'G17').filter((i) => i.match === '...');
  assert.equal(techEllipsis.length, 1);
  assert.match(techEllipsis[0].title, /「……」/);
  assert.match(techEllipsis[0].suggestion, /「……」/);
});

test('topicHeading requires at least one substantive object char before the weak verb (F10)', (t) => {
  const w = workspace(t);
  for (const text of ['# 优化方案\n', '## 1. 优化方案\n', '## <a id="opt"></a>优化方案\n']) {
    const r = report(w.run(['--json', '--profile', 'for-document'], text));
    assert.ok(issuesFor(r, 'G5').some((i) => i.match === '优化'), text);
  }
  for (const text of ['# 构建速度优化方案\n', '# API 优化方案\n', '## <a id="opt"></a>构建速度优化方案\n']) {
    const r = report(w.run(['--json', '--profile', 'for-document'], text));
    assert.equal(r.files[0].extraction.segments, 1, text);
    assert.deepEqual(issuesFor(r, 'G5').filter((i) => i.match === '优化'), [], text);
  }
});

test('JSX interpolation, self-closing tags, TS generics, non-JSX extensions, raw script/style and bare URL punctuation work cleanly (F6, F7)', (t) => {
  const w = workspace(t);

  // JSX interpolation, nested JSX and self-closing tags keep text extraction intact:
  w.write('interp.tsx', [
    'const a = <p>请进行检查：{count} 进行复核</p>;',
    'const b = <div><Icon title="底子" onClick={() => fn(x > y)} />进行检查</div>;',
    'const c = <p><br />进行检查</p>;',
    'const d = <div>{ok ? <span>进行检查</span> : "护城河"}后续进行复核</div>;',
    'const e = <p>(进行检查)</p>;',
  ].join('\n') + '\n');
  const interp = report(w.run(['--json', 'interp.tsx']));
  assert.equal(issuesFor(interp, 'G4').length, 7);
  assert.deepEqual(issuesFor(interp, 'G23').map((i) => i.match), ['底子', '护城河']);
  assert.equal(issuesFor(interp, 'G17').length, 0);

  // Single-param generic arrows in TSX stay code while non-JSX .ts/.js ignore angle brackets completely:
  w.write('generic.tsx', [
    'const fn1 = <T>(x: T) => "底子" + <p>保存</p>;',
    'const fn2 = <T>(x: (a: T) => void): string => "护城河";',
  ].join('\n') + '\n');
  const genTsx = report(w.run(['--json', 'generic.tsx']));
  assert.deepEqual(issuesFor(genTsx, 'G23').map((i) => i.match), ['底子', '护城河']);
  assert.equal(issuesFor(genTsx, 'G17').length, 0);

  w.write('plain.ts', [
    'const x = <MyType>val + "底子";',
    'if (a <b && c > d) { const msg = "进行检查"; }',
    'const t1 = `保存${"}"}进行检查`;',
    'const t2 = `保存${`内层${a}`}进行复核`;',
  ].join('\n') + '\n');
  const plainTs = report(w.run(['--json', 'plain.ts']));
  assert.deepEqual(issuesFor(plainTs, 'G23').map((i) => i.match), ['底子']);
  assert.equal(issuesFor(plainTs, 'G4').length, 3);
  assert.equal(issuesFor(plainTs, 'G17').length, 0);

  // <script> and <style> raw-text blocks in Vue/HTML/Svelte/Astro isolate comparisons and string-embedded </script>:
  w.write('App.vue', [
    '<script lang="ts">',
    '// </script>',
    'const s = "</script>底子";',
    'if (a <b && c > d) { const m = "进行检查"; }',
    '</script>',
    '<style scoped>.a { background: url(https://example.com); content: "护城河"; }</style>',
    '<template><p>请进行检查：{{ count }} 进行复核</p></template>',
  ].join('\n') + '\n');
  const vue = report(w.run(['--json', 'App.vue']));
  assert.deepEqual(issuesFor(vue, 'G23').map((i) => i.match), ['底子', '护城河']);
  assert.equal(issuesFor(vue, 'G4').length, 3);
  assert.equal(issuesFor(vue, 'G17').length, 0);

  // Bare URLs stop at general punctuation (curly quotes, em-dash, ellipsis) without swallowing Chinese prose (F7):
  for (const line of [
    '访问“https://example.com/doc”并进行检查。\n',
    '参考 https://example.com/doc—并进行检查。\n',
    '参考 https://example.com/doc……并进行检查。\n',
  ]) {
    const r = report(w.run(['--json'], line));
    assert.deepEqual(issuesFor(r, 'G4').map((i) => i.match), ['进行'], line);
  }
});

test('comment-closing prose, TSX generic returns/components, brace recovery, React casing, anchored numbering and feet marks (N2-N8)', (t) => {
  const w = workspace(t);

  // N2: Multi-line HTML comment closing line trailing prose is not dropped as indented code:
  for (const [doc, expectedCol] of [
    ['<!--\n注释\n--> 进行检查。\n', 5],
    ['<!--\n注释\n结束 --> 进行检查。\n', 8],
  ]) {
    const r = report(w.run(['--json'], doc));
    assert.equal(r.files[0].extraction.segments, 1, doc);
    assert.deepEqual(issuesFor(r, 'G4').map((i) => [i.line, i.col]), [[3, expectedCol]], doc);
  }

  // N3: TSX generic arrows with Promise<T> / object / multiline / callback return types & interface call signatures:
  w.write('ts-ret.tsx', [
    'const load = async <T>(url: string): Promise<T> => {',
    '  const a = "底子";',
    '  return fetch(url);',
    '};',
    'const make = <T>(x: T): { ok: boolean } => ({ ok: true });',
    'const multi = <T>(x: T):',
    '  Promise<(a: T) => void> => Promise.resolve(() => {});',
    'interface Fn { <T>(x: T): T; }',
    'const after = "护城河";',
    'const jsxColon = <p>(进行检查): 价格; 详情</p>;',
  ].join('\n') + '\n');
  const tsRet = report(w.run(['--json', 'ts-ret.tsx']));
  assert.deepEqual(issuesFor(tsRet, 'G23').map((i) => i.match), ['底子', '护城河']);
  assert.deepEqual(issuesFor(tsRet, 'G4').map((i) => i.match), ['进行']);
  assert.equal(issuesFor(tsRet, 'G17').length, 0);

  // N4: Generic JSX components (paired, self-closing, nested type args, member names, union/object/arrow type args):
  w.write('gen-jsx.tsx', [
    'const a = <Table<Row> title="底子">进行检查</Table>;',
    'const b = <Select<Option> placeholder="护城河" />;',
    'const c = <List<Array<Item>> data={d} title="打法">进行复核</List>;',
    'const d = <Form.Item<FieldType> label="接地气">进行提交</Form.Item>;',
    'const e = <Table<A, B | C, { k: number; v: string }, (x: Row) => void> title="组合拳">进行确认</Table>;',
    'const after = "底子";',
  ].join('\n') + '\n');
  const genJsx = report(w.run(['--json', 'gen-jsx.tsx']));
  assert.deepEqual(issuesFor(genJsx, 'G23').map((i) => i.match), ['底子', '护城河', '打法', '接地气', '组合拳', '底子']);
  assert.equal(issuesFor(genJsx, 'G4').length, 4);
  assert.equal(issuesFor(genJsx, 'G17').length, 0);

  // N5: Unclosed JSX inside { ... } recovers cleanly at closing '}' without swallowing following code:
  w.write('unclosed-block.tsx', [
    'function A() {',
    '  return <div>进行检查;',
    '}',
    'const after = "底子";',
    'const el = <div>{ok ? <span>未闭合 : "打法"}</div>;',
    'const tail = "护城河";',
  ].join('\n') + '\n');
  const unclosed = report(w.run(['--json', 'unclosed-block.tsx']));
  assert.ok(issuesFor(unclosed, 'G23').some((i) => i.match === '底子'));
  assert.ok(issuesFor(unclosed, 'G23').some((i) => i.match === '护城河'));
  assert.equal(issuesFor(unclosed, 'G17').filter((i) => i.line === 4 || i.line === 6).length, 0);

  // N6: React uppercase <Style>/<Script>/<Link> stay JSX while HTML <SCRIPT>/<STYLE> stay raw-text:
  w.write('casing.tsx', [
    'const a = <Style><p>进行检查</p></Style>;',
    'const b = <Script><p>进行复核</p></Script>;',
    'const c = <Link href="/x">进行提交</Link>;',
  ].join('\n') + '\n');
  const casingTsx = report(w.run(['--json', 'casing.tsx']));
  assert.equal(issuesFor(casingTsx, 'G4').length, 3);
  w.write('upper.html', '<SCRIPT>const x = "底子";</SCRIPT><STYLE>.a{content:"护城河"}</STYLE><p>进行检查</p>\n');
  const upperHtml = report(w.run(['--json', 'upper.html']));
  assert.deepEqual(issuesFor(upperHtml, 'G23').map((i) => i.match), ['底子', '护城河']);
  assert.deepEqual(issuesFor(upperHtml, 'G4').map((i) => i.match), ['进行']);

  // N7: topicHeading strips inline HTML anchors before stripping Chinese/numeric section numbering:
  const anchorNum = report(w.run(['--json', '--profile', 'for-document'], '## <a id="x"></a>一、优化方案\n'));
  assert.ok(issuesFor(anchorNum, 'G5').some((i) => i.match === '优化'));
  const anchorObj = report(w.run(['--json', '--profile', 'for-document'], '## <a id="x"></a>一、构建速度优化方案\n'));
  assert.equal(anchorObj.files[0].extraction.segments, 1);
  assert.deepEqual(issuesFor(anchorObj, 'G5').filter((i) => i.match === '优化'), []);

  // N8: Digit-prefixed feet/arcminute single quote does not mask T009 ellipsis:
  const feet = report(w.run(['--json'], "长度 10' 正在加载... 宽 20'\n"));
  assert.equal(issuesFor(feet, 'G17').filter((i) => i.match === '...').length, 1);
});

test('TSX generic function/class declarations, long arrow return types and chapter/parenthesized headings work cleanly (R2-2, R2-3)', (t) => {
  const w = workspace(t);
  const pad = 'a'.repeat(260);
  const cases = [
    ['fn-default.tsx', 'export default function <T>(props: { item: T }) {\n  return <div>进行检查</div>;\n}\nconst after = "底子";\n', ['底子'], 1],
    ['fn-expr.tsx', 'const fn = function <T>(x: T) {\n  return "底子";\n};\nconst after = "护城河";\n', ['底子', '护城河'], 0],
    ['fn-async-long.tsx', `export default async function <T>(x: T): Promise<T> {\n  const a = "底子";\n  const pad = "${pad}";\n  return x;\n}\nconst after = "护城河";\n`, ['底子', '护城河'], 0],
    ['fn-async-asi.tsx', 'export default async function <T>(x: T): Promise<T> {\n  const a = "底子"\n  return x\n}\nconst after = "护城河"\n', ['底子', '护城河'], 0],
    ['fn-gen.tsx', 'const gen = function* <T>(x: T) {\n  yield "底子";\n};\nconst after = "护城河";\n', ['底子', '护城河'], 0],
    ['cls-gen.tsx', 'const Box = class <T> {\n  label = "底子";\n};\nconst after = "护城河";\n', ['底子', '护城河'], 0],
    ['arrow-long.tsx', `const longArrow = <T>(a: string, b: Record<string, { ${'k'.repeat(40)}: number; ${'m'.repeat(40)}: string; ${'n'.repeat(40)}: boolean; ${'p'.repeat(40)}: T }>): Promise<{ ${'r'.repeat(40)}: T; ${'s'.repeat(40)}: string; ${'t'.repeat(40)}: number; ${'u'.repeat(40)}: boolean }> => Promise.resolve({} as any);\nconst after = "底子";\n`, ['底子'], 0],
  ];
  for (const [name, code, expG23, expG4] of cases) {
    w.write(name, code);
    const r = report(w.run(['--json', name]));
    assert.deepEqual(issuesFor(r, 'G23').map((i) => i.match), expG23, name);
    assert.equal(issuesFor(r, 'G4').length, expG4, name);
    assert.equal(issuesFor(r, 'G17').length, 0, name);
  }

  // R2-3 / R3-3: topicHeading strips parenthesized Chinese numbering & chapter/part prefixes (including 部分):
  for (const text of [
    '## <a id="x"></a>（一）优化方案\n',
    '## 第一章 优化方案\n',
    '## 第 2 节 优化方案\n',
    '## 第一部分 优化方案\n',
    '## 第 2 部分 优化方案\n',
    '## <a id="x"></a>第一部分 优化方案\n',
  ]) {
    const r = report(w.run(['--json', '--profile', 'for-document'], text));
    assert.ok(issuesFor(r, 'G5').some((i) => i.match === '优化'), text);
  }
  for (const text of [
    '## <a id="x"></a>（一）构建速度优化方案\n',
    '## 第一章 构建速度优化方案\n',
    '## 第一部分 构建速度优化方案\n',
    '## 第三方接入优化方案\n',
  ]) {
    const r = report(w.run(['--json', '--profile', 'for-document'], text));
    assert.equal(r.files[0].extraction.segments, 1, text);
    assert.deepEqual(issuesFor(r, 'G5').filter((i) => i.match === '优化'), [], text);
  }

  // R3-2: Long (>=39 chars) JSX/HTML/Vue tag names close symmetrically, and spaced generic fn/class declarations stay code:
  w.write('long-tag.tsx', [
    'const ui = <Settings.Notifications.DeliveryPreferences>进行检查</Settings.Notifications.DeliveryPreferences>;',
    'function foo <T>(x: T) { return "护城河"; }',
    'class Box <T> { label = "打法"; }',
    'const after = "底子";',
  ].join('\n') + '\n');
  const longTag = report(w.run(['--json', 'long-tag.tsx']));
  assert.deepEqual(issuesFor(longTag, 'G4').map((i) => i.match), ['进行']);
  assert.deepEqual(issuesFor(longTag, 'G23').map((i) => i.match), ['护城河', '打法', '底子']);
  assert.equal(issuesFor(longTag, 'G17').length, 0);
});

test('asciiQuotePairs O(M) suffix-DP handles 100 KB odd-quote inch lines under 50 ms with exact legacy parity', () => {
  const afterDigit = (line, i) => {
    const code = line.charCodeAt(i - 1);
    return code >= 48 && code <= 57;
  };
  const letterOrDigit = /[\p{L}\p{N}]/u;
  const inchLike = (line, i) => afterDigit(line, i) && !letterOrDigit.test(line[i + 1] ?? '');
  const legacyPairLine = (line, marks, skip) => {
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
  };
  const legacyAsciiQuotePairs = (line) => {
    const marks = [];
    for (let pos = line.indexOf('"'); pos !== -1; pos = line.indexOf('"', pos + 1)) marks.push(pos);
    const score = (pairs, skip) => (marks.length - (skip >= 0 ? 1 : 0) - 2 * pairs.length) * 2
      + (pairs.some(([a, b]) => a < skip && skip < b) ? 1 : 0);
    let best = legacyPairLine(line, marks, -1);
    if (marks.length % 2) {
      let bestScore = score(best, -1);
      for (const skip of marks) {
        if (!afterDigit(line, skip)) continue;
        const pairs = legacyPairLine(line, marks, skip);
        const s = score(pairs, skip);
        if (s < bestScore) {
          best = pairs;
          bestScore = s;
          if (bestScore === 0) break;
        }
      }
    }
    return best.map(([a, b]) => ({ index: a, text: line.slice(a, b + 1) }));
  };

  // Exhaustive parity over all 4^5 = 1024 odd-length quote-pattern combinations + tricky edges:
  const atoms = ['a"b', '2" ', '2"a', ' " '];
  for (let mask = 0; mask < 1024; mask += 1) {
    let m = mask;
    let line = '';
    for (let k = 0; k < 5; k += 1) {
      line += atoms[m & 3];
      m >>= 2;
    }
    assert.deepEqual(asciiQuotePairs(line), legacyAsciiQuotePairs(line), line);
  }
  for (const edge of [
    '屏幕 12" 支持 "保存" 功能。',
    '客户说 "买 12" 屏幕多少钱"。',
    '4-14"下一步"已确认。',
    '12" 15" 18" "版本 2" "保存"',
    '"开始" 2"a 3"b 4"c',
  ]) {
    assert.deepEqual(asciiQuotePairs(edge), legacyAsciiQuotePairs(edge), edge);
  }

  // 100 KB odd-quote inch-mark line & worst-case odd-quote line must complete well under 50 ms:
  const bigInchLine = '12" '.repeat(24999) + '支持 "保存" 功能。';
  assert.ok(Buffer.byteLength(bigInchLine) >= 100000);
  const t0 = performance.now();
  const pairs = asciiQuotePairs(bigInchLine);
  const elapsedInch = performance.now() - t0;
  assert.ok(elapsedInch < 50, `expected < 50 ms, got ${elapsedInch.toFixed(2)} ms`);
  assert.deepEqual(pairs.map((p) => p.text), ['"保存"']);

  const bigWorstOdd = '2"a '.repeat(25000) + '2"';
  assert.ok(Buffer.byteLength(bigWorstOdd) >= 100000);
  const t1 = performance.now();
  const worstPairs = asciiQuotePairs(bigWorstOdd);
  const elapsedWorst = performance.now() - t1;
  assert.ok(elapsedWorst < 50, `expected < 50 ms, got ${elapsedWorst.toFixed(2)} ms`);
  assert.equal(worstPairs.length, 12500);
});

test('JS/MJS/CJS JSX extraction is restored while plain.js comparisons stay safe and .ts disables JSX', (t) => {
  assert.equal(isJsxFile('Card.js'), true);
  assert.equal(isJsxFile('Widget.mjs'), true);
  assert.equal(isJsxFile('Modal.cjs'), true);
  assert.equal(isJsxFile('types.ts'), false);

  const w = workspace(t);
  w.write('Card.js', 'export function Card() {\n  return <section><h2>进行检查</h2><p>点击"保存"</p></section>;\n}\n');
  const card = report(w.run(['--json', 'Card.js']));
  assert.deepEqual(issuesFor(card, 'G4').map((i) => [i.line, i.col]), [[2, 23]]);
  assert.deepEqual(issuesFor(card, 'G17').map((i) => i.match), ['"保存"']);

  w.write('Widget.mjs', 'export const W = () => <p>赋能团队</p>;\n');
  const mjs = report(w.run(['--json', 'Widget.mjs']));
  assert.deepEqual(issuesFor(mjs, 'G6').map((i) => i.match), ['赋能']);

  w.write('Modal.cjs', 'module.exports = () => <p>进行复核</p>;\n');
  const cjs = report(w.run(['--json', 'Modal.cjs']));
  assert.deepEqual(issuesFor(cjs, 'G4').map((i) => i.match), ['进行']);

  w.write('plain.js', [
    'if (a < b && c > d) { const s = "进行检查"; }',
    'if (a <b && c > d) { const t = "赋能团队"; }',
    'const ratio = (a + b) / 2 + "底子" + (c + d) / 3;',
  ].join('\n') + '\n');
  const plain = report(w.run(['--json', 'plain.js']));
  assert.deepEqual(issuesFor(plain, 'G4').map((i) => [i.line, i.col]), [[1, 34]]);
  assert.deepEqual(issuesFor(plain, 'G6').map((i) => [i.line, i.col]), [[2, 33]]);
  assert.deepEqual(issuesFor(plain, 'G23').map((i) => i.match), ['底子']);
  assert.equal(issuesFor(plain, 'G17').length, 0);
});

test('stc-disable-next-line masks only the disabled line in multi-line bare JSX and HTML child text', (t) => {
  const w = workspace(t);
  const htmlDoc = [
    '<div>',
    '  <!-- stc-disable-next-line -->',
    '  进行检查',
    '  赋能用户',
    '</div>',
  ].join('\n') + '\n';
  w.write('bare.html', htmlDoc);
  const htmlRes = report(w.run(['--json', 'bare.html']));
  assert.deepEqual(issuesFor(htmlRes, 'G4'), []);
  assert.deepEqual(issuesFor(htmlRes, 'G6').map((i) => [i.line, i.col, i.match]), [[4, 3, '赋能']]);

  // Direct segment invariant: rawText and text keep identical UTF-16 length and mask the disabled line identically.
  const htmlSegs = segmentsFromCode(htmlDoc, { jsx: true, html: true });
  assert.equal(htmlSegs.length, 1);
  assert.equal(htmlSegs[0].rawText.length, htmlSegs[0].text.length);
  assert.equal(htmlSegs[0].rawText.includes('进行检查'), false);
  assert.equal(htmlSegs[0].rawText.includes('赋能用户'), true);

  w.write('bare-only.html', '<div>\n  <!-- stc-disable-next-line -->\n  进行检查\n</div>\n');
  const htmlOnly = report(w.run(['--json', 'bare-only.html']));
  assert.equal(htmlOnly.files[0].extraction.segments, 0);
  assert.deepEqual(issuesFor(htmlOnly, 'G4'), []);

  const jsxDoc = [
    'const view = (',
    '  <div>',
    '    {/* stc-disable-next-line */}',
    '    进行检查',
    '    赋能用户',
    '  </div>',
    ');',
  ].join('\r\n') + '\r\n';
  w.write('bare.jsx', jsxDoc);
  const jsxRes = report(w.run(['--json', 'bare.jsx']));
  assert.deepEqual(issuesFor(jsxRes, 'G4'), []);
  assert.deepEqual(issuesFor(jsxRes, 'G6').map((i) => [i.line, i.col, i.match]), [[5, 5, '赋能']]);
});

test('CommonMark §4.5 fence indentation enforces 0-3 space open/close bounds and list-aware indents', (t) => {
  const w = workspace(t);

  // 4-space indented ``` outside lists is indented code, NOT an opening fence:
  const indentedNoFence = report(w.run(['--json'], '正文说明。\n\n    ```\n下一行进行检查。\n'));
  assert.deepEqual(issuesFor(indentedNoFence, 'G4').map((i) => [i.line, i.col]), [[4, 4]]);

  // 4-space indented ``` inside a top-level fence MUST NOT close it:
  const fourSpaceClose = report(w.run(['--json'], [
    '```md',
    '    ```',
    '这里进行检查。',
    '```',
    '正文赋能用户。',
  ].join('\n') + '\n'));
  assert.deepEqual(issuesFor(fourSpaceClose, 'G4'), []);
  assert.deepEqual(issuesFor(fourSpaceClose, 'G6').map((i) => [i.line, i.col]), [[5, 3]]);

  // 3-space indented closing fence DOES close a top-level fence:
  const threeSpaceClose = report(w.run(['--json'], '```md\n   ```\n正文进行检查。\n'));
  assert.deepEqual(issuesFor(threeSpaceClose, 'G4').map((i) => i.line), [3]);

  // List-continuation and list-marker fences open & close cleanly, and >listContentIndent+3 does not close:
  const listFence = report(w.run(['--json'], [
    '10. 步骤一：',
    '    ```js',
    '        ```',
    '    进行检查。',
    '    ```',
    '正文赋能用户。',
  ].join('\n') + '\n'));
  assert.deepEqual(issuesFor(listFence, 'G4'), []);
  assert.deepEqual(issuesFor(listFence, 'G6').map((i) => i.line), [6]);

  const markerFence = report(w.run(['--json'], [
    '- ```js',
    '  进行检查。',
    '  ```',
    '正文赋能用户。',
  ].join('\n') + '\n'));
  assert.deepEqual(issuesFor(markerFence, 'G4'), []);
  assert.deepEqual(issuesFor(markerFence, 'G6').map((i) => i.line), [4]);
});

test('Markdown unified inline scanner, rawText contract, narrowed ✗ skip and =/| path lookbehind', (t) => {
  const w = workspace(t);

  // <!-- ` --> closes the HTML comment before backtick scanning so later prose is not swallowed:
  const commentTick = report(w.run(['--json'], '<!-- ` --> 正文 `进行检查` 和赋能用户。\n下一行进行复核。\n'));
  assert.deepEqual(issuesFor(commentTick, 'G4').map((i) => i.line), [2]);
  assert.deepEqual(issuesFor(commentTick, 'G6').map((i) => i.line), [1]);

  // Exact-length backtick spans (CommonMark §6.1): ``a`b`` and `a``b` never cross-pair:
  const exactTicks = report(w.run(['--json'], '说明 ``a`b`` 与 ``进行`赋能`` 及 `a``b` 后进行检查。\n'));
  assert.deepEqual(issuesFor(exactTicks, 'G4').map((i) => i.match), ['进行']);
  assert.deepEqual(issuesFor(exactTicks, 'G6'), []);

  // Frozen Segment Contract: rawText masks HTML comments but preserves inline code with identical UTF-16 length:
  const rawSegs = segmentsFromMarkdown('版本沿革：见 `CHANGELOG.md`。<!-- 注释 -->\n');
  assert.equal(rawSegs.length, 1);
  assert.equal(rawSegs[0].rawText.length, rawSegs[0].text.length);
  assert.equal(rawSegs[0].rawText.includes('`CHANGELOG.md`'), true);
  assert.equal(rawSegs[0].rawText.includes('注释'), false);
  assert.equal(rawSegs[0].text.includes('CHANGELOG.md'), false);

  // Narrowed ✗ skip: prose mentioning `✗` or inline ✗ is checked, while leading ✗ / list-✗ bad examples stay skipped:
  const crossProse = report(w.run(['--json'], [
    '不要在正文滥用 `✗` 符号，请进行检查。',
    '表格用 ✗ 标示反例，并赋能说明。',
    '✗ 进行检查。',
    '- ✗ 进行检查。',
    '1. ✗ 进行检查。',
  ].join('\n') + '\n'));
  assert.deepEqual(issuesFor(crossProse, 'G4').map((i) => i.line), [1]);
  assert.deepEqual(issuesFor(crossProse, 'G6').map((i) => i.line), [2]);

  // PATH_LITERAL_RE lookbehind includes '=' and '|':
  const eqPipePaths = report(w.run(['--json'], '参数 path=/进行检查 与 |字段|/进行检查|./赋能.md| 说明。\n'));
  assert.equal(eqPipePaths.files[0].extraction.segments, 1);
  assert.deepEqual(issuesFor(eqPipePaths, 'G4'), []);
  assert.deepEqual(issuesFor(eqPipePaths, 'G6'), []);
});

test('JS/TS/Vue <script> single-line regex literal scanner prevents comment/string/template corruption', (t) => {
  const w = workspace(t);
  w.write('AppRegex.vue', [
    '<script setup>',
    'const r1 = /[/*]/;',
    'const r2 = /`+/g;',
    'const r3 = /"进行"/;',
    'const ok = "底子";',
    '</script>',
    '<template>',
    '  <p>请进行检查</p>',
    '</template>',
  ].join('\n') + '\n');
  const vue = report(w.run(['--json', 'AppRegex.vue']));
  assert.deepEqual(issuesFor(vue, 'G23').map((i) => i.match), ['底子']);
  assert.deepEqual(issuesFor(vue, 'G4').map((i) => [i.line, i.col]), [[8, 7]]);
  assert.equal(issuesFor(vue, 'G17').length, 0);

  // Malformed unclosed '/' never swallows multiple lines; regex after comment, inside ${...}, and after if() all work:
  w.write('regex-edge.js', [
    '// 注释后的正则',
    '/`+/g.test(x);',
    'const bad = /unclosed',
    'const after = "进行检查";',
    'const tmpl = `结果：${s.replace(/`+/g, "")}赋能用户`;',
    'if (ok) /"进行"/.test(s);',
  ].join('\n') + '\n');
  const edge = report(w.run(['--json', 'regex-edge.js']));
  assert.deepEqual(issuesFor(edge, 'G4').map((i) => [i.line, i.col]), [[4, 16]]);
  assert.deepEqual(issuesFor(edge, 'G6').map((i) => i.line), [5]);
  assert.equal(issuesFor(edge, 'G17').length, 0);
});

test('UTF-8 BOM strips cleanly to col-1 in Markdown and code, and Setext headings set markdownHeading', (t) => {
  const w = workspace(t);

  // UTF-8 BOM col-1 alignment in Markdown & code:
  const mdBomSegs = segmentsFromMarkdown('\ufeff进行检查。\n');
  assert.equal(mdBomSegs.length, 1);
  assert.equal(mdBomSegs[0].line, 1);
  assert.equal(mdBomSegs[0].col, 1);
  assert.equal(mdBomSegs[0].text, '进行检查。');
  assert.equal(mdBomSegs[0].rawText, '进行检查。');
  const mdBom = report(w.run(['--json'], '\ufeff进行检查。\n'));
  assert.deepEqual(issuesFor(mdBom, 'G4').map((i) => [i.line, i.col]), [[1, 1]]);

  w.write('bom.js', '\ufeffconst s = "进行检查";\n');
  const jsBom = report(w.run(['--json', 'bom.js']));
  assert.deepEqual(issuesFor(jsBom, 'G4').map((i) => [i.line, i.col]), [[1, 12]]);

  w.write('bom.html', '\ufeff<p>进行检查</p>\n');
  const htmlBom = report(w.run(['--json', 'bom.html']));
  assert.deepEqual(issuesFor(htmlBom, 'G4').map((i) => [i.line, i.col]), [[1, 4]]);

  // Setext heading underlines set markdownHeading=true alongside headings, enabling topicHeading G5 exemption:
  const setextSegs = segmentsFromMarkdown('数据库性能优化评估\n=========\n');
  assert.equal(setextSegs.length, 1);
  assert.equal(setextSegs[0].markdownHeading, true);
  assert.deepEqual(setextSegs[0].headings, ['数据库性能优化评估']);
  assert.equal(setextSegs[0].rawText.length, setextSegs[0].text.length);

  for (const doc of ['数据库性能优化评估\n=========\n', '查询性能提升计划\n---------\n']) {
    const r = report(w.run(['--json', '--profile', 'for-document'], doc));
    assert.equal(r.files[0].extraction.segments, 1, doc);
    assert.deepEqual(issuesFor(r, 'G5').filter((i) => /^(?:优化|提升|改善)$/.test(i.match)), [], doc);
  }
  const claimSetext = report(w.run(['--json', '--profile', 'for-document'], '数据库性能已显著优化\n=========\n'));
  assert.ok(issuesFor(claimSetext, 'G5').some((i) => i.match === '优化'));
});
