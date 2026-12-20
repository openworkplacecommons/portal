import type { CourseStatus } from '../content/types';

/** Statuses whose review has been recorded in curricula (docs/07-publication-and-validation.md). */
const REVIEWED: ReadonlySet<CourseStatus> = new Set(['community-reviewed', 'expert-reviewed']);

export const isReviewed = (status: CourseStatus) => REVIEWED.has(status);

interface Entry {
  status: CourseStatus;
  illustrative: boolean;
}

export interface CatalogueSummary {
  /** Catalogue entries, planned placeholders included; illustrative examples excluded. */
  courses: number;
  planned: number;
  draft: number;
  reviewed: number;
  superseded: number;
  examples: number;
}

export function summarize(entries: readonly Entry[]): CatalogueSummary {
  const s: CatalogueSummary = {
    courses: 0,
    planned: 0,
    draft: 0,
    reviewed: 0,
    superseded: 0,
    examples: 0,
  };
  for (const e of entries) {
    if (e.illustrative) {
      s.examples++;
      continue;
    }
    s.courses++;
    if (e.status === 'coming-soon') s.planned++;
    else if (e.status === 'draft') s.draft++;
    else if (e.status === 'superseded') s.superseded++;
    else if (isReviewed(e.status)) s.reviewed++;
  }
  return s;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Result counter for the catalogue. Illustrative examples are listed in their own section,
 * so they are counted separately rather than folded into the curricula total.
 */
export function countLabel(courses: number, examples: number): string {
  const main = plural(courses, 'curriculum', 'curricula');
  return examples > 0
    ? `${main}, plus ${plural(examples, 'illustrative example', 'illustrative examples')}`
    : main;
}

export interface MaturityNotice {
  title: string;
  body: string;
}

/** Site-wide statement about how mature the catalogue is, derived from course statuses. */
export function maturityNotice(s: CatalogueSummary): MaturityNotice {
  const exampleNote = s.examples > 0 ? ' Example content is illustrative only.' : '';
  const plannedNote =
    s.planned > 0 ? ' Entries marked “Coming soon” have no published content yet.' : '';
  if (s.reviewed === 0) {
    return {
      title: 'Drafts only',
      body:
        (s.courses === s.planned
          ? 'Every course here is planned; none has published content yet.'
          : 'No course has completed educational or subject-matter review, so nothing here is approved training material yet.') +
        (s.courses === s.planned ? '' : plannedNote) +
        exampleNote,
    };
  }
  const published = s.draft + s.reviewed;
  return {
    title: 'Review status varies',
    body:
      `${s.reviewed} of ${plural(published, 'published course has', 'published courses have')} a recorded review; ` +
      'the rest are drafts. Check each course’s status and review scope before use.' +
      plannedNote +
      exampleNote,
  };
}

/** Short phrase for meta descriptions, e.g. "all currently drafts or planned". */
export function maturityPhrase(s: CatalogueSummary): string {
  if (s.reviewed > 0) return 'with review status shown on each course';
  if (s.draft === 0) return 'all currently planned';
  return s.planned > 0 ? 'all currently drafts or planned' : 'all currently drafts';
}

/** Notice shown on a published (non-planned) course page, worded from its own status. */
export function courseNotice(course: Entry & { lastReviewed: string | null }): MaturityNotice {
  if (course.illustrative) {
    return {
      title: 'Illustrative draft',
      body: 'This is an example used to demonstrate the content structure. It has not been reviewed and is not an approved training course.',
    };
  }
  if (isReviewed(course.status)) {
    const when = course.lastReviewed ? ` (last reviewed ${course.lastReviewed})` : '';
    return {
      title: course.status === 'expert-reviewed' ? 'Expert-reviewed' : 'Community-reviewed',
      body: `A review of this course is recorded in the curricula repository${when}. Check the review scope and stated limitations before use.`,
    };
  }
  if (course.status === 'superseded') {
    return {
      title: 'Superseded',
      body: 'A newer release replaces this course. Use the current version where possible.',
    };
  }
  return {
    title: 'Draft',
    body: 'This course has not completed the review required to remove its draft label.',
  };
}
