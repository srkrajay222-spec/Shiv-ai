(() => {
  const $ = (id) => document.getElementById(id);
  const STORE = "shiv-ai-v1";
  const defaults = { apiUrl: (window.SHIV_AI_CONFIG?.API_BASE_URL || "").replace(/\/$/, ""), accessCode:"", style:"smart", speak:false, hinglish:true, chats:[], activeId:null };
  let state = load();
  let recognition = null, isListening = false, busy = false;

  function load(){ try { return {...defaults,...JSON.parse(localStorage.getItem(STORE)||"{}")}; } catch { return {...defaults}; } }
  function save(){ localStorage.setItem(STORE, JSON.stringify(state)); }
  function id(){ return crypto.randomUUID ? crypto.randomUUID() : String(Date.now())+Math.random(); }
  function current(){ return state.chats.find(c=>c.id===state.activeId); }
  function ensureChat(){ if(!current()){ const c={id:id(),title:"New chat",updated:Date.now(),messages:[]};state.chats.unshift(c);state.activeId=c.id;save(); } return current(); }
  function safeText(s){ return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function fmtTime(t){ return new Date(t).toLocaleString([], {month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}); }
  function render(){
    const chat=current(); const messages=$("messages"); messages.innerHTML="";
    $("welcome").style.display=chat?.messages?.length?"none":"block";
    if(!chat) return;
    chat.messages.forEach((m,i)=>{
      const el=document.createElement("div");el.className="message "+(m.role==="user"?"user":"assistant");
      const avatar=m.role==="user"?"Y":"S";
      el.innerHTML=`<div class="avatar">${avatar}</div><div><div class="bubble">${safeText(m.content)}</div>${m.role==="assistant"?`<div class="message-tools"><button data-copy="${i}">Copy</button><button data-speak="${i}">🔊 Listen</button></div>`:""}</div>`;
      messages.appendChild(el);
    });
    messages.querySelectorAll("[data-copy]").forEach(b=>b.onclick=()=>{navigator.clipboard?.writeText(chat.messages[+b.dataset.copy].content);b.textContent="Copied";});
    messages.querySelectorAll("[data-speak]").forEach(b=>b.onclick=()=>speak(chat.messages[+b.dataset.speak].content));
    messages.scrollTop=messages.scrollHeight;
  }
  function newChat(){ state.activeId=null;ensureChat();render();closePanels();$("messageInput").focus(); }
  function openPanel(which){ closePanels();$(which).classList.add("open");$("overlay").classList.add("show"); if(which==="historyPanel")renderHistory(); }
  function closePanels(){["historyPanel","settingsPanel"].forEach(x=>$(x).classList.remove("open"));$("overlay").classList.remove("show");$("sidebar").classList.remove("open");}
  function renderHistory(){
    const list=$("historyList");list.innerHTML="";
    if(!state.chats.length){list.innerHTML='<div class="empty-history">No saved chats yet.<br>Start a conversation to see it here.</div>';return;}
    state.chats.slice().sort((a,b)=>b.updated-a.updated).forEach(c=>{
      const el=document.createElement("div");el.className="history-item";el.innerHTML=`<b>${safeText(c.title||"New chat")}</b><small>${fmtTime(c.updated)} · ${c.messages.length} messages</small>`;
      el.onclick=()=>{state.activeId=c.id;save();render();closePanels();};list.appendChild(el);
    });
  }
  function showSettings(){ $("apiUrl").value=state.apiUrl;$("accessCode").value=state.accessCode;$("assistantStyle").value=state.style;$("speakReplies").checked=state.speak;$("hinglish").checked=state.hinglish;openPanel("settingsPanel"); }
  function saveSettings(){state.apiUrl=$("apiUrl").value.trim().replace(/\/$/,"");state.accessCode=$("accessCode").value.trim();state.style=$("assistantStyle").value;state.speak=$("speakReplies").checked;state.hinglish=$("hinglish").checked;save();closePanels();alert("Settings saved on this device.");}
  function addMessage(role,content){const c=ensureChat();c.messages.push({role,content,at:Date.now()});c.updated=Date.now();if(c.messages.filter(m=>m.role==="user").length===1)c.title=content.slice(0,48)+(content.length>48?"…":"");save();render();}
  function addTyping(){const el=document.createElement("div");el.id="typing";el.className="typing";el.textContent="SHIV AI is thinking…";$("messages").appendChild(el);}
  async function send(){
    const input=$("messageInput"), message=input.value.trim();if(!message||busy)return;
    if(!state.apiUrl||state.apiUrl.includes("YOUR_WORKER_URL")||!state.accessCode){showSettings();alert("First add your backend URL and app access code in Settings.");return;}
    addMessage("user",message);input.value="";input.style.height="auto";busy=true;$("sendBtn").disabled=true;addTyping();
    try{
      const chat=current();
      const response=await fetch(state.apiUrl+"/api/chat",{method:"POST",headers:{"Content-Type":"application/json","X-App-Code":state.accessCode},body:JSON.stringify({messages:chat.messages.slice(-20).map(m=>({role:m.role,content:m.content})),style:state.style,hinglish:state.hinglish})});
      const data=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(data.error||`Request failed (${response.status})`);
      if(!data.reply)throw new Error("The AI returned an empty answer.");
      $("typing")?.remove();addMessage("assistant",data.reply);if(state.speak)speak(data.reply);
    }catch(err){$("typing")?.remove();addMessage("assistant","Sorry, abhi response nahi aa paaya. "+err.message+" Settings mein backend URL aur access code check karo.");}
    finally{busy=false;$("sendBtn").disabled=false;input.focus();}
  }
  function speak(text){if(!("speechSynthesis" in window)){alert("Text-to-speech is not supported in this browser.");return;}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang="hi-IN";u.rate=1; speechSynthesis.speak(u);}
  function setupSpeech(){
    const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SR){$("voiceHint").textContent="Voice input not supported";$("micBtn").disabled=true;return;}
    recognition=new SR();recognition.lang="hi-IN";recognition.interimResults=true;recognition.continuous=false;
    recognition.onstart=()=>{isListening=true;$("micBtn").classList.add("listening");$("voiceHint").textContent="Listening… bolo";};
    recognition.onresult=e=>{let text="";for(let i=e.resultIndex;i<e.results.length;i++)text+=e.results[i][0].transcript;$("messageInput").value=text;};
    recognition.onerror=e=>{$("voiceHint").textContent=e.error==="not-allowed"?"Allow microphone permission":"Voice input unavailable";};
    recognition.onend=()=>{isListening=false;$("micBtn").classList.remove("listening");$("voiceHint").textContent="Voice + text";};
  }
  $("sendBtn").onclick=send;$("messageInput").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}});
  $("messageInput").addEventListener("input",e=>{e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,150)+"px";});
  $("newChatBtn").onclick=newChat;$("homeBtn").onclick=()=>{closePanels();render();};$("historyBtn").onclick=()=>openPanel("historyPanel");$("settingsBtn").onclick=showSettings;$("topSettingsBtn").onclick=showSettings;
  $("menuBtn").onclick=()=>$("sidebar").classList.toggle("open");$("overlay").onclick=closePanels;document.querySelectorAll("[data-close]").forEach(b=>b.onclick=closePanels);
  $("saveSettingsBtn").onclick=saveSettings;
  document.querySelectorAll(".suggestion").forEach(b=>b.onclick=()=>{$("messageInput").value=b.dataset.prompt;send();});
  $("clearHistoryBtn").onclick=()=>{if(confirm("Delete all chats stored on this device?")){state.chats=[];state.activeId=null;save();renderHistory();render();}};
  $("exportBtn").onclick=()=>{const blob=new Blob([JSON.stringify(state.chats,null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="shiv-ai-chat-history.json";a.click();URL.revokeObjectURL(a.href);};
  setupSpeech();if(!current()&&state.chats.length)state.activeId=state.chats[0].id;render();
  if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
})();
