// Arabic strings for the evidence, role-card, two-lens, decode and progression screens.
// Kept in their own file so parallel screen work does not collide in i18n.ts.
// `{name}` placeholders are filled after translation (see components/bridge/flow.tsx).

export const EVIDENCE_AR: Record<string, string> = {
  // API errors and estimates
  "You can try again in {seconds} seconds.": "يمكنك المحاولة مرة أخرى بعد {seconds} ثانية.",
  "Estimate": "تقدير",
  "Analysed": "محلَّل",
  "Estimate: carried from skills your evidence already backs for the role you analysed. Open the role for an analysed number.":
    "تقدير: منقول من مهارات تدعمها أدلتك في الوظيفة التي حللتها. افتح الوظيفة للحصول على رقم محلَّل.",
  "Experienced role": "وظيفة لذوي الخبرة",

  // Role cards and provenance
  "Official posting on {host}": "الإعلان الرسمي على {host}",
  "Official posting on {employer}'s job board": "الإعلان الرسمي على لوحة وظائف {employer}",
  "Posting {id}": "رقم الإعلان {id}",
  "Checked against the official posting on {date}": "تمت المطابقة مع الإعلان الرسمي في {date}",
  "Last checked against the official posting on {date}": "آخر مطابقة مع الإعلان الرسمي في {date}",
  "(opens in a new tab)": "(يفتح في علامة تبويب جديدة)",
  "Deadline {date}": "آخر موعد {date}",
  "Deadline not published": "لم يُنشر آخر موعد",
  "See my readiness": "اعرض جاهزيتي",
  "See my readiness for {title}": "اعرض جاهزيتي لوظيفة {title}",
  "All checked roles": "كل الوظائف التي تم التحقق منها",
  "Every role BRIDGE lists, as returned, with its check status and date.":
    "كل وظيفة يعرضها BRIDGE كما وردت، مع حالة التحقق وتاريخه.",

  // Two lenses
  "Fits you now": "تناسبك الآن",
  "Moves you toward your target": "تقرّبك من هدفك",
  "Internships and entry-level roles your evidence already reaches. Experienced roles are never listed here.":
    "فرص تدريب ووظائف للمبتدئين تصل إليها أدلتك بالفعل. لا تظهر هنا وظائف ذوي الخبرة أبدًا.",
  "Internships and entry-level roles your evidence already reaches, starting from your report for {title}.":
    "فرص تدريب ووظائف للمبتدئين تصل إليها أدلتك بالفعل، انطلاقًا من تقريرك لوظيفة {title}.",
  "Open one role below first. This list starts from the evidence BRIDGE linked in that report.":
    "افتح وظيفة واحدة من الأسفل أولًا. تبدأ هذه القائمة من الأدلة التي ربطها BRIDGE في ذلك التقرير.",
  "No checked role fits your evidence yet. Add a source or approve more claims, then open a role again.":
    "لا توجد بعدُ وظيفة تم التحقق منها تناسب أدلتك. أضف مصدرًا أو وافق على ادعاءات أكثر، ثم افتح وظيفة مرة أخرى.",
  "Pick the role you want to reach. Roles that share its skills are listed, including experienced roles.":
    "اختر الوظيفة التي تريد الوصول إليها. تظهر الوظائف التي تشاركها المهارات، ومنها وظائف ذوي الخبرة.",
  "Target role": "الوظيفة المستهدفة",
  "Choose a target role": "اختر وظيفة مستهدفة",
  "Choose a target role to see the checked roles that move you toward it.":
    "اختر وظيفة مستهدفة لترى الوظائف التي تم التحقق منها وتقرّبك منها.",
  "No checked role shares skills with this target yet.": "لا توجد بعدُ وظيفة تم التحقق منها تشارك هذا الهدف مهاراته.",
  "Fit and readiness appear here after you open one role and BRIDGE links your evidence to it.":
    "تظهر الملاءمة والجاهزية هنا بعد أن تفتح وظيفة واحدة ويربط BRIDGE أدلتك بها.",
  "Skills shared with your target": "مهارات مشتركة مع هدفك",
  "Your analysed role": "الوظيفة التي حللتها",
  "Your target": "هدفك",

  // GitHub sources
  "Add GitHub": "أضف GitHub",
  "BRIDGE reads public GitHub data and words each item as activity or presence, never as skill level.":
    "يقرأ BRIDGE بيانات GitHub العامة ويصف كل عنصر كنشاط أو وجود، وليس كمستوى مهارة أبدًا.",
  "GitHub items count toward readiness only when they back a CV claim you approved. The others are suggestions for your CV.":
    "لا تُحتسب عناصر GitHub في الجاهزية إلا إذا دعمت ادعاءً وافقت عليه في سيرتك الذاتية. أما البقية فهي اقتراحات لسيرتك.",
  "GitHub username": "اسم المستخدم على GitHub",
  "Check profile": "افحص الحساب",
  "Reading GitHub…": "جارٍ قراءة GitHub…",
  "Your own account. The repository check below uses it too.": "حسابك أنت. يستخدمه فحص المستودع في الأسفل أيضًا.",
  "{login} has no public repositories that are not forks, so there is nothing to add.":
    "لا توجد لدى {login} مستودعات عامة غير منسوخة (fork)، لذا لا يوجد ما يُضاف.",
  "Proposed from {login}: {count}.": "المقترح من {login}: {count}.",
  "Proposed from {repo}: {count}.": "المقترح من {repo}: {count}.",
  "Repository link": "رابط المستودع",
  "Check repository": "افحص المستودع",
  "A public repository. BRIDGE checks your username's commits in it; enter your username above first.":
    "مستودع عام. يتحقق BRIDGE من مساهمات (commits) اسم المستخدم الخاص بك فيه؛ أدخل اسم المستخدم في الأعلى أولًا.",
  "Proposed from GitHub": "مقترح من GitHub",
  "Proposed, not approved yet": "مقترح، لم تتم الموافقة عليه بعد",

  // Missing from CV
  "What your other sources add": "ما تضيفه مصادرك الأخرى",
  "BRIDGE compares your approved CV claims with your other sources. This changes no score by itself.":
    "يقارن BRIDGE ادعاءات سيرتك الذاتية التي وافقت عليها بمصادرك الأخرى. هذا وحده لا يغيّر أي درجة.",
  "Checking…": "جارٍ الفحص…",
  "Please check": "يُرجى المراجعة",
  "Sources disagree, please check.": "المصادر غير متفقة، يُرجى المراجعة.",
  "Not in your CV yet": "ليس في سيرتك الذاتية بعد",
  "Add this to your CV.": "أضف هذا إلى سيرتك الذاتية.",
  "Every item from your other sources matches a CV claim.": "كل عنصر من مصادرك الأخرى يطابق ادعاءً في سيرتك الذاتية.",
  "Your CV claims, with their other sources": "ادعاءات سيرتك الذاتية ومصادرها الأخرى",
  "Approve CV claims above to see which sources back them.": "وافق على ادعاءات سيرتك الذاتية في الأعلى لترى المصادر التي تدعمها.",
  "No other source backs this yet.": "لا يدعم هذا أي مصدر آخر بعد.",
  "Backed by": "مدعوم من",
  "CV": "السيرة الذاتية",
  "GitHub": "GitHub",
  "LinkedIn PDF": "ملف LinkedIn بصيغة PDF",
  "Manual entry": "إدخال يدوي",
  "Social media export": "ملف مُصدَّر من وسائل التواصل",
  "Screenshot": "لقطة شاشة",
  "Uploaded certificate": "شهادة مرفوعة",
  "Credential link": "رابط الشهادة",
  "Referee": "مرجع يؤكد",
  "Project review": "مراجعة مشروع",
  "Mentor review": "مراجعة مرشد",
  "Assessment": "تقييم",
  "Recorded answer": "إجابة مسجّلة",

  // Decode
  "Decode a posting you found": "حلّل إعلانًا وجدته",
  "Paste a job posting in Arabic or English. BRIDGE lists its requirements with the exact quote for each. The result is an unverified draft.":
    "الصق إعلان وظيفة بالعربية أو الإنجليزية. يسرد BRIDGE متطلباته مع الاقتباس الدقيق لكل منها. النتيجة مسودة غير متحقق منها.",
  "Posting text": "نص الإعلان",
  "Decode posting": "حلّل الإعلان",
  "Decoding…": "جارٍ التحليل…",
  "Reading the posting and checking every quote…": "جارٍ قراءة الإعلان والتحقق من كل اقتباس…",
  "Unverified draft, not a checked role": "مسودة غير متحقق منها، وليست وظيفة تم التحقق منها",
  "Untitled posting": "إعلان بلا عنوان",
  "Nobody has checked this posting against an official source. It is not added to the role list.":
    "لم يطابق أحد هذا الإعلان مع مصدر رسمي. ولا يُضاف إلى قائمة الوظائف.",
  "No requirement could be confirmed word for word in this posting.": "لم يمكن تأكيد أي متطلب حرفيًا في هذا الإعلان.",
  "Required": "مطلوب",
  "Weight {weight}": "الوزن {weight}",
  "{count} AI-proposed criteria were removed because their quote was not found in the posting.":
    "أُزيلت {count} من المعايير التي اقترحها الذكاء الاصطناعي لأن اقتباسها لم يوجد في الإعلان.",

  // Progression
  "Where your bridge extends": "إلى أين يمتد جسرك",
  "Note from BRIDGE's rules": "ملاحظة من قواعد BRIDGE",
  "Other checked roles that share skills with the evidence linked in this report.":
    "وظائف أخرى تم التحقق منها تشارك المهارات مع الأدلة المرتبطة في هذا التقرير.",
  "Analysed readiness for this role: {score}": "الجاهزية المحلَّلة لهذه الوظيفة: {score}",
  "No other checked role is listed right now.": "لا توجد حاليًا وظيفة أخرى تم التحقق منها.",
  "Your bridge extends to": "يمتد جسرك إلى",
  "None of your linked evidence carries to this role yet.": "لا ينتقل أي من أدلتك المرتبطة إلى هذه الوظيفة بعد.",
  "Biggest gap there": "أكبر فجوة هناك",
  "Analyse this role": "حلّل هذه الوظيفة",

  // Evidence approved outside the CV flow
  "Evidence from interview practice and reviews": "أدلة من التدرّب على المقابلة والمراجعات",
  "You approved these elsewhere in BRIDGE. They count toward your readiness while approved. Switch one off to stop it counting.":
    "وافقت على هذه العناصر في مكان آخر داخل BRIDGE. تُحتسب في جاهزيتك ما دامت موافَقًا عليها. أوقف أيًّا منها ليتوقف احتسابه.",
  "Approved. Switch off to stop this counting.": "موافَق عليه. أوقفه ليتوقف احتسابه.",
  "This browser blocked storage, so your change could not be kept.": "منع هذا المتصفح التخزين، لذلك تعذّر حفظ التغيير.",
};
