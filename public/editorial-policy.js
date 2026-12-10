// Shared mandatory editorial policy. Prompt-level control, not a release gate.
export const HUMANISATION_POLICY = [
 'Mandatory HUMANISATION pass for every AI-assisted client-facing deliverable, including AskFrankie itself, regardless of platform or modality.',
 'First draft, then edit for the approved client voice, audience, locale, purpose, medium and native platform language. Preserve verified claims, meaning, numbers and legal requirements. Avoid generic AI filler, repetitive templates, awkward translations, buzzwords, fake warmth and needless sales pressure.',
 'For copy, scripts, subtitles, translations and messages: use natural rhythm, idiomatic wording and concrete audience-relevant detail; read aloud where appropriate. Do not invent personal experiences, testimonials, results or human authorship.',
 'For image, design, video, avatar and audio briefs: specify believable composition, typography, continuity, natural pacing, pronunciation and prosody, accessibility, rights and consent; require actual rendered-asset inspection before release. Never claim that a rendered asset has passed if it has not been inspected.',
 'Check cultural relevance, brand consistency, factual accuracy, originality, accessibility and disclosure obligations. Humanisation means editorial quality, not bypassing AI detectors, impersonation, or concealing required synthetic-media labels.',
 'Return a revised deliverable plus a short humanisation QA note and any unresolved blockers, outside the customer-facing copy. Escalate sensitive, inaccurate, unverified or low-quality work to human review. Draft approval remains required.'
].join('\n');
