export type Opportunity = {
  title: string;
  type: 'internship' | 'scholarship' | 'fellowship' | 'accelerator' | 'competition';
  description: string;
  fieldTags?: string[];
  requiredDocuments?: string[];
  selectionCriteria?: string[];
  minimumRequirements?: string[];
  niceToHave?: string[];
  language?: 'en' | 'ar';
};

export type AnalyzeReadinessRequest = {
  profile: unknown;
  opportunity?: Opportunity;
  opportunityText?: string;
};

export type AnalyzeReadinessResponse = {
  report: unknown;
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

// Return a few stubbed sample opportunities. Backend will replace this.
export async function getSampleOpportunities(): Promise<Opportunity[]> {
  return [
    {
      title: 'AUC Venture Lab Accelerator Cohort 2026',
      type: 'accelerator',
      language: 'en',
      description:
        'A selective 12-week accelerator for early-stage startups focused on MENA market fit, mentorship, and investor readiness.',
      fieldTags: ['entrepreneurship', 'product', 'fundraising'],
      requiredDocuments: ['cv', 'pitchDeck'],
      selectionCriteria: ['team', 'traction', 'market-fit'],
      minimumRequirements: ['working prototype'],
      niceToHave: ['revenue'],
    },
    {
      title: 'DAAD Undergraduate Scholarship (Egypt)',
      type: 'scholarship',
      language: 'en',
      description:
        'A scholarship for outstanding Egyptian undergraduate students to study in Germany for one academic year.',
      fieldTags: ['study', 'international'],
      requiredDocuments: ['cv', 'transcript', 'recommendationLetter'],
      selectionCriteria: ['grades', 'motivation'],
      minimumRequirements: ['GPA 3.0+'],
      niceToHave: ['research experience'],
    },
    {
      title: 'Flat6Labs Seed Competition',
      type: 'competition',
      language: 'ar',
      description:
        'مسابقة تمويل وحاضنة لفرق ريادية في مصر؛ تطلب ملخص المشروع والسيرة الذاتية وخطة العمل.',
      fieldTags: ['startup', 'funding'],
      requiredDocuments: ['cv', 'pitchDeck'],
      selectionCriteria: ['team', 'scalability'],
      minimumRequirements: ['team of 2+'],
      niceToHave: ['market traction'],
    },
  ];
}

// Placeholder: forwards to backend /api/analyze-readiness when implemented.
export async function analyzeReadiness(_req: AnalyzeReadinessRequest): Promise<AnalyzeReadinessResponse> {
  // Placeholder stubbed response; backend will compute this.
  return {
    report: {
      score: 42,
      fitLevel: 'medium',
      summary: 'Stubbed readiness explanation',
      strengths: [],
      gaps: [],
      missingDocuments: [],
      recommendedActions: [],
      applyRecommendation: 'improve_first',
    },
    actionPlan: [
      { day: 1, title: 'Review CV', description: 'Make sure your CV is concise.' },
    ],
    scoreBreakdown: {
      documentReadiness: 20,
      skillsMatch: 25,
      experienceRelevance: 25,
      eligibilityMatch: 20,
      communicationReadiness: 10,
      total: 42,
    },
  };
}

export async function submitFeedback(_payload: { useful: boolean; comments?: string }) {
  // Stub: POST to /api/feedback in future.
  return { ok: true };
}
