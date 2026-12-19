/**
 * Editorial scoring, Satyamaxxing style validation, zero-cost Gemini API client,
 * and Buffer GraphQL client for X Automations.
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
 * { sourceUrl, sourceText, passages, publishedDate, updatedDate, verifiedQuotes, claims, maxAgeDays, allowStale }.
 * Never accepts model self-ratings (e.g. selfRating, grounded: true) or partial claim lists as complete proof.
 *
 * Deterministic limits:
 * - Clause coverage and quantity/actor/comparison checks use lexical/sentence-level matching rather than full semantic NLI.
 * - Paraphrases that use completely disjoint vocabulary from the source may require explicit passage support or human review.
 */
function verifyDraftFactualSupport_(postText, evidencePacket, options) {
  const text = String(postText || "").trim();
  const issues = [];
  const opts = options || {};

  const passagesList = (evidencePacket && Array.isArray(evidencePacket.passages))
    ? evidencePacket.passages.map(function(p) { return typeof p === "string" ? p : (p && p.text ? p.text : ""); }).filter(Boolean)
    : [];
  const rawSourceText = (evidencePacket && String(evidencePacket.sourceText || "").trim()) || passagesList.join(" ");

  if (!evidencePacket || typeof evidencePacket !== "object" || !rawSourceText) {
    issues.push("Missing or malformed source evidence packet");
    return { valid: false, issues: issues, code: "missing_evidence" };
  }

  const sourceText = rawSourceText;
  const normSource = sourceText.replace(/\s+/g, " ").toLowerCase();
  const normDraft = text.replace(/\s+/g, " ").toLowerCase();

  // Split source into sentences/clauses for localized claim & quantity-activity binding
  const sourceUnits = (passagesList.length > 0 ? passagesList : [sourceText])
    .join(". ")
    .split(/(?:(?<=[.!?])\s+|;\s+|\s+—\s+|\s+while\s+)/i)
    .map(function(s) { return s.replace(/\s+/g, " ").trim(); })
    .filter(Boolean);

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
    { re: /\b(always|never|guaranteed|100%|universal(?:ly)?|every\s+single|every\s+[a-z]+|globally|worldwide|completely\s+broken|totally\s+meaningless|metrics\s+are\s+meaningless|become\s+meaningless|free\s+tokens)\b/i, label: "Unsupported certainty/sweeping claim" },
    { re: /\b(industry\s+deadline|everyone\s+must\s+migrate|all\s+companies\s+must)\b/i, label: "Unsupported industry-wide scope" }
  ];
  certaintyPatterns.forEach(function(p) {
    const m = text.match(p.re);
    if (m && normSource.indexOf(m[0].toLowerCase()) === -1) {
      // Allow "never seen" ONLY when source explicitly confirms unseen / absent-from-training status.
      if (
        m[0].toLowerCase() === "never" &&
        /\bnever\s+seen\b/i.test(text) &&
        /\b(?:never\s+seen|unseen|absent\s+from|not\s+(?:in|included\s+in)\s+(?:the\s+|its\s+|models'?\s+)?training|outside\s+(?:the\s+|its\s+)?training)\b/i.test(normSource) &&
        !/\bnever\s+(?:occurred|happened|fails?|breaks?|crashes?|existed|possible)\b/i.test(normDraft)
      ) {
        return;
      }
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

  // 5. Explicit claim verification when claims[] is provided (cannot waive unchecked draft clauses)
  const claims = Array.isArray(evidencePacket.claims) ? evidencePacket.claims : [];
  claims.forEach(function(c) {
    if (c && c.supported === false) {
      issues.push("Unsupported claim: " + String(c.reason || c.claim || "unverified"));
    }
  });

  // Helper: stem/normalize content tokens for deterministic grounding checks
  function stemToken_(w) {
    return w.toLowerCase()
      .replace(/^['"‘“]+|['"’”.,!?;:()]+$/g, "")
      .replace(/(?:ing|ed|es|s)$/i, "");
  }
  const stopWords = {
    the:1, a:1, an:1, and:1, or:1, but:1, for:1, nor:1, of:1, to:1, in:1, on:1, at:1, by:1,
    with:1, from:1, as:1, is:1, are:1, was:1, were:1, be:1, been:1, it:1, its:1, this:1, that:1,
    these:1, those:1, their:1, they:1, them:1, own:1, still:1, about:1, via:1, than:1, into:1,
    over:1, after:1, while:1, even:1, not:1, no:1, all:1, both:1, can:1, could:1, would:1, should:1
  };
  function extractContentTokens_(str) {
    return String(str || "")
      .toLowerCase()
      .split(/[^a-z0-9_]+/)
      .filter(function(w) { return w.length >= 3 && !stopWords[w]; })
      .map(stemToken_);
  }

  // 6. Quantity-to-activity binding: ensure each numeric quantity in a draft clause
  // appears in a source sentence/passage alongside compatible activity tokens.
  const draftClauses = text
    .split(/(?:(?<=[.!?])\s+|;\s+|\s+—\s+|\s+and\s+|\s+while\s+)/i)
    .map(function(c) { return c.trim(); })
    .filter(Boolean);

  draftClauses.forEach(function(clause) {
    const qtyMatches = clause.match(/\b\d+(?:\.\d+)*(?:\s*(?:hours?|hrs?|h|days?|minutes?|mins?|%|x|mb|gb|files|symbols))?\b/gi) || [];
    if (qtyMatches.length === 0) return;

    const clauseTokens = extractContentTokens_(clause).filter(function(t) { return !/^\d+$/.test(t); });
    qtyMatches.forEach(function(qRaw) {
      const qNumMatch = qRaw.match(/\d+(?:\.\d+)*/);
      if (!qNumMatch) return;
      const qNum = qNumMatch[0];
      const qUnitMatch = qRaw.match(/(hours?|hrs?|h|days?|minutes?|mins?|ms|s|%|x|kb|mb|gb|files|symbols)\b/i);
      const normUnit = qUnitMatch ? qUnitMatch[1].toLowerCase().replace(/^(hrs?|h)$/, "hour").replace(/^(hours)$/, "hour").replace(/^(mins?)$/, "minute").replace(/^(minutes)$/, "minute").replace(/^(days)$/, "day") : "";
      // Find source sentences containing this exact number (allowing attached units like 300MB, 95%, 10x)
      const matchingUnits = sourceUnits.filter(function(u) {
        const escapedNum = qNum.replace(".", "\\.");
        if (!normUnit) {
          return new RegExp("(?:^|[^0-9.])" + escapedNum + "(?=$|[^0-9.]|\\.(?!\\d))").test(u);
        }
        const unitSuffix = normUnit === "hour" ? "(?:hours?|hrs?)"
          : normUnit === "minute" ? "(?:minutes?|mins?)"
          : normUnit === "day" ? "(?:days?)"
          : normUnit.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp("(?:^|[^0-9.])" + escapedNum + "\\s*" + unitSuffix + "\\b", "i").test(u);
      });
      if (matchingUnits.length === 0) {
        // Also allow fraction equivalences like 1/3 <-> a third / one-third
        if (qNum === "1" && /\b1\/3\b/.test(clause) && /\b(?:a third|one-third)\b/i.test(sourceText)) return;
        if (qNum === "3" && /\b1\/3\b/.test(clause) && /\b(?:a third|one-third)\b/i.test(sourceText)) return;
        issues.push("Unsupported quantity (" + qRaw.trim() + " not found in source)");
        return;
      }
      if (clauseTokens.length >= 2) {
        const genericMeasure = { took:1, spent:1, hour:1, hours:1, hr:1, hrs:1, minute:1, minutes:1, min:1, mins:1, day:1, days:1, percent:1 };
        const metricRe = /\b(latency|memory|energy|cost|cpu|power|throughput|accuracy|bandwidth|storage|error|errors|retry|retries|cache|size|speed)\b/gi;
        const clauseMetrics = (clause.match(metricRe) || []).map(function(m) { return stemToken_(m); });
        const activityTokens = clauseTokens.filter(function(t) { return !genericMeasure[t]; });
        const hasActivityMatch = matchingUnits.some(function(u) {
          const uTokens = extractContentTokens_(u);
          let overlap = 0;
          clauseTokens.forEach(function(ct) {
            if (uTokens.indexOf(ct) !== -1) overlap++;
          });
          let actOverlap = 0;
          activityTokens.forEach(function(at) {
            if (uTokens.indexOf(at) !== -1) actOverlap++;
          });
          const hasSpecificActivity = activityTokens.length === 0 || actOverlap >= Math.min(2, activityTokens.length);
          const hasMetricMatch = clauseMetrics.length === 0 || clauseMetrics.every(function(cm) { return uTokens.indexOf(cm) !== -1; });
          // Require meaningful overlap, compatible activity/subject, AND matching metric in the same source unit
          return overlap >= Math.min(2, clauseTokens.length) && hasSpecificActivity && hasMetricMatch;
        });
        if (!hasActivityMatch) {
          issues.push("Quantity-activity/metric mismatch (" + qRaw.trim() + " paired with unsupported activity, metric, or scope)");
        }
      }
    });
  });

  // 7. Attribution, certainty escalation, comparison baseline, and excluded-scope guards
  // 7a. Actor/certainty escalation: "could not reproduce" + "acknowledged" != "confirmed ... cannot happen"
  if (/\bcannot happen\b|\bconfirmed\b[^.]{0,60}\b(?:cannot|not reachable|not exploitable|never happen)\b/i.test(normDraft)) {
    const hasVendorConfirm = sourceUnits.some(function(u) {
      return /\b(?:confirmed|determined)\b/i.test(u) && /\b(?:cannot|not exploitable|not reachable)\b/i.test(u);
    });
    if (!hasVendorConfirm) {
      issues.push("Attribution/certainty mismatch: source does not document vendor confirmation of impossibility");
    }
  }
  if (/\bcannot happen\b/i.test(normDraft) && !/\bcannot happen\b/i.test(normSource)) {
    issues.push("Unsupported certainty escalation ('cannot happen' not supported by source)");
  }

  // 7b. Comparison baseline / causation check:
  // If source compares "third as much ... as <Baseline>" or "one-third ... of <Baseline>",
  // flag "cut the cost ... to a third" or dropping the baseline.
  if (/\bcut\s+(?:the\s+)?cost\b/i.test(normDraft) && !/\bcut\s+(?:the\s+)?cost\b/i.test(normSource)) {
    issues.push("Comparison/causation distortion: 'cut the cost' unsupported without source baseline");
  }
  if (/\b(?:a|one)[- ]third\b|\b1\/3\b/i.test(normDraft) && /\b(?:as|of)\s+(?:[A-Z][A-Za-z0-9.]+(?:\s+[A-Z][A-Za-z0-9.]+)*)\b/.test(sourceText)) {
    const compMatch = sourceText.match(/\b(?:a|one)[- ]third[^.]{0,50}\b(?:as|of)\s+([A-Z][A-Za-z0-9.]+(?:\s+[A-Z][A-Za-z0-9.]+){0,3})/);
    if (compMatch && normDraft.indexOf(compMatch[1].toLowerCase().split(" ")[0]) === -1) {
      issues.push("Missing comparison baseline (" + compMatch[1] + ")");
    }
  }

  // 7c. Scope broadening on negative findings:
  // "no evidence of customer data access" != "no evidence of any service compromise"
  if (/no evidence of\s+([^.]+)/i.test(sourceText) && /no evidence of\s+(?:any\s+)?(?:service|platform|system)\s+compromise/i.test(normDraft)) {
    if (!/no evidence of\s+(?:any\s+)?(?:service|platform|system)\s+compromise/i.test(normSource)) {
      issues.push("Scope broadening: source only states no evidence of a narrower condition");
    }
  }
  if (/no evidence of unauthorized access/i.test(sourceText) &&
      (/\b(stolen|exfiltrated|compromised|leaked|breached)\s+customer/i.test(normDraft) ||
       /\bcustomer\s+(?:data|tokens?|records?|accounts?)\s+(?:was|were|has\s+been|have\s+been)\s+(?:stolen|exfiltrated|compromised|leaked|breached|accessed)\b/i.test(normDraft))) {
    issues.push("Scope conflict: draft implies customer data/token theft contradicted by source");
  }
  // Distinguish "no evidence of" from proof that an event "never occurred" / "proved ... never happened"
  if (/\bno evidence of\b/i.test(sourceText) &&
      /\b(?:never occurred|never happened|proved?\b[^.]{0,40}\bnever|impossible|zero chance|guaranteed safe)\b/i.test(normDraft) &&
      !/\b(?:never occurred|never happened)\b/i.test(normSource)) {
    issues.push("Certainty conflict: 'no evidence of' does not prove an event never occurred");
  }
  // Short identifier / entity preservation (e.g. Service A vs Service B, Task X vs Task Y, Model Z, Node 2)
  const shortEntities = text.match(/\b(?:Service|Task|Model|System|Suite|Node|Region|Tier|Phase|Worker|Cluster|Agent|Runner|Team|Client|Server|Version|Suite-?[A-Z]?)\s+[A-Z0-9](?![a-z0-9])/g) || [];
  shortEntities.forEach(function(ent) {
    const normEnt = ent.toLowerCase().replace(/\s+/g, " ");
    if (normSource.indexOf(normEnt) === -1) {
      issues.push("Entity mismatch: '" + ent + "' not found in source");
    } else {
      // Ensure entity paired with an action/predicate appears in the same source unit (prevents cross-passage entity swap)
      const entWordRe = new RegExp("\\b" + normEnt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i");
      const entUnits = sourceUnits.filter(function(u) { return entWordRe.test(u); });
      const draftClauseWithEnt = draftClauses.find(function(c) { return entWordRe.test(c); }) || text;
      const cToks = extractContentTokens_(draftClauseWithEnt).filter(function(t) { return t !== normEnt.split(" ")[0] && !/^\d+$/.test(t); });
      if (entUnits.length > 0 && cToks.length >= 2) {
        const sameUnitSupported = entUnits.some(function(u) {
          const uToks = extractContentTokens_(u);
          let hits = 0;
          cToks.forEach(function(ct) { if (uToks.indexOf(ct) !== -1) hits++; });
          return hits >= Math.min(2, cToks.length);
        });
        if (!sameUnitSupported) {
          issues.push("Cross-passage entity mismatch: '" + ent + "' is not paired with that action/claim in the same source passage");
        }
      }
    }
  });
  if (/not exploitable remotely/i.test(sourceText) && /\b(remotely exploitable|remote code execution in (?:live )?meetings|anyone can rce)\b/i.test(normDraft)) {
    issues.push("Scope conflict: draft overstates remote exploitability");
  }
  if (/retained useful signal/i.test(sourceText) && /\b(meaningless|useless|broken eval|no signal)\b/i.test(normDraft)) {
    issues.push("Scope conflict: draft contradicts source finding on eval signal");
  }

  // 7e. Reversed-sequence guard: if draft asserts "X before Y" when source says "Y ... before ... X" (or "after" reversed)
  const beforeDraft = normDraft.match(/\b([a-z]{4,20})\s+before\s+([a-z]{4,20})\b/);
  if (beforeDraft) {
    const a = stemToken_(beforeDraft[1]);
    const b = stemToken_(beforeDraft[2]);
    const revBefore = new RegExp("\\b" + b + "[a-z]*\\b[^.!?]{0,30}\\bbefore\\s+" + a + "[a-z]*\\b", "i");
    const fwdBefore = new RegExp("\\b" + a + "[a-z]*\\b[^.!?]{0,30}\\bbefore\\s+" + b + "[a-z]*\\b", "i");
    if (revBefore.test(normSource) && !fwdBefore.test(normSource)) {
      issues.push("Reversed sequence: '" + beforeDraft[0] + "' contradicts source order");
    }
  }
  const afterDraft = normDraft.match(/\b([a-z]{4,20})\s+after\s+([a-z]{4,20})\b/);
  if (afterDraft) {
    const a = stemToken_(afterDraft[1]);
    const b = stemToken_(afterDraft[2]);
    const revAfter = new RegExp("\\b" + b + "[a-z]*\\b[^.!?]{0,30}\\bafter\\s+" + a + "[a-z]*\\b", "i");
    const fwdAfter = new RegExp("\\b" + a + "[a-z]*\\b[^.!?]{0,30}\\bafter\\s+" + b + "[a-z]*\\b", "i");
    if (revAfter.test(normSource) && !fwdAfter.test(normSource)) {
      issues.push("Reversed sequence: '" + afterDraft[0] + "' contradicts source order");
    }
  }

  // 7f. False-attribution guard: if draft asserts "<Actor> confirmed/found/reported/published ..." verify actor appears in source with attribution
  const attrDraft = text.match(/\b(Vendor|Researcher|OpenAI|Anthropic|Google|GitHub|HashiCorp|Zoom|Author|Tester)\s+(?:confirmed|found|reported|discovered|claimed|concluded)\b/i);
  if (attrDraft) {
    const actor = attrDraft[1].toLowerCase();
    const hasActorAction = sourceUnits.some(function(u) {
      return u.toLowerCase().indexOf(actor) !== -1;
    });
    if (!hasActorAction) {
      issues.push("False attribution: '" + attrDraft[0] + "' not attributed to " + attrDraft[1] + " in source");
    }
  }

  // 7g. Directional actor-action-target guard (catches swapped participants like "Bob reviewed Alice's ..." vs "Alice reviewed Bob's ...")
  const dirMatch = text.match(/\b([A-Z][a-z]{2,15})\s+(reviewed|audited|patched|merged|flagged|wrote|built|deployed)\s+([A-Z][a-z]{2,15})\b/);
  if (dirMatch) {
    const subj = dirMatch[1].toLowerCase();
    const verb = stemToken_(dirMatch[2]);
    const obj = dirMatch[3].toLowerCase();
    const revDir = new RegExp("\\b" + obj + "\\s+" + verb + "[a-z]*\\s+" + subj + "\\b", "i");
    const fwdDir = new RegExp("\\b" + subj + "\\s+" + verb + "[a-z]*\\s+" + obj + "\\b", "i");
    if (revDir.test(normSource) && !fwdDir.test(normSource)) {
      issues.push("Swapped participants: '" + dirMatch[0] + "' reverses source subject/object");
    }
  }

  // 7d. Excluded-feature / negation guard: e.g. "Server tools are excluded" vs "supports ... server tools"
  sourceUnits.forEach(function(u) {
    const exclMatch = u.match(/\b([a-z0-9_ ]{3,30}?)\s+(?:are|is|were)\s+excluded\b/i);
    if (exclMatch) {
      const excludedItem = exclMatch[1].trim().toLowerCase();
      if (excludedItem && normDraft.indexOf(excludedItem) !== -1 && /\b(supports?|allows?|enables?|includes?|both)\b/i.test(normDraft)) {
        issues.push("Scope conflict: draft includes excluded item ('" + excludedItem + "')");
      }
    }
  });

  // 8. Clause-level classification & coverage of the actual final text:
  // Separate checkable factual assertions, pure figurative/opinion commentary (routed to voice review),
  // and mixed/uncertain assertions (never exempt embedded facts/numbers/experience/crashes).
  const sourceTokenSet = {};
  extractContentTokens_(sourceText).forEach(function(t) { sourceTokenSet[t] = true; });

  const experienceRe = /\b(?:I|we)\s+(?:spent|tested|tried|built|saw|ran|measured|used|found|shipped|waited|loaded|opened)\b|\b(?:my|our)\s+(?:team|laptop|tests?)\s+(?:spent|measured|saw|ran|switched|crashed)\b/i;
  const riskyFactRe = /\d|%|\b(?:twice|doubled?|tripled?|halved|half|third|crashed|crashing|crash|caused?|because|only|always|never|confirmed|guarantees?|every|all|faster|slower|proves?|memory|latency)\b/i;
  const opinionTakeawayRe = /^(?:still\s+a\s+|good\s+reminder|worth\s+noting|turns\s+out\s+|clean\b|great\b)|\b(?:remains\s+essential|is\s+essential|matters\s+for|lesson\s+here)\b/i;
  const figurativeCommentRe = /\b(?:deserves?\s+a\s+holiday|earned\s+a\s+nap|punish\s+your\s+own\s+laptop|accidental\s+documentation|painful\s+ergonomics|great\s+way\s+to)\b/i;

  let supportedFactualClauses = 0;

  draftClauses.forEach(function(clause) {
    if (!clause) return;

    // 8a. Reject invented first-person experience unless explicitly present in sourceText
    const expMatch = clause.match(experienceRe);
    if (expMatch && normSource.indexOf(expMatch[0].toLowerCase()) === -1) {
      issues.push("Unverified first-person experience (" + expMatch[0] + ")");
      return;
    }

    // 8b. Injectable semantic clause reviewer (authoritative when supplied; inconclusive holds)
    if (typeof opts.clauseReviewer === "function") {
      const rev = opts.clauseReviewer(clause, sourceText);
      if (!rev || (rev.type === "fact" && rev.supported !== true)) {
        issues.push((rev && rev.reason) || "Unresolved factual clause (" + clause.slice(0, 80) + ")");
        return;
      }
      if (rev.type === "fact" && rev.supported === true) {
        supportedFactualClauses++;
        return;
      }
      if ((rev.type === "opinion" || rev.type === "figurative") && rev.noFactualContent === true && !riskyFactRe.test(clause)) {
        return; // Purely expressive clause routed to voice/style review
      }
      issues.push("Mixed or uncertain clause (" + clause.slice(0, 80) + ")");
      return;
    }

    const cTokens = extractContentTokens_(clause).filter(function(t) { return !/^\d+$/.test(t); });
    const supportedCount = cTokens.filter(function(t) { return !!sourceTokenSet[t]; }).length;
    const ratio = cTokens.length > 0 ? (supportedCount / cTokens.length) : 0;

    // 8c. Purely figurative or editorial takeaway without numbers, experience, or risky factual markers
    const hasRiskyFact = riskyFactRe.test(clause);
    if (!hasRiskyFact && (opinionTakeawayRe.test(clause) || figurativeCommentRe.test(clause))) {
      return; // Routed to voice/style review without triggering FACTUAL:FAIL
    }

    if (cTokens.length < 2) {
      if (ratio >= 0.5 || cTokens.length === 0) return;
    }

    if (ratio < 0.5) {
      issues.push("Ungrounded clause not supported by source (" + clause.slice(0, 80) + ")");
    } else {
      supportedFactualClauses++;
    }
  });

  if (issues.length === 0 && supportedFactualClauses === 0) {
    issues.push("No supported technical/factual point in draft");
  }

  return {
    valid: issues.length === 0,
    issues: issues,
    supportedFactualClauses: supportedFactualClauses,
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
    const hypePatterns = /\b(game[- ]changer|revolutioniz(?:e|ing)|unlock the power|in today'?s fast[- ]paced|let'?s dive in|thrilled to announce|excited to share|here'?s why it matters|don'?t miss out|what do you think\??|thoughts\??|agree\??|10x your|delve into|in conclusion|soft underbelly|brutal blast radius|ceases to exist|where infra design is heading)\b/i;
    const hypeMatch = text.match(hypePatterns);
    if (hypeMatch) {
      styleIssues.push('Contains filler/hype phrase ("' + hypeMatch[0] + '")');
    }
    const stockEndings = /\b(only time will tell|time will tell|stay tuned|let'?s see what happens|exciting times ahead|buckle up)\b/i;
    const endingMatch = text.match(stockEndings);
    if (endingMatch) {
      styleIssues.push('Contains stock ending ("' + endingMatch[0] + '")');
    }
    const fakeFirstPerson = /\b(?:I\s+(?:just\s+)?(?:spent|built|tested|migrated|switched|shipped|ran|tried|used|deployed)|we\s+(?:migrated|switched|spent|deployed|built|tested)|last\s+week\s+I|(?:my|our)\s+(?:team|backend|prod(?:uction)?|laptop|tests?)\s+(?:switched|migrated|spent|crashed|ran))\b/i;
    if (!opts.allowFirstPerson && fakeFirstPerson.test(text)) {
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
 * Backward-compatible alias for live callers/tests referencing validateSatyamaxxingDraft_.
 */
function validateSatyamaxxingDraft_(postText, options) {
  return validateDraftStyle_(postText, options);
}

/**
 * Lists Gemini models supporting generateContent via v1beta/models.
 * Never logs or exposes GEMINI_API_KEY.
 */
function listGeminiModels_(deps) {
  const fetchFn = typeof deps === "function" ? deps : (deps && deps.fetchFn);
  const props = PropertiesService.getScriptProperties();
  const apiKey = (deps && deps.apiKey !== undefined) ? deps.apiKey : props.getProperty(SCRIPT_PROP_KEYS.GEMINI_API_KEY);
  if (!apiKey) {
    return { ok: false, configured: false, models: [], error: "GEMINI_API_KEY is not set in Script Properties." };
  }

  const fetcher = fetchFn || UrlFetchApp.fetch;
  try {
    const resp = fetcher("https://generativelanguage.googleapis.com/v1beta/models?pageSize=50", {
      method: "get",
      headers: { "x-goog-api-key": apiKey },
      muteHttpExceptions: true
    });
    const code = resp.getResponseCode();
    const body = resp.getContentText();
    if (code !== 200) {
      return {
        ok: false,
        configured: true,
        httpCode: code,
        models: [],
        error: "ListModels HTTP " + code + ": " + redactSecrets_(body).slice(0, 300)
      };
    }
    const parsed = JSON.parse(body);
    const models = (parsed.models || [])
      .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.indexOf("generateContent") !== -1)
      .map(m => ({
        id: String(m.name || "").replace(/^models\//, ""),
        displayName: String(m.displayName || ""),
        methods: m.supportedGenerationMethods
      }))
      .filter(m => m.id);
    return { ok: true, configured: true, models: models };
  } catch (err) {
    return { ok: false, configured: true, models: [], error: "ListModels error: " + redactSecrets_(err.message) };
  }
}

function getGeminiCandidateModels_(models, preferredModel) {
  const available = Array.isArray(models) ? models : [];
  const byId = {};
  available.forEach(m => { byId[m.id] = m; });

  const ordered = [];
  const pushIfAvailable = id => {
    if (id && byId[id] && ordered.indexOf(id) === -1) ordered.push(id);
  };

  if (preferredModel) pushIfAvailable(preferredModel);

  const preferenceOrder = [
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-3.6-flash",
    "gemini-4-hydrogen",
    "gemini-3.1-flash-lite",
    "gemini-3-flash-preview",
    "gemini-flash-latest",
    "gemini-flash-lite-latest",
    "gemini-3.1-flash-lite-preview"
  ];
  preferenceOrder.forEach(pushIfAvailable);

  available.forEach(m => {
    if (/gemini.*flash/i.test(m.id) && !/2\.5|2\.0|image|tts|audio|live|robotics/i.test(m.id)) {
      pushIfAvailable(m.id);
    }
  });

  if (ordered.length === 0) {
    ordered.push(preferredModel || PIPELINE_CONFIG.DEFAULT_GEMINI_MODEL);
  }
  return ordered;
}

/**
 * Selects the best supported free-tier text generation model from live available models.
 */
function selectSupportedGeminiModel_(models, preferredModel) {
  return getGeminiCandidateModels_(models, preferredModel)[0];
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

  const isMutation = /^\s*mutation\b/i.test(String(query || "")) || !!(deps && deps.noBlindRetry);
  const maxAttempts = 2;

  for (let attempt = 0; attempt <= maxAttempts; attempt++) {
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

      if (code === 429) {
        if (attempt < maxAttempts) {
          sleepFn(1500 * Math.pow(2, attempt));
          continue;
        }
        return {
          ok: false,
          configured: true,
          authError: false,
          transient: true,
          ambiguous: false,
          httpCode: code,
          error: "Buffer HTTP 429 rate-limit error."
        };
      }

      if (code >= 500) {
        if (!isMutation && attempt < maxAttempts) {
          sleepFn(1500 * Math.pow(2, attempt));
          continue;
        }
        return {
          ok: false,
          configured: true,
          authError: false,
          transient: true,
          ambiguous: isMutation,
          httpCode: code,
          error: "Buffer HTTP " + code + " server error."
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
      if (!isMutation && attempt < maxAttempts) {
        sleepFn(1500 * Math.pow(2, attempt));
        continue;
      }
      return {
        ok: false,
        configured: true,
        authError: false,
        transient: true,
        ambiguous: isMutation,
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

/**
 * V3 Multi-Passage Evidence Retrieval:
 * Finds ALL source passage indices relevant to a claim by matching exact numeric/version tokens
 * and content-token overlap. Never treats retrieval alone as proof — callers must still pass
 * the retrieved passages through the unchanged verifyDraftFactualSupport_() validator.
 */
function retrieveSupportingPassages_(claimText, passages, maxPassages) {
  const list = Array.isArray(passages) ? passages : [];
  if (!claimText || list.length === 0) return [];
  const limit = Number(maxPassages || 4);

  const stop = {
    the:1, a:1, an:1, and:1, or:1, but:1, for:1, nor:1, of:1, to:1, in:1, on:1, at:1, by:1,
    with:1, from:1, as:1, is:1, are:1, was:1, were:1, be:1, been:1, it:1, its:1, this:1, that:1,
    these:1, those:1, their:1, they:1, them:1, than:1, into:1, over:1, after:1, while:1, even:1,
    not:1, no:1, all:1, both:1, can:1, could:1, would:1, should:1, more:1, less:1, just:1
  };
  function tokens(s) {
    return String(s || "")
      .toLowerCase()
      .split(/[^a-z0-9_.]+/)
      .filter(function(w) { return w.length >= 2 && !stop[w]; })
      .map(function(w) { return w.replace(/^\.+|\.+$/g, "").replace(/(?:ing|ed|es|s)$/i, ""); })
      .filter(Boolean);
  }

  const claimNums = (String(claimText).match(/\b\d+(?:\.\d+)*%?/g) || []).map(function(n) { return n.toLowerCase(); });
  const claimToks = tokens(claimText);
  const claimSet = {};
  claimToks.forEach(function(t) { claimSet[t] = true; });

  const scored = [];
  list.forEach(function(p, idx) {
    const pText = String(p || "");
    if (!pText.trim()) return;
    const pNorm = pText.toLowerCase();
    const pToks = tokens(pText);
    const pSet = {};
    pToks.forEach(function(t) { pSet[t] = true; });

    let numHits = 0;
    claimNums.forEach(function(n) {
      const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp("(?:^|[^0-9.])" + esc + "(?=$|[^0-9.]|\\.(?!\\d))", "i").test(pNorm)) {
        numHits++;
      }
    });

    let tokHits = 0;
    Object.keys(claimSet).forEach(function(t) {
      if (pSet[t]) tokHits++;
    });

    const score = numHits * 3 + tokHits;
    if (score >= 2 || numHits > 0) {
      scored.push({ idx: idx, score: score, numHits: numHits, tokHits: tokHits });
    }
  });

  scored.sort(function(a, b) {
    return (b.score - a.score) || (b.numHits - a.numHits) || (a.idx - b.idx);
  });

  // Always prefer passages that collectively cover distinct numeric tokens first, then highest overlap.
  const chosen = [];
  claimNums.forEach(function(n) {
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp("(?:^|[^0-9.])" + esc + "(?=$|[^0-9.]|\\.(?!\\d))", "i");
    const match = scored.find(function(s) {
      return chosen.indexOf(s.idx) === -1 && re.test(String(list[s.idx] || "").toLowerCase());
    });
    if (match && chosen.length < limit) chosen.push(match.idx);
  });
  for (let i = 0; i < scored.length && chosen.length < limit; i++) {
    if (chosen.indexOf(scored[i].idx) === -1) chosen.push(scored[i].idx);
  }
  return chosen.sort(function(a, b) { return a - b; });
}

/**
 * V3 Claim-Level Factual Verification:
 * Splits text into atomic claim units (preserving decimals/versions and abbreviations),
 * retrieves supporting passage indices for each claim, and verifies each claim against
 * its combined retrieved passages using the unchanged verifyDraftFactualSupport_().
 */
function verifyClaimsAtLevel_(text, passages, sourceUrl, opts) {
  const raw = String(text || "").trim();
  const list = Array.isArray(passages) ? passages : [];
  if (!raw) {
    return { allSupported: false, supportedClaims: 0, failedClaims: 0, claims: [] };
  }

  let protectedText = raw.replace(/\b(vs|e\.g|i\.e|mr|mrs|dr)\./gi, "$1\u0000");
  while (/(\d)\.(\d)/.test(protectedText)) {
    protectedText = protectedText.replace(/(\d)\.(\d)/g, "$1\u0000$2");
  }
  const units = protectedText
    .split(/(?:(?<=[.!?])\s+|;\s+|\n+)/)
    .map(function(s) { return s.replace(/\u0000/g, ".").trim(); })
    .filter(Boolean);

  const claims = units.map(function(claimText) {
    const refs = retrieveSupportingPassages_(claimText, list, 4);
    if (refs.length === 0) {
      return {
        claim: claimText,
        refs: [],
        supported: false,
        issues: ["No relevant source passage retrieved for claim"]
      };
    }
    const citedPassages = refs.map(function(i) { return list[i]; });
    const check = verifyDraftFactualSupport_(claimText, {
      sourceUrl: sourceUrl || "",
      sourceText: citedPassages.join(" "),
      passages: citedPassages,
      allowStale: !!(opts && opts.allowStale !== false)
    }, { clauseReviewer: null });

    return {
      claim: claimText,
      refs: refs,
      supported: check.valid,
      issues: check.issues
    };
  });

  const supportedClaims = claims.filter(function(c) { return c.supported; }).length;
  const failedClaims = claims.length - supportedClaims;
  return {
    allSupported: claims.length > 0 && failedClaims === 0,
    supportedClaims: supportedClaims,
    failedClaims: failedClaims,
    claims: claims
  };
}

/**
 * Conservative local reviewer for fresh rows when no external trusted reviewer is injected.
 * Never invents positive voice/originality assessments just to move a row forward.
 * Separates missing evidence, contradictory/unsupported facts, and editorial holds.
 */
function buildConservativeLocalReview_(record, source) {
  const src = source || {};
  const passages = Array.isArray(src.passages) ? src.passages : [];
  const text = String((record && record.text) || "");
  const binding = Phase6Shadow.key(record, src);

  // Configured editorial angle labels are treated strictly as metadata, never factual assertions.
  const CONFIGURED_ANGLE_LABELS_ = {
    "technical take": true,
    "security lesson": true,
    "infrastructure reality": true,
    "open source shift": true,
    "skeptical observation": true
  };

  // Split into sentence-like segments while preserving exact whitespace, abbreviations (e.g. "vs."),
  // decimal numbers ($4.13, 95.5%, 3.5), and multi-part version numbers (2.1.5, 4.1).
  let protectedText = text.replace(/\b(vs|e\.g|i\.e|mr|mrs|dr)\./gi, "$1\u0000");
  // Repeat so chained dots like 2.1.5 are all protected without swallowing trailing sentence periods.
  while (/(\d)\.(\d)/.test(protectedText)) {
    protectedText = protectedText.replace(/(\d)\.(\d)/g, "$1\u0000$2");
  }
  const rawSegments = protectedText.match(/[^\n.!?]+(?:[.!?]+\s*|\n+|$)|\s+/g) || [protectedText];
  const segments = rawSegments
    .filter(function(s) { return s.length > 0; })
    .map(function(s) { return s.replace(/\u0000/g, "."); });

  const experienceRe = /\b(?:I|we)\s+(?:spent|tested|tried|built|saw|ran|measured|used|found|shipped|waited|loaded|opened)\b|\b(?:my|our)\s+(?:team|laptop|tests?)\s+(?:spent|measured|saw|ran|switched|crashed)\b/i;
  const riskyFactRe = /\d|%|\b(?:twice|doubled?|tripled?|halved|half|third|crashed|crashing|crash|caused?|because|only|always|never|confirmed|guarantees?|every|all|faster|slower|proves?|memory|latency)\b/i;
  const figurativeCommentRe = /\b(?:deserves?\s+a\s+holiday|earned\s+a\s+nap|punish\s+your\s+own\s+laptop|accidental\s+documentation)\b/i;
  const opinionTakeawayRe = /^(?:still\s+a\s+|good\s+reminder|worth\s+noting|turns\s+out\s+|clean\b|great\b)|\b(?:remains\s+essential|is\s+essential|matters\s+for|lesson\s+here|sharp\s+contrast)\b/i;

  const parts = [];
  let factCount = 0;

  segments.forEach(function(seg) {
    const trimmed = seg.trim();
    if (!trimmed) {
      if (parts.length > 0) parts[parts.length - 1].text += seg;
      return;
    }

    if (experienceRe.test(trimmed)) {
      parts.push({ type: "fact", text: seg, supported: false, refs: [], reason: "unverified_first_person_experience" });
      return;
    }

    if (!riskyFactRe.test(trimmed) && figurativeCommentRe.test(trimmed)) {
      parts.push({ type: "figurative", text: seg, noFactualContent: true });
      return;
    }

    if (!riskyFactRe.test(trimmed) && opinionTakeawayRe.test(trimmed)) {
      parts.push({ type: "opinion", text: seg, noFactualContent: true });
      return;
    }

    // Match factual segment against individual passages first; then multi-passage retrieval (V3).
    let matchedRefs = [];
    passages.forEach(function(p, idx) {
      const check = verifyDraftFactualSupport_(trimmed, {
        sourceUrl: src.url || "",
        sourceText: p,
        passages: [p],
        allowStale: true
      });
      if (check.valid) matchedRefs.push(idx);
    });

    if (matchedRefs.length === 0) {
      const retrievedRefs = retrieveSupportingPassages_(trimmed, passages, 4);
      if (retrievedRefs.length > 0) {
        matchedRefs = retrievedRefs;
      }
    }

    if (matchedRefs.length === 0) {
      const subClauses = trimmed.split(/(?:;\s+|\s+—\s+|\s+while\s+|\s+and\s+)/i).map(function(s) { return s.trim(); }).filter(Boolean);
      if (subClauses.length > 1) {
        subClauses.forEach(function(sc) {
          passages.forEach(function(p, idx) {
            const scCheck = verifyDraftFactualSupport_(sc, {
              sourceUrl: src.url || "",
              sourceText: p,
              passages: [p],
              allowStale: true
            });
            if (scCheck.valid && matchedRefs.indexOf(idx) === -1) matchedRefs.push(idx);
          });
        });
      }
    }

    let failReason = "unverified_or_contradicted_fact";
    if (matchedRefs.length > 0) {
      // Cross-check against combined matched passages for multi-part consistency
      const combined = matchedRefs.map(function(i) { return passages[i]; }).join(" ");
      const fullCheck = verifyDraftFactualSupport_(trimmed, {
        sourceUrl: src.url || "",
        sourceText: combined,
        passages: matchedRefs.map(function(i) { return passages[i]; }),
        allowStale: true
      });
      if (fullCheck.valid) {
        factCount++;
        parts.push({ type: "fact", text: seg, supported: true, refs: matchedRefs });
        return;
      }
      if (fullCheck.issues && fullCheck.issues.length > 0) {
        failReason = fullCheck.issues[0];
      }
    }

    parts.push({
      type: "fact",
      text: seg,
      supported: false,
      refs: matchedRefs.length > 0 ? matchedRefs : (passages.length > 0 ? [0] : []),
      reason: failReason
    });
  });

  // Separate editorial criteria for ideas vs. finished drafts.
  const vagueOrFiller = /\b(brutal blast radius|softest underbelly|only sane fix|goldmine|ceases to exist)\b/i.test(text);
  const angleStr = String((record && record.angle) || "").trim();
  const hasAngle = angleStr.length > 0;
  const isIdea = record && record.kind === "idea";

  if (isIdea) {
    // A concise idea needs a specific, original, relevant, evidence-backed direction —
    // NOT a finished post's punchline, voice, or multi-sentence takeaway.
    const notEmptyOrHype = text.trim().length >= 15 && !/(^|\s)#[A-Za-z0-9_]+/.test(text) && !vagueOrFiller;
    const notVerbatimHeadline = !(src.headline && normalizeTextForHash_(text) === normalizeTextForHash_(src.headline));
    const ideaStyleOk = notEmptyOrHype && factCount >= 1;
    return {
      binding: binding,
      reviewerSource: "local_conservative_reviewer",
      style: {
        relevant: ideaStyleOk,
        original: ideaStyleOk && notVerbatimHeadline,
        specific: notEmptyOrHype,
        angle: hasAngle && notEmptyOrHype,
        voice: ideaStyleOk,
        clear: notEmptyOrHype,
        takeaway: ideaStyleOk,
        varied: ideaStyleOk
      },
      parts: parts
    };
  }

  // Stronger finished-draft criteria: length, hashtags, voice, takeaway/contrast, and factual grounding
  const styleCheck = validateDraftStyle_(text);
  const hasTakeawayOrContrast = parts.length > 1 || /\b(?:while|vs\.?|versus|contrast|means|shows|retaining|yet|without|unlike|lesson|packaging|isolat|ergonomics)\b/i.test(text);
  const styleOk = styleCheck.styleValid && styleCheck.lengthValid && !vagueOrFiller;
  const editorialReady = styleOk && hasTakeawayOrContrast && factCount >= 1;

  return {
    binding: binding,
    reviewerSource: "local_conservative_reviewer",
    style: {
      relevant: styleOk && factCount >= 1,
      original: styleOk && hasTakeawayOrContrast,
      specific: styleOk && !vagueOrFiller,
      angle: styleOk && hasTakeawayOrContrast,
      voice: editorialReady,
      clear: styleOk && !vagueOrFiller,
      takeaway: editorialReady,
      varied: editorialReady
    },
    parts: parts
  };
}

/**
 * Independent Phase 5 factual cross-check veto.
 * Never delegates back to context.review; vetoes WOULD_APPROVE / WOULD_DRAFT on any mismatch.
 */
function applyIndependentCrossCheckVeto_(kind, record, context, out) {
  if (!out || out.verdict === "SKIP") return out;

  const src = (context && context.source) || {};
  const passages = Array.isArray(src.passages) ? src.passages : [];
  const fullSourceText = passages.join(" ");

  function veto(reason) {
    out.facts = "HOLD";
    out.verdict = "HOLD";
    out.proposed = "NONE";
    out.rewriteForFacts = true;
    if (out.reasons.indexOf(reason) === -1) out.reasons.push(reason);
  }

  // 1. Parent decision recheck for drafts
  if (kind === "draft" && context && context.parentVerdict && context.parentVerdict.verdict !== "PASS") {
    veto("parent_idea_hold: parent verdict is " + context.parentVerdict.verdict);
    return out;
  }

  // 2. Full-text independent Phase 5 factual verification (with clauseReviewer explicitly disabled)
  const fullCheck = verifyDraftFactualSupport_(record.text, {
    sourceUrl: src.url || "",
    sourceText: fullSourceText,
    passages: passages,
    publishedDate: src.date || "",
    maxAgeDays: (context && context.maxAgeDays) || 30,
    allowStale: false
  }, {
    nowMs: context && context.asOf ? Date.parse(context.asOf) : Date.now(),
    clauseReviewer: null
  });
  if (!fullCheck.valid) {
    fullCheck.issues.forEach(function(iss) {
      veto("independent_factual_veto: " + iss);
    });
  }

  // 3. Per-part cited-passage cross-check: existence of refs[i] alone cannot establish support
  if (Array.isArray(out.evidence)) {
    out.evidence.forEach(function(ev) {
      if (!ev || ev.type !== "fact") return;
      const citedPassages = (Array.isArray(ev.refs) ? ev.refs : [])
        .map(function(idx) { return passages[idx]; })
        .filter(function(p) { return typeof p === "string" && p.trim().length > 0; });
      if (citedPassages.length === 0) {
        veto("independent_passage_veto: missing cited passage for factual claim");
        ev.ok = false;
        return;
      }
      const partCheck = verifyDraftFactualSupport_(ev.text, {
        sourceUrl: src.url || "",
        sourceText: citedPassages.join(" "),
        passages: citedPassages,
        allowStale: true
      }, { clauseReviewer: null });
      if (!partCheck.valid) {
        ev.ok = false;
        partCheck.issues.forEach(function(iss) {
          veto("independent_passage_veto: " + iss);
        });
      }
    });
  }

  // 4. Idea angle & Why it Matters checks
  if (kind === "idea") {
    const CONFIGURED_ANGLE_LABELS_ = {
      "technical take": true,
      "security lesson": true,
      "infrastructure reality": true,
      "open source shift": true,
      "skeptical observation": true
    };
    const angle = String((record && record.angle) || "").trim();
    if (!angle) {
      out.style = "HOLD";
      out.verdict = "HOLD";
      out.proposed = "NONE";
      if (out.reasons.indexOf("missing_idea_angle") === -1) out.reasons.push("missing_idea_angle");
    } else if (!CONFIGURED_ANGLE_LABELS_[angle.toLowerCase()]) {
      // Free-text angles are subject to independent factual verification.
      const angleCheck = verifyDraftFactualSupport_(angle, {
        sourceUrl: src.url || "",
        sourceText: fullSourceText,
        passages: passages,
        allowStale: true
      }, { clauseReviewer: null });
      if (!angleCheck.valid) {
        angleCheck.issues.forEach(function(iss) {
          veto("free_text_angle_veto: " + iss);
        });
      }
    }

    // Check Why it Matters if present (because generator uses it downstream)
    const why = String((record && record.whyItMatters) || "").trim();
    if (why) {
      const whyCheck = verifyDraftFactualSupport_(why, {
        sourceUrl: src.url || "",
        sourceText: fullSourceText,
        passages: passages,
        allowStale: true
      }, { clauseReviewer: null });
      if (!whyCheck.valid) {
        whyCheck.issues.forEach(function(iss) {
          veto("why_it_matters_veto: " + iss);
        });
      }
    }
  }

  // Include whyItMatters in revision binding for ideas
  if (kind === "idea" && record && record.whyItMatters) {
    out.binding = JSON.stringify([out.binding, String(record.whyItMatters)]);
  }

  return out;
}

/**
 * Phase 6B Shadow Gate: Evaluates a Post Idea in memory before drafting.
 * Uses independent Phase 5 factual cross-check veto and conservative local reviewer fallback.
 */
function evaluateIdeaShadowGate_(ideaRecord, context) {
  const src = (context && context.source) || {};
  const hasInjectedReview = !!(context && typeof context.review === "function");
  const ctx = Object.assign({}, context || {}, {
    weigh: (context && context.weigh) || countXWeightedChars_,
    autonomous: !!(context && context.autonomous === true),
    review: hasInjectedReview
      ? context.review
      : function(r, s) { return buildConservativeLocalReview_(r, s); }
  });
  const out = Phase6Shadow.idea(ideaRecord, ctx);
  out.reviewerOrigin = hasInjectedReview ? "injected_review" : "local_conservative_reviewer";
  return applyIndependentCrossCheckVeto_("idea", ideaRecord, ctx, out);
}

/**
 * Phase 6B Shadow Gate: Evaluates a Draft in memory before any future queue action.
 * Re-evaluates claims independently of generator opinions, legacy Style Check, and injected reviewers.
 */
function evaluateDraftShadowGate_(draftRecord, context) {
  const hasInjectedReview = !!(context && typeof context.review === "function");
  const ctx = Object.assign({}, context || {}, {
    weigh: (context && context.weigh) || countXWeightedChars_,
    autonomous: !!(context && context.autonomous === true),
    review: hasInjectedReview
      ? context.review
      : function(r, s) { return buildConservativeLocalReview_(r, s); }
  });
  const out = Phase6Shadow.draft(draftRecord, ctx);
  out.reviewerOrigin = hasInjectedReview ? "injected_review" : "local_conservative_reviewer";
  return applyIndependentCrossCheckVeto_("draft", draftRecord, ctx, out);
}

/**
 * Phase 6B Simulated Workflow: Runs idea gate -> (only if WOULD_DRAFT) simulated draft -> draft gate.
 * Zero simulated generation calls on a held idea.
 */
function simulatePhase6BWorkflow_(ideaRecord, ideaContext, makeDraftFixture, draftContext) {
  const ideaRes = evaluateIdeaShadowGate_(ideaRecord, ideaContext);
  if (ideaRes.proposed !== "WOULD_DRAFT") {
    return { idea: ideaRes, simulatedCalls: 0 };
  }
  const d = makeDraftFixture();
  const dCtx = Object.assign({}, draftContext || {}, { parentVerdict: ideaRes });
  const baseIdeaBinding = Phase6Shadow.key(ideaRecord, dCtx.source || {});
  const expectedIdeaBinding = ideaRecord && ideaRecord.whyItMatters
    ? JSON.stringify([baseIdeaBinding, String(ideaRecord.whyItMatters)])
    : baseIdeaBinding;
  if (
    !d ||
    d.parent !== ideaRecord.id ||
    d.url !== ideaRecord.url ||
    expectedIdeaBinding !== ideaRes.binding
  ) {
    return {
      idea: ideaRes,
      simulatedCalls: 1,
      draft: { verdict: "HOLD", facts: "HOLD", style: "UNCHECKED", proposed: "NONE", reasons: ["parent or revision mismatch"] }
    };
  }
  return {
    idea: ideaRes,
    simulatedCalls: 1,
    draft: evaluateDraftShadowGate_(d, dCtx)
  };
}

/**
 * Phase 6B Shadow Runner: Evaluates lists of idea/draft records in memory.
 * Zero sheet writes, zero network calls, idempotent across reruns.
 */
function runPhase6AShadowPreview_(options) {
  const opts = options || {};
  const autonomous = opts.autonomous === true;
  const replay = opts.replay === true;
  const ideas = Array.isArray(opts.ideas) ? opts.ideas : [];
  const drafts = Array.isArray(opts.drafts) ? opts.drafts : [];
  const sourceById = opts.sourceById || {};
  const reviewFn = opts.review || null;
  const asOf = opts.asOf || new Date().toISOString().slice(0, 10);
  const maxAgeDays = opts.maxAgeDays || 30;

  const ideaVerdicts = ideas.map(function(rec, idx) {
    const others = ideas.filter(function(_, j) { return j !== idx; });
    return evaluateIdeaShadowGate_(rec, {
      source: sourceById[rec.id] || {},
      others: others,
      asOf: asOf,
      maxAgeDays: maxAgeDays,
      autonomous: autonomous,
      replay: replay,
      review: reviewFn
    });
  });

  const ideaById = {};
  ideaVerdicts.forEach(function(v) { ideaById[v.id] = v; });

  const draftVerdicts = drafts.map(function(rec, idx) {
    const others = drafts.filter(function(_, j) { return j !== idx; });
    return evaluateDraftShadowGate_(rec, {
      source: sourceById[rec.id] || sourceById[rec.parent] || {},
      others: others,
      asOf: asOf,
      maxAgeDays: maxAgeDays,
      autonomous: autonomous,
      replay: replay,
      review: reviewFn,
      parentVerdict: (!replay && rec.parent) ? ideaById[rec.parent] : null
    });
  });

  return {
    autonomousMode: autonomous,
    replay: replay,
    writes: 0,
    networkCalls: 0,
    ideaVerdicts: ideaVerdicts,
    draftVerdicts: draftVerdicts
  };
}