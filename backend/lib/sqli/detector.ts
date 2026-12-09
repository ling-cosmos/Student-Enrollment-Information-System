// SQL injection detector: a TypeScript port of the tuned model from the 3rd Laboratory Exam
// (TfidfVectorizer(analyzer="char", ngram_range=(1, 6), min_df=2) + LinearSVC(C=10)).
// model.json is generated from tuned_linear_svm.joblib; the confidence uses Platt scaling
// fitted on out-of-fold training scores, so it reads as "probability that this is an attack".

export type SqliModel = {
  ngram_range: [number, number];
  intercept: number;
  platt: { a: number; b: number };
  terms: string[];
  idf: number[];
  coef: number[];
};

export type Verdict = {
  isAttack: boolean;   // same decision rule as the notebook: SVM score > 0
  score: number;       // raw SVM decision score
  confidence: number;  // calibrated probability (0-1) that the text is an SQL injection
};

// scikit-learn's char analyzer collapses runs of 2+ whitespace characters into one space
const WHITESPACE_RUN = /[\s\x1c-\x1f\x85]{2,}/gu;

export function createDetector(model: SqliModel) {
  const index = new Map<string, number>();
  model.terms.forEach((term, i) => index.set(term, i));
  const [minN, maxN] = model.ngram_range;
  const { a, b } = model.platt;

  return function detect(text: string): Verdict {
    const chars = Array.from(text.toLowerCase().replace(WHITESPACE_RUN, " "));
    const counts = new Map<number, number>();
    for (let n = minN; n <= Math.min(maxN, chars.length); n++) {
      for (let i = 0; i + n <= chars.length; i++) {
        const id = index.get(chars.slice(i, i + n).join(""));
        if (id !== undefined) counts.set(id, (counts.get(id) ?? 0) + 1);
      }
    }
    // TF-IDF (raw count x idf), L2-normalized, then the linear SVM: score = w . x + b
    let dot = 0;
    let norm = 0;
    for (const [id, count] of counts) {
      const value = count * model.idf[id];
      dot += value * model.coef[id];
      norm += value * value;
    }
    const score = (norm > 0 ? dot / Math.sqrt(norm) : 0) + model.intercept;
    const confidence = 1 / (1 + Math.exp(-(a * score + b)));
    return { isAttack: score > 0, score, confidence };
  };
}

// Fields that are never scanned: passwords may legally contain quotes or "--",
// and they must never be copied into an alert.
const SKIPPED_FIELDS = /pass(word)?|token|secret/i;
const MAX_TEXT = 5000;

export type Finding = Verdict & { field: string; value: string };

// Walks query parameters and a JSON body and returns the most suspicious text value.
export function scanValues(detect: (text: string) => Verdict, entries: Iterable<[string, unknown]>): Finding | null {
  let worst: Finding | null = null;
  const visit = (field: string, value: unknown, depth: number) => {
    if (depth > 5 || SKIPPED_FIELDS.test(field)) return;
    if (typeof value === "string") {
      const text = value.trim().slice(0, MAX_TEXT);
      if (!text) return;
      const verdict = detect(text);
      if (!worst || verdict.score > worst.score) worst = { ...verdict, field, value: text };
    } else if (Array.isArray(value)) {
      value.forEach((item, i) => visit(`${field}[${i}]`, item, depth + 1));
    } else if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) visit(field ? `${field}.${key}` : key, item, depth + 1);
    }
  };
  for (const [field, value] of entries) visit(field, value, 0);
  return worst;
}
