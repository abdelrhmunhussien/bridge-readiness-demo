import 'server-only';

import type { AnalyzeReadinessRequest, AnalyzeReadinessResponse } from './api';

export function createExplicitDemoFallback(request: AnalyzeReadinessRequest): AnalyzeReadinessResponse {
  const arabic = request.opportunity?.language === 'ar' || /[\u0600-\u06ff]/.test(request.opportunityText ?? '');
  const total = 50;
  const report = arabic ? {
    score: total,
    fitLevel: 'medium' as const,
    summary: 'وضع العرض التجريبي — تعذر الوصول إلى التحليل الحقيقي. هذه نتيجة افتراضية وليست تقييمًا فعليًا.',
    strengths: ['بيانات تجريبية فقط؛ أعد المحاولة عند توفر خدمة التحليل.'],
    gaps: ['لم يتم التحقق من الملاءمة أو الأهلية في هذا الوضع التجريبي.'],
    missingDocuments: [],
    recommendedActions: ['أعد تشغيل التحليل الحقيقي قبل اتخاذ قرار التقديم.'],
    applyRecommendation: 'improve_first' as const,
  } : {
    score: total,
    fitLevel: 'medium' as const,
    summary: 'DEMO FALLBACK — live analysis was unavailable. This fictional result is not an actual readiness assessment.',
    strengths: ['Demo data only; retry when the live analysis service is available.'],
    gaps: ['Fit and eligibility were not verified in demo fallback mode.'],
    missingDocuments: [],
    recommendedActions: ['Run the live analysis again before making an application decision.'],
    applyRecommendation: 'improve_first' as const,
  };
  const titles = arabic
    ? ['تحقق من الخدمة', 'راجع الفرصة', 'راجع ملفك', 'جهز المستندات', 'وثق الأدلة', 'اطلب المراجعة', 'أعد التحليل الحقيقي']
    : ['Check the service', 'Review the opportunity', 'Review your profile', 'Prepare documents', 'Document evidence', 'Ask for review', 'Retry live analysis'];
  const description = arabic
    ? 'خطوة عرض تجريبية فقط. أعد التحليل الحقيقي قبل الاعتماد على هذه الخطة.'
    : 'Demo fallback step only. Run the live analysis before relying on this plan.';
  return {
    report,
    scoreBreakdown: {
      documentReadiness: 50,
      skillsMatch: 50,
      experienceRelevance: 50,
      eligibilityMatch: 50,
      communicationReadiness: 50,
      total,
    },
    actionPlan: titles.map((title, index) => ({
      day: index + 1,
      title,
      description,
      completed: false,
    })),
  };
}
