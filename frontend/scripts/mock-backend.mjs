#!/usr/bin/env node
// DEV-ONLY mock of the Day 1 FastAPI contract (PROJECT_BRIEF.md), for local UI work only.
//
//   node scripts/mock-backend.mjs            # listens on 127.0.0.1:8200
//   BACKEND_API_URL=http://127.0.0.1:8200 npx next dev -p 3100
//
// Everything here is synthetic: roles are titled "DEMO FIXTURE — …", `fixtures` is
// always true, and signatures are the literal "dev-unsigned". Never import this file
// from the app, never deploy it, and never show its output as real data.

import { randomUUID } from 'node:crypto';
import http from 'node:http';

const PORT = Number(process.env.MOCK_BACKEND_PORT ?? 8200);
const SIGNATURE = 'dev-unsigned';
const CREDIT = { claimed: 0.25, supported: 0.5, verified: 0.75, demonstrated: 1.0 };
const TRUST_FOR_SOURCE = { cv: 'claimed', linkedin_pdf: 'supported' };
const DISCLAIMER = 'This is a readiness measure, not a hiring prediction.';
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- fixture catalogue (synthetic) ----------

const ROLES = [
  {
    roleId: 'fixture-backend-intern',
    title: 'DEMO FIXTURE — Backend engineering intern',
    company: 'Fixture Company A',
    type: 'internship',
    roleFamily: 'backend',
    location: 'Cairo, Egypt (hybrid)',
    deadline: '2026-12-20',
    requirementVersion: 2,
    criteria: [
      { id: 'grad', label: 'Final-year student or graduated in 2025–2027', mandatory: true, rule: 'graduationYear' },
      { id: 'egypt', label: 'Able to work from Cairo', mandatory: true, rule: 'location' },
      { id: 'nda', label: 'Signed internship agreement', mandatory: true, notApplicable: true },
      { id: 'python', label: 'Python programming', weight: 0.25, keywords: ['python', 'بايثون'] },
      { id: 'api', label: 'Built a REST API', weight: 0.25, keywords: ['api', 'fastapi', 'django', 'flask'] },
      { id: 'sql', label: 'SQL and relational databases', weight: 0.2, keywords: ['sql', 'postgres', 'mysql', 'database'] },
      { id: 'git', label: 'Version control with Git', weight: 0.15, keywords: ['git', 'github'] },
      { id: 'team', label: 'Team project experience', weight: 0.15, keywords: ['team', 'led', 'volunteer', 'فريق'] },
    ],
  },
  {
    roleId: 'fixture-data-analyst',
    title: 'DEMO FIXTURE — Junior data analyst',
    company: 'Fixture Company B',
    type: 'entry_level_job',
    roleFamily: 'data',
    location: 'Alexandria, Egypt',
    deadline: null,
    requirementVersion: 1,
    criteria: [
      { id: 'degree', label: 'Bachelor’s degree completed', mandatory: true, rule: 'educationLevel' },
      { id: 'english', label: 'Advanced English', mandatory: true, rule: 'englishLevel' },
      { id: 'sql', label: 'SQL querying', weight: 0.3, keywords: ['sql', 'database'] },
      { id: 'python', label: 'Python for data analysis', weight: 0.25, keywords: ['python', 'pandas'] },
      { id: 'viz', label: 'Dashboards and visualisation', weight: 0.25, keywords: ['dashboard', 'power bi', 'tableau', 'visual'] },
      { id: 'stats', label: 'Statistics fundamentals', weight: 0.2, keywords: ['statistic', 'regression'] },
    ],
  },
  {
    roleId: 'fixture-ml-intern',
    title: 'DEMO FIXTURE — Machine learning intern',
    company: 'Fixture Company C',
    type: 'internship',
    roleFamily: 'ml_ai',
    location: 'Remote within Egypt',
    deadline: '2026-11-01',
    requirementVersion: 3,
    criteria: [
      { id: 'grad', label: 'Graduating in 2026 or 2027', mandatory: true, rule: 'graduationYear' },
      { id: 'ml', label: 'Trained and evaluated an ML model', weight: 0.35, keywords: ['machine learning', 'model', 'tensorflow', 'pytorch', 'tinyml'] },
      { id: 'python', label: 'Python programming', weight: 0.3, keywords: ['python'] },
      { id: 'research', label: 'Research or competition experience', weight: 0.2, keywords: ['research', 'competition', 'paper'] },
      { id: 'cloud', label: 'Deployed a model or service', weight: 0.15, keywords: ['deploy', 'docker', 'cloud'] },
    ],
  },
];

function confidenceFor(role) {
  const passed = role.deadline !== null && role.deadline < new Date().toISOString().slice(0, 10);
  return {
    status: passed ? 'warning' : 'unverified',
    checkedOn: null,
    sourceUrls: [],
    note: passed ? 'Deadline passed' : 'Demo fixture — not checked against any source',
  };
}

function summary(role) {
  const rest = { ...role };
  delete rest.criteria;
  return { ...rest, confidence: confidenceFor(role) };
}

// ---------- tiny multipart parser (good enough for local UI work) ----------

function parseMultipart(buffer, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType ?? '');
  if (!match) return {};
  const boundary = `--${match[1] ?? match[2]}`;
  const fields = {};
  const raw = buffer.toString('latin1');
  for (const part of raw.split(boundary)) {
    const headerEnd = part.indexOf('\r\n\r\n');
    if (headerEnd === -1) continue;
    const headers = part.slice(0, headerEnd);
    const name = /name="([^"]+)"/.exec(headers)?.[1];
    if (!name) continue;
    const filename = /filename="([^"]*)"/.exec(headers)?.[1];
    const body = Buffer.from(part.slice(headerEnd + 4).replace(/\r\n$/, ''), 'latin1');
    fields[name] = filename !== undefined ? { filename, content: body } : body.toString('utf8');
  }
  return fields;
}

// ---------- evidence extraction ----------

function categorise(line) {
  const l = line.toLowerCase();
  if (/(bsc|b\.sc|university|faculty|degree|جامعة|بكالوريوس)/.test(l)) return 'education';
  if (/(intern|engineer|developer|worked|volunteer|chair|lead|متدرب)/.test(l)) return 'experience';
  if (/(project|built|developed|implemented|مشروع)/.test(l)) return 'project';
  if (/(award|winner|place|prize|جائزة)/.test(l)) return 'achievement';
  if (/(certificate|certified|course|شهادة)/.test(l)) return 'certificate';
  if (/(english|arabic|french|ielts|toefl|الإنجليزية)/.test(l)) return 'language';
  return 'skill';
}

function item(sourceType, sourceRef, quote) {
  const claim = quote.length > 96 ? `${quote.slice(0, 93).trimEnd()}…` : quote;
  return {
    id: randomUUID(),
    claim,
    category: categorise(quote),
    sourceType,
    sourceRef,
    quote,
    trustLevel: TRUST_FOR_SOURCE[sourceType],
    userApproved: false,
    signature: SIGNATURE,
  };
}

function draftProfile(text) {
  const years = [...text.matchAll(/\b(20[12]\d)\b/g)].map((m) => Number(m[1]));
  const lower = text.toLowerCase();
  return {
    targetRoleFamily: null,
    educationLevel: /(bsc|b\.sc|bachelor|بكالوريوس)/.test(lower) ? 'Bachelor’s (in progress)' : null,
    major: /computer/.test(lower) ? 'Computer engineering' : /electrical/.test(lower) ? 'Electrical engineering' : null,
    graduationYear: years.length ? Math.max(...years) : null,
    location: /(cairo|القاهرة)/.test(lower) ? 'Cairo, Egypt' : /egypt|مصر/.test(lower) ? 'Egypt' : null,
    englishLevel: /english/.test(lower) ? 'advanced' : null,
  };
}

const CANNED_CV_LINES = [
  'Built a REST API with FastAPI and PostgreSQL for a student club',
  'Python, SQL, Git and Docker',
  'Led a team of 6 volunteers organising a robotics competition',
  'B.Sc. Electrical Engineering, expected 2027',
];

function extractCv(fields) {
  const fromFile = typeof fields.file === 'object';
  const text = fromFile ? CANNED_CV_LINES.join('\n') : String(fields.text ?? '');
  const sourceRef = fromFile ? fields.file.filename : 'pasted-text';
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^[-•*\s]+/, '').trim()).filter((l) => l.length >= 12);
  const kept = lines.slice(0, 9).map((line) => item('cv', sourceRef, line));
  return { profileDraft: draftProfile(text), evidence: kept, droppedClaims: lines.length > 3 ? 1 : 0 };
}

function extractLinkedIn(fields) {
  const sourceRef = typeof fields.file === 'object' ? fields.file.filename : 'linkedin.pdf';
  let existing = [];
  try { existing = JSON.parse(fields.existingEvidence ?? '[]'); } catch { existing = []; }
  const out = [];
  const techFirst = [...existing].sort((x, y) => Number(/api|python|sql/i.test(y.quote)) - Number(/api|python|sql/i.test(x.quote)));
  for (const cv of techFirst.slice(0, 2)) {
    out.push({ ...item('linkedin_pdf', sourceRef, cv.quote), matchesEvidenceIds: [cv.id] });
  }
  out.push({ ...item('linkedin_pdf', sourceRef, 'Second place, national university hackathon (2025)'), matchesEvidenceIds: [] });
  return { profileDraft: draftProfile(''), evidence: out, droppedClaims: 0 };
}

// ---------- scoring (mirrors readiness-v1 / fit-v1 / eligibility-v1 in the contract) ----------

const ADJACENT = [['backend', 'fullstack'], ['frontend', 'fullstack'], ['data', 'ml_ai'], ['devops_cloud', 'backend'], ['mobile', 'frontend']];

function goalAlignment(roleFamily, target) {
  if (!target) return 'no_target';
  if (roleFamily === target) return 'toward_target';
  if (ADJACENT.some(([a, b]) => (a === roleFamily && b === target) || (b === roleFamily && a === target))) return 'adjacent';
  return 'off_path';
}

function proposeLinks(role, evidence) {
  const links = [];
  for (const criterion of role.criteria) {
    for (const ev of evidence) {
      if (!ev.userApproved) continue;
      const hay = `${ev.claim} ${ev.quote}`.toLowerCase();
      const keywords = criterion.keywords ?? [];
      if (keywords.some((k) => hay.includes(k))) {
        links.push({ criterionId: criterion.id, evidenceId: ev.id, quote: ev.quote, signature: SIGNATURE });
      }
    }
  }
  return links;
}

function ruleState(rule, profile) {
  const value = profile?.[rule];
  if (value === null || value === undefined || value === '') return 'unresolved';
  if (rule === 'graduationYear') return value >= 2025 && value <= 2027 ? 'appears_satisfied' : 'appears_unmet';
  if (rule === 'englishLevel') return ['advanced', 'fluent'].includes(value) ? 'appears_satisfied' : 'appears_unmet';
  if (rule === 'educationLevel') return /in progress/i.test(value) ? 'appears_unmet' : 'appears_satisfied';
  if (rule === 'location') return /egypt|cairo|مصر/i.test(value) ? 'appears_satisfied' : 'appears_unmet';
  return 'unresolved';
}

function computeViews(role, profile, evidence, links, whatIf = []) {
  const approved = new Map(evidence.filter((e) => e.userApproved).map((e) => [e.id, e]));
  const floors = new Map(whatIf.map((w) => [w.criterionId, w.assumeTrustLevel]));
  const scored = role.criteria.filter((c) => !c.mandatory);
  const total = scored.reduce((sum, c) => sum + c.weight, 0);

  const criteria = scored.map((c) => {
    const mine = links.filter((l) => l.criterionId === c.id && approved.has(l.evidenceId));
    let best = null;
    for (const link of mine) {
      const level = approved.get(link.evidenceId).trustLevel;
      if (best === null || CREDIT[level] > CREDIT[best]) best = level;
    }
    let credit = best ? CREDIT[best] : 0;
    const floor = floors.get(c.id);
    if (floor && CREDIT[floor] > credit) credit = CREDIT[floor];
    const weight = c.weight / total;
    return {
      criterionId: c.id,
      label: c.label,
      weight,
      status: credit >= 0.75 ? 'met' : credit > 0 ? 'partial' : 'missing',
      bestTrustLevel: best,
      credit,
      evidenceIds: [...new Set(mine.map((l) => l.evidenceId))],
      quotes: [...new Set(mine.map((l) => l.quote))],
      impact: weight * (1 - credit),
      // DEMO FIXTURE: every criterion opens the synthetic demo track below.
      skills: ['demo-skill'],
      covered: mine.length > 0 || Boolean(floor),
    };
  });

  const readiness = Math.round(100 * criteria.reduce((s, c) => s + c.weight * c.credit, 0));
  const fit = Math.round(100 * criteria.reduce((s, c) => s + (c.covered ? c.weight : 0), 0));
  let topGap = null;
  for (const c of criteria) if (c.impact > 0 && (topGap === null || c.impact > topGap.impact)) topGap = c;

  const eligibility = role.criteria.filter((c) => c.mandatory).map((c) => {
    const ids = links.filter((l) => l.criterionId === c.id && approved.has(l.evidenceId)).map((l) => l.evidenceId);
    let state;
    if (c.notApplicable) state = 'not_applicable';
    else if (c.rule) state = ruleState(c.rule, profile);
    else state = ids.length ? 'appears_satisfied' : 'unresolved';
    return { criterionId: c.id, label: c.label, state, basis: c.rule ? 'rule' : ids.length ? 'evidence' : 'none', evidenceIds: ids };
  });

  const strip = (c) => {
    const rest = { ...c };
    delete rest.covered;
    return rest;
  };
  return {
    confidence: confidenceFor(role),
    eligibility,
    fit: { score: fit, goalAlignment: goalAlignment(role.roleFamily, profile?.targetRoleFamily ?? null) },
    readiness: { score: readiness },
    criteria: criteria.map(strip),
    topGap: topGap ? strip(topGap) : null,
    disclaimer: DISCLAIMER,
  };
}

// ---------- http ----------

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'POST' && url.pathname === '/api/plan') {
      // DEMO FIXTURE plan: mirrors the backend rules for the demo track (no reviews yet).
      const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const plans = (body.criteria || []).filter((c) => (c.skills || []).includes('demo-skill')).map((c) => {
        const strong = c.bestTrustLevel === 'verified' || c.bestTrustLevel === 'demonstrated';
        let given = false;
        const steps = [['demo-basics', 'beginner'], ['demo-practice', 'intermediate'], ['demo-project', 'advanced']].map(([id, level]) => {
          let status = 'later';
          if (strong && level === 'beginner') status = 'skipped';
          else if (!given) { status = 'next'; given = true; }
          const reason = { next: 'Recommended next: the first step you have not completed.', later: 'Unlocks after the steps before it.',
            skipped: 'Your evidence for this skill is already verified, so the beginner step is skipped.' }[status];
          return { subSkillId: id, status, reason };
        });
        return { criterionId: c.criterionId, skill: 'demo-skill', complete: !given, steps };
      });
      return send(res, 200, { plans });
    }
    if (req.method === 'GET' && url.pathname === '/api/tracks') {
      // DEMO FIXTURE track: synthetic, labelled, local testing only. Never deployed.
      const asked = (url.searchParams.get('skills') || '').split(',');
      const step = (id, en, ar, level, hours) => ({
        id, titleEn: `DEMO FIXTURE · ${en}`, titleAr: `بيانات تجريبية · ${ar}`, level,
        project: { briefEn: 'DEMO FIXTURE project brief for testing the track panel.', briefAr: 'وصف مشروع تجريبي لاختبار لوحة المسار.',
                   artifact: 'repo', rubric: ['Demo check one.', 'Demo check two.', 'Demo check three.'], estimatedHours: hours },
        resources: [{ title: 'DEMO FIXTURE resource', provider: 'example.org', url: 'https://example.org/', language: 'en', format: 'docs', free: true }],
        checkpoints: [{ afterDays: 3, checkEn: 'Demo follow-up?', checkAr: 'متابعة تجريبية؟' }], mentorCheckpoint: false,
      });
      const track = { skill: 'demo-skill', titleEn: 'DEMO FIXTURE track', titleAr: 'مسار تجريبي', whyEn: 'Demo only.', whyAr: 'للتجربة فقط.',
        checkedBy: 'DEMO FIXTURE', checkedOn: '2026-11-18',
        subSkills: [step('demo-basics', 'Basics', 'الأساسيات', 'beginner', 4), step('demo-practice', 'Practice', 'التطبيق', 'intermediate', 8), step('demo-project', 'Project', 'المشروع', 'advanced', 12)] };
      return send(res, 200, { tracks: asked.includes('demo-skill') ? [track] : [] });
    }
    if (req.method === 'GET' && url.pathname === '/api/roles') {
      await delay(400);
      return send(res, 200, { roles: ROLES.map(summary), fixtures: true });
    }
    if (req.method !== 'POST') return send(res, 404, { detail: 'Not found.' });

    const body = await readBody(req);
    if (url.pathname === '/api/evidence/cv' || url.pathname === '/api/evidence/linkedin-pdf') {
      const fields = parseMultipart(body, req.headers['content-type']);
      await delay(1200);
      return send(res, 200, url.pathname.endsWith('/cv') ? extractCv(fields) : extractLinkedIn(fields));
    }

    const json = JSON.parse(body.toString('utf8') || '{}');
    const role = ROLES.find((r) => r.roleId === json.roleId);
    if (!role) return send(res, 422, { detail: 'Unknown role.' });

    if (url.pathname === '/api/analyze') {
      await delay(1800);
      const links = proposeLinks(role, json.evidence ?? []);
      const views = computeViews(role, json.profile, json.evidence ?? [], links);
      return send(res, 200, {
        role: summary(role),
        links,
        views,
        explanation: 'Mock explanation for local UI work: your strongest evidence covers the programming criteria; '
          + 'the largest gap is the criterion listed at the top of the evidence section.',
        ruleVersions: { readiness: 'readiness-v1', fit: 'fit-v1', eligibility: 'eligibility-v1', requirementSet: role.requirementVersion },
      });
    }
    if (url.pathname === '/api/score') {
      await delay(120);
      const evidence = json.evidence ?? [];
      const links = json.links ?? [];
      const base = computeViews(role, json.profile, evidence, links);
      const views = computeViews(role, json.profile, evidence, links, json.whatIf ?? []);
      return send(res, 200, {
        views,
        baseline: { fit: base.fit.score, readiness: base.readiness.score },
        whatIfApplied: (json.whatIf ?? []).length > 0,
      });
    }
    return send(res, 404, { detail: 'Not found.' });
  } catch {
    return send(res, 500, { detail: 'Mock backend error.' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[mock-backend] DEV ONLY — listening on http://127.0.0.1:${PORT}`);
});
