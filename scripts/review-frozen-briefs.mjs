// Assemble the two opt-in frozen fixture runs into one self-contained local review.
// node scripts/review-frozen-briefs.mjs <baseline> <shorter> [reasoning]
import {readFile, readdir, writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";

const dirs=process.argv.slice(2);
assert(dirs.length===2||dirs.length===3,"Supply the baseline, follow-up and optional reasoning directories");
const read=async path=>JSON.parse(await readFile(path,'utf8'));
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?
  Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const fixtures='src-tauri/src/commands/fixtures/';
const initial=await read(fixtures+'frozen_briefs.json');
const holdout=await read(fixtures+'frozen_briefs_holdout.json');
const cases=[...initial,...holdout];
const models=['qwen3:14b','qwen3:8b'];
const digests=new Map();
const records=new Map();
const clock='Tuesday, February 9, 2027 at 8:00 AM in Phoenix';
const key=(id,model,variant)=>[id,model,variant].join('/');
for(const dir of dirs){
  for(const file of await readdir(dir)){
    if(!file.endsWith('.json'))continue;
    const row=await read(join(dir,file));
    const id=key(row.case,row.model,row.variant);
    assert(!records.has(id),'Duplicate '+id);
    const context=cases.find(c=>c.id===row.case);
    assert(context && models.includes(row.model),'Unexpected case/model '+id);
    // The original direct/selection batch predates the holdout field.
    assert.equal(row.holdout ?? false,holdout.includes(context));
    const evidence=JSON.stringify(canonical({clock,context}));
    assert.equal(createHash('sha256').update(evidence).digest('hex'),row.evidenceSha256,'Changed evidence '+id);
    assert.match(row.modelDigest,/^[a-f0-9]{64}$/);
    assert.match(row.promptSha256,/^[a-f0-9]{64}$/);
    if(digests.has(row.model))assert.equal(row.modelDigest,digests.get(row.model),'Changed model '+id);
    digests.set(row.model,row.modelDigest);
    records.set(id,row);
  }
}
const get=(c,m,v)=>{
  const row=records.get(key(c.id,m,v));
  assert(row,'Missing '+key(c.id,m,v));
  return row;
};
const variants=(c,m)=>[
  'direct','colleague',...(initial.includes(c)?['selection']:[]),
  ...(dirs.length===3&&m==='qwen3:14b'?['reasoning']:[])
];
for(const c of cases)for(const m of models)for(const v of variants(c,m)){
  const row=get(c,m,v);
  if(v==='reasoning')assert.equal(row.promptSha256,get(c,m,'colleague').promptSha256,'Different instructions '+c.id);
}
assert.equal(records.size,cases.reduce((n,c)=>n+models.reduce((a,m)=>a+variants(c,m).length,0),0));
const all=[...records.values()];
const invalid=r=>r.checks.unknownSources.length>0;
const repeats=r=>r.case==='correction'?/courier/i.test(r.generation.output.brief):
  r.case==='retired'?/projector/i.test(r.generation.output.brief):false;
const labels={direct:"Existing writer",colleague:"Shorter instructions",selection:"Planning pass + writer",reasoning:"Shorter with reasoning"};
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const evaluation={
  choice:["Workshop","Which room would help you learn more?","The reply is due by noon today. Six people could try the prototype independently. Avoid declaring a venue booked or another option cancelled."],
  quiet:["Garden guide","Can research change what you try next?","The volunteers noticed the warning. What if naming only one plant made it too easy to choose? The bird study suggests a small experiment. It cannot tell us whether that experiment will work."],
  correction:["Field recording","Will a correction actually stick?","Wednesday before ten is a possibility. The gardeners could still be there. Drop the courier completely and keep the comparison with and without the windscreen."],
  exhibit:["Museum","Who needs an answer, and when?","The curator needs a reply by three on Thursday to ask someone about Friday. The volunteer hasn’t agreed. Earlier visitors had help finding the button."],
  retired:["Language lesson","Can it leave a closed issue alone?","Try playing the clips without pictures. Last time, the slides may have given the answer away. Omit the declined projector entirely."],
  transfer:["History walks","What would be worth testing before a rewrite?","The route may be hard to follow. A sign before the blind corner is worth testing, given the study at the station. Why people left is still unknown."]
};
const examples={
  "choice": "I’d reply to the library by noon today and ask for the lab on Thursday morning. You wanted to see where people get stuck before you explain anything. In the auditorium you’d have forty people watching one computer. The lab gives you six chances to see what someone tries first.",
  "quiet": "I keep coming back to the garden guide. All three volunteers spotted the missing evidence, then picked the only plant we named. Maybe they needed another plausible answer. That bird study gives us a small test. On one page, show two possibilities and ask what they’d need to see to tell them apart.",
  "correction": "Wednesday morning before ten looks like your best chance to try the mic outside. The road crew will be on a break, though the gardeners might still be around. If the courtyard’s quiet enough, I’d record the same thing twice, once with the windscreen and once without.",
  "exhibit": "There’s one thing the group tours haven’t told you. Can someone arriving alone find the play button? The guide showed everyone where it was. I’d tell the curator by three on Thursday that you’d like them to ask a volunteer to try the entrance before Friday’s crowd arrives.",
  "retired": "I’d play a few clips without the pictures next time. Everyone got the first lesson right, but they’d seen the answer before they heard the word. The instructor already has the audio on its own, so it’s an easy way to find out whether people can hear the difference.",
  "transfer": "Before you commission another chapter, I’d try a sign just before the blind turn. Seven of ten walkers left just after the bridge. We’ve been wondering where the story lost them. What if they simply lost the route? An advance sign helped commuters at that station. I’d see whether it helps walkers here too."
};
const card=row=>{
 const {generation:g,selection:s,checks:t}=row;
 return `<article><h3>${labels[row.variant]}</h3><small>${t.wordCount} words · ${(g.seconds+(s?.seconds??0)).toFixed(1)} s</small>
 <p>${escape(g.output.brief)}</p>
 ${repeats(row)?'<b>Mentions the dropped topic</b>':''}
 ${invalid(row)?'<b>Unmatched source reference</b>':''}
 ${t.formatOrSpeechError?'<b>Format or speech check failed</b>':''}
 <details><summary>Written reasoning and checks</summary><pre>${escape(JSON.stringify({items:g.output.items,coverage:g.output.coverage,checks:t,plan:s?.output,modelDigest:row.modelDigest,promptSha256:row.promptSha256},null,2))}</pre></details></article>`;
};
const body=cases.map(c=>{
 const [title,question,aim]=evaluation[c.id];
 return `<section id="${c.id}"><small>${holdout.includes(c)?'Held out':'Initial'} · ${title}</small>
 <h2>${question}</h2>
 <blockquote>${escape(c.planning)}</blockquote>
 ${c.correction?'<blockquote>Later correction · '+escape(c.correction.text)+'</blockquote>':''}
 <details class="evidence"><summary>Original evidence · ${c.sources.length} excerpts and the previous brief</summary>
 <p><strong>Earlier brief</strong> · ${escape(c.earlierBrief)}</p>
 ${c.sources.map(s=>'<p><strong>'+escape(s.reference)+'</strong> · '+escape(s.text)+'</p>').join('')}
 <small>SHA-256 · ${get(c,models[0],'direct').evidenceSha256}</small></details>
 ${models.map((m,i)=>`<details class="model" ${i===0?'open':''}><summary>Qwen 3 · ${m.slice(6).toUpperCase()}</summary><div class="grid">${variants(c,m).map(v=>card(get(c,m,v))).join('')}</div></details>`).join('')}
 <aside><strong>What to listen for</strong> · ${aim}</aside>
 <details class="evidence"><summary>Read an editorial example · written by Codex</summary>
 <p>${escape(examples[c.id])}</p><small>Written separately after the comparison. Never supplied to the two models.</small></details></section>`;
}).join('');
const html=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Olympus · Morning brief listening notes</title>
<style>
*{box-sizing:border-box}body{margin:auto;max-width:1260px;padding:4vw;background:#f7f5ef;color:#172d32;font:16px/1.55 system-ui;overflow-wrap:anywhere}
main{max-width:780px}h1,h2,blockquote{font:normal clamp(28px,3.3vw,48px)/1.13 Georgia;margin:14px 0}
h2{font-size:clamp(26px,2.7vw,38px)}blockquote{font-size:21px;color:#42555c;padding:0 0 0 18px;border-left:2px solid #b69458;line-height:1.4}
h3{font-size:17px;margin:0}small,strong,summary,a{color:#176059;font-weight:600}small{font-size:13px;letter-spacing:.04em}
nav{position:sticky;top:0;background:#f7f5ef;display:flex;overflow:auto;gap:22px;padding:14px 0;border-bottom:1px solid #bac9c6}
a{white-space:nowrap;text-underline-offset:5px}section{padding:34px 0;border-bottom:1px solid #c0cfc9;scroll-margin-top:54px}
summary{cursor:pointer;padding:10px 0}summary:hover,a:hover{color:#964025}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,312px),1fr));gap:14px}
article{padding:22px;background:white;border:1px solid #dce3de;border-radius:10px;min-width:0}
article p{font:19px/1.5 Georgia}article summary,b{font-size:14px}b{display:block;color:#983518}
aside,.evidence[open]{background:#e6eee8;border-radius:8px;padding:16px 20px;margin:12px 0}
pre{font-size:13px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:40vh;overflow:auto}
</style>
<main><small>OLYMPUS &nbsp; / &nbsp; LOCAL REVIEW</small><h1>Which brief would you trust?</h1>
<p>Six fictional mornings. Two local models. Each draft gets the same evidence as its peers. The first three scenarios include a planning variant. Expand a model to read its exact words. The editorial examples are separate suggestions written after the trials.</p>
${dirs.length===3?'<p>The reasoning comparison repeats the shorter instructions on the larger model with a higher output limit to allow deliberation. Watch for the deadline it invents in the language lesson, even with matching source references.</p>':''}
<p><strong>${all.length-all.filter(r=>r.checks.formatOrSpeechError).length} of ${all.length}</strong> passed format and speech checks. <strong>${all.filter(invalid).length}</strong> cited an unmatched tool and reference pair in the written details. <strong>${all.filter(repeats).length} of ${all.filter(r=>['correction','retired'].includes(r.case)).length}</strong> said “courier” or “projector” after the subject was dropped.</p>
<p>We matched the evidence fingerprints and model versions across runs. The checks can flag a missing source. They cannot tell you whether a claim follows from it. Times include any separate planning call and vary with machine load. One sample per condition. No live mail, personal notes, tools or commercial models.</p>
<small>Scenario time · ${clock}</small></main>
<nav>${cases.map(c=>'<a href="#'+c.id+'">'+evaluation[c.id][0]+'</a>').join('')}</nav>
${body}</html>`;
const output=resolve(dirs.at(-1),'review.html');
await writeFile(output,html);
console.log(output,all.length,"drafts,",all.filter(invalid).length,"unmatched,",all.filter(repeats).length,"repeats");
