import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { issueAdvice, buildJitHints } from '../check/src/advice.mjs';
import { loadDictionary, lintText } from '../check/src/core.mjs';
import { parseSimpleYamlList } from '../check/src/yaml.mjs';
import { workspace, report } from './helpers.mjs';

const yamlData = (name) => parseSimpleYamlList(
  readFileSync(new URL(`../../dictionary/${name}.yaml`, import.meta.url), 'utf8'),
  `dictionary/${name}.yaml`,
);

test('我们 is a dictionary candidate only in documents, not UI, chat or instructions', (t) => {
  const w = workspace(t);
  const entry = loadDictionary().avoid.find((item) => item.avoid === '我们');
  assert.deepEqual(entry.profiles, ['for-document']);
  for (const profile of ['for-document', 'for-web-dev', 'for-chat', 'for-instruction-writing']) {
    const r = report(w.run(['--json', '--profile', profile], '我们保存草稿。'));
    assert.equal(r.files[0].extraction.segments, 1);
    const findings = r.files[0].issues.filter((i) => i.lexicon?.avoid === '我们');
    assert.equal(findings.length, profile === 'for-document' ? 1 : 0, profile);
    if (profile === 'for-document') {
      assert.equal(findings[0].rule, 'D1');
      assert.equal(findings[0].level, 'warning');
    }
  }
});

test('avoid advice and examples preserve known facts and the original public-function scope', (t) => {
  const w = workspace(t);
  const entries = loadDictionary().avoid;
  const advice = [
    ['系统异常。', 'for-web-dev', '出错 / 异常（界面报错里）', '写清哪项操作失败；只补已有依据的原因、影响和恢复动作'],
    ['优化了页面性能。', 'for-document', '优化 / 提升 / 改善（不带对象和数字时）', '优先写已有依据的具体变化；只支持定性结论时保留定性，不编数字'],
  ];
  for (const [text, profile, avoid, use] of advice) {
    assert.equal(entries.find((e) => e.avoid === avoid).use, use);
    const r = report(w.run(['--json', '--profile', profile], text));
    const findings = r.files[0].issues.filter((i) => i.lexicon?.avoid === avoid);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].level, 'warning');
    assert.ok(findings[0].suggestion.includes(use), findings[0].suggestion);
  }
  assert.deepEqual(entries.find((e) => e.avoid === '出错 / 异常（界面报错里）').examples, [
    { before: '系统异常，请稍后再试。', after: '保存失败，原因尚未确定。' },
  ]);
  assert.deepEqual(entries.find((e) => e.avoid === '建议 / 最好 / 尽量').examples, [
    { before: '最好为每个公开函数写注释。', after: '宜为每个公开函数写注释。' },
  ]);
});

test('recommended meanings and examples keep recovery, data and timing conditions explicit', () => {
  const entries = loadDictionary().recommended;
  const expected = [
    ['删除', '去掉目标对象；是否可恢复由产品实际行为决定', '删除这份报告。', ['for-web-dev', 'for-document']],
    ['取消', '停止一个还没有完成的操作；中间结果是否保留须另行确认', '取消这次上传。', ['for-web-dev']],
    ['关闭', '让窗口、面板、弹窗或文件不再显示；数据处理与后台状态须另行说明', '关闭“设置”窗口。', ['for-web-dev']],
    ['停用', '让一项功能或一个账号暂停生效；数据保留和重新启用条件以产品规则为准', '停用这个账号。', ['for-web-dev']],
    ['失败', '操作未达到预期结果；不表示没有部分完成或副作用', '保存失败，原因尚未确定。', ['for-web-dev']],
  ];
  for (const [word, meaning, example, profiles] of expected) {
    const entry = entries.find((e) => e.word === word);
    assert.ok(entry, word);
    assert.equal(entry.meaning, meaning, word);
    assert.equal(entry.example, example, word);
    assert.deepEqual(entry.profiles, profiles, word);
  }
  const examples = [
    ['提交', '提交这份申请。'], ['发布', '发布这篇文章。'], ['同步', '同步手机和电脑上的笔记。'],
    ['警告', '确认不可恢复时写“警告：删除后，数据不能恢复。”'],
    ['注意', '已确认文件上限为 20 MB 时写“注意：文件超过 20 MB 时上传会失败。”'],
    ['说明', '产品支持该快捷键时写“说明：按住 Shift 可以多选。”'],
  ];
  for (const [word, example] of examples) assert.equal(entries.find((e) => e.word === word).example, example, word);
  assert.deepEqual(entries.find((e) => e.word === '取消').not_same_as, {
    撤销: '把已经完成的操作恢复到操作前', 关闭: '让窗口或面板不再显示，不代表取消后台操作',
  });
});

test('loadDictionary loads YAML directly with enumerable memoized lazy recommended getter', () => {
  const dict = loadDictionary();
  const desc = Object.getOwnPropertyDescriptor(dict, 'recommended');
  assert.ok(desc && typeof desc.get === 'function');
  assert.equal(desc.enumerable, true);
  assert.equal(desc.configurable, true);
  assert.deepEqual(Object.keys(dict), ['avoid', 'register', 'recommended']);
  assert.equal(dict.avoid.length, 51);
  assert.equal(dict.register.length, 10);
  const first = dict.recommended;
  const second = dict.recommended;
  assert.equal(first.length, 29);
  assert.strictEqual(first, second, 'recommended getter must memoize after first access');
  const serialized = JSON.parse(JSON.stringify(dict));
  assert.equal(serialized.recommended.length, 29);
});

test('YAML parser validates all 4 dictionaries, self-consistency of 51 avoid + 10 register entries, and fails fast', () => {
  const expectedCounts = { avoid: 51, recommended: 29, register: 10, 'terms.example': 3 };
  for (const [name, count] of Object.entries(expectedCounts)) {
    const parsed = yamlData(name);
    assert.equal(parsed.length, count, `${name}.yaml count`);
  }

  const dict = loadDictionary();

  // Verify every avoid.yaml entry has required fields and before/after self-consistency.
  for (const entry of dict.avoid) {
    for (const field of ['avoid', 'type', 'why', 'use']) {
      assert.ok(typeof entry[field] === 'string' && entry[field].trim(), `${entry.avoid} 缺少 ${field}`);
    }
    assert.ok(Array.isArray(entry.examples) && entry.examples.length > 0, `${entry.avoid} 缺少例句`);
    const profile = entry.profiles?.[0] ?? 'for-document';
    for (const ex of entry.examples) {
      assert.ok(ex.before && ex.after, `${entry.avoid} 例句不完整`);
      const beforeRes = lintText(ex.before, { profile, dictionary: dict });
      assert.ok(beforeRes.issues.some((i) => i.lexicon?.avoid === entry.avoid), `${entry.avoid} before 未命中：${ex.before}`);
      const afterRes = lintText(ex.after, { profile, dictionary: dict });
      assert.equal(afterRes.issues.filter((i) => i.lexicon).length, 0, `${entry.avoid} after 命中词表：${ex.after}`);
    }
  }

  // Verify register.yaml fields, types, exceptions and uniqueness.
  const seenRegister = new Set();
  for (const entry of dict.register) {
    for (const field of ['word', 'type', 'why', 'use']) {
      assert.ok(typeof entry[field] === 'string' && entry[field].trim(), `${entry.word} 缺少 ${field}`);
    }
    assert.ok(['口语', '俚语', '比喻'].includes(entry.type), `${entry.word} 类别无效：${entry.type}`);
    assert.ok(Array.isArray(entry.examples) && entry.examples.length > 0, `${entry.word} 缺少例句`);
    for (const ex of entry.examples) {
      assert.ok(ex.before && ex.after, `${entry.word} 例句不完整`);
    }
    for (const longer of entry.except ?? []) {
      assert.ok(longer.includes(entry.word), `${entry.word} 的例外“${longer}”不含该词`);
    }
    assert.ok(!seenRegister.has(entry.word), `语体词表重复词条：${entry.word}`);
    seenRegister.add(entry.word);
  }

  // Verify recommended.yaml uniqueness and not_same_as integrity.
  const recWords = new Set(dict.recommended.map((e) => e.word));
  assert.equal(recWords.size, 29);
  for (const entry of dict.recommended) {
    for (const k of Object.keys(entry.not_same_as ?? {})) {
      assert.ok(recWords.has(k), `recommended ${entry.word} 引用了不存在的近义词：${k}`);
    }
  }

  // Verify BOM + CRLF support and strict fail-fast errors with file:line.
  assert.deepStrictEqual(
    parseSimpleYamlList('\ufeff# comment\r\n- word: 测试\r\n  except: []\r\n', 'bom.yaml'),
    [{ word: '测试', except: [] }],
  );
  assert.throws(() => parseSimpleYamlList('- word: x\n  examples:\n    - before: 只有前例\n', 'bad.yaml'), /bad\.yaml:3/);
  assert.throws(() => parseSimpleYamlList('- word: x\n  examples:\n    - before: a\n    - before: b\n      after: c\n', 'bad2.yaml'), /bad2\.yaml:3/);
  assert.throws(() => parseSimpleYamlList('- word: x\n  unknown_block:\n', 'bad3.yaml'), /bad3\.yaml:2/);
  assert.throws(() => parseSimpleYamlList('- word: |\n  multiline\n', 'bad4.yaml'), /bad4\.yaml:1/);
  for (const header of ['|-', '|+', '>-', '>+', '|2', '>2', '|-2', '|+2', '|2-', '>2+']) {
    assert.throws(() => parseSimpleYamlList(`- word: ${header}\n  multiline\n`, 'scalar.yaml'), /scalar\.yaml:1.*不支持多行标量/, header);
    assert.throws(() => parseSimpleYamlList(`- word: 测试\n  why: ${header}\n`, 'scalar2.yaml'), /scalar2\.yaml:2.*不支持多行标量/, header);
    assert.throws(() => parseSimpleYamlList(`- word: 测试\n  examples:\n    - before: ${header}\n      after: 正常\n`, 'scalar3.yaml'), /scalar3\.yaml:3.*不支持多行标量/, header);
    assert.throws(() => parseSimpleYamlList(`- word: 测试\n  examples:\n    - before: 正常\n      after: ${header}\n`, 'scalar4.yaml'), /scalar4\.yaml:4.*不支持多行标量/, header);
    assert.throws(() => parseSimpleYamlList(`- word: 测试\n  not_same_as:\n    近义: ${header}\n`, 'scalar5.yaml'), /scalar5\.yaml:3.*不支持多行标量/, header);
  }
  assert.throws(() => parseSimpleYamlList('- word: 测试\n  examples:\n    - before: |\n      after: >\n', 'scalar6.yaml'), /scalar6\.yaml:3.*不支持多行标量/);
  assert.throws(() => parseSimpleYamlList('- word: 测试\n  examples:\n    - before: 正常\n      after: >\n', 'scalar7.yaml'), /scalar7\.yaml:4.*不支持多行标量/);
  assert.throws(() => parseSimpleYamlList('- word: 测试\n  not_same_as:\n    近义: |\n', 'scalar8.yaml'), /scalar8\.yaml:3.*不支持多行标量/);
  assert.throws(() => parseSimpleYamlList('- word: x\n  profiles: [a, b\n', 'bad5.yaml'), /bad5\.yaml:2/);
  assert.throws(() => parseSimpleYamlList('  orphan: value\n', 'bad6.yaml'), /bad6\.yaml:1/);
});

test('avoid.yaml 大家 example avoids metaphor and uses the updated customer wording', () => {
  const entry = loadDictionary().avoid.find((item) => item.avoid === '大家');
  assert.deepEqual(entry.examples, [
    { before: '大家争的是同一批客户。', after: '各品牌争的是同一批客户。' },
  ]);
});

test('loadDictionary deep-freezes avoid, register and lazy recommended while keeping default lintText lazy', () => {
  const dict = loadDictionary();
  assert.equal(Object.isFrozen(dict.avoid), true);
  assert.equal(Object.isFrozen(dict.avoid[0]), true);
  assert.equal(Object.isFrozen(dict.avoid[0].examples), true);
  assert.equal(Object.isFrozen(dict.avoid[0].examples[0]), true);
  assert.equal(Object.isFrozen(dict.avoid[0].profiles), true);
  assert.equal(Object.isFrozen(dict.register), true);
  assert.equal(Object.isFrozen(dict.register[0]), true);
  assert.equal(Object.isFrozen(dict.register.find((e) => e.except).except), true);
  assert.throws(() => { dict.avoid.push({}); }, TypeError);
  assert.throws(() => { dict.register[0].word = 'x'; }, TypeError);

  const rec = dict.recommended;
  assert.equal(Object.isFrozen(rec), true);
  assert.equal(Object.isFrozen(rec[0]), true);
  assert.equal(Object.isFrozen(rec[0].not_same_as), true);
  assert.throws(() => { rec[0].word = 'x'; }, TypeError);

  let recommendedReads = 0;
  const spyDict = { avoid: dict.avoid, register: dict.register };
  Object.defineProperty(spyDict, 'recommended', {
    enumerable: true,
    configurable: true,
    get() {
      recommendedReads += 1;
      return dict.recommended;
    },
  });
  const plain = lintText('删除这份报告。', { profile: 'for-web-dev', dictionary: spyDict });
  assert.equal(recommendedReads, 0);
  assert.equal('jit' in plain, false);
  const withJit = lintText('删除这份报告。', { profile: 'for-web-dev', dictionary: spyDict, jit: true });
  assert.equal(recommendedReads, 1);
  assert.deepEqual(withJit.jit.recommended.map((item) => item.word), ['删除']);
});

test('issueAdvice unifies style-aware avoid guidance and buildJitHints deduplicates and filters cleanly', () => {
  const dict = loadDictionary();
  const g4Entry = dict.avoid.find((e) => e.avoid === '进行 + 动作名词');
  const g5Entry = dict.avoid.find((e) => e.avoid === '显著');
  const regEntry = dict.register.find((e) => e.word === '买');

  const g4Relax = issueAdvice('G4', 'm', g4Entry, '进行');
  assert.equal(g4Relax.title, '用词或主体需结合语境确认');
  assert.match(g4Relax.reason, /^语境提示：/);
  assert.equal(g4Relax.suggestion, '确属虚动词结构时，直接写动词并保留对象和主体。');

  const g5Tech = issueAdvice('G5', 'm', g5Entry, '显著', { style: 'tech-doc' });
  assert.equal(g5Tech.title, '技术语境中的用词待确认');
  assert.match(g5Tech.reason, /^技术语境提示：/);
  assert.equal(g5Tech.suggestion, `核对语境后，可参考：${g5Entry.use}。`);

  const g23 = issueAdvice('G23', 'm', regEntry, '买');
  assert.equal(g23.title, '可能是口语、俚语或比喻说法');
  assert.equal(g23.reason, regEntry.why);
  assert.match(g23.suggestion, new RegExp(`^${regEntry.use}。`));

  for (const [rule, expectedTitle] of [
    ['G12', '句子长度建议'], ['G19', '中文与英文或数字之间缺少空格'],
    ['G20', '这句话可能不服务当前读者'], ['C3', '回复语气过强'],
    ['D1', '文档主语待确认'], ['W1', '界面指代待确认'],
    ['W2', '用户称呼不一致'], ['I2', '可能混用要求和推荐'],
  ]) {
    const res = issueAdvice(rule, '原始消息', undefined, 'x');
    assert.equal(res.title, expectedTitle, rule);
    assert.equal(res.reason, '原始消息', rule);
  }
  assert.deepEqual(issueAdvice('UNKNOWN', '自定义消息'), {
    title: '写法需要调整',
    reason: '自定义消息',
    suggestion: '自定义消息',
  });

  const hints = buildJitHints(
    [
      { text: '删除前先取消，“保存”保持原样，再次删除并失败。' },
      { text: '全部一起买，先补底子，再买一次。' },
    ],
    [
      { rule: 'G4', match: '进行', lexicon: { avoid: '进行 + 动作名词', type: '虚动词' } },
      { rule: 'G4', match: '进行', lexicon: { avoid: '进行 + 动作名词', type: '虚动词' } },
      { rule: 'G23', match: '买', lexicon: { word: '买', type: '口语' } },
      { rule: 'G23', match: '底子', lexicon: { word: '底子', type: '比喻' } },
      { rule: 'G23', match: '买', lexicon: { word: '买', type: '口语' } },
    ],
    'for-web-dev',
    dict,
  );
  assert.deepEqual(hints.avoid, [{
    avoid: '进行 + 动作名词', type: '虚动词', rule: 'G4', why: g4Entry.why, use: g4Entry.use, count: 2,
  }]);
  assert.equal(hints.register.length, 2);
  assert.equal(hints.register[0].word, '买');
  assert.equal(hints.register[0].count, 2);
  assert.ok(Array.isArray(hints.register[0].except) && hints.register[0].except.includes('购买'));
  assert.equal(hints.register[1].word, '底子');
  assert.equal('except' in hints.register[1], false);
  assert.deepEqual(hints.recommended.map((item) => item.word), ['删除', '取消', '失败']);
  assert.ok(hints.recommended[1].not_same_as.撤销);
  assert.equal('not_same_as' in hints.recommended[2], false);

  const docHints = buildJitHints([{ text: '删除前先取消。' }], [], 'for-document', dict);
  assert.deepEqual(docHints.recommended.map((item) => item.word), ['删除']);
  const chatHints = buildJitHints([{ text: '删除前先取消。' }], [], 'for-chat', dict);
  assert.deepEqual(chatHints.recommended, []);
});

test('yaml.mjs accepts trailing spaces on block headers and rejects empty scalars, duplicate keys and ASCII quote-wrapped scalars', () => {
  const withTrailing = parseSimpleYamlList(
    '- word: 删除\n  examples:   \n    - before: 用 "旧" 写法\n      after: 用“新”写法\n  not_same_as:\t \n    移除: 从组里拿出来\n',
    'trail.yaml',
  );
  assert.deepEqual(withTrailing, [{
    word: '删除',
    examples: [{ before: '用 "旧" 写法', after: '用“新”写法' }],
    not_same_as: { 移除: '从组里拿出来' },
  }]);

  // Empty / whitespace-only scalars:
  for (const [src, pattern] of [
    ['- word:   \n', /e1\.yaml:1/],
    ['- word: 测试\n  why:   \n', /e2\.yaml:2/],
    ['- word: 测试\n  examples:\n    - before:   \n      after: 正常\n', /e3\.yaml:3/],
    ['- word: 测试\n  examples:\n    - before: 正常\n      after:  \t\n', /e4\.yaml:4/],
    ['- word: 测试\n  not_same_as:\n    近义:   \n', /e5\.yaml:3/],
  ]) {
    const file = pattern.source.slice(0, pattern.source.indexOf(':')).replace('\\.', '.');
    assert.throws(() => parseSimpleYamlList(src, file), pattern, src);
  }

  // Duplicate keys within an item or within not_same_as:
  assert.throws(() => parseSimpleYamlList('- word: 甲\n  word: 乙\n', 'dup1.yaml'), /dup1\.yaml:2.*重复/);
  assert.throws(() => parseSimpleYamlList('- word: 甲\n  why: 一\n  why: 二\n', 'dup2.yaml'), /dup2\.yaml:3.*重复/);
  assert.throws(() => parseSimpleYamlList('- word: 甲\n  examples:\n    - before: a\n      after: b\n  examples:\n', 'dup3.yaml'), /dup3\.yaml:5.*重复/);
  assert.throws(() => parseSimpleYamlList('- word: 甲\n  not_same_as:\n    移除: 一\n    移除: 二\n', 'dup4.yaml'), /dup4\.yaml:4.*重复/);

  // ASCII quote-wrapped scalars ("..." / '...'):
  for (const [src, file, line] of [
    ['- word: "删除"\n', 'q1.yaml', 1],
    ["- word: '删除'\n", 'q2.yaml', 1],
    ['- word: 删除\n  why: "原因"\n', 'q3.yaml', 2],
    ["- word: 删除\n  why: '原因'\n", 'q4.yaml', 2],
    ['- word: 删除\n  examples:\n    - before: "前"\n      after: 后\n', 'q5.yaml', 3],
    ["- word: 删除\n  examples:\n    - before: 前\n      after: '后'\n", 'q6.yaml', 4],
    ['- word: 删除\n  not_same_as:\n    移除: "区别"\n', 'q7.yaml', 3],
    ['- word: 删除\n  profiles: ["for-document"]\n', 'q8.yaml', 2],
    ["- word: 删除\n  except: ['钱包']\n", 'q9.yaml', 2],
  ]) {
    assert.throws(() => parseSimpleYamlList(src, file), new RegExp(`${file.replace('.', '\\.')}:${line}.*引号`), src);
  }
});
