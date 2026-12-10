import { ASPECT_ORDER, DocRecord, SentimentRow } from './types.js';

export interface IssueRule {
  key: string;
  label: string;
  aspect: string;
  severity: number;
  owner: string;
  action: string;
  regex: RegExp;
}

export const ISSUE_RULES: IssueRule[] = [
  {
    key: 'food_safety',
    label: '异物 / 食品安全',
    aspect: '健康',
    severity: 3,
    owner: '品控与门店运营',
    action: '调取同批次原料与门店监控，24 小时内联系发帖用户核实；同步排查同城门店。',
    regex: /异物|头发|虫子|蟑螂|塑料|钢丝|玻璃|拉肚子|食品安全|变质|过期|发霉|馊|肠胃|肚子疼|医院/,
  },
  {
    key: 'quality_control',
    label: '品控不稳定',
    aspect: '口味',
    severity: 3,
    owner: '品控与研发',
    action: '抽样复核配方与出品克重，按门店/时段拆分差异，先锁定问题门店。',
    regex: /品控|不稳定|每次不一样|越来越难喝|变味|味道变了|不如以前|以前更好喝|偷工减料|兑水|水加多/,
  },
  {
    key: 'ingredients',
    label: '植脂末 / 添加物',
    aspect: '健康',
    severity: 3,
    owner: '研发与供应链',
    action: '核对配料表与供应商文件，统一对外口径；对有争议的原料做检测或替换评估。',
    regex: /植脂末|反式脂肪|奶精|添加剂|香精|科技与狠活|勾兑|粉末|奶精粉/,
  },
  {
    key: 'false_claim',
    label: '宣传与实物不符',
    aspect: '营销',
    severity: 3,
    owner: '市场与公关',
    action: '比对宣发素材与实物，暂停争议素材；对已购用户给出补偿或说明。',
    regex: /照骗|虚假|与实物不符|货不对板|诈骗|噱头|宣传.*(假|夸)|实物.*(差|小)|图片.*(骗|假)|和图片.*不一样/,
  },
  {
    key: 'hygiene',
    label: '门店卫生',
    aspect: '门店',
    severity: 3,
    owner: '门店运营',
    action: '按门店卫生检查表突击复核，拍整改前后对比；涉及异物按食安流程上报。',
    regex: /卫生|脏|苍蝇|虫子|蟑螂|异味|环境差|不干净|厕所|桌面/,
  },
  {
    key: 'service_attitude',
    label: '服务态度',
    aspect: '服务',
    severity: 2,
    owner: '门店运营',
    action: '调取门店服务记录与排班，按门店复盘；把该问题纳入店长周会。',
    regex: /态度|服务员|店员|爱答不理|凶|白眼|服务差|服务态度|不理人|甩脸|不耐烦/,
  },
  {
    key: 'queue_speed',
    label: '出餐慢 / 排队',
    aspect: '服务',
    severity: 2,
    owner: '门店运营',
    action: '按高峰时段看排队与出餐数据，评估排班、预制和点单流程。',
    regex: /排队|等很久|等了.*(分钟|小时)|出餐慢|取餐慢|点单慢|卡单|漏单|做错|少给|催单|等半天/,
  },
  {
    key: 'taste_bad',
    label: '难喝 / 怪味',
    aspect: '口味',
    severity: 2,
    owner: '研发',
    action: '拉取同产品/同门店差评，复核配方与原料批次；先做小范围盲测。',
    regex: /(?<!不)难喝|不好喝|喝不下去|yue|呕|恶心|怪味|香精味|苦涩|酸味|踩雷|雷品|哒咩|一言难尽/,
  },
  {
    key: 'taste_sweet',
    label: '太甜 / 甜腻',
    aspect: '口味',
    severity: 2,
    owner: '研发',
    action: '复核糖度档位与默认糖度，评估低糖选项和点单提示。',
    regex: /太甜|甜到|齁|甜腻|甜得|甜度太|三分糖.*甜|少糖.*甜|无糖.*甜|不耐甜|甜味太重|甜过头|(?<!不)腻/,
  },
  {
    key: 'taste_weak',
    label: '太淡 / 没味',
    aspect: '口味',
    severity: 2,
    owner: '研发',
    action: '复核茶底浓度、冰量和小料配比，抽检出杯一致性。',
    regex: /太淡|没味|寡淡|像水|不浓|茶味淡|奶味淡|味道淡|没茶味|没奶味|水一样/,
  },
  {
    key: 'caffeine',
    label: '失眠 / 咖啡因',
    aspect: '健康',
    severity: 2,
    owner: '研发与市场',
    action: '核对咖啡因含量与饮用提示，评估在菜单标注咖啡因/建议饮用时间。',
    regex: /失眠|睡不着|心悸|心慌|咖啡因|亢奋|睁眼到|睡不着觉/,
  },
  {
    key: 'packaging',
    label: '漏洒 / 包装破损',
    aspect: '包装',
    severity: 2,
    owner: '供应链与外卖运营',
    action: '抽检封口与杯盖，和外卖平台核对破损赔付流程。',
    regex: /漏了|洒了|漏出|撒了|破损|包装差|封口|杯子变形|压扁|漏杯|洒一身|袋子破/,
  },
  {
    key: 'delivery',
    label: '配送融化 / 保温差',
    aspect: '包装',
    severity: 2,
    owner: '外卖运营',
    action: '测试不同配送时长的温度与融化情况，调整保温/冰袋方案。',
    regex: /化了|冰化|不保温|配送慢|外卖.*(化|洒|漏)|送到.*(化|温)|骑手/,
  },
  {
    key: 'franchise',
    label: '加盟 / 招商争议',
    aspect: '品牌',
    severity: 2,
    owner: '品牌与招商',
    action: '区分真实加盟咨询与负面舆情，准备统一问答；不在公开评论区争执。',
    regex: /加盟|割韭菜|代理|开店|创业|韭菜/,
  },
  {
    key: 'brand_trust',
    label: '品牌信任 / 脱粉',
    aspect: '品牌',
    severity: 2,
    owner: '品牌与公关',
    action: '梳理近期触发失望的具体事件，做一次公开回应或产品改进说明。',
    regex: /失望|再也不|脱粉|抵制|塌房|信任|心寒|取关|拉黑|劝退|粉转黑|路转黑/,
  },
  {
    key: 'price',
    label: '贵 / 涨价',
    aspect: '价格',
    severity: 1,
    owner: '定价与产品',
    action: '拉取涨价前后对比与竞品价格带，评估套餐/优惠或分量调整。',
    regex: /太贵|好贵|贵死|贵了|有点贵|越来越贵|涨价|价格高|不值|性价比|消费不起|钱包|喝不起|贵得/,
  },
  {
    key: 'portion',
    label: '分量少 / 缩水',
    aspect: '价格',
    severity: 1,
    owner: '产品与门店',
    action: '复核杯型与出品克重，检查是否存在少料/不满杯。',
    regex: /分量少|量少|越来越少|杯子小|半杯|缩水|不满杯|偷工减料|料少/,
  },
  {
    key: 'ice',
    label: '冰量 / 化水',
    aspect: '口味',
    severity: 1,
    owner: '门店与研发',
    action: '复核默认冰量与非冰选项，减少化水导致的体验落差。',
    regex: /冰太多|冰块多|去冰|少冰|化水|化了|不冰|温的|常温|冰量|冰块/,
  },
  {
    key: 'topping',
    label: '小料口感',
    aspect: '口味',
    severity: 1,
    owner: '研发与门店',
    action: '复核小料煮制时间与保存时限，抽检口感。',
    regex: /珍珠硬|珍珠夹生|小料少|小料硬|椰果|布丁|麻薯|芋泥|西米|波霸|料少|料越来越|嚼不动/,
  },
  {
    key: 'sugar_heat',
    label: '糖分 / 热量',
    aspect: '健康',
    severity: 1,
    owner: '研发与市场',
    action: '补充热量与糖分信息，评估低卡/代糖选项。',
    regex: /热量|发胖|长胖|糖分|卡路里|减肥|胖了|碳水|减脂/,
  },
  {
    key: 'collab',
    label: '联名 / 周边',
    aspect: '营销',
    severity: 1,
    owner: '市场',
    action: '复核周边库存与兑换规则，提前说明限量，减少抢不到的情绪。',
    regex: /联名|周边|限定|抢不到|黄牛|徽章|贴纸|纸袋|杯子.*(丑|难抢)/,
  },
  {
    key: 'ads',
    label: '广告 / 营销过多',
    aspect: '营销',
    severity: 1,
    owner: '市场',
    action: '区分自然讨论与投放内容，降低同质化种草密度。',
    regex: /广告|营销|推广|刷屏|软广|水军|种草文/,
  },
  {
    key: 'store_closed',
    label: '闭店 / 买不到',
    aspect: '门店',
    severity: 1,
    owner: '渠道运营',
    action: '核对门店状态与替代门店，更新地图和外卖平台信息。',
    regex: /关门|倒闭|闭店|附近没有|买不到|下架|停售|撤店|关店/,
  },
];

export interface IssueRow {
  key: string;
  label: string;
  aspect: string;
  severity: number;
  owner: string;
  action: string;
  mentions: number;
  docs: number;
  share: number;
  likes: number;
  score: number;
  vs_peer: number;
}

export interface IssueExample {
  doc_id: string;
  date: string;
  region: string;
  products: string;
  categories: string;
  likes: number;
  text: string;
}

export interface IssueBundle {
  brand: string;
  negative_docs: number;
  sentence_count: number;
  issues: IssueRow[];
  examplesByKey: Record<string, IssueExample[]>;
  warning: string;
}

function splitSentences(text: string): string[] {
  const normalized = (text || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const parts: string[] = [];
  for (const partRaw of normalized.split(/[。！？!?；;\n\r]+/)) {
    const part = partRaw.replace(/^[\s\-—·]+|[\s\-—·]+$/g, '');
    if (part.length < 6) continue;
    if (part.length <= 180) {
      parts.push(part);
    } else {
      for (const subRaw of part.split(/[，,、]+/)) {
        const sub = subRaw.replace(/^[\s\-—·]+|[\s\-—·]+$/g, '');
        if (sub.length >= 6 && sub.length <= 180) {
          parts.push(sub);
        }
      }
    }
  }
  return parts;
}

export function analyzeIssues(
  docs: DocRecord[],
  sentMap: Map<string, SentimentRow>,
  brand: string,
  competitors: string[] = []
): IssueBundle {
  const comps = competitors.filter((b) => b && b !== brand);
  const negDocs = docs.filter((d) => {
    const s = sentMap.get(d.doc_id);
    return s && s.sentiment === 'neg';
  });

  if (negDocs.length === 0) {
    return {
      brand,
      negative_docs: 0,
      sentence_count: 0,
      issues: [],
      examplesByKey: {},
      warning: '当前筛选下没有可分析的负面文档。',
    };
  }

  const mainNeg = negDocs.filter((d) => d.brand_primary === brand);
  if (mainNeg.length === 0) {
    return {
      brand,
      negative_docs: 0,
      sentence_count: 0,
      issues: [],
      examplesByKey: {},
      warning: '负面文档里没有提取到可归因的问题句。',
    };
  }

  interface HitSentence {
    doc_id: string;
    brand: string;
    date: string;
    text: string;
    likes: number;
    region: string;
    products: string;
    categories: string;
    keys: string[];
  }

  const allBrandNegCounts = new Map<string, number>();
  for (const d of negDocs) {
    allBrandNegCounts.set(d.brand_primary, (allBrandNegCounts.get(d.brand_primary) || 0) + 1);
  }

  const hits: HitSentence[] = [];
  for (const d of negDocs) {
    if (d.brand_primary !== brand && !comps.includes(d.brand_primary)) continue;
    for (const s of splitSentences(d.text_clean)) {
      const keys: string[] = [];
      for (const rule of ISSUE_RULES) {
        if (rule.regex.test(s)) keys.push(rule.key);
      }
      if (keys.length > 0) {
        hits.push({
          doc_id: d.doc_id,
          brand: d.brand_primary,
          date: d.date,
          text: s,
          likes: d.likes,
          region: d.ip_region,
          products: d.products,
          categories: d.categories,
          keys,
        });
      }
    }
  }

  const mainHits = hits.filter((h) => h.brand === brand);
  if (mainHits.length === 0) {
    return {
      brand,
      negative_docs: mainNeg.length,
      sentence_count: 0,
      issues: [],
      examplesByKey: {},
      warning: '负面文档里没有提取到可归因的问题句。',
    };
  }

  const issues: IssueRow[] = [];
  const examplesByKey: Record<string, IssueExample[]> = {};

  for (const rule of ISSUE_RULES) {
    const sub = mainHits.filter((h) => h.keys.includes(rule.key));
    if (sub.length === 0) continue;

    const docIds = new Set<string>();
    let likesSum = 0;
    const seenDocLikes = new Set<string>();
    for (const item of sub) {
      docIds.add(item.doc_id);
      if (!seenDocLikes.has(item.doc_id)) {
        seenDocLikes.add(item.doc_id);
        likesSum += item.likes;
      }
    }
    const share = docIds.size / mainNeg.length;

    let vsPeer = 0;
    if (comps.length > 0) {
      const peerShares: number[] = [];
      for (const c of comps) {
        const cNegCount = allBrandNegCounts.get(c) || 0;
        if (cNegCount === 0) {
          peerShares.push(0);
          continue;
        }
        const cDocIds = new Set(hits.filter((h) => h.brand === c && h.keys.includes(rule.key)).map((h) => h.doc_id));
        peerShares.push(cDocIds.size / cNegCount);
      }
      const peerMean = peerShares.reduce((a, b) => a + b, 0) / peerShares.length;
      vsPeer = (share - peerMean) * 100;
    }

    const seenTexts = new Set<string>();
    const examples = sub
      .slice()
      .sort((a, b) => b.likes - a.likes || b.date.localeCompare(a.date))
      .filter((item) => {
        if (seenTexts.has(item.text)) return false;
        seenTexts.add(item.text);
        return true;
      })
      .slice(0, 6)
      .map((item) => ({
        doc_id: item.doc_id,
        date: item.date,
        region: item.region,
        products: item.products,
        categories: item.categories,
        likes: item.likes,
        text: item.text,
      }));

    examplesByKey[rule.key] = examples;
    issues.push({
      key: rule.key,
      label: rule.label,
      aspect: rule.aspect,
      severity: rule.severity,
      owner: rule.owner,
      action: rule.action,
      mentions: sub.length,
      docs: docIds.size,
      share,
      likes: likesSum,
      score: sub.length * rule.severity,
      vs_peer: vsPeer,
    });
  }

  issues.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.mentions !== a.mentions) return b.mentions - a.mentions;
    return ASPECT_ORDER.indexOf(a.aspect as any) - ASPECT_ORDER.indexOf(b.aspect as any);
  });

  const warning = mainNeg.length < 20 ? `当前筛选下负面文档只有 ${mainNeg.length} 条，问题清单仅供粗看。` : '';

  return {
    brand,
    negative_docs: mainNeg.length,
    sentence_count: mainHits.length,
    issues,
    examplesByKey,
    warning,
  };
}
