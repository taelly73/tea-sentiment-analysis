export interface BootstrapData {
  brands: string[];
  categories: string[];
  minDate: string;
  maxDate: string;
  defaultStartDate: string;
  manifest: { build_version?: string } | null;
  quality: {
    raw?: { notes_rows: number; comments_rows: number };
    output?: { documents: number };
    dictionary?: { brands?: number; products?: number; categories?: number };
    time?: { min?: string; max?: string; months?: number };
    brand_summary?: Array<{ brand: string; docs: number }>;
  } | null;
  totalDocsCount: number;
  recommendations: Record<string, { ranked: string[]; basis: string }>;
  aiConfigured: boolean;
}

export interface FilterState {
  mainBrand: string;
  competitors: string[];
  dateRange: [string, string];
  categories: string[];
  validOnly: boolean;
  docType: '全部' | '笔记' | '评论';
}

export interface AiInsightData {
  headline: string;
  findings: Array<{ claim: string; module: string; evidence: string[] }>;
  contradictions: Array<{ modules: string[]; claim: string; evidence: string[] }>;
  actions: Array<{ action: string; owner: string; based_on: string }>;
  caveats: string[];
}
