"""供离线预测、模型评测和上传分析共享的口碑模型。"""
import re

import numpy as np
from scipy.sparse import vstack
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression

from .lexicon_v2 import ASPECTS, ASPECT_WORDS, NEGATIONS, NEG_WORDS, POS_WORDS, QUESTION_MARKS, TRAINABLE

S2I = {"pos": 1, "neu": 0, "neg": -1}
I2S = {value: key for key, value in S2I.items()}
ASAP_MAP = {
    "口味": ["Food#Taste"],
    "价格": ["Price#Level", "Price#Cost_effective", "Price#Discount"],
    "包装": ["Food#Appearance"],
    "服务": ["Service#Hospitality", "Service#Timely"],
    "门店": ["Service#Queue", "Location#Easy_to_find", "Location#Transportation",
             "Ambience#Decoration", "Ambience#Noise", "Ambience#Space"],
    "其他": ["Ambience#Sanitary"],
}
POS = [re.compile(re.escape(word), re.I) for word in sorted(POS_WORDS, key=len, reverse=True)]
NEG = [re.compile(re.escape(word), re.I) for word in sorted(NEG_WORDS, key=len, reverse=True)]


def clause_score(clause):
    score, hit, used = 0, False, [False] * len(clause)
    for words, sign in ((NEG, -1), (POS, 1)):
        for pattern in words:
            for match in pattern.finditer(clause):
                start, end = match.span()
                if any(used[start:end]):
                    continue
                used[start:end] = [True] * (end - start)
                previous = clause[max(0, start - 3):start]
                negated = any(word in previous for word in NEGATIONS) and not match.group().startswith(("不", "没"))
                score += -sign if negated else sign
                hit = True
    return score, hit


def lexicon_predict(text):
    text = str(text)
    aspects = dict.fromkeys(ASPECTS, -2)
    total = 0
    is_question = any(mark in text for mark in QUESTION_MARKS) and not re.search(r"[!！]", text)
    for clause in re.split(r"[,，。！!？?；;~～\s]+", text):
        if not clause:
            continue
        score, hit = clause_score(clause)
        total += score
        for aspect in ASPECTS:
            if any(word in clause for word in ASPECT_WORDS[aspect]):
                label = int(np.sign(score)) if hit else 0
                if aspects[aspect] == -2 or label != 0:
                    aspects[aspect] = label
    sentiment = 0 if is_question else int(np.sign(total))
    return sentiment, aspects


class TfidfModel:
    def __init__(self, asap=None, w=5, C=2.0):
        self.asap, self.w, self.C = asap, w, C

    def _vectorize(self, texts):
        corpus = list(texts)
        if self.asap is not None:
            corpus.extend(self.asap.text)
        self.vec = TfidfVectorizer(
            analyzer="char", ngram_range=(1, 3), min_df=2,
            max_features=100000, sublinear_tf=True,
        ).fit(corpus)
        X = self.vec.transform(texts)
        Xa = self.vec.transform(self.asap.text) if self.asap is not None else None
        return X, Xa

    def _fit_one(self, X, Xa, y, asap_col):
        weights = None
        if Xa is not None and asap_col is not None:
            X = vstack([Xa, X])
            y = np.r_[self.asap[asap_col].values, y]
            weights = np.r_[np.ones(Xa.shape[0]), np.full(len(y) - Xa.shape[0], self.w)]
        if len(set(y)) < 2:
            return ("const", y[0])
        return LogisticRegression(C=self.C, max_iter=3000, class_weight="balanced").fit(X, y, sample_weight=weights)

    def fit_sentiment(self, texts, sentiments):
        X, Xa = self._vectorize(texts)
        self.m_sent = self._fit_one(X, Xa, np.asarray(sentiments), "sent")
        return X, Xa

    def fit(self, texts, sentiments, aspect_labels):
        X, Xa = self.fit_sentiment(texts, sentiments)
        self.m_asp = {
            aspect: self._fit_one(X, Xa, aspect_labels[aspect].values, aspect if aspect in ASAP_MAP else None)
            for aspect in TRAINABLE
        }
        return self

    @staticmethod
    def _pred(model, X):
        if isinstance(model, tuple):
            return np.full(X.shape[0], model[1]), np.ones(X.shape[0])
        return model.predict(X), model.predict_proba(X).max(axis=1)

    def _predict_sentiment(self, X):
        if isinstance(self.m_sent, tuple):
            sentiment, confidence = self._pred(self.m_sent, X)
            return sentiment, sentiment.astype(float), confidence
        probabilities = self.m_sent.predict_proba(X)
        classes = list(self.m_sent.classes_)
        score = probabilities[:, classes.index(1)] - probabilities[:, classes.index(-1)]
        return self.m_sent.predict(X), score, probabilities.max(axis=1)

    def predict_sentiment(self, texts):
        return self._predict_sentiment(self.vec.transform(texts))

    def predict(self, texts):
        X = self.vec.transform(texts)
        sentiments, scores, confidence = self._predict_sentiment(X)
        aspects = {aspect: self._pred(self.m_asp[aspect], X)[0] for aspect in TRAINABLE}
        return sentiments, scores, confidence, aspects


def train_main_model(labels):
    if not {"text", "sentiment_gold"}.issubset(labels.columns):
        raise ValueError("labels_v2.csv 需要 text 和 sentiment_gold 两列。")
    texts = labels["text"].fillna("").astype(str)
    if texts.str.strip().eq("").any():
        raise ValueError("训练标签中的 text 列存在空白。")
    if set(labels["sentiment_gold"]) != set(S2I):
        raise ValueError("训练标签的 sentiment_gold 必须包含 pos、neu、neg 三类。")
    model = TfidfModel()
    model.fit_sentiment(texts, labels["sentiment_gold"].map(S2I))
    return model


def predict_aspects(text):
    if len(text) < 5:
        return {}
    _, aspects = lexicon_predict(text)
    return {aspect: I2S[label] for aspect, label in aspects.items() if label != -2}
