import React, { useEffect, useState } from 'react';
import { marked } from 'marked';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface VoiceArtifacts {
  findingsMd: string;
  sensitivity: Array<Record<string, string>>;
  aspectNet: Array<{
    brand: string;
    aspect: string;
    mentions: number;
    net: number;
    others_avg: number;
    reliable: boolean;
  }>;
}

export const VoiceArtifactsPanel: React.FC = () => {
  const [data, setData] = useState<VoiceArtifacts | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/modules/voice/artifacts')
      .then((r) => r.json())
      .then(setData)
      .catch(() => {});
  }, []);

  if (!data) return null;

  const toggle = (k: string) => setOpenKey((prev) => (prev === k ? null : k));

  return (
    <div className="panel-stack" style={{ marginTop: 22 }}>
      <div className="section-subhead">
        <h3>口碑模块补充交付物</h3>
        <span>离线固定分析产物，内容不随顶部动态筛选变化</span>
      </div>

      {data.findingsMd && (
        <div className="expander">
          <button type="button" className="expander-header" onClick={() => toggle('findings')}>
            <span>方法说明与阶段性结论</span>
            {openKey === 'findings' ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
          </button>
          {openKey === 'findings' && (
            <div
              className="expander-body markdown-body"
              dangerouslySetInnerHTML={{
                __html: marked.parse(data.findingsMd, { async: false }) as string,
              }}
            />
          )}
        </div>
      )}

      {data.sensitivity.length > 0 && (
        <div className="expander">
          <button type="button" className="expander-header" onClick={() => toggle('sensitivity')}>
            <span>品牌归属口径敏感性对照</span>
            {openKey === 'sensitivity' ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
          </button>
          {openKey === 'sensitivity' && (
            <div className="expander-body">
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      {Object.keys(data.sensitivity[0]).map((col) => (
                        <th key={col}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.sensitivity.map((row, idx) => (
                      <tr key={idx}>
                        {Object.values(row).map((val, cIdx) => (
                          <td key={cIdx}>{val}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {data.aspectNet.length > 0 && (
        <div className="expander">
          <button type="button" className="expander-header" onClick={() => toggle('aspect')}>
            <span>方面净好评率明细表</span>
            {openKey === 'aspect' ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
          </button>
          {openKey === 'aspect' && (
            <div className="expander-body">
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>品牌</th>
                      <th>方面</th>
                      <th className="num">提及数</th>
                      <th className="num">净情感</th>
                      <th className="num">同行均值</th>
                      <th>样本可靠度</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.aspectNet.map((r, idx) => (
                      <tr key={idx}>
                        <td>{r.brand}</td>
                        <td>{r.aspect}</td>
                        <td className="num">{r.mentions.toLocaleString()}</td>
                        <td className="num">{r.net.toFixed(3)}</td>
                        <td className="num">{r.others_avg.toFixed(3)}</td>
                        <td>
                          <span className={`status-mark ${r.reliable ? 'status-pos' : 'status-neu'}`}>
                            {r.reliable ? '可靠' : '样本偏少'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
