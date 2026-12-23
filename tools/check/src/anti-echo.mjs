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

const UI_ECHO_ADVICE = '按 W9 三档判断：每次都要看的留在界面上，解释对象或口径的收进提示，复述控件、位置或内部制作意图的话删掉；无障碍与安全前提按需保留。';
const HISTORY_ADVICE = '按 G20 由上下文判断：若属现行规范或指令且读者照做时用不上，移至变更记录或提交说明；若本文件属复盘、ADR、变更记录或确需交代迁移背景，直接保留。';

// Narrow 15% deterministic tripwires for provenance/history leaked into active docs or instructions (85% stays in rules).
const POINTER_OPEN = '(?:`+|["\'“‘「『<])?';
const POINTER_DOC_EXT = '(?:md|markdown|mdx|txt|rst|adoc|log|ya?ml|json|pdf|docx?|html?)';
const POINTER_CODE_EXT = '(?:mjs|cjs|ts|tsx|jsx|py|go|rs|sh|sql|toml|ini|cfg|conf)';
const POINTER_REF = [
  `${POINTER_OPEN}https?://[^\\s\`"'”’」』<>。！？；;，,）)]+`,
  `${POINTER_OPEN}\\.{1,2}/[^\\s\`"'”’」』<>。！？；;，,）)]+`,
  `${POINTER_OPEN}(?:[A-Za-z0-9_.-]+/[^\\s\`"'”’」』<>。！？；;，,）)]+|[A-Za-z0-9_.-]+)\\.${POINTER_DOC_EXT}(?![A-Za-z0-9_])`,
  `\`+[^\`\\s。！？；;，,]{1,80}(?:/[^\`\\s。！？；;，,]+\\.[A-Za-z][A-Za-z0-9]{0,5}|\\.(?:${POINTER_DOC_EXT}|${POINTER_CODE_EXT}))\`+`,
  `["'“‘「『][^"'”’」』\\s。！？；;，,]{1,80}\\.${POINTER_DOC_EXT}["'”’」』]`,
  `${POINTER_OPEN}(?:CHANGELOG|PR|Issues?|ADR[-_ ]?\\d+|RFC[-_ ]?\\d+)(?![A-Za-z])`,
  '\\[',
].join('|');
const HISTORY_POINTER_RE = new RegExp(
  `(?:详见|另见|参见|移至|已迁至|归档于|链接见|(?<![常未没不意可遇罕少难偏洞真独浅先听看相再会拜接显屡曾])见(?:下文|上文|下(?:[表图方节页。，,.；;]|$)|附录|附表|附图|第|文档|链接|说明|提交|变更|更新|决策|复盘|记录|日志|表|图|《|[ \\t]*(?:${POINTER_REF}))|参考(?:文档|链接|附录|提交|变更|记录|日志|《|[ \\t]*(?:${POINTER_REF})))`,
  'i',
);
const HISTORY_SENT_BOUND_RE = /[。！？；;\n|]/;
const HISTORY_CLAUSE_BOUND_RE = /[。！？；;，,（(\n|]/;
const HISTORY_DEADLINE_RE = /截止|截至|结束后[，,]?\s*(?:由|再|进行|可|方可|才)/;
const HISTORY_BEFORE_RE = /(?<=[A-Za-z0-9\u4e00-\u9fff])[ \t]*(?:之前|(?<![之当此以目])前)(?![端置台提景辈驱缀述文期线后导项页一]|半天|夕)/;
const HISTORY_SOP_BEFORE_RE = /(?:未经|须经|必须|需要|(?<![无不])须|(?<![必所供按])需(?![求要])|(?<![不对相响适回供答呼反])应(?![用对答急聘变])|(?<![主重必摘纲提需])要(?![点素求件闻])|通过|提交|建议|请|尚未|仍未|还未|未(?:经|在|于|能|曾|获|过|被|通过|拍板|敲定|定下)|没(?:有)?(?:拍板|敲定|定下)|不得|不可|不能|不要|禁止|严禁|切勿|是否|能否|计划|预计|准备|(?<![模比虚草])拟(?:于|在|由|将|拍板|敲定|定下)?|将(?:于|在|由|会|按|拍板|敲定|定下)|(?<![接等对看厚虐优款招期])待|每(?:次|天|日|周|月|季|年|轮|期)|下(?:次|周|月|季|轮|阶段))/;
const HISTORY_DECISION_PLAN_RE = /(?:里程碑|排期|目标|计划|节点)[：:]/;
const HISTORY_DECISION_SOP_SENT_RE = /(?:每(?:次|天|日|周|月|季|年|轮|期)|(?:周|月|季|年)度|双周|定期|常规|例行|结束后|负责(?!人)|有权|如需|如遇|遇到|里程碑)/;
const HISTORY_TIMELESS_YOU_RE = /由[^。！？；;，,\n]{0,12}$/;
const HISTORY_PAST_ANCHOR_RE = /20\d{2}|上次|当时|已(?:经)?(?:拍板|敲定|定下)$/;
const HISTORY_PAST_AFTER_RE = /^[了过]/;
const HISTORY_SOP_AFTER_RE = /^(?:(?:是否|能否|不得|不可|不能|禁止|严禁)|[^：:，,。！？；;\n]{0,12}?(?:后(?:再|才|方可|才可|才能|即可|就可以)|前(?:不得|不可|不能|禁止|严禁)|方可|才可|才能|即可|就可以|则))|[？?]\s*$/;
const HISTORY_CONDITIONAL_OPENER_RE = /(?:^|[，,；;（(\s])(?:如果|若|当(?![时前初年日])|一旦|凡|只要|除非)/;
const HISTORY_CHANGE_VERB_RE = /(?:改成|改为|改由|换成|换为)$/;
const HISTORY_CHANGE_PAST_RE = /20\d{2}|当时|当初|此前|先前|早先|最初|去年|上月|上周|上次|那次|后来|已经|已|曾/;
const HISTORY_CHANGE_DIRECTIVE_RE = /(?:请|建议|需要|必须|务必|不得|不可|不能|不要|禁止|严禁|切勿|(?<![不对相响适回供答呼反])应(?![用对答急聘变])|(?<![无不])须|(?<![必所供按])需(?![求要])|(?<![不无])可(?![能靠见用行])|(?<![不未没无])(?:支持|允许|自动)|是否|能否|如需|如遇|遇到)/;
const HISTORY_CHANGE_RUNTIME_RE = /(?<![不未没无])(?:自动|支持|允许)|按配置|动态/;
const HISTORY_CHANGE_IMPERATIVE_RE = /(?:请|建议|可以|(?<![不无])可(?![能靠见用行])|(?<![不对相响适回供答呼反])应(?![用对答急聘变])|(?<![无不])须|(?<![必所供按])需(?![求要])|需要|必须|不会|不再|无需|不必|不得|不可|不能|不要|禁止|尚未|仍未|还未|未|没(?:有)?)\s*(?:改成|改为|改由|换成|换为)$/;
const clauseBounds = (text, start, end, boundRe) => {
  let lo = start;
  while (lo > 0 && !boundRe.test(text[lo - 1])) lo -= 1;
  let hi = end;
  while (hi < text.length && !boundRe.test(text[hi])) hi += 1;
  return [lo, hi];
};
const notPointerClause = (text, m, rawText = text) => {
  const [lo, hi] = clauseBounds(text, m.index, m.index, HISTORY_SENT_BOUND_RE);
  return !HISTORY_POINTER_RE.test(rawText.slice(lo, hi)) && !HISTORY_POINTER_RE.test(text.slice(lo, hi));
};
const isPastDecisionMatch = (text, m) => {
  const start = m.index;
  const end = start + m[0].length;
  const [sentLo, sentHi] = clauseBounds(text, start, end, HISTORY_SENT_BOUND_RE);
  const [subLo] = clauseBounds(text, start, end, HISTORY_CLAUSE_BOUND_RE);
  const subBefore = text.slice(subLo, end);
  const sentBefore = text.slice(sentLo, end);
  const sentAfter = text.slice(end, sentHi);
  const isQuestion = text[sentHi] === '？' || text[sentHi] === '?' || /[？?]/.test(sentAfter);
  const hasPastAnchor = HISTORY_PAST_ANCHOR_RE.test(subBefore) || HISTORY_PAST_AFTER_RE.test(sentAfter);
  const timelessYou = HISTORY_TIMELESS_YOU_RE.test(subBefore) && !hasPastAnchor;
  return !isQuestion
    && !timelessYou
    && !HISTORY_BEFORE_RE.test(subBefore)
    && !HISTORY_DEADLINE_RE.test(sentBefore)
    && !HISTORY_DECISION_PLAN_RE.test(sentBefore)
    && !HISTORY_SOP_BEFORE_RE.test(hasPastAnchor ? subBefore : sentBefore)
    && (hasPastAnchor || (!HISTORY_BEFORE_RE.test(sentBefore) && !HISTORY_DECISION_SOP_SENT_RE.test(sentBefore)))
    && !HISTORY_CONDITIONAL_OPENER_RE.test(sentBefore)
    && !HISTORY_SOP_AFTER_RE.test(sentAfter);
};
const isPastChangeMatch = (text, m) => {
  const start = m.index;
  const end = start + m[0].length;
  const [sentLo, sentHi] = clauseBounds(text, start, end, HISTORY_SENT_BOUND_RE);
  const beforeMatch = text.slice(sentLo, start);
  const sentBefore = text.slice(sentLo, end);
  const sentAfter = text.slice(end, sentHi);
  const verbMatch = HISTORY_CHANGE_VERB_RE.exec(m[0]);
  const verbStart = verbMatch ? start + verbMatch.index : end;
  const [verbSubLo] = clauseBounds(text, verbStart, verbStart, HISTORY_CLAUSE_BOUND_RE);
  const verbClauseBefore = text.slice(Math.max(sentLo, verbSubLo), verbStart);
  const isQuestion = text[sentHi] === '？' || text[sentHi] === '?' || /[？?]/.test(sentAfter);
  const hasDirectiveLead = HISTORY_CHANGE_DIRECTIVE_RE.test(beforeMatch)
    || HISTORY_CHANGE_DIRECTIVE_RE.test(verbClauseBefore);
  const disposalTarget = /[将把]/.test(beforeMatch) ? beforeMatch : verbClauseBefore;
  const disposalMatch = /[将把]/.exec(disposalTarget);
  const beforeDisposal = disposalMatch ? disposalTarget.slice(0, disposalMatch.index) : '';
  const hasNonPastDisposal = Boolean(disposalMatch)
    && (!HISTORY_CHANGE_PAST_RE.test(beforeDisposal) || HISTORY_BEFORE_RE.test(disposalTarget));
  return !isQuestion
    && !hasDirectiveLead
    && !hasNonPastDisposal
    && !HISTORY_BEFORE_RE.test(verbClauseBefore)
    && !HISTORY_CONDITIONAL_OPENER_RE.test(sentBefore)
    && !HISTORY_CHANGE_RUNTIME_RE.test(verbClauseBefore)
    && !HISTORY_CHANGE_IMPERATIVE_RE.test(m[0]);
};
const HISTORY_GENERAL_HINT = /(?:改动沿革|版本沿革|历史背景|拍板|敲定|定下|原方案|改为|改成|改由|换为|换成)/;
const HISTORY_INST_HINT = /(?:起因|事故经过)/;
const HISTORY_GENERAL_PATTERNS = [
  [/(?<=^|[\s（(>*_，,。；;])(?:改动沿革|版本沿革|历史背景)(?:\*\*|__)?(?:[：:]|是)[^。！？；;\n]{0,28}[。！？]?/g, notPointerClause],
  [/(?:评审会|复盘会|讨论会|例会|团队讨论|上次讨论|架构评审|安全评审|产品讨论|20\d{2}\s*[-/.年]\s*\d{1,2}(?:\s*[-/.月]\s*\d{1,2}\s*[日号]?)?)[^。！？；;\n|]{0,16}?(?:拍板|敲定|(?<![确设指规锁认决拟判鉴标圈核商约议制固稳划界选绑限评既暂测断假预法额锚特恒肯否必一不未待原搞排初厘]|(?<!评)审)定下(?!(?:一步|一阶段|一轮|一版|一期|一代|一页|一项|周(?!期)|月(?!度)|半年|季度|旬|午|期(?!限)|版(?!本)|阶段|线(?![上索])|限(?![制额])|游|列(?!表)|次(?!数)|发(?![布版])|属|级|方(?![案向式方针])|辖|载|沉|调(?![用度研查])|放(?![行弃])|架(?!构)|钻|行(?![业为动]))))/g, isPastDecisionMatch],
  [/原方案[^。！？；;\n|]{0,32}?(?:后来|现已?|现在|已)?(?:改成|改为|改由|换成|换为)/g, isPastChangeMatch],
  [/(?:先前|此前|早先|最初|旧版|上一版|原先|以前(?![置端者台提景辈驱缀述文期线后导项页]))[^。！？；;\n|]{0,28}?(?:后来|(?<![出发实复体表展呈重再隐涌浮闪提返兑变折套贴取收付存领显具突乍频])(?:现已|现在|现))(?:改成|改为|改由|换成|换为)/g, isPastChangeMatch],
];
const HISTORY_INST_PATTERN = /(?<=^|[\s（(>*_，,。；;])(?:起因|事故经过)(?:\*\*|__)?(?:[：:]|是)[^。！？；;\n]{0,28}[。！？]?/g;
const HISTORY_MESSAGE = '疑似在正文交代拍板或旧方案沿革（极窄下限提示）';

const RECORD_FILE_PREFIX = '(?:(?:\\d{4}[-_.]\\d{2}(?:[-_.]\\d{2})?|\\d{1,8})[-_. ])?';
const RECORD_FILE_SUFFIX = '(?:[-_. ](?:v?\\d[\\d.-]*|zh|en|cn))*';
const RECORD_NAME_RE = new RegExp([
  `^${RECORD_FILE_PREFIX}(?:change[-_ ]?logs?|upgrade(?:[-_ ](?:logs?|notes|history))?|upstream[-_ ]baseline|release[-_ ]?notes|(?:revision[-_ ]?)?history|decisions|decision[-_ ](?:logs?|records?)|backlogs?|work[-_ ]?logs?|post[-_ ]?mortems?|migration[-_ ](?:logs?|notes|history)|adrs?|adr[-_ ]\\d+(?:[-_ ][\\w-]+)?|(?:meeting[-_ ])?minutes|retros?|retrospectives?|journal|logs?)${RECORD_FILE_SUFFIX}(?:\\.\\w+)?$`,
  `^${RECORD_FILE_PREFIX}(?:(?:决策|决定|拍板|变更|更新|修订|改动|升级|迁移|迭代|版本|工作|演进|会议|架构决策)(?:[与及和][\\u4e00-\\u9fff]{1,6})?(?:记录|日志|历史|沿革|台账|简账)|历史沿革|架构决策|(?:事故|上线|项目|版本|故障|季度|年度|迭代)?复盘(?:报告|总结|记录)?|(?:会议|评审|例会|讨论)?纪要|(?:工作|每日|值班|开发|运维)?日志)(?:[-_. ](?:v?\\d[\\d.-]*|zh|en|cn)|[（(][^）)\\n]{1,24}[）)])*(?:\\.\\w+)?$`,
].join('|'), 'i');
const RECORD_HEADING_NUM_PREFIX = '(?:[（(](?:\\d+|[一二三四五六七八九十]+)[）)][ \\t]*|(?:\\d+(?:\\.\\d+)*|[一二三四五六七八九十]+)(?:[.、)）：:][ \\t]*|[ \\t]+(?:[-–—:：][ \\t]*)?)|第[ \\t]*(?:\\d+|[一二三四五六七八九十]+)[ \\t]*(?:部分|[章节篇])[ \\t]*)?';
const RECORD_HEADING_RE = new RegExp([
  '^(?!.*(?:如何|怎么|怎样|为什么|为何|什么是|什么叫)).*(?:(?:变更|更新|修订|改动|版本|决策|拍板|升级|迁移|演进|迭代)(?:[与及和、/][\\u4e00-\\u9fffA-Za-z0-9]{1,8})?(?:记录|日志|历史|沿革|台账|简账)|历史沿革|架构决策(?:记录)?|复盘|纪要)(?:[与及和、/][ \\t]*(?:说明|备注|摘要|总结|报告|一览|概览|清单|记录|台账|归档))?(?:报告|总结|记录|纪要|一览|概览|总览|汇总|清单|摘要|明细|归档){0,2}(?:[ \\t]*[（(][^）)\\n]{1,32}[）)])?(?:[ \\t]*[·/|｜][ \\t]*(?:change[-_ ]?logs?|release[-_ ]?notes|(?:revision[-_ ]?)?history|post[-_ ]?mortems?|decisions|adrs?))?$',
  `^${RECORD_HEADING_NUM_PREFIX}(?:change[-_ ]?logs?|release[-_ ]?notes|(?:revision|change|version)[-_ ]?history|history|adrs?|adr[-_ ]?\\d+(?:[ \\t:：—–-].*)?|(?:architectur(?:e|al)[-_ ]+)?(?:decisions|decision[-_ ]?(?:logs?|records?))|post[-_ ]?mortems?|migration[-_ ]?(?:logs?|history|notes)|upgrade[-_ ]?(?:logs?|history|notes)|retrospectives?)(?:[ \\t]*[（(][^）)\\n]{1,32}[）)])?$`,
].join('|'), 'i');
const normalizeHeading = (text) => String(text)
  .trim()
  .replace(/^#{1,6}[ \t]+/, '')
  .replace(/[ \t]+#+$/, '')
  .trim()
  .replace(/^(\*\*|__)(.+)\1$/, '$2')
  .trim();

export function isRecordFile(filePath) {
  const parts = String(filePath).split(/[\\/]/).filter((p) => p && p !== '.');
  const name = parts.pop() ?? '';
  if (/^(?:AGENTS|CLAUDE|SKILL|README)\b/i.test(name)) return false;
  return RECORD_NAME_RE.test(name) || parts.some((p) => /^(?:logs?|adrs?|daily_log)$/i.test(p));
}

export const isRecordHeading = (text) => RECORD_HEADING_RE.test(normalizeHeading(text));

// These patterns identify review candidates. Necessity depends on the reader and task.
export function antiEchoCandidates(text, profile, { record = false, rawText = text } = {}) {
  const found = [];
  const scan = (pattern, message, suggestion, kind, matchGuard) => {
    pattern.lastIndex = 0;
    let m;
    while ((m = pattern.exec(text))) {
      if (matchGuard && !matchGuard(text, m, rawText)) continue;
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
      for (const [pattern, matchGuard] of HISTORY_GENERAL_PATTERNS) {
        scan(pattern, HISTORY_MESSAGE, HISTORY_ADVICE, 'history', matchGuard);
      }
    }
    if (profile === 'for-instruction-writing' && HISTORY_INST_HINT.test(text)) {
      scan(HISTORY_INST_PATTERN, HISTORY_MESSAGE, HISTORY_ADVICE, 'history', notPointerClause);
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
