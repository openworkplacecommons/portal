import { describe, expect, it } from 'vitest';
import {
  countLabel,
  courseNotice,
  maturityNotice,
  maturityPhrase,
  summarize,
} from '../src/lib/maturity';
import type { CourseStatus } from '../src/content/types';

const e = (status: CourseStatus, illustrative = false) => ({ status, illustrative });

describe('summarize', () => {
  it('counts examples separately from catalogue courses', () => {
    const s = summarize([e('coming-soon'), e('draft'), e('draft', true), e('expert-reviewed')]);
    expect(s).toEqual({
      courses: 3,
      planned: 1,
      draft: 1,
      reviewed: 1,
      superseded: 0,
      examples: 1,
    });
  });
});

describe('countLabel', () => {
  it('omits examples when there are none', () => {
    expect(countLabel(1, 0)).toBe('1 curriculum');
    expect(countLabel(3, 0)).toBe('3 curricula');
  });
  it('names examples separately', () => {
    expect(countLabel(3, 1)).toBe('3 curricula, plus 1 illustrative example');
    expect(countLabel(0, 2)).toBe('0 curricula, plus 2 illustrative examples');
  });
});

describe('maturityNotice', () => {
  it('says drafts only while nothing is reviewed', () => {
    const n = maturityNotice(summarize([e('coming-soon'), e('draft'), e('draft', true)]));
    expect(n.title).toBe('Drafts only');
    expect(n.body).toContain('No course has completed');
    expect(n.body).toContain('Coming soon');
    expect(n.body).toContain('illustrative');
  });
  it('says everything is planned when no content exists', () => {
    const n = maturityNotice(summarize([e('coming-soon'), e('coming-soon')]));
    expect(n.body).toBe('Every course here is planned; none has published content yet.');
  });
  it('reports how many courses are reviewed once some are', () => {
    const n = maturityNotice(summarize([e('draft'), e('community-reviewed')]));
    expect(n.title).toBe('Review status varies');
    expect(n.body).toMatch(/^1 of 2 published courses have a recorded review/);
    expect(n.body).not.toContain('No course has completed');
  });
});

describe('maturityPhrase', () => {
  it('tracks the catalogue state', () => {
    expect(maturityPhrase(summarize([e('coming-soon')]))).toBe('all currently planned');
    expect(maturityPhrase(summarize([e('coming-soon'), e('draft')]))).toBe(
      'all currently drafts or planned',
    );
    expect(maturityPhrase(summarize([e('expert-reviewed')]))).toContain('review status');
  });
});

describe('courseNotice', () => {
  it('labels drafts, examples and reviewed courses by their own status', () => {
    expect(courseNotice({ ...e('draft'), lastReviewed: null }).title).toBe('Draft');
    expect(courseNotice({ ...e('draft', true), lastReviewed: null }).title).toBe(
      'Illustrative draft',
    );
    const r = courseNotice({ ...e('expert-reviewed'), lastReviewed: '2027-01-05' });
    expect(r.title).toBe('Expert-reviewed');
    expect(r.body).toContain('2027-01-05');
    expect(r.body).not.toContain('draft label');
  });
});
