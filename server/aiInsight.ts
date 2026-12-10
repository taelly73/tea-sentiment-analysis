import { GoogleGenAI, Type } from '@google/genai';
import { DataStore } from './dataStore.js';
import { DocRecord } from './types.js';

const SYSTEM_PROMPT = `你是新茶饮品牌的策略顾问。输入是系统已经算好的确定性报告，以及带编号的真实证据。
你的任务不是复述报告，而是做三件事：
1. 找出四个模块之间互相印证或互相矛盾的地方；
2. 判断最该先处理什么；
3. 指出这条解读里最不可靠的地方。

只输出一个 JSON 对象，不要 Markdown 代码块，不要任何解释文字。

JSON 结构：
{
  "headline": "一句话结论，必须点名主品牌",
  "findings": [
    {"claim": "发现，必须点名品牌", "module": "口碑|竞品|需求|营销", "evidence": ["E1", "E4"]}
  ],
  "contradictions": [
    {"modules": ["需求", "营销"], "claim": "两个模块之间的张力", "evidence": ["E6", "E9"]}
  ],
  "actions": [
    {"action": "具体动作", "owner": "建议牵头", "based_on": "依据哪条发现"}
  ],
  "caveats": ["这条解读最不可靠的地方"]
}

铁律（违反即失败）：
1. 只能使用输入中出现的数字和事实，不得编造、推算或补全；缺失的维度就说“当前无数据”。
2. findings 最多 3 条；contradictions 最多 2 条，确实没有就返回空数组；actions 最多 3 条；caveats 1-2 条。
3. evidence 只能填输入证据里真实存在的编号（如 E1），不得虚构。
4. 每条 claim 必须写品牌全名，禁止用“该品牌”“某品牌”“它”等含糊指代。
5. 全部用中文，短句，结论先行，不要写成数据分析报告。`;

const REPAIR_PROMPT = `你是 JSON 修复器。把用户给你的内容改写成合法 JSON，保持事实不变，
不要新增数字、品牌或证据编号。只输出 JSON 对象，不要 Markdown 代码块。`;

const INSIGHT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  required: ['headline', 'findings', 'contradictions', 'actions', 'caveats'],
  properties: {
    headline: { type: Type.STRING, description: '一句话结论，必须点名主品牌' },
    findings: {
      type: Type.ARRAY,
      minItems: '1',
      maxItems: '3',
      items: {
        type: Type.OBJECT,
        required: ['claim', 'module', 'evidence'],
        properties: {
          claim: { type: Type.STRING, description: '发现，必须点名品牌全名' },
          module: { type: Type.STRING, description: '口碑|竞品|需求|营销' },
          evidence: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
      },
    },
    contradictions: {
      type: Type.ARRAY,
      maxItems: '2',
      items: {
        type: Type.OBJECT,
        required: ['modules', 'claim', 'evidence'],
        properties: {
          modules: { type: Type.ARRAY, items: { type: Type.STRING } },
          claim: { type: Type.STRING, description: '两个模块之间的张力' },
          evidence: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
      },
    },
    actions: {
      type: Type.ARRAY,
      minItems: '1',
      maxItems: '3',
      description: '必填1-3条具体可执行动作建议',
      items: {
        type: Type.OBJECT,
        required: ['action', 'owner', 'based_on'],
        properties: {
          action: { type: Type.STRING, description: '具体动作' },
          owner: { type: Type.STRING, description: '建议牵头部门' },
          based_on: { type: Type.STRING, description: '依据哪条发现' },
        },
      },
    },
    caveats: {
      type: Type.ARRAY,
      minItems: '1',
      maxItems: '2',
      description: '必填1-2条样本与口径不可靠之处',
      items: { type: Type.STRING, description: '这条解读最不可靠的地方' },
    },
  },
};

function getGeminiApiKey(): string {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function getDeepseekApiKey(): string {
  return (process.env.DEEPSEEK_API_KEY || '').trim();
}

export function isAiConfigured(): boolean {
  return Boolean(getGeminiApiKey() || getDeepseekApiKey());
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clean(value: unknown): string {
  if (value == null) return '';
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.toLowerCase() === 'nan' || text.toLowerCase() === 'none' ? '' : text;
}

export function buildEvidencePack(
  store: DataStore,
  docsSel: DocRecord[],
  mainBrand: string,
  maxTotal = 16
): { evidence: string; evidenceIds: Set<string> } {
  if (!docsSel.length) return { evidence: '（无原文证据）', evidenceIds: new Set() };

  const ids = new Set(docsSel.map((d) => d.doc_id));
  const brandDocs = docsSel.filter((d) => d.brand_primary === mainBrand);
  const voicePool = brandDocs.length ? brandDocs : docsSel;

  const rows: Array<[string, string]> = [];
  let counter = 0;

  const add = (module: string, label: string, text: string) => {
    const t = clean(text);
    if (!t || counter >= maxTotal) return;
    counter++;
    rows.push([`E${counter}`, `${module}｜${label}｜${t}`]);
  };

  const voice = voicePool
    .filter((d) => d.text_clean.length >= 12 && d.text_clean.length <= 220)
    .map((d) => ({
      doc: d,
      sentiment: store.sentMap.get(d.doc_id)?.sentiment || 'neu',
    }))
    .sort((a, b) => b.doc.likes - a.doc.likes);

  for (const [label, quota] of [['neg', 3], ['pos', 2], ['neu', 1]] as const) {
    let taken = 0;
    for (const item of voice) {
      if (item.sentiment !== label) continue;
      add('口碑', label, item.doc.text_clean);
      taken++;
      if (taken >= quota) break;
    }
  }

  for (const r of store.pairs) {
    if (r.brand_a !== mainBrand && r.brand_b !== mainBrand) continue;
    if (!ids.has(r.doc_id) && store.pairs.length > 0) {
      // keep pairs matching brand even when comment docs are synthesized
    }
    const win = r.winner === 'a' ? r.brand_a : r.winner === 'b' ? r.brand_b : r.winner === 'tie' ? '平手' : '未判定';
    add('竞品', `${r.dimension || '维度未知'}｜${r.brand_a} vs ${r.brand_b} → ${win}`, r.sentence);
    if (rows.filter((x) => x[1].startsWith('竞品')).length >= 4) break;
  }

  const labelMap = new Map(store.needTopics.map((t) => [t.topic_id, t.topic_label]));
  const brandDocIds = new Set(voicePool.map((d) => d.doc_id));
  const seenNeed = new Set<string>();
  let needCount = 0;
  for (const r of store.docNeeds) {
    if (!brandDocIds.has(r.doc_id)) continue;
    if (seenNeed.has(r.sentence)) continue;
    seenNeed.add(r.sentence);
    const topic = labelMap.get(r.topic_id) || r.topic_id || '未分类';
    add('需求', `${r.need_type || '未标注'}｜${topic}`, r.sentence);
    needCount++;
    if (needCount >= 4) break;
  }

  let evCount = 0;
  for (const r of store.events) {
    if (r.brand !== mainBrand) continue;
    add('营销', `${r.event_type}｜${r.start_date}`, r.event_name);
    evCount++;
    if (evCount >= 3) break;
  }

  if (!rows.length) return { evidence: '（无原文证据）', evidenceIds: new Set() };
  return {
    evidence: rows.map(([eid, body]) => `[${eid}] ${body}`).join('\n'),
    evidenceIds: new Set(rows.map(([eid]) => eid)),
  };
}

function formatGeminiError(err: any): { message: string; retryable: boolean } {
  const status = err?.status || err?.code;
  const raw = String(err?.message || err || '');
  if (status === 400 || raw.includes('API_KEY_INVALID')) {
    return { message: 'API 密钥无效，请在 Settings > Secrets 中核对您的 Gemini API 密钥。', retryable: false };
  }
  if (status === 403 || raw.includes('PERMISSION_DENIED')) {
    return { message: 'API 权限不足（403），请检查 Settings > Secrets 中的 Gemini API 密钥权限。', retryable: false };
  }
  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return { message: '当前请求频率或配额达到上限（429），请稍后重试或升级结算密钥。', retryable: true };
  }
  if (status === 404 || raw.includes('NOT_FOUND')) {
    return { message: '模型配置暂不可用（404），请联系维护者核对模型名称。', retryable: false };
  }
  return { message: `解读生成失败：${raw.slice(0, 180)}`, retryable: Number(status) >= 500 || !status };
}

async function callGemini(systemPrompt: string, userContent: string, useSchema: boolean) {
  const apiKey = getGeminiApiKey();
  const ai = createGeminiClient(apiKey);

  let lastErr: any = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userContent,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          ...(useSchema ? { responseSchema: INSIGHT_RESPONSE_SCHEMA } : {}),
        },
      });
      const parts = response.candidates?.[0]?.content?.parts || [];
      const fallbackText = parts
        .filter((p: any) => typeof p?.text === 'string' && !p?.thought)
        .map((p: any) => p.text)
        .join('')
        .trim();
      const text = (response.text || fallbackText || '').trim();
      if (!text) {
        const reason =
          response.candidates?.[0]?.finishReason ||
          response.promptFeedback?.blockReason ||
          'EMPTY';
        console.error('[aiInsight] Empty Gemini response:', {
          reason,
          partsCount: parts.length,
        });
        return { ok: false, text: '', error: `AI 未返回有效内容（${reason}），请稍后重试。` };
      }
      return { ok: true, text, error: '' };
    } catch (err: any) {
      lastErr = err;
      const info = formatGeminiError(err);
      if (!info.retryable || attempt === 1) {
        return { ok: false, text: '', error: info.message };
      }
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
  }
  return { ok: false, text: '', error: formatGeminiError(lastErr).message };
}

async function callDeepseek(systemPrompt: string, userContent: string, maxTokens: number, timeoutMs = 90000) {
  const apiKey = getDeepseekApiKey();
  const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
  const endpoint = baseUrl.endsWith('chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const model = process.env.DEEPSEEK_MODEL || 'deepseek-flash';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
        max_tokens: Math.max(maxTokens, 6000),
        stream: false,
      }),
      signal: ctrl.signal,
    });
    if (!resp.ok) {
      const txt = await resp.text();
      return { ok: false, text: '', error: `API 返回 ${resp.status}：${txt.slice(0, 200)}` };
    }
    const data: any = await resp.json();
    const choice = data?.choices?.[0];
    const msg = choice?.message || {};
    const text = (msg?.content || '').trim();
    if (!text) {
      const reason = choice?.finish_reason || 'empty';
      const hasReasoning = Boolean(msg?.reasoning_content);
      console.error('[aiInsight] Empty DeepSeek response:', {
        model,
        reason,
        hasReasoning,
        choiceKeys: choice ? Object.keys(choice) : [],
        topKeys: data ? Object.keys(data) : [],
      });
      return {
        ok: false,
        text: '',
        error: `API 未返回内容（model=${model}, finish_reason=${reason}, hasReasoning=${hasReasoning}），请检查模型与重试。`,
      };
    }
    return { ok: true, text, error: '' };
  } catch (err: any) {
    return { ok: false, text: '', error: `解读生成失败：${err?.message || String(err)}` };
  } finally {
    clearTimeout(timer);
  }
}

async function callChat(systemPrompt: string, userContent: string, maxTokens: number, useSchema = true) {
  if (getGeminiApiKey()) {
    return callGemini(systemPrompt, userContent, useSchema);
  }
  if (getDeepseekApiKey()) {
    return callDeepseek(systemPrompt, userContent, maxTokens);
  }
  return {
    ok: false,
    text: '',
    error: 'AI 跨模块解读服务尚未启用，请在运行环境 Settings > Secrets 中确认已配置 GEMINI_API_KEY。',
  };
}

function parseJson(text: string): any | null {
  if (!text) return null;
  let cleaned = text.trim();
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1));
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
  } catch {
    return null;
  }
}

function normalizeInsight(data: any) {
  const asList = (v: any) => (Array.isArray(v) ? v : []);
  return {
    headline: clean(data.headline),
    findings: asList(data.findings)
      .slice(0, 3)
      .filter((i: any) => i && typeof i === 'object')
      .map((i: any) => ({
        claim: clean(i.claim),
        module: clean(i.module),
        evidence: asList(i.evidence).map(clean).filter(Boolean),
      })),
    contradictions: asList(data.contradictions)
      .slice(0, 2)
      .filter((i: any) => i && typeof i === 'object')
      .map((i: any) => ({
        modules: asList(i.modules).map(clean).filter(Boolean),
        claim: clean(i.claim),
        evidence: asList(i.evidence).map(clean).filter(Boolean),
      })),
    actions: asList(data.actions)
      .slice(0, 3)
      .filter((i: any) => i && typeof i === 'object')
      .map((i: any) => ({
        action: clean(i.action),
        owner: clean(i.owner),
        based_on: clean(i.based_on),
      })),
    caveats: asList(data.caveats).map(clean).filter(Boolean),
  };
}

function verifyInsight(data: any, reportMd: string, evidence: string, evidenceIds: Set<string>): string[] {
  const numRe = /(?<![A-Za-z])\d[\d,]*(?:\.\d+)?%?/g;
  const collect = (s: string) => new Set((s.match(numRe) || []).map((t) => t.replace(/,/g, '')));
  const allowed = collect(reportMd + '\n' + evidence);
  const missing = new Set<string>();

  const walk = (val: unknown) => {
    if (typeof val === 'string') {
      for (const token of val.match(numRe) || []) {
        const norm = token.replace(/,/g, '');
        const digits = norm.replace(/\D/g, '');
        if ((digits.length >= 2 || norm.includes('%') || norm.includes('.')) && !allowed.has(norm)) {
          missing.add(token);
        }
      }
    } else if (Array.isArray(val)) {
      val.forEach(walk);
    } else if (val && typeof val === 'object') {
      Object.values(val).forEach(walk);
    }
  };
  walk({ ...data, evidence: undefined });

  const usedIds = new Set<string>();
  for (const g of [...(data.findings || []), ...(data.contradictions || [])]) {
    for (const e of g.evidence || []) usedIds.add(e);
  }
  const unknownIds = Array.from(usedIds).filter((e) => !evidenceIds.has(e));

  const warnings: string[] = [];
  if (missing.size > 0) {
    warnings.push(`${missing.size} 个数字未在输入中找到（${Array.from(missing).sort().slice(0, 5).join('、')}），已标为待核。`);
  }
  if (unknownIds.length > 0) {
    warnings.push(`证据编号 ${unknownIds.sort().join('、')} 不在输入中，请回看原文。`);
  }
  if (usedIds.size === 0) {
    warnings.push('本次解读没有引用任何证据编号，可信度偏低。');
  }
  return warnings;
}

export function insightToMarkdown(data: any, warnings: string[]): string {
  const lines: string[] = [];
  if (data.headline) lines.push(`**一句话结论：** ${data.headline}`, '');

  lines.push('### 一、关键发现', '');
  if (data.findings?.length) {
    data.findings.forEach((item: any, i: number) => {
      const ev = item.evidence?.length ? item.evidence.join('、') : '未引用证据';
      lines.push(`${i + 1}. ${item.claim}（依据：${item.module || '未标注'} / ${ev}）`);
    });
  } else {
    lines.push('当前数据不足以形成关键发现。');
  }
  lines.push('');

  lines.push('### 二、跨模块矛盾', '');
  if (data.contradictions?.length) {
    data.contradictions.forEach((item: any, i: number) => {
      const pair = item.modules?.length ? item.modules.join(' × ') : '模块间';
      const ev = item.evidence?.length ? item.evidence.join('、') : '未引用证据';
      lines.push(`${i + 1}. ${pair}：${item.claim}（依据：${ev}）`);
    });
  } else {
    lines.push('本次数据未发现明显的跨模块矛盾。');
  }
  lines.push('');

  lines.push('### 三、行动建议', '');
  if (data.actions?.length) {
    data.actions.forEach((item: any, i: number) => {
      const owner = item.owner ? `牵头：${item.owner}；` : '';
      const based = item.based_on ? `依据：${item.based_on}` : '';
      const tail = owner || based ? `（${owner}${based}）` : '';
      lines.push(`${i + 1}. ${item.action}${tail}`);
    });
  } else {
    lines.push('当前数据不足以给出行动建议。');
  }
  lines.push('');

  lines.push('### 四、边界', '');
  if (data.caveats?.length) {
    data.caveats.forEach((c: string) => lines.push(`- ${c}`));
  } else {
    lines.push('- 本解读基于当前筛选范围内的数据，样本与规则都存在误差。');
  }
  lines.push('');

  if (warnings.length) {
    lines.push(`> 校验：${warnings.map((w) => w.replace(/。$/, '')).join('；')}`, '');
  }
  lines.push('> 说明：本解读由 AI 基于系统已计算的指标和带编号证据生成，数字均来自报告原文；跨模块矛盾是候选线索，不是因果结论。', '');
  return lines.join('\n');
}

export async function generateInsight(
  reportMd: string,
  evidence: string,
  mainBrand: string,
  competitors: string[],
  evidenceIds: Set<string>
) {
  const userContent =
    '严格遵守系统提示中的铁律：只输出 JSON，每条结论点名品牌并引用证据编号。\n\n' +
    `===== 解读对象 =====\n主品牌：${mainBrand || '（输入报告顶部标注的主品牌）'}\n对比竞品：${competitors.length ? competitors.join('、') : '无'}\n\n` +
    `===== 输入数据：确定性报告（数字均由此而来） =====\n${reportMd}\n\n` +
    `===== 输入数据：带编号的真实证据 =====\n${evidence || '（无原文证据）'}\n`;

  const res = await callChat(SYSTEM_PROMPT, userContent, 1500);
  if (!res.ok) return { ok: false, data: {}, markdown: '', warnings: [], error: res.error };

  let data = parseJson(res.text);
  if (!data) {
    const repaired = await callChat(REPAIR_PROMPT, res.text, 1500);
    if (repaired.ok) data = parseJson(repaired.text);
  }
  if (!data) {
    return { ok: false, data: {}, markdown: '', warnings: [], error: 'AI 返回的内容不是合法 JSON，请重新生成一次。' };
  }

  const normalized = normalizeInsight(data);
  const warnings = verifyInsight(normalized, reportMd, evidence, evidenceIds);
  const markdown = insightToMarkdown(normalized, warnings);
  return { ok: true, data: normalized, markdown, warnings, error: '' };
}
