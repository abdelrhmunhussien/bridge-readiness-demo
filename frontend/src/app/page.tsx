"use client";

import { Plus, X } from "lucide-react";
import { FormEvent, KeyboardEvent, useEffect, useState } from "react";
import {
  getOpportunities,
  Opportunity,
  StudentProfile,
  VerifiedOpportunity,
  analyzeReadiness,
  submitFeedback,
  AnalyzeReadinessResponse,
} from "../lib/api";
import ReadinessReport from "./components/ReadinessReport";
import ActionPlan from "./components/ActionPlan";
import Feedback, { emptyFeedback, FeedbackAnswers } from "./components/Feedback";

type EnglishLevel = "basic" | "intermediate" | "advanced" | "fluent";
type DocumentKey =
  "cv" | "transcript" | "portfolio" | "recommendationLetter" | "pitchDeck";

type ProfileState = {
  name: string;
  educationLevel: string;
  major: string;
  graduationYear: string;
  location: string;
  skills: string[];
  experiences: string[];
  achievements: string[];
  englishLevel: EnglishLevel;
  documents: Record<DocumentKey, boolean>;
};

const initialProfile: ProfileState = {
  name: "",
  educationLevel: "",
  major: "",
  graduationYear: "",
  location: "",
  skills: [],
  experiences: [""],
  achievements: [""],
  englishLevel: "intermediate",
  documents: {
    cv: false,
    transcript: false,
    portfolio: false,
    recommendationLetter: false,
    pitchDeck: false,
  },
};

const documentLabels: Record<DocumentKey, string> = {
  cv: "CV",
  transcript: "Transcript",
  portfolio: "Portfolio",
  recommendationLetter: "Recommendation letter",
  pitchDeck: "Pitch deck",
};

function cardClassName() {
  return "rounded-2xl border border-[#00F5FF]/20 bg-[#0A1436]/70 p-5 backdrop-blur";
}

function detectArabic(text: string) {
  return /[\u0600-\u06FF\u0750-\u077F]/.test(text);
}

export default function Home() {
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState<number>(2); // Steps 2–6; Step 1 is the landing screen
  const [profile, setProfile] = useState<ProfileState>(initialProfile);
  const [skillInput, setSkillInput] = useState("");

  // Opportunity step state
  const [mode, setMode] = useState<"sample" | "paste">("sample");
  const [sampleOpportunities, setSampleOpportunities] = useState<
    VerifiedOpportunity[]
  >([]);
  const [opportunitiesLoading, setOpportunitiesLoading] = useState(false);
  const [opportunitiesLoaded, setOpportunitiesLoaded] = useState(false);
  const [opportunitiesError, setOpportunitiesError] = useState<string | null>(
    null,
  );
  const [selectedSample, setSelectedSample] = useState<number | null>(null);
  const [opportunityText, setOpportunityText] = useState("");
  const [selectedOpportunityObj, setSelectedOpportunityObj] = useState<
    Opportunity | undefined
  >(undefined);
  const [selectedOpportunityText, setSelectedOpportunityText] = useState("");
  const isRtl = detectArabic(opportunityText);

  // Helper: convert local ProfileState (graduationYear as string) into API StudentProfile (graduationYear as number)
  function buildApiProfile(p: ProfileState): StudentProfile {
    const year = parseInt(p.graduationYear || "", 10);
    return {
      name: p.name,
      educationLevel: p.educationLevel,
      major: p.major,
      graduationYear: Number.isFinite(year) ? year : 0,
      location: p.location,
      skills: p.skills,
      experiences: p.experiences,
      achievements: p.achievements,
      englishLevel: p.englishLevel,
      documents: p.documents as unknown as StudentProfile["documents"],
    };
  }

  // Readiness analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] =
    useState<AnalyzeReadinessResponse | null>(null);

  const [feedback, setFeedback] = useState<FeedbackAnswers>(emptyFeedback);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  useEffect(() => {
    if (started) document.getElementById("step-heading")?.focus();
  }, [step, started]);

  function toggleAction(day: number) {
    setAnalysisResult((previous) => previous ? {
      ...previous,
      actionPlan: previous.actionPlan.map((item) => item.day === day ? { ...item, completed: !item.completed } : item),
    } : previous);
  }

  async function handleFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (feedbackSubmitting || feedbackSubmitted) return;
    if (!feedback.useful || !feedback.wouldUseBeforeApplying) {
      setFeedbackError("Please answer both Yes/No questions.");
      return;
    }
    setFeedbackSubmitting(true);
    setFeedbackError(null);
    try {
      const result = await submitFeedback({
        useful: feedback.useful === "yes",
        comments: feedback.comments.trim(),
        wouldUseBeforeApplying: feedback.wouldUseBeforeApplying === "yes",
        nextOpportunity: feedback.nextOpportunity.trim(),
      });
      if (!result.ok) throw new Error("Feedback was not accepted.");
      setFeedbackSubmitted(true);
    } catch {
      setFeedbackError("Your feedback could not be recorded. Please try again.");
    } finally {
      setFeedbackSubmitting(false);
    }
  }

  async function handleAnalyze() {
    if (analyzing) return;
    setAnalysisError(null);
    setAnalyzing(true);
    try {
      // Analyze the current selection; Save is optional and cannot leave a stale request.
      const opportunity = mode === "sample" && selectedSample !== null
        ? sampleOpportunities[selectedSample]?.opportunity : undefined;
      if (!opportunity && (mode === "sample" || !opportunityText.trim())) {
        throw new Error("Select a verified opportunity or paste opportunity text first.");
      }
      const req = {
        profile: buildApiProfile(profile),
        opportunity,
        opportunityText: opportunity ? undefined : opportunityText.trim(),
      };
      const res = await analyzeReadiness(req);
      setAnalysisResult(res);
      setFeedback(emptyFeedback);
      setFeedbackSubmitted(false);
      setFeedbackError(null);
      setStep(4);
    } catch (err: unknown) {
      setAnalysisError(err instanceof Error ? err.message : "Analysis failed. Please try again.");
    } finally {
      setAnalyzing(false);
    }
  }

  useEffect(() => {
    if (step !== 3 || mode !== "sample" || opportunitiesLoaded) return;
    let active = true;
    getOpportunities()
      .then((items) => {
        if (!active) return;
        setSampleOpportunities(items);
        setSelectedSample(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSampleOpportunities([]);
        setSelectedSample(null);
        setOpportunitiesError(
          err instanceof Error
            ? err.message
            : "Verified opportunities could not be loaded.",
        );
      })
      .finally(() => {
        if (!active) return;
        setOpportunitiesLoading(false);
        setOpportunitiesLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [step, mode, opportunitiesLoaded]);

  const addSkill = () => {
    const trimmed = skillInput.trim();
    if (!trimmed) return;
    if (profile.skills.includes(trimmed)) {
      setSkillInput("");
      return;
    }
    setProfile((prev) => ({ ...prev, skills: [...prev.skills, trimmed] }));
    setSkillInput("");
  };

  const removeSkill = (skill: string) => {
    setProfile((prev) => ({
      ...prev,
      skills: prev.skills.filter((entry) => entry !== skill),
    }));
  };

  const updateListItem = (
    field: "experiences" | "achievements",
    index: number,
    value: string,
  ) => {
    setProfile((prev) => ({
      ...prev,
      [field]: prev[field].map((item, itemIndex) =>
        itemIndex === index ? value : item,
      ),
    }));
  };

  const addListItem = (field: "experiences" | "achievements") => {
    setProfile((prev) => ({ ...prev, [field]: [...prev[field], ""] }));
  };

  const saveOpportunityLocal = () => {
    const chosen =
      mode === "sample"
        ? selectedSample !== null
          ? sampleOpportunities[selectedSample]?.opportunity
          : undefined
        : undefined;
    setSelectedOpportunityObj(chosen);
    setSelectedOpportunityText(opportunityText);
  };

  const removeListItem = (
    field: "experiences" | "achievements",
    index: number,
  ) => {
    setProfile((prev) => ({
      ...prev,
      [field]:
        prev[field].length === 1
          ? [""]
          : prev[field].filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const onSkillKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addSkill();
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#050B1F] text-[#EAF8FF]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(0,245,255,0.18),_transparent_35%),radial-gradient(circle_at_bottom_left,_rgba(0,245,255,0.12),_transparent_30%)]" />

      <div className="relative mx-auto flex min-h-screen w-full max-w-6xl flex-col justify-center px-6 py-16 md:px-10">
        <p className="mb-5 inline-flex w-fit items-center rounded-full border border-[#00F5FF]/40 bg-[#00F5FF]/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-[#7DF9FF]">
          Opportunity to Outcome
        </p>

        <h1 className="max-w-4xl text-4xl font-bold tracking-tight text-white md:text-6xl">
          BRIDGE helps students understand how ready they are for an opportunity{" "}
          and what to fix before applying.
        </h1>

        <p className="mt-6 max-w-2xl text-base leading-7 text-[#CFE6F3] md:text-lg">
          From evidence to action in one guided flow: Opportunity → Evidence →
          Readiness → Gap → Action → Outcome.
        </p>

        {!started && <div className="mt-10">
          <button
            type="button"
            className="rounded-xl bg-[#00F5FF] px-7 py-3 text-base font-semibold text-[#031023] shadow-[0_0_24px_rgba(0,245,255,0.35)] transition hover:bg-[#6AFCFF]"
            onClick={() => {
              setStarted(true);
              setStep(2);
            }}
          >
            Check my readiness
          </button>
        </div>}

        {started && (
          <>
            <p className="mt-6 rounded-xl border border-[#00F5FF]/25 bg-[#081129] p-3 text-sm text-[#CFE6F3]">
              Opportunity cards come from the human-verified dataset. If none are
              available, paste the opportunity text instead. Any explicitly enabled
              fallback labels itself in the report.
            </p>
            {(step === 2 || step === 3) && <section className="mt-12 rounded-3xl border border-[#00F5FF]/25 bg-[#071233]/90 p-6 md:p-8">
              <div className="mb-6">
                <p className="text-xs uppercase tracking-[0.14em] text-[#7DF9FF]">
                  Step {step}
                </p>
                <h2 id="step-heading" tabIndex={-1} className="mt-2 text-2xl font-semibold text-white md:text-3xl">
                  {step === 2 ? "Student Profile" : "Opportunity"}
                </h2>
                <p className="mt-2 text-sm text-[#CFE6F3]">
                  {step === 2
                    ? "Add your evidence so BRIDGE can measure readiness and identify what to improve before applying."
                    : "Select or paste the opportunity you'd like BRIDGE to evaluate."}
                </p>
              </div>

              {step === 2 ? (
                <form className="space-y-6" onSubmit={onSubmit}>
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className={cardClassName()}>
                      <label
                        className="mb-2 block text-sm font-medium text-white"
                        htmlFor="name"
                      >
                        Name
                      </label>
                      <input
                        id="name"
                        className="w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] placeholder:text-[#9BB7C9] focus:ring-2"
                        value={profile.name}
                        onChange={(event) =>
                          setProfile((prev) => ({
                            ...prev,
                            name: event.target.value,
                          }))
                        }
                        placeholder="e.g. Aya Hassan"
                      />
                    </div>

                    <div className={cardClassName()}>
                      <label
                        className="mb-2 block text-sm font-medium text-white"
                        htmlFor="educationLevel"
                      >
                        Education level
                      </label>
                      <input
                        id="educationLevel"
                        className="w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] placeholder:text-[#9BB7C9] focus:ring-2"
                        value={profile.educationLevel}
                        onChange={(event) =>
                          setProfile((prev) => ({
                            ...prev,
                            educationLevel: event.target.value,
                          }))
                        }
                        placeholder="e.g. Undergraduate"
                      />
                    </div>

                    <div className={cardClassName()}>
                      <label
                        className="mb-2 block text-sm font-medium text-white"
                        htmlFor="major"
                      >
                        Major
                      </label>
                      <input
                        id="major"
                        className="w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] placeholder:text-[#9BB7C9] focus:ring-2"
                        value={profile.major}
                        onChange={(event) =>
                          setProfile((prev) => ({
                            ...prev,
                            major: event.target.value,
                          }))
                        }
                        placeholder="e.g. Computer Science"
                      />
                    </div>

                    <div className={cardClassName()}>
                      <label
                        className="mb-2 block text-sm font-medium text-white"
                        htmlFor="graduationYear"
                      >
                        Graduation year
                      </label>
                      <input
                        id="graduationYear"
                        className="w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] placeholder:text-[#9BB7C9] focus:ring-2"
                        value={profile.graduationYear}
                        onChange={(event) =>
                          setProfile((prev) => ({
                            ...prev,
                            graduationYear: event.target.value,
                          }))
                        }
                        placeholder="e.g. 2027"
                      />
                    </div>

                    <div className={cardClassName()}>
                      <label
                        className="mb-2 block text-sm font-medium text-white"
                        htmlFor="location"
                      >
                        Location
                      </label>
                      <input
                        id="location"
                        className="w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] placeholder:text-[#9BB7C9] focus:ring-2"
                        value={profile.location}
                        onChange={(event) =>
                          setProfile((prev) => ({
                            ...prev,
                            location: event.target.value,
                          }))
                        }
                        placeholder="e.g. Cairo, Egypt"
                      />
                    </div>

                    <div className={cardClassName()}>
                      <label
                        className="mb-2 block text-sm font-medium text-white"
                        htmlFor="englishLevel"
                      >
                        English level
                      </label>
                      <select
                        id="englishLevel"
                        className="w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] focus:ring-2"
                        value={profile.englishLevel}
                        onChange={(event) =>
                          setProfile((prev) => ({
                            ...prev,
                            englishLevel: event.target.value as EnglishLevel,
                          }))
                        }
                      >
                        <option value="basic">Basic</option>
                        <option value="intermediate">Intermediate</option>
                        <option value="advanced">Advanced</option>
                        <option value="fluent">Fluent</option>
                      </select>
                    </div>
                  </div>

                  <div className={cardClassName()}>
                    <label
                      className="mb-2 block text-sm font-medium text-white"
                      htmlFor="skillInput"
                    >
                      Skills
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="skillInput"
                        className="w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] placeholder:text-[#9BB7C9] focus:ring-2"
                        value={skillInput}
                        onChange={(event) => setSkillInput(event.target.value)}
                        onKeyDown={onSkillKeyDown}
                        placeholder="Type a skill and press Enter"
                      />
                      <button
                        type="button"
                        className="rounded-xl border border-[#00F5FF]/40 bg-[#00F5FF]/15 px-4 text-sm font-semibold text-[#9FFBFF] transition hover:bg-[#00F5FF]/25"
                        onClick={addSkill}
                      >
                        Add
                      </button>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {profile.skills.length ? (
                        profile.skills.map((skill) => (
                          <span
                            key={skill}
                            className="inline-flex items-center gap-1 rounded-full border border-[#00F5FF]/35 bg-[#00F5FF]/10 px-3 py-1 text-xs text-[#CFFBFF]"
                          >
                            {skill}
                            <button
                              type="button"
                              aria-label={`Remove ${skill}`}
                              className="rounded-full p-0.5 text-[#9FE9F3] transition hover:bg-[#00F5FF]/30 hover:text-white"
                              onClick={() => removeSkill(skill)}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))
                      ) : (
                        <p className="text-xs text-[#9BB7C9]">
                          No skills added yet.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className={cardClassName()}>
                      <div className="mb-2 flex items-center justify-between">
                        <label className="text-sm font-medium text-white">
                          Experiences
                        </label>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#00F5FF]/40 px-2.5 py-1 text-xs font-semibold text-[#9FFBFF] transition hover:bg-[#00F5FF]/20"
                          onClick={() => addListItem("experiences")}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add
                        </button>
                      </div>
                      <div className="space-y-2">
                        {profile.experiences.map((experience, index) => (
                          <div
                            key={`experience-${index}`}
                            className="flex gap-2"
                          >
                            <input
                              className="w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] placeholder:text-[#9BB7C9] focus:ring-2"
                              value={experience}
                              onChange={(event) =>
                                updateListItem(
                                  "experiences",
                                  index,
                                  event.target.value,
                                )
                              }
                              placeholder={`Experience ${index + 1}`}
                            />
                            <button
                              type="button"
                              aria-label={`Remove experience ${index + 1}`}
                              className="rounded-xl border border-[#00F5FF]/25 px-2 text-[#A7E7F1] transition hover:bg-[#00F5FF]/20 hover:text-white"
                              onClick={() =>
                                removeListItem("experiences", index)
                              }
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className={cardClassName()}>
                      <div className="mb-2 flex items-center justify-between">
                        <label className="text-sm font-medium text-white">
                          Achievements
                        </label>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 rounded-lg border border-[#00F5FF]/40 px-2.5 py-1 text-xs font-semibold text-[#9FFBFF] transition hover:bg-[#00F5FF]/20"
                          onClick={() => addListItem("achievements")}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add
                        </button>
                      </div>
                      <div className="space-y-2">
                        {profile.achievements.map((achievement, index) => (
                          <div
                            key={`achievement-${index}`}
                            className="flex gap-2"
                          >
                            <input
                              className="w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] placeholder:text-[#9BB7C9] focus:ring-2"
                              value={achievement}
                              onChange={(event) =>
                                updateListItem(
                                  "achievements",
                                  index,
                                  event.target.value,
                                )
                              }
                              placeholder={`Achievement ${index + 1}`}
                            />
                            <button
                              type="button"
                              aria-label={`Remove achievement ${index + 1}`}
                              className="rounded-xl border border-[#00F5FF]/25 px-2 text-[#A7E7F1] transition hover:bg-[#00F5FF]/20 hover:text-white"
                              onClick={() =>
                                removeListItem("achievements", index)
                              }
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className={cardClassName()}>
                    <label className="mb-3 block text-sm font-medium text-white">
                      Documents available
                    </label>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {(Object.keys(documentLabels) as DocumentKey[]).map(
                        (key) => (
                          <label
                            key={key}
                            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#00F5FF]/20 bg-[#081129] px-3 py-2 text-sm text-[#DDF6FF] transition hover:border-[#00F5FF]/45"
                          >
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-[#00F5FF]"
                              checked={profile.documents[key]}
                              onChange={(event) =>
                                setProfile((prev) => ({
                                  ...prev,
                                  documents: {
                                    ...prev.documents,
                                    [key]: event.target.checked,
                                  },
                                }))
                              }
                            />
                            {documentLabels[key]}
                          </label>
                        ),
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between">
                    <div />
                    <div className="flex gap-3">
                      <button
                        type="button"
                        className="rounded-lg border border-transparent bg-[#1B2540] px-4 py-2 text-sm font-semibold text-[#CFE6F3] hover:bg-[#162033]"
                        onClick={() => {
                          /* Save locally, stay */
                        }}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="rounded-lg bg-[#00F5FF] px-4 py-2 text-sm font-semibold text-[#031023]"
                        onClick={() => {
                          if (mode === "sample" && !opportunitiesLoaded) {
                            setOpportunitiesLoading(true);
                            setOpportunitiesError(null);
                          }
                          setStep(3);
                        }}
                      >
                        Next: Opportunity
                      </button>
                    </div>
                  </div>
                </form>
              ) : (
                // Step 3: Opportunity input
                <div>
                  <div className="mb-4 flex items-center gap-3">
                    <button
                      className={`rounded-md px-3 py-1 text-sm font-semibold ${mode === "sample" ? "bg-[#00F5FF] text-[#031023]" : "bg-[#081129] text-[#CFE6F3]"}`}
                      onClick={() => {
                        if (mode !== "sample" && !opportunitiesLoaded) {
                          setOpportunitiesLoading(true);
                          setOpportunitiesError(null);
                        }
                        setMode("sample");
                      }}
                    >
                      Sample opportunities
                    </button>
                    <button
                      className={`rounded-md px-3 py-1 text-sm font-semibold ${mode === "paste" ? "bg-[#00F5FF] text-[#031023]" : "bg-[#081129] text-[#CFE6F3]"}`}
                      onClick={() => setMode("paste")}
                    >
                      Paste opportunity text
                    </button>
                  </div>

                  {mode === "sample" ? (
                    <div className="grid gap-3">
                      {opportunitiesLoading ? (
                        <div className={cardClassName()}>
                          Loading verified opportunities…
                        </div>
                      ) : opportunitiesError ? (
                        <div className={cardClassName()}>
                          <p role="alert" className="text-sm text-red-200">
                            {opportunitiesError}
                          </p>
                          <button
                            type="button"
                            className="mt-3 rounded-lg border border-[#00F5FF]/40 bg-[#00F5FF]/15 px-3 py-1.5 text-xs font-semibold text-[#9FFBFF] transition hover:bg-[#00F5FF]/25"
                            onClick={() => {
                              setOpportunitiesLoading(true);
                              setOpportunitiesError(null);
                              setOpportunitiesLoaded(false);
                            }}
                          >
                            Retry
                          </button>
                        </div>
                      ) : sampleOpportunities.length === 0 ? (
                        <div className={cardClassName()}>
                          <p className="text-sm text-[#CFE6F3]">
                            No human-verified opportunities are available yet.
                            Paste the opportunity text instead.
                          </p>
                          <button
                            type="button"
                            className="mt-3 rounded-lg border border-[#00F5FF]/40 bg-[#00F5FF]/15 px-3 py-1.5 text-xs font-semibold text-[#9FFBFF] transition hover:bg-[#00F5FF]/25"
                            onClick={() => setMode("paste")}
                          >
                            Paste opportunity text
                          </button>
                        </div>
                      ) : (
                        sampleOpportunities.map((op, idx) => (
                          <label
                            key={op.id}
                            dir={op.opportunity.language === "ar" ? "rtl" : "ltr"}
                            className={`block cursor-pointer rounded-xl border ${selectedSample === idx ? "border-[#00F5FF]" : "border-[#00F5FF]/20"} bg-[#081129] p-4`}
                          >
                            <input
                              type="radio"
                              name="sample"
                              checked={selectedSample === idx}
                              onChange={() => setSelectedSample(idx)}
                              className="mr-2"
                            />
                            <div className="text-sm font-semibold text-white">
                              {op.opportunity.title}
                            </div>
                            <div className="mt-1 text-xs text-[#CFE6F3]">
                              {op.opportunity.description}
                            </div>
                            {(op.opportunity.location ||
                              op.opportunity.workplace !== "not_specified" ||
                              op.opportunity.seniority !== "not_specified") && (
                              <div className="mt-2 text-[11px] text-[#7DF9FF]">
                                {[
                                  op.opportunity.location,
                                  op.opportunity.workplace !== "not_specified"
                                    ? op.opportunity.workplace
                                    : "",
                                  op.opportunity.seniority !== "not_specified"
                                    ? op.opportunity.seniority
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </div>
                            )}
                            {op.opportunity.requiredSkills.length > 0 && (
                              <div className="mt-1 text-[11px] text-[#9BB7C9]">
                                Required skills:{" "}
                                {op.opportunity.requiredSkills.slice(0, 5).join(", ")}
                                {op.opportunity.requiredSkills.length > 5
                                  ? ` +${op.opportunity.requiredSkills.length - 5} more`
                                  : ""}
                              </div>
                            )}
                            <div className="mt-2 text-[11px] text-[#9BB7C9]">
                              Verified by {op.verifiedBy} · {op.verifiedOn} ·{" "}
                              {op.intake} ·{" "}
                              {op.opportunity.type.replace(/_/g, " ")}
                              {op.applicationDeadline
                                ? ` · Deadline ${op.applicationDeadline.slice(0, 10)}`
                                : " · Deadline not precisely known"}
                            </div>
                          </label>
                        ))
                      )}
                    </div>
                  ) : (
                    <div className={cardClassName()}>
                      <label className="mb-2 block text-sm font-medium text-white">
                        Paste opportunity text
                      </label>
                      <textarea
                        value={opportunityText}
                        onChange={(e) => setOpportunityText(e.target.value)}
                        placeholder="Paste full opportunity description, requirements, or URL text here"
                        className={`min-h-[120px] w-full rounded-xl border border-[#00F5FF]/25 bg-[#081129] px-3 py-2 text-sm text-white outline-none ring-[#00F5FF] placeholder:text-[#9BB7C9] focus:ring-2 ${isRtl ? "text-right" : "text-left"}`}
                        dir={isRtl ? "rtl" : "ltr"}
                      />
                      {isRtl && (
                        <p className="mt-2 text-xs text-[#9BB7C9]">
                          Arabic detected — rendering right-to-left.
                        </p>
                      )}
                    </div>
                  )}

                  <div className="mt-4 flex items-center justify-between">
                    <button
                      type="button"
                      className="rounded-lg border border-[#00F5FF]/25 bg-[#081129] px-4 py-2 text-sm font-semibold text-[#CFE6F3]"
                      onClick={() => setStep(2)}
                    >
                      Back
                    </button>

                    <div className="flex gap-3">
                      <button
                        type="button"
                        className="rounded-lg bg-[#00F5FF] px-4 py-2 text-sm font-semibold text-[#031023]"
                        onClick={saveOpportunityLocal}
                      >
                        Save opportunity
                      </button>

                      <button
                        type="button"
                        className="rounded-lg border border-[#00F5FF]/25 bg-[#081129] px-4 py-2 text-sm font-semibold text-[#CFE6F3]"
                        onClick={handleAnalyze}
                        disabled={analyzing}
                      >
                        {analyzing ? "Analyzing…" : "Analyze readiness"}
                      </button>
                    </div>
                  </div>

                  {/* Saved opportunity summary to avoid unused-var lint warnings and provide quick feedback */}
                  {(selectedOpportunityObj || selectedOpportunityText) && (
                    <div className="mt-4 rounded-lg border border-[#00F5FF]/20 bg-[#071027] p-3 text-sm text-[#CFE6F3]">
                      <div className="font-semibold text-white">
                        Saved opportunity
                      </div>
                      {selectedOpportunityObj ? (
                        <div className="mt-1">
                          <div className="text-sm">
                            {selectedOpportunityObj.title}
                          </div>
                          <div className="mt-1 text-xs text-[#9BB7C9]">
                            {selectedOpportunityObj.description}
                          </div>
                        </div>
                      ) : (
                        <div className="mt-1 text-xs text-[#9BB7C9]">
                          {selectedOpportunityText.slice(0, 240) || "(no text)"}
                          {selectedOpportunityText.length > 240 ? "…" : ""}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              {analysisError && step === 3 && <p role="alert" className="mt-4 rounded-xl border border-red-400/50 bg-red-950/30 p-3 text-sm text-red-200">{analysisError}</p>}
            </section>}

            {step === 4 && <ReadinessReport
              analysisResult={analysisResult}
              analysisError={analysisError}
              onBack={() => {
                if (mode === "sample" && !opportunitiesLoaded) {
                  setOpportunitiesLoading(true);
                  setOpportunitiesError(null);
                }
                setStep(3);
              }}
              onNext={() => setStep(5)}
            />}
            {step === 5 && analysisResult && <ActionPlan
              items={analysisResult.actionPlan}
              onToggle={toggleAction}
              onBack={() => setStep(4)}
              onNext={() => setStep(6)}
            />}
            {step === 6 && analysisResult && <Feedback
              answers={feedback}
              onChange={setFeedback}
              onSubmit={handleFeedback}
              onBack={() => setStep(5)}
              submitting={feedbackSubmitting}
              submitted={feedbackSubmitted}
              error={feedbackError}
            />}
          </>
        )}
      </div>
    </main>
  );
}
