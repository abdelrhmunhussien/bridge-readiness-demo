export type Documents = {
  cv: boolean;
  transcript: boolean;
  portfolio: boolean;
  recommendationLetter: boolean;
  pitchDeck: boolean;
};

export type StudentProfile = {
  name: string;
  educationLevel: string;
  major: string;
  graduationYear: number;
  location: string;
  skills: string[];
  experiences: string[];
  achievements: string[];
  englishLevel: 'basic' | 'intermediate' | 'advanced' | 'fluent';
  documents: Documents;
};

export type Opportunity = {
  title: string;
  type: 'internship' | 'scholarship' | 'fellowship' | 'accelerator' | 'competition' | 'full_time_job' | 'part_time_job';
  description: string;
  fieldTags: string[];
  requiredDocuments: string[];
  selectionCriteria: string[];
  minimumRequirements: string[];
  niceToHave: string[];
  responsibilities: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  seniority: 'entry' | 'mid' | 'senior' | 'lead' | 'not_specified';
  workplace: 'onsite' | 'hybrid' | 'remote' | 'not_specified';
  location: string;
  language: 'en' | 'ar';
};

export type VerifiedOpportunity = {
  id: string;
  opportunity: Opportunity;
  provider: string;
  intake: string;
  applicationStatus: 'open' | 'closed' | 'unknown';
  applicationDeadline: string | null;
  verifiedOn: string;
  sourceCheckedAt: string;
  verifiedBy: string;
  sourceUrls: string[];
  arabicSourceUrls: string[];
};

export type ReadinessReport = {
  score: number; // 0-100
  fitLevel: 'low' | 'medium' | 'strong';
  summary: string;
  strengths: string[];
  gaps: string[];
  missingDocuments: string[];
  recommendedActions: string[];
  applyRecommendation: 'apply_now' | 'improve_first' | 'not_a_fit';
};

export type AnalyzeReadinessRequest = {
  profile: StudentProfile;
  opportunity?: Opportunity;
  opportunityText?: string;
};

export type AnalyzeReadinessResponse = {
  report: ReadinessReport;
  actionPlan: Array<{ day: number; title: string; description: string; completed?: boolean }>;
  scoreBreakdown: {
    documentReadiness: number;
    skillsMatch: number;
    experienceRelevance: number;
    eligibilityMatch: number;
    communicationReadiness: number;
    total: number;
  };
};

export async function getOpportunities(): Promise<VerifiedOpportunity[]> {
  const response = await fetch('/api/opportunities', { cache: 'no-store' });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('The opportunity service returned an unreadable response. Please try again.');
  }

  if (!response.ok) {
    const detail = typeof payload === 'object' && payload !== null &&
      'detail' in payload && typeof payload.detail === 'string'
      ? payload.detail
      : 'Verified opportunities could not be loaded. Please try again.';
    throw new Error(detail);
  }

  if (!isOpportunitiesResponse(payload)) {
    throw new Error('The opportunity service returned an invalid response. Please try again.');
  }
  return payload.opportunities;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isOpportunity(value: unknown): value is Opportunity {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<Opportunity>;
  const types = [
    'internship', 'scholarship', 'fellowship', 'accelerator', 'competition',
    'full_time_job', 'part_time_job',
  ];
  const seniorities = ['entry', 'mid', 'senior', 'lead', 'not_specified'];
  const workplaces = ['onsite', 'hybrid', 'remote', 'not_specified'];
  return typeof candidate.title === 'string' &&
    typeof candidate.description === 'string' &&
    typeof candidate.type === 'string' && types.includes(candidate.type) &&
    (candidate.language === 'en' || candidate.language === 'ar') &&
    isStringArray(candidate.fieldTags) &&
    isStringArray(candidate.requiredDocuments) &&
    isStringArray(candidate.selectionCriteria) &&
    isStringArray(candidate.minimumRequirements) &&
    isStringArray(candidate.niceToHave) &&
    isStringArray(candidate.responsibilities) &&
    isStringArray(candidate.requiredSkills) &&
    isStringArray(candidate.preferredSkills) &&
    typeof candidate.seniority === 'string' && seniorities.includes(candidate.seniority) &&
    typeof candidate.workplace === 'string' && workplaces.includes(candidate.workplace) &&
    typeof candidate.location === 'string';
}

function isVerifiedOpportunity(value: unknown): value is VerifiedOpportunity {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<VerifiedOpportunity>;
  const statuses = ['open', 'closed', 'unknown'];
  return typeof candidate.id === 'string' &&
    typeof candidate.provider === 'string' &&
    typeof candidate.intake === 'string' &&
    typeof candidate.applicationStatus === 'string' && statuses.includes(candidate.applicationStatus) &&
    (candidate.applicationDeadline === null || typeof candidate.applicationDeadline === 'string') &&
    typeof candidate.verifiedOn === 'string' &&
    typeof candidate.sourceCheckedAt === 'string' &&
    typeof candidate.verifiedBy === 'string' &&
    isStringArray(candidate.sourceUrls) &&
    isStringArray(candidate.arabicSourceUrls) &&
    isOpportunity(candidate.opportunity);
}

function isOpportunitiesResponse(value: unknown): value is { opportunities: VerifiedOpportunity[] } {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as { opportunities?: unknown };
  return Array.isArray(candidate.opportunities) &&
    candidate.opportunities.every(isVerifiedOpportunity);
}

export async function analyzeReadiness(req: AnalyzeReadinessRequest): Promise<AnalyzeReadinessResponse> {
  const response = await fetch('/api/analyze-readiness', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error('The readiness service returned an unreadable response. Please try again.');
  }

  if (!response.ok) {
    const detail = typeof payload === 'object' && payload !== null &&
      'detail' in payload && typeof payload.detail === 'string'
      ? payload.detail
      : 'Readiness analysis could not be completed. Please try again.';
    throw new Error(detail);
  }

  if (!isAnalyzeReadinessResponse(payload)) {
    throw new Error('The readiness service returned an invalid response. Please try again.');
  }
  return payload;
}

function isAnalyzeReadinessResponse(value: unknown): value is AnalyzeReadinessResponse {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<AnalyzeReadinessResponse>;
  if (!candidate.report || !candidate.scoreBreakdown || !Array.isArray(candidate.actionPlan)) return false;
  if (candidate.report.score !== candidate.scoreBreakdown.total) return false;
  if (candidate.actionPlan.length < 5 || candidate.actionPlan.length > 7) return false;
  return candidate.actionPlan.every((item, index) =>
    item && item.day === index + 1 && typeof item.title === 'string' &&
    typeof item.description === 'string',
  );
}


export async function submitFeedback(payload: { useful: boolean; comments?: string; wouldUseBeforeApplying?: boolean; nextOpportunity?: string }) {
  // Demo stub: echo back the submitted payload so callers can verify submission locally.
  return { ok: true, received: payload };
}
