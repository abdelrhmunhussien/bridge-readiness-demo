// Arabic strings for /proof (the evidence wallet, components/proof/**). Same rules as
// i18n.ts: the English text is the key; user content and API values are never translated.

export const PROOF_AR: Record<string, string> = {
  // Header and states
  "BRIDGE shows how much of each claim is backed, never how good you are.":
    "يُظهر BRIDGE مدى دعم الأدلة لكل ادعاء، ولا يحكم أبدًا على مدى براعتك.",
  "Loading…": "جارٍ التحميل…",
  "Checking your sources…": "جارٍ فحص مصادرك…",
  "Back to your report": "العودة إلى تقريرك",

  // Trust ladder
  "Your trust ladder": "سُلّم الثقة الخاص بك",
  "How many of your approved items count at each level. The level comes from the source type, never from the AI.":
    "عدد العناصر التي وافقت عليها والتي تُحتسب في كل مستوى. يأتي المستوى من نوع المصدر، وليس من الذكاء الاصطناعي أبدًا.",
  "Items that count: {count}": "العناصر المحتسبة: {count}",
  "{count} {level} item not counted yet: add it to your CV": "{count} عنصر بمستوى «{level}» لم يُحتسب بعد: أضفه إلى سيرتك الذاتية",
  "{count} {level} items not counted yet: add them to your CV": "{count} عناصر بمستوى «{level}» لم تُحتسب بعد: أضفها إلى سيرتك الذاتية",
  "Step {n} of 4": "الدرجة {n} من 4",
  "Can reach it:": "يمكن أن يصل إليه:",
  "Only you say it.": "أنت وحدك من يقوله.",
  "A second source you supplied agrees.": "مصدر ثانٍ قدّمته يتفق معه.",
  "BRIDGE confirmed the evidence exists with an independent source.": "أكّد BRIDGE وجود الدليل من مصدر مستقل.",
  "Shown inside BRIDGE and reviewed.": "عُرض داخل BRIDGE وروجِع.",
  "Your CV or a manual entry.": "سيرتك الذاتية أو إدخال يدوي.",
  "A LinkedIn PDF, a social media export, screenshots of your own posts, uploaded certificates or letters.":
    "ملف LinkedIn بصيغة PDF، أو ملف مُصدَّر من وسائل التواصل، أو لقطات شاشة لمنشوراتك، أو شهادات أو خطابات مرفوعة.",
  "Public GitHub activity fetched by BRIDGE, a credential link BRIDGE resolves, or a referee who confirms through BRIDGE.":
    "نشاط عام على GitHub يجلبه BRIDGE، أو رابط شهادة يتحقق منه BRIDGE، أو مرجع يؤكد عبر BRIDGE.",
  "Plan projects reviewed against a rubric, assessment answers, or recorded interview answers scored on content.":
    "مشروعات الخطة المراجَعة وفق معايير تقييم، أو إجابات التقييم، أو إجابات مقابلة مسجّلة مُقيَّمة على المحتوى.",
  "Anything you upload is at most Supported. Verified means BRIDGE confirmed the evidence exists; GitHub activity shows activity, not mastery.":
    "أي شيء ترفعه يصل إلى «مدعوم» على الأكثر. «موثَّق» يعني أن BRIDGE أكّد وجود الدليل؛ ونشاط GitHub يُظهر نشاطًا، لا إتقانًا.",

  // Claims wallet
  "Your claims": "ادعاءاتك",
  "Each claim from your CV, with how much of it your other sources back. Changing an approval clears your last report until you open it again.":
    "كل ادعاء من سيرتك الذاتية، ومدى دعم مصادرك الأخرى له. تغيير الموافقة يمسح تقريرك الأخير حتى تفتحه من جديد.",
  "{approved} of {total} approved": "{approved} من {total} موافَق عليها",
  "No CV claims yet. Add your CV to start.": "لا توجد ادعاءات من السيرة الذاتية بعد. أضف سيرتك الذاتية للبدء.",
  "Approve this claim so it counts.": "وافق على هذا الادعاء ليُحتسب.",
  "Its own level": "مستواه وحده",
  "With your other sources": "مع مصادرك الأخرى",
  "Not approved, so it does not count.": "غير موافَق عليه، لذلك لا يُحتسب.",
  "Not checked yet.": "لم يُفحص بعد.",
  "How to move this up": "كيف ترفع مستواه",
  "Coming soon": "قريبًا",
  "Add your LinkedIn PDF": "أضف ملف LinkedIn بصيغة PDF",
  "If your LinkedIn profile shows the same thing, it can lead to Supported.":
    "إذا أظهر ملفك على LinkedIn الشيء نفسه، فقد يؤدي ذلك إلى «مدعوم».",
  "Add your GitHub": "أضف حسابك على GitHub",
  "For technical skills and projects, public GitHub activity that matches can lead to Verified. It shows activity, not mastery.":
    "للمهارات والمشروعات التقنية، قد يؤدي نشاط GitHub العام المطابق إلى «موثَّق». وهو يُظهر نشاطًا، لا إتقانًا.",
  "Add a credential link": "أضف رابط شهادة",
  "A credential page on the issuer's site that BRIDGE resolves can lead to Verified.":
    "صفحة شهادة على موقع الجهة المُصدِرة يتحقق منها BRIDGE قد تؤدي إلى «موثَّق».",
  "Practise an interview": "تدرّب على مقابلة",
  "Recorded answers scored on content can become Demonstrated evidence.":
    "الإجابات المسجّلة المُقيَّمة على المحتوى قد تصبح دليلًا «مُثبَتًا عمليًا».",
  "Get a project reviewed by a mentor": "اطلب من مرشد مراجعة مشروع",
  "A plan project reviewed against a rubric can become Demonstrated evidence.":
    "مشروع من الخطة يُراجَع وفق معايير تقييم قد يصبح دليلًا «مُثبَتًا عمليًا».",
  "These actions can add evidence; the level comes from the source, never from a promise.":
    "هذه الخطوات قد تضيف أدلة؛ ويأتي المستوى من المصدر، لا من وعد.",

  // Not in your CV yet
  "Items your other sources show that no CV claim covers. They earn no credit until a matching claim is in your CV.":
    "عناصر تُظهرها مصادرك الأخرى ولا يغطيها أي ادعاء في سيرتك الذاتية. لا تُحتسب حتى يوجد ادعاء مطابق في سيرتك.",
  "Add a LinkedIn PDF or your GitHub to see what your other sources add.":
    "أضف ملف LinkedIn بصيغة PDF أو حسابك على GitHub لترى ما تضيفه مصادرك الأخرى.",

  // Approved elsewhere
  "Nothing approved from interview practice or reviews yet.": "لا يوجد بعد ما وافقت عليه من التدرّب على المقابلات أو المراجعات.",

  // Badges
  "Badges": "الشارات",
  "Specimen": "نموذج",
  "A Pilot badge covers one reviewed scope, shows its evidence, reviewer, rubric version and expiry, and stays private until you share it. Only Verified or Demonstrated evidence can earn one. Payment buys a review, never a badge.":
    "تغطي الشارة التجريبية نطاقًا واحدًا تمت مراجعته، وتعرض أدلته والمراجِع وإصدار معايير التقييم وتاريخ الانتهاء، وتبقى خاصة حتى تشاركها. لا يمنحها إلا دليل «موثَّق» أو «مُثبَت عمليًا». الدفع يشتري مراجعة، ولا يشتري شارة أبدًا.",
  "The seal shown here is a specimen, not an issued badge.": "الختم المعروض هنا نموذج، وليس شارة صادرة.",
  "See your badges in Saved": "اعرض شاراتك في المحفوظات",
  "Sign in to keep and see your badges": "سجّل الدخول لتحفظ شاراتك وتراها",
  "Sign-in is not available here, so badges cannot be kept.": "تسجيل الدخول غير متاح هنا، لذا لا يمكن حفظ الشارات.",
};
