// Human-readable guidance and JIT lexicon hints shared by CLI and agent consumers.
const CHINESE_QUOTES_RE = /“[^”\n]*”|‘[^’\n]*’|「[^」\n]*」|『[^』\n]*』/g;
const blank = (s) => ' '.repeat(s.length);

const RULES = {
  G12: ['句子长度建议', '检查主干，必要时按动作或判断拆句；保留完整条件、解释和固定文本，40 字和 30 字不是硬上限。'],
  G19: ['中文与英文或数字之间缺少空格', '在中文与英文、数字之间加一个空格。'],
  G20: ['这句话可能不服务当前读者', '核对是否帮助当前读者理解、判断或操作。删掉无关排除、制作说明和自证；必要边界保留并记录具体理由。'],
  G23: ['可能是口语、俚语或比喻说法', '正式文档和对客材料改用标准名称或具体事实，不换成空泛书面词；引用的原话与专有名称保留。'],
  C3: ['回复语气过强', '按句意改用句号或问号。'],
  D1: ['文档主语待确认', '核对当前对象与引用；有歧义时写已有团队、公司或对象名，不编名称。作者或作者团队可省略明确主语。'],
  W1: ['界面指代待确认', '核对当前对象与项目称呼；有歧义时改为已知角色或对象，不编名称。'],
  W2: ['用户称呼不一致', '根据产品口吻，在“你”和“您”中选择一个，并在界面中统一。'],
  I2: ['可能混用要求和推荐', '确认原强度：要求写清动作，推荐写“宜”；不得擅自升级强度或改变权限。'],
};

export function issueAdvice(rule, message, entry, _match, { style = 'relax-go' } = {}) {
  if (entry?.avoid !== undefined) {
    const lead = style === 'tech-doc' ? '技术语境提示：' : '语境提示：';
    return {
      title: style === 'tech-doc' ? '技术语境中的用词待确认' : '用词或主体需结合语境确认',
      reason: `${lead}${entry.why}。关键词匹配不能证明本句含义或错误。`,
      suggestion: rule === 'G4'
        ? '确属虚动词结构时，直接写动词并保留对象和主体。'
        : `核对语境后，可参考：${entry.use}。`,
    };
  }
  const [title, fallback] = RULES[rule] ?? ['写法需要调整', message];
  if (rule === 'G23' && entry) {
    return {
      title,
      reason: entry.why ?? message,
      suggestion: `${entry.use}。没有标准名称时写具体事实，不换成空泛书面词；引用的原话与专有名称保留。`,
    };
  }
  return { title, reason: message, suggestion: fallback };
}

export function buildJitHints(segments, issues, profile, dictionary) {
  const avoidByKey = new Map((dictionary?.avoid ?? []).map((entry) => [entry.avoid, entry]));
  const registerByWord = new Map((dictionary?.register ?? []).map((entry) => [entry.word, entry]));
  const avoidMap = new Map();
  const registerMap = new Map();

  for (const issue of issues ?? []) {
    if (issue.lexicon?.avoid !== undefined) {
      const key = issue.lexicon.avoid;
      const prev = avoidMap.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        const entry = avoidByKey.get(key);
        avoidMap.set(key, {
          avoid: key,
          type: issue.lexicon.type ?? entry?.type ?? '',
          rule: issue.rule,
          why: entry?.why ?? '',
          use: entry?.use ?? '',
          count: 1,
        });
      }
    } else if (issue.rule === 'G23') {
      const word = issue.lexicon?.word ?? issue.match;
      const prev = registerMap.get(word);
      if (prev) {
        prev.count += 1;
      } else {
        const entry = registerByWord.get(word);
        registerMap.set(word, {
          word,
          type: issue.lexicon?.type ?? entry?.type ?? '',
          rule: 'G23',
          why: entry?.why ?? '',
          use: entry?.use ?? '',
          ...(entry?.except ? { except: [...entry.except] } : {}),
          count: 1,
        });
      }
    }
  }

  const recommended = [];
  const maskedText = (segments ?? [])
    .map((segment) => segment.text.replace(CHINESE_QUOTES_RE, blank))
    .join('\n');
  if (maskedText) {
    const seen = new Set();
    for (const entry of dictionary?.recommended ?? []) {
      if (!entry.word || seen.has(entry.word)) continue;
      if (entry.profiles?.length && !entry.profiles.includes(profile)) continue;
      if (maskedText.includes(entry.word)) {
        seen.add(entry.word);
        recommended.push({
          word: entry.word,
          pos: entry.pos,
          meaning: entry.meaning,
          ...(entry.not_same_as ? { not_same_as: { ...entry.not_same_as } } : {}),
          example: entry.example,
        });
      }
    }
  }

  return {
    avoid: [...avoidMap.values()],
    register: [...registerMap.values()],
    recommended,
  };
}
