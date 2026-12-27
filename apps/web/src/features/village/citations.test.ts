import { describe, expect, it } from 'vitest';
import { citationAnchorId, findBracketCitations, sourceAnchorId, sourceById } from './citations';
import {
  VILLAGE_FACTS,
  VILLAGE_SOURCES,
  VILLAGE_SPECIALTIES,
  VILLAGE_TIMELINE,
} from './village-content';

describe('village citations (PUB-05)', () => {
  it('removes all raw square-bracket citations from visible village copy', () => {
    for (const fact of VILLAGE_FACTS) {
      expect(findBracketCitations(fact.label)).toEqual([]);
      expect(findBracketCitations(fact.value)).toEqual([]);
    }
    for (const item of VILLAGE_TIMELINE) {
      expect(findBracketCitations(item.title)).toEqual([]);
      expect(findBracketCitations(item.date ?? '')).toEqual([]);
      expect(findBracketCitations(item.description)).toEqual([]);
    }
    for (const item of VILLAGE_SPECIALTIES) {
      expect(findBracketCitations(item.title)).toEqual([]);
      expect(findBracketCitations(item.body)).toEqual([]);
      expect(findBracketCitations(item.citationNote ?? '')).toEqual([]);
    }
  });

  it('references only valid source IDs defined in VILLAGE_SOURCES', () => {
    const allReferencedIds = [
      ...VILLAGE_FACTS.flatMap((f) => f.sourceIds ?? []),
      ...VILLAGE_TIMELINE.flatMap((t) => t.sourceIds),
      ...VILLAGE_SPECIALTIES.flatMap((s) => s.sourceIds),
    ];
    expect(allReferencedIds.length).toBeGreaterThan(0);
    for (const id of allReferencedIds) {
      const source = sourceById(id);
      expect(source).toBeDefined();
      expect(source?.url).toMatch(/^https:\/\//);
    }
    expect(VILLAGE_SOURCES).toHaveLength(8);
  });

  it('builds stable source and return anchor IDs', () => {
    expect(sourceAnchorId(4)).toBe('nguon-4');
    expect(citationAnchorId('timeline-1930s', 1)).toBe('ref-timeline-1930s-1');
  });
});
