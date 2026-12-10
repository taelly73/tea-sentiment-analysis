import React from 'react';
import { marked } from 'marked';
import { Sparkles, X } from 'lucide-react';
import { AiInsightData } from '../types';

interface ReportModalProps {
  mode: 'report' | 'brief' | 'insight' | null;
  onClose: () => void;
  reportMd: string;
  briefMd: string;
  aiConfigured: boolean;
  aiLoading: boolean;
  aiData: AiInsightData | null;
  aiWarnings: string[];
  aiError: string;
  onGenerateInsight: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  mode,
  onClose,
  reportMd,
  briefMd,
  aiConfigured,
  aiLoading,
  aiData,
  aiWarnings,
  aiError,
  onGenerateInsight,
}) => {
  if (!mode) return null;

  const title =
    mode === 'report' ? '舆情决策简报预览' : mode === 'brief' ? '一页版简报预览' : 'AI 跨模块解读';

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose} aria-label="关闭">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {mode === 'report' && (
            <div
              className="markdown-body"
              dangerouslySetInnerHTML={{
                __html: marked.parse(reportMd, { async: false }) as string,
              }}
            />
          )}

          {mode === 'brief' && (
            <div
              className="markdown-body"
              dangerouslySetInnerHTML={{
                __html: marked.parse(briefMd, { async: false }) as string,
              }}
            />
          )}

          {mode === 'insight' && (
            <div>
              <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--muted)' }}>
                事实指标与归因由系统规则库计算，AI 负责跨模块比对、矛盾识别与优先级排序；数字与证据编号均会自动回查。
              </p>

              {aiConfigured ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={onGenerateInsight}
                  disabled={aiLoading}
                >
                  <Sparkles size={15} />
                  {aiLoading ? '正在生成决策解读…' : aiData ? '重新生成解读' : '生成跨模块解读'}
                </button>
              ) : (
                <div className="notice-info">
                  AI 跨模块解读服务当前未启用；系统规则生成的决策报告与一页简报可正常预览和导出。
                </div>
              )}

              {aiError && <div className="ai-warn">{aiError}</div>}

              {aiData && (
                <div style={{ marginTop: 18 }}>
                  <p style={{ margin: '0 0 12px', fontSize: 12.5, color: 'var(--muted)' }}>
                    解读结果已同步作为「决策摘要」写入完整报告，可通过预览或导出查看。
                  </p>

                  <div className="ai-brief">
                    {aiData.headline && (
                      <div className="ai-lead">
                        <span>核心判断</span>
                        <p>{aiData.headline}</p>
                      </div>
                    )}

                    <div className="ai-sec">关键发现</div>
                    {aiData.findings.length ? (
                      aiData.findings.map((f, i) => (
                        <div className="ai-item" key={i}>
                          <p>{f.claim}</p>
                          <div className="ai-meta">
                            {f.module && <span className="ai-tag">{f.module}</span>}
                            {f.evidence.map((e, idx) => (
                              <span className="ai-ev" key={`${e}-${idx}`}>
                                {idx > 0 || f.module ? `· ${e}` : e}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="ai-item">
                        <p>当前数据不足以形成关键发现。</p>
                      </div>
                    )}

                    <div className="ai-sec">跨模块矛盾</div>
                    {aiData.contradictions.length ? (
                      aiData.contradictions.map((c, i) => (
                        <div className="ai-item" key={i}>
                          <p>{c.claim}</p>
                          <div className="ai-meta">
                            {c.modules.length > 0 && (
                              <span className="ai-tag">{c.modules.join(' / ')}</span>
                            )}
                            {c.evidence.map((e, idx) => (
                              <span className="ai-ev" key={`${e}-${idx}`}>
                                · {e}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="ai-item">
                        <p>本次数据未发现明显的跨模块矛盾。</p>
                      </div>
                    )}

                    <div className="ai-sec">行动建议</div>
                    {aiData.actions.length ? (
                      aiData.actions.map((a, i) => (
                        <div className="ai-item" key={i}>
                          <p>{a.action}</p>
                          <div className="ai-meta">
                            {a.owner && <span className="ai-tag">建议责任方：{a.owner}</span>}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="ai-item">
                        <p>当前数据不足以给出行动建议。</p>
                      </div>
                    )}

                    {aiData.caveats.length > 0 && (
                      <>
                        <div className="ai-sec">样本与口径边界</div>
                        {aiData.caveats.map((c, i) => (
                          <div className="ai-item" key={i}>
                            <p>{c}</p>
                          </div>
                        ))}
                      </>
                    )}

                    {aiWarnings.length > 0 ? (
                      <div className="ai-warn">
                        校验提醒：{aiWarnings.map((w) => w.replace(/。$/, '')).join('；')}
                      </div>
                    ) : (
                      <div className="ai-ok">数字与证据编号已全部回查通过。</div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
