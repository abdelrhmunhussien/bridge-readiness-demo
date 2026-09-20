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

// DEMO STUB ONLY: no network call and not the approved Python scoring model.
// Integration seam: replace this body with POST /api/analyze-readiness using
// these unchanged request/response types once a same-origin proxy is available.
// Never use OPENAI_API_KEY or call OpenAI from this browser module.
export async function analyzeReadiness(req: AnalyzeReadinessRequest): Promise<AnalyzeReadinessResponse> {
  // Use incoming data to produce a realistic stub response so the frontend can display a full report.
  const { profile, opportunity, opportunityText } = req;

  const hasCv = profile.documents?.cv ? 1 : 0;
  const hasPitch = profile.documents?.pitchDeck ? 1 : 0;
  // Document readiness as 0-100 percentage
  const docScore = Math.round(((hasCv + hasPitch) / 2) * 100);

  // simple skill match heuristic: count overlapping tags/skills
  const opportunityKeywords = new Set([...(opportunity?.fieldTags ?? []), ...(opportunity?.selectionCriteria ?? [])]);
  const matchingSkills = profile.skills.filter((s) => opportunityKeywords.has(s));
  const skillsMatch = opportunityKeywords.size ? Math.min(100, (matchingSkills.length / opportunityKeywords.size) * 100) : 20;

  const expRelevance = Math.min(100, (profile.experiences.filter(Boolean).length / 3) * 100);

  // Eligibility: prefer more recent graduates; normalize to 0-100
  const currentYear = new Date().getFullYear();
  let eligibilityMatch = 50;
  if (typeof profile.graduationYear === 'number' && !isNaN(profile.graduationYear)) {
    const yearsSinceGrad = currentYear - profile.graduationYear;
    if (yearsSinceGrad <= 1) eligibilityMatch = 95;
    else if (yearsSinceGrad <= 3) eligibilityMatch = 85;
    else if (yearsSinceGrad <= 5) eligibilityMatch = 70;
    else eligibilityMatch = 40;
  }

  const communicationReadiness = profile.englishLevel === 'fluent' ? 95 : profile.englishLevel === 'advanced' ? 80 : profile.englishLevel === 'intermediate' ? 65 : 45;

  // combine into weighted total using weights from PROJECT_BRIEF (approx): docs 20%, skills 25%, experience 25%, eligibility 20%, communication 10%
  const documentReadiness = docScore; // 0-100
  const skillsMatchScore = skillsMatch; // 0-100
  const experienceRelevance = Math.round(expRelevance); // 0-100
  const eligibility = Math.round(eligibilityMatch); // 0-100
  const communication = Math.round(communicationReadiness); // 0-100

  const total = Math.round(
    Math.min(
      100,
      documentReadiness * 0.2 + skillsMatchScore * 0.25 + experienceRelevance * 0.25 + eligibility * 0.2 + communication * 0.1,
    ),
  );

  const fitLevel: ReadinessReport['fitLevel'] = total >= 75 ? 'strong' : total >= 50 ? 'medium' : 'low';

  const strengths: string[] = [];
  if (matchingSkills.length) strengths.push(`Matched skills: ${matchingSkills.join(', ')}`);
  if (profile.experiences.filter(Boolean).length) strengths.push('Relevant experience listed');

  const gaps: string[] = [];
  if (!profile.documents.cv) gaps.push('CV missing or not uploaded');
  if (!profile.documents.transcript) gaps.push('Transcript not provided');
  if (profile.skills.length < 3) gaps.push('Add more specific skills relevant to the opportunity');

  const missingDocuments = Object.entries(profile.documents)
    .filter(([, v]) => !v)
    .map(([k]) => k);

  // Generate a 7-day action plan (demo) with straightforward, actionable items.
  const actionPlan = Array.from({ length: 7 }).map((_, i) => {
    const day = i + 1;
    const items = [
      { day, title: 'Polish CV', description: 'Make your CV concise, highlight achievements and metrics.' },
      { day, title: 'Refine pitch', description: 'Draft a 1-page pitch or one-paragraph summary tailored to the opportunity.' },
      { day, title: 'Highlight skills', description: 'Add 3-5 concrete skills and examples in your profile.' },
      { day, title: 'Document checklist', description: 'Collect required documents: CV, transcript, recommendations.' },
      { day, title: 'Prepare evidence', description: 'Compile links or artifacts for each experience and achievement.' },
      { day, title: 'Practice communication', description: 'Write an application letter and get feedback.' },
      { day, title: 'Final review', description: 'Proofread all materials and ensure alignment with selection criteria.' },
    ];
    return items[i];
  });

  const recommendedActions = gaps.length ? gaps.slice(0, 5) : ['Prepare application materials'];

  const report: ReadinessReport = {
    score: total,
    fitLevel,
    summary: `Automated demo report: estimated readiness score ${total}/100.` +
      (opportunity?.title ? ` Based on opportunity: ${opportunity.title}.` : opportunityText ? ` Opportunity excerpt: "${(opportunityText || '').slice(0, 120)}"` : ''),
    strengths,
    gaps,
    missingDocuments,
    recommendedActions,
    applyRecommendation: total >= 70 ? 'apply_now' : total >= 50 ? 'improve_first' : 'not_a_fit',
  };

  return {
    report,
    actionPlan,
    scoreBreakdown: {
      documentReadiness: Math.round(documentReadiness),
      skillsMatch: Math.round(skillsMatch),
      experienceRelevance: Math.round(expRelevance),
      eligibilityMatch: Math.round(eligibilityMatch),
      communicationReadiness: Math.round(communicationReadiness),
      total,
    },
  };
}



export async function submitFeedback(payload: { useful: boolean; comments?: string; wouldUseBeforeApplying?: boolean; nextOpportunity?: string }) {
  // Demo stub: echo back the submitted payload so callers can verify submission locally.
  return { ok: true, received: payload };
}
