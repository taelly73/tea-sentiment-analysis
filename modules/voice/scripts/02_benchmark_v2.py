"""模块一 v2 方法对比（5 折交叉验证，按 sentiment 分层，种子 42）。
任务：文档级情感三分类（pos/neu/neg） + 方面检测（9 类，可训练的 7 类有标注） + 方面情感。
方法：SnowNLP / 词典 / TF-IDF+LR（只用奶茶）/ TF-IDF+LR（ASAP + 奶茶）。
BERT 版本见 06_bert_colab.py（需 GPU + HuggingFace）。
用法：python 02_benchmark_v2.py <data_dir> <out_dir>"""
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold
from snownlp import SnowNLP

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from modules.voice.scripts.sentiment_model import ASAP_MAP, ASPECTS, S2I, TRAINABLE, TfidfModel, lexicon_predict

DATA, OUT = sys.argv[1], sys.argv[2]

def load_asap(n=6000, seed=42):
    a = pd.read_csv(f"{DATA}/asap_train.csv").sample(n, random_state=seed)
    out = pd.DataFrame({"text": a.review.str.slice(0, 300)})
    for ours, subs in ASAP_MAP.items():
        m = a[subs].replace(-2, np.nan).mean(axis=1)
        out[ours] = np.where(m.isna(), -2, np.sign(m)).astype(int)
    out["sent"] = np.select([a.star <= 2, a.star == 3], [-1, 0], 1)
    return out

# ---------------- 评估 ----------------
def evaluate(gold, sent_pred, asp_pred):
    g = gold.sentiment_gold.map(S2I).values
    r = {"情感准确率": accuracy_score(g, sent_pred),
         "情感macroF1": f1_score(g, sent_pred, labels=[1, 0, -1], average="macro", zero_division=0)}
    gm = np.concatenate([(gold[a].values != -2) for a in TRAINABLE])
    pm = np.concatenate([(np.asarray(asp_pred[a]) != -2) for a in TRAINABLE])
    r["方面检测F1(7类)"] = f1_score(gm, pm, zero_division=0)
    ga = np.concatenate([gold[a].values for a in TRAINABLE]); pa = np.concatenate([np.asarray(asp_pred[a]) for a in TRAINABLE])
    r["方面情感macroF1"] = f1_score(ga[gm], pa[gm], labels=[1, 0, -1], average="macro", zero_division=0)
    for a in TRAINABLE:
        r[f"检测F1_{a}"] = f1_score(gold[a].values != -2, np.asarray(asp_pred[a]) != -2, zero_division=0)
    return r

if __name__ == "__main__" and len(sys.argv) == 3 and not sys.argv[0].endswith("03_predict_deliver.py"):
    lab = pd.read_csv(f"{OUT}/labels_v2.csv"); lab["text"] = lab.text.astype(str)
    lab["snow"] = lab.text.map(lambda t: SnowNLP(t).sentiments)
    lex = [lexicon_predict(t) for t in lab.text]
    lab["lex_sent"] = [x[0] for x in lex]
    for a in ASPECTS: lab[f"lex_{a}"] = [x[1][a] for x in lex]
    asap = load_asap()
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    rows, oof = [], {k: pd.Series(index=lab.index, dtype=float) for k in ["milk", "asap"]}
    for fold, (tr, te) in enumerate(skf.split(lab, lab.sentiment_gold)):
        T, E = lab.iloc[tr], lab.iloc[te]
        sn = np.where(E.snow < 0.4, -1, np.where(E.snow > 0.6, 1, 0))
        rows.append({"方法": "SnowNLP（0.4/0.6）", "fold": fold, **{k: v for k, v in evaluate(E, sn, {a: np.full(len(E), -2) for a in TRAINABLE}).items() if k.startswith("情感")}})
        rows.append({"方法": "词典 + 方面词", "fold": fold, **evaluate(E, E.lex_sent.values, {a: E[f"lex_{a}"].values for a in TRAINABLE})})
        for name, model in (("TF-IDF+LR（只用奶茶）", TfidfModel()), ("TF-IDF+LR（ASAP + 奶茶）", TfidfModel(asap=asap))):
            model.fit(T.text, T.sentiment_gold.map(S2I), T)
            s, score, conf, asp = model.predict(E.text)
            rows.append({"方法": name, "fold": fold, **evaluate(E, s, asp)})
        print("fold", fold, "done")
    cv = pd.DataFrame(rows); cv.to_csv(f"{OUT}/cv_folds.csv", index=False, encoding="utf-8-sig")
    order = ["SnowNLP（0.4/0.6）", "词典 + 方面词", "TF-IDF+LR（只用奶茶）", "TF-IDF+LR（ASAP + 奶茶）"]
    agg = cv.drop(columns="fold").groupby("方法").agg(["mean", "std"]).loc[order]
    agg.round(3).to_csv(f"{OUT}/cv_summary.csv", encoding="utf-8-sig")
    main_cols = ["情感准确率", "情感macroF1", "方面检测F1(7类)", "方面情感macroF1"]
    print(agg[main_cols].round(3).to_string())
    print(agg[[c for c in agg.columns.levels[0] if c.startswith("检测F1_")]].xs("mean", axis=1, level=1).round(2).to_string())
    # 多数类基线
    maj = (lab.sentiment_gold == "neu").mean()
    print("多数类（全猜 neu）准确率", round(maj, 3), " macroF1", round(f1_score(lab.sentiment_gold, ["neu"] * len(lab), average="macro"), 3))
