"use client";

import { useSyncExternalStore } from "react";

/**
 * Interface language (English / Arabic).
 *
 * The English text is the key; AR holds the Arabic. A missing entry falls back to
 * English, so screens can be translated one at a time. Only interface strings live
 * here: user content (CV text, claims, quotes) is never translated and keeps
 * dir="auto". The first paint is set by the inline script in layout.tsx
 * (?lang=, then the saved choice), which also sets <html dir>.
 */

export type Lang = "en" | "ar";
export const LANG_STORAGE_KEY = "bridge-lang";

const AR: Record<string, string> = {
  // Shell
  "Skip to main content": "انتقل إلى المحتوى الرئيسي",
  "Find the right opportunity. Prove you're ready.": "اعثر على الفرصة المناسبة. وأثبت أنك جاهز.",
  "Switch to light mode": "التبديل إلى الوضع الفاتح",
  "Switch to dark mode": "التبديل إلى الوضع الداكن",
  "Light mode": "الوضع الفاتح",
  "Dark mode": "الوضع الداكن",
  "Progress": "التقدم",
  "Back to top": "العودة إلى الأعلى",
  "A readiness measure, not a hiring prediction.": "مقياس للجاهزية، وليس توقعًا للتوظيف.",
  "This is a readiness measure, not a hiring prediction.": "هذا مقياس للجاهزية، وليس توقعًا للتوظيف.",

  // Landing
  "Built for the first steps into tech": "مصمَّم لخطواتك الأولى في مجال التقنية",
  "See how ready you are,": "اعرف مدى جاهزيتك،",
  "and prove it.": "وأثبتها.",
  "BRIDGE reads your CV, checks the evidence behind each claim, and shows the one gap to close first for real tech roles in Egypt.":
    "يقرأ BRIDGE سيرتك الذاتية، ويتحقق من الدليل وراء كل ادعاء، ويُظهر لك أهم فجوة تبدأ بسدّها لوظائف تقنية حقيقية في مصر.",
  "Check my readiness": "افحص جاهزيتي",
  "No account needed. You approve what counts.": "لا تحتاج إلى حساب. أنت من يوافق على ما يُحتسب.",
  "Evidence becomes a clearer path": "الأدلة تصنع طريقًا أوضح",
  "A simple guide": "دليل مبسّط",
  "A calm architectural illustration of a bridge assembling from outlined, supported, solid and highlighted evidence blocks":
    "رسم هادئ لجسر يُبنى من كتل أدلة: محددة، ومدعومة، وصلبة، ومميّزة",
  "A clearer route": "طريق أوضح",
  "From your CV to a next step you can explain.": "من سيرتك الذاتية إلى خطوة تالية يمكنك شرحها.",
  "Start with your own evidence. The report shows where each conclusion comes from.":
    "ابدأ بأدلتك أنت. يوضّح التقرير مصدر كل استنتاج.",
  "Add your CV": "أضف سيرتك الذاتية",
  "Upload it in Arabic or English. BRIDGE suggests claims and shows the exact source quote for each one.":
    "ارفعها بالعربية أو الإنجليزية. يقترح BRIDGE ادعاءات ويعرض الاقتباس الدقيق من المصدر لكل منها.",
  "Pick a real role": "اختر وظيفة حقيقية",
  "Browse tech internships and entry-level roles, with the official-source check and date in view.":
    "تصفّح فرص التدريب والوظائف التقنية للمبتدئين، مع حالة التحقق من المصدر الرسمي وتاريخه.",
  "Understand the gap": "افهم الفجوة",
  "Review your readiness, the evidence behind it, and the highest-impact gap the report identifies.":
    "راجع جاهزيتك والأدلة التي تستند إليها، وأهم فجوة يحددها التقرير.",
  "A visible trust ladder": "سُلّم ثقة واضح",
  "A claim is a start. Evidence gives it weight.": "الادعاء بداية. والدليل يمنحه الوزن.",
  "Every item keeps its source and trust level in view. Colour is only one cue; each step is named and shaped differently.":
    "يبقى مصدر كل عنصر ومستوى الثقة فيه ظاهرَين. اللون ليس الإشارة الوحيدة؛ فلكل درجة اسم وشكل مختلف.",
  "What if?": "ماذا لو؟",
  "When the evidence grows stronger, the picture can change.": "عندما يقوى الدليل، يمكن أن تتغير الصورة.",
  "A stronger source changes the evidence picture.": "المصدر الأقوى يغيّر صورة الأدلة.",
  "This small illustration shows the idea—not a prediction or a result for any real candidate. Your report uses the evidence you approve and the role you choose.":
    "هذا الرسم الصغير يوضّح الفكرة فقط، وليس توقعًا أو نتيجة لأي مرشح حقيقي. يعتمد تقريرك على الأدلة التي توافق عليها والوظيفة التي تختارها.",
  "Illustration": "رسم توضيحي",
  "Illustration of readiness changing as evidence is strengthened": "رسم يوضّح تغيّر الجاهزية مع تقوية الأدلة",

  "A starting point": "نقطة البداية",
  "Start with what you have.": "ابدأ بما لديك.",
  "Your next move": "خطوتك التالية",
  "Choose a direction.": "اختر اتجاهًا.",
  "Evidence in context": "الأدلة في سياقها",
  "See what supports the match.": "شاهد ما يدعم التوافق.",

  // Flow
  "Start with your CV": "ابدأ بسيرتك الذاتية",
  "BRIDGE reads it and proposes claims, each with the exact quote it came from. You approve what is accurate.":
    "يقرؤها BRIDGE ويقترح ادعاءات، لكلٍّ منها الاقتباس الدقيق الذي جاء منه. وأنت توافق على ما هو صحيح.",
  "Review your evidence": "راجع أدلتك",
  "Everything from your CV starts as Claimed: only you say it so far. Approve accurate claims, add a second source, and choose where you want to go.":
    "كل ما في سيرتك الذاتية يبدأ «مُدّعى»: أنت وحدك من يقوله حتى الآن. وافق على الادعاءات الصحيحة، وأضف مصدرًا ثانيًا، واختر وجهتك.",
  "Find roles": "ابحث عن وظائف",
  "Choose a role": "اختر وظيفة",
  "Tech internships and entry-level roles. Each shows when a person last checked it against the official source.":
    "فرص تدريب ووظائف تقنية للمبتدئين. تُظهر كلٌّ منها آخر مرة راجعها فيها شخص مقابل المصدر الرسمي.",
  "Readiness report": "تقرير الجاهزية",
  "Your evidence changed. Choose a role to see an updated report.": "تغيّرت أدلتك. اختر وظيفة لترى تقريرًا محدّثًا.",
  "All roles": "كل الوظائف",
  "New CV": "سيرة ذاتية جديدة",
  "Try again": "حاول مرة أخرى",

  // Trust ladder
  "Claimed": "مُدّعى",
  "Supported": "مدعوم",
  "Verified": "موثَّق",
  "Demonstrated": "مُثبَت عمليًا",
  "Only you say it": "أنت وحدك من يقوله",
  "A second source you provided agrees": "مصدر ثانٍ قدّمته يتفق معه",
  "BRIDGE confirmed it exists with an independent source": "أكّد BRIDGE وجوده من مصدر مستقل",
  "Shown and reviewed inside BRIDGE": "عُرض وروجِع داخل BRIDGE",

  // Eligibility and evidence states
  "Appears satisfied": "يبدو مستوفى",
  "Appears unmet": "يبدو غير مستوفى",
  "Unresolved": "غير محسوم",
  "Not applicable": "لا ينطبق",
  "This requirement appears to be met": "يبدو أن هذا الشرط مستوفى",
  "This requirement appears not to be met": "يبدو أن هذا الشرط غير مستوفى",
  "Not enough information yet. This is not a failure": "لا توجد معلومات كافية بعد. وهذا ليس إخفاقًا",
  "This requirement does not apply": "هذا الشرط لا ينطبق",
  "Met": "مستوفى",
  "Partial": "جزئي",
  "Missing": "غير موجود",
  "Strong evidence linked": "دليل قوي مرتبط",
  "Some evidence linked": "بعض الأدلة مرتبطة",
  "No evidence linked yet": "لا يوجد دليل مرتبط بعد",

  // Opportunity confidence
  "A person checked the official source within 30 days": "راجع شخصٌ المصدر الرسمي خلال آخر 30 يومًا",
  "The last human check is older than 30 days": "آخر مراجعة بشرية أقدم من 30 يومًا",
  "Not yet checked against an official source": "لم تُراجَع بعد مقابل مصدر رسمي",
  "Something about this role needs attention": "هناك ما يستدعي الانتباه في هذه الوظيفة",

  // Language switch
  "Switch to Arabic": "التبديل إلى العربية",
  "Switch to English": "التبديل إلى الإنجليزية",
};

export function translate(text: string, lang: Lang): string {
  return lang === "ar" ? AR[text] ?? text : text;
}

const listeners = new Set<() => void>();

function readLang(): Lang {
  return document.documentElement.lang === "ar" ? "ar" : "en";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setLang(lang: Lang) {
  const root = document.documentElement;
  root.lang = lang;
  root.dir = lang === "ar" ? "rtl" : "ltr";
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Storage can be blocked; the choice then lasts for this page only.
  }
  listeners.forEach((listener) => listener());
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, readLang, () => "en" as Lang);
}

/** const t = useT(); t("English text") */
export function useT() {
  const lang = useLang();
  return (text: string) => translate(text, lang);
}
