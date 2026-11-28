import {readFile,writeFile} from 'node:fs/promises';
let w=await readFile('dist/_worker.js','utf8'),a=await readFile('dist/app.js','utf8');
function rep(s,n,v){if(!s.includes(n))throw Error('Reading guide anchor missing: '+n.slice(0,90));return s.replace(n,()=>v)}
w=rep(w,'async function handle(req,env,ctx)',await readFile('features/reading-guide-worker.js','utf8')+'\nasync function handle(req,env,ctx)');
w=rep(w,' let researchMatch='," const rgMatch=path.match(/^\\/api\\/sources\\/([a-f0-9-]+)\\/reading-guides$/i);if(rgMatch)return readingGuide(req,env,rgMatch[1]);\n let researchMatch=");
w=rep(w,'const out={mental_models:',"const hasGuides=await rgTable(env);const out={reading_guides:hasGuides?await rows(env.DB.prepare(\"SELECT * FROM reading_guides WHERE status='ready'\")):[],mental_models:");
w=rep(w,'in a 100-140 word summary.','in a 220-300 word summary in 3–4 readable paragraphs. Define crucial terminology on first use and explain the mechanism with a source-supported example when available. For very short sources use proportionately shorter summaries rather than inventing detail.');
w=rep(w,"version:'0.5.17'","version:'0.5.18'");
a=rep(a,"<p>${esc(s.summary||'Analysis not available yet.')}","<p style=\"white-space:pre-wrap\">${esc(s.summary||'Analysis not available yet.')}");
a+='\n'+await readFile('features/reading-guide-app.js','utf8');a=a.replaceAll('v0.5.17','v0.5.18');
await writeFile('dist/_worker.js',w);await writeFile('dist/app.js',a);
await writeFile('dist/styles.css',(await readFile('dist/styles.css','utf8'))+'\n.reading-guide{margin:24px 0}.reading-guide p{max-width:72ch;overflow-wrap:anywhere}.guide-answer{border-top:1px solid var(--line);margin-top:24px;padding-top:20px}.guide-answer h3{font-size:24px;line-height:1.35}.guide-terms{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:16px}.guide-terms>div{padding:16px;border:1px solid var(--line);border-radius:10px}.reading-guide form{margin-top:28px;padding-top:20px;border-top:1px solid var(--line)}.reading-guide label{display:block;margin:18px 0 8px}.reading-guide select{margin-bottom:18px}.reading-guide .btn{white-space:normal;text-align:left;overflow-wrap:anywhere}.reading-guide details{margin:20px 0}.reading-guide h4{margin-top:28px}\n');
