/**
 * Comprehensive verification suite covering all 12 acceptance criteria.
 * Runs safely without mutating production rows or hitting live Buffer writes.
 */

function runAllTests() {
  const results = [];
  function assert(name, cond, detail) {
    results.push({ name: name, pass: !!cond, detail: detail || "" });
    if (!cond) {
      Logger.log("FAIL: " + name + " -> " + (detail || ""));
    }
  }

  // 1. Atom rel="alternate" link parsing & RSS <dc:date> fallback
  try {
    const atomXml =
      '<feed xmlns="http://www.w3.org/2005/Atom">' +
      '<entry><title>Atom Test</title>' +
      '<link rel="self" href="https://example.com/feed.xml"/>' +
      '<link rel="alternate" href="https://example.com/post?utm_source=rss"/>' +
      '<published>' + new Date().toISOString() + '</published>' +
      '<summary>Hello</summary></entry></feed>';
    const atomItems = parseFeedXmlItems_(atomXml);
    assert(
      "RSS/Atom rel=alternate link parsing",
      atomItems.length === 1 && atomItems[0].link === "https://example.com/post?utm_source=rss",
      "Got link=" + (atomItems[0] && atomItems[0].link)
    );

    const rssDcXml =
      '<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
      '<channel><item><title>DC Date Test</title>' +
      '<link>https://example.com/dc</link>' +
      '<dc:date>2026-12-08T10:00:00Z</dc:date>' +
      '<description>Desc</description></item></channel></rss>';
    const dcItems = parseFeedXmlItems_(rssDcXml);
    assert(
      "RSS dc:date fallback parsed",
      dcItems.length === 1 && dcItems[0].date === "2026-12-08T10:00:00Z",
      "Got date=" + (dcItems[0] && dcItems[0].date)
    );
  } catch (e) {
    assert("RSS/Atom parsing", false, e.message);
  }

  // 2. Invalid, DD/MM/YYYY, future, and >7d publication dates
  const nowMs = Date.now();
  const cutoffMs = nowMs - 7 * 24 * 60 * 60 * 1000;
  const maxFutureMs = nowMs + PIPELINE_CONFIG.FUTURE_CLOCK_SKEW_MS;
  assert("Invalid date returns null", parseDateSafe_("not-a-date") === null);
  assert("Invalid calendar date 32/12/2026 rejected", parseDateSafe_("32/12/2026") === null);
  const dmy = parseDateSafe_("08/12/2026 17:30:00");
  assert("DD/MM/YYYY parsed as Dec 8 (not Aug 12)", dmy && dmy.getMonth() === 11 && dmy.getDate() === 8);
  assert("Old date (>7d) rejected by window", !isWithinDateWindow_(new Date(nowMs - 8 * 86400000), cutoffMs, maxFutureMs));
  assert("Future date (+2 days) rejected by window", !isWithinDateWindow_(new Date(nowMs + 2 * 86400000), cutoffMs, maxFutureMs));

  // 3. Duplicate URL canonicalization
  const u1 = "https://www.Example.com/blog/post/?utm_source=hn&fbclid=123#top";
  const u2 = "http://example.com/blog/post";
  assert("URL dedup key ignores scheme, www, trailing slash, utm", getUrlDedupKey_(u1) === getUrlDedupKey_(u2));

  // 4. Editorial scoring accuracy, context-sensitive security matching, and shortlist precision
  const ghGift = evaluateArticleEditorial_("These are the gifts developers will actually want", "https://blog.github.com/gifts");
  const hiring = evaluateArticleEditorial_("QuestDB (YC S20) Is Hiring a Core Database Engineer", "https://questdb.com/careers/core-database-engineer/");
  const zeroDay = evaluateArticleEditorial_("Finding a zero-day RCE in Zoom's custom video codec", "https://mrbruh.com/zoom/");
  const localLlm = evaluateArticleEditorial_("Local LLM Development is here?", "https://blog.klabbet.com/post");
  const teamViewer = evaluateArticleEditorial_(
    "TeamViewer urges immediate software update after new bug allows hackers to take control of users’ devices",
    "https://techcrunch.com/2026/12/08/teamviewer-urges-immediate-software-update-after-new-bug-allows-hackers-to-take-control-of-users-devices",
    "The remote access software maker said it has implemented server-side changes but is asking users to still update their software to prevent intrusions."
  );
  const hashicorp = evaluateArticleEditorial_(
    "HashiCorp Has Been Breached",
    "https://discuss.hashicorp.com/t/hcsec-2026-64-security-update-regarding-hashicorp-ci-systems/78844",
    "Article URL: https://discuss.hashicorp.com/t/hcsec-2026-64-security-update-regarding-hashicorp-ci-systems/78844 Points: 436"
  );
  const allstateOutage = evaluateArticleEditorial_(
    "Allstate CEO says widespread tech outage was ‘necessary’ and done ‘intentionally’",
    "https://techcrunch.com/2026/12/07/allstate-ceo-says-widespread-tech-outage-was-necessary-and-done-intentionally",
    "In an internal video obtained by TechCrunch, Allstate’s leadership discussed security threats but stopped short of confirming a cyberattack."
  );
  const copilotFusion = evaluateArticleEditorial_(
    "Copilot Fusion: #1 among coding agents, at one-third the cost",
    "https://blog.github.com/ai-and-ml/copilot-fusion-1-among-coding-agents-at-one-third-the-cost",
    "Here's how we built it, and how it ranked first on the Artificial Analysis Coding Agent Index."
  );
  const cryptoWeakness = evaluateArticleEditorial_(
    "Joint statement from OpenAI and Anthropic on recent advances in cryptography",
    "https://openai.com/index/joint-statement-recent-advances-cryptography",
    "OpenAI and Anthropic report weaknesses in some cryptography used online and support faster adoption of NIST’s post-quantum standards, which are unaffected."
  );
  const thinPqc = evaluateArticleEditorial_(
    "Joint statement on transition to post-quantum cryptography",
    "https://openai.com/index/joint-statement-post-quantum-cryptography",
    "Amazon, Anthropic, Apple, Cloudflare, Google, Meta, Microsoft, OpenAI, and Oracle back the U.S. call for faster adoption of NIST’s post-quantum cryptography standards."
  );
  const incoFunding = evaluateArticleEditorial_(
    "Inco AI wants to speed up AI inference using, you guessed it, AI agents",
    "https://techcrunch.com/2026/12/08/inco-ai-wants-to-speed-up-ai-inference-using-you-guessed-it-ai-agents",
    "Inco, a six-month-old startup that just raised $45 million, uses AI agents to make other AI run faster."
  );
  const githubSecurityPitch = evaluateArticleEditorial_(
    "How do you build securely when AI is writing more of the code?",
    "https://blog.github.com/security/application-security/how-do-you-build-securely-when-ai-is-writing-more-of-the-code",
    "See how GitHub combines static and AI-powered security analysis, right where you work."
  );
  const unrelatedBreach = evaluateArticleEditorial_("Startup settles breach of contract dispute with former supplier", "https://example.com/legal");
  const unrelatedControl = evaluateArticleEditorial_("Toy maker recalls faulty remote control drone after version control and quality control review", "https://example.com/toy");

  assert("GitHub gift guide rejected (no Source bonus)", ghGift.status === "Reject", ghGift.score + "/" + ghGift.status);
  assert("Hiring post rejected at 0", hiring.status === "Reject" && hiring.score === 0, hiring.score + "/" + hiring.status);
  assert("Zero-day RCE shortlisted", zeroDay.status === "Shortlist" && zeroDay.score >= 7, zeroDay.score + "/" + zeroDay.status);
  assert("Local LLM reaches Manual Review+", localLlm.score >= 4 && localLlm.status !== "Reject", localLlm.score + "/" + localLlm.status);
  assert("TeamViewer hackers/take-control bug surfaced (Manual Review+)", teamViewer.score >= 4 && teamViewer.status !== "Reject", teamViewer.score + "/" + teamViewer.status);
  assert("HashiCorp HCSEC CI breach shortlisted", hashicorp.status === "Shortlist" && hashicorp.score >= 7, hashicorp.score + "/" + hashicorp.status);
  assert("Allstate corporate outage rejected (precision fix)", allstateOutage.status === "Reject", allstateOutage.score + "/" + allstateOutage.status);
  assert("Copilot Fusion benchmark engineering shortlisted", copilotFusion.status === "Shortlist" && copilotFusion.score >= 7, copilotFusion.score + "/" + copilotFusion.status);
  assert("OpenAI/Anthropic cryptography weakness shortlisted", cryptoWeakness.status === "Shortlist" && cryptoWeakness.score >= 7, cryptoWeakness.score + "/" + cryptoWeakness.status);
  assert("Thin PQC policy backing statement rejected", thinPqc.status === "Reject", thinPqc.score + "/" + thinPqc.status);
  assert("Inco AI startup funding profile rejected", incoFunding.status === "Reject", incoFunding.score + "/" + incoFunding.status);
  assert("Vendor security product pitch rejected", githubSecurityPitch.status === "Reject", githubSecurityPitch.score + "/" + githubSecurityPitch.status);
  assert("Unrelated breach of contract does not trigger security match", unrelatedBreach.status === "Reject" && unrelatedBreach.score === 0, unrelatedBreach.score + "/" + unrelatedBreach.reason);
  assert("Unrelated remote/version/quality control does not trigger security match", unrelatedControl.status === "Reject" && unrelatedControl.score === 0, unrelatedControl.score + "/" + unrelatedControl.reason);

  // 5. Draft validation (Satyamaxxing voice, originality, and length limits)
  assert("Hashtag draft blocked", !validateSatyamaxxingDraft_("New Linux kernel bug found #cybersecurity").valid);
  assert("Hype filler draft blocked", !validateSatyamaxxingDraft_("This is a total game-changer for inference engineers.").valid);
  assert("Newsletter cliche filler blocked", !validateSatyamaxxingDraft_("CI/CD remains the soft underbelly with a brutal blast radius for infra teams.").valid);
  assert("Too-short draft (<10 chars) blocked", !validateSatyamaxxingDraft_("hi.").valid);
  assert("Ultra-short 4-word post allowed", validateSatyamaxxingDraft_("Clean UI wins.").valid);
  assert("Over 280 chars blocked", !validateSatyamaxxingDraft_("a".repeat(281)).valid);
  assert(
    "Verbatim headline copy blocked",
    !validateSatyamaxxingDraft_("Finding a zero-day RCE in Zoom's custom video codec", { headline: "Finding a zero-day RCE in Zoom's custom video codec" }).valid
  );
  assert(
    "Verbatim idea copy blocked",
    !validateSatyamaxxingDraft_("Custom video codecs are hard to secure.", { ideaText: "Custom video codecs are hard to secure." }).valid
  );
  assert("Clean Satyamaxxing draft passes", validateSatyamaxxingDraft_("21-year-old Linux IPv6 firewall bypass just dropped. Somehow the oldest code always hides in plain sight.").valid);

  // 6. Buffer client auth, 401, 429 retry, Queue Full MutationError, and PostActionSuccess (mocked)
  const missingKeyRes = bufferGraphql_("query { organizations { id } }", {}, { apiKey: "" });
  assert("Missing BUFFER_API_KEY fails safely without crash", !missingKeyRes.ok && missingKeyRes.authError === true);

  const mock401 = {
    apiKey: "fake_test_key",
    sleepFn: () => {},
    fetchFn: () => ({ getResponseCode: () => 401, getContentText: () => '{"error":"unauthorized"}' })
  };
  const res401 = bufferGraphql_("query { organizations { id } }", {}, mock401);
  assert("Buffer 401 handled cleanly without exposing key", !res401.ok && res401.authError === true && res401.error.indexOf("fake_test_key") === -1);

  let attempts429 = 0;
  const mock429ThenOk = {
    apiKey: "fake_test_key",
    sleepFn: () => {},
    fetchFn: () => {
      attempts429++;
      if (attempts429 === 1) {
        return { getResponseCode: () => 429, getContentText: () => "rate limited" };
      }
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({ data: { createPost: { post: { id: "buf_retry_ok", text: "ok", status: "scheduled", dueAt: "2026-12-09T10:00:00Z" } } } })
      };
    }
  };
  const res429 = createBufferQueuePost_("ch_1", "Clean post text", mock429ThenOk);
  assert("Buffer 429 retries and recovers cleanly", res429.ok && res429.post.id === "buf_retry_ok" && attempts429 === 2);

  const mockQueueFull = {
    apiKey: "fake_test_key",
    sleepFn: () => {},
    fetchFn: () => ({
      getResponseCode: () => 200,
      getContentText: () => JSON.stringify({ data: { createPost: { message: "Queue limit reached: your channel's queue is full." } } })
    })
  };
  const resFull = createBufferQueuePost_("ch_1", "Clean post text", mockQueueFull);
  assert("Buffer Queue Full MutationError detected", !resFull.ok && resFull.queueFull === true);

  // 7. Secret redaction check
  const redacted = redactSecrets_("Authorization: Bearer secret_abc_123 x-goog-api-key=AIzaSyDummyKey123456789012345");
  assert("Secret redaction strips Bearer & API keys", redacted.indexOf("secret_abc_123") === -1 && redacted.indexOf("AIzaSyDummy") === -1);

  // 8. Regression: RSS GUID extraction, changed URL slug redirect dedup, distinct similar headlines, metadata preservation & error resilience
  const rssGuidXml =
    '<rss version="2.0"><channel><item>' +
    '<title>Move over lithium-ion. Thermal batteries are heating up.</title>' +
    '<link>https://techcrunch.com/2026/12/08/move-over-lithium-ion-thermal-batteries-are-heating-up/</link>' +
    '<guid isPermaLink="false">https://techcrunch.com/?p=3196219</guid>' +
    '<pubDate>Tue, 08 Dec 2026 11:00:00 GMT</pubDate>' +
    '<description>Summary</description>' +
    '</item></channel></rss>';
  const guidItems = parseFeedXmlItems_(rssGuidXml);
  assert("RSS GUID extracted even when isPermaLink=false", guidItems.length === 1 && guidItems[0].guid === "https://techcrunch.com/?p=3196219");

  const tNow = new Date(nowMs - 3600 * 1000);
  const tOld = new Date(nowMs - 5 * 3600 * 1000);
  const mockSlugMap = new Map();

  // Case 8a: Obsolete slug redirects (301) to canonical slug -> merged, manual override + Idea Status preserved
  mockSlugMap.set("techcrunch.com/2026/12/08/move-other-lithium-ion", {
    title: "Move other lithium-ion. Thermal batteries are heating up.",
    source: "TechCrunch",
    published: tOld,
    url: "https://techcrunch.com/2026/12/08/move-other-lithium-ion",
    dedupKey: "techcrunch.com/2026/12/08/move-other-lithium-ion",
    guidKey: "",
    fromInbox: true,
    seenInLiveFeed: false,
    collected: tOld,
    summary: "",
    editorialScore: 7,
    screeningStatus: "Shortlist",
    screeningReason: "Human promoted",
    autoScreeningStatus: "Reject",
    manualOverride: true,
    ideaStatus: "Generated"
  });
  mockSlugMap.set("techcrunch.com/2026/12/08/move-over-lithium-ion", {
    title: "Move over lithium-ion. Thermal batteries are heating up.",
    source: "TechCrunch",
    published: tNow,
    url: "https://techcrunch.com/2026/12/08/move-over-lithium-ion",
    dedupKey: "techcrunch.com/2026/12/08/move-over-lithium-ion",
    guidKey: "techcrunch|techcrunch.com/?p=3196219",
    fromInbox: false,
    seenInLiveFeed: true,
    collected: new Date(nowMs),
    summary: "Canonical summary",
    editorialScore: "",
    screeningStatus: "",
    screeningReason: "",
    autoScreeningStatus: "",
    manualOverride: false,
    ideaStatus: ""
  });

  // Case 8b: Distinct similar headlines (HTTP 200, no redirect, different GUID) MUST NOT merge
  mockSlugMap.set("openai.com/index/api-release-part-1", {
    title: "OpenAI launches developer API tools update part one",
    source: "OpenAI",
    published: tOld,
    url: "https://openai.com/index/api-release-part-1",
    dedupKey: "openai.com/index/api-release-part-1",
    guidKey: "openai|guid-1",
    fromInbox: true,
    seenInLiveFeed: false,
    collected: tOld,
    summary: "Part 1",
    editorialScore: 6,
    screeningStatus: "Manual Review",
    screeningReason: "Part 1",
    autoScreeningStatus: "Manual Review",
    manualOverride: false,
    ideaStatus: ""
  });
  mockSlugMap.set("openai.com/index/api-release-part-2", {
    title: "OpenAI launches developer API tools update part two",
    source: "OpenAI",
    published: tNow,
    url: "https://openai.com/index/api-release-part-2",
    dedupKey: "openai.com/index/api-release-part-2",
    guidKey: "openai|guid-2",
    fromInbox: false,
    seenInLiveFeed: true,
    collected: new Date(nowMs),
    summary: "Part 2",
    editorialScore: "",
    screeningStatus: "",
    screeningReason: "",
    autoScreeningStatus: "",
    manualOverride: false,
    ideaStatus: ""
  });

  // Case 8c: Redirect check throws/fails on third source without interrupting dedup
  mockSlugMap.set("blog.google/post-v1", {
    title: "Gemini model update benchmark details",
    source: "Google AI",
    published: tOld,
    url: "https://blog.google/post-v1",
    dedupKey: "blog.google/post-v1",
    guidKey: "",
    fromInbox: true,
    seenInLiveFeed: false,
    collected: tOld,
    summary: "v1",
    editorialScore: "",
    screeningStatus: "",
    screeningReason: "",
    autoScreeningStatus: "",
    manualOverride: false,
    ideaStatus: ""
  });
  mockSlugMap.set("blog.google/post-v2", {
    title: "Gemini model update benchmark results",
    source: "Google AI",
    published: tNow,
    url: "https://blog.google/post-v2",
    dedupKey: "blog.google/post-v2",
    guidKey: "",
    fromInbox: false,
    seenInLiveFeed: true,
    collected: new Date(nowMs),
    summary: "v2",
    editorialScore: "",
    screeningStatus: "",
    screeningReason: "",
    autoScreeningStatus: "",
    manualOverride: false,
    ideaStatus: ""
  });

  // Case 8d: Stable GUID match across changed slug (0 extra HTTP checks needed)
  mockSlugMap.set("github.blog/old-slug", {
    title: "Completely Rewritten Title After Slug Change",
    source: "GitHub Blog",
    published: tOld,
    url: "https://github.blog/old-slug",
    dedupKey: "github.blog/old-slug",
    guidKey: "github blog|gh-999",
    fromInbox: true,
    seenInLiveFeed: false,
    collected: tOld,
    summary: "",
    editorialScore: 8,
    screeningStatus: "Shortlist",
    screeningReason: "Keep",
    autoScreeningStatus: "Shortlist",
    manualOverride: true,
    ideaStatus: ""
  });
  mockSlugMap.set("github.blog/new-slug", {
    title: "GitHub ships faster code search",
    source: "GitHub Blog",
    published: tNow,
    url: "https://github.blog/new-slug",
    dedupKey: "github.blog/new-slug",
    guidKey: "github blog|gh-999",
    fromInbox: false,
    seenInLiveFeed: true,
    collected: new Date(nowMs),
    summary: "New",
    editorialScore: "",
    screeningStatus: "",
    screeningReason: "",
    autoScreeningStatus: "",
    manualOverride: false,
    ideaStatus: ""
  });

  const mockRedirectFetch = url => {
    if (url.indexOf("move-other-lithium-ion") !== -1) {
      return {
        getResponseCode: () => 301,
        getAllHeaders: () => ({ Location: "/2026/12/08/move-over-lithium-ion/" })
      };
    }
    if (url.indexOf("move-over-lithium-ion") !== -1) {
      return {
        getResponseCode: () => 200,
        getAllHeaders: () => ({})
      };
    }
    if (url.indexOf("api-release-part-1") !== -1) {
      return {
        getResponseCode: () => 200,
        getAllHeaders: () => ({})
      };
    }
    if (url.indexOf("blog.google/post-v1") !== -1) {
      throw new Error("Simulated network timeout");
    }
    throw new Error("Unexpected redirect check URL: " + url);
  };

  const dedupRes = deduplicateSameSourceRedirects_(mockSlugMap, mockRedirectFetch, 5);
  assert("Redirect & GUID dedup merged exactly 2 pairs", dedupRes.mergedCount === 2, "merged=" + dedupRes.mergedCount);
  assert("Obsolete redirecting slug removed", !mockSlugMap.has("techcrunch.com/2026/12/08/move-other-lithium-ion"));
  const keptCanonical = mockSlugMap.get("techcrunch.com/2026/12/08/move-over-lithium-ion");
  assert(
    "Canonical slug kept manual override & Idea Status from obsolete slug",
    keptCanonical && keptCanonical.manualOverride === true && keptCanonical.screeningStatus === "Shortlist" && keptCanonical.ideaStatus === "Generated"
  );
  assert(
    "Distinct similar headlines (HTTP 200) NOT merged",
    mockSlugMap.has("openai.com/index/api-release-part-1") && mockSlugMap.has("openai.com/index/api-release-part-2")
  );
  assert(
    "Redirect network failure does not break or falsely merge",
    mockSlugMap.has("blog.google/post-v1") && mockSlugMap.has("blog.google/post-v2")
  );
  const keptGuid = mockSlugMap.get("github.blog/new-slug");
  assert(
    "Stable GUID match merged old slug & preserved manual override without HTTP call",
    !mockSlugMap.has("github.blog/old-slug") && keptGuid && keptGuid.manualOverride === true && keptGuid.screeningStatus === "Shortlist"
  );

  // 9. Phase 4: Article context retrieval, Gemini model selection, 429/500/malformed JSON handling
  const ctxOk = fetchArticleContext_("Zoom RCE", "Points: 282", "https://example.org/zoom", {
    fetchFn: () => ({
      getResponseCode: () => 200,
      getContentText: () => "<html><head><script>bad()</script><style>.x{}</style></head><body><h1>Zoom Codec</h1><p>Buffer overflow in FrameInit.</p></body></html>"
    })
  });
  assert(
    "fetchArticleContext_ strips scripts/HTML and extracts excerpt",
    ctxOk.fetchedArticle && ctxOk.articleExcerpt.indexOf("Buffer overflow in FrameInit") !== -1 && ctxOk.articleExcerpt.indexOf("bad()") === -1
  );

  const ctxFail = fetchArticleContext_("Zoom RCE", "Short summary", "https://example.org/fail", {
    fetchFn: () => { throw new Error("Timeout"); }
  });
  assert("fetchArticleContext_ falls back gracefully on fetch error", !ctxFail.fetchedArticle && ctxFail.cleanSummary === "Short summary");

  const pickedModel = selectSupportedGeminiModel_([
    { id: "gemini-2.5-flash" },
    { id: "gemini-3.5-flash-lite" }
  ]);
  assert("selectSupportedGeminiModel_ prefers gemini-3.5-flash-lite over deprecated 2.5-flash", pickedModel === "gemini-3.5-flash-lite", "Got " + pickedModel);

  const gem429 = callGeminiFreeTier_("test", "sys", {
    apiKey: "fake_gem_key",
    model: "gemini-3.5-flash-lite",
    sleepFn: () => {},
    fetchFn: () => ({ getResponseCode: () => 429, getContentText: () => '{"error":"quota"}' })
  });
  assert("Gemini 429 quota limit handled cleanly without exposing key", !gem429.ok && gem429.rateLimited === true && gem429.error.indexOf("fake_gem_key") === -1);

  const gemMalformed = callGeminiFreeTier_("test", "sys", {
    apiKey: "fake_gem_key",
    model: "gemini-3.5-flash-lite",
    sleepFn: () => {},
    fetchFn: () => ({
      getResponseCode: () => 200,
      getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: "not valid json {{" }] } }] })
    })
  });
  assert("Gemini malformed JSON handled safely", !gemMalformed.ok && gemMalformed.error.indexOf("Invalid JSON") !== -1);

  let gem500Attempts = 0;
  const gem500ThenOk = callGeminiFreeTier_("test", "sys", {
    apiKey: "fake_gem_key",
    model: "gemini-3.5-flash-lite",
    sleepFn: () => {},
    fetchFn: () => {
      gem500Attempts++;
      if (gem500Attempts === 1) return { getResponseCode: () => 500, getContentText: () => "transient" };
      return {
        getResponseCode: () => 200,
        getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"status":"ok"}' }] } }] })
      };
    }
  });
  assert("Gemini 500 retries and recovers cleanly", gem500ThenOk.ok && gem500Attempts === 2);

  // 10. Phase 5 Release Candidate: X-weighted counting & factual grounding
  assert("X weighted count: 280 exact", countXWeightedChars_("a".repeat(280)) === 280);
  assert("X weighted count: 281 over limit", countXWeightedChars_("a".repeat(281)) === 281);
  assert("X weighted count: URL counts as 23", countXWeightedChars_("Check https://example.com/very/long/path/with/many/segments?utm=123") === 29);
  assert("X weighted count: CJK counts as 2 each", countXWeightedChars_("日本語テスト") === 12);
  assert("X weighted count: joined ZWJ emoji counts as 2", countXWeightedChars_("Dev 👨‍💻 ship") === 11);

  const sampleEv = {
    sourceUrl: "https://example.org/advisory-1",
    sourceText: "On Dec 10, 2026, Acme Cloud rotated internal CI credentials after unauthorized workflow access. Our audit found no evidence of unauthorized access to customer data. Acme Cloud is migrating its own systems by Q2 2027. Benchmark tests showed a 40% cache hit improvement on the Acme-Eval suite, and the eval retained useful signal.",
    publishedDate: "2026-12-10T10:00:00Z",
    verifiedQuotes: ["no evidence of unauthorized access to customer data"]
  };
  const nowCheck = Date.parse("2026-12-18T12:00:00Z");
  assert(
    "validateSatyamaxxingDraft_ delegates to validateDraftStyle_ for valid scoped draft",
    validateSatyamaxxingDraft_(
      "Acme Cloud rotated internal CI credentials while reporting no evidence of unauthorized access to customer data. Isolating CI secrets from prod remains essential.",
      { evidencePacket: sampleEv, requireFactualCheck: true, nowMs: nowCheck }
    ).valid === true
  );
  const stylishHeld = validateDraftStyle_(
    "Acme Cloud's breach proves every CI pipeline is completely broken and customer tokens were stolen.",
    { evidencePacket: sampleEv, requireFactualCheck: true, nowMs: nowCheck }
  );
  assert(
    "Stylish-but-unsupported draft held even when style passes",
    stylishHeld.styleValid === true && stylishHeld.factualValid === false && stylishHeld.valid === false
  );

  const passed = results.filter(r => r.pass).length;
  const failed = results.length - passed;
  const summary = "Tests: " + passed + "/" + results.length + " passed, " + failed + " failed.";
  Logger.log(summary);
  logRun_("runAllTests", failed === 0 ? "OK" : "FAIL", passed, failed, summary);
  return { passed: passed, failed: failed, results: results };
}