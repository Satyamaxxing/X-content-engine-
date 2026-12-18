/**
 * Shared spreadsheet, parsing, URL, XML, locking, and logging utilities
 * for X Content Engine.
 */

function getSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const configuredId = props.getProperty(SCRIPT_PROP_KEYS.SPREADSHEET_ID);
  if (configuredId && String(configuredId).trim()) {
    return SpreadsheetApp.openById(String(configuredId).trim());
  }
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    return active;
  }
  throw new Error(
    "Spreadsheet not configured. Either bind this script to a Google Sheet or set " +
    "SPREADSHEET_ID in Project Settings -> Script Properties."
  );
}

function getConfiguredAccountHandle_() {
  const handle = PropertiesService.getScriptProperties().getProperty(SCRIPT_PROP_KEYS.ACCOUNT_HANDLE);
  return (handle && String(handle).trim()) ? String(handle).trim() : "a developer building in public";
}

function getRequiredSheet_(name) {
  const sheet = getSpreadsheet_().getSheetByName(name);
  if (!sheet) {
    throw new Error('Required sheet "' + name + '" was not found. Run setupAutomation() first.');
  }
  return sheet;
}

function withScriptLock_(fnName, fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    const msg = "Could not acquire script lock within 30s; concurrent run skipped.";
    logRun_(fnName, "SKIPPED", 0, 0, msg);
    Logger.log(msg);
    return null;
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/**
 * Normalizes existing headers (trimming stray tabs/spaces) and appends any
 * missing schema columns to the right without moving or overwriting existing data.
 */
function syncSheetHeaders_(sheet, expectedHeaders) {
  const lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
    sheet.getRange(1, 1, 1, expectedHeaders.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
    return expectedHeaders.slice();
  }

  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const currentHeaders = rawHeaders.map(h => String(h || "").trim());

  // Clean stray whitespace/tab characters in existing header cells (e.g. "\tEditorial Score").
  let trimmedChanged = false;
  for (let i = 0; i < rawHeaders.length; i++) {
    if (String(rawHeaders[i] || "") !== currentHeaders[i]) {
      trimmedChanged = true;
    }
  }
  if (trimmedChanged) {
    sheet.getRange(1, 1, 1, rawHeaders.length).setValues([currentHeaders]);
  }

  const existingSet = {};
  currentHeaders.forEach(h => {
    if (h) existingSet[h] = true;
  });

  const toAppend = expectedHeaders.filter(h => !existingSet[h]);
  if (toAppend.length > 0) {
    const startCol = currentHeaders.length + 1;
    const range = sheet.getRange(1, startCol, 1, toAppend.length);
    range.setValues([toAppend]);
    range.setFontWeight("bold");
  }

  sheet.setFrozenRows(1);
  return currentHeaders.concat(toAppend);
}

/**
 * Returns { headers, map } where map[headerName] = 0-based column index.
 */
function getHeaderMap_(sheet) {
  const lastCol = sheet.getLastColumn();
  if (sheet.getLastRow() < 1 || lastCol < 1) {
    return { headers: [], map: {} };
  }
  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const headers = rawHeaders.map(h => String(h || "").trim());
  const map = {};
  headers.forEach((h, idx) => {
    if (h && map[h] === undefined) {
      map[h] = idx;
    }
  });
  return { headers: headers, map: map };
}

function readSheetRecords_(sheet) {
  const lastRow = sheet.getLastRow();
  const { headers, map } = getHeaderMap_(sheet);
  if (lastRow < 2 || headers.length === 0) {
    return { headers: headers, map: map, records: [] };
  }
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  const records = values.map((row, i) => ({
    rowNumber: i + 2,
    raw: row,
    get: function(colName) {
      const idx = map[colName];
      return idx !== undefined ? row[idx] : "";
    }
  }));
  return { headers: headers, map: map, records: records };
}

function setRecordCell_(sheet, headerMap, rowNumber, colName, value) {
  const idx = headerMap[colName];
  if (idx === undefined) return false;
  sheet.getRange(rowNumber, idx + 1).setValue(value);
  return true;
}

function appendRecordObject_(sheet, obj) {
  const { headers } = getHeaderMap_(sheet);
  if (headers.length === 0) {
    throw new Error('Sheet "' + sheet.getName() + '" has no header row.');
  }
  const row = headers.map(h => (obj[h] !== undefined ? obj[h] : ""));
  const targetRow = sheet.getLastRow() + 1;
  sheet.getRange(targetRow, 1, 1, row.length).setValues([row]);
}

/**
 * Safely parses Date objects, ISO/RFC-2822 strings, and DD/MM/YYYY [HH:mm[:ss]] strings.
 * Prevents V8 from misparsing DD/MM/YYYY as MM/DD/YYYY.
 */
function parseDateSafe_(value) {
  if (value === null || value === undefined || value === "") return null;

  if (Object.prototype.toString.call(value) === "[object Date]") {
    return isNaN(value.getTime()) ? null : new Date(value.getTime());
  }

  if (typeof value === "number" && isFinite(value)) {
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d;
  }

  const str = String(value).trim();
  if (!str) return null;

  const dmy = str.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    const hour = Number(dmy[4] || 0);
    const min = Number(dmy[5] || 0);
    const sec = Number(dmy[6] || 0);
    const d = new Date(year, month - 1, day, hour, min, sec);
    if (
      d.getFullYear() !== year ||
      d.getMonth() !== month - 1 ||
      d.getDate() !== day
    ) {
      return null;
    }
    return d;
  }

  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function isWithinDateWindow_(dateObj, cutoffMs, maxFutureMs) {
  if (!dateObj || isNaN(dateObj.getTime())) return false;
  const ts = dateObj.getTime();
  return ts >= cutoffMs && ts <= maxFutureMs;
}

/**
 * Cleans tracking params and fragments from http(s) URLs while keeping valid links intact.
 */
function canonicalizeUrl_(rawUrl) {
  if (!rawUrl) return "";
  const input = String(rawUrl).trim();
  const match = input.match(/^(https?):\/\/([^\/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/i);
  if (!match) return "";

  const protocol = match[1].toLowerCase();
  const host = match[2].toLowerCase();
  let path = match[3] || "/";
  const query = match[4] || "";

  if (path.length > 1 && path.endsWith("/")) {
    path = path.slice(0, -1);
  }

  let cleanQuery = "";
  if (query.length > 1) {
    const dropKeys = {
      fbclid: true,
      gclid: true,
      mc_cid: true,
      mc_eid: true,
      ref: true,
      ref_src: true,
      yclid: true,
      igshid: true
    };
    const kept = query
      .slice(1)
      .split("&")
      .filter(pair => {
        if (!pair) return false;
        const eqIdx = pair.indexOf("=");
        const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
        let key = rawKey.toLowerCase();
        try {
          key = decodeURIComponent(rawKey).toLowerCase();
        } catch (e) {}
        return !(key.indexOf("utm_") === 0 || dropKeys[key]);
      });
    if (kept.length > 0) {
      cleanQuery = "?" + kept.join("&");
    }
  }

  return protocol + "://" + host + path + cleanQuery;
}

/**
 * Produces a scheme-agnostic, www-agnostic dedup key for URL matching.
 */
function getUrlDedupKey_(rawUrl) {
  const canonical = canonicalizeUrl_(rawUrl);
  if (!canonical) return "";
  return canonical
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .toLowerCase();
}

function isEnabledFlag_(val) {
  if (val === true) return true;
  if (typeof val === "string") {
    return val.trim().toUpperCase() === "TRUE";
  }
  return false;
}

function normalizeTextForHash_(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function simpleHash_(str) {
  let hash = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(16);
}

function extractXmlText_(element, childNames, ns) {
  for (let i = 0; i < childNames.length; i++) {
    const name = childNames[i];
    let text = ns ? element.getChildText(name, ns) : element.getChildText(name);
    if (text && String(text).trim()) {
      return String(text).trim();
    }
    if (name.indexOf(":") > -1) {
      const parts = name.split(":");
      if (parts[0] === "dc") {
        const dcNs = XmlService.getNamespace("http://purl.org/dc/elements/1.1/");
        text = element.getChildText(parts[1], dcNs);
        if (text && String(text).trim()) return String(text).trim();
      } else if (parts[0] === "content") {
        const contentNs = XmlService.getNamespace("http://purl.org/rss/1.0/modules/content/");
        text = element.getChildText(parts[1], contentNs);
        if (text && String(text).trim()) return String(text).trim();
      }
    }
  }
  return "";
}

function parseFeedXmlItems_(xmlText) {
  const document = XmlService.parse(xmlText);
  const root = document.getRootElement();
  const feedType = root.getName().toLowerCase();

  if (feedType === "rss") {
    const channel = root.getChild("channel");
    if (!channel) return [];
    return channel.getChildren("item").map(item => {
      const description = extractXmlText_(item, ["description", "content:encoded"]);
      let link = extractXmlText_(item, ["link"]);
      const guidEl = item.getChild("guid");
      const guid = guidEl ? String(guidEl.getText() || "").trim() : "";
      if (!link && guidEl) {
        const isPerma = guidEl.getAttribute("isPermaLink");
        if (!isPerma || isPerma.getValue() !== "false") {
          link = guid;
        }
      }
      const pubDate = extractXmlText_(item, ["pubDate", "dc:date"]);
      return {
        title: extractXmlText_(item, ["title"]),
        link: link,
        guid: guid,
        date: pubDate,
        summary: description.replace(/<[^>]*>/g, " ").trim()
      };
    });
  }

  if (feedType === "feed") {
    const ns = root.getNamespace();
    return root.getChildren("entry", ns).map(entry => {
      const links = entry.getChildren("link", ns);
      const alternateLink = links.find(l => {
        const rel = l.getAttribute("rel");
        return l.getAttribute("href") && (!rel || rel.getValue() === "alternate");
      });
      const fallbackLink = links.find(l => l.getAttribute("href"));
      const chosenLink = alternateLink || fallbackLink;
      const summary = extractXmlText_(entry, ["summary", "content"], ns);

      return {
        title: extractXmlText_(entry, ["title"], ns),
        link: chosenLink ? chosenLink.getAttribute("href").getValue() : "",
        guid: extractXmlText_(entry, ["id"], ns),
        date: extractXmlText_(entry, ["published", "updated"], ns),
        summary: summary.replace(/<[^>]*>/g, " ").trim()
      };
    });
  }

  throw new Error("Unsupported feed root element: <" + feedType + ">");
}

function logRun_(fnName, status, processed, skipped, details) {
  try {
    const ss = getSpreadsheet_();
    let sheet = ss.getSheetByName("Run Logs");
    if (!sheet) {
      sheet = ss.insertSheet("Run Logs");
    }
    syncSheetHeaders_(sheet, SHEET_SCHEMAS["Run Logs"]);

    const safeDetails = redactSecrets_(String(details || "")).slice(0, 1500);
    sheet.insertRowAfter(1);
    sheet.getRange(2, 1, 1, 6).setValues([[
      new Date(),
      fnName,
      status,
      processed || 0,
      skipped || 0,
      safeDetails
    ]]);

    const lastRow = sheet.getLastRow();
    const maxRows = PIPELINE_CONFIG.MAX_LOG_ROWS + 1;
    if (lastRow > maxRows) {
      sheet.deleteRows(maxRows + 1, lastRow - maxRows);
    }
  } catch (err) {
    Logger.log("Run Logs write failed (" + fnName + "): " + err.message);
  }
}

function redactSecrets_(text) {
  return String(text || "")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_API_KEY]")
    .replace(/x-goog-api-key[:=]\s*[^\s,;]+/gi, "x-goog-api-key=[REDACTED]");
}

function normalizeGuidKey_(source, rawGuid) {
  const s = String(source || "").trim().toLowerCase();
  const g = String(rawGuid || "").trim();
  if (!s || !g) return "";
  if (/^https?:\/\//i.test(g)) {
    return s + "|" + (getUrlDedupKey_(g) || g.toLowerCase());
  }
  return s + "|" + g;
}

function headlineJaccardSimilarity_(titleA, titleB) {
  const tokenize = t => {
    const words = String(t || "").toLowerCase().match(/[a-z0-9]+/g) || [];
    const set = {};
    words.forEach(w => {
      if (w.length >= 3) set[w] = true;
    });
    return Object.keys(set);
  };
  const a = tokenize(titleA);
  const b = tokenize(titleB);
  if (a.length === 0 || b.length === 0) return 0;
  const bSet = {};
  b.forEach(w => { bSet[w] = true; });
  let inter = 0;
  a.forEach(w => { if (bSet[w]) inter++; });
  const union = a.length + b.length - inter;
  return union > 0 ? inter / union : 0;
}

function getHeaderCaseInsensitive_(headersObj, targetName) {
  if (!headersObj || !targetName) return "";
  const target = String(targetName).toLowerCase();
  const keys = Object.keys(headersObj);
  for (let i = 0; i < keys.length; i++) {
    if (String(keys[i]).toLowerCase() === target) {
      const val = headersObj[keys[i]];
      return Array.isArray(val) ? String(val[0] || "") : String(val || "");
    }
  }
  return "";
}

function resolveRedirectUrl_(baseUrl, locationHeader) {
  const loc = String(locationHeader || "").trim();
  if (!loc) return "";
  if (/^https?:\/\//i.test(loc)) return loc;
  const m = String(baseUrl || "").match(/^(https?:\/\/[^\/?#]+)/i);
  if (!m) return "";
  const origin = m[1];
  if (loc.indexOf("//") === 0) {
    const proto = origin.split(":")[0];
    return proto + ":" + loc;
  }
  if (loc.indexOf("/") === 0) return origin + loc;
  return origin + "/" + loc;
}

function resolveFinalRedirectDedupKey_(startUrl, fetchFn, maxHops) {
  const fetcher = fetchFn || UrlFetchApp.fetch;
  const hops = maxHops || 2;
  let currentUrl = String(startUrl || "").trim();
  let redirected = false;

  for (let i = 0; i < hops; i++) {
    if (!/^https?:\/\//i.test(currentUrl)) break;
    try {
      const resp = fetcher(currentUrl, {
        followRedirects: false,
        muteHttpExceptions: true,
        headers: { "User-Agent": "X-Automations-RSS/1.0 (+GoogleAppsScript)" }
      });
      const code = resp.getResponseCode();
      if (code !== 301 && code !== 302 && code !== 303 && code !== 307 && code !== 308) {
        break;
      }
      const headers = resp.getAllHeaders ? resp.getAllHeaders() : (resp.getHeaders ? resp.getHeaders() : {});
      const loc = getHeaderCaseInsensitive_(headers, "location");
      const nextUrl = resolveRedirectUrl_(currentUrl, loc);
      if (!nextUrl) break;
      redirected = true;
      currentUrl = nextUrl;
    } catch (e) {
      if (redirected) break;
      return { redirected: false, targetUrl: "", targetDedupKey: "", error: e.message };
    }
  }

  return {
    redirected: redirected,
    targetUrl: redirected ? currentUrl : "",
    targetDedupKey: redirected ? getUrlDedupKey_(currentUrl) : ""
  };
}

function mergeSupersededMetadata_(canonical, obsolete) {
  if (!canonical || !obsolete) return;

  if (obsolete.collected && (!canonical.collected || obsolete.collected.getTime() < canonical.collected.getTime())) {
    canonical.collected = obsolete.collected;
  }
  if (!canonical.summary && obsolete.summary) {
    canonical.summary = obsolete.summary;
  }
  if (!canonical.guid && obsolete.guid) {
    canonical.guid = obsolete.guid;
  }

  const obsoleteHasManual = obsolete.manualOverride === true;
  if (obsoleteHasManual && !canonical.manualOverride) {
    canonical.editorialScore = obsolete.editorialScore;
    canonical.screeningStatus = obsolete.screeningStatus;
    canonical.screeningReason = obsolete.screeningReason;
    canonical.autoScreeningStatus = obsolete.autoScreeningStatus;
    canonical.manualOverride = true;
  }
  if (!canonical.ideaStatus && obsolete.ideaStatus) {
    canonical.ideaStatus = obsolete.ideaStatus;
  }
}

/**
 * Fetches read-only article context (plain text + publication/updated date)
 * for factual grounding. Treats fetched content as untrusted data.
 */
function fetchArticleContext_(url, fetchFn, maxChars) {
  const cleanUrl = canonicalizeUrl_(url) || String(url || "").trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) {
    return { ok: false, sourceUrl: cleanUrl, sourceText: "", publishedDate: "", updatedDate: "", error: "Invalid URL" };
  }

  const fetcher = fetchFn || (typeof UrlFetchApp !== "undefined" ? UrlFetchApp.fetch : null);
  if (!fetcher) {
    return { ok: false, sourceUrl: cleanUrl, sourceText: "", publishedDate: "", updatedDate: "", error: "No fetch function available" };
  }

  try {
    const res = fetcher(cleanUrl, { muteHttpExceptions: true, followRedirects: true });
    const code = res && typeof res.getResponseCode === "function" ? res.getResponseCode() : 0;
    if (code !== 200) {
      return { ok: false, sourceUrl: cleanUrl, sourceText: "", publishedDate: "", updatedDate: "", error: "HTTP " + code };
    }

    const rawHtml = String(res.getContentText() || "");
    const pubMatch =
      rawHtml.match(/<meta[^>]+(?:property|name)=["'](?:article:published_time|publishdate|pubdate|datePublished)["'][^>]+content=["']([^"']+)["']/i) ||
      rawHtml.match(/<time[^>]+datetime=["']([^"']+)["']/i);
    const updMatch =
      rawHtml.match(/<meta[^>]+(?:property|name)=["'](?:article:modified_time|last-modified|dateModified)["'][^>]+content=["']([^"']+)["']/i);

    const stripped = rawHtml
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maxChars || 12000);

    return {
      ok: stripped.length > 0,
      sourceUrl: cleanUrl,
      sourceText: stripped,
      publishedDate: pubMatch ? pubMatch[1].trim() : "",
      updatedDate: updMatch ? updMatch[1].trim() : ""
    };
  } catch (err) {
    return {
      ok: false,
      sourceUrl: cleanUrl,
      sourceText: "",
      publishedDate: "",
      updatedDate: "",
      error: err && err.message ? err.message : String(err)
    };
  }
}
