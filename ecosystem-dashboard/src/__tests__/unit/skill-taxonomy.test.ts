import {
  expandSkillCodes,
  normalizeSkillCode,
  getParentSkillOptions,
  isContentLeafCode,
  CANONICAL_SKILL_GROUPS,
  CONTENT_LEAF_CODES,
} from '@/domains/learning/shared/skill-taxonomy';

describe('skill-taxonomy expandSkillCodes', () => {
  it('expands a parent-facing group code to its content-backed leaves', () => {
    const leaves = expandSkillCodes(['math.multiplication']);
    expect(leaves).toContain('math.multiplication.equal_groups');
    expect(leaves).toContain('math.multiplication.word_problems');
    // Every returned code is a real content leaf.
    for (const code of leaves) {
      expect(isContentLeafCode(code)).toBe(true);
    }
  });

  it('resolves legacy aliases to content leaves (the previously-broken loop)', () => {
    // `math.addition` had no content item and was silently dropped by the planner.
    const leaves = expandSkillCodes(['math.addition']);
    expect(leaves.length).toBeGreaterThan(0);
    for (const code of leaves) {
      expect(isContentLeafCode(code)).toBe(true);
    }
  });

  it('chains alias -> group -> members (reading.vocab -> reading.vocabulary)', () => {
    const leaves = expandSkillCodes(['reading.vocab']);
    expect(leaves).toContain('reading.vocab.context_clues');
    expect(leaves).toContain('reading.vocab.affixes_roots');
  });

  it('passes through content leaf codes unchanged', () => {
    expect(expandSkillCodes(['reading.comp.literal'])).toEqual(['reading.comp.literal']);
  });

  it('de-duplicates and preserves first-seen order', () => {
    const leaves = expandSkillCodes([
      'reading.comp.literal',
      'reading.comprehension', // includes reading.comp.literal again
    ]);
    expect(leaves[0]).toBe('reading.comp.literal');
    expect(leaves.filter((c) => c === 'reading.comp.literal')).toHaveLength(1);
  });

  it('keeps unknown codes by default so planner degrade path is preserved', () => {
    expect(expandSkillCodes(['totally.unknown.code'])).toEqual(['totally.unknown.code']);
  });

  it('drops unknown codes when keepUnknown is false', () => {
    expect(expandSkillCodes(['totally.unknown.code'], { keepUnknown: false })).toEqual([]);
  });

  it('applies the optional limit after dedup', () => {
    const leaves = expandSkillCodes(['math.multiplication'], { limit: 2 });
    expect(leaves).toHaveLength(2);
  });

  it('ignores empty/whitespace codes', () => {
    expect(expandSkillCodes(['', '   ', 'reading.comp.literal'])).toEqual(['reading.comp.literal']);
  });
});

describe('skill-taxonomy invariants', () => {
  it('every group member is a declared content leaf', () => {
    for (const group of CANONICAL_SKILL_GROUPS) {
      for (const member of group.members) {
        expect(CONTENT_LEAF_CODES).toContain(member);
      }
    }
  });

  it('every parent option resolves to at least one content leaf', () => {
    for (const option of getParentSkillOptions()) {
      const leaves = expandSkillCodes([option.code]);
      expect(leaves.length).toBeGreaterThan(0);
      expect(leaves.every(isContentLeafCode)).toBe(true);
    }
  });

  it('normalizeSkillCode maps a leaf back to its owning group', () => {
    expect(normalizeSkillCode('math.multiplication.arrays')).toBe('math.multiplication');
    expect(normalizeSkillCode('math.multiplication')).toBe('math.multiplication');
  });
});
