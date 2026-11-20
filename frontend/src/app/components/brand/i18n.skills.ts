// Arabic strings for /skills and the market plan panel on /path (components/skills).
// Same rules as i18n.ts: the English text is the key; user content and API values
// (skill and track labels, `why`, `proofArtifact`, reasons, sources) are never
// translated here. Arabic skill and track labels come from the API's `labelAr`.

export const SKILLS_AR: Record<string, string> = {
  // Navigation and page
  "Your skills": "مهاراتك",
  "Your proof, skills and path": "إثباتاتك ومهاراتك ومسارك",
  "Skill tracks": "مسارات المهارات",
  "The skills found in your CV, LinkedIn, GitHub and other sources, grouped by track, and what the market asks for next.":
    "المهارات الموجودة في سيرتك الذاتية وLinkedIn وGitHub ومصادر أخرى، مجمّعة حسب المسار، وما يطلبه السوق بعد ذلك.",
  "No skills to show yet": "لا توجد مهارات لعرضها بعد",
  "Add your CV and approve your claims. BRIDGE then groups your skills under tracks.":
    "أضف سيرتك الذاتية ووافق على ادعاءاتك. بعدها يجمع BRIDGE مهاراتك حسب المسارات.",
  "None of your claims is approved yet, so no skill counts.": "لم توافق على أي ادعاء بعد، لذلك لا تُحتسب أي مهارة.",
  "Review them on your proof page": "راجعها في صفحة إثباتاتك",
  "Synthetic mock data for local development (?mock=1). Not real postings, skills or evidence.":
    "بيانات تجريبية مصطنعة للتطوير المحلي (?mock=1). ليست إعلانات أو مهارات أو أدلة حقيقية.",
  "No track was returned for your evidence.": "لم يُرجَع أي مسار لأدلتك.",
  "Skill map {version}, review status {status}. It does not change your readiness score.":
    "خريطة المهارات {version}، حالة المراجعة {status}. لا تغيّر نتيجة جاهزيتك.",
  "Rules {version}": "القواعد {version}",

  // Tracks
  "Your skills by track": "مهاراتك حسب المسار",
  "Each track shows how many of its skills your approved evidence backs. Open a track to see each skill and the evidence behind it.":
    "يُظهر كل مسار عدد مهاراته التي تدعمها أدلتك الموافق عليها. افتح مسارًا لترى كل مهارة والدليل وراءها.",
  "{have} of {total} skills backed": "{have} من {total} مهارات مدعومة",
  "View": "طريقة العرض",
  "List": "قائمة",
  "Graph": "رسم بياني",
  "Key": "دليل الرموز",
  "Have, level not returned": "موجودة، ولم يُرجَع المستوى",
  "Positions in this track": "الوظائف في هذا المسار",
  "Skills in {track}": "المهارات في {track}",
  "Choose a skill to see the evidence behind it.": "اختر مهارة لترى الدليل وراءها.",
  "Not matched to a track": "غير مطابقة لأي مسار",
  "These approved items did not match any skill in the reviewed tracks. They still count as evidence on your proof page.":
    "لم تطابق هذه العناصر الموافق عليها أي مهارة في المسارات التي تمت مراجعتها. ما زالت تُحتسب أدلةً في صفحة إثباتاتك.",
  "Evidence item": "عنصر دليل",
  "not in this browser tab": "غير موجود في علامة التبويب هذه",

  // Skill detail
  "Asked for in {checked} of {total} checked postings": "مطلوبة في {checked} من {total} إعلانات تم التحقق منها",
  "Listed in recorded market sources": "مذكورة في مصادر سوق مسجّلة",
  "Also listed in recorded market sources": "ومذكورة أيضًا في مصادر سوق مسجّلة",
  "Older source": "مصدر أقدم",
  "Evidence behind it": "الدليل وراءها",
  "No approved evidence backs this skill yet.": "لا يدعم هذه المهارة أي دليل موافق عليه بعد.",
  "From your market plan": "من خطتك حسب السوق",
  "What would prove it": "ما الذي يثبتها",
  "Next actions": "الخطوات التالية",
  "Add evidence from GitHub": "أضف دليلًا من GitHub",
  "See how evidence moves up the trust ladder": "اعرف كيف يرتقي الدليل في سُلّم الثقة",

  // Market plan
  "Your market plan": "خطتك حسب السوق",
  "What employers ask for, from checked postings and recorded market sources, and the next steps that would add the most.":
    "ما يطلبه أصحاب العمل، من إعلانات تم التحقق منها ومصادر سوق مسجّلة، والخطوات التالية الأكثر إضافة.",
  "Market data updated on {date}": "تم تحديث بيانات السوق في {date}",
  "Based on {count} checked postings and recorded market sources": "استنادًا إلى {count} إعلانات تم التحقق منها ومصادر سوق مسجّلة",
  "Based on recorded market sources": "استنادًا إلى مصادر سوق مسجّلة",
  "Your lane": "مجالك",
  "Needed for everyone": "مطلوبة للجميع",
  "Needed in your lane": "مطلوبة في مجالك",
  "Asked for in this role": "مطلوبة في هذا الدور",
  "New in the market": "جديد في السوق",
  "Skills the market added recently, newest first.": "مهارات أضافها السوق مؤخرًا، الأحدث أولًا.",
  "New": "جديد",
  "Added {date}": "أُضيفت في {date}",
  "Add to your plan": "أضف إلى خطتك",
  "In your plan": "في خطتك",
  "Add {skill} to your plan": "أضف {skill} إلى خطتك",
  "Remove {skill} from your plan": "أزل {skill} من خطتك",
  "Showing {shown} of {total} skills you could add": "عرض {shown} من {total} مهارة يمكنك إضافتها",
  "Optional skills. Add one and it joins your next steps.": "مهارات اختيارية. أضف واحدة لتنضم إلى خطواتك التالية.",
  "Nothing returned for this group.": "لم يُرجَع شيء لهذه المجموعة.",
  "Not needed for this lane": "غير مطلوبة لهذا المجال",
  "Your next steps": "خطواتك التالية",
  "No steps returned for this lane.": "لم تُرجَع خطوات لهذا المجال.",
  "Data version {version}": "إصدار البيانات {version}",
  "Generated on {date}": "أُنشئت في {date}",
  "Sources": "المصادر",
  "checked {date}": "تم التحقق في {date}",

  // /path panel
  "What the market asks for next": "ما يطلبه السوق بعد ذلك",
  "Skills from checked postings and recorded market sources, grouped for everyone, your lane and this role.":
    "مهارات من إعلانات تم التحقق منها ومصادر سوق مسجّلة، مجمّعة للجميع ولمجالك ولهذا الدور.",
  "See all your skills by track": "اعرض كل مهاراتك حسب المسار",
};
