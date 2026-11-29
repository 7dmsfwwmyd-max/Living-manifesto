const readingUI={sources:{}};
function rgState(id){return readingUI.sources[id]||(readingUI.sources[id]={loaded:false,loading:false,busy:false,items:[],selected:null,topic:'',mode:'plain',error:''})}
async function rgLoad(id){const u=rgState(id);u.loading=true;try{const r=await api('sources/'+id+'/reading-guides');u.items=r.guides;u.loaded=true;u.error=''}catch(e){u.error=e.message}finally{u.loading=false;render()}}
const rgLabels={plain:'Plain English',example:'Worked example',technical:'Mathematics & mechanics',pitfalls:'Assumptions & pitfalls',application:'Practical application',compare:'Compare concepts',question:'My question'};
function rgParagraphs(text){return String(text||'').split(/\n\s*\n/).filter(Boolean).map(p=>'<p style="white-space:pre-wrap">'+esc(p)+'</p>').join('')}
function readingGuideMarkup(s){
 const u=rgState(s.id);if(state.signedIn&&!u.loaded&&!u.loading&&!u.error)rgLoad(s.id);
 const guide=u.items.find(x=>x.mode==='guide'),selected=u.items.find(x=>x.id===u.selected)||guide;
 let h='<article class="card reading-guide" aria-label="Reading guide"><div class="section-label">Read · understand · apply</div><h2>A deeper understanding</h2><p>Follow the argument, unpack unfamiliar terms and work through examples at your own pace.</p>';
 if(u.error)h+='<p role="alert">'+esc(u.error)+'</p>';
 if(u.loading)h+='<p role="status">Loading saved explanations…</p>';
 if(u.busy)h+='<p role="status">Preparing your explanation. You can keep reading while it is saved…</p>';
 h+='<div class="actions">'+(!guide?'<button class="btn primary" data-rg-guide="1" '+(u.busy||u.loading||!u.loaded||String(s.body||'').length<100?'disabled':'')+'>Create detailed reading guide</button>':'<button class="btn" data-rg-open="'+esc(guide.id)+'">Full reading guide</button>')+'<button class="btn small" data-rg-refresh="1" '+(u.loading||u.busy?'disabled':'')+'>Reload saved explanations</button></div>';
 if(String(s.body||'').length<100)h+='<p>More source text is needed. Add the article text to explain it reliably.</p>';
 if(selected){const d=selected.content;h+='<section class="guide-answer"><div class="section-label">'+esc(selected.mode==='guide'?'Detailed reading guide':rgLabels[selected.mode]||selected.mode)+'</div><h3>'+esc(d.title)+'</h3><p class="small muted">AI-generated learning aid · '+esc(d.coverage)+' Background and examples may go beyond the author’s text.</p>'+rgParagraphs(d.explanation)+'<details><summary>Worked example</summary>'+rgParagraphs(d.example)+'</details><details><summary>Limitations and pitfalls</summary>'+rgParagraphs(d.cautions)+'</details>';
 if(d.terms?.length)h+='<h4>Unpack the terminology</h4><p class="small muted">Choose a term, then select how you want it explained below.</p><div class="guide-terms">'+d.terms.map(t=>'<div><button class="btn small" data-rg-topic="'+esc(t.term)+'">'+esc(t.term)+'</button><p class="small">'+esc(t.definition)+'</p></div>').join('')+'</div>';
 if(d.next_questions?.length)h+='<details><summary>Questions to explore next</summary><div class="stack">'+d.next_questions.map(q=>'<button class="btn" data-rg-question="'+esc(q)+'">'+esc(q)+'</button>').join('')+'</div></details>';
 h+='</section>'}
 h+='<form id="reading-question"><h3>Explore a concept or question</h3><label for="rg-topic">Term, concept or question</label><textarea class="input" id="rg-topic" name="topic" rows="2" minlength="2" maxlength="240" required placeholder="e.g. What does controlling for another variable mean?">'+esc(u.topic)+'</textarea><label for="rg-mode">How would you like to explore it?</label><select class="input" id="rg-mode" name="mode">'+Object.entries(rgLabels).map(([k,v])=>'<option value="'+k+'"'+(u.mode===k?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select><button class="btn primary" '+(u.busy||u.loading||!u.loaded||String(s.body||'').length<100?'disabled':'')+'>Explain in this article’s context</button></form><p class="small muted">Generated only when you ask. Up to eight generation attempts per day across your library; saved explanations reopen without another AI request. Uses the existing free service, with no paid fallback.</p>';
 const focused=u.items.filter(x=>x.mode!=='guide');if(focused.length)h+='<details><summary>Saved explanations ('+focused.length+')</summary><div class="stack">'+focused.map(x=>'<button class="btn" data-rg-open="'+esc(x.id)+'">'+esc(x.topic)+' · '+esc(rgLabels[x.mode]||x.mode)+'</button>').join('')+'</div></details>';
 return h+'</article>';
}
async function rgGenerate(id,mode,topic){const u=rgState(id);if(u.busy||u.loading||!u.loaded)return;u.busy=true;u.error='';render();try{const r=await api('sources/'+id+'/reading-guides',{method:'POST',body:JSON.stringify({mode,topic})});u.items=[r.guide,...u.items.filter(x=>x.id!==r.guide.id)];u.selected=r.guide.id;u.loaded=true}catch(e){u.error=e.message}finally{u.busy=false;render()}}
document.addEventListener('input',e=>{if(e.target.id==='rg-topic'&&state.detail?.source)rgState(state.detail.source.id).topic=e.target.value});
document.addEventListener('change',e=>{if(e.target.id==='rg-mode'&&state.detail?.source)rgState(state.detail.source.id).mode=e.target.value});
document.addEventListener('submit',e=>{if(e.target.id!=='reading-question')return;e.preventDefault();const id=state.detail?.source?.id;if(!id)return;const f=new FormData(e.target),u=rgState(id);u.topic=String(f.get('topic')||'');u.mode=String(f.get('mode')||'plain');rgGenerate(id,u.mode,u.topic)});
document.addEventListener('click',e=>{
 const n=e.target.closest?.('[data-rg-guide],[data-rg-open],[data-rg-topic],[data-rg-question],[data-rg-refresh]');if(!n||!state.detail?.source)return;const id=state.detail.source.id,u=rgState(id);
 if(n.dataset.rgGuide){rgGenerate(id,'guide','');return}if(n.dataset.rgRefresh){rgLoad(id);return}
 if(n.dataset.rgOpen)u.selected=n.dataset.rgOpen;
 if(n.dataset.rgTopic){u.topic=n.dataset.rgTopic;u.mode='plain'}
 if(n.dataset.rgQuestion){u.topic=n.dataset.rgQuestion;u.mode='question'}
 render();if(n.dataset.rgTopic||n.dataset.rgQuestion)document.getElementById('rg-topic')?.focus();
});
const rgOldUnderstand=understand;
understand=function(s){const relevant=terms.some(t=>t.re.test([s.title,s.summary,s.body].join(' ')));return readingGuideMarkup(s)+(relevant?'<details><summary>Quick reference explanations</summary>'+rgOldUnderstand(s)+'</details>':'')};
const rgOldDetail=detail;
detail=function(){let h=rgOldDetail();const s=state.detail?.source;if(!s||s.trashed_at||learn.tab==='understand')return h;const marker='<div class="two">';return h.includes(marker)?h.replace(marker,readingGuideMarkup(s)+marker):h};
