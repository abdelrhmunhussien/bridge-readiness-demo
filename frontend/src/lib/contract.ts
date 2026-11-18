// Day 1 contract types (PROJECT_BRIEF.md, "Day 1 contract (locked)").
// Field names and enum values must match the contract exactly.

export type TrustLevel = 'claimed' | 'supported' | 'verified' | 'demonstrated';

export type SourceType =
  | 'cv' | 'manual'
  | 'linkedin_pdf' | 'social_export' | 'screenshot' | 'certificate_upload'
  | 'github' | 'credential_url' | 'referee'
  | 'project_review' | 'mentor_review' | 'assessment' | 'recorded_answer';

export type EvidenceCategory =
  | 'skill' | 'experience' | 'project' | 'education'
  | 'achievement' | 'certificate' | 'language';

export type RoleFamily =
  | 'backend' | 'frontend' | 'fullstack' | 'mobile' | 'data'
  | 'ml_ai' | 'devops_cloud' | 'qa' | 'embedded' | 'cybersecurity' | 'other';

export type EnglishLevel = 'basic' | 'intermediate' | 'advanced' | 'fluent';

/**
 * A server-signed evidence item. Treat every field as read-only except
 * `userApproved`; `signature` is opaque and must be sent back unchanged.
 */
export type EvidenceItem = {
  readonly id: string;
  readonly claim: string;
  readonly category: EvidenceCategory;
  readonly sourceType: SourceType;
  readonly sourceRef: string;
  readonly quote: string;
  readonly trustLevel: TrustLevel;
  userApproved: boolean;
  readonly signature: string;
  /** LinkedIn endpoint only: ids of CV items this item supports. */
  readonly matchesEvidenceIds?: readonly string[];
};

export type CandidateProfile = {
  targetRoleFamily: RoleFamily | null;
  educationLevel: string | null;
  major: string | null;
  graduationYear: number | null;
  location: string | null;
  englishLevel: EnglishLevel | null;
};

export type EvidenceExtractionResponse = {
  profileDraft: CandidateProfile;
  evidence: EvidenceItem[];
  droppedClaims: number;
};

export type OpportunityConfidence = {
  status: 'primary_source_checked' | 'check_outdated' | 'unverified' | 'warning';
  checkedOn: string | null;
  sourceUrls: string[];
  note: string | null;
};

export type RoleSummary = {
  roleId: string;
  title: string;
  company: string;
  type: 'internship' | 'entry_level_job';
  roleFamily: RoleFamily;
  location: string;
  deadline: string | null;
  confidence: OpportunityConfidence;
  requirementVersion: number;
};

export type RolesResponse = {
  roles: RoleSummary[];
  fixtures: boolean;
};

export type CriterionLink = {
  readonly criterionId: string;
  readonly evidenceId: string;
  readonly quote: string;
  readonly signature: string;
};

export type GoalAlignment = 'toward_target' | 'adjacent' | 'off_path' | 'no_target';

export type EligibilityState = 'appears_satisfied' | 'appears_unmet' | 'unresolved' | 'not_applicable';

export type EligibilityRow = {
  criterionId: string;
  label: string;
  state: EligibilityState;
  basis: 'rule' | 'evidence' | 'none';
  evidenceIds: string[];
};

export type CriterionStatus = 'met' | 'partial' | 'missing';

export type CriterionResult = {
  criterionId: string;
  label: string;
  weight: number;
  status: CriterionStatus;
  bestTrustLevel: TrustLevel | null;
  credit: number;
  evidenceIds: string[];
  quotes: string[];
  impact: number;
  /** Skill tags from the requirement set; opens learning tracks. */
  skills?: string[];
};

export type Views = {
  confidence: OpportunityConfidence;
  eligibility: EligibilityRow[];
  fit: { score: number; goalAlignment: GoalAlignment };
  readiness: { score: number };
  criteria: CriterionResult[];
  topGap: CriterionResult | null;
  disclaimer: string;
};

export type AnalyzeRequest = {
  roleId: string;
  profile: CandidateProfile;
  evidence: EvidenceItem[];
};

export type AnalyzeResponse = {
  role: RoleSummary;
  links: CriterionLink[];
  views: Views;
  explanation: string | null;
  ruleVersions: {
    readiness: string;
    fit: string;
    eligibility: string;
    requirementSet: number;
  };
};

export type WhatIfEntry = { criterionId: string; assumeTrustLevel: TrustLevel };

export type ScoreRequest = {
  roleId: string;
  profile: CandidateProfile;
  evidence: EvidenceItem[];
  links: CriterionLink[];
  whatIf: WhatIfEntry[];
};

export type ScoreResponse = {
  views: Views;
  baseline: { fit: number; readiness: number };
  whatIfApplied: boolean;
};

export const ROLE_FAMILIES: readonly RoleFamily[] = [
  'backend', 'frontend', 'fullstack', 'mobile', 'data',
  'ml_ai', 'devops_cloud', 'qa', 'embedded', 'cybersecurity', 'other',
];

export const ROLE_FAMILY_LABELS: Record<RoleFamily, string> = {
  backend: 'Backend',
  frontend: 'Frontend',
  fullstack: 'Full-stack',
  mobile: 'Mobile',
  data: 'Data',
  ml_ai: 'Machine learning and AI',
  devops_cloud: 'DevOps and cloud',
  qa: 'Quality assurance',
  embedded: 'Embedded systems',
  cybersecurity: 'Cybersecurity',
  other: 'Other tech role',
};

export const TRUST_ORDER: readonly TrustLevel[] = ['claimed', 'supported', 'verified', 'demonstrated'];

export const UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const CV_TEXT_MAX_CHARS = 40_000;
