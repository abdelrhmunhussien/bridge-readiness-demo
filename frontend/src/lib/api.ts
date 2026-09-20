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
  type: 'internship' | 'scholarship' | 'fellowship' | 'accelerator' | 'competition';
  description: string;
  fieldTags: string[];
  requiredDocuments: string[];
  selectionCriteria: string[];
  minimumRequirements: string[];
  niceToHave: string[];
  language: 'en' | 'ar';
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

// Return a few demo sample opportunities (placeholders). These are clearly marked as demo placeholders and not verified programs.
export async function getSampleOpportunities(): Promise<Opportunity[]> {
  return [
    {
      title: 'Demo Accelerator (Sample)',
      type: 'accelerator',
      language: 'en',
      description:
        'Demo accelerator focusing on early-stage startup growth and investor readiness. This is a placeholder sample for the frontend demo only.',
      fieldTags: ['entrepreneurship', 'product'],
      requiredDocuments: ['cv', 'pitchDeck'],
      selectionCriteria: ['team', 'market-fit'],
      minimumRequirements: ['prototype'],
      niceToHave: ['initial-revenue'],
    },
    {
      title: 'Demo Scholarship (Sample)',
      type: 'scholarship',
      language: 'en',
      description:
        'Demo international scholarship sample. Placeholder entry for frontend demonstrations; not an endorsed program.',
      fieldTags: ['study', 'research'],
      requiredDocuments: ['cv', 'transcript', 'recommendationLetter'],
      selectionCriteria: ['grades', 'motivation'],
      minimumRequirements: ['strong-academic-record'],
      niceToHave: ['research-experience'],
    },
    {
      title: 'نموذج مسابقة (مثال)',
      type: 'competition',
      language: 'ar',
      description:
        'هذا مثال تجريبي لنص مسابقة باللغة العربية. مجرد عنصر نائب لعرض كيف يتعامل التطبيق مع المحتوى باللغة العربية.',
      fieldTags: ['startup', 'funding'],
      requiredDocuments: ['cv', 'pitchDeck'],
      selectionCriteria: ['team', 'scalability'],
      minimumRequirements: ['فريق-2-على-الأقل'],
      niceToHave: ['market-traction'],
    },
  ];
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
