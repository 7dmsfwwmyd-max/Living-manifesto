// Real Chromium smoke test for the free-only Learning Studio on isolated staging.
// No packages, paid services, production writes or extra AI requests.
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const base=process.env.STAGING_URL,password=process.env.APP_PASSWORD,commit=process.env.EXPECTED_SHA;
assert.ok(base&&password&&commit,'Verified staging URL, password and expected commit required');
assert.ok(new URL(base).hostname.includes('living-manifesto-staging.'),'Only isolated staging is permitted');
const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser'].find(x=>{
 try{execFileSync('which',[x],{stdio:'ignore'});return true}catch{return false}
});
assert.ok(chrome,'Headless Chrome is not installed on the CI runner; do not promote');
const dir=await mkdtemp(join(tmpdir(),'manifesto-browser-'));
let child,ws,serial=0;
const pending=new Map();
const sleep=t=>new Promise(r=>setTimeout(r,t));
try{
 child=spawn(chrome,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check','--remote-allow-origins=*','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
 let port;
 for(let n=0;n<80;n++){try{port=(await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0];if(port)break}catch{}await sleep(200)}
 assert.ok(port,'Chrome did not open the local debugging port');
 const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 const target=tabs.find(x=>x.type==='page');
 assert.ok(target?.webSocketDebuggerUrl,'Chrome tab unavailable');
 ws=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true})});
 ws.addEventListener('message',event=>{
  const m=JSON.parse(String(event.data));
  if(!m.id)return;
  const p=pending.get(m.id);if(!p)return;pending.delete(m.id);
  if(m.error)p.reject(new Error(m.error.message));else p.resolve(m.result);
 });
 function command(method,params={}){
  return new Promise((resolve,reject)=>{
   const id=++serial;pending.set(id,{resolve,reject});
   ws.send(JSON.stringify({id,method,params}));
   setTimeout(()=>{if(pending.delete(id))reject(Error('Chrome command timed out: '+method))},20000).unref();
  });
 }
 async function evaluate(source){
  const result=await command('Runtime.evaluate',{expression:source,returnByValue:true,awaitPromise:true});
  if(result.exceptionDetails)throw Error('Browser expression error: '+result.exceptionDetails.text);
  return result.result?.value;
 }
 async function until(source,label,attempts=70){
  for(let n=0;n<attempts;n++){
   try{if(await evaluate(source))return true}catch{}
   await sleep(300);
  }
  throw Error('Browser did not reach: '+label);
 }
 await command('Page.enable');await command('Runtime.enable');
 await command('Page.navigate',{url:base});
 await until('document.readyState==="complete"&&!!document.getElementById("app")','application DOM');
 await until('!!document.getElementById("login-form")','login form');
 const login='(()=>{const f=document.getElementById("login-form");const i=f?.querySelector("input[type=password]");if(!i)return false;i.value='+JSON.stringify(password)+';i.dispatchEvent(new Event("input",{bubbles:true}));f.requestSubmit();return true})()';
 assert.equal(await evaluate(login),true,'Password form missing');
 await until('typeof state!=="undefined"&&state.signedIn===true','authenticated browser session');
 await until('!!document.querySelector("[data-nav=Library]")','authenticated application shell');
 const tutorialText="Multivariable regression models one outcome using several predictors. Multivariate analysis can model several outcomes together, though some writers use the term more broadly. Suppose a hypothetical study measures height, weight and age for each participant. Predicting weight from height and age is multivariable regression. Jointly modelling weight and blood pressure as outcomes is multivariate regression. A coefficient describes a conditional association given the included predictors, not automatically a causal effect. Correlated predictors can make individual coefficient estimates unstable. Omitted confounders and measurement error can bias interpretation. A model can fit training observations well but perform poorly on new data, so held-out validation matters. The appropriate method depends on the question, measurement scale and assumptions. This is a synthetic educational example, not empirical evidence. A regression coefficient is interpreted relative to the model specification. Suppose, purely hypothetically, the estimated coefficient on height is 0.4 kilograms per centimetre after accounting for age. That means the fitted model associates an extra centimetre of height with 0.4 kilograms more weight among otherwise comparable observations in terms of included age. It does not show that making a person taller would cause that weight change. Age is included as a predictor, but including a variable is not a guarantee that all confounding has been removed. The form of the age relationship may be wrong, relevant variables may be absent, and the observations may be systematically selected.\nCovariance measures joint variation, but its magnitude depends on the units used. Correlation standardises this joint variation using the variables\u2019 standard deviations. A high correlation between two predictors can make it difficult to attribute their shared association with the outcome to either predictor separately. This is the intuition behind multicollinearity. Predictions can remain reasonably stable even while individual coefficients move substantially when observations or predictors change. Therefore a model intended for prediction should be assessed differently from a model intended to explain a particular coefficient.\nPrincipal component analysis, often grouped under multivariate methods, finds combinations of measured variables that account for variation in the dataset. It is an unsupervised dimensionality-reduction method: it does not need a designated outcome to predict. A component with high variance is not automatically the most useful component for a particular forecast. Scaling matters when variables have different units. Standardising variables can prevent a variable measured in large numerical units from dominating solely because of those units, but standardisation itself is a modelling choice.\nRegularisation discourages overly complex or unstable fitted models by penalising their coefficients. Ridge regression uses a squared-coefficient penalty and usually shrinks coefficients without setting them exactly to zero. Lasso uses an absolute-value penalty and can set some coefficients to zero. Neither method turns an association into a causal effect, and the strength of the penalty must be chosen with validation rather than simply minimising training error. If preprocessing or feature selection uses the entire dataset before the validation split, information can leak from validation observations into training and make performance look better than it is.\nFor time-ordered observations, validation should respect the sequence of information available at the time a prediction would have been made. Randomly mixing later observations into training can give an unrealistic impression of a forecasting method\u2019s performance. A useful exercise is to write the outcome, predictors, units, intended use and validation design before fitting anything. Then interpret one coefficient in words, state a specific reason it might be misleading, and compare out-of-sample predictions with a simple baseline. The aim is to choose a method that answers the actual question, rather than choosing the most complex method available.";
 let freshId=await evaluate('(async()=>{const r=await api("sources");for(const row of r.sources.filter(s=>String(s.title||"").startsWith("Staging fuller summary structured "))){const d=await api("sources/"+row.id);if(String(d.source.body||"").startsWith('+JSON.stringify(tutorialText)+'))return row.id}return null})()');
 if(!freshId)freshId=await evaluate('(async()=>{const r=await api("capture",{method:"POST",body:JSON.stringify({title:"Staging fuller summary structured v0.5.18",body:'+JSON.stringify(tutorialText)+'})});return r.id})()');
 // The Today screen must render the deterministic agenda in a logged-in browser.
 await until('!!document.querySelector("[data-brief-refresh]")','Daily Intelligence Briefing on Today');
 await until('briefing.data && !briefing.loading','private briefing initial data',110);
 const briefStatus=await evaluate('(async()=>{const d=await api("briefing");return {version:d.version,limit:d.limits.sources,items:d.items.length,hasSource:!!document.querySelector("[data-brief-refresh]"),text:document.body.innerText.includes("What deserves your attention?")}})()');
 assert.equal(briefStatus.version,'0.5.8');
 assert.equal(briefStatus.limit,100);
 assert.ok(briefStatus.hasSource&&briefStatus.text,'Briefing Today UI is missing');
 await evaluate('document.querySelector("[data-brief-filter=review]").click();true');
 assert.equal(await evaluate('briefing.filter'), 'review');
 await evaluate('document.querySelector("[data-brief-filter=all]").click();true');
 assert.equal(await evaluate('briefing.filter'),'all');

 const incomplete=await evaluate('(async()=>{const r=await api("shortcut-intake",{method:"POST",body:JSON.stringify({url:"https://www.youtube.com/watch?v=lmfixture12"})});await brRefresh(true);return r.source_id})()');
 assert.ok(incomplete,'Incomplete capture fixture was not saved');
 assert.equal(await evaluate('briefing.data.items.some(x=>x.kind==="processing")'),false,'Incomplete capture entered reading agenda');
 assert.equal(await evaluate('briefing.data.attention.some(x=>x.source_id==='+JSON.stringify(incomplete)+'&&x.title.includes("YouTube video")&&!x.has_saved_text)'),true,'Incomplete capture lacks an honest usable label');
 await until('!!document.querySelector("[data-brief-attention]")','separate incomplete captures');
 assert.equal(await evaluate('document.querySelector("[data-brief-attention]").open'),false,'Incomplete captures should start collapsed');
 let sourceId=await evaluate('(async()=>{const r=await api("sources");const sources=r.sources||[];return (sources.find(x=>String(x.title||"").includes("Release validation '+commit.slice(0,12)+'"))||sources.find(x=>String(x.title||"").startsWith("Release validation ")))?.id||null})()');
 if(!sourceId){
  const seed='Browser-only synthetic learning fixture. An evidence claim needs verifiable text; a plausible explanation should be tested against alternative explanations. '.repeat(4);
  sourceId=await evaluate('(async()=>{const d=await api("capture",{method:"POST",body:JSON.stringify({title:"Release validation first browser fixture",body:'+JSON.stringify(seed)+'})});return d.id})()');
 }
 assert.ok(sourceId,'No synthetic source available for authenticated browser tests');
 const nav=await evaluate('(()=>{const n=document.querySelector("[data-nav=Library]");if(n){n.click();return true}return false})()');
 assert.equal(nav,true,'Library navigation link is unavailable');
 await until('!!document.querySelector("[data-source]")','library source cards');
 const opened=await evaluate('(()=>{const n=[...document.querySelectorAll("[data-source]")].find(x=>x.dataset.source==='+JSON.stringify(sourceId)+');if(n){n.click();return true}return false})()');
 assert.equal(opened,true,'Staging source was not rendered as a clickable library card');
 await until('!!document.querySelector("[data-learn-tab=understand]")','article detail navigation');
 await until('!!document.querySelector("[data-source-reader]")','stored source text reader');
 assert.equal(await evaluate('(()=>{const reader=document.querySelector("[data-source-reader]");reader.querySelector("summary").click();return reader.open&&reader.textContent.includes(state.detail.source.body)})()'),true,'Stored original text is not readable');
 assert.equal(await evaluate(`!!document.querySelector('[aria-label="Knowledge and practice"]')`),true,'Learning outcomes panel is absent');
 // Summary depth is available for already-saved articles without invoking AI.
 const storedSummaryCheck=await evaluate('(()=>{const source=state.detail?.source,ideas=state.detail?.ideas||[];const markup=summaryQualityMarkup({source:source||{summary:"Stored analysis",body:"A grounded passage from the source",retrieval:"supplied"},ideas:ideas.length?ideas:[{statement:"Grounded summary",mechanism:"Check assumptions",evidence:"Saved interpretation",counterargument:"Alternative reading",excerpt:"A grounded passage from the source"}]});return {hasPanel:markup.includes("Detailed argument and evidence"),hasMechanism:markup.includes("How the argument works"),hasCaveat:markup.includes("not independent verification"),domRendered:!!document.querySelector("[aria-label=\\"Detailed source summary\\"]")}})()');
 assert.ok(storedSummaryCheck.hasPanel&&storedSummaryCheck.hasMechanism&&storedSummaryCheck.hasCaveat,'Saved-source detailed argument reconstruction is absent');

 assert.equal(await evaluate('(()=>{document.querySelector("[data-learn-tab=understand]").click();return true})()'),true);
 await until('!!document.getElementById("lm-studio-review")','Learning Studio in Understand');
 await until('!!document.querySelector("[data-evidence-record]")','Evidence ledger in saved source');
 const auditResult=await evaluate('(async()=>{const r=await api("sources/'+sourceId+'/evidence",{method:"POST",body:"{}"});return {recorded:r.recorded,hash:r.audit.source.source_hash,claims:r.audit.counts.claims,verifiedClaims:r.audit.claims.filter(c=>c.claim_verified).length}})()');
 assert.ok(auditResult.recorded&&auditResult.hash.length===64&&auditResult.verifiedClaims===0,'Grounded evidence ledger failed in real authenticated browser');


 assert.equal(await evaluate('(()=>{const n=document.querySelector("[data-studio-reveal]");n?.click();return !!document.body.innerText.includes("Verbatim saved-text excerpt")})()'),true,'Reference reveal did not work');
 const answer='The article argues that evidence should be checked before reaching a conclusion, and alternative explanations should be considered. Tested on '+commit.slice(0,12);
 const submit='(()=>{const i=document.getElementById("lm-studio-answer");i.value='+JSON.stringify(answer)+';document.getElementById("lm-studio-confidence").value="low";document.getElementById("lm-studio-review").requestSubmit();return true})()';
 await evaluate(submit);
 await until('studioLoad().reviews['+JSON.stringify(sourceId)+']?.some(x=>x.answer==='+JSON.stringify(answer)+')','saved recall review');
 const reviewed=await evaluate('studioLoad().reviews['+JSON.stringify(sourceId)+'].find(x=>x.answer==='+JSON.stringify(answer)+')');
 assert.equal(reviewed.confidence,'low');
 assert.ok(Date.parse(reviewed.next_review)>Date.now(),'Review schedule not set');
 assert.equal(await evaluate('(()=>{document.getElementById("lm-studio-path-name").value="Research foundations";document.getElementById("lm-studio-path").requestSubmit();return studioLoad().paths.some(x=>x.name==="Research foundations")})()'),true,'Reading path was not saved');
 await evaluate('document.querySelector("[data-studio-catalog]").click();true');
 await until('!!document.getElementById("lm-studio-link")','source linking selector');
 const didLink=await evaluate('(()=>{const f=document.getElementById("lm-studio-link");if(!f)return false;const options=document.querySelectorAll("#lm-studio-target option");if(!options.length)return false;document.getElementById("lm-studio-kind").value="challenges";document.getElementById("lm-studio-reason").value="This provides a competing explanation that must be tested against the first source.";f.requestSubmit();return studioLoad().links.some(x=>x.from==='+JSON.stringify(sourceId)+'&&x.kind==="challenges")})()');
 assert.equal(didLink,true,'Explicit source connection was not saved');
 const preview=await evaluate('studioOverview()');
 assert.ok(preview.includes('Research foundations')&&preview.includes('Knowledge connections'),'Explore learning overview incomplete');
 // The imported JSON is retained locally; it does not touch production D1.
 assert.equal(await evaluate('(()=>{const old=localStorage.getItem("lm-learning-studio-v1");localStorage.removeItem("lm-learning-studio-v1");studioImport(old);return studioLoad().reviews['+JSON.stringify(sourceId)+']?.some(x=>x.answer==='+JSON.stringify(answer)+')})()'),true,'JSON backup restore failed');

 // Cloud D1 must preserve study records across a second browser storage context.
 await evaluate('studioSyncNow()');
 // The page may already be sending a debounced write. Wait for a completed
 // revision rather than reading D1 before the in-flight write has committed.
 await until('(async()=>{const server=await api("studio-state");return server.state.reviews['+JSON.stringify(sourceId)+']?.some(x=>x.answer==='+JSON.stringify(answer)+')&&server.state.paths.length>0&&server.state.links.length>0})()','D1 cloud sync including all study data',100);
 const synced=await evaluate('(async()=>{const server=await api("studio-state");const graph=await api("knowledge-graph");return {revision:server.revision,hasReview:server.state.reviews['+JSON.stringify(sourceId)+']?.some(x=>x.answer==='+JSON.stringify(answer)+'),paths:server.state.paths.length,links:server.state.links.length,graphSources:graph.sources.length,graphManual:graph.manual_links.length,localStatus:learningCloud.status,localError:learningCloud.error}})()');
 assert.ok(synced.revision>=1&&synced.hasReview&&synced.paths>0&&synced.links>0,'Study records were not persisted to private D1: '+JSON.stringify(synced));
 assert.ok(synced.graphSources>0&&synced.graphManual>0,'Knowledge graph did not include saved sources and user links');
 // Emulate another device without the previous localStorage snapshot; the
 // authoritative state must restore it after a fresh authenticated API fetch.
 assert.equal(await evaluate('localStorage.removeItem("lm-learning-studio-v1");true'),true);
 await evaluate('studioSyncNow()');
 await until('studioLoad().reviews['+JSON.stringify(sourceId)+']?.some(x=>x.answer==='+JSON.stringify(answer)+')','fresh-device D1 restoration',80);
 assert.equal(await evaluate('studioLoad().reviews['+JSON.stringify(sourceId)+']?.some(x=>x.answer==='+JSON.stringify(answer)+')'),true,'Cloud state not restored in a fresh device context');
 const exploreNav=await evaluate('(()=>{const n=document.querySelector("[data-nav=Explore]");if(!n)return false;n.click();return true})()');
 assert.equal(exploreNav,true,'Explore navigation was not available');
 assert.equal(await evaluate('!!document.querySelector("[data-kt-new]") && !document.querySelector("#topic-form") && !document.querySelector("[data-ev-new]")'),true,'Explore should start with topics only');
 await evaluate('document.querySelector("[data-explore-view=tools]").click();document.getElementById("explore-tool").value="connections";document.getElementById("explore-tool").dispatchEvent(new Event("change",{bubbles:true}));true');
 await until('document.body.innerText.includes("Your knowledge graph")&&!!document.querySelector("[data-studio-cloud-sync]")','rendered knowledge graph viewer');

 await evaluate('document.getElementById("explore-tool").value="concepts";document.getElementById("explore-tool").dispatchEvent(new Event("change",{bubbles:true}));true');
 // Create an authored evergreen note in the real UI, cite exact saved text, and
 // verify the D1 record and portable export are available after fresh login.
 await until('evergreen.loaded && !evergreen.busy && !!document.querySelector("[data-ev-new]")','Evergreen index ready in Explore');
 await evaluate('document.querySelector("[data-ev-new]").click();true');
 await until('!!document.getElementById("ev-editor")','Evergreen concept editor');
 const conceptName='Evidence foundations '+commit.slice(0,8);
 assert.equal(await evaluate('(()=>{document.getElementById("ev-title").value='+JSON.stringify(conceptName)+';document.getElementById("ev-thesis").value="Evidence should alter beliefs only when it is reliable and relevant.";document.getElementById("ev-content").value="We need to distinguish observations from competing explanations, examine uncertainty, and revisit assumptions after new data arrives.";document.getElementById("ev-editor").requestSubmit();return true})()'),true);
 const afterSubmit=await evaluate('(()=>{const f=document.getElementById("ev-editor");return {formPresent:!!f,formValid:f?.checkValidity(),title:f?.querySelector("[name=title]")?.value,flash:document.getElementById("flash")?.textContent,busy:evergreen.busy,loaded:evergreen.loaded,activeTitle:evergreen.active?.title,activeId:evergreen.active?.id,error:evergreen.error}})()');
 console.log('Evergreen browser submission diagnostics',JSON.stringify(afterSubmit));
 try{
  await until('!!evergreen.active?.id&&evergreen.active.title.includes("Evidence foundations")','UI saved an evergreen concept');
 }catch(error){
  const debug=await evaluate('({busy:evergreen.busy,loaded:evergreen.loaded,active:evergreen.active,error:evergreen.error,flash:document.getElementById("flash")?.textContent,form:!!document.getElementById("ev-editor")})');
  throw Error('Evergreen creation did not finish. State: '+JSON.stringify(debug)+'; original: '+error.message);
 }
 const conceptId=await evaluate('evergreen.active.id');
 await evaluate('document.querySelector("[data-ev-refs]").click();true');
 await until('!!document.getElementById("ev-ref")','source provenance form');
 const sourceText=await evaluate('(async()=>{const d=await api("sources/'+sourceId+'");return d.source.body.slice(0,90)})()');
 assert.ok(sourceText.length>=40,'Staging source text missing');
 assert.equal(await evaluate('(()=>{const f=document.getElementById("ev-ref");f.querySelector("[name=source_id]").value='+JSON.stringify(sourceId)+';f.querySelector("[name=relation]").value="supports";f.querySelector("[name=quote]").value='+JSON.stringify(sourceText)+';f.querySelector("[name=comment]").value="Grounded in exactly the text stored for this source.";f.requestSubmit();return true})()'),true);
 await until('evergreen.active?.source_refs?.length===1','authentic cited source saved');
 const evergreenCheck=await evaluate('(async()=>{const x=await api("evergreen/'+conceptId+'");const r=await fetch("/api/evergreen/export?format=markdown");const md=await r.text();const h=await api("evergreen/'+conceptId+'/history");return {revision:x.note.revision,refs:x.note.source_refs.length,quote:x.note.source_refs[0].quote,download:r.status,md:md.includes("Evidence foundations"),history:h.history.length}})()');
 assert.ok(evergreenCheck.revision>=2&&evergreenCheck.refs===1&&evergreenCheck.quote===sourceText&&evergreenCheck.download===200&&evergreenCheck.md&&evergreenCheck.history>=1,'Evergreen source provenance, revision history or export failed');
 await evaluate('document.querySelector("[data-explore-view=topics]").click();true');
 // Topic workspaces: create through the UI, retain a draft across rerenders,
 // attach an existing synthetic source and read earlier authored views.
 await until('knowledge.loaded && !knowledge.loading && !knowledge.busy','Topic index ready');
 const topicName='Staging evidence '+commit.slice(0,12);
 const existingTopic=await evaluate('knowledge.items.find(x=>x.title==='+JSON.stringify(topicName)+')?.id||null');
 if(existingTopic){await evaluate('ktOpen('+JSON.stringify(existingTopic)+')')}
 else{
  await evaluate('document.querySelector("[data-kt-new]").click();true');
  await until('!!document.getElementById("kt-editor")','Topic editor');
  await evaluate('(()=>{document.getElementById("kt-title").value='+JSON.stringify(topicName)+';document.getElementById("kt-keywords").value="evidence, assumptions";document.getElementById("kt-current_view").value="Independent evidence should determine the strength of my confidence.";document.getElementById("kt-confidence").value="moderate";document.getElementById("kt-would_change").value="A well-designed replication that contradicts the proposed mechanism.";document.getElementById("kt-open_questions").value="How independent are these observations?";document.getElementById("kt-change_reason").value="Starting an explicit record of how evidence changes my judgment.";document.getElementById("kt-current_view").dispatchEvent(new Event("input",{bubbles:true}));render();return true})()');
  assert.equal(await evaluate('document.getElementById("kt-current_view").value'),'Independent evidence should determine the strength of my confidence.','Unsaved topic draft was lost on rerender');
  await evaluate('document.getElementById("kt-editor").requestSubmit();true');
  await until('!!knowledge.active?.id && knowledge.active.title==='+JSON.stringify(topicName)+' && !knowledge.busy','Topic saved in D1');
 }
 const topicId=await evaluate('knowledge.active.id');
 if(!await evaluate('knowledge.active.source_refs.some(x=>x.source_id==='+JSON.stringify(sourceId)+')')){
  await evaluate('(()=>{document.querySelector(".topic-attachment").open=true;const f=document.getElementById("kt-attach");f.querySelector("[name=source_id]").value='+JSON.stringify(sourceId)+';f.querySelector("[name=relation]").value="challenges";f.querySelector("[name=rationale]").value="This source tests the assumptions behind my view.";f.requestSubmit();return true})()');
  await until('knowledge.active.source_refs.some(x=>x.source_id==='+JSON.stringify(sourceId)+') && !knowledge.busy','Source attached to topic');
 }
 const previousView=await evaluate('knowledge.active.current_view');
 await evaluate('document.querySelector("[data-kt-edit]").click();true');
 await until('!!document.getElementById("kt-editor")','Thinking review editor');
 const revisedView='I now distinguish independent evidence from repetitions of the same assumption.';
 await evaluate('(()=>{document.getElementById("kt-current_view").value='+JSON.stringify(revisedView)+';document.getElementById("kt-confidence").value="low";document.getElementById("kt-change_reason").value="The attached source changed my interpretation of independence.";document.getElementById("kt-editor").requestSubmit();return true})()');
 await until('knowledge.active.current_view==='+JSON.stringify(revisedView)+' && !knowledge.busy','Revised view saved');
 await evaluate('document.querySelector("[data-kt-history]").click();true');
 await until('Array.isArray(knowledge.history) && !knowledge.busy','Previous views loaded');
 assert.ok(await evaluate('knowledge.history.some(h=>h.topic.current_view==='+JSON.stringify(previousView)+')'),'Prior view missing from history');
 const topicCheck=await evaluate('(async()=>{const p=await api("knowledge-topics/'+topicId+'");const b=await api("export");return {view:p.topic.current_view,confidence:p.topic.confidence,source:p.sources.some(s=>s.source_id==='+JSON.stringify(sourceId)+'&&!s.quality.complete_verified),exported:b.knowledge_topics.some(t=>t.id==='+JSON.stringify(topicId)+'),history:b.knowledge_topic_history.some(t=>t.topic_id==='+JSON.stringify(topicId)+')}})()');
 assert.equal(topicCheck.view,revisedView);assert.equal(topicCheck.confidence,'low');assert.ok(topicCheck.source&&topicCheck.exported&&topicCheck.history,'Topic coverage or backup missing');
 await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await evaluate('knowledge.history=null;render();document.querySelector(".explore-workspace").scrollIntoView();true');
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true,'Explore topic overflows mobile viewport');
 await evaluate('document.querySelector("[data-explore-discover]").click();true');
 assert.equal(await evaluate('document.getElementById("topic-query").value'),topicName,'Topic must carry into resource discovery');
 assert.equal(await evaluate('!!document.querySelector("[data-kt-edit]")'),false,'Only one workspace should be visible');
 await evaluate('document.getElementById("topic-query").value="Independent evidence";document.getElementById("topic-query").dispatchEvent(new Event("input",{bubbles:true}));document.querySelector("[data-explore-view=topics]").click();document.querySelector("[data-explore-view=discover]").click();true');
 assert.equal(await evaluate('document.getElementById("topic-query").value'),'Independent evidence','Search draft lost switching views');
 await evaluate('document.querySelector("[data-explore-view=topics]").click();document.querySelector("[data-explore-topics]").click();true');
 assert.equal(await evaluate('!!document.querySelector("[data-kt-new]")&&!document.querySelector("#kt-attach")'),true,'Return to topic index');
 const topicScreenshot=await command('Page.captureScreenshot',{format:'png'});
 await writeFile('staging-topics.png',Buffer.from(topicScreenshot.data,'base64'));
 console.log('PASS real topic UI: draft retention, source classification, revised confidence, readable history and private export; no AI calls.');
 await command('Page.reload',{ignoreCache:true});
 await until('document.readyState==="complete"&&typeof studioLoad==="function"','reloaded application');
 assert.equal(await evaluate('studioLoad().reviews['+JSON.stringify(sourceId)+']?.some(x=>x.answer==='+JSON.stringify(answer)+')'),true,'Recall was lost across browser reload');
 await evaluate('ktOpen('+JSON.stringify(topicId)+')');
 assert.equal(await evaluate('knowledge.active.current_view'),revisedView,'Topic view lost after reload');
 await evaluate('document.querySelector("[data-nav=Models]").click();true');
 await until('Array.isArray(mmUI.models)&&!mmUI.loading','mental-model library');
 assert.ok(await evaluate('mmUI.models.some(x=>x.id==="model-base-rates")'),'Starter models missing');
 await evaluate('mmOpen("model-inversion")');
 assert.ok(await evaluate('document.body.innerText.includes("Where it can mislead")'),'Model boundaries missing');
 await evaluate('document.querySelector("[data-mm-back]").click();document.querySelector("[data-mm-new]").click();true');
 await until('!!document.getElementById("mm-editor")','custom model editor');
 const modelName='Browser validation model '+commit.slice(0,12);
 const modelNote='Applied this model to a synthetic decision and compared observations with interpretations.';
 await evaluate('(()=>{for(const [key,value] of Object.entries('+JSON.stringify({name:modelName,definition:'A synthetic model for checking assumptions against observed evidence.',notes:modelNote})+')){const input=document.getElementById("mm-"+key);input.value=value;input.dispatchEvent(new Event("input",{bubbles:true}))}const check=[...document.querySelectorAll("[data-mm-source]")].find(x=>x.dataset.mmSource==='+JSON.stringify(sourceId)+');if(!check)throw Error("Source checkbox absent");check.checked=true;check.dispatchEvent(new Event("change",{bubbles:true}));const stage=document.getElementById("mm-stage");stage.value="practising";stage.dispatchEvent(new Event("change",{bubbles:true}));document.getElementById("mm-editor").requestSubmit();return true})()');
 await until('mmUI.page?.model.name==='+JSON.stringify(modelName)+'&&!mmUI.busy&&!mmUI.editing','model saved');
 const modelId=await evaluate('mmUI.page.model.id');
 assert.equal(await evaluate('mmUI.page.sources.some(x=>x.id==='+JSON.stringify(sourceId)+')'),true,'Article link missing');
 await evaluate('document.querySelector("[data-mm-edit]").click();true');
 const revisedNote='Revised application: an independent check contradicted my initial interpretation.';
 await evaluate('(()=>{const input=document.getElementById("mm-notes");input.value='+JSON.stringify(revisedNote)+';input.dispatchEvent(new Event("input",{bubbles:true}));document.getElementById("mm-editor").requestSubmit();return true})()');
 await until('mmUI.page?.model.notes==='+JSON.stringify(revisedNote)+'&&!mmUI.busy','model revision saved');
 await evaluate('document.querySelector("[data-mm-history]").click();true');
 await until('Array.isArray(mmUI.history)','model history');
 assert.equal(await evaluate('mmUI.history.some(x=>x.model.notes==='+JSON.stringify(modelNote)+')'),true,'Original reflection missing');
 assert.equal(await evaluate('(async()=>{const b=await api("export");return b.mental_models.some(x=>x.id==='+JSON.stringify(modelId)+'&&x.notes==='+JSON.stringify(revisedNote)+')&&b.mental_model_history.some(x=>x.model_id==='+JSON.stringify(modelId)+')})()'),true,'Model backup missing');
 assert.ok(await evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),'Models overflow mobile viewport');
 const modelScreenshot=await command('Page.captureScreenshot',{format:'png'});await writeFile('staging-models.png',Buffer.from(modelScreenshot.data,'base64'));
 await command('Page.reload',{ignoreCache:true});
 await until('typeof state!=="undefined"&&state.signedIn===true&&!!document.querySelector("[data-nav=Models]")','model reload signed in');
 await evaluate('document.querySelector("[data-nav=Models]").click();mmOpen('+JSON.stringify(modelId)+')');
 assert.equal(await evaluate('mmUI.page.model.notes'),revisedNote,'Model notes lost on reload');
 await evaluate('document.querySelector("[data-mm-back]").click();true');
 await until('Array.isArray(mmUI.models)&&!mmUI.loading','model list after reload');
 await evaluate('(()=>{const f=document.getElementById("mm-search");f.elements.query.value='+JSON.stringify(modelName)+';f.requestSubmit();return true})()');
 assert.equal(await evaluate('document.querySelectorAll("[data-mm-open]").length'),1,'Model search did not narrow results');
 // Use the existing synthetic fixture; restore it even if an assertion fails.
 await evaluate('visit('+JSON.stringify(sourceId)+')');
 await until('!!document.querySelector("[data-trash-remove]")','source management');
 try{
  await evaluate('document.querySelector("[data-trash-remove]").click();true');
  await until('!trashUI.busy&&!state.sources.some(x=>x.id==='+JSON.stringify(sourceId)+')','source moved to trash');
  await evaluate('document.querySelector("[data-trash-open]").click();true');
  await until('trashUI.open&&!trashUI.busy&&trashUI.sources.some(x=>x.id==='+JSON.stringify(sourceId)+')','trash list');
  assert.ok(await evaluate('document.documentElement.scrollWidth<=window.innerWidth+1'),'Trash overflows mobile viewport');
  await evaluate('[...document.querySelectorAll("[data-trash-restore]")].find(x=>x.dataset.trashRestore==='+JSON.stringify(sourceId)+').click();true');
  await until('!trashUI.busy&&state.sources.some(x=>x.id==='+JSON.stringify(sourceId)+')','source restored');
 }finally{await evaluate('(async()=>{await api("sources/'+sourceId+'/restore",{method:"POST",body:"{}"});return true})()')}
 console.log('PASS mobile source trash: remove, active-list exclusion, trash listing, restore and viewport fit.');
 console.log('PASS real mobile mental-model UI: starters, custom model, linked article, practice stage, personal reflection, revision history, export, search, reload persistence and viewport fit. No AI requests.');
 console.log('PASS authenticated Chromium: login, recall and reviews, learning paths, manual links, D1 cloud sync, fresh-device restore, provenance graph, backup and reload persistence. No additional AI requests; evergreen notes, verified quotations and exports passed.');

 // Reading layout: real rendered CSS, mobile/desktop overflow and disclosures.
 await evaluate('document.querySelector("[data-nav=Today]").click();true');
 await until('!!document.querySelector(".reading-home")','focused Today layout');
 assert.equal(await evaluate('document.querySelectorAll(".briefing-entry").length<=3'),true,'Today must start with at most three suggestions');
 assert.equal(await evaluate('document.body.innerText.includes("These are workflow counts, not a measure of understanding.")'),false,'Duplicate dashboard still visible');
 const todayShot=await command('Page.captureScreenshot',{format:'png'});await writeFile('staging-reading-today.png',Buffer.from(todayShot.data,'base64'));
 await evaluate('visit('+JSON.stringify(sourceId)+')');
 await until('!!document.querySelector(".raw-analysis")','collapsed original idea records');
 assert.equal(await evaluate('document.querySelector(".raw-analysis").open'),false,'Secondary idea records should start collapsed');
 const metrics=await evaluate('(()=>{const p=document.querySelector("article p")||document.querySelector(".card p");const s=getComputedStyle(p);return {font:parseFloat(s.fontSize),line:parseFloat(s.lineHeight),gap:parseFloat(s.marginBottom),overflow:document.documentElement.scrollWidth>innerWidth+1}})()');
 assert.ok(metrics.line/metrics.font>=1.65,'Paragraph line spacing too tight');
 assert.ok(metrics.gap>=12,'Paragraphs need visible separation');
 assert.equal(metrics.overflow,false,'Article overflows mobile viewport');
 await evaluate('document.querySelector(".raw-analysis summary").click();true');
 assert.equal(await evaluate('document.querySelector(".raw-analysis").open'),true,'Original records cannot be expanded');
 await evaluate('document.querySelector(".raw-analysis summary").click();true');
 const articleShot=await command('Page.captureScreenshot',{format:'png'});await writeFile('staging-reading-article.png',Buffer.from(articleShot.data,'base64'));
 await command('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true,'Desktop article overflows');
 console.log('PASS reading layout: three initial suggestions, no duplicate dashboard, collapsed accessible records, paragraph spacing, mobile and desktop fit.',JSON.stringify(metrics));


 // New reading guide: real free model, synthetic statistical source only.

 const tutorialId=await evaluate('(async()=>{const r=await api("analyse-file",{method:"POST",body:JSON.stringify({title:"Staging structured statistical guide",body:'+JSON.stringify(tutorialText)+',analysis:{summary:"A synthetic distinction between multiple predictors and multiple outcomes.",question:"What would support a causal interpretation?",disciplines:["Statistics"],ideas:[{statement:"Multivariable regression uses several predictors for one outcome.",mechanism:"Separate predictors estimate conditional associations.",evidence:"A synthetic definition and example.",counterargument:"Conditional association is not causation.",excerpt:"Multivariable regression models one outcome using several predictors.",tags:["Statistics"]}],proposed_principles:[],connections:[]}})});return r.id})()');
 await evaluate('visit('+JSON.stringify(tutorialId)+')');
 await until('!!document.querySelector("[data-rg-guide]") && !document.querySelector("[data-rg-guide]").disabled || !!document.querySelector(".guide-answer")','reading guide ready');
 await evaluate('document.querySelector("[data-rg-guide]")?.click();true');
 await until('!rgState('+JSON.stringify(tutorialId)+').busy','generated reading guide',240);
 assert.equal(await evaluate('rgState('+JSON.stringify(tutorialId)+').error'),'');
 const generated=await evaluate('rgState('+JSON.stringify(tutorialId)+').items.find(x=>x.mode==="guide").content');
 assert.ok(generated.explanation.split(/\s+/).length>=200&&generated.terms.length>=3&&generated.next_questions.length>=3,'Guide lacks explanations, terms or follow-up questions');
 console.log('READING_GUIDE_QUALITY_SAMPLE',JSON.stringify(generated));
 await evaluate('document.querySelector("[data-rg-topic]").click();true');
 assert.ok(await evaluate('document.getElementById("rg-topic").value.length>1'),'Term did not populate exploration form');
 await evaluate('document.getElementById("rg-topic").value="Multivariable versus multivariate regression";document.getElementById("rg-topic").dispatchEvent(new Event("input",{bubbles:true}));document.getElementById("rg-mode").value="compare";document.getElementById("rg-mode").dispatchEvent(new Event("change",{bubbles:true}));render();true');
 assert.equal(await evaluate('document.getElementById("rg-mode").value'),'compare');
 await evaluate('document.getElementById("reading-question").requestSubmit();true');
 await until('!rgState('+JSON.stringify(tutorialId)+').busy','focused saved explanation',240);
 assert.equal(await evaluate('rgState('+JSON.stringify(tutorialId)+').error'),'');
 assert.ok(await evaluate('rgState('+JSON.stringify(tutorialId)+').items.some(x=>x.mode==="compare")'),'Focused explanation not saved');
 const savedCount=await evaluate('rgState('+JSON.stringify(tutorialId)+').items.length');
 console.log('READING_FOCUS_QUALITY_SAMPLE',JSON.stringify(await evaluate('rgState('+JSON.stringify(tutorialId)+').items.find(x=>x.mode==="compare").content')));
 await evaluate('document.querySelector("[data-rg-refresh]").click();true');
 await until('!rgState('+JSON.stringify(tutorialId)+').loading','saved explanations reloaded');
 assert.equal(await evaluate('rgState('+JSON.stringify(tutorialId)+').items.length'),savedCount);
 await command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),true,'Guide overflows mobile');
 await evaluate('document.querySelector(".reading-guide").scrollIntoView();true');
 const guideShot=await command('Page.captureScreenshot',{format:'png'});await writeFile('staging-reading-guide.png',Buffer.from(guideShot.data,'base64'));
 try{await until('(async()=>{const r=await api("sources/'+freshId+'");return r.source.status==="ready" || (r.source.status==="failed" && (r.source.attempts>=3 || /free AI allowance|capacity|quota/i.test(r.source.error||"")))})()','fuller automatic summary completion',600)}finally{console.log('AUTOMATIC_SUMMARY_STATUS',JSON.stringify(await evaluate('(async()=>{const r=await api("sources/'+freshId+'");return {status:r.source.status,error:r.source.error,attempts:r.source.attempts}})()')))}
 assert.equal(await evaluate('(async()=>{const r=await api("sources/'+freshId+'");return r.source.status})()'),'ready','Automatic summary did not complete; no promotion');
 const freshSummary=await evaluate('(async()=>{const r=await api("sources/'+freshId+'");return r.source.summary})()');
 console.log('AUTOMATIC_SUMMARY_QUALITY_SAMPLE',freshSummary);
 assert.ok(freshSummary.split(/\s+/).length>=150,'Automatic summary remains too brief');
 console.log('PASS on-demand reading guide: real generated content, concept selection, focused explanation, saved reopen, draft retention and mobile fit.');

}finally{
 try{ws?.close()}catch{}
 for(const p of pending.values())p.reject(new Error('Browser session closed'));
 if(child&&!child.killed)child.kill('SIGKILL');
 await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
