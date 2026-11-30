/**
 * Reject regular expressions that can backtrack catastrophically.
 *
 * Line-length caps do not help: `(a+)+$` against 28 characters already takes
 * ~22 seconds, and a 2000-character cap still lets an attacker (or an unlucky
 * model) freeze the main process. The only reliable defence in a single-threaded
 * runtime is to refuse the shape that causes it.
 *
 * This is a heuristic, not a proof. It catches the nested-quantifier and
 * overlapping-alternation shapes that account for essentially all real ReDoS, and
 * deliberately stays quiet about patterns that merely look complicated — a false
 * rejection would break a legitimate search.
 */

const MAX_PATTERN_LENGTH = 500;

/** Shapes that can backtrack exponentially. */
const RISKY: { re: RegExp; why: string }[] = [
  // A quantified group whose body itself contains a quantifier: (a+)+, (a*)*,
  // (\w+)*x, ((ab)+)+. The body may contain nested parentheses, so the match is
  // "an opening paren, anything, a quantifier, anything, a closing paren, then a
  // quantifier" — deliberately permissive, since a false negative here means a
  // frozen process.
  {
    re: /\([^()]*(?:\([^()]*\)[^()]*)*[+*?][^()]*\)\s*(?:[+*]|\{\d*,?\d*\})/,
    why: "quantified group containing a quantifier",
  },
  // Adjacent quantifiers over the same atom: a+a+, \d+\d+
  { re: /([\w\\]\^?)[+*]\s*\1[+*]/, why: "adjacent quantifiers" },
  // Alternation inside a quantified group where branches may overlap: (a|a)+
  { re: /\([^()]*\|[^()]*\)\s*(?:[+*]|\{\d*,?\d*\})/, why: "quantified alternation" },
  // A bounded repetition over an unbounded one: (.*a){20}, (a+){5}
  { re: /\([^()]*[+*][^()]*\)\s*\{\d/, why: "bounded repetition of an unbounded match" },
];

export type PatternCheck = { ok: true } | { ok: false; reason: string };

export function checkPattern(pattern: string): PatternCheck {
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return { ok: false, reason: `模式过长（${pattern.length} 字符，上限 ${MAX_PATTERN_LENGTH}）` };
  }

  for (const { re, why } of RISKY) {
    if (re.test(pattern)) {
      return {
        ok: false,
        reason:
          `这个模式可能触发灾难性回溯（${why}），会冻结搜索。` +
          "请改写为不含嵌套量词或重叠分支的形式。",
      };
    }
  }

  return { ok: true };
}

/**
 * Run a matcher under a wall-clock budget.
 *
 * Even an accepted pattern can be slow on adversarial input. Checking the clock
 * between lines bounds the damage without needing a worker thread; a single
 * pathological line is already excluded by the shape check.
 */
export function withinBudget(deadline: number): boolean {
  return Date.now() <= deadline;
}