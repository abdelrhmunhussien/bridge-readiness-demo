// Arabic strings for the landing page story (components/landing and bridge/Landing.tsx).
// Same rules as i18n.ts: the English text is the key. Illustration copy only; no API
// values or user content are translated here.

export const LANDING_AR: Record<string, string> = {
  // Calls to action
  "Your proof": "إثباتك",
  "Your path": "مسارك",

  // Story beats
  "Decode": "افهم",
  "Readiness": "الجاهزية",
  "Gap": "الفجوة",
  "Proof": "الإثبات",
  "Progression": "التقدّم",
  "Decode, prove, progress": "افهم، أثبت، تقدّم",

  // Beat 1: Decode
  "A role title becomes requirements you can check.": "يتحوّل المسمّى الوظيفي إلى متطلبات يمكنك التحقق منها.",
  "BRIDGE breaks a real posting into the requirements behind it, so you can see what the role actually asks for.":
    "يفكّك BRIDGE الإعلان الحقيقي إلى المتطلبات التي وراءه، لترى ما تطلبه الوظيفة فعلًا.",
  "New role: Backend intern": "وظيفة جديدة: متدرّب برمجة خلفية",
  "Decoded into requirements": "فُكِّك إلى متطلبات",
  "Decoding an unclear role title…": "جارٍ تفكيك مسمّى وظيفي غير واضح…",
  "API design": "تصميم الواجهات البرمجية",
  "SQL schema": "مخطط قاعدة بيانات SQL",
  "Auth and sessions": "تسجيل الدخول والجلسات",
  "Integration tests": "اختبارات التكامل",
  "Gap to close first": "الفجوة الأولى",

  // Beat 3: Gap
  "The one gap to close first": "الفجوة الأولى التي تُسدّ",
  "Your report names one gap: the requirement where better evidence would help most. Close it, then re-check.":
    "يحدّد تقريرك فجوة واحدة: المتطلب الذي يفيد فيه دليل أقوى أكثر من غيره. سدّها ثم أعد الفحص.",

  // Beat 4: Proof
  "Proof that was checked, not a score you bought.":
    "إثبات تم التحقق منه، لا درجة تشتريها.",
  "When your evidence is verified or demonstrated, it can become a pilot badge you control.":
    "عندما يصبح دليلك موثّقًا أو مُثبتًا، يمكن أن يتحول إلى شارة تجريبية تتحكم فيها.",
  "Illustration: a BRIDGE pilot badge specimen": "رسم توضيحي: نموذج لشارة BRIDGE التجريبية",
  "Pilot badge": "شارة تجريبية",
  "Pilot": "تجريبي",
  "Specimen": "نموذج",
  "What a badge states": "ما تذكره الشارة",
  "Covers": "تغطي",
  "Does not cover": "لا تغطي",
  "Evidence": "الدليل",
  "Reviewer": "المراجِع",
  "Rubric": "معايير التقييم",
  "Issued and expires": "تاريخ الإصدار والانتهاء",
  "The exact skill scope that was reviewed":
    "نطاق المهارة الذي رُوجِع بدقة",
  "What sits outside that review, stated plainly": "ما يقع خارج تلك المراجعة، بوضوح",
  "The work that was reviewed, linked": "العمل الذي رُوجِع، مع رابطه",
  "Who or what reviewed it: a named mentor or BRIDGE's rubric":
    "من راجعه أو ما راجعه: مرشد معروف بالاسم أو معايير BRIDGE",
  "The rubric used, with its version": "معايير التقييم المستخدمة وإصدارها",
  "Both dates, shown on the badge": "التاريخان، ظاهران على الشارة",
  "No ranking of people. A badge is issued only for verified or demonstrated evidence, shows who or what reviewed it, and you choose who can see it.":
    "لا ترتيب للأشخاص. لا تُصدر الشارة إلا لدليل موثّق أو مُثبت، وتُظهر من راجعه أو ما راجعه، وأنت تختار من يراها.",

  // Beat 5: Progression
  "Your evidence carries forward to the next role.": "أدلتك تنتقل معك إلى الوظيفة التالية.",
  "What you prove for one role stays with you. See which real roles it moves you toward.":
    "ما تثبته لوظيفة يبقى معك. اعرف أي وظائف حقيقية يقرّبك منها.",
  "The crossing": "العبور",
  "CV to role": "من السيرة الذاتية إلى الوظيفة",
  "Start": "البداية",
  "CV": "السيرة الذاتية",
  "Target": "الهدف",
  "Role": "الوظيفة",
  "Next role": "الوظيفة التالية",
  "The role you prove": "الوظيفة التي تثبت جاهزيتك لها",
  "Illustration: the span to the role you prove, then a dashed second span toward the next role":
    "رسم توضيحي: الجسر إلى الوظيفة التي تثبت جاهزيتك لها، ثم جسر ثانٍ متقطع نحو الوظيفة التالية",
  "Evidence you have already backed comes with you. The next role starts from it, not from zero.":
    "الأدلة التي دعمتها تأتي معك. تبدأ الوظيفة التالية منها، لا من الصفر.",

  // Real roles (GET /api/roles)
  "{count} real roles in the list today": "{count} وظيفة حقيقية في القائمة اليوم",
  "{count} real roles in the list today, from official postings by:": "{count} وظيفة حقيقية في القائمة اليوم، من إعلانات رسمية نشرتها:",
  "Each employer published its own posting. BRIDGE checks the posting; the employers do not endorse BRIDGE.":
    "نشر كل صاحب عمل إعلانه بنفسه. يراجع BRIDGE الإعلان، ولا يتبنّى أصحاب العمل BRIDGE.",
  "The role list could not be loaded.": "تعذّر تحميل قائمة الوظائف.",

  // Mentors section
  "Mentors who review the work": "مرشدون يراجعون العمل",
  "When a plan step needs human judgement, a listed mentor can review your project against its rubric.":
    "عندما تحتاج خطوة في الخطة إلى حكم بشري، يمكن لمرشد مدرج أن يراجع مشروعك وفق معاييره.",
  "See all {count} mentors": "اعرض كل المرشدين ({count})",
  "See all mentors": "اعرض كل المرشدين",

  // Hero poster
  "Illustration: four evidence columns, from claimed to demonstrated, carry the BRIDGE span toward a role, with a faint second span toward the next role":
    "رسم توضيحي: أربعة أعمدة أدلة، من المُدّعى إلى المُثبَت عمليًا، تحمل جسر BRIDGE نحو وظيفة، مع جسر ثانٍ خافت نحو الوظيفة التالية",
};
