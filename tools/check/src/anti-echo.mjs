import { createHash } from 'node:crypto';

// W9 sorts UI explanatory sentences into three tiers: keep on screen, move to tooltip/hint, or delete.
// These patterns mark review candidates for the latter two tiers; final judgment depends on screen context.
const HAN = '\\u4e00-\\u9fff';
const CLAUSE = '[^。！？；;\\n|]';
const TO_COMMA = '[^。！？；;，,\\n|]';
// Match verb 点 while excluding nouns (点击率/要点/节点), verbs (点评/点赞), and clock times (3点 / 3 点).
const TAP = `(?:点击(?![率量数次])|点按|点选|单击|双击|轻点|(?:(?<![${HAN}0-9０-９]|[0-9０-９][ \\t]+)|(?<=[请可再先接需也就并或能]|只要))点(?![击评数位赞阵名率量按选]))`;
const TAP_RESULT = '(?:可以|即可|就能|才能|能够|可(?=[查进打展收编修切跳了筛排下复看选管])|进去|进入|查看|打开|展开|收起|编辑|切换|跳转|了解|筛选|排序|下载|复制|看到)';

const OPERATION_TIPS = [
  new RegExp(`${TAP}${CLAUSE}{0,24}?${TAP_RESULT}${TO_COMMA}{0,12}`, 'g'),
  new RegExp(`(?<!不)(?:可以|可|能|支持|允许)(?:拖动|拖拽|拖曳|拖放|滑动|滚动|翻页|悬停|长按|缩放)${TO_COMMA}{0,8}`, 'g'),
  new RegExp(`(?:左右|上下|向[上下左右])(?:滑动|滚动|拖动)${CLAUSE}{0,12}?(?:查看|浏览|切换|了解|更多)${TO_COMMA}{0,8}`, 'g'),
  new RegExp(`悬停(?!提示)${CLAUSE}{0,12}?(?:查看|显示|了解)${TO_COMMA}{0,8}`, 'g'),
];

const POSITION_WORDS = [
  /上面|下面|上方|下方|[左右]边(?![界距框缘栏])|[左右]侧|[左右][上下]角/g,
  new RegExp(`${TAP}(?:这里|此处)|在(?:这里|此处)(?:可以|即可|能|设置|查看|管理|编辑|选择|输入|填写|添加|上传|修改|找到|看到)|(?<=^|[，。；：、\\s（(])(?:这里|此处)(?:是|可以|即可|能)`, 'g'),
];

const INTERNAL_VOICE = [
  /(?:当前页面|当前页|该页面|此页面|本页面|本页|本区块|本模块|本卡片|此处|这里)(?:仅|只|主要)?(?:用于|展示|呈现|演示)[^。！？\n]{0,28}/g,
  /仅(?:用于|供|作|为)(?:展示|演示|示意|预览|占位)[^。！？\n]{0,20}/g,
  /[\u4e00-\u9fff]{0,8}(?:流程|布局|界面|交互|结构)(?:示意|演示)(?:图)?/g,
  new RegExp(`(?<![表提指显暗揭标宣告展演批请启昭])示意(?:图|稿|用|效果|数据)?(?![${HAN}])`, 'g'),
  /设计意图|制作说明/g,
];

const UI_ECHO = [
  [OPERATION_TIPS, '操作提示可能多余：按 W9，控件本身能表达的操作删掉，必要规则或无障碍前提再保留或收进提示'],
  [POSITION_WORDS, '指位置的话可能多余：按 W9，改写为具体对象，或删掉'],
  [INTERNAL_VOICE, '写给内部看的话可能留在界面上：按 W9 删掉，或改写为用户需要的对象、结果和操作'],
];

const PAREN_EXCLUSION = /（(?:不|没有?|并非|也没有?)[^）\n]{0,40}）|\((?:不|没有?|并非|也没有?)[^)\n]{0,40}\)/g;
const SELF_CERTIFY = /已(?:确认|确保)(?:不含|不包含|不涉及|没有|无)|已确认未(?:使用|采用|添加)/g;
const PRODUCTION_TRADEOFF = /(?:本页|本页面|页面|界面|正文|文案|配图|插画|动画|视频)[^。！？；;\n|]{0,40}?[，,]\s*(?:没有|未)(?:添加|加入|使用|采用|引入)[^。！？；;\n|]{1,32}/g;
const CHAT_RULE_REPORT = /(?:按|采用)\s*for[ -](?:web[ -]dev|chat|document|instruction[ -]writing)\s*(?:写|处理|审阅)/gi;

export const UI_ECHO_ADVICE = '按 W9 三档判断：每次都要看的留在界面上，解释对象或口径的收进提示，复述控件、位置或内部制作意图的话删掉；无障碍与安全前提按需保留。';
export const HISTORY_ADVICE = '按 G20 由上下文判断：若属现行规范或指令且读者照做时用不上，移至变更记录或提交说明；若本文件属复盘、ADR、变更记录或确需交代迁移背景，直接保留。';

// Narrow 15% deterministic tripwires for provenance/history leaked into active docs or instructions (85% stays in rules).
const HISTORY_POINTER_RE = /(?:详?见|参考|移至|另见|见下|参见)/;
const HISTORY_GENERAL_HINT = /(?:改动沿革|版本沿革|历史背景|拍板|敲定|定下|原方案|改为|改成|改由|换为|换成)/;
const HISTORY_INST_HINT = /(?:起因|事故经过)/;
const HISTORY_GENERAL_PATTERNS = [
  [/(?:^|[\s（(>*，,。；;])(?:改动沿革|版本沿革|历史背景)(?:\*\*|__)?(?:[：:]|是)[^\n]{0,28}/g, (text) => !HISTORY_POINTER_RE.test(text)],
  [/(?:评审会|复盘会|讨论会|例会|团队讨论|上次讨论|架构评审|安全评审|产品讨论|20\d{2}\s*[-/.年]\s*\d{1,2}(?:\s*[-/.月]\s*\d{1,2}\s*[日号]?)?)[^。！？；;\n|]{0,16}?(?:拍板|敲定|定下)/g, null],
  [/原方案[^。！？；;\n|]{0,32}?(?:后来|现已?|现在|已)?(?:改成|改为|改由|换成|换为)/g, null],
  [/(?:先前|此前|早先|最初|旧版|上一版|原先|以前(?!置))[^。！？；;\n|]{0,28}?(?:后来|现已|现在|现)(?:改成|改为|改由|换成|换为)/g, null],
];
const HISTORY_INST_PATTERN = /(?:^|[\s（(>*，,。；;])(?:起因|事故经过)(?:\*\*|__)?(?:[：:]|是)[^\n]{0,28}/g;
const HISTORY_MESSAGE = '疑似在正文交代拍板或旧方案沿革（极窄下限提示）';

const RECORD_NAME_RE = new RegExp([
  '(?:^|[-_. ])(?:decisions|decision[-_ ](?:log|records?)|change[-_ ]?logs?|backlogs?|work[-_ ]?logs?|postmortems?|upgrade|migrations?|adr)(?=[-_. ]|$)',
  '(?:^|[-_. ])(?:history|release[-_ ]?notes|minutes|retro|retrospective|journal|log)(?:[-_. ](?:v?\\d[\\d.]*|zh|en|cn))*\\.\\w+$',
  '(?:决策记录|决定记录|拍板记录|变更记录|变更日志|更新日志|修订记录|升级记录|迁移记录|迭代记录|版本记录|纪要|复盘|工作记录|日志)(?=[-_. （(]|$)',
].join('|'), 'i');
const RECORD_HEADING_RE = /(?:变更|更新|修订|改动|版本|决策|拍板|升级|迁移)(?:记录|日志|历史|沿革|说明)|changelog|release notes|revision history|migration/i;

export function isRecordFile(filePath) {
  const parts = String(filePath).split(/[\\/]/).filter((p) => p && p !== '.');
  const name = parts.pop() ?? '';
  if (/^(?:AGENTS|CLAUDE|SKILL|README)\b/i.test(name)) return false;
  return RECORD_NAME_RE.test(name) || parts.includes('daily_log') || /^(?:logs?|adrs?)$/i.test(parts.at(-1) ?? '');
}

export const isRecordHeading = (text) => RECORD_HEADING_RE.test(text);

// These patterns identify review candidates. Necessity depends on the reader and task.
export function antiEchoCandidates(text, profile, { record = false } = {}) {
  const found = [];
  const scan = (pattern, message, suggestion, kind) => {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(text))) {
      const start = m.index;
      const end = start + m[0].length;
      if (found.some((f) => start < f.index + f.match.length && end > f.index)) continue;
      found.push({ index: start, match: m[0], message, ...(suggestion ? { suggestion } : {}), ...(kind ? { kind } : {}) });
    }
  };
  scan(PAREN_EXCLUSION, '括号中的排除说明需要读者依据：删掉后会造成什么具体误解');
  scan(SELF_CERTIFY, '交付结尾的自证可能多余：核对读者是否要求这项检查结果');
  // Negation alone also reports missing configuration, failures and scope.
  // Require both a described surface and an excluded production action.
  scan(PRODUCTION_TRADEOFF, '制作取舍可能多余：结合整句判断读者是否需要这项使用边界');
  if (!record && (profile === 'for-document' || profile === 'for-instruction-writing')) {
    if (HISTORY_GENERAL_HINT.test(text)) {
      for (const [pattern, guard] of HISTORY_GENERAL_PATTERNS) {
        if (guard && !guard(text)) continue;
        scan(pattern, HISTORY_MESSAGE, HISTORY_ADVICE, 'history');
      }
    }
    if (profile === 'for-instruction-writing' && HISTORY_INST_HINT.test(text) && !HISTORY_POINTER_RE.test(text)) {
      scan(HISTORY_INST_PATTERN, HISTORY_MESSAGE, HISTORY_ADVICE, 'history');
    }
  }
  if (profile === 'for-web-dev') {
    for (const [patterns, message] of UI_ECHO) {
      for (const pattern of patterns) scan(pattern, message, UI_ECHO_ADVICE);
    }
  }
  if (profile === 'for-chat') {
    scan(CHAT_RULE_REPORT, '默认汇报所用规则可能多余：用户询问方法时再说明');
  }
  return found.sort((a, b) => a.index - b.index);
}

export function antiEchoFingerprint(path, issue, contentHash = '') {
  // Bind a decision to its source and complete excerpt, not a global phrase allowlist.
  // Preserve the 7-tuple layout (including issue.field ?? '') for hash parity.
  return createHash('sha256').update(JSON.stringify([
    String(path).replaceAll('\\', '/'), contentHash, issue.field ?? '', issue.line, issue.col,
    issue.context ?? issue.match, issue.match,
  ])).digest('hex');
}

export function parseReviewDecisions(document = { version: 1, decisions: [] }) {
  if (document instanceof Map) return document;
  if (document?.version !== 1 || !Array.isArray(document.decisions)) {
    throw new Error('Anti-Echo 复核文件必须包含 version: 1 和 decisions 数组。');
  }
  const decisions = new Map();
  for (const item of document.decisions) {
    if (typeof item?.id !== 'string' || !/^[a-f0-9]{64}$/.test(item.id) || item.decision !== 'keep' || typeof item.reason !== 'string' || !item.reason.trim()) {
      throw new Error('每条复核记录必须包含有效的 id、decision: keep 和具体 reason。');
    }
    if (decisions.has(item.id)) throw new Error(`复核编号重复：${item.id}`);
    decisions.set(item.id, item.reason.trim());
  }
  return decisions;
}

export function reviewAntiEcho(files, document = { version: 1, decisions: [] }) {
  const decisions = parseReviewDecisions(document);
  const pending = [];
  const accepted = [];
  for (const file of files) {
    for (const issue of file.issues) {
      if (issue.rule !== 'G20') continue;
      const id = antiEchoFingerprint(file.path, issue, file.contentHash);
      const finding = {
        id, path: file.path, line: issue.line, col: issue.col, match: issue.match, context: issue.context ?? issue.match,
        ...(issue.kind ? { kind: issue.kind } : {}),
      };
      if (decisions.has(id)) accepted.push({ ...finding, reason: decisions.get(id) });
      else pending.push(finding);
    }
  }
  return { pending, accepted };
}
