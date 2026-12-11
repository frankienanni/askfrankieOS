// Seed discovery registry, not a promise of availability, API access or completeness.
export const CHANNELS=Object.freeze({
  "search": "intent keywords and query relevance; CPC, qualified CPA, search impression share",
  "display": "viewability, placement quality, frequency and incremental conversions",
  "programmatic": "inventory transparency, supply path, fraud, viewability and incremental CPA",
  "native": "publisher context, disclosed sponsorship, engaged visits and conversions",
  "social": "platform-native format, audience fit and qualified CPA",
  "video": "creative hook, completion, brand lift and conversions",
  "ctv": "household reach, frequency, completion and incremental lift",
  "audio": "reach, completion, frequency and attributable response",
  "retail": "SKU eligibility, availability, ROAS, incremental sales and margin",
  "app": "install quality, activation, retention, CPI and LTV",
  "oem": "device inventory, opt-in and quality-adjusted conversion",
  "gaming": "placement fit, age restrictions and incremental reach",
  "dooh": "location, screen inventory, proof of play and incremental lift",
  "email": "lawful list, deliverability, opt-out and conversions",
  "messaging": "permission, platform terms, unsubscribe and qualified response",
  "push": "permission, frequency and opt-out",
  "affiliate": "approved terms, disclosure, fraud, commission and net revenue",
  "creator": "authentic audience, rights, disclosure and attributable results",
  "publisher": "context, disclosure, reach and lead quality",
  "maps": "local intent, verified locations and conversions",
  "classified": "category, listing quality and qualified enquiries",
  "travel": "availability, booking value and cancellation-adjusted ROAS",
  "browser": "authorised inventory, consent and incremental response",
  "ai_discovery": "verify actual availability, eligibility and attribution",
  "immersive": "verified inventory, safety and measured engagement",
  "organic": "SEO/ASO/discovery visibility and qualified conversions"
});
export const DISCOVERY_GROUPS=Object.freeze([
  {
    "id": "global",
    "providers": [
      "Google Ads",
      "Microsoft Advertising",
      "Meta Ads",
      "LinkedIn Ads",
      "TikTok Ads",
      "Snap Ads",
      "Pinterest Ads",
      "X Ads",
      "Reddit Ads",
      "Quora Ads",
      "Telegram Ads",
      "YouTube Ads",
      "Discord Quests"
    ]
  },
  {
    "id": "china",
    "providers": [
      "Baidu Marketing",
      "Tencent Ads / WeChat / QQ",
      "Ocean Engine / Douyin / Toutiao",
      "Kuaishou Magnetic Engine",
      "Xiaohongshu Juguang",
      "Weibo Ads",
      "Bilibili Ads",
      "Zhihu Ads",
      "Alibaba Alimama / Tmall / Taobao",
      "JD Ads",
      "Pinduoduo Ads",
      "Meituan Ads",
      "iQIYI",
      "Youku"
    ]
  },
  {
    "id": "japan",
    "providers": [
      "LINE Yahoo Ads",
      "Rakuten Advertising",
      "SmartNews Ads",
      "Mercari Ads",
      "TVer Ads"
    ]
  },
  {
    "id": "korea",
    "providers": [
      "Naver Ads",
      "Kakao Moment",
      "Coupang Ads",
      "Karrot Ads",
      "SOOP"
    ]
  },
  {
    "id": "south_asia",
    "providers": [
      "JioAds",
      "ShareChat / Moj",
      "Dailyhunt / Josh",
      "InMobi",
      "Flipkart Ads",
      "Swiggy Ads",
      "Zomato Ads",
      "Daraz Ads",
      "bKash merchant media"
    ]
  },
  {
    "id": "southeast_asia",
    "providers": [
      "GrabAds",
      "Gojek / GoTo media",
      "Shopee Ads",
      "Lazada Sponsored Solutions",
      "Tokopedia Ads",
      "Zalo Ads",
      "LINE Ads",
      "Traveloka media",
      "Carousell Ads"
    ]
  },
  {
    "id": "eurasia",
    "providers": [
      "Yandex Direct",
      "VK Ads",
      "Ozon Ads",
      "Wildberries Ads",
      "Avito Ads"
    ]
  },
  {
    "id": "mena",
    "providers": [
      "Noon Ads",
      "Talabat Ads",
      "Careem media",
      "Dubizzle Ads",
      "Bayut Ads",
      "Shahid advertising",
      "Anghami Ads",
      "Nabd advertising",
      "ArabyAds"
    ]
  },
  {
    "id": "africa",
    "providers": [
      "Eskimi",
      "Opera Ads",
      "Boomplay Ads",
      "Jumia Ads",
      "Takealot advertising",
      "local publisher networks",
      "mobile operator media"
    ]
  },
  {
    "id": "latin_america",
    "providers": [
      "Mercado Ads",
      "Rappi Ads",
      "iFood Ads",
      "Magalu Ads",
      "Globo advertising",
      "UOL Ads",
      "Despegar media",
      "Falabella retail media"
    ]
  },
  {
    "id": "europe",
    "providers": [
      "Criteo",
      "Awin",
      "Allegro Ads",
      "bol advertising",
      "Kaufland retail media",
      "Carrefour Links",
      "Tesco Media",
      "REWE retail media",
      "local publisher networks"
    ]
  },
  {
    "id": "commerce",
    "providers": [
      "Amazon Ads",
      "Walmart Connect",
      "Instacart Ads",
      "Target Roundel",
      "eBay Ads",
      "Etsy Ads",
      "Uber Advertising",
      "DoorDash Ads",
      "Booking.com sponsored placements",
      "Expedia Group Media Solutions",
      "Tripadvisor Ads"
    ]
  },
  {
    "id": "programmatic",
    "providers": [
      "Google Display & Video 360",
      "The Trade Desk",
      "Amazon DSP",
      "StackAdapt",
      "Adform",
      "Yahoo DSP",
      "Xandr inventory (verify current successor)",
      "Basis Technologies",
      "Quantcast",
      "Magnite (supply)",
      "PubMatic (supply)",
      "OpenX (supply)",
      "Index Exchange (supply)",
      "Equativ (supply)"
    ]
  },
  {
    "id": "native",
    "providers": [
      "Taboola",
      "Outbrain / Teads (verify current products)",
      "MGID",
      "Revcontent",
      "direct publisher sponsorship"
    ]
  },
  {
    "id": "app_oem",
    "providers": [
      "Apple Ads",
      "Google App campaigns",
      "Huawei Ads / Petal Ads",
      "Samsung Ads",
      "Xiaomi advertising",
      "OPPO advertising",
      "vivo advertising",
      "Unity Ads",
      "AppLovin",
      "Liftoff",
      "Mintegral",
      "Digital Turbine",
      "ironSource / Unity"
    ]
  },
  {
    "id": "streaming",
    "providers": [
      "Roku Ads",
      "Disney Advertising",
      "Netflix Ads",
      "Amazon Prime Video Ads",
      "Samsung Ads",
      "LG Ad Solutions",
      "Tubi Ads",
      "Pluto TV Ads",
      "Spotify Ads",
      "Deezer Ads",
      "SoundCloud advertising",
      "podcast direct sponsorship"
    ]
  },
  {
    "id": "dooh",
    "providers": [
      "Vistar Media",
      "Broadsign",
      "Hivestack",
      "Place Exchange",
      "JCDecaux digital inventory",
      "local digital signage"
    ]
  },
  {
    "id": "affiliate",
    "providers": [
      "CJ",
      "impact.com",
      "Partnerize",
      "Rakuten Advertising",
      "Awin",
      "Admitad",
      "regional affiliate networks"
    ]
  },
  {
    "id": "direct",
    "providers": [
      "publisher direct",
      "newsletter sponsorship",
      "creator partnerships",
      "consented email",
      "consented SMS / RCS",
      "consented messaging",
      "consented push",
      "maps and local directories",
      "classified portals",
      "browser placements",
      "AI discovery advertising (verify availability)",
      "AR / VR inventory (verify availability)"
    ]
  }
]);
export const DISCOVERY_COUNT=DISCOVERY_GROUPS.reduce((n,g)=>n+g.providers.length,0);
export const GLOBAL_AD_POLICY=[
 'Research all relevant paid, owned, earned and partner digital surfaces worldwide; do not assume Western services are appropriate or accessible. Registry entries are discovery candidates, not verified or connected providers. Verify current official documentation, local inventory, product status, advertiser eligibility and integration method before recommending activation.',
 'Specify advertiser jurisdiction, target country/territory, language and locale (BCP 47), script, local culture, currency, timezone, device/OS/browser and surface as relevant. Localise copy and landing pages, not merely translate. Validate RTL, CJK, local units, search intent, payment methods, cultural context and native-language QA. Avoid collecting unnecessary personal data.',
 'Check local advertising law, restricted sectors, sanctions/export controls, privacy/consent, age requirements, disclosures, licensing, data transfers/residency, billing/tax and platform policies. No bypass of legal restrictions, geographic blocks or advertiser verification; use eligible local partners only lawfully. Unknowns block activation, not research.',
 'Plan by client UUID, approved objective, market, channel, platform and locale. Include actual buying route (official API, approved partner, manual dashboard or direct publisher), evidence date, format/specs, measurement, test budget proposal, unit economics and attribution limits. Preserve humanisation, reporting and verified backup. No automatic spend, outreach, publication or deployment; do not invent campaign performance.'
].join('\n');
export function cleanMarketBrief(b){
 if(!b||b.schema!=='af-global-ad-v1'||!Object.hasOwn(CHANNELS,b.channel))throw Error('Invalid advertising channel');
 const t=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Invalid market brief');return v.trim()};
 const country=t(b.country,2).toUpperCase(),advertiserCountry=t(b.advertiserCountry,2).toUpperCase();
 for(const c of [country,advertiserCountry])if(!/^[A-Z]{2}$/.test(c)||new Intl.DisplayNames(['en'],{type:'region',fallback:'none'}).of(c)===undefined)throw Error('Invalid region');
 const locale=Intl.getCanonicalLocales(t(b.locale,64))[0];
 const currency=t(b.currency,3).toUpperCase();if(!/^[A-Z]{3}$/.test(currency))throw Error('Invalid currency');
 return {schema:b.schema,channel:b.channel,platform:t(b.platform,160),country,advertiserCountry,locale,currency,objective:t(b.objective,1200),audience:t(b.audience,1200),constraints:t(b.constraints,1200),evidence:t(b.evidence,1200)};
}
export function globalAdInstructions(b){const p=cleanMarketBrief(b);return GLOBAL_AD_POLICY+'\nChannel measurement priorities: '+CHANNELS[p.channel]+'\nPrepare a research and campaign proposal for the supplied market brief. Include official source URLs, dates and unknowns, local language draft and translated explanation for founder, alternatives, legal eligibility checklist and reproducible manual SOP. Do not execute.\n';}
