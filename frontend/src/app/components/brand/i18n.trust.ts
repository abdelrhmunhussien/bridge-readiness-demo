// Arabic strings for the trust and people screens: saved analyses, shared with me,
// badges, mentors, review requests, the mentor queue, the pre-check and the interview
// approve step. Same rules as i18n.ts: the English text is the key; user content and
// API values (claims, quotes, reasons, `detail`) are never translated.

export const TRUST_AR: Record<string, string> = {
  // Account links
  "Your BRIDGE pages": "صفحاتك في BRIDGE",
  "Saved": "المحفوظات",
  "Reviews": "المراجعات",
  "Mentors": "المرشدون",
  "Shared with me": "ما شاركه الآخرون معي",
  "Review queue": "قائمة المراجعة",

  // Common states
  "You can still use BRIDGE without an account.": "لا يزال بإمكانك استخدام BRIDGE بدون حساب.",
  "Your account does not have access to this page.": "لا يملك حسابك صلاحية الوصول إلى هذه الصفحة.",
  "Please wait a moment and try again.": "انتظر لحظة ثم حاول مرة أخرى.",
  "Try again in": "حاول مرة أخرى بعد",
  "seconds.": "ثانية.",
  "Saving is unavailable on this server for now. Everything else still works.":
    "الحفظ غير متاح على هذا الخادم حاليًا. كل شيء آخر يعمل كالمعتاد.",
  "Open": "فتح",
  "Close": "إغلاق",
  "Opening…": "جارٍ الفتح…",
  "Delete": "حذف",
  "Revoke": "إلغاء المشاركة",
  "Sending…": "جارٍ الإرسال…",
  "Checking…": "جارٍ التحقق…",
  "Status": "الحالة",
  "Reason": "السبب",
  "Source": "المصدر",
  "Evidence": "الأدلة",
  "Rules": "القواعد",
  "requirement set": "مجموعة المتطلبات",
  "Requirement set": "مجموعة المتطلبات",
  "Selection criteria": "معايير الاختيار",
  "Saved on": "حُفظ في",
  "Shared on": "شورك في",
  "Experienced role": "وظيفة لذوي الخبرة",
  "No evidence is stored with this analysis.": "لا توجد أدلة محفوظة مع هذا التحليل.",

  // Saved analyses and shares
  "My saved analyses": "تحليلاتي المحفوظة",
  "Analyses you saved to your account, and who you shared them with. Numbers were computed by BRIDGE when you saved.":
    "التحليلات التي حفظتها في حسابك، ومن شاركتها معه. حسب BRIDGE الأرقام عند الحفظ.",
  "Sign in to see your saved analyses.": "سجّل الدخول لترى تحليلاتك المحفوظة.",
  "Saved analyses are for learner accounts.": "التحليلات المحفوظة متاحة لحسابات المتعلّمين.",
  "Saved analyses": "التحليلات المحفوظة",
  "Loading your saved analyses…": "جارٍ تحميل تحليلاتك المحفوظة…",
  "No saved analyses yet.": "لا توجد تحليلات محفوظة بعد.",
  "Run an analysis for a role, then choose Save on the report.": "حلّل جاهزيتك لوظيفة، ثم اختر الحفظ في التقرير.",
  "Delete this saved analysis? This cannot be undone.": "هل تحذف هذا التحليل المحفوظ؟ لا يمكن التراجع عن ذلك.",
  "My shares": "مشاركاتي",
  "A share lets one mentor or company read your saved analyses. Revoking cuts access at once.":
    "تتيح المشاركة لمرشد أو شركة واحدة قراءة تحليلاتك المحفوظة. إلغاء المشاركة يوقف الوصول فورًا.",
  "Loading your shares…": "جارٍ تحميل مشاركاتك…",
  "You have not shared anything yet.": "لم تشارك أي شيء بعد.",
  "Company account": "حساب شركة",
  "Active": "نشطة",
  "Revoked on": "أُلغيت في",

  // Save and share bar
  "Save and share": "الحفظ والمشاركة",
  "Sign in to save": "سجّل الدخول للحفظ",
  "this analysis and share it with a mentor.": "، ثم احفظ هذا التحليل وشاركه مع مرشد.",
  "Saving needs an account, and sign-in is not available right now.": "يتطلّب الحفظ حسابًا، وتسجيل الدخول غير متاح حاليًا.",
  "Saving analyses is for learner accounts.": "حفظ التحليلات متاح لحسابات المتعلّمين.",
  "Save to my account": "احفظ في حسابي",
  "Saving…": "جارٍ الحفظ…",
  "Saved.": "تم الحفظ.",
  "Share with a mentor": "شارك مع مرشد",
  "Choose a mentor. They see only your saved analyses, until you revoke the share.":
    "اختر مرشدًا. سيرى تحليلاتك المحفوظة فقط، إلى أن تلغي المشاركة.",
  "Share": "مشاركة",
  "Sharing…": "جارٍ المشاركة…",
  "Shared. You can revoke it any time in": "تمت المشاركة. يمكنك إلغاؤها في أي وقت من",
  "This mentor isn't set up yet.": "لم يُجهَّز حساب هذا المرشد بعد.",
  "Loading mentors…": "جارٍ تحميل المرشدين…",
  "No mentors are listed yet.": "لا يوجد مرشدون مدرجون بعد.",

  // Shared with me
  "Analyses learners chose to share with you. You see only what they approved, and access ends when they revoke it.":
    "تحليلات اختار المتعلّمون مشاركتها معك. ترى فقط ما وافقوا عليه، وينتهي الوصول عندما يلغون المشاركة.",
  "Sign in with your mentor or company account to see what learners shared with you.":
    "سجّل الدخول بحساب المرشد أو الشركة لترى ما شاركه المتعلّمون معك.",
  "This page is for mentor and company accounts.": "هذه الصفحة لحسابات المرشدين والشركات.",
  "Loading shares…": "جارٍ تحميل المشاركات…",
  "Nothing has been shared with you yet.": "لم يشارك أحد شيئًا معك بعد.",
  "When a learner shares their analyses with you, they appear here.": "عندما يشارك متعلّم تحليلاته معك، تظهر هنا.",
  "Learner share": "مشاركة متعلّم",
  "This learner has no saved analyses yet.": "لا توجد لدى هذا المتعلّم تحليلات محفوظة بعد.",

  // Badges
  "Issue pilot badge": "أصدر شارة تجريبية",
  "Pilot badge issued.": "صدرت الشارة التجريبية.",
  "Open badge page": "افتح صفحة الشارة",
  "The badge was not issued.": "لم تصدر الشارة.",
  "Loading badge…": "جارٍ تحميل الشارة…",
  "A private badge can be seen only by its holder.": "الشارة الخاصة لا يراها إلا صاحبها.",
  "Pilot": "تجريبية",
  "Renewal due": "تحتاج إلى تجديد",
  "Expired": "منتهية",
  "Revoked": "ملغاة",
  "Skill evidence badge for": "شارة دليل مهارة لوظيفة",
  "Appeal": "الاعتراض",
  "Pilot badge. It covers only the scope shown and is not a hiring prediction.":
    "شارة تجريبية. تغطي النطاق المعروض فقط، وليست توقعًا للتوظيف.",
  "Scope": "النطاق",
  "Employer": "جهة التوظيف",
  "Criterion": "المعيار",
  "Does not cover": "لا تغطي",
  "A hiring decision or prediction": "قرار توظيف أو توقعًا له",
  "Reviewer": "المراجع",
  "Record": "السجل",
  "Rubric version": "إصدار معايير التقييم",
  "Issued on": "صدرت في",
  "Expires on": "تنتهي في",
  "Sharing": "المشاركة",
  "Private: only you can open this page.": "خاصة: أنت وحدك من يستطيع فتح هذه الصفحة.",
  "Anyone with the link can open this page.": "يستطيع أي شخص لديه الرابط فتح هذه الصفحة.",
  "Visibility (badge holder only)": "الظهور (لصاحب الشارة فقط)",
  "Private": "خاصة",
  "Anyone with the link": "أي شخص لديه الرابط",
  "Copy link": "انسخ الرابط",
  "Link copied.": "تم نسخ الرابط.",
  "Copy did not work. Copy the address from your browser.": "لم ينجح النسخ. انسخ العنوان من المتصفح.",

  // Mentors
  "Mentors review a plan project against its rubric when a step needs human judgement. Only people who agreed to be listed appear here.":
    "يراجع المرشدون مشروع الخطة وفق معاييره عندما تحتاج خطوة إلى حكم بشري. لا يظهر هنا إلا من وافق على إدراجه.",
  "BRIDGE lists a mentor only after they agree to it. Check back later; your plan and pre-checks still work without one.":
    "لا يدرج BRIDGE مرشدًا إلا بعد موافقته. عُد لاحقًا؛ خطتك والفحوص الآلية تعمل بدون مرشد.",
  "Founding mentor": "مرشد مؤسِّس",
  "Alumni mentor": "مرشد من الخريجين",
  "Expert mentor": "مرشد خبير",
  "Direct critique": "نقد مباشر",
  "Encouraging": "مشجِّع",
  "Structured": "منظَّم",
  "Open-ended": "منفتح",
  "Arabic": "العربية",
  "Book a session": "احجز جلسة",

  // Pre-check and review requests
  "Get this project reviewed": "اطلب مراجعة هذا المشروع",
  "First run the automated pre-check on your repository. It is not a review and changes no score.":
    "شغّل أولًا الفحص الآلي على مستودعك. هو ليس مراجعة ولا يغيّر أي نتيجة.",
  "Repository URL": "رابط المستودع",
  "Your GitHub username": "اسم مستخدمك على GitHub",
  "Note to the mentor (optional)": "ملاحظة للمرشد (اختيارية)",
  "BRIDGE reads only public repository facts from GitHub. The note is not read by the checks.":
    "يقرأ BRIDGE حقائق المستودع العامة فقط من GitHub. لا تقرأ الفحوص ملاحظتك.",
  "Run automated pre-check": "شغّل الفحص الآلي",
  "Checking the repository…": "جارٍ فحص المستودع…",
  "Automated pre-check, not a review": "فحص آلي، وليس مراجعة",
  "Pass": "ناجح",
  "Fail": "غير ناجح",
  "Needs a person": "يحتاج إلى شخص",
  "Ready for a mentor to review.": "جاهز ليراجعه مرشد.",
  "Not ready for a mentor yet. Fix the failed checks first.": "ليس جاهزًا لمرشد بعد. أصلح الفحوص غير الناجحة أولًا.",
  "Checked on": "فُحص في",
  "A pass here raises nothing. Only a mentor's rubric review creates demonstrated evidence.":
    "النجاح هنا لا يرفع شيئًا. وحدها مراجعة المرشد وفق المعايير تنشئ دليلًا مُثبَتًا.",
  "Request a review": "اطلب مراجعة",
  "Sign in to request a review from a mentor.": "سجّل الدخول لتطلب مراجعة من مرشد.",
  "Review requests are for learner accounts.": "طلبات المراجعة متاحة لحسابات المتعلّمين.",
  "Choose a mentor": "اختر مرشدًا",
  "Request sent.": "أُرسل الطلب.",
  "See my review requests": "اعرض طلبات المراجعة",
  "My review requests": "طلبات المراجعة الخاصة بي",
  "Projects you asked a mentor to review. A mentor's rubric review is the only thing that turns a project into demonstrated evidence.":
    "المشاريع التي طلبت من مرشد مراجعتها. مراجعة المرشد وفق المعايير هي الطريقة الوحيدة لتحويل مشروع إلى دليل مُثبَت.",
  "Sign in to see your review requests.": "سجّل الدخول لترى طلبات المراجعة.",
  "Loading your review requests…": "جارٍ تحميل طلبات المراجعة…",
  "You have no review requests.": "ليس لديك طلبات مراجعة.",
  "Open a plan step in your report, run the automated pre-check, then request a review from a listed mentor.":
    "افتح خطوة من خطتك في التقرير، وشغّل الفحص الآلي، ثم اطلب مراجعة من مرشد مدرج.",
  "Pending": "قيد الانتظار",
  "Reviewed": "تمت المراجعة",
  "Withdrawn": "مسحوب",
  "Declined": "مرفوض",
  "No longer listed": "لم يعد مدرجًا",
  "Requested on": "طُلب في",
  "Claimed on": "استلمه في",
  "Reviewed on": "رُوجع في",
  "Declined on": "رُفض في",
  "Withdrawn on": "سُحب في",
  "Withdraw": "اسحب الطلب",
  "Delete this request from your history? This cannot be undone.": "هل تحذف هذا الطلب من سجلك؟ لا يمكن التراجع عن ذلك.",
  "Passed: every rubric line was met. The reviewed project is ready for you to approve as evidence.":
    "ناجح: تحقّق كل بند من المعايير. المشروع المراجَع جاهز لتوافق عليه كدليل.",
  "Not passed this time: at least one rubric line was not met.": "لم ينجح هذه المرة: بند واحد على الأقل من المعايير لم يتحقق.",
  "Tick to approve this as evidence.": "ضع علامة للموافقة على هذا كدليل.",
  "Approved. Kept in this browser tab for your readiness report.": "تمت الموافقة. محفوظ في علامة التبويب هذه لتقرير جاهزيتك.",

  // Mentor queue
  "Projects learners asked you to review. Answer every rubric line; only a full pass creates demonstrated evidence, which the learner then approves.":
    "مشاريع طلب منك متعلّمون مراجعتها. أجب عن كل بند في المعايير؛ وحده النجاح الكامل ينشئ دليلًا مُثبَتًا يوافق عليه المتعلّم بعد ذلك.",
  "Sign in with your mentor account to see your review queue.": "سجّل الدخول بحساب المرشد لترى قائمة المراجعة.",
  "This page is for mentors.": "هذه الصفحة للمرشدين.",
  "Loading your queue…": "جارٍ تحميل قائمتك…",
  "Your queue is empty.": "قائمتك فارغة.",
  "New review requests addressed to you appear here, oldest first.": "تظهر هنا طلبات المراجعة الموجّهة إليك، الأقدم أولًا.",
  "Claim": "استلم",
  "Review": "راجع",
  "Decline": "ارفض",
  "Learner's note": "ملاحظة المتعلّم",
  "Review recorded: passed. The learner can now approve the reviewed project as evidence.":
    "سُجّلت المراجعة: ناجح. يستطيع المتعلّم الآن الموافقة على المشروع المراجَع كدليل.",
  "Review recorded: not passed. The learner sees which step to keep working on.":
    "سُجّلت المراجعة: غير ناجح. يرى المتعلّم الخطوة التي يواصل العمل عليها.",
  "Back to queue": "العودة إلى القائمة",
  "Reason for declining (shown to the learner)": "سبب الرفض (يظهر للمتعلّم)",
  "Decline request": "ارفض الطلب",
  "Rubric": "معايير التقييم",
  "Tick each line the project meets. Every line must be met to pass.": "ضع علامة على كل بند يحققه المشروع. يجب تحقّق كل البنود للنجاح.",
  "Submit review": "أرسل المراجعة",

  // Interview approve step
  "Evidence from this answer": "الأدلة من هذه الإجابة",
  "Tick each item you want to count toward your readiness. Nothing counts until you approve it.":
    "ضع علامة على كل عنصر تريد احتسابه في جاهزيتك. لا يُحتسب شيء حتى توافق عليه.",
  "Not approved yet": "لم تتم الموافقة بعد",
  "Approved items are kept in this browser tab and added to your evidence for the readiness report.":
    "تُحفظ العناصر الموافق عليها في علامة التبويب هذه وتُضاف إلى أدلتك في تقرير الجاهزية.",
  "This browser blocked storage, so your approval could not be kept.": "منع هذا المتصفح التخزين، لذا تعذّر حفظ موافقتك.",
  "This answer adds no evidence: only content bands of 3 or more, scored by the rubric model with a checked quote, can become evidence.":
    "لا تضيف هذه الإجابة أي دليل: وحدها درجات المحتوى 3 فأكثر، التي قيّمها نموذج المعايير باقتباس تم التحقق منه، يمكن أن تصبح دليلًا.",
  "Evidence could not be prepared for this answer right now, because signing is not set up on this server. Your bands above are unaffected.":
    "تعذّر تجهيز دليل لهذه الإجابة الآن، لأن التوقيع غير مُعدّ على هذا الخادم. درجاتك أعلاه لم تتأثر.",
};
