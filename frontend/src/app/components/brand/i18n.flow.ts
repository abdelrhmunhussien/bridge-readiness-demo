// Arabic strings for the flow pages built on lib/flowStore.ts: /proof, /path and the
// links to them. Same rules as i18n.ts: the English text is the key; user content and
// API values are never translated.

export const FLOW_AR: Record<string, string> = {
  "Your proof": "إثباتاتك",
  "Your path": "مسارك",
  "Your proof and path": "إثباتاتك ومسارك",
  "Continue where you left off": "تابع من حيث توقفت",
  "Your proof and path are built from the evidence you approve.": "تُبنى إثباتاتك ومسارك من الأدلة التي توافق عليها.",

  // Requirement updates (report and /path; components/bridge/RequirementUpdates.tsx)
  "Requirements updated on {date}": "تم تحديث المتطلبات في {date}",
  "This analysis used version {old} of the requirements. The role now uses version {new}. Your scores below are from the older version until you re-check.":
    "استخدم هذا التحليل الإصدار {old} من المتطلبات. يستخدم الدور الآن الإصدار {new}. نتائجك أدناه من الإصدار الأقدم حتى تعيد الفحص.",
  "Version {version} · {date}": "الإصدار {version} · {date}",
  "Based on {count} recorded market signals": "استنادًا إلى {count} من إشارات السوق المسجّلة",
  "Why": "السبب",
  "What changed": "ما الذي تغيّر",
  "New criterion, weight {weight}": "معيار جديد، الوزن {weight}",
  "Removed from the requirements": "أُزيل من المتطلبات",
  "Weight {old} → {new}": "الوزن {old} ← {new}",
  "No criterion or weight changed in this version.": "لم يتغيّر أي معيار أو وزن في هذا الإصدار.",
  "Applies to this role in every region. Requirement changes come from the official posting or from recorded market signals reviewed by BRIDGE.":
    "ينطبق على هذا الدور في كل المناطق. تأتي تغييرات المتطلبات من الإعلان الرسمي أو من إشارات سوق مسجّلة راجعها BRIDGE.",
  "Re-check with the new requirements": "أعد الفحص بالمتطلبات الجديدة",
  "Re-checking…": "جارٍ إعادة الفحص…",
  "The re-check could not be completed. Please try again.": "تعذّر إكمال إعادة الفحص. حاول مرة أخرى.",
};
