/**
 * Editorial scoring, draft style validation, zero-cost Gemini API client,
 * and Buffer GraphQL client for X Content Engine.
 */

/**
 * Evaluates an article using headline, structural URL cues, and existing Feed Summary
 * (read-only; never modifies Feed Summary or Source/Category keywords).
 */
function evaluateArticleEditorial_(headline, url, summary) {
  const head = String(headline || "").trim();
  const sum = String(summary || "").trim();
  const urlStr = String(url || "").toLowerCase();
  if (!head) {
    return { score: 0, status: "Reject", reason: "Empty headline" };
  }

  // Strip HN metadata tail before evaluating content so URLs/Points strings do not skew keywords.
  const cleanSum = sum
    .replace(/\b(?:Article URL|Comments URL):\s*\S+/gi, " ")
    .replace(/\b(?:Points|# Comments):\s*\d+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const combined = head + (cleanSum ? " " + cleanSum : "");
  const urlTokens = urlStr.replace(/[\/_-]+/g, " ");

  const isCustomerCaseStudy =
    /\/business\/customer-stories\//.test(urlStr) ||
    /\b(customer\s+stor(?:y|ies)|case\s+study|expanding\s+access\s+to|expands\s+access\s+to|multiyear\s+agreement|enterprise\s+agreement|unlocks\s+.*\s+for\s+the\s+enterprise|completes\s+\d+\s+(?:months|weeks)\s+of\s+work|public\s+servants)\b/i.test(combined);

  let score = 0;
  const reasons = [];

  // 1. AI / LLM engineering
  const aiSpecific = /\b(LLMs?|large language models?|AI agents?|agentic(?:\s+coding)?|inference|model training(?!\s+control)|alignment|static evals?|adversarial auditing|open[- ]weights?|multimodal|fine[- ]tun(?:e|ing)|RAG|transformers?|context windows?|token(?:s|ization)?|coding agents?|Codex|Gemini\s+(?:API|\d)|Claude|GPT(?:-\d|\b)|Llama|DeepSeek|Mistral|Tool Retrieval|AI-assisted development|harness engineering|prompt cache)\b/i;
  const aiGeneral = /\b(AI|machine learning|generative AI|neural|vision-language model)\b/i;

  if (aiSpecific.test(combined)) {
    score += 4;
    reasons.push("+4 AI/LLM engineering");
  } else if (aiGeneral.test(head)) {
    score += 1;
    reasons.push("+1 General AI mention");
  }

  // 2. Developer tools, systems, cryptography, APIs
  const devInfra = /\b(developer tools?|open[- ]source|open[- ]weights?|programming languages?|compilers?|databases?|Linux\s+kernels?|kernels?|TCP|IPv6|UDP|HTTP|DNS|firewall|cloud infrastructure|software engineering|APIs?|SDKs?|CLIs?|protocols?|code review|bug reports?|maintainers?|post[- ]quantum|cryptograph(?:y|ic)|Rust|TypeScript|Python|WebAssembly|Kubernetes|Docker|SQLite|PostgreSQL|codecs?|CI\s+systems?|application security|tool retrieval|mid[- ]conversation|prompt cache)\b/i;
  if (devInfra.test(combined) || /\bci\s+systems?\b/i.test(urlTokens)) {
    score += 3;
    reasons.push("+3 Developer tools / systems / CS");
  }

  // 3. Context-sensitive cybersecurity discovery & incident detection
  const nonCyberBreach = /\b(breach\s+of\s+(?:contract|trust|duty|fiduciary|peace|promise|warranty|covenant|confidence|etiquette|ethics|protocol)|hull\s+breach|dam\s+breach|wall\s+breach)\b/i;
  const cyberBreachContext = /\b(data\s+breach(?:es)?|security\s+breach(?:es)?|breached\b|has\s+been\s+breached)\b/i;
  const cyberContextWords = /\b(cyber|security|hack(?:er|ers|ed)?|vulnerabilit(?:y|ies)|exploit|malware|ransomware|ci\s+systems?|credentials?|servers?|systems?|database|users['’]?\s+(?:data|addresses|records|accounts)|intrusions?|software|network|cloud)\b/i;

  const hasValidBreach =
    cyberBreachContext.test(combined) &&
    !nonCyberBreach.test(combined) &&
    (/\b(?:data|security)\s+breach/i.test(combined) ||
      /\bhas\s+been\s+breached\b/i.test(head) ||
      cyberContextWords.test(combined) ||
      /\bhcsec\b|security/i.test(urlTokens));

  const nonSecurityControl = /\b(remote\s+control|version\s+control|cruise\s+control|quality\s+control|birth\s+control|traffic\s+control|pest\s+control|export\s+control|climate\s+control|parental\s+control|volume\s+control|control\s+group|training\s+control)\b/i;
  const takeControlCyber = /\b(take|gain|hijack)\s+control\s+of\s+(?:users['’]?\s+|victims['’]?\s+|remote\s+)?(?:devices?|systems?|servers?|machines?|computers?|accounts?|browsers?)\b/i;
  const hackersCyber = /\bhackers?\b.*\b(bug|flaw|vulnerabilit|control|update|patch|intrusion|steal|exploit|breach|device|system|server)\b|\b(bug|flaw|vulnerabilit|intrusion|exploit|breach)\b.*\bhackers?\b/i;

  const coreSecurityTerms = /\b(zero[- ]day|0-day|RCE|remote code execution|CVE-\d{4}-\d+|GHSA-[a-z0-9-]+|vulnerabilit(?:y|ies)|security\s+flaws?|kernel\s+flaws?|firewall\s+bypass|port\s+hijack(?:ing)?|exploits?|ransomware|malware|intrusions?|security\s+update\s+regarding|report\s+weaknesses\s+in\s+(?:some\s+)?cryptography)\b/i;
  const isSecurityUrl = /\bhcsec\s+\d+|security\s+advisories|cve\s+\d{4}|ghsa\s+[a-z0-9]+/i.test(urlTokens);

  const hasSecurityBugControl =
    (takeControlCyber.test(combined) || hackersCyber.test(combined)) &&
    !nonSecurityControl.test(combined);

  if (!isCustomerCaseStudy && (coreSecurityTerms.test(combined) || hasValidBreach || hasSecurityBugControl || isSecurityUrl)) {
    score += 5;
    reasons.push("+5 Security vulnerability / breach");
  }

  // 4. Infrastructure outage (distinguish cloud/dev infra from generic corporate PR shutdown)
  const devInfraOutage = /\b(AWS|Azure|GCP|Cloudflare|GitHub|BGP|DNS|Linux|cloud)\b.*\boutages?\b|\boutages?\b.*\b(AWS|Azure|GCP|Cloudflare|GitHub|BGP|DNS|Linux|cloud)\b/i;
  const genericOutage = /\bwidespread\s+.*outage|\btech\s+outage\b/i;
  if (devInfraOutage.test(combined)) {
    score += 4;
    reasons.push("+4 Cloud/developer infra outage");
  } else if (genericOutage.test(combined)) {
    score += 2;
    reasons.push("+2 General tech outage");
  }

  // 5. Concrete technical depth / independent benchmark / primary advisory
  const deepTechDepth = /\b(how\s+we\s+built|under\s+the\s+hood|reverse[- ]engineering|proof[- ]of[- ]concept|benchmarks?|Artificial\s+Analysis|Terminal-Bench|at\s+one-third\s+the\s+cost|prompt\s+cache|static\s+evals?|adversarial\s+auditing|custom\s+video\s+codec|zero[- ]day|RCE|CVE-\d{4}-\d+|GHSA-[a-z0-9-]+|report\s+weaknesses|HCSEC[- ]\d+|InfiniBand|400G|H800)\b/i;
  if (!isCustomerCaseStudy && (deepTechDepth.test(combined) || /\bhcsec\s+\d+/i.test(urlTokens)) && score > 0) {
    score += 3;
    reasons.push("+3 Concrete technical depth / benchmarks");
  }

  // 6. Major industry / hardware / export-control impact
  const majorIndustry = /\b(nvidia|semiconductors?|export\s+controls?|regulators?|Chinese\s+AI\s+labs|acquiring|acquisition|secret\s+deal|re:Invent)\b/i;
  if (majorIndustry.test(head)) {
    score += 2;
    reasons.push("+2 Major industry / hardware shift");
  }

  // 7. Editorial penalties (hiring, startup funding fluff, vendor PR, corporate outage PR, thin policy)
  const hiring = /\b(is\s+hiring|we(?:'|’)re\s+hiring|now\s+hiring|hiring\b|job\s+opening|recruitment|career\s+opportunity|careers|internship|open\s+roles?|open\s+positions?)\b/i;
  if (hiring.test(head) || /\/careers\/|\/jobs\/|jobs\.ashbyhq\.com|boards\.greenhouse\.io|jobs\.lever\.co/.test(urlStr)) {
    score -= 6;
    reasons.push("-6 Routine hiring announcement");
  }

  const fundingOrStartupProfile = /\b(just\s+raised\s+\$|raises\s+\$\d+|seed\s+round|series\s+[A-Z]|funding\s+round|valuation)\b/i;
  if (fundingOrStartupProfile.test(combined) && !/\b(open[- ]source|open[- ]weights?|CVE-|benchmark)\b/i.test(combined)) {
    score -= 3;
    reasons.push("-3 Startup funding / profile (not deep technical breakdown)");
  }

  const vendorFeaturePitch = /\b(see\s+how\s+\w+\s+combines|right\s+where\s+you\s+work)\b/i;
  if ((isCustomerCaseStudy || vendorFeaturePitch.test(combined)) && !/\b(how\s+we\s+built|Artificial\s+Analysis|Terminal-Bench|CVE-)\b/i.test(combined)) {
    score -= 6;
    reasons.push("-6 Vendor product pitch / enterprise customer PR");
  }

  const corporateNonTechIncident = /\b(stopped\s+short\s+of\s+confirming|internal\s+video\s+obtained|CEO\s+says\s+.*\s+outage)\b/i;
  if (corporateNonTechIncident.test(combined) && !/\b(BGP|DNS|root\s+cause|postmortem|CVE-|kernel|memory\s+leak)\b/i.test(combined)) {
    score -= 3;
    reasons.push("-3 Corporate outage news lacking technical root cause");
  }

  const thinPolicyStatement = /\b(back\s+the\s+(?:U\.S\.|government|federal)\s+call|express(?:es|ing)?\s+support\s+for|joint\s+statement\s+on\s+transition)\b/i;
  if (thinPolicyStatement.test(combined) && !/\breport\s+weaknesses\b/i.test(combined)) {
    score -= 3;
    reasons.push("-3 Thin policy statement without technical findings");
  }

  const promoOrGeneric = /\b(sponsored|paid\s+promotion|press\s+release|advertisement|holiday|gifts?\b|black\s+friday|cyber\s+monday|promo\s+code|discount|best\s+deals|roundup|latest\s+.*\s+news\s+we\s+announced|tips\s+and\s+prompts|webinar|intensive|bootcamp|course|podcast|ask\s+hn|who\s+is\s+hiring|thank\s+you\s+hn|ten\s+years\s+ago|seeks\s+to\s+dismiss|lawsuits?)\b/i;
  if (promoOrGeneric.test(head)) {
    score -= 4;
    reasons.push("-4 Promotional / generic / non-core");
  }

  const unverified = /\b(claims?\s+proofs?|rumored|allegedly|unverified)\b/i;
  if (unverified.test(head) || /^https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\//.test(urlStr)) {
    score -= 3;
    reasons.push("-3 Unverified or social claim");
  }

  score = Math.max(0, Math.min(10, score));
  let status = "Reject";
  if (score >= 7) {
    status = "Shortlist";
  } else if (score >= 4) {
    status = "Manual Review";
  }

  return {
    score: score,
    status: status,
    reason: reasons.length > 0 ? reasons.join("; ") : "No strong technical/editorial signals"
  };
}

/**
 * Counts characters using X's weighted length rules (https://docs.x.com/fundamentals/counting-characters):
 * - http/https URLs count as 23 chars each (t.co wrapping).
 * - CJK/full-width ranges count as 2 chars each.
 * - Emojis (including ZWJ sequences, skin-tone modifiers, keycaps, regional indicators) count as 2 chars per unit.
 * - Standard Latin/ASCII/punctuation count as 1 char each.
 * Limitations: Apps Script Rhino/V8 without Intl.Segmenter uses regex grapheme clustering for ZWJ/modifier sequences;
 * trailing punctuation attached without whitespace or exotic non-BMP symbols outside standard emoji blocks may differ slightly from twitter-text v3.
 */
function countXWeightedChars_(text) {
  const raw = String(text || "");
  if (!raw) return 0;

  let weight = 0;
  let remaining = raw.replace(/https?:\/\/[^\s\u0000-\u001F]+/gi, function(url) {
    // Strip trailing sentence punctuation that X excludes from t.co URLs.
    const trimmed = url.replace(/[.,!?;:)'"\]]+$/, "");
    const trailing = url.slice(trimmed.length);
    weight += 23;
    return trailing;
  });

  // Match emoji grapheme clusters (ZWJ sequences, variation selectors, skin tones, flags, keycaps)
  const emojiClusterRegex = /(?:[\u{1F1E6}-\u{1F1FF}]{2}|[#*0-9]\uFE0F?\u20E3|(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B00}-\u{2BFF}][\uFE00-\uFE0F\u{1F3FB}-\u{1F3FF}]?(?:\u200D[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B00}-\u{2BFF}\u2640\u2642][\uFE00-\uFE0F\u{1F3FB}-\u{1F3FF}]?)*))/gu;
  remaining = remaining.replace(emojiClusterRegex, function() {
    weight += 2;
    return "";
  });

  // CJK / Kana / Hangul / Fullwidth characters count as 2
  const cjkRegex = /[\u1100-\u11FF\u2E80-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFFEF]/g;
  remaining = remaining.replace(cjkRegex, function() {
    weight += 2;
    return "";
  });

  // Count remaining code points (1 each, surrogate pairs as 1 unless already handled)
  for (let i = 0; i < remaining.length; i++) {
    const code = remaining.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < remaining.length) {
      i++;
    }
    weight += 1;
  }

  return weight;
}

/**
 * Verifies factual support of a draft against a retrieved evidencePacket:
 * { sourceUrl, sourceText, publishedDate, updatedDate, verifiedQuotes, claims, maxAgeDays, allowStale }.
 * Never accepts model self-ratings (e.g. selfRating, grounded: true) as evidence.
 */
function verifyDraftFactualSupport_(postText, evidencePacket, options) {
  const text = String(postText || "").trim();
  const issues = [];
  const opts = options || {};

  if (!evidencePacket || typeof evidencePacket !== "object" || !String(evidencePacket.sourceText || "").trim()) {
    issues.push("Missing or malformed source evidence packet");
    return { valid: false, issues: issues, code: "missing_evidence" };
  }

  const sourceText = String(evidencePacket.sourceText || "");
  const normSource = sourceText.replace(/\s+/g, " ").toLowerCase();
  const normDraft = text.replace(/\s+/g, " ").toLowerCase();

  // 1. Stale evidence check
  const maxAgeDays = Number(evidencePacket.maxAgeDays || opts.maxAgeDays || 30);
  const dateStr = String(evidencePacket.updatedDate || evidencePacket.publishedDate || "").trim();
  if (dateStr && !evidencePacket.allowStale) {
    const parsedDate = new Date(dateStr);
    const nowMs = opts.nowMs || Date.now();
    if (isNaN(parsedDate.getTime())) {
      issues.push("Malformed evidence date (" + dateStr + ")");
    } else if ((nowMs - parsedDate.getTime()) > maxAgeDays * 24 * 60 * 60 * 1000) {
      issues.push("Stale source evidence (" + dateStr + " exceeds " + maxAgeDays + "d window)");
    }
  }

  // 2. Quoted evidence verification: every supplied quote must exist in retrieved sourceText
  const quotes = Array.isArray(evidencePacket.verifiedQuotes) ? evidencePacket.verifiedQuotes : [];
  quotes.forEach(function(q) {
    const cleanQ = String(q || "").replace(/\s+/g, " ").trim().toLowerCase();
    if (cleanQ && normSource.indexOf(cleanQ) === -1) {
      issues.push("Evidence quote not found in retrieved source");
    }
  });

  // 3. Unsupported certainty / exclusivity / sweeping claims unless present in sourceText
  const certaintyPatterns = [
    { re: /\b(only\s+(?:way|method|two|one|solution|approach)|exclusively)\b/i, label: "Unsupported exclusivity claim" },
    { re: /\b(always|never|guaranteed|100%|universal(?:ly)?|every\s+single|completely\s+broken|totally\s+meaningless|metrics\s+are\s+meaningless|become\s+meaningless|free\s+tokens)\b/i, label: "Unsupported certainty/sweeping claim" },
    { re: /\b(industry\s+deadline|everyone\s+must\s+migrate|all\s+companies\s+must)\b/i, label: "Unsupported industry-wide scope" }
  ];
  certaintyPatterns.forEach(function(p) {
    const m = text.match(p.re);
    if (m && normSource.indexOf(m[0].toLowerCase()) === -1) {
      issues.push(p.label + ' ("' + m[0] + '")');
    }
  });

  // 4. Unsupported numeric/year/percentage assertions not backed by sourceText
  const numMatches = text.match(/\b(?:\d+(?:\.\d+)?%|\d+x|20\d{2})\b/gi) || [];
  numMatches.forEach(function(tok) {
    if (normSource.indexOf(tok.toLowerCase()) === -1) {
      issues.push("Unsupported numeric/date claim (" + tok + " not in source)");
    }
  });

  // 5. Paraphrased / explicit claim verification when claims[] is provided
  const claims = Array.isArray(evidencePacket.claims) ? evidencePacket.claims : [];
  claims.forEach(function(c) {
    if (c && c.supported === false) {
      issues.push("Unsupported claim: " + String(c.reason || c.claim || "unverified"));
    }
  });

  // 6. Contradicted negation / scope guard:
  // If source explicitly states "no evidence of" / "not exploitable" / "cannot be reached" / "retained useful signal" / "own systems",
  // flag drafts that assert the negated condition without qualification.
  if (/no evidence of unauthorized access/i.test(sourceText) && /\b(stolen|exfiltrated|compromised)\s+customer/i.test(normDraft)) {
    issues.push("Scope conflict: draft implies customer data/token theft contradicted by source");
  }
  if (/not exploitable remotely/i.test(sourceText) && /\b(remotely exploitable|remote code execution in (?:live )?meetings|anyone can rce)\b/i.test(normDraft)) {
    issues.push("Scope conflict: draft overstates remote exploitability");
  }
  if (/retained useful signal/i.test(sourceText) && /\b(meaningless|useless|broken eval|no signal)\b/i.test(normDraft)) {
    issues.push("Scope conflict: draft contradicts source finding on eval signal");
  }

  return {
    valid: issues.length === 0,
    issues: issues,
    code: issues.length === 0 ? "grounded" : "unverified_claim"
  };
}

/**
 * Validates draft text against concise developer-voice, X-weighted length,
 * and (when provided) factual grounding standards.
 * Style PASS alone cannot clear an unsupported claim.
 */
function validateDraftStyle_(postText, options) {
  const text = String(postText || "").trim();
  const opts = options || {};
  const styleIssues = [];
  const lengthIssues = [];
  const factualIssues = [];

  const weightedCharCount = countXWeightedChars_(text);

  if (!text) {
    styleIssues.push("Empty post text");
    lengthIssues.push("Empty post text");
  } else {
    if (weightedCharCount < 20) {
      lengthIssues.push("Too short (" + weightedCharCount + " weighted chars)");
    }
    if (weightedCharCount > PIPELINE_CONFIG.MAX_POST_CHARS) {
      lengthIssues.push("Exceeds " + PIPELINE_CONFIG.MAX_POST_CHARS + " weighted chars (" + weightedCharCount + ")");
    }
    if (/(^|\s)#[A-Za-z0-9_]+/.test(text)) {
      styleIssues.push("Contains hashtags (prohibited)");
    }
    const hypePatterns = /\b(game[- ]changer|revolutioniz(?:e|ing)|unlock the power|in today'?s fast[- ]paced|let'?s dive in|thrilled to announce|excited to share|here'?s why it matters|don'?t miss out|what do you think\??|thoughts\??|agree\??|10x your|delve into)\b/i;
    const hypeMatch = text.match(hypePatterns);
    if (hypeMatch) {
      styleIssues.push('Contains filler/hype phrase ("' + hypeMatch[0] + '")');
    }
    const stockEndings = /\b(only time will tell|time will tell|stay tuned|let'?s see what happens|exciting times ahead|buckle up)\b/i;
    const endingMatch = text.match(stockEndings);
    if (endingMatch) {
      styleIssues.push('Contains stock ending ("' + endingMatch[0] + '")');
    }
    const fakeFirstPerson = /\b(I just spent|last week I|my team switched|I tested this yesterday)\b/i;
    if (fakeFirstPerson.test(text)) {
      styleIssues.push("Contains unverified first-person framing");
    }
    const emojiMatches = text.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}](?:\u200D[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}][\uFE00-\uFE0F]?)*/gu);
    if (emojiMatches && emojiMatches.length > 1) {
      styleIssues.push("Contains excessive emojis (" + emojiMatches.length + ")");
    }
    if (opts.headline && normalizeTextForHash_(text) === normalizeTextForHash_(opts.headline)) {
      styleIssues.push("Repeats source headline verbatim");
    }
    if (opts.ideaText && normalizeTextForHash_(text) === normalizeTextForHash_(opts.ideaText)) {
      styleIssues.push("Repeats raw idea text verbatim");
    }
  }

  let factualValid = true;
  if (opts.requireFactualCheck || opts.evidencePacket) {
    const fRes = verifyDraftFactualSupport_(text, opts.evidencePacket, opts);
    factualValid = fRes.valid;
    fRes.issues.forEach(function(iss) { factualIssues.push(iss); });
  }

  const styleValid = styleIssues.length === 0;
  const lengthValid = lengthIssues.length === 0;
  const valid = styleValid && lengthValid && factualValid;
  const issues = styleIssues.concat(lengthIssues, factualIssues);

  let label = "PASS";
  if (!valid) {
    const parts = [];
    parts.push("STYLE:" + (styleValid ? "PASS" : "FAIL(" + styleIssues.join("; ") + ")"));
    parts.push("LEN:" + (lengthValid ? "PASS" : "FAIL(" + lengthIssues.join("; ") + ")"));
    if (opts.requireFactualCheck || opts.evidencePacket) {
      parts.push("FACTUAL:" + (factualValid ? "PASS" : "FAIL(" + factualIssues.join("; ") + ")"));
    }
    label = "FAIL: " + parts.join(" | ");
  }

  return {
    valid: valid,
    styleValid: styleValid,
    lengthValid: lengthValid,
    factualValid: factualValid,
    charCount: weightedCharCount,
    rawCharCount: text.length,
    weightedCharCount: weightedCharCount,
    styleIssues: styleIssues,
    lengthIssues: lengthIssues,
    factualIssues: factualIssues,
    issues: issues,
    holdReason: issues.join("; "),
    label: label
  };
}

/**
 * Zero-cost Gemini API Free Tier helper (Google AI Studio).
 * Returns { ok, configured, json, text, error, rateLimited }.
 */
function callGeminiFreeTier_(prompt, systemInstruction, deps) {
  const fetchFn = typeof deps === "function" ? deps : (deps && deps.fetchFn);
  const props = PropertiesService.getScriptProperties();
  const apiKey = (deps && deps.apiKey !== undefined) ? deps.apiKey : props.getProperty(SCRIPT_PROP_KEYS.GEMINI_API_KEY);
  if (!apiKey) {
    return {
      ok: false,
      configured: false,
      error: "GEMINI_API_KEY is not set in Script Properties."
    };
  }

  const model = (deps && deps.model) || props.getProperty(SCRIPT_PROP_KEYS.GEMINI_MODEL) || PIPELINE_CONFIG.DEFAULT_GEMINI_MODEL;
  const endpoint = PIPELINE_CONFIG.GEMINI_API_BASE + encodeURIComponent(model) + ":generateContent";
  const fetcher = fetchFn || UrlFetchApp.fetch;
  const sleepFn = (deps && deps.sleepFn) || (ms => { if (typeof Utilities !== "undefined") Utilities.sleep(ms); });

  const payload = {
    systemInstruction: {
      parts: [{ text: systemInstruction }]
    },
    contents: [
      {
        role: "user",
        parts: [{ text: prompt }]
      }
    ],
    generationConfig: {
      temperature: 0.4,
      responseMimeType: "application/json"
    }
  };

  for (let attempt = 0; attempt <= 2; attempt++) {
    const response = fetcher(endpoint, {
      method: "post",
      contentType: "application/json",
      headers: {
        "x-goog-api-key": apiKey
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    const code = response.getResponseCode();
    const bodyText = response.getContentText();

    if (code === 200) {
      try {
        const parsed = JSON.parse(bodyText);
        const rawText =
          parsed &&
          parsed.candidates &&
          parsed.candidates[0] &&
          parsed.candidates[0].content &&
          parsed.candidates[0].content.parts &&
          parsed.candidates[0].content.parts[0] &&
          parsed.candidates[0].content.parts[0].text;
        if (!rawText) {
          return { ok: false, configured: true, error: "Empty candidate text from Gemini API." };
        }
        const json = JSON.parse(rawText);
        return { ok: true, configured: true, json: json, text: rawText };
      } catch (e) {
        return { ok: false, configured: true, error: "Invalid JSON from Gemini: " + e.message };
      }
    }

    if (code === 429 || code >= 500) {
      if (attempt < 2) {
        sleepFn(1500 * Math.pow(2, attempt));
        continue;
      }
      return {
        ok: false,
        configured: true,
        rateLimited: code === 429,
        error: "Gemini HTTP " + code + ": " + redactSecrets_(bodyText).slice(0, 300)
      };
    }

    return {
      ok: false,
      configured: true,
      error: "Gemini HTTP " + code + ": " + redactSecrets_(bodyText).slice(0, 300)
    };
  }

  return { ok: false, configured: true, error: "Gemini retries exhausted." };
}

/**
 * Buffer GraphQL API client (https://api.buffer.com).
 * Handles HTTP errors, rate-limit retries, GraphQL errors[], and union MutationError.
 */
function bufferGraphql_(query, variables, deps) {
  const fetchFn = typeof deps === "function" ? deps : (deps && deps.fetchFn);
  const props = PropertiesService.getScriptProperties();
  const apiKey = (deps && deps.apiKey !== undefined) ? deps.apiKey : props.getProperty(SCRIPT_PROP_KEYS.BUFFER_API_KEY);
  if (!apiKey) {
    return {
      ok: false,
      configured: false,
      authError: true,
      transient: false,
      error: "BUFFER_API_KEY is not set in Script Properties."
    };
  }

  const fetcher = fetchFn || UrlFetchApp.fetch;
  const sleepFn = (deps && deps.sleepFn) || (ms => { if (typeof Utilities !== "undefined") Utilities.sleep(ms); });
  const payload = JSON.stringify({
    query: query,
    variables: variables || {}
  });

  for (let attempt = 0; attempt <= 2; attempt++) {
    try {
      const response = fetcher(PIPELINE_CONFIG.BUFFER_API_URL, {
        method: "post",
        contentType: "application/json",
        headers: {
          Authorization: "Bearer " + apiKey
        },
        payload: payload,
        muteHttpExceptions: true
      });

      const code = response.getResponseCode();
      const rawBody = response.getContentText();

      if (code === 401 || code === 403) {
        return {
          ok: false,
          configured: true,
          authError: true,
          transient: false,
          httpCode: code,
          error: "Buffer authentication failed (HTTP " + code + "). Check BUFFER_API_KEY."
        };
      }

      if (code === 429 || code >= 500) {
        if (attempt < 2) {
          sleepFn(1500 * Math.pow(2, attempt));
          continue;
        }
        return {
          ok: false,
          configured: true,
          authError: false,
          transient: true,
          httpCode: code,
          error: "Buffer HTTP " + code + " rate-limit/server error."
        };
      }

      if (code !== 200) {
        return {
          ok: false,
          configured: true,
          authError: false,
          transient: false,
          httpCode: code,
          error: "Buffer HTTP " + code + ": " + redactSecrets_(rawBody).slice(0, 300)
        };
      }

      const parsed = JSON.parse(rawBody);
      if (parsed.errors && parsed.errors.length > 0) {
        return {
          ok: false,
          configured: true,
          authError: false,
          transient: false,
          httpCode: 200,
          error: "GraphQL error: " + parsed.errors.map(e => e.message).join("; ")
        };
      }

      return { ok: true, configured: true, data: parsed.data };
    } catch (err) {
      if (attempt < 2) {
        sleepFn(1500 * Math.pow(2, attempt));
        continue;
      }
      return {
        ok: false,
        configured: true,
        authError: false,
        transient: true,
        error: "Buffer request exception: " + redactSecrets_(err.message)
      };
    }
  }

  return { ok: false, configured: true, transient: true, error: "Buffer retries exhausted." };
}

function getOrDiscoverBufferContext_(deps) {
  const props = PropertiesService.getScriptProperties();
  let orgId = (deps && deps.orgId) || props.getProperty(SCRIPT_PROP_KEYS.BUFFER_ORG_ID);
  let channelId = (deps && deps.channelId) || props.getProperty(SCRIPT_PROP_KEYS.BUFFER_CHANNEL_ID);
  if (orgId && channelId) {
    return { ok: true, orgId: orgId, channelId: channelId };
  }

  const orgRes = bufferGraphql_(
    "query GetOrganizations { account { organizations { id name } } }",
    {},
    deps
  );
  if (!orgRes.ok) return orgRes;

  const orgs =
    (orgRes.data && orgRes.data.account && orgRes.data.account.organizations) ||
    (orgRes.data && orgRes.data.organizations) ||
    [];
  if (orgs.length === 0) {
    return { ok: false, error: "No Buffer organizations found for this API key." };
  }
  orgId = orgId || orgs[0].id;

  const chRes = bufferGraphql_(
    "query GetChannels($orgId: OrganizationId!) { channels(input: { organizationId: $orgId }) { id name service isQueuePaused } }",
    { orgId: orgId },
    deps
  );
  if (!chRes.ok) return chRes;

  const channels = (chRes.data && chRes.data.channels) || [];
  const xChannel = channels.find(c => {
    const svc = String(c.service || "").toLowerCase();
    return svc === "twitter" || svc === "x";
  });

  if (!xChannel) {
    return {
      ok: false,
      error: "No connected X/Twitter channel found in Buffer organization " + orgId + "."
    };
  }

  if (!deps || !deps.skipPropertyCache) {
    props.setProperty(SCRIPT_PROP_KEYS.BUFFER_ORG_ID, orgId);
    props.setProperty(SCRIPT_PROP_KEYS.BUFFER_CHANNEL_ID, xChannel.id);
  }

  return {
    ok: true,
    orgId: orgId,
    channelId: xChannel.id,
    channelName: xChannel.name,
    isQueuePaused: !!xChannel.isQueuePaused
  };
}

function fetchBufferSnapshot_(orgId, channelId, deps) {
  const query = [
    "query BufferSnapshot($orgId: OrganizationId!, $channelIds: [ChannelId!]) {",
    "  channels(input: { organizationId: $orgId }) {",
    "    id",
    "    name",
    "    service",
    "    isQueuePaused",
    "  }",
    "  posts(",
    "    first: 30",
    "    input: {",
    "      organizationId: $orgId",
    "      filter: { status: [scheduled, sent, error], channelIds: $channelIds }",
    "      sort: [{ field: createdAt, direction: desc }]",
    "    }",
    "  ) {",
    "    edges {",
    "      node {",
    "        id",
    "        text",
    "        status",
    "        dueAt",
    "        sentAt",
    "        externalLink",
    "      }",
    "    }",
    "  }",
    "}"
  ].join("\n");

  const res = bufferGraphql_(query, { orgId: orgId, channelIds: [channelId] }, deps);
  if (!res.ok) return res;

  const channels = (res.data && res.data.channels) || [];
  const channel = channels.find(c => c.id === channelId) || null;
  const edges = (res.data && res.data.posts && res.data.posts.edges) || [];
  const posts = edges.map(e => e.node).filter(Boolean);

  return {
    ok: true,
    channel: channel,
    scheduledPosts: posts.filter(p => p.status === "scheduled"),
    sentPosts: posts.filter(p => p.status === "sent"),
    errorPosts: posts.filter(p => p.status === "error"),
    allPosts: posts
  };
}

function createBufferQueuePost_(channelId, text, deps) {
  const mutation = [
    "mutation CreateQueuePost($channelId: ChannelId!, $text: String!) {",
    "  createPost(",
    "    input: {",
    "      text: $text",
    "      channelId: $channelId",
    "      schedulingType: automatic",
    "      mode: addToQueue",
    "    }",
    "  ) {",
    "    ... on PostActionSuccess {",
    "      post {",
    "        id",
    "        text",
    "        status",
    "        dueAt",
    "      }",
    "    }",
    "    ... on MutationError {",
    "      message",
    "    }",
    "  }",
    "}"
  ].join("\n");

  const res = bufferGraphql_(mutation, { channelId: channelId, text: text }, deps);
  if (!res.ok) return res;

  const result = res.data && res.data.createPost;
  if (!result) {
    return { ok: false, transient: false, error: "Empty createPost payload from Buffer." };
  }

  if (result.post && result.post.id) {
    return { ok: true, post: result.post };
  }

  const errMsg = result.message || "Unknown Buffer MutationError";
  const isQueueFull = /queue.*(limit|full)|limit reached|maximum/i.test(errMsg);
  return {
    ok: false,
    queueFull: isQueueFull,
    transient: false,
    error: errMsg
  };
}
