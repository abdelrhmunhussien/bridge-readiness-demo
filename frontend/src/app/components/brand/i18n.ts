"use client";

import { useSyncExternalStore } from "react";

import { TRUST_AR } from "./i18n.trust";
import { EVIDENCE_AR } from "./i18n-evidence";
import { FLOW_AR } from "./i18n.flow";
import { PROOF_AR } from "./i18n.proof";
import { PATH_AR } from "./i18n.path";
import { LANDING_AR } from "./i18n.landing";
import { SKILLS_AR } from "./i18n.skills";
import { COACH_AR } from "./i18n.coach";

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
  // Trust and people screens (saved, shared, badges, mentors, reviews): see i18n.trust.ts
  ...TRUST_AR,

  ...EVIDENCE_AR,
  ...FLOW_AR, // /proof, /path and their links: see i18n.flow.ts
  ...PROOF_AR, // /proof evidence wallet: see i18n.proof.ts
  ...PATH_AR, // /path page: see i18n.path.ts
  ...LANDING_AR,
  ...SKILLS_AR, // /skills and the market plan on /path: see i18n.skills.ts
  ...COACH_AR, // /coach progression coach: see i18n.coach.ts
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
  "No evidence": "لا يوجد دليل",
  "Relative weight": "الوزن النسبي",
  "Relative criterion weight": "الوزن النسبي للمعيار",

  // Opportunity confidence
  "A person checked the official source within 30 days": "راجع شخصٌ المصدر الرسمي خلال آخر 30 يومًا",
  "The last human check is older than 30 days": "آخر مراجعة بشرية أقدم من 30 يومًا",
  "Not yet checked against an official source": "لم تُراجَع بعد مقابل مصدر رسمي",
  "Something about this role needs attention": "هناك ما يستدعي الانتباه في هذه الوظيفة",
  "Primary-source checked on {date}": "روجِعت مقابل المصدر الرسمي في {date}",
  "Primary-source checked": "روجِعت مقابل المصدر الرسمي",
  "Check outdated · last checked on {date}": "المراجعة قديمة · آخر مراجعة في {date}",
  "Check outdated": "المراجعة قديمة",
  "Warning signals": "إشارات تحذير",
  "Unverified": "غير متحقق منها",

  // Flow screens: upload, review, roles, report
  "Upload a file": "رفع ملف",
  "Paste text": "لصق النص",
  "Drop your CV here, or browse": "أسقط سيرتك الذاتية هنا، أو تصفّح الملفات",
  "PDF, DOCX or TXT · up to 5 MB · Arabic or English": "PDF أو DOCX أو TXT · حتى 5 ميجابايت · بالعربية أو الإنجليزية",
  "CV text": "نص السيرة الذاتية",
  "Your CV is read in memory and not stored. Nothing counts until you approve it.": "تُقرأ سيرتك الذاتية في الذاكرة ولا تُخزَّن. لا يُحتسب شيء حتى توافق عليه.",
  "Extracting…": "جارٍ الاستخراج…",
  "How to add your CV": "كيف تضيف سيرتك الذاتية",
  "Remove file": "إزالة الملف",
  "Extract my claims": "استخرج ادعاءاتي",
  "Backed up by your LinkedIn PDF": "مدعوم بملف LinkedIn الخاص بك",
  "Backs up:": "يدعم:",
  "Profile details found in your CV": "بيانات الملف الشخصي الموجودة في سيرتك الذاتية",
  "Claims from your CV": "ادعاءات من سيرتك الذاتية",
  "Approve the ones that are accurate. Only approved claims count toward any view.": "وافق على الصحيح منها. لا تُحتسب إلا الادعاءات التي توافق عليها.",
  "Approve all": "الموافقة على الكل",
  "No claims could be extracted from this CV. Try another file or paste the text instead.": "تعذّر استخراج ادعاءات من هذه السيرة الذاتية. جرّب ملفًا آخر أو الصق النص بدلًا من ذلك.",
  "Back up your claims": "ادعم ادعاءاتك",
  "Add your LinkedIn profile saved as PDF. Items that back up a CV claim count as Supported evidence.": "أضف ملفك على LinkedIn محفوظًا بصيغة PDF. العناصر التي تدعم ادعاءً في سيرتك تُحتسب دليلًا «مدعومًا».",
  "Add LinkedIn PDF": "إضافة ملف LinkedIn بصيغة PDF",
  "PDF only. Up to 5 MB.": "PDF فقط. حتى 5 ميجابايت.",
  "Where do you want to go?": "إلى أين تريد أن تصل؟",
  "Choose a target role family. Fit shows whether a role moves you toward it.": "اختر مجال الوظيفة المستهدفة. يوضّح «التوافق» ما إذا كانت الوظيفة تقرّبك منه.",
  "Target role family": "مجال الوظيفة المستهدفة",
  "No checked roles yet.": "لا توجد وظائف مُراجَعة بعد.",
  "Roles appear here only after a person checks them against the official source. Check back soon.": "تظهر الوظائف هنا فقط بعد أن يراجعها شخص مقابل المصدر الرسمي. عُد قريبًا.",
  "Demo fixtures — not real roles": "بيانات تجريبية — ليست وظائف حقيقية",
  "Opportunity confidence": "الثقة في الفرصة",
  "In plain words": "بكلمات بسيطة",
  "Written by AI from the computed results. The numbers come from code.": "كتبه الذكاء الاصطناعي اعتمادًا على النتائج المحسوبة. الأرقام يحسبها الكود.",
  "The evidence behind your readiness": "الأدلة وراء جاهزيتك",
  "Each selection criterion, its best evidence and where that evidence came from.": "كل معيار اختيار، وأفضل دليل عليه، ومصدر هذا الدليل.",
  "No selection criteria were returned for this report.": "لم تُرجَع معايير اختيار لهذا التقرير.",
  "Practise the interview": "تدرّب على المقابلة",
  "Answer one first-round question for a tech internship, out loud or typed. You get a content band with the exact quote behind it, plus measured delivery. Practice feedback, not a hiring prediction.": "أجب عن سؤال واحد من الجولة الأولى لتدريب تقني، بصوتك أو كتابةً. ستحصل على تقييم للمحتوى مع الاقتباس الدقيق الذي يستند إليه، وقياس لطريقة الإلقاء. ملاحظات للتدريب، وليست توقعًا للتوظيف.",
  "Start interview practice": "ابدأ التدريب على المقابلة",
  "Readiness": "الجاهزية",
  "Fit": "التوافق",
  "Eligibility": "الأهلية",
  "How strong is the evidence for the selection criteria?": "ما مدى قوة الأدلة على معايير الاختيار؟",
  "How relevant is your profile, and does this role move you toward your target?": "ما مدى ملاءمة ملفك، وهل تقرّبك هذه الوظيفة من هدفك؟",
  "Do you appear to meet the mandatory requirements?": "هل يبدو أنك تستوفي الشروط الإلزامية؟",
  "No highest-impact gap was returned for this report.": "لم تُرجَع فجوة ذات أثر أكبر لهذا التقرير.",
  "Highest-impact gap": "الفجوة الأكبر أثرًا",
  "Best evidence now": "أفضل دليل حاليًا",
  "Stronger evidence here would raise your readiness more than any other criterion.": "دليل أقوى هنا يرفع جاهزيتك أكثر من أي معيار آخر.",
  "See what stronger evidence would change": "شاهد ما الذي يغيّره دليل أقوى",
  "No change": "لا تغيير",
  "{change} vs now": "{change} مقارنةً بالآن",
  "Recalculated by BRIDGE's scoring rules, with no AI. A scenario only: it adds no evidence.":
    "يعيد BRIDGE الحساب بقواعد التقييم الخاصة به، دون ذكاء اصطناعي. هذا سيناريو فقط: لا يضيف أي دليل.",
  "Pick a level below to see the change.": "اختر مستوى أدناه لترى التغيير.",
  "Assumed evidence level for {criterion}": "مستوى الدليل المفترض لـ {criterion}",
  "The what-if score could not be calculated.": "تعذّر حساب نتيجة «ماذا لو».",
  "now": "الآن",
  "What if you added evidence?": "ماذا لو أضفت دليلًا؟",
  "Reset": "إعادة الضبط",
  "Recalculating…": "جارٍ إعادة الحساب…",
  "No criteria are available for a what-if scenario.": "لا توجد معايير متاحة لسيناريو «ماذا لو».",
  "If I add evidence at level": "إذا أضفت دليلًا بمستوى",
  "No approved evidence is linked to this criterion yet.": "لا يوجد دليل موافَق عليه مرتبط بهذا المعيار بعد.",
  "Moves you toward your target role": "تقرّبك من وظيفتك المستهدفة",
  "Adjacent to your target role": "قريبة من وظيفتك المستهدفة",
  "Off your target path": "خارج مسارك المستهدف",
  "No target role chosen": "لم تُختر وظيفة مستهدفة",
  "out of 100": "من 100",
  "Your CV": "سيرتك الذاتية",
  "Review evidence": "مراجعة الأدلة",
  "Report": "التقرير",

  "Approved": "تمت الموافقة",
  "Approve": "موافقة",
  "Hide quote": "إخفاء الاقتباس",
  "Show quote": "إظهار الاقتباس",
  "Not found": "غير موجود",
  "Hide evidence": "إخفاء الأدلة",
  "Show evidence": "إظهار الأدلة",
  "No linked evidence": "لا يوجد دليل مرتبط",
  "Internship": "تدريب",
  "Entry-level job": "وظيفة للمبتدئين",
  "Uploading…": "جارٍ الرفع…",
  "Approve at least one claim": "وافق على ادعاء واحد على الأقل",
  "{count} approved": "تمت الموافقة على {count}",
  "{count} approved.": "تمت الموافقة على {count}.",
  "Choose a target, or “Not sure yet”": "اختر هدفًا، أو «لست متأكدًا بعد»",
  "Approve at least one claim to continue.": "وافق على ادعاء واحد على الأقل للمتابعة.",
  "Choose a target role family, or “Not sure yet”.": "اختر مجال الوظيفة المستهدفة، أو «لست متأكدًا بعد».",

  "Education": "التعليم",
  "Major": "التخصص",
  "Graduation": "التخرج",
  "Location": "الموقع",
  "English": "الإنجليزية",
  "Skill": "مهارة",
  "Experience": "خبرة",
  "Project": "مشروع",
  "Achievement": "إنجاز",
  "Certificate": "شهادة",
  "Language": "لغة",
  "(optional)": "(اختياري)",
  "Not sure yet": "لست متأكدًا بعد",
  "Backend": "الواجهة الخلفية (Backend)",
  "Frontend": "الواجهة الأمامية (Frontend)",
  "Full-stack": "التطوير المتكامل (Full-stack)",
  "Mobile": "تطبيقات الجوال",
  "Data": "البيانات",
  "Machine learning and AI": "تعلّم الآلة والذكاء الاصطناعي",
  "DevOps and cloud": "DevOps والحوسبة السحابية",
  "Quality assurance": "ضمان الجودة",
  "Embedded systems": "الأنظمة المدمجة",
  "Cybersecurity": "الأمن السيبراني",
  "Other tech role": "وظيفة تقنية أخرى",

  "Level 1 of 4": "المستوى 1 من 4",
  "Level 2 of 4": "المستوى 2 من 4",
  "Level 3 of 4": "المستوى 3 من 4",
  "Level 4 of 4": "المستوى 4 من 4",

  // Skill graph and learning tracks
  "Your skill map": "خريطة مهاراتك",
  "Bar height is your evidence today. Click a skill to open its learning track.": "ارتفاع العمود يمثّل أدلتك اليوم. انقر على مهارة لفتح مسار تعلّمها.",
  "Sub-skills in learning order. Bar height is difficulty. Click one to see its project.": "مهارات فرعية بترتيب التعلّم. ارتفاع العمود يمثّل الصعوبة. انقر على واحدة لترى مشروعها.",
  "All skills": "كل المهارات",
  "Loading track…": "جارٍ تحميل المسار…",
  "Track coming": "المسار قيد الإعداد",
  "Tracks could not be loaded. Please try again.": "تعذّر تحميل المسارات. حاول مرة أخرى.",
  "A person has not checked a learning track for this skill yet. Only checked tracks are shown.": "لم يراجع أحد مسار تعلّم لهذه المهارة بعد. لا نعرض إلا المسارات المُراجَعة.",
  "Skills": "المهارات",
  "Sub-skills": "المهارات الفرعية",
  "Beginner": "مبتدئ",
  "Intermediate": "متوسط",
  "Advanced": "متقدم",
  "hours": "ساعات",
  "What a reviewer checks": "ما الذي يتحقق منه المراجِع",
  "Checked resources": "مصادر مُراجَعة",
  "free": "مجاني",
  "Follow-ups": "المتابعات",
  "Day": "اليوم",
  "Checked by": "راجعه",

  "Done": "مكتمل",
  "Recommended next": "الخطوة التالية المقترحة",
  "Later": "لاحقًا",
  "Skipped": "تم تخطيها",
  "A mentor reviewed this project against the rubric.": "راجع مرشدٌ هذا المشروع وفق معايير التقييم.",
  "Your evidence for this skill is already verified, so the beginner step is skipped.": "أدلتك على هذه المهارة موثّقة بالفعل، لذلك تُخطّت خطوة المبتدئين.",
  "Recommended next: the first step you have not completed.": "الخطوة التالية المقترحة: أول خطوة لم تُكملها بعد.",
  "Unlocks after the steps before it.": "تُفتح بعد إكمال الخطوات التي قبلها.",
  "Your path through this skill: done steps are full, your recommended next step is highlighted.": "مسارك في هذه المهارة: الخطوات المكتملة ممتلئة، وخطوتك التالية المقترحة مميّزة.",

  // Language switch
  "Switch to Arabic": "التبديل إلى العربية",
  "Switch to English": "التبديل إلى الإنجليزية",

  // Account and sign-in
  "Sign in": "تسجيل الدخول",
  "Sign up": "إنشاء حساب",
  "Sign out": "تسجيل الخروج",
  "Account": "الحساب",
  "Your account": "حسابك",
  "Sign in to BRIDGE": "سجّل الدخول إلى BRIDGE",
  "Create your BRIDGE account": "أنشئ حسابك في BRIDGE",
  "Sign in to save your analyses and share them with a mentor. You can still use BRIDGE without an account.":
    "سجّل الدخول لحفظ تحليلاتك ومشاركتها مع مرشد. ما زال بإمكانك استخدام BRIDGE دون حساب.",
  "An account lets you save analyses and share them with a mentor. Everything else works without one.":
    "يتيح لك الحساب حفظ التحليلات ومشاركتها مع مرشد. كل شيء آخر يعمل دون حساب.",
  "Email": "البريد الإلكتروني",
  "Password": "كلمة المرور",
  "At least 8 characters.": "8 أحرف على الأقل.",
  "Show password": "إظهار كلمة المرور",
  "Hide password": "إخفاء كلمة المرور",
  "Signing in…": "جارٍ تسجيل الدخول…",
  "Creating your account…": "جارٍ إنشاء حسابك…",
  "Signing out…": "جارٍ تسجيل الخروج…",
  "No account yet?": "ليس لديك حساب؟",
  "Already have an account?": "لديك حساب بالفعل؟",
  "Continue without an account": "المتابعة دون حساب",
  "Back to BRIDGE": "العودة إلى BRIDGE",
  "Check your email": "تحقّق من بريدك الإلكتروني",
  "We sent you a confirmation link. Open it on this device to finish creating your account.":
    "أرسلنا إليك رابط تأكيد. افتحه على هذا الجهاز لإكمال إنشاء حسابك.",
  "Your email is confirmed. Sign in to continue.": "تم تأكيد بريدك الإلكتروني. سجّل الدخول للمتابعة.",
  "Your email link was opened. If you signed up in another browser or on another device, sign in here with your email and password.":
    "تم فتح رابط بريدك الإلكتروني. إذا أنشأت حسابك من متصفح أو جهاز آخر، سجّل الدخول هنا ببريدك الإلكتروني وكلمة المرور.",
  "The confirmation link did not work. It may have expired. Sign in, or sign up again.":
    "لم يعمل رابط التأكيد، ربما انتهت صلاحيته. سجّل الدخول أو أنشئ حسابًا من جديد.",
  "Enter your email and password.": "أدخل بريدك الإلكتروني وكلمة المرور.",
  "Email or password is incorrect.": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
  "Confirm your email first, then sign in.": "أكّد بريدك الإلكتروني أولًا، ثم سجّل الدخول.",
  "An account with this email already exists. Sign in instead.": "يوجد حساب بهذا البريد الإلكتروني بالفعل. سجّل الدخول بدلًا من ذلك.",
  "Choose a stronger password (at least 8 characters).": "اختر كلمة مرور أقوى (8 أحرف على الأقل).",
  "Too many attempts. Please wait a minute and try again.": "محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.",
  "New accounts are not open yet.": "لم يُفتح إنشاء الحسابات بعد.",
  "Check the email address and try again.": "تحقّق من البريد الإلكتروني وحاول مرة أخرى.",
  "Something went wrong. Please try again.": "حدث خطأ ما. حاول مرة أخرى.",
  "Could not reach sign-in. Check your connection and try again.": "تعذّر الوصول إلى خدمة تسجيل الدخول. تحقّق من اتصالك وحاول مرة أخرى.",
  "Sign-in is not available right now.": "تسجيل الدخول غير متاح حاليًا.",
  "Signed in as": "مسجّل الدخول باسم",
  "Role": "الدور",
  "Learner": "متعلّم",
  "Mentor": "مرشد",
  "Company": "شركة",
  "Checking your account…": "جارٍ التحقق من حسابك…",
  "Your role could not be loaded.": "تعذّر تحميل دورك.",
  "You are signed out.": "لقد سجّلت الخروج.",
  "Your role is set by BRIDGE, not by you. Mentor and company accounts are set up by invitation.":
    "يحدّد BRIDGE دورك، لا أنت. تُنشأ حسابات المرشدين والشركات بدعوة.",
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
