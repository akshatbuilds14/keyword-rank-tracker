const $=id=>document.getElementById(id);let latest=[];
function parseKeywords(raw){return [...new Set(raw.split(/[\n,;]+/).map(x=>x.trim()).filter(Boolean))]}
function render(){
 const root=$("results");root.innerHTML="";
 latest.forEach((r,i)=>{
  const card=document.createElement("div");card.className="result";
  const head=document.createElement("div");head.className="result-head";
  const kw=document.createElement("div");kw.className="keyword";kw.textContent=`${i+1}. ${r.keyword}`;
  const rank=document.createElement("div");rank.className="rank";rank.textContent=r.rank==null?"NF":(typeof r.rank==="number"?`#${r.rank}`:r.rank);
  head.append(kw,rank);
  const meta=document.createElement("div");meta.className="meta";
  const pageText=r.rank==null?"Not found in the first 100 organic results":(typeof r.rank==="number"?`Google position ${r.rank} · page ${r.pageFound||"?"}`:"Skipped by you — not checked");
  const counts=(r.diagnostics||[]).map(d=>`P${d.page}: ${d.organicResults}`).join(" | ");
  meta.textContent=[pageText,r.url||"",counts?`Organic listings extracted — ${counts}`:""].filter(Boolean).join(" · ");
  card.append(head,meta);root.append(card);
 });
}
function update(m){
 if(m.type==="PROGRESS"){$("status").textContent=m.text;$("run").disabled=true;$("resume").disabled=true;$("stop").disabled=false;$("skip").disabled=true}
 if(m.type==="RESULT"){latest=m.results||[];render();$("csv").disabled=!latest.length}
 if(m.type==="CAPTCHA"){$("status").textContent=m.text;$("resume").disabled=false;$("run").disabled=true;$("stop").disabled=true;$("skip").disabled=false}
 if(m.type==="PAUSED"){$("status").textContent=m.text;$("resume").disabled=false;$("run").disabled=false;$("stop").disabled=true;$("skip").disabled=false}
 if(m.type==="DONE"){$("status").textContent=m.text;$("run").disabled=false;$("resume").disabled=true;$("stop").disabled=true;$("skip").disabled=true}
 if(m.type==="ERROR"){$("status").textContent=m.text;$("run").disabled=false;$("resume").disabled=false;$("stop").disabled=true}
}
chrome.runtime.onMessage.addListener(update);
async function restore(){
 const s=await chrome.runtime.sendMessage({type:"GET_STATE"});
 if(s?.job){
  latest=s.job.ranked||[];render();$("csv").disabled=!latest.length;
  $("run").disabled=!s.paused;$("stop").disabled=!!s.paused;$("resume").disabled=!s.paused;$("skip").disabled=!s.paused;
  if(s.paused){const c=s.job.checkpoint;$("status").textContent=`Paused at keyword ${c.index+1}: “${c.keyword}”, page ${c.page+1}. Resume retries this exact search.`}
  else $("status").textContent="A keyword research session is running.";
 }
}
$("run").onclick=async()=>{
 const domain=$("domain").value.trim(),keywords=parseKeywords($("keywords").value),template=$("template").value.trim();
 if(!domain||!keywords.length){$("status").textContent="Enter a domain and at least one keyword.";return}
 if(!template.includes("{keyword}")||!template.includes("{start}")){$("status").textContent="Template must contain {keyword} and {start}.";return}
 try{
  const sample=template.replaceAll("{keyword}","keyword-test").replaceAll("{start}","0");
  const u=new URL(sample);
  if(u.protocol!=="https:"||!["google.com","www.google.com"].includes(u.hostname.toLowerCase())||u.pathname!=="/search"||!u.searchParams.get("q")?.includes("keyword-test")||!u.searchParams.has("start")){
   $("status").textContent="Use an HTTPS Google /search URL with {keyword} in q and {start} in start.";return;
  }
 }catch{$("status").textContent="Enter a valid Google search URL template.";return}
 latest=[];render();$("csv").disabled=true;$("run").disabled=true;$("stop").disabled=false;
 await chrome.runtime.sendMessage({type:"START",domain,keywords,template});
};
$("resume").onclick=()=>chrome.runtime.sendMessage({type:"RESUME"});
$("skip").onclick=()=>{$("skip").disabled=true;$("resume").disabled=true;chrome.runtime.sendMessage({type:"SKIP"})};
$("stop").onclick=()=>chrome.runtime.sendMessage({type:"STOP"});
$("csv").onclick=()=>chrome.runtime.sendMessage({type:"DOWNLOAD_CSV"});
restore();
