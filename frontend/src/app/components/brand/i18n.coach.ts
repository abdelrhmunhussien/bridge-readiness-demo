// Arabic strings for /coach (components/coach), its links, and the skills graph on /skills. Same rules as i18n.ts:
// the English text is the key; API content (skill, lane and proof text) is never
// translated here: the coach API returns its own Arabic (labelAr, descriptionAr, .ar).

export const COACH_AR: Record<string, string> = {
  // Navigation
  "Progression coach": "مدرّب التقدّم",
  "Open the progression coach": "افتح مدرّب التقدّم",

  // Page
  "Draft market guide": "دليل سوق أولي",
  "Build a market-aligned skill map": "ابنِ خريطة مهارات متوافقة مع السوق",
  "Start with the core skills everyone needs, choose one lane, then make one proof artifact. This is a learning guide, not a score.":
    "ابدأ بالمهارات الأساسية التي يحتاجها الجميع، ثم اختر مسارًا واحدًا، ثم اصنع دليل إثبات واحدًا. هذا دليل تعلّم، وليس نتيجة.",
  "A learning guide, not a readiness score or a hiring prediction.": "دليل تعلّم، وليس نتيجة جاهزية ولا توقعًا للتوظيف.",
  "Loading the coach…": "جارٍ تحميل المدرّب…",
  "The coach guide could not be loaded.": "تعذّر تحميل دليل المدرّب.",
  "The coach guide is not available right now.": "دليل المدرّب غير متاح الآن.",

  // Core and lanes
  "{count} skills": "{count} مهارات",
  "{count} lanes": "{count} مسارات",
  "{count} role-specific skills": "{count} مهارات خاصة بالدور",
  "High demand": "طلب مرتفع",
  "Medium demand": "طلب متوسط",
  "Cross-role": "مشتركة بين الأدوار",
  "Role-specific": "خاصة بالدور",
  "How to read this guide": "كيف تقرأ هذا الدليل",
  "{postings} checked postings · {sources} sources · Draft": "{postings} إعلانات مُراجَعة · {sources} مصادر · مسودة",
  "Proof to build": "إثبات تبنيه",
  "A proof artifact makes your learning visible. It is not a readiness score.": "دليل الإثبات يجعل تعلّمك ظاهرًا. وهو ليس نتيجة جاهزية.",
  "Find a mentor": "ابحث عن مرشد",
  "Choose one lane": "اختر مسارًا واحدًا",
  "Pick the role family closest to where you want to go. You can come back and choose another lane later.":
    "اختر مجموعة الأدوار الأقرب إلى وجهتك. يمكنك العودة واختيار مسار آخر لاحقًا.",
  "Your selected lane": "المسار الذي اخترته",
  "Role-specific skills": "مهارات خاصة بالدور",
  "Choose a lane to see 3–5 role-specific skills and one proof artifact.": "اختر مسارًا لترى من 3 إلى 5 مهارات خاصة بالدور ودليل إثبات واحدًا.",
  "The core layer stays the same. The lane only changes the depth you add next.": "تبقى الطبقة الأساسية كما هي. المسار يغيّر فقط العمق الذي تضيفه بعد ذلك.",
  "What this guide does not do": "ما الذي لا يفعله هذا الدليل",
  "It does not change readiness, eligibility, or scoring. A human review and an approved requirement-set version are still required before any market signal can affect scoring.":
    "لا يغيّر الجاهزية ولا الأهلية ولا التقييم. ما زالت المراجعة البشرية ونسخة معتمدة من مجموعة المتطلبات شرطًا قبل أن تؤثر أي إشارة سوق في التقييم.",

  // Personalised
  "Each skill below also shows what your approved evidence backs, and at which trust level.":
    "تُظهر كل مهارة أدناه أيضًا ما تدعمه أدلتك الموافق عليها، وبأي مستوى ثقة.",
  "Not in your evidence yet": "ليست في أدلتك بعد",
  "Add your CV and approve your claims to see which of these skills your evidence already backs, and your next steps for the lane you choose.":
    "أضف سيرتك الذاتية ووافق على ادعاءاتك لترى أي هذه المهارات تدعمها أدلتك بالفعل، وخطواتك التالية للمسار الذي تختاره.",

  // Skills graph on /skills (components/skills/SkillMapGraph.tsx)
  "You": "أنت",
  "Tracks": "المسارات",
  "Zoom in": "تكبير",
  "Zoom out": "تصغير",
  "Fit to view": "ملاءمة العرض",
  "Click a track or a skill. Drag to pan; Ctrl or ⌘ + scroll to zoom.": "انقر على مسار أو مهارة. اسحب للتحريك، واستخدم Ctrl أو ⌘ مع التمرير للتكبير.",
  "Graph of your skills in {count} tracks. The same tracks and skills are listed below the graph.":
    "رسم بياني لمهاراتك في {count} مسارات. المسارات والمهارات نفسها مدرجة أسفل الرسم.",
  "Choose a track in the graph or above to see its skills and the evidence behind them.":
    "اختر مسارًا في الرسم أو أعلاه لترى مهاراته والأدلة وراءها.",
};
