// Native, vendor-neutral draft presets. No credentials, networking or live actions.
const step=(role,brief,depends_on=[])=>({role,brief,depends_on});
const catalog={
 'content-intelligence':{label:'Head of Content — evidence-led content plan',steps:[
 step('analytics','Compare supplied public or authorised content metrics within platform, format, age and account cohort. Require source URL, observed date, metric definition and sample size. Flag missing evidence, outliers and uncertainty; never invent engagement.'),
 step('marketing','Convert supported patterns into original hooks, themes and editorial opportunities aligned with the approved profile. Distinguish hypotheses from observed evidence; do not copy creator assets.',[1]),
 step('social','Draft a platform-native calendar with original hooks, scripts, CTAs, production effort and test KPI. Mark unsupported channels as research-needed.',[2])]},
 'ai-search':{label:'AI SEO — discoverability audit',steps:[
 step('marketing','Audit supplied website and search evidence: index coverage, crawl access, canonical URLs, language alternates, entity clarity, useful answers, credible sourcing and accurate structured data. Separate observed facts from proposed checks. Do not promise citations or rankings.'),
 step('analytics','Design a repeatable query sample and baseline: engine, date, locale, response citation and qualified conversions. Separate AI referrals from ordinary search and note attribution limits.',[1]),
 step('developer','Propose a prioritised technical backlog from the audit. Do not modify robots, schema, website or deployment; never add instructions intended to manipulate AI crawlers.',[1,2])]},
 'brand-review':{label:'Brand consistency review',steps:[
 step('creative','Review supplied copy and asset descriptions against the selected client’s approved identity, voice and constraints. Flag missing brand evidence instead of borrowing another client’s brand. Assess palette, type, logo use, accessibility and channel requirements; do not claim visual inspection without assets.'),
 step('marketing','Propose specific wording corrections, messaging hierarchy, terminology and CTA options, preserving the approved brand and language.',[1])]},
 'marketing-council':{label:'Marketing Council — challenge a strategy',steps:[
 step('marketing','Assess positioning, acquisition options and alternatives from the supplied commercial objective. State assumptions, objections and the strongest opposing argument.'),
 step('audience','Assess aggregated customer needs, objections and relevance. Use only supplied evidence; no individual profiling. Identify missing research.'),
 step('analytics','Assess KPI definitions, baseline, test feasibility and causal limits. Identify what evidence would falsify the proposal.'),
 step('finance','Assess proposed costs, margins, cash risk and founder workload under approved constraints. Mark unknown numbers rather than inventing them.'),
 step('operations','Synthesize the four prior assessments, preserving disagreement and evidence gaps. Recommend proceed, revise, or hold; give an experiment, owner and founder decision. Do not represent simulated role perspectives as independent human or external reviewers.',[1,2,3,4])]},
 'campaign-launch':{label:'Campaign Launcher — draft release pack',steps:[
 step('marketing','Create campaign objective, offer, audience, channel selection, timeline, landing page requirements and KPI baseline; flag missing approved evidence.'),
 step('creative','Propose original creative and landing page copy within the approved client brand. Supply asset requirements and localisation checks.',[1]),
 step('social','Draft channel-specific organic and consent-based email messaging, calendar and CTA. No send, publish or scheduling.',[1,2]),
 step('advertising','Draft paid channel plan, eligibility checks and proposed spend caps within approved budget. No spend or account actions.',[1,2]),
 step('analytics','Define tracking taxonomy, attribution limits, conversion checks and measurement plan. No tracking changes or personal data.',[1,3,4]),
 step('operations','Assemble a release readiness checklist covering dependencies, approvals, budget, consent, QA, backups, rollback and launch/no-launch decision. No activation.',[2,3,4,5])]},
 'lifecycle-email':{label:'Marketing plugin — lifecycle email draft',steps:[
 step('marketing','Draft a lifecycle sequence for opted-in recipients: purpose, cadence, subject, CTA and stop conditions. Use only approved messaging and aggregated segments; no addresses or sending.'),
 step('analytics','Specify measurable conversions, unsubscribe guardrail, holdout where feasible, and baseline. Distinguish attribution from lift.',[1])]},
 'company-research':{label:'Company qualification — public business evidence',steps:[
 step('sales','Evaluate supplied public company-level evidence against approved ideal customer criteria. Record business website, source date, fit, uncertainty and next research step. No contact enrichment, personal emails, phone numbers, scraping or outreach.'),
 step('operations','Prioritise qualified organisations for founder review; document evidence gaps, approved outreach constraints and a lawful next-step proposal. No contact or export.',[1])]}
};
export const MARKETING_PRESETS=Object.freeze(Object.entries(catalog).map(([id,v])=>Object.freeze({id,label:v.label})));
export function marketingPreset(id){
 if(typeof id!=='string'||!Object.hasOwn(catalog,id))throw Error('Unknown marketing preset');
 return {label:catalog[id].label,steps:catalog[id].steps.map(s=>({...s,depends_on:[...s.depends_on]}))};
}
