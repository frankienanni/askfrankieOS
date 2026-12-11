export const CATALOG = Object.freeze([
 [
  "exploded-view",
  "Exploded view",
  "Product/service explanation",
  "CSS 3D transforms",
  "Three.js / GSAP",
  "Static labelled product layers",
  "medium"
 ],
 [
  "before-after",
  "Before / after hero",
  "Website transformation",
  "CSS clip-path + range",
  "Native implementation",
  "Side-by-side comparison",
  "low"
 ],
 [
  "liquid-distortion",
  "Liquid distortion",
  "Decorative brand reveal",
  "SVG displacement filter",
  "WebGL / GLSL",
  "Undistorted brand image",
  "medium"
 ],
 [
  "venom-button",
  "Venom button",
  "CTA feedback",
  "CSS shape transition",
  "SVG / GSAP",
  "Standard CTA",
  "low"
 ],
 [
  "spiral-gallery",
  "Spiral gallery",
  "Portfolio exploration",
  "CSS transforms",
  "Three.js / GSAP",
  "Grid gallery",
  "medium"
 ],
 [
  "particle-portrait",
  "Particle portrait",
  "Brand storytelling",
  "Canvas 2D procedural compass",
  "Three.js / WebGL",
  "Static illustration",
  "medium"
 ],
 [
  "image-accordion",
  "Image accordion",
  "Service exploration",
  "Flexbox + buttons",
  "CSS / Motion with licensed images",
  "Readable service list",
  "low"
 ],
 [
  "ascii-animation",
  "ASCII animation",
  "Decorative typography",
  "Text frame scrubbing",
  "Canvas / native JavaScript",
  "Static text",
  "low"
 ],
 [
  "3d-parallax",
  "3D parallax",
  "Visual depth",
  "CSS perspective + range",
  "Three.js / Motion",
  "Static layered composition",
  "medium"
 ],
 [
  "dither-explosion",
  "Dither explosion",
  "Decorative transition",
  "Canvas 2D pixel scatter",
  "WebGL / GLSL",
  "Static image or simple transition",
  "medium"
 ]
].map(Object.freeze));
export function planWebsiteEffects({effectIds,brandReference,objective,deviceProfile="balanced"}){
 if(!Array.isArray(effectIds)||effectIds.length<1||effectIds.length>3||new Set(effectIds).size!==effectIds.length)throw Error("Choose one to three distinct effects");
 if(typeof brandReference!=="string"||!brandReference.trim()||brandReference.length>200||typeof objective!=="string"||!objective.trim()||objective.length>500)throw Error("Brand reference and objective required");
 if(!["lightweight","balanced","immersive"].includes(deviceProfile))throw Error("Invalid device profile");
 const selected=effectIds.map(id=>{const e=CATALOG.find(x=>x[0]===id);if(!e)throw Error("Unknown effect");return {id:e[0],name:e[1],purpose:e[2],native:e[3],upgrade:e[4],fallback:e[5],complexity:e[6]}});
 if(deviceProfile==="lightweight"&&selected.some(e=>e.complexity!=="low"))throw Error("Choose low-complexity effects for lightweight profile");
 return {schema:"af-website-effects-v1",state:"draft",brandReference:brandReference.trim(),objective:objective.trim(),deviceProfile,effects:selected,quality:{lighthousePerformanceTarget:90,lighthouseAccessibilityTarget:95,lighthouseSeoTarget:95,lcpMsTarget:2500,reducedMotion:true,keyboard:true,staticFallback:true},externalActionAllowed:false,requirements:["Verify tenant-approved brand and asset rights","Use native implementation first; approve dependencies and actual costs before installing","Test mobile, keyboard, reduced motion, accessibility and performance","Obtain existing release approval; no publishing, billing or tracking"]};
}
