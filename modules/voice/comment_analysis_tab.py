"""Streamlit 的评论导入、模型推断和结果展示。"""
from hashlib import sha256
from pathlib import Path

import pandas as pd
import plotly.express as px
import streamlit as st

from . import comment_analysis as analysis
from .scripts.sentiment_model import ASPECTS, train_main_model

VOICE_DIR = Path(__file__).resolve().parent
LABELS_PATH = VOICE_DIR / "experiment" / "labels_v2.csv"
SAMPLE_PATH = VOICE_DIR / "examples" / "sample_comments.csv"
# 与看板外壳 / 模块报告同一套配色（深绿 = 正面，灰绿 = 中性，砖红 = 负面）
COLORS = {"正面": "#1e6749", "中性": "#9aa59c", "负面": "#b5524c"}
TABLE_WIDTH = {"width": "stretch"} if hasattr(st, "iframe") else {"use_container_width": True}
REVIEW_PAGE = "new_comment_review_page"
ORIGINAL_ORDER = "原始行序"
REVIEW_FILTERS = {
    name: f"new_comment_review_{name}"
    for name in ("keyword", "sentiment", "aspect", "aspect_sentiment", "sort")
}
REVIEW_SORTS = {ORIGINAL_ORDER: None, "模型置信度从低到高": analysis.CONFIDENCE}


@st.cache_resource
def _load_model(labels_path, version):
    labels = pd.read_csv(labels_path, dtype=str, keep_default_na=False)
    model = train_main_model(labels)
    sources = set(labels.get("label_source", pd.Series(dtype=str)))
    source = "项目训练标注"
    if sources == {"claude_prelabel_v1_mapped"}:
        source = "临时预标注"
    elif "claude_prelabel_v1_mapped" in sources:
        source = "包含临时预标注"
    return model, len(labels), source


def _build_result(rows, export, label_count, label_source):
    mentions = analysis.aspect_mentions(rows)
    return {
        "rows": rows,
        "counts": rows[analysis.SENTIMENT].value_counts().reindex(COLORS, fill_value=0),
        "status_counts": rows[analysis.STATUS].value_counts(),
        "mentions": mentions,
        "aspect_summary": analysis.summarize_aspects(mentions),
        "export": export,
        "label_count": label_count,
        "label_source": label_source,
    }


def _show_overview(result, filename, sheet, column):
    rows = result["rows"]
    counts = result["counts"]
    valid_count = counts.sum()
    batch_source = f"{filename} / {sheet}" if sheet is not None else filename
    st.subheader("分析结果")
    st.caption(f"{batch_source} · 正文列「{column}」 · 训练数据 {result['label_count']:,} 条（{result['label_source']}）")
    total, analyzed, skipped, negative = st.columns(4)
    total.metric("导入", f"{len(rows):,} 条")
    analyzed.metric("已分析", f"{valid_count:,} 条")
    skipped.metric("跳过", f"{len(rows) - valid_count:,} 条")
    negative.metric("整体负面占比", f"{counts['负面'] / valid_count:.1%}" if valid_count else "—",
                    help="负面评论数除以已分析评论数。")
    skip_reasons = [
        f"{status} {count:,} 条" for status, count in result["status_counts"].items() if status != analysis.ANALYZED
    ]
    if skip_reasons:
        st.caption("跳过原因　" + " · ".join(skip_reasons))
    if not valid_count:
        st.info("这一列没有可分析的评论。请检查明细中的跳过原因，或换一列再试。")
        return

    distribution = counts.rename("评论数").rename_axis("情感").reset_index()
    distribution["占比"] = distribution["评论数"] / valid_count
    figure = px.bar(
        distribution, x="情感", y="评论数", color="情感", text="占比",
        color_discrete_map=COLORS, category_orders={"情感": list(COLORS)},
    )
    figure.update_traces(texttemplate="%{text:.1%}", hovertemplate="%{x}：%{y:,} 条（%{text:.1%}）")
    figure.update_layout(
        showlegend=False, height=270, margin=dict(l=10, r=10, t=12, b=10), xaxis_title=None,
        template="plotly_white", paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="#fffefa",
        font=dict(family="Noto Sans SC, PingFang SC, sans-serif", color="#232e28"),
    )
    figure.update_yaxes(gridcolor="#e8ede6")
    st.markdown("**整体情感分布**")
    st.plotly_chart(figure, **TABLE_WIDTH)

    if not result["aspect_summary"].empty:
        st.markdown("**各方面口碑**")
        st.caption("按负面提及数排序。负面占比按各方面的提及数计算，同一条评论可以提及多个方面。")
        st.dataframe(
            result["aspect_summary"], **TABLE_WIDTH,
            column_config={"负面占比": st.column_config.NumberColumn(format="percent")},
        )


def _set_review_page(page):
    st.session_state[REVIEW_PAGE] = page


def _reset_review():
    st.session_state[REVIEW_FILTERS["keyword"]] = ""
    for name in ("sentiment", "aspect", "aspect_sentiment"):
        st.session_state[REVIEW_FILTERS[name]] = analysis.ALL
    st.session_state[REVIEW_FILTERS["sort"]] = ORIGINAL_ORDER
    _set_review_page(1)


def _show_review(result, filename, frame, column):
    rows = result["rows"]
    original_text = frame[column]
    st.subheader("评论复核")
    keyword = st.text_input(
        "搜索评论原文", placeholder="输入关键词，按 Enter 搜索", key=REVIEW_FILTERS["keyword"],
        on_change=_set_review_page, args=(1,),
    ).strip()
    sentiment_col, aspect_col, tone_col, sort_col = st.columns(4)
    sentiment = sentiment_col.selectbox(
        "筛选情感或状态", [analysis.ALL, *COLORS, analysis.SKIPPED], key=REVIEW_FILTERS["sentiment"],
        on_change=_set_review_page, args=(1,),
    )
    aspect = aspect_col.selectbox(
        "筛选方面", [analysis.ALL, *ASPECTS], key=REVIEW_FILTERS["aspect"],
        on_change=_set_review_page, args=(1,),
    )
    tone = tone_col.selectbox(
        "方面情感", [analysis.ALL, *COLORS], key=REVIEW_FILTERS["aspect_sentiment"],
        on_change=_set_review_page, args=(1,), help="同时选择方面和方面情感时，只匹配该方面的评价。",
    )
    order = sort_col.selectbox(
        "复核顺序", list(REVIEW_SORTS), key=REVIEW_FILTERS["sort"], on_change=_set_review_page, args=(1,),
        help="可优先核对模型置信度较低的评论。置信度为模型给出的最高分类概率。",
    )
    st.button("重置筛选", on_click=_reset_review)

    signature = (keyword, sentiment, aspect, tone, order)
    if result.get("review_signature") != signature:
        result["review_rows"] = analysis.filter_comments(
            rows, original_text, result["mentions"], keyword=keyword, sentiment=sentiment,
            aspect=aspect, aspect_sentiment=tone, sort_column=REVIEW_SORTS[order],
        )
        result["review_signature"] = signature
        result.pop("review_export", None)
    filtered = result["review_rows"]
    st.caption(f"筛选后 {len(filtered):,} 条 / 本批 {len(rows):,} 条。上方概览统计本批全部评论。")
    nav = st.columns([2, 2, 1, 1], vertical_alignment="bottom")
    page_size = nav[0].selectbox(
        "每页条数", [25, 50, 100], key="new_comment_review_page_size", on_change=_set_review_page, args=(1,),
    )
    if filtered.empty:
        st.info("没有符合条件的评论，可以调整关键词或重置筛选。")
    else:
        page_count = (len(filtered) + page_size - 1) // page_size
        page = nav[1].number_input("页码", min_value=1, max_value=page_count, key=REVIEW_PAGE)
        nav[2].button("上一页", disabled=page <= 1, on_click=_set_review_page, args=(page - 1,))
        nav[3].button("下一页", disabled=page >= page_count, on_click=_set_review_page, args=(page + 1,))
        start = (page - 1) * page_size
        detail = filtered.iloc[start:start + page_size].copy()
        detail.insert(1, "评论原文", original_text.loc[detail.index])
        st.caption(f"第 {page:,} / {page_count:,} 页 · 显示第 {start + 1:,}–{start + len(detail):,} 条")
        st.dataframe(
            detail, hide_index=True, height=400, **TABLE_WIDTH,
            column_config={
                analysis.SCORE: st.column_config.NumberColumn(format="%.3f"),
                analysis.CONFIDENCE: st.column_config.NumberColumn(format="percent"),
                "评论原文": st.column_config.TextColumn(width="large"),
            },
        )

    all_download, filtered_download = st.columns(2)
    stem = Path(filename).stem
    all_download.download_button(
        "下载全部逐条结果", result["export"], f"{stem}_评论分析.csv", mime="text/csv", on_click="ignore",
    )
    if not filtered.empty and not filtered.index.equals(rows.index):
        if "review_export" not in result and filtered_download.button("生成筛选结果 CSV"):
            with st.spinner("正在生成筛选结果…"):
                result["review_export"] = analysis.results_csv(frame.loc[filtered.index], filtered)
        if "review_export" in result:
            filtered_download.download_button(
                f"下载筛选结果（{len(filtered):,} 条）", result["review_export"], f"{stem}_筛选结果.csv",
                mime="text/csv", on_click="ignore",
            )


@st.fragment
def render_comment_analysis():
    st.subheader("导入评论")
    st.caption("整体情感使用口碑模块的 TF-IDF＋逻辑回归，方面情感使用同一模块的词典。")
    source = st.radio("评论来源", ["上传文件", "使用演示数据"], horizontal=True, key="new_comment_source")
    if source == "使用演示数据":
        data = SAMPLE_PATH.read_bytes()
        filename = SAMPLE_PATH.name
        st.download_button("下载演示 CSV", data, filename, mime="text/csv", on_click="ignore")
    else:
        uploaded = st.file_uploader(
            "上传评论文件", type=["csv", "xlsx"], key="new_comment_upload",
            help=f"第一行放列名，每行一条评论。最多 {analysis.MAX_FILE_MB} MB、{analysis.MAX_ROWS:,} 行。",
        )
        if uploaded is None or uploaded.size > analysis.MAX_FILE_MB * 1024**2:
            st.session_state.pop("new_comment_file", None)
            st.session_state.pop("new_comment_result", None)
            if uploaded is not None:
                st.error(f"单个文件最大支持 {analysis.MAX_FILE_MB} MB。")
            return
        data = uploaded.getvalue()
        filename = uploaded.name

    suffix = Path(filename).suffix.lower()
    file_id = (source, sha256(data).hexdigest(), suffix)
    try:
        loaded = st.session_state.get("new_comment_file")
        if not loaded or loaded["id"] != file_id:
            st.session_state.pop("new_comment_result", None)
            loaded = {"id": file_id}
            if suffix == ".xlsx":
                with analysis.open_workbook(data) as workbook:
                    loaded["sheets"] = workbook.sheet_names
            st.session_state["new_comment_file"] = loaded

        sheet = None
        if suffix == ".xlsx":
            sheet = st.selectbox("工作表", loaded["sheets"], key=f"new_comment_sheet_{file_id[1]}")
        if "table" not in loaded or loaded["sheet"] != sheet:
            st.session_state.pop("new_comment_result", None)
            loaded["table"] = analysis.read_comment_table(data, suffix, sheet)
            loaded["sheet"] = sheet
    except (ValueError, OSError, ImportError, SyntaxError, KeyError) as error:
        st.error(f"文件读取失败。请检查格式、表头或工作表后重新上传。{error}")
        return

    frame = loaded["table"]
    options = list(frame.columns)
    guess = analysis.guess_text_column(options)
    column = st.selectbox(
        "选择评论文本列", options, index=options.index(guess) if guess is not None else None,
        placeholder="请选择包含评论正文的列", key=f"new_comment_column_{file_id[1]}_{sheet}",
    )
    if column is None:
        st.info("请选择评论正文所在的列，再确认预览。")
        return
    st.caption(f"共读取 {len(frame):,} 行。请确认下面是要分析的评论。")
    st.dataframe(frame[[column]].head(5), hide_index=True, **TABLE_WIDTH)

    if st.button("开始分析", type="primary"):
        st.session_state.pop("new_comment_result", None)
        progress = st.progress(0.0, text="正在清洗评论…")

        def update_progress(done, count):
            if count:
                progress.progress(0.1 + 0.8 * done / count, text=f"正在分析有效评论 · {done:,} / {count:,} 条")

        try:
            cleaned = analysis.prepare_comments(frame[column])
            progress.progress(0.1, text="正在准备项目模型…")
            stats = LABELS_PATH.stat()
            model, label_count, label_source = _load_model(str(LABELS_PATH), (stats.st_mtime_ns, stats.st_size))
            rows = analysis.analyze_comments(cleaned, model, on_progress=update_progress)
            progress.progress(0.95, text="正在汇总结果并生成全量 CSV…")
            result = _build_result(rows, analysis.results_csv(frame, rows), label_count, label_source)
            _reset_review()
            st.session_state["new_comment_result"] = (column, result)
        except (ValueError, OSError, ImportError) as error:
            st.error(f"模型运行失败，请检查口碑模块的训练表和依赖。{error}")
        finally:
            progress.empty()

    saved = st.session_state.get("new_comment_result")
    if saved is not None and saved[0] == column:
        result = saved[1]
        if isinstance(result, tuple):
            result = _build_result(*result)
            st.session_state["new_comment_result"] = (column, result)
        _show_overview(result, filename, sheet, column)
        _show_review(result, filename, frame, column)
