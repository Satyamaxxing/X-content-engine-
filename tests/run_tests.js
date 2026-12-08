const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

function createMockEnv(opts = {}) {
  const sheetsMap = new Map();
  const scriptProps = new Map();
  const logs = [];

  if (opts.spreadsheetIdProp) {
    scriptProps.set('SPREADSHEET_ID', opts.spreadsheetIdProp);
  }

  class MockRange {
    constructor(sheet, r, c, numRows, numCols) {
      this.sheet = sheet;
      this.r = r;
      this.c = c;
      this.numRows = numRows;
      this.numCols = numCols;
    }
    setValues(vals) {
      for (let i = 0; i < this.numRows; i++) {
        const rr = this.r - 1 + i;
        while (this.sheet._grid.length <= rr) this.sheet._grid.push([]);
        for (let j = 0; j < this.numCols; j++) {
          const cc = this.c - 1 + j;
          while (this.sheet._grid[rr].length <= cc) this.sheet._grid[rr].push('');
          this.sheet._grid[rr][cc] = vals[i][j];
        }
      }
      return this;
    }
    getValues() {
      const out = [];
      for (let i = 0; i < this.numRows; i++) {
        const rr = this.r - 1 + i;
        const row = [];
        for (let j = 0; j < this.numCols; j++) {
          const cc = this.c - 1 + j;
          const val = (this.sheet._grid[rr] && this.sheet._grid[rr][cc] !== undefined) ? this.sheet._grid[rr][cc] : '';
          row.push(val);
        }
        out.push(row);
      }
      return out;
    }
    setValue(v) { return this.setValues([[v]]); }
    getValue() { return this.getValues()[0][0]; }
    clearContent() {
      for (let i = 0; i < this.numRows; i++) {
        const rr = this.r - 1 + i;
        if (!this.sheet._grid[rr]) continue;
        for (let j = 0; j < this.numCols; j++) {
          const cc = this.c - 1 + j;
          if (cc < this.sheet._grid[rr].length) this.sheet._grid[rr][cc] = '';
        }
      }
      return this;
    }
    setFontWeight() { return this; }
    setDataValidation() { return this; }
  }

  class MockSheet {
    constructor(name) {
      this.name = name;
      this._grid = [];
    }
    getName() { return this.name; }
    getLastRow() {
      for (let r = this._grid.length - 1; r >= 0; r--) {
        if (this._grid[r].some(v => v !== '' && v !== null && v !== undefined)) return r + 1;
      }
      return 0;
    }
    getLastColumn() {
      let max = 0;
      for (let r = 0; r < this._grid.length; r++) {
        for (let c = this._grid[r].length - 1; c >= 0; c--) {
          if (this._grid[r][c] !== '' && this._grid[r][c] !== null && this._grid[r][c] !== undefined) {
            if (c + 1 > max) max = c + 1;
            break;
          }
        }
      }
      return max;
    }
    getRange(r, c, nr, nc) {
      if (typeof r === 'string') {
        const m = r.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
        const col = s => s.charCodeAt(0) - 64;
        return new MockRange(this, Number(m[2]), col(m[1]), Number(m[4]) - Number(m[2]) + 1, col(m[3]) - col(m[1]) + 1);
      }
      return new MockRange(this, r, c, nr || 1, nc || 1);
    }
    getDataRange() {
      const lr = Math.max(this.getLastRow(), 1);
      const lc = Math.max(this.getLastColumn(), 1);
      return new MockRange(this, 1, 1, lr, lc);
    }
    appendRow(arr) {
      const targetRow = this.getLastRow() + 1;
      new MockRange(this, targetRow, 1, 1, arr.length).setValues([arr.slice()]);
    }
    insertRowAfter(rowIndex) {
      this._grid.splice(rowIndex, 0, []);
    }
    deleteRows(startRow, count) {
      this._grid.splice(startRow - 1, count);
    }
    setFrozenRows() {}
    autoResizeColumns() {}
  }

  const ss = {
    getSheetByName: name => sheetsMap.get(name) || null,
    insertSheet: name => {
      const s = new MockSheet(name);
      sheetsMap.set(name, s);
      return s;
    }
  };

  function parseXmlMock(xmlText) {
    const tokens = [];
    const re = /<(\/?)([a-zA-Z0-9:_-]+)([^>]*?)(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(xmlText)) !== null) {
      if (m[5] !== undefined) {
        tokens.push({ type: 'text', text: m[5] });
      } else {
        const attrs = {};
        const attrRe = /([a-zA-Z0-9:_-]+)\s*=\s*"([^"]*)"/g;
        let am;
        while ((am = attrRe.exec(m[3] || '')) !== null) {
          attrs[am[1]] = am[2];
        }
        tokens.push({ type: m[1] ? 'close' : 'open', name: m[2], attrs, selfClose: !!m[4] });
      }
    }
    const stack = [{ name: '__root__', children: [], text: '', attrs: {} }];
    for (const tk of tokens) {
      if (tk.type === 'text') {
        stack[stack.length - 1].text += tk.text;
      } else if (tk.type === 'open') {
        const node = { name: tk.name, attrs: tk.attrs, children: [], text: '' };
        stack[stack.length - 1].children.push(node);
        if (!tk.selfClose) stack.push(node);
      } else if (tk.type === 'close') {
        if (stack.length > 1) stack.pop();
      }
    }
    if (stack[0].children.length === 0) throw new Error('Malformed XML');
    function wrap(node) {
      const stripNs = n => n.includes(':') ? n.split(':')[1] : n;
      return {
        getName: () => stripNs(node.name),
        getNamespace: () => (node.attrs.xmlns || ''),
        getChild: name => {
          const found = node.children.find(c => stripNs(c.name) === name || c.name === name);
          return found ? wrap(found) : null;
        },
        getChildren: name => node.children.filter(c => stripNs(c.name) === name || c.name === name).map(wrap),
        getChildText: name => {
          const found = node.children.find(c => c.name === name || stripNs(c.name) === name);
          return found ? found.text : '';
        },
        getText: () => node.text,
        getAttribute: attr => node.attrs[attr] !== undefined ? { getValue: () => node.attrs[attr] } : null
      };
    }
    const rootNode = stack[0].children.find(c => !c.name.startsWith('?')) || stack[0].children[0];
    return { getRootElement: () => wrap(rootNode) };
  }

  let openByIdCalledWith = null;
  const sandbox = {
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Map,
    JSON,
    RegExp,
    Error,
    encodeURIComponent,
    decodeURIComponent,
    isNaN,
    isFinite,
    SpreadsheetApp: {
      openById: id => { openByIdCalledWith = id; return ss; },
      getActiveSpreadsheet: () => (opts.noActiveSheet ? null : ss),
      newDataValidation: () => ({
        requireCheckbox: () => ({ build: () => ({}) }),
        requireValueInList: () => ({ setAllowInvalid: () => ({ build: () => ({}) }), build: () => ({}) })
      }),
      getUi: () => ({ createMenu: () => ({ addItem: function(){return this;}, addSeparator: function(){return this;}, addToUi: function(){} }) })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: k => scriptProps.has(k) ? scriptProps.get(k) : null,
        setProperty: (k, v) => scriptProps.set(k, String(v)),
        deleteProperty: k => scriptProps.delete(k)
      })
    },
    LockService: {
      getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} })
    },
    XmlService: {
      parse: parseXmlMock,
      getNamespace: uri => uri
    },
    UrlFetchApp: {
      fetch: () => { throw new Error('Unmocked UrlFetchApp.fetch called'); }
    },
    Utilities: { sleep: () => {} },
    ScriptApp: {
      getProjectTriggers: () => [],
      newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create: () => {} }) }) }),
      deleteTrigger: () => {}
    },
    Logger: { log: msg => logs.push(String(msg)) }
  };

  vm.createContext(sandbox);
  const srcDir = path.join(__dirname, '..', 'src');
  for (const file of ['Code.gs', 'Helpers.gs', 'EditorialAndBuffer.gs', 'Tests.gs']) {
    const code = fs.readFileSync(path.join(srcDir, file), 'utf8');
    vm.runInContext(code, sandbox, { filename: file });
  }

  return { sandbox, ss, sheetsMap, scriptProps, logs, getOpenByIdArg: () => openByIdCalledWith };
}

// 1. Verify spreadsheet resolution modes (bound active sheet vs Script Property SPREADSHEET_ID vs unconfigured error)
const boundEnv = createMockEnv();
boundEnv.sandbox.getSpreadsheet_();
assert.strictEqual(boundEnv.getOpenByIdArg(), null, 'Container-bound script uses active spreadsheet when SPREADSHEET_ID property is unset');

const propEnv = createMockEnv({ spreadsheetIdProp: 'PLACEHOLDER_SHEET_ID_123' });
propEnv.sandbox.getSpreadsheet_();
assert.strictEqual(propEnv.getOpenByIdArg(), 'PLACEHOLDER_SHEET_ID_123', 'SPREADSHEET_ID Script Property overrides active sheet');

const unconfEnv = createMockEnv({ noActiveSheet: true });
assert.throws(() => unconfEnv.sandbox.getSpreadsheet_(), /SPREADSHEET_ID/, 'Throws clear setup error when unconfigured');

// 2. Run built-in Apps Script Tests.gs suite (38 assertions)
const env = createMockEnv();
const g = env.sandbox;
const builtIn = g.runAllTests();
console.log('Built-in Tests.gs:', builtIn.passed + '/' + (builtIn.passed + builtIn.failed));
assert.strictEqual(builtIn.failed, 0, 'Built-in Tests.gs failures: ' + JSON.stringify(builtIn.results.filter(r => !r.pass)));

// 3. End-to-End Integration Scenarios (RSS failures, 7-day pruning, redirect dedup, H:M preservation, screening, AI + Buffer flow)
g.setupAutomation();
const inboxSheet = env.ss.getSheetByName('Research Inbox');
inboxSheet.getRange(1, 8).setValue('\tEditorial Score');
g.setupAutomation();
assert.strictEqual(inboxSheet.getRange(1, 8).getValue(), 'Editorial Score', 'Header tab trimmed');

g.addRSSSources();
const fixedNow = Date.parse('2026-12-08T14:00:00Z');
const freshIso = new Date(fixedNow - 2 * 3600 * 1000).toISOString();
const staleIso = new Date(fixedNow - 10 * 86400 * 1000).toISOString();
const futureIso = new Date(fixedNow + 5 * 86400 * 1000).toISOString();

inboxSheet.getRange(2, 1, 4, 13).setValues([
  ['Stale Old Article', 'OpenAI', new Date(fixedNow - 9 * 86400 * 1000), 'https://openai.com/old', 'AI', new Date(fixedNow - 9 * 86400 * 1000), '', 8, 'Shortlist', 'Old', 'Shortlist', '', ''],
  ['Existing Manual Pick', 'Google AI', new Date(fixedNow - 48 * 3600 * 1000), 'https://blog.google/keep-me', 'AI', new Date(fixedNow - 48 * 3600 * 1000), '', 5, 'Shortlist', 'Human promoted', 'Manual Review', true, ''],
  ['Existing Dup Target', 'Hacker News', new Date(fixedNow - 24 * 3600 * 1000), 'https://example.com/dup?utm_source=old', 'Tech News', new Date(fixedNow - 24 * 3600 * 1000), '', 4, 'Manual Review', 'Base', 'Manual Review', '', ''],
  ['Slug typo thermal battery sample article', 'TechCrunch', new Date(fixedNow - 4 * 3600 * 1000), 'https://techcrunch.com/2026/12/08/slug-typo-sample', 'Tech News', new Date(fixedNow - 4 * 3600 * 1000), '', 7, 'Shortlist', 'Manual keep', 'Reject', true, '']
]);

const mockRssFetch = (url) => {
  if (url.includes('openai.com')) return { getResponseCode: () => 500, getContentText: () => 'Server Error' };
  if (url.includes('techcrunch.com/feed')) {
    return {
      getResponseCode: () => 200,
      getContentText: () => `<rss version="2.0"><channel>
        <item><title>Slug fixed thermal battery sample article</title><link>https://techcrunch.com/2026/12/08/slug-fixed-sample</link><pubDate>${freshIso}</pubDate><description>Updated slug</description></item>
      </channel></rss>`
    };
  }
  if (url.includes('slug-typo-sample')) {
    return { getResponseCode: () => 301, getAllHeaders: () => ({ Location: 'https://techcrunch.com/2026/12/08/slug-fixed-sample' }) };
  }
  if (url.includes('slug-fixed-sample')) {
    return { getResponseCode: () => 200, getAllHeaders: () => ({}) };
  }
  if (url.includes('blog.google')) {
    return {
      getResponseCode: () => 200,
      getContentText: () => `<feed xmlns="http://www.w3.org/2005/Atom">
        <entry><title>New Gemini API Streaming Update</title><link rel="self" href="https://blog.google/feed.xml"/><link rel="alternate" href="https://blog.google/gemini-stream/"/><published>${freshIso}</published><summary>Prompt cache details</summary></entry>
        <entry><title>Bad Date Article</title><link rel="alternate" href="https://blog.google/bad-date"/><published>not-a-date</published></entry>
        <entry><title>Future Date Article</title><link rel="alternate" href="https://blog.google/future"/><published>${futureIso}</published></entry>
        <entry><title>Too Old Article</title><link rel="alternate" href="https://blog.google/too-old"/><published>${staleIso}</published></entry>
      </feed>`
    };
  }
  if (url.includes('github.blog')) {
    return {
      getResponseCode: () => 200,
      getContentText: () => `<rss version="2.0"><channel>
        <item><title>These are the gifts developers will actually want</title><link>https://github.blog/gifts</link><pubDate>${freshIso}</pubDate><description>Swag</description></item>
      </channel></rss>`
    };
  }
  if (url.includes('hnrss.org')) {
    return {
      getResponseCode: () => 200,
      getContentText: () => `<rss version="2.0"><channel>
        <item><title>Duplicate With Tracking</title><link>http://www.example.com/dup/?fbclid=999#frag</link><pubDate>${freshIso}</pubDate><description>Dup</description></item>
        <item><title>Finding a zero-day RCE in example custom video codec</title><link>https://example.org/codec-rce</link><pubDate>${freshIso}</pubDate><description>RCE writeup</description></item>
      </channel></rss>`
    };
  }
  return { getResponseCode: () => 404, getContentText: () => '' };
};

const fetchRes = g.fetchRSSFeeds({ fetchFn: mockRssFetch, nowMs: fixedNow });
assert.strictEqual(fetchRes.failedSources, 1, 'OpenAI 500 failure tracked without breaking other sources');
assert.strictEqual(fetchRes.pruned, 1, 'Stale >7d article pruned');
assert.strictEqual(fetchRes.redirectMerged, 1, 'Slug redirect merged into canonical article');
assert.strictEqual(fetchRes.finalCount, 6);

const screenRes = g.screenResearchArticles();
assert.strictEqual(screenRes.preservedOverrides, 2, 'Manual overrides protected across refresh & screening');

const inboxRows = inboxSheet.getDataRange().getValues().slice(1);
assert.strictEqual(inboxRows.find(r => r[0].includes('gifts developers'))[8], 'Reject');
assert.strictEqual(inboxRows.find(r => r[0].includes('zero-day RCE'))[8], 'Shortlist');

// No-key idea scaffold check
const scaffoldIdeas = g.generatePostIdeas();
assert(scaffoldIdeas.generated >= 1);
const ideasSheet = env.ss.getSheetByName('Post Ideas');
assert.strictEqual(ideasSheet.getRange(2, 8).getValue(), 'Needs Angle');

// Mocked Gemini + Buffer full lifecycle check
env.scriptProps.set('GEMINI_API_KEY', 'test_gemini_placeholder');
env.scriptProps.set('ACCOUNT_HANDLE', '@demo_dev');
ideasSheet.getRange(2, 1, ideasSheet.getLastRow() - 1, 12).clearContent();
for (let r = 2; r <= inboxSheet.getLastRow(); r++) inboxSheet.getRange(r, 13).setValue('');

let draftCalls = 0;
const mockAiFetch = (url, opts) => {
  const prompt = JSON.parse(opts.payload).contents[0].parts[0].text;
  if (!prompt.includes('Idea:') && prompt.includes('Headline:')) {
    return {
      getResponseCode: () => 200,
      getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ keep: true, idea: 'Codec RCE engineering lesson', angle: 'Security Lesson', whyItMatters: 'Custom parsers remain a common RCE root cause.' }) }] } }] })
    };
  }
  draftCalls++;
  const postText = draftCalls === 1
    ? 'Custom media codecs strike again with another zero-day RCE. #security'
    : 'Custom media codecs keep proving why rolling your own binary parser in C++ is undefeated at shipping remote code execution bugs.';
  return {
    getResponseCode: () => 200,
    getContentText: () => JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ postText }) }] } }] })
  };
};

g.generatePostIdeas({ fetchFn: mockAiFetch, sleepFn: () => {} });
ideasSheet.getRange(2, 8).setValue('Approved');
const draftRes = g.generateDrafts({ fetchFn: mockAiFetch, sleepFn: () => {} });
assert.strictEqual(draftRes.generated, 1);
assert.strictEqual(draftCalls, 2);

const draftsSheet = env.ss.getSheetByName('Drafts');
assert.strictEqual(draftsSheet.getRange(2, 4).getValue(), 'Pending Review');
assert.strictEqual(g.queueApprovedDrafts().queued, 0, 'Unapproved drafts blocked');

draftsSheet.getRange(2, 4).setValue('Approved');
assert.strictEqual(g.queueApprovedDrafts().queued, 1, 'Explicitly Approved draft queued');

env.scriptProps.set('BUFFER_API_KEY', 'test_buffer_placeholder');
let sentInBuffer = false;
let createCalls = 0;
const mockBuffer = (url, opts) => {
  const { query, variables } = JSON.parse(opts.payload);
  if (query.includes('GetOrganizations')) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ data: { account: { organizations: [{ id: 'org_demo', name: 'Demo' }] } } }) };
  if (query.includes('GetChannels')) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ data: { channels: [{ id: 'ch_demo', name: '@demo_dev', service: 'twitter', isQueuePaused: false }] } }) };
  if (query.includes('BufferSnapshot')) {
    const nodes = sentInBuffer
      ? [{ node: { id: 'buf_demo_1', text: 'Custom media codecs keep proving why rolling your own binary parser in C++ is undefeated at shipping remote code execution bugs.', status: 'sent', sentAt: '2026-12-08T16:00:00Z', externalLink: 'https://x.com/demo_dev/status/1' } }]
      : [];
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ data: { channels: [{ id: 'ch_demo', isQueuePaused: false }], posts: { edges: nodes } } }) };
  }
  if (query.includes('CreateQueuePost')) {
    createCalls++;
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ data: { createPost: { post: { id: 'buf_demo_1', text: variables.text, status: 'scheduled', dueAt: '2026-12-08T18:00:00Z' } } } }) };
  }
  throw new Error('Unexpected Buffer query: ' + query);
};

assert.strictEqual(g.pushApprovedQueueToBuffer({ fetchFn: mockBuffer, sleepFn: () => {} }).pushed, 1);
assert.strictEqual(g.pushApprovedQueueToBuffer({ fetchFn: mockBuffer, sleepFn: () => {} }).pushed, 0, 'Duplicate push blocked');
assert.strictEqual(createCalls, 1);

sentInBuffer = true;
assert.strictEqual(g.syncBufferStatuses({ fetchFn: mockBuffer, sleepFn: () => {} }).published, 1);
assert.strictEqual(env.ss.getSheetByName('Posted').getRange(2, 4).getValue(), 'buf_demo_1');

const logsJoined = env.ss.getSheetByName('Run Logs').getDataRange().getValues().flat().join(' ');
assert(!logsJoined.includes('test_buffer_placeholder') && !logsJoined.includes('test_gemini_placeholder'));

console.log('ALL TESTS PASSED!');
