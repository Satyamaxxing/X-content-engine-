// Apps Script V8. Pure shadow decisions. No service calls or persistent state.
// review and weigh are trusted caller dependencies, never generator output.
const Phase6Shadow = (() => {
  const norm = s => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  const key = (r,s) => JSON.stringify([r.id,r.kind,r.text,r.url,r.status,r.angle||'',r.parent||'',s.url,s.revision,s.date,s.passages]);
  function evaluate(kind, r, c) {
    const s = c.source || {}, binding = key(r,s);
    const out = {id:r.id,kind, binding, verdict:'SKIP', facts:'UNCHECKED',style:'UNCHECKED',
      proposed:'NONE', reasons:[], evidence:[], rewriteForFacts:false};
    const stop = (reason,v='SKIP') => {
      out.reasons.push(reason); out.verdict=v; return out;
    };
    const hold = reason => stop(reason,'HOLD');
    const replay = c.replay === true;
    if (!r.id || r.kind!==kind || typeof r.text!=='string' || !r.text.trim()) return hold('incomplete record');
    if (r.override || r.edited || r.approvedAt || r.queued || r.posted) return stop('protected record');
    const expected = kind==='idea'?'Pending Approval':'Pending Review';
    if (r.status!==expected && !(replay && kind==='idea' && r.status==='Drafted')) return stop('ineligible status');
    if (!Array.isArray(c.others)) return hold('missing duplicate history');
    if (c.others.some(x=>x.id===r.id || (x.kind===kind &&
      (norm(x.text)===norm(r.text) || (kind==='idea' && x.url===r.url) ||
       (kind==='draft' && x.parent && x.parent===r.parent))))) return stop('duplicate');
    if (s.verified!==true || !s.revision || !s.url || r.url!==s.url ||
        !/^https:\/\//.test(s.url) || !Array.isArray(s.passages) || !s.passages.length) return hold('unverified source');
    const age=Date.parse(c.asOf)-Date.parse(s.date);
    if (!Number.isFinite(age) || age<0 || !(c.maxAgeDays>0) || !Number.isFinite(c.maxAgeDays) ||
        age>86400000*c.maxAgeDays) return hold('source date outside policy');
    if(kind==='draft'){
      if(!r.parent) return hold('missing parent');
      if(/(^|[^\p{L}\p{N}_])[#＃][\p{L}\p{N}_]/u.test(r.text)) out.reasons.push('hashtag');
      try { out.weight=c.weigh(r.text); } catch (_) { out.weight=null; }
      if(!Number.isInteger(out.weight)||out.weight<1||out.weight>280) out.reasons.push('invalid or unknown X weight');
    }
    let review;
    try { review=c.review(JSON.parse(JSON.stringify(r)),JSON.parse(JSON.stringify(s))); }
    catch (_) {return hold('review unavailable');}
    if (!review || review.binding!==binding || !Array.isArray(review.parts) || !review.parts.length)
      return hold('missing or stale independent review');
    const required=kind==='idea'?['relevant','original','specific','angle']:['original','clear','voice','takeaway','varied'];
    for(const criterion of required) if(!review.style || review.style[criterion]!==true) out.reasons.push(criterion);
    out.style=out.reasons.length?'HOLD':'PASS';
    const factIssues=[];
    if(!review.parts.every(p=>p && typeof p.text==='string' && p.text.trim()) ||
       review.parts.map(p=>p.text).join('')!==r.text) return hold('review omitted or changed text');
    for(const p of review.parts){
      const refOK=Array.isArray(p.refs) && p.refs.length && p.refs.every(i=>Number.isInteger(i) &&
        typeof s.passages[i]==='string' && s.passages[i].trim());
      // A reviewer must split mixed clauses. Markers below are conservative vetoes only.
      const experience=/\b(?:I|we)\s+(?:spent|tested|tried|built|saw|ran|measured|used|found|shipped|waited)\b/i.test(p.text);
      const risky=/\d|%|\b(?:twice|doubled?|tripled?|crashed|crashing|after|caused?|because|only|always|never|confirmed|guarantees?|every|all|costs?|faster|slower|proves?)\b/i.test(p.text);
      const supported=p.type==='fact' && refOK && p.supported===true;
      const expressive=['opinion','figurative'].includes(p.type) && p.noFactualContent===true && !risky;
      const ok=!experience && (supported || expressive);
      if(!ok) factIssues.push((p.reason||'unresolved claim')+' — '+p.text.trim());
      out.evidence.push({text:p.text,type:p.type,refs:refOK?p.refs:[],ok});
    }
    if(!out.evidence.some(p=>p.type==='fact'&&p.ok)) factIssues.push('no supported technical point');
    out.facts=factIssues.length?'HOLD':'PASS';
    out.rewriteForFacts=factIssues.length>0;
    out.reasons.push(...factIssues);
    out.verdict=out.reasons.length?'HOLD':'PASS';
    if(out.verdict==='PASS' && c.autonomous===true && !replay)
      out.proposed=kind==='idea'?'WOULD_DRAFT':'WOULD_APPROVE';
    return out;
  }
  function idea(r,c){return evaluate('idea',r,c);}
  function draft(r,c){return evaluate('draft',r,c);}
  function simulate(r,c,makeFixture,draftContext){
    const i=idea(r,c);
    if(i.proposed!=='WOULD_DRAFT')return {idea:i,simulatedCalls:0};
    const d=makeFixture();
    if(d.parent!==r.id || d.url!==r.url || key(r,draftContext.source)!==i.binding)
      return {idea:i,simulatedCalls:1,draft:{verdict:'HOLD',proposed:'NONE',reasons:['parent or revision mismatch']}};
    return {idea:i,simulatedCalls:1,draft:draft(d,draftContext)};
  }
  return {idea,draft,simulate,key};
})();
