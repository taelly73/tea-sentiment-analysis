import { DataStore } from './dataStore.js';
import { IssueBundle } from './issueMiner.js';
import { ASPECT_ORDER, DocRecord, FilterParams } from './types.js';

function fmtInt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}

function fmtPct(ratio: number, digits = 1): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

function fmtSignedPp(pp: number): string {
  return `${pp >= 0 ? '+' : ''}${pp.toFixed(1)}`;
}

function monthlyCounts(docs: DocRecord[]) {
  const map = new Map<string, { month: string; note: number; comment: number; docs: number }>();
  for (const d of docs) {
    if (!/^\d{4}-\d{2}$/.test(d.month)) continue;
    let entry = map.get(d.month);
    if (!entry) {
      entry = { month: d.month, note: 0, comment: 0, docs: 0 };
      map.set(d.month, entry);
    }
    if (d.doc_type === 'note') entry.note++;
    else entry.comment++;
    entry.docs++;
  }
  return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
}

export function buildReport(
  store: DataStore,
  docsSel: DocRecord[],
  params: FilterParams,
  issueBundle: IssueBundle,
  insightMd?: string
): string {
  const { mainBrand: main, competitors: comps, dateRange, categories, validOnly, docType } = params;
  const mainDf = docsSel.filter((d) => d.brand_primary === main);
  const g = monthlyCounts(mainDf);

  const windowTxt = dateRange && dateRange.length === 2 ? `${dateRange[0]} 至 ${dateRange[1]}` : '全部时间';
  const nSel = docsSel.length;

  let sentPos = 0;
  let sentNeu = 0;
  let sentNeg = 0;
  let sentTotal = 0;
  const aspectAgg = new Map<string, { pos: number; neg: number; total: number }>();

  for (const d of mainDf) {
    const s = store.sentMap.get(d.doc_id);
    if (!s) continue;
    sentTotal++;
    if (s.sentiment === 'pos') sentPos++;
    else if (s.sentiment === 'neg') sentNeg++;
    else sentNeu++;

    const aList = (s.aspects || '').split('|').filter(Boolean);
    const sList = (s.aspect_sentiments || '').split('|').filter(Boolean);
    for (let i = 0; i < Math.min(aList.length, sList.length); i++) {
      const asp = aList[i];
      const lbl = sList[i];
      let cur = aspectAgg.get(asp);
      if (!cur) {
        cur = { pos: 0, neg: 0, total: 0 };
        aspectAgg.set(asp, cur);
      }
      if (lbl === 'pos') cur.pos++;
      else if (lbl === 'neg') cur.neg++;
      cur.total++;
    }
  }

  const topIssue = issueBundle.issues[0] || null;

  const brandScope = new Set([main, ...comps]);
  const scopePairs = store.pairs.filter((p) => brandScope.has(p.brand_a) && brandScope.has(p.brand_b));
  let pairWins = 0;
  let pairLosses = 0;
  for (const p of scopePairs) {
    if (p.winner === 'a' || p.winner === 'b') {
      const winBrand = p.winner === 'a' ? p.brand_a : p.brand_b;
      if (winBrand === main) pairWins++;
      else pairLosses++;
    }
  }

  const now = new Date();
  const ts = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const lines: string[] = [
    `# ${main}舆情决策简报`,
    '',
    `- 生成时间：${ts}`,
    `- 分析对象：${main}（主品牌）`,
    `- 对比竞品：${comps.length ? comps.join('、') : '无'}`,
    `- 时间范围：${windowTxt}`,
    `- 品类：${categories.length ? categories.join('、') : '全部'}`,
    `- 有效文档口径：${validOnly ? '是' : '否'}；文档类型：${docType}`,
    '',
    '## 结论先行',
    '',
  ];

  let volumeTxt = `本期筛选范围共 ${fmtInt(mainDf.length)} 条${main}相关文档`;
  if (g.length > 0) {
    const peak = g.reduce((best, cur) => (cur.docs > best.docs ? cur : best), g[0]);
    volumeTxt += `，峰值在 ${peak.month}（${peak.docs} 条）`;
  }
  let sentSrc = '';
  if (sentTotal > 0) {
    volumeTxt += `；情感分析覆盖 ${fmtInt(sentTotal)} 条，正面 ${fmtPct(sentPos / sentTotal)}、负面 ${fmtPct(sentNeg / sentTotal)}`;
    sentSrc = `B 情感模块｜n=${fmtInt(sentTotal)} 条已分析`;
  } else {
    volumeTxt += '；情感模块尚未交付，暂无正负面比例';
    sentSrc = `看板筛选｜n=${fmtInt(nSel)} 条文档`;
  }
  lines.push(`1. **态势**：${volumeTxt}。〔来源：${sentSrc}｜${windowTxt}〕`);

  if (topIssue) {
    const sev = topIssue.severity >= 3 ? '高' : topIssue.severity === 2 ? '中' : '低';
    lines.push(
      `2. **首要问题**：${topIssue.label}（${topIssue.aspect}，${sev}严重度），` +
        `占负面文档 ${fmtPct(topIssue.share)}，相对竞品 ${fmtSignedPp(topIssue.vs_peer)} pp。` +
        `〔来源：差评归因｜n=${fmtInt(issueBundle.negative_docs)} 条负面文档｜${windowTxt}〕`
    );
  } else {
    lines.push('2. **首要问题**：本次筛选未形成可归因的负面问题。');
  }

  if (comps.length === 0) {
    lines.push('3. **竞品位置**：未选择竞品，本章仅保留主品牌声量。');
  } else if (scopePairs.length > 0) {
    lines.push(
      `3. **竞品位置**：当前品牌范围 ${scopePairs.length} 条比较句中，${main}占优 ${pairWins} 条、` +
        `落后 ${pairLosses} 条。〔来源：C 比较句模块｜n=${scopePairs.length} 条｜${windowTxt}〕`
    );
  } else {
    lines.push('3. **竞品位置**：当前范围无比较句，竞品位置暂以声量对比为准。');
  }

  lines.push('', '---', '');

  if (insightMd && insightMd.trim()) {
    lines.push(
      '## 决策摘要（AI 生成，已校验）',
      '',
      insightMd.trim(),
      '',
      '---',
      '',
      '以下为支撑上述结论的确定性数据，由本系统计算，未经 AI 改写。',
      ''
    );
  }

  lines.push('## 一、态势', '');
  if (g.length > 0) {
    const peak = g.reduce((best, cur) => (cur.docs > best.docs ? cur : best), g[0]);
    lines.push(`- 主品牌声量：${fmtInt(mainDf.length)} 条；峰值月份 ${peak.month}（${peak.docs} 条）。`);
    lines.push(`- 月度声量序列：${g.slice(-6).map((r) => `${r.month}:${r.docs}`).join(', ')}`);
  }
  if (sentTotal > 0) {
    lines.push(
      `- 情感：正面 ${fmtPct(sentPos / sentTotal)}，中性 ${fmtPct(sentNeu / sentTotal)}，负面 ${fmtPct(sentNeg / sentTotal)}（${fmtInt(sentTotal)} 条已分析）。`
    );
    const topAspects = Array.from(aspectAgg.entries())
      .filter(([, v]) => v.total >= 5)
      .sort((a, b) => b[1].total - a[1].total)
      .slice(0, 5);
    if (topAspects.length > 0) {
      lines.push(
        '- 主要方面（提及数 / 负面率）：' +
          topAspects.map(([a, v]) => `${a} ${v.total}/${fmtPct(v.neg / v.total)}`).join('；')
      );
    }
  } else {
    lines.push('- 情感模块尚未交付，暂无正负面比例与方面雷达。');
  }

  const an = store.aspectNet
    .filter((r) => brandScope.has(r.brand) && (ASPECT_ORDER as readonly string[]).includes(r.aspect))
    .filter((r) => r.brand === main)
    .sort((a, b) => b.mentions - a.mentions)
    .slice(0, 5);
  if (an.length > 0) {
    lines.push('', '- 方面净情感（正面占比−负面占比，越高越好；括号为同行均值，★=样本可靠）：');
    for (const r of an) {
      const rel = r.reliable ? '★' : '';
      lines.push(
        `    - ${main}·${r.aspect}：净 ${r.net >= 0 ? '+' : ''}${r.net.toFixed(3)}（同行 ${r.others_avg >= 0 ? '+' : ''}${r.others_avg.toFixed(3)}，提及 ${r.mentions}) ${rel}`
      );
    }
  }

  const bo = store.brandOpinions.filter((r) => r.brand === main);
  if (bo.length > 0) {
    lines.push('', '- 口碑原文证据（去重、短句）：');
    const seen = new Set<string>();
    let picked = 0;
    for (const label of ['neg', 'pos'] as const) {
      for (const r of bo) {
        if (r.sentiment !== label) continue;
        const text = (r.evidence || '').replace(/\s+/g, ' ').trim();
        const key = text.slice(0, 40);
        if (seen.has(key) || text.length < 12 || text.length > 90) continue;
        seen.add(key);
        lines.push(`    - [${label}｜${r.dimension}] ${text}`);
        picked++;
        if (picked >= 4) break;
      }
      if (picked >= 4) break;
    }
  }
  lines.push('');

  lines.push('## 二、问题诊断', '');
  if (issueBundle.issues.length > 0) {
    lines.push(
      `- 负面文档：${fmtInt(issueBundle.negative_docs)} 条；可归因问题句：${fmtInt(issueBundle.sentence_count)} 条；问题类型：${issueBundle.issues.length} 类。`
    );
    lines.push('- 排序口径：问题句数 × 严重度权重；一句可命中多个问题。');
    lines.push('- 竞品差 pp = 主品牌该问题占负面比例 − 竞品均值；正值表示该问题相对更突出。');
    lines.push(`- 〔来源：差评归因｜n=${fmtInt(issueBundle.negative_docs)} 条负面文档｜${windowTxt}〕`);
    lines.push(
      '',
      '| 严重度 | 问题 | 方面 | 问题句 | 涉及文档 | 占负面 | 竞品差 pp | 建议牵头 |',
      '| --- | --- | --- | ---: | ---: | ---: | ---: | --- |'
    );
    for (const row of issueBundle.issues.slice(0, 8)) {
      const sev = row.severity >= 3 ? '高' : row.severity === 2 ? '中' : '低';
      lines.push(
        `| ${sev} | ${row.label} | ${row.aspect} | ${row.mentions} | ${row.docs} | ${fmtPct(row.share)} | ${fmtSignedPp(row.vs_peer)} | ${row.owner} |`
      );
    }
    const topEx = issueBundle.examplesByKey[issueBundle.issues[0].key] || [];
    if (topEx.length > 0) {
      lines.push('', `**最突出的问题：${issueBundle.issues[0].label}**`, '');
      topEx.slice(0, 3).forEach((ev, idx) => {
        lines.push(`${idx + 1}. ${ev.text}（${ev.date || '日期未知'}，赞 ${ev.likes}）`);
      });
    }
    if (issueBundle.warning) {
      lines.push('', `> 注意：${issueBundle.warning}`);
    }
  } else {
    lines.push('- 当前筛选未产生可归因的负面问题（负面样本不足或情感模块未交付）。');
  }
  lines.push('', '---', '');

  lines.push('## 三、竞品位置', '');
  const volMap = new Map<string, number>();
  for (const d of docsSel) {
    if (brandScope.has(d.brand_primary)) {
      volMap.set(d.brand_primary, (volMap.get(d.brand_primary) || 0) + 1);
    }
  }
  const volSorted = Array.from(volMap.entries()).sort((a, b) => b[1] - a[1]);
  if (volSorted.length > 0) {
    lines.push('- 声量排序：' + volSorted.map(([b, n]) => `${b} ${n}`).join('；'));
  }
  if (store.pairs.length > 0) {
    lines.push(`- 比较句：${scopePairs.length} 条（当前品牌范围）。`);
    const winners = new Map<string, number>();
    for (const p of scopePairs) {
      if (p.winner === 'a') winners.set(p.brand_a, (winners.get(p.brand_a) || 0) + 1);
      else if (p.winner === 'b') winners.set(p.brand_b, (winners.get(p.brand_b) || 0) + 1);
    }
    if (winners.size > 0) {
      const winList = Array.from(winners.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
      lines.push('- 明确胜负中占优：' + winList.map(([b, n]) => `${b} ${n} 胜`).join('；'));
    }
    const judged = scopePairs.filter((p) => p.winner === 'a' || p.winner === 'b').slice(0, 6);
    if (judged.length > 0) {
      lines.push('- 比较句证据（winner 为占优方）：');
      for (const r of judged) {
        const win = r.winner === 'a' ? r.brand_a : r.brand_b;
        const sentText = (r.sentence || '').replace(/\s+/g, ' ').trim().slice(0, 100);
        lines.push(`    - ${r.brand_a} vs ${r.brand_b}（${win} 占优，${r.dimension}）：${sentText}`);
      }
    }
  } else {
    lines.push('- 竞品模块尚未交付，暂无比较句与替代网络。');
  }
  lines.push('');

  lines.push('## 四、用户需求', '');
  const mainIds = new Set(mainDf.map((d) => d.doc_id));
  const topicLabelMap = new Map(store.needTopics.map((t) => [t.topic_id, t.topic_label]));
  const dn = store.docNeeds.filter((r) => mainIds.has(r.doc_id));
  if (dn.length > 0) {
    const topicDocs = new Map<string, Set<string>>();
    for (const r of dn) {
      const lbl = topicLabelMap.get(r.topic_id) || r.topic_id;
      if (!topicDocs.has(lbl)) topicDocs.set(lbl, new Set());
      topicDocs.get(lbl)!.add(r.doc_id);
    }
    const topAgg = Array.from(topicDocs.entries()).sort((a, b) => b[1].size - a[1].size).slice(0, 5);
    const uniqueDocCount = new Set(dn.map((r) => r.doc_id)).size;
    lines.push(`- 需求句：${dn.length} 条，覆盖 ${uniqueDocCount} 篇文档。`);
    if (topAgg.length > 0) {
      lines.push('- 高频主题：' + topAgg.map(([t, s]) => `${t}（${s.size} 篇）`).join('；'));
    }
    if (store.opportunity.length > 0) {
      const topOp = store.opportunity
        .slice()
        .sort((a, b) => b.opportunity_score - a.opportunity_score)
        .slice(0, 5);
      lines.push(
        '- 机会主题（机会分 = 频次×不满度）：' +
          topOp.map((o) => `${topicLabelMap.get(o.topic_id) || o.topic_id} ${o.opportunity_score.toFixed(2)}`).join('；')
      );
    }
    if (topAgg.length > 0) {
      lines.push('- 需求原文（按主题各取一条）：');
      for (const [topic] of topAgg.slice(0, 4)) {
        const hit = dn.find((r) => (topicLabelMap.get(r.topic_id) || r.topic_id) === topic);
        if (hit) {
          lines.push(`    - [${topic}] ${(hit.sentence || '').replace(/\s+/g, ' ').trim().slice(0, 90)}`);
        }
      }
    }
    if (store.ideas.length > 0) {
      lines.push('- 系统生成的新品创意：');
      for (const r of store.ideas.slice(0, 3)) {
        lines.push(`    - ${r.idea.slice(0, 80)}（依据：${r.rationale.slice(0, 70)}）`);
      }
    }
  } else {
    lines.push('- 当前筛选下暂无匹配主品牌的需求句记录。');
  }
  lines.push('');

  lines.push('## 五、营销效果', '');
  const ev = store.events.filter((e) => brandScope.has(e.brand));
  if (ev.length > 0) {
    lines.push(`- 营销事件：${ev.length} 个（当前品牌范围）。`);
    for (const r of ev.slice(0, 6)) {
      lines.push(`    - ${r.brand}｜${r.event_name}（${r.event_type || '-'}，起始 ${r.start_date || '-'}）`);
    }
    const evIds = new Set(ev.map((e) => e.event_id));
    const imp = store.eventImpact
      .filter((i) => evIds.has(i.event_id))
      .sort((a, b) => Math.abs(b.lift_pct) - Math.abs(a.lift_pct))
      .slice(0, 5);
    if (imp.length > 0) {
      lines.push('- 前后变化（lift% 与结论）：');
      for (const r of imp) {
        const concl = (r.conclusion || '').replace(/\s+/g, ' ').trim().slice(0, 70);
        lines.push(
          `    - ${r.event_id}/${r.metric}：${r.pre_value.toFixed(2)} → ${r.post_value.toFixed(2)}（${r.lift_pct >= 0 ? '+' : ''}${r.lift_pct.toFixed(1)}%）${concl ? '；' + concl : ''}`
        );
      }
    }
    const cs = store.eventCases.filter((c) => evIds.has(c.event_id)).slice(0, 5);
    if (cs.length > 0) {
      lines.push('- 事件关联案例（doc_id，供回溯）：' + cs.map((c) => c.doc_id).join('、'));
    }
  } else {
    lines.push('- 营销模块尚未交付，暂无事件时间线与前后对比。');
  }
  lines.push('');

  lines.push('## 六、行动建议', '');
  if (issueBundle.issues.length > 0) {
    lines.push('| # | 动作 | 牵头 | 验证指标（当前值） | 依据 |', '| --- | --- | --- | --- | --- |');
    issueBundle.issues.slice(0, 4).forEach((row, idx) => {
      const priority = row.severity >= 3 ? '优先' : '跟进';
      const metric = `该问题占负面文档比例（当前 ${fmtPct(row.share)}）、与竞品差（当前 ${fmtSignedPp(row.vs_peer)} pp）`;
      const basis = `问题诊断｜${row.mentions} 句 / ${row.docs} 篇文档`;
      lines.push(`| ${idx + 1} | ${priority}处理「${row.label}」 | ${row.owner} | ${metric} | ${basis} |`);
    });
    lines.push(
      '',
      `> 指标为观察口径，不设无依据的目标值；数据来源：差评归因（n=${fmtInt(issueBundle.negative_docs)} 条负面文档｜${windowTxt}）。`
    );
  } else {
    lines.push('- 本次筛选未形成可归因问题，暂无行动项。');
  }
  lines.push('', '---', '');

  const months = docsSel.map((d) => d.month).filter((m) => /^\d{4}-\d{2}$/.test(m)).sort();
  const minM = months[0] || '-';
  const maxM = months[months.length - 1] || '-';
  const noteCount = docsSel.filter((d) => d.doc_type === 'note').length;
  const commentCount = docsSel.length - noteCount;

  lines.push(
    '## 附录 A｜数据覆盖与口径',
    '',
    `- 筛选后文档：${fmtInt(docsSel.length)} 条（笔记 ${fmtInt(noteCount)}，评论 ${fmtInt(commentCount)}）`,
    `- 覆盖月份：${minM} 至 ${maxM}`,
    `- 主品牌文档：${fmtInt(mainDf.length)} 条`,
    ''
  );
  const top3Share = store.quality?.time?.top3_months_share_pct;
  if (top3Share) {
    lines.push(`> 注意：原始数据时间高度偏斜，最近三个月占 ${top3Share}%，趋势解读需按月归一。`, '');
  }

  lines.push('## 附录 B｜模型评测', '');
  let hasBench = false;
  for (const [name, data] of Object.entries(store.benchmarks)) {
    if (data && data.metrics && Object.keys(data.metrics).length > 0) {
      hasBench = true;
      const desc = Object.entries(data.metrics)
        .map(([k, v]) => `${k} ${v}`)
        .join('，');
      lines.push(`- ${name}：${desc}（样本 ${data.sample_size ?? '-'}）`);
    }
  }
  if (!hasBench) lines.push('- 各模块 benchmark 尚未提交。');
  lines.push('');

  lines.push(
    '## 附录 C｜数据限制',
    '',
    '1. 原始数据时间偏斜，最近三个月占比高，趋势与环比需谨慎。',
    '2. 评论仅约 6.65% 显式提及品牌，多数品牌归属来自所属笔记继承。',
    '3. SKU 覆盖：笔记约 40.9%、评论约 4.5%，产品级结论不宜外推全量。',
    '4. 地域仅到省级（IP 属地），不能做城市级分析。',
    '5. 品类与品牌识别为词典/规则结果，存在边界误差，详见 `dataset/README.md`。',
    '',
    '---',
    '',
    '本报告由看板一键生成，数值随顶部筛选条件变化；跨报告比较前请确认数据版本一致。'
  );

  return lines.join('\n');
}

export function buildBrief(
  store: DataStore,
  docsSel: DocRecord[],
  params: FilterParams,
  issueBundle: IssueBundle,
  insight?: any
): string {
  const { mainBrand: main, competitors: comps, dateRange } = params;
  const mainDf = docsSel.filter((d) => d.brand_primary === main);
  const windowTxt = dateRange && dateRange.length === 2 ? `${dateRange[0]} 至 ${dateRange[1]}` : '全部时间';

  let sentTotal = 0;
  let sentNeg = 0;
  for (const d of mainDf) {
    const s = store.sentMap.get(d.doc_id);
    if (!s) continue;
    sentTotal++;
    if (s.sentiment === 'neg') sentNeg++;
  }
  const negShare = sentTotal > 0 ? sentNeg / sentTotal : null;

  const issues = issueBundle.issues;
  const top = issues[0] || null;

  const scope = new Set([main, ...comps]);
  const scopePairs = store.pairs.filter((p) => scope.has(p.brand_a) && scope.has(p.brand_b));
  let pairWins = 0;
  let pairLosses = 0;
  for (const p of scopePairs) {
    if (p.winner === 'a' || p.winner === 'b') {
      const winBrand = p.winner === 'a' ? p.brand_a : p.brand_b;
      if (winBrand === main) pairWins++;
      else pairLosses++;
    }
  }

  const headline = (insight?.headline || '').trim();
  const aiFindings = (insight?.findings || []).filter((f: any) => f?.claim);
  const aiActions = (insight?.actions || []).filter((a: any) => a?.action);
  const aiCaveats = (insight?.caveats || []).filter(Boolean);

  const oneParts: string[] = [];
  if (negShare !== null) oneParts.push(`负面占 ${fmtPct(negShare)}`);
  if (top) {
    oneParts.push(`首要问题是「${top.label}」（占负面 ${fmtPct(top.share)}，与竞品差 ${fmtSignedPp(top.vs_peer)} pp）`);
  } else if (negShare === null) {
    oneParts.push('情感与差评模块未交付，本简报仅含声量');
  }
  if (scopePairs.length > 0) {
    oneParts.push(`比较句中占优 ${pairWins} 条、落后 ${pairLosses} 条`);
  }

  const oneLine = headline
    ? `${headline}（AI 解读，数字已回查）`
    : `${main}本期 ${fmtInt(mainDf.length)} 条相关文档${oneParts.length ? '，' + oneParts.join('；') : ''}。`;

  const lines: string[] = [
    `# ${main} 舆情简报`,
    '',
    `> ${windowTxt}｜文档 ${fmtInt(docsSel.length)} 条｜主品牌 ${fmtInt(mainDf.length)} 条｜竞品 ${comps.length ? comps.join('、') : '未选'}`,
    '',
    `**一句话结论**：${oneLine}`,
    '',
    '## 三个数字',
    '',
    '| 指标 | 当前值 | 口径 |',
    '| --- | --- | --- |',
    `| 主品牌声量 | ${fmtInt(mainDf.length)} 条 | 筛选内 \`brand_primary == ${main}\` |`,
    negShare !== null
      ? `| 负面占比 | ${fmtPct(negShare)} | B 情感模块已分析 ${fmtInt(sentTotal)} 条 |`
      : '| 负面占比 | 待接入 | B 情感模块未交付 |',
  ];

  if (top) {
    lines.push(`| 首要问题占负面 | ${fmtPct(top.share)} | 差评归因，${fmtInt(issueBundle.negative_docs)} 条负面文档 |`);
  } else if (scopePairs.length > 0) {
    lines.push(`| 比较句占优 | ${pairWins} / ${scopePairs.length} 条 | C 比较句模块 |`);
  } else {
    lines.push('| 首要问题占负面 | 待接入 | 差评归因未形成问题清单 |');
  }

  lines.push('', '> 竞品差 pp = 该问题占负面文档比例 − 竞品均值，正值表示该问题相对更突出。', '', '## 三个问题' + (aiFindings.length ? '（AI 跨模块解读）' : ''), '');

  if (aiFindings.length > 0) {
    aiFindings.slice(0, 3).forEach((f: any, i: number) => {
      const ev = (f.evidence || []).join('、');
      const mod = f.module || '-';
      lines.push(`${i + 1}. ${f.claim}（${mod}${ev ? '｜' + ev : ''}）`);
    });
  } else if (issues.length > 0) {
    lines.push('| # | 问题 | 方面 | 占负面 | 竞品差 pp |', '| --- | --- | --- | ---: | ---: |');
    issues.slice(0, 3).forEach((r, i) => {
      lines.push(`| ${i + 1} | ${r.label} | ${r.aspect} | ${fmtPct(r.share)} | ${fmtSignedPp(r.vs_peer)} |`);
    });
  } else {
    lines.push('- 当前筛选未形成可归因问题清单。');
  }

  lines.push('', '## 三个动作' + (aiActions.length ? '（AI 解读）' : ''), '');
  if (aiActions.length > 0) {
    lines.push('| # | 动作 | 牵头 | 依据 |', '| --- | --- | --- | --- |');
    aiActions.slice(0, 3).forEach((a: any, i: number) => {
      lines.push(`| ${i + 1} | ${a.action} | ${a.owner || '-'} | ${a.based_on || '-'} |`);
    });
  } else if (issues.length > 0) {
    lines.push('| # | 动作 | 牵头 | 验证指标（当前值） |', '| --- | --- | --- | --- |');
    issues.slice(0, 3).forEach((r, i) => {
      const priority = r.severity >= 3 ? '优先' : '跟进';
      const metric = `占负面文档比例（当前 ${fmtPct(r.share)}）、与竞品差（当前 ${fmtSignedPp(r.vs_peer)} pp）`;
      lines.push(`| ${i + 1} | ${priority}处理「${r.label}」 | ${r.owner} | ${metric} |`);
    });
  } else {
    lines.push('- 暂无行动项。');
  }

  if (aiCaveats.length > 0) {
    lines.push('', '**边界说明**：' + aiCaveats.slice(0, 2).join('；'));
  }

  lines.push(
    '',
    '---',
    '',
    `完整分析见《${main}舆情决策简报》；本文所有指标与报告口径一致，数值随顶部筛选条件变化。`
  );

  return lines.join('\n');
}
