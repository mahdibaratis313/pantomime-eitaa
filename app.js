const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];
const fa = n => Number(n||0).toLocaleString("fa-IR");
const STORE = "pantomime_eitaa_v1";
const EITAA = window.Eitaa?.WebApp;
const state = {
  data:null, custom:[], recent:[], history:[], achievements:[], settings:{sound:true,cooldown:true,dark:true,messages:{welcome:true,guide:true,result:true,achievement:true,update:true},workerUrl:""},
  game:null, timerId:null, remaining:60, current:null, turnStarted:false, totalCorrect:0,totalSkip:0
};
function load(){
  try{const x=JSON.parse(localStorage.getItem(STORE)||"{}");Object.assign(state,{custom:x.custom||[],recent:x.recent||[],history:x.history||[],achievements:x.achievements||[],settings:{...state.settings,...x.settings,messages:{...state.settings.messages,...(x.settings?.messages||{})}},totalCorrect:x.totalCorrect||0,totalSkip:x.totalSkip||0});}catch(e){console.warn("local data",e)}
}
function save(){localStorage.setItem(STORE,JSON.stringify({custom:state.custom,recent:state.recent,history:state.history,achievements:state.achievements,settings:state.settings,totalCorrect:state.totalCorrect,totalSkip:state.totalSkip}));renderStats();}
function notify(msg){if(EITAA?.showPopup){EITAA.showPopup({title:"پانتومیم",message:msg,buttons:[{type:"ok"}]});}else alert(msg);}
function go(page){$$(".page").forEach(x=>x.classList.toggle("active",x.id==="page-"+page));$$("[data-page]").forEach(x=>x.classList.toggle("active",x.dataset.page===page));$("#pageTitle").textContent=({home:"خانه",setup:"شروع مسابقه",game:"مسابقه در حال اجرا",bank:"بانک کلمات",custom:"کلمات اختصاصی",stats:"آمار و رکوردها",settings:"تنظیمات"})[page]||"پانتومیم";if(page==="bank")renderBank();if(page==="custom")renderCustom();if(page==="stats")renderStats();if(page==="setup")renderTeamInputs();window.scrollTo({top:0,behavior:"smooth"});}
$$("[data-page]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.page)));
$$("[data-go]").forEach(b=>b.addEventListener("click",()=>go(b.dataset.go)));
async function init(){
  load();
  try{const res=await fetch("./data/words.json");state.data=await res.json();}catch(e){state.data={categories:[],words:[]};notify("بارگذاری بانک کلمات انجام نشد. اتصال اینترنت را بررسی کن.");}
  if(EITAA){try{EITAA.ready();EITAA.expand();$("#eitaaStatus").textContent="در محیط ایتا";if(EITAA.themeParams?.bg_color)document.documentElement.style.setProperty("--bg",EITAA.themeParams.bg_color);}catch(e){}}
  else $("#eitaaStatus").textContent="حالت مرورگر";
  buildCategoryControls();renderStats();renderCustom();renderSettings();
  if("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("./sw.js").catch(()=>{});
  if(state.settings.messages.welcome && EITAA?.initData && localStorage.getItem("welcome_sent")!=="1"){
    // Welcome is sent only after the user explicitly grants write access.
    $("#writeStatus").textContent="برای فعال‌سازی اجازه بده";
  }
}
function categories(){return state.data?.categories||[]}
function allWords(){return [...(state.data?.words||[]),...state.custom.filter(x=>x.enabled!==false)];}
function buildCategoryControls(){
  const html=categories().map(c=>`<label class="chip"><input type="checkbox" value="${c.id}" checked> ${c.emoji} ${c.label}</label>`).join("");
  $("#categoryChecks").innerHTML=html;
  const opts=categories().map(c=>`<option value="${c.id}">${c.label}</option>`).join("");
  $("#bankCategory").insertAdjacentHTML("beforeend",opts);$("#customCategory").innerHTML=opts;
}
function renderTeamInputs(){
  const count=Number($("#teamCount").value||2);
  $("#teamInputs").innerHTML=Array.from({length:count},(_,i)=>`<div class="team-row"><input class="team-name" value="تیم ${fa(i+1)}" maxlength="24"><span class="pill">تیم ${fa(i+1)}</span><button type="button" disabled>×</button></div>`).join("");
}
$("#teamCount").addEventListener("change",renderTeamInputs);
function startGame(){
  const teams=$$(".team-name").map((x,i)=>({name:x.value.trim()||`تیم ${i+1}`,score:0,correct:0,skips:0}));
  const selected=$$("#categoryChecks input:checked").map(x=>x.value);
  if(!selected.length)return notify("حداقل یک دسته انتخاب کن.");
  state.game={teams,selected,seconds:Number($("#turnSeconds").value),roundLimit:Number($("#roundCount").value),round:1,teamIndex:0,points:Number($("#points").value),difficulty:$("#difficulty").value,turns:0,finished:false,bestPlayer:"ثبت نشده"};
  state.remaining=state.game.seconds;state.current=null;state.turnStarted=false;renderGame();go("game");
}
$("#startGame").addEventListener("click",startGame);
function renderGame(){
  const g=state.game;if(!g)return;
  $("#turnLabel").textContent=g.teams[g.teamIndex].name;$("#roundLabel").textContent=`دور ${fa(g.round)}`;
  $("#timer").textContent=fa(state.remaining);$("#currentWord").classList.add("hidden");$("#currentWord").textContent="—";
  $("#wordPrompt").textContent="گوشی را به اجراکننده بده و آماده شو";$("#timerCaption").textContent="برای نمایش کلمه، اجراکننده دکمه را بزند";
  $("#revealWord").classList.remove("hidden");$("#correctWord").classList.add("hidden");$("#skipWord").classList.add("hidden");
  $("#scoreBoard").innerHTML=g.teams.map(t=>`<div class="scoreline"><span>${escapeHtml(t.name)}</span><b>${fa(t.score)} امتیاز</b></div>`).join("");
}
function chooseWord(){
  const g=state.game;let pool=allWords().filter(w=>g.selected.includes(w.category)&&(g.difficulty==="all"||w.difficulty===g.difficulty));
  if(!pool.length)pool=allWords().filter(w=>g.selected.includes(w.category));
  if(state.settings.cooldown){const fresh=pool.filter(w=>!state.recent.includes(w.id));if(fresh.length)pool=fresh;}
  if(!pool.length)return null;
  return pool[Math.floor(Math.random()*pool.length)];
}
function reveal(){
  const w=chooseWord();if(!w)return notify("در این دسته کلمه کافی وجود ندارد.");
  state.current=w;state.turnStarted=true;state.remaining=state.game.seconds;
  $("#currentWord").textContent=w.word;$("#currentWord").classList.remove("hidden");$("#wordPrompt").textContent=`${categoryName(w.category)} • ${difficultyName(w.difficulty)}`;
  $("#timerCaption").textContent="زمان شروع شد!";$("#revealWord").classList.add("hidden");$("#correctWord").classList.remove("hidden");$("#skipWord").classList.remove("hidden");
  state.recent.push(w.id);state.recent=state.recent.slice(-100);save();startTimer();
}
function startTimer(){clearInterval(state.timerId);state.timerId=setInterval(()=>{state.remaining--;$("#timer").textContent=fa(state.remaining);if(state.remaining<=0){clearInterval(state.timerId);$("#timerCaption").textContent="زمان تمام شد!";beep();}},1000);}
function beep(){if(!state.settings.sound)return;try{const a=new AudioContext(),o=a.createOscillator(),gain=a.createGain();o.connect(gain);gain.connect(a.destination);o.frequency.value=540;gain.gain.value=.04;o.start();o.stop(a.currentTime+.18);}catch(e){}}
function finishTurn(correct){
  clearInterval(state.timerId);const g=state.game;if(!g||!state.current)return;
  const team=g.teams[g.teamIndex];if(correct){team.score+=g.points;team.correct++;state.totalCorrect++;}else{team.skips++;state.totalSkip++;}
  g.turns++;state.current=null;state.turnStarted=false;
  const allDone=g.roundLimit!==0&&g.round>=g.roundLimit&&g.teamIndex===g.teams.length-1;
  if(allDone){finishGame();return;}
  g.teamIndex++;if(g.teamIndex>=g.teams.length){g.teamIndex=0;g.round++;}
  state.remaining=g.seconds;renderGame();$("#wordPrompt").textContent=correct?"آفرین! امتیاز ثبت شد.":"کلمه رد شد.";
  save();
}
$("#revealWord").addEventListener("click",reveal);
$("#correctWord").addEventListener("click",()=>finishTurn(true));
$("#skipWord").addEventListener("click",()=>finishTurn(false));
$("#endGame").addEventListener("click",()=>{if(confirm("مسابقه تمام شود؟"))finishGame();});
function finishGame(){
  clearInterval(state.timerId);const g=state.game;if(!g)return;
  const sorted=[...g.teams].sort((a,b)=>b.score-a.score);const record={date:new Date().toISOString(),teams:g.teams,champion:sorted[0]?.name||"—",turns:g.turns,correct:g.teams.reduce((n,t)=>n+t.correct,0),skips:g.teams.reduce((n,t)=>n+t.skips,0)};
  state.history.unshift(record);state.history=state.history.slice(0,50);
  let newAch=null;if(state.history.length===1)newAch="اولین مسابقه";if(record.correct>=10)newAch="حدس‌زن حرفه‌ای";
  if(newAch&&!state.achievements.includes(newAch)){state.achievements.push(newAch);sendEitaa("achievement",{title:newAch}).catch(()=>{});}
  save();sendEitaa("result",{champion:record.champion,teams:record.teams.map(t=>({name:t.name,score:t.score})),correct:record.correct,skips:record.skips}).catch(()=>{});
  state.game=null;go("stats");notify(`مسابقه تمام شد!\nقهرمان: ${record.champion}\nامتیاز: ${fa(sorted[0]?.score||0)}`);
}
function categoryName(id){return categories().find(x=>x.id===id)?.label||"اختصاصی"}
function difficultyName(d){return ({easy:"آسان",medium:"متوسط",hard:"سخت"})[d]||d}
function renderBank(){
  const q=$("#bankSearch").value.trim().toLowerCase(),cat=$("#bankCategory").value,diff=$("#bankDifficulty").value,src=$("#bankSource").value;
  const rows=allWords().filter(w=>(!q||w.word.toLowerCase().includes(q))&&(cat==="all"||w.category===cat)&&(diff==="all"||w.difficulty===diff)&&(src==="all"||(src==="custom"&&w.id.startsWith("custom_"))||(src==="base"&&!w.id.startsWith("custom_"))));
  $("#bankList").innerHTML=rows.slice(0,300).map(w=>`<div class="list-item"><div><b>${escapeHtml(w.word)}</b><div class="muted">${categoryName(w.category)} • ${difficultyName(w.difficulty)}</div></div><span class="pill">${w.id.startsWith("custom_")?"اختصاصی":"اصلی"}</span></div>`).join("")||`<div class="empty">کلمه‌ای پیدا نشد.</div>`;
  $("#statWords").textContent=fa(allWords().length);
}
["bankSearch","bankCategory","bankDifficulty","bankSource"].forEach(id=>$("#"+id).addEventListener("input",renderBank));
function renderCustom(){
  $("#customCount").textContent=`${fa(state.custom.length)} کلمه`;
  $("#customList").innerHTML=state.custom.map((w,i)=>`<div class="list-item"><div><b>${escapeHtml(w.word)}</b><div class="muted">${categoryName(w.category)} • ${difficultyName(w.difficulty)}</div></div><div class="actions"><button class="btn secondary" data-suggest="${i}">ارسال پیشنهاد</button><button class="btn danger" data-delete="${i}">حذف</button></div></div>`).join("")||`<div class="empty">هنوز کلمه اختصاصی اضافه نکرده‌ای.</div>`;
  $$("[data-delete]").forEach(b=>b.addEventListener("click",()=>{state.custom.splice(Number(b.dataset.delete),1);save();renderCustom();}));
  $$("[data-suggest]").forEach(b=>b.addEventListener("click",()=>suggestWord(state.custom[Number(b.dataset.suggest)])));
  $("#statCustom").textContent=fa(state.custom.length);
}
$("#addCustom").addEventListener("click",()=>{
  const word=$("#customWord").value.trim();if(word.length<2)return notify("کلمه باید حداقل دو نویسه داشته باشد.");
  const exists=allWords().some(w=>w.word.trim().toLocaleLowerCase("fa")===word.toLocaleLowerCase("fa"));if(exists)return notify("این کلمه قبلاً در بانک وجود دارد.");
  const item={id:"custom_"+crypto.randomUUID(),conceptId:"custom_"+Date.now(),word,category:$("#customCategory").value,difficulty:$("#customDifficulty").value,enabled:true,approved:false};
  state.custom.push(item);$("#customWord").value="";save();renderCustom();notify("کلمه به فهرست اختصاصی تو اضافه شد.");
});
function suggestWord(w){
  const code="PN-"+Date.now().toString(36).toUpperCase();
  const msg=`🎭 پیشنهاد کلمه برای بانک پانتومیم\nشناسه: ${code}\nکلمه: ${w.word}\nدسته: ${categoryName(w.category)}\nسختی: ${difficultyName(w.difficulty)}\nنوع: ${w.word.includes(" ")?"عبارت":"تک‌واژه"}\n\nلطفاً پس از بررسی، در صورت تأیید به بانک عمومی اضافه شود.`;
  const url="https://eitaa.com/ermia313";
  const app=window.Eitaa?.WebApp;
  if(app?.openEitaaLink){try{app.openEitaaLink(url);}catch(e){window.open(url,"_blank");}}
  else window.open(url,"_blank");
  if(navigator.clipboard?.writeText)navigator.clipboard.writeText(msg).then(()=>notify("گفت‌وگوی سازنده باز شد و متن پیشنهاد کپی شد؛ آن را در چت جای‌گذاری و ارسال کن.")).catch(()=>prompt("متن پیشنهاد را کپی کن:",msg));
  else prompt("متن پیشنهاد را کپی کن:",msg);
}
function renderStats(){
  const games=state.history.length;$("#statGames").textContent=fa(games);$("#statWins").textContent=fa(games);$("#gamesCount").textContent=fa(games);$("#correctCount").textContent=fa(state.totalCorrect);$("#skipCount").textContent=fa(state.totalSkip);$("#achievementCount").textContent=fa(state.achievements.length);
  $("#historyList").innerHTML=state.history.map(h=>`<div class="list-item"><div><b>${escapeHtml(h.champion)} 🏆</b><div class="muted">${new Date(h.date).toLocaleDateString("fa-IR")} • ${fa(h.turns)} نوبت</div></div><span class="pill">${fa(h.correct)} صحیح</span></div>`).join("")||`<div class="empty">هنوز مسابقه‌ای ثبت نشده است.</div>`;
  $("#achievementList").innerHTML=state.achievements.map(a=>`<div class="list-item"><b>🏅 ${escapeHtml(a)}</b><span class="pill">کسب‌شده</span></div>`).join("")||`<div class="empty">با بازی کردن دستاوردها را باز کن.</div>`;
}
function renderSettings(){
  $("#soundSetting").checked=state.settings.sound;$("#cooldownSetting").checked=state.settings.cooldown;$("#darkSetting").checked=state.settings.dark;$("#workerUrl").value=state.settings.workerUrl||"";
  $$("[data-message]").forEach(x=>x.checked=!!state.settings.messages[x.dataset.message]);
  $("#writeStatus").textContent=localStorage.getItem("write_allowed")==="1"?"مجوز داده شده":"مجوز بررسی نشده";
}
["soundSetting","cooldownSetting","darkSetting"].forEach(id=>$("#"+id).addEventListener("change",e=>{const k={soundSetting:"sound",cooldownSetting:"cooldown",darkSetting:"dark"}[id];state.settings[k]=e.target.checked;save();}));
$$("[data-message]").forEach(x=>x.addEventListener("change",()=>{state.settings.messages[x.dataset.message]=x.checked;save();}));
$("#workerUrl").addEventListener("change",e=>{state.settings.workerUrl=e.target.value.trim().replace(/\/$/,"");save();});
$("#requestWrite").addEventListener("click",()=>{
  if(!EITAA?.requestWriteAccess)return notify("این قابلیت فقط در نسخه پشتیبانی‌شده برنامک داخل ایتا فعال است.");
  EITAA.requestWriteAccess(allowed=>{localStorage.setItem("write_allowed",allowed?"1":"0");$("#writeStatus").textContent=allowed?"مجوز داده شده":"مجوز داده نشد";if(allowed){notify("مجوز ارسال پیام دریافت شد.");if(state.settings.messages.welcome&&!localStorage.getItem("welcome_sent"))sendEitaa("welcome",{}).then(()=>localStorage.setItem("welcome_sent","1")).catch(e=>notify("ارسال پیام انجام نشد: "+e.message));}else notify("بدون این مجوز، پیام در چت ارسال نمی‌شود.");});
});
$("#sendGuide").addEventListener("click",()=>sendEitaa("guide",{}).then(()=>notify("راهنما به چت ایتا ارسال شد.")).catch(e=>notify(e.message)));
async function sendEitaa(kind,payload){
  if(!state.settings.messages[kind])return;
  const url=state.settings.workerUrl;if(!url)throw new Error("ابتدا نشانی Cloudflare Worker را در تنظیمات وارد کن.");
  if(!EITAA?.initData)throw new Error("این عملیات باید داخل برنامک ایتا انجام شود.");
  if(localStorage.getItem("write_allowed")!=="1")throw new Error("ابتدا اجازه ارسال پیام را از ایتا دریافت کن.");
  const r=await fetch(url+"/api/message",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:EITAA.initData,kind,payload})});
  const j=await r.json().catch(()=>({}));if(!r.ok||!j.ok)throw new Error(j.error||"ارسال پیام ناموفق بود.");return j;
}
$("#exportData").addEventListener("click",()=>{const blob=new Blob([JSON.stringify({custom:state.custom,recent:state.recent,history:state.history,achievements:state.achievements,settings:state.settings,totalCorrect:state.totalCorrect,totalSkip:state.totalSkip},null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="pantomime-backup.json";a.click();URL.revokeObjectURL(a.href);});
$("#importData").addEventListener("click",()=>$("#importFile").click());
$("#importFile").addEventListener("change",async e=>{const f=e.target.files[0];if(!f)return;try{const x=JSON.parse(await f.text());Object.assign(state,{custom:x.custom||[],recent:x.recent||[],history:x.history||[],achievements:x.achievements||[],totalCorrect:x.totalCorrect||0,totalSkip:x.totalSkip||0,settings:{...state.settings,...x.settings}});save();renderCustom();renderSettings();notify("پشتیبان بازیابی شد.");}catch(err){notify("فایل پشتیبان معتبر نیست.");}});
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
init();