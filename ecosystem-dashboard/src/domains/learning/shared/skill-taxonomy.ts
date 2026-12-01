/**
 * Canonical Skill Taxonomy — single source of truth for skill-code resolution.
 *
 * The platform historically grew four overlapping skill-code namespaces:
 *   1. Content-item leaf codes (phase1-starter-content.ts) — e.g.
 *      `math.multiplication.equal_groups`, `reading.comp.literal`. These are the
 *      ONLY codes that `LearningPhase1Service.listContent({ skillCode })` matches
 *      (exact `skill_code =`), so they are the authoritative practice targets.
 *   2. Phase-0 skill registry codes (phase0-seed-data.ts) — mastery definitions
 *      and prerequisites (e.g. `math.number.place_value_100`).
 *   3. Curriculum-lab codes (curriculum-labs.ts) — e.g. `math.addsub.within_100`.
 *   4. Parent-facing coarse codes (ParentGoalManager / ParentAssignmentManager /
 *      goal-scorecard) — e.g. `math.multiplication`, `reading.vocabulary`.
 *
 * Because the planner ultimately resolves objectives to content via `listContent`,
 * a parent goal on `math.multiplication` produced a synthesized objective that was
 * dropped for lack of matching content — the steering loop was silently broken.
 *
 * This module defines parent-facing GROUPS that each expand to a set of
 * content-backed LEAF codes, plus a legacy ALIAS table so codes already persisted
 * in the DB (goals, assignments, scorecards) keep resolving. `expandSkillCodes`
 * is applied once at the planner composition boundary so every steering source
 * (parent goals, assignments, learning-path steps) resolves to real content.
 */

// ─── Content-backed leaf codes (source of truth) ─────────────────────────────
// These MUST stay in sync with the `skillCode` values present on approved items
// in phase1-starter-content.ts (and any DB-authored content that follows the
// same convention). A leaf code is only useful for steering if content exists.

export const CONTENT_LEAF_CODES = [
  // math
  'math.reasoning.word_1step',
  'math.fractions.compare',
  'math.multiplication.equal_groups',
  'math.multiplication.arrays',
  'math.multiplication.skip_count',
  'math.multiplication.tables_2_5_10',
  'math.multiplication.tables_3_4',
  'math.multiplication.word_problems',
  'math.data.picture_bar',
  // reading
  'reading.comp.literal',
  'reading.comp.main_idea',
  'reading.comp.infer',
  'reading.comp.sequence',
  'reading.vocab.affixes_roots',
  'reading.vocab.context_clues',
  // writing
  'writing.narrative.describe',
  'writing.opinion.reasons',
  // analytical / thinking
  'analytical.infer_evidence',
  'analytical.patterns',
  'analytical.compare_classify',
  'analytical.cause_effect',
  'analytical.evaluate',
  'analytical.metacognition',
  // science
  'science.classification.living',
  'science.earth.weather',
  'science.physical.matter',
  'science.life.plant_parts',
  'science.physical.forces',
  'science.life.ecosystems',
] as const;

export type ContentLeafCode = (typeof CONTENT_LEAF_CODES)[number];

const LEAF_SET = new Set<string>(CONTENT_LEAF_CODES);

/** True when a code exactly matches a content-backed leaf skill. */
export function isContentLeafCode(code: string): boolean {
  return LEAF_SET.has(code);
}

// ─── Parent-facing groups ────────────────────────────────────────────────────
// Each group is a friendly, teachable bucket a parent can set a goal or
// assignment on. `members` are the content-backed leaves it expands to.

export type SkillDomain = 'math' | 'reading' | 'writing' | 'science' | 'thinking';

export interface SkillGroup {
  /** Stable group code (also accepted as a steering code and expanded). */
  code: string;
  /** Parent-facing label. */
  label: string;
  domain: SkillDomain;
  /** Content-backed leaf codes this group expands to. */
  members: ContentLeafCode[];
}

export const CANONICAL_SKILL_GROUPS: SkillGroup[] = [
  {
    code: 'math.multiplication',
    label: 'Math: Multiplication',
    domain: 'math',
    members: [
      'math.multiplication.equal_groups',
      'math.multiplication.arrays',
      'math.multiplication.skip_count',
      'math.multiplication.tables_2_5_10',
      'math.multiplication.tables_3_4',
      'math.multiplication.word_problems',
    ],
  },
  {
    code: 'math.fractions',
    label: 'Math: Fractions',
    domain: 'math',
    members: ['math.fractions.compare'],
  },
  {
    code: 'math.word_problems',
    label: 'Math: Word Problems',
    domain: 'math',
    members: ['math.reasoning.word_1step', 'math.multiplication.word_problems'],
  },
  {
    code: 'math.data',
    label: 'Math: Graphs & Data',
    domain: 'math',
    members: ['math.data.picture_bar'],
  },
  {
    code: 'reading.comprehension',
    label: 'Reading: Comprehension',
    domain: 'reading',
    members: [
      'reading.comp.literal',
      'reading.comp.main_idea',
      'reading.comp.infer',
      'reading.comp.sequence',
    ],
  },
  {
    code: 'reading.vocabulary',
    label: 'Reading: Vocabulary',
    domain: 'reading',
    members: ['reading.vocab.context_clues', 'reading.vocab.affixes_roots'],
  },
  {
    code: 'writing.narrative',
    label: 'Writing: Descriptive & Narrative',
    domain: 'writing',
    members: ['writing.narrative.describe'],
  },
  {
    code: 'writing.opinion',
    label: 'Writing: Opinion & Reasons',
    domain: 'writing',
    members: ['writing.opinion.reasons'],
  },
  {
    code: 'thinking.reasoning',
    label: 'Thinking: Reasoning & Evidence',
    domain: 'thinking',
    members: [
      'analytical.infer_evidence',
      'analytical.patterns',
      'analytical.cause_effect',
      'analytical.evaluate',
      'analytical.compare_classify',
    ],
  },
  {
    code: 'science.life',
    label: 'Science: Living Things',
    domain: 'science',
    members: [
      'science.classification.living',
      'science.life.plant_parts',
      'science.life.ecosystems',
    ],
  },
  {
    code: 'science.physical',
    label: 'Science: Matter & Forces',
    domain: 'science',
    members: ['science.physical.matter', 'science.physical.forces'],
  },
  {
    code: 'science.earth',
    label: 'Science: Earth & Weather',
    domain: 'science',
    members: ['science.earth.weather'],
  },
];

const GROUP_BY_CODE = new Map<string, SkillGroup>(
  CANONICAL_SKILL_GROUPS.map((g) => [g.code, g]),
);

// ─── Legacy alias table ──────────────────────────────────────────────────────
// Maps historical / coarse codes that may already be persisted in the DB (parent
// goals, assignments, scorecard templates) to a canonical group code or a content
// leaf. Values are re-resolved through `expandSkillCodes`, so an alias may point
// at a group (expands to its members) or directly at a leaf.

export const SKILL_CODE_ALIASES: Record<string, string> = {
  // Math — coarse arithmetic buckets without dedicated content fall back to the
  // closest content-backed practice so goals still steer a real activity.
  'math.addition': 'math.word_problems',
  'math.subtraction': 'math.word_problems',
  'math.division': 'math.multiplication',
  'math.counting': 'math.word_problems',
  'math.arithmetic': 'math.word_problems',
  'math.decimals': 'math.fractions',
  // Reading
  'reading.vocab': 'reading.vocabulary',
  'reading.comp.inferential': 'reading.comp.infer',
  'reading.comp.thematic': 'reading.comprehension',
  // Writing
  'writing.grammar': 'writing.narrative',
  'writing.structure': 'writing.opinion',
  'writing.creativity': 'writing.narrative',
  // Thinking — leaves already resolve, but expose friendly aliases too.
  'analytical.infer_evidence': 'analytical.infer_evidence',
  'analytical.patterns': 'analytical.patterns',
};

// ─── Resolution ──────────────────────────────────────────────────────────────

export interface ExpandOptions {
  /**
   * When true (default), unknown codes are passed through unchanged so the
   * planner can still attempt kids-pcg / synthesized resolution and behavior
   * never regresses. When false, unknown codes are dropped.
   */
  keepUnknown?: boolean;
  /** Optional cap on the number of leaves returned (post-dedup). */
  limit?: number;
}

/**
 * Resolve a single code one step: group -> members, alias -> target, leaf -> self.
 * Returns null when the code is neither a group, alias, nor known leaf.
 */
function resolveOnce(code: string): string[] | null {
  const trimmed = `${code ?? ''}`.trim();
  if (!trimmed) return [];

  const group = GROUP_BY_CODE.get(trimmed);
  if (group) return [...group.members];

  const alias = SKILL_CODE_ALIASES[trimmed];
  if (alias && alias !== trimmed) return [alias];

  if (LEAF_SET.has(trimmed)) return [trimmed];

  return null;
}

/**
 * Expand a list of steering codes (parent goals, assignments, path steps) into
 * content-backed leaf codes, de-duplicated and order-preserving.
 *
 * - Group codes expand to their member leaves.
 * - Alias codes are re-resolved (may chain group -> members).
 * - Leaf codes pass through.
 * - Unknown codes pass through when `keepUnknown` is true (default), so the
 *   planner's downstream degrade path is preserved.
 */
export function expandSkillCodes(
  codes: Iterable<string>,
  opts: ExpandOptions = {},
): string[] {
  const { keepUnknown = true, limit } = opts;
  const out: string[] = [];
  const seen = new Set<string>();

  const push = (code: string) => {
    if (!code || seen.has(code)) return;
    seen.add(code);
    out.push(code);
  };

  for (const raw of Array.from(codes)) {
    const trimmed = `${raw ?? ''}`.trim();
    if (!trimmed) continue;

    // Resolve up to a couple of hops (alias -> group -> members).
    let resolved = resolveOnce(trimmed);
    if (resolved && resolved.length === 1 && resolved[0] !== trimmed) {
      // Single-target alias — try one more hop into a group.
      const second = resolveOnce(resolved[0]);
      if (second) resolved = second;
    }

    if (resolved && resolved.length > 0) {
      for (const leaf of resolved) push(leaf);
    } else if (keepUnknown) {
      push(trimmed);
    }
  }

  return typeof limit === 'number' && limit > 0 ? out.slice(0, limit) : out;
}

/** Normalize a single code to its canonical group code (for display/grouping). */
export function normalizeSkillCode(code: string): string {
  const trimmed = `${code ?? ''}`.trim();
  if (GROUP_BY_CODE.has(trimmed)) return trimmed;
  const alias = SKILL_CODE_ALIASES[trimmed];
  if (alias) return alias;
  // Map a leaf back to its owning group when possible.
  for (const group of CANONICAL_SKILL_GROUPS) {
    if ((group.members as string[]).includes(trimmed)) return group.code;
  }
  return trimmed;
}

const DOMAIN_LABELS: Record<SkillDomain, string> = {
  math: 'Math',
  reading: 'Reading',
  writing: 'Writing',
  science: 'Science',
  thinking: 'Thinking',
};

export const SKILL_DOMAIN_COLORS: Record<SkillDomain, string> = {
  math: 'blue',
  reading: 'green',
  writing: 'orange',
  science: 'purple',
  thinking: 'gray',
};

export interface ParentSkillOption {
  code: string;
  label: string;
  domain: SkillDomain;
  domainLabel: string;
}

/**
 * Parent-facing skill options for goal/assignment pickers. Every option resolves
 * to at least one content-backed leaf via `expandSkillCodes`.
 */
export function getParentSkillOptions(): ParentSkillOption[] {
  return CANONICAL_SKILL_GROUPS.map((g) => ({
    code: g.code,
    label: g.label,
    domain: g.domain,
    domainLabel: DOMAIN_LABELS[g.domain],
  }));
}
