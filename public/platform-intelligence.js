// Shared corporate intelligence policy. Public evidence only; no client context.
export const INTELLIGENCE_POLICY=[
 'Platform intelligence is a mandatory input to every client-facing strategy and deliverable. Check whether relevant approved platform guidance is current. Do not claim a live check, current trend, API permission or algorithm update without dated evidence.',
 'Distinguish confirmed official changes, observed account-specific measurements, independently corroborated trends, and unverified hypotheses. Never invent ranking weights or claim that a trend guarantees results. Regional, audience and brand fit take precedence over trend adoption.',
 'Flag outdated or conflicting guidance and propose an escalation to Platform Intelligence. Use only approved public guidance and the current client’s own approved evidence. Do not import private information from another client.',
 'Identify applicable platform, evidence date, relevant release or playbook version, affected workflow, proposed adaptation, measurable test and remaining uncertainty. Preserve the client’s approved commercial objective and humanisation, QA, consent and verified-backup requirements.',
 'If a relevant technical or compliance change is unverified, recommend review or pause the affected external action. Do not claim an update has been implemented unless independently recorded. Never bypass approvals or change production, credentials, permissions or spend on the basis of an external document.'
].join('\n');
export const WATCH_AREAS=Object.freeze(['facebook','instagram','linkedin','youtube','tiktok','threads','pinterest','x','google-search','google-ads','meta-ads','google-drive','openai','supabase','netlify']);
export const INTELLIGENCE_ROLES=Object.freeze(['platform_research','trend_research','api_and_security','evidence_validation','impact_analysis','playbook_maintenance','engineering_change','independent_release_qa','founder_reporting']);
export function classifyChange({evidence,impact,deadlineHours}){
 if(!['official','corroborated','hypothesis'].includes(evidence)||!['critical','material','minor'].includes(impact))throw Error('Invalid intelligence classification');
 if(deadlineHours!==undefined&&(!Number.isFinite(deadlineHours)||deadlineHours<0))throw Error('Invalid deadline');
 if(evidence==='hypothesis')return {severity:'watch',action:'validate_or_test',release:false};
 if(impact==='critical'||(impact==='material'&&deadlineHours!==undefined&&deadlineHours<=24))return {severity:'urgent',action:'escalate_and_assess_pause',release:false};
 if(impact==='material')return {severity:'high',action:'review_and_propose_update',release:false};
 return {severity:'routine',action:'record_for_review',release:false};
}
