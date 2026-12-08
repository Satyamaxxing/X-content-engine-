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
 * Validates draft text against concise developer-voice & X formatting standards.
 */
function validateDraftStyle_(postText) {
  const text = String(postText || "").trim();
  const issues = [];

  if (!text) {
    issues.push("Empty post text");
  } else {
    if (text.length < 20) {
      issues.push("Too short (" + text.length + " chars)");
    }
    if (text.length > PIPELINE_CONFIG.MAX_POST_CHARS) {
      issues.push("Exceeds " + PIPELINE_CONFIG.MAX_POST_CHARS + " chars (" + text.length + ")");
    }
    if (/(^|\s)#[A-Za-z0-9_]+/.test(text)) {
      issues.push("Contains hashtags (prohibited)");
    }
    const hypePatterns = /\b(game[- ]changer|revolutioniz(?:e|ing)|unlock the power|in today'?s fast[- ]paced|let'?s dive in|thrilled to announce|excited to share|here'?s why it matters|don'?t miss out|what do you think\??|thoughts\??|agree\??|10x your|delve into)\b/i;
    const hypeMatch = text.match(hypePatterns);
    if (hypeMatch) {
      issues.push('Contains filler/hype phrase ("' + hypeMatch[0] + '")');
    }
    const emojiMatches = text.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu);
    if (emojiMatches && emojiMatches.length > 1) {
      issues.push("Contains excessive emojis (" + emojiMatches.length + ")");
    }
  }

  return {
    valid: issues.length === 0,
    charCount: text.length,
    issues: issues,
    label: issues.length === 0 ? "PASS" : "FAIL: " + issues.join("; ")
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
