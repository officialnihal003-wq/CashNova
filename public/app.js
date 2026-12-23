// Telegram may launch the WebView before its SDK is available.
const launchParams=new URLSearchParams(location.hash.slice(1));
const signedLaunchData=launchParams.get("tgWebAppData")||"";
const sdk=window.Telegram?.WebApp;
const tg=sdk?.initData ? sdk : (signedLaunchData ? {initData:signedLaunchData} : sdk);
if(tg){try{tg.ready?.();tg.expand?.();}catch(e){}}
let audio;
function tap(){
  try{
    const C=window.AudioContext||window.webkitAudioContext;
    if(C){
      audio=audio||new C(); if(audio.state==="suspended")audio.resume().catch(()=>{});
      const t=audio.currentTime;
      [660,880,1100].forEach((hz,i)=>{
        const o=audio.createOscillator(),g=audio.createGain(),s=t+i*.035;
        o.type="sine";o.frequency.setValueAtTime(hz,s);
        g.gain.setValueAtTime(.001,s);g.gain.exponentialRampToValueAtTime(.055,s+.012);
        g.gain.exponentialRampToValueAtTime(.001,s+.11);
        o.connect(g);g.connect(audio.destination);o.start(s);o.stop(s+.12);
      });
    }
    tg?.HapticFeedback?.impactOccurred("light");
  }catch(e){}
}
document.addEventListener("click",e=>{if(e.target.closest("button"))tap();});
document.querySelectorAll(".feature-toggle").forEach(button=>{
  button.addEventListener("click",()=>{
    const panel=document.getElementById(button.getAttribute("aria-controls"));
    const opening=button.getAttribute("aria-expanded")!=="true";
    document.querySelectorAll(".feature-toggle").forEach(b=>{b.setAttribute("aria-expanded","false");document.getElementById(b.getAttribute("aria-controls")).hidden=true;});
    button.setAttribute("aria-expanded",String(opening));panel.hidden=!opening;
  });
});
document.getElementById("submitGroup").addEventListener("click",()=>{document.getElementById("submitStatus").textContent="Group submissions are not enabled yet.";});

let currentWallet=null;
function openWithdrawPanel(){
  const button=document.querySelector('[aria-controls="profile-panel"]');
  const panel=document.getElementById("profile-panel");
  document.querySelectorAll(".feature-toggle").forEach(b=>{b.setAttribute("aria-expanded","false");document.getElementById(b.getAttribute("aria-controls")).hidden=true;});
  button.setAttribute("aria-expanded","true");panel.hidden=false;
  const eligibleInr=currentWallet && Number(currentWallet.wallet_inr)>=500;
  const eligibleUsd=currentWallet && Number(currentWallet.wallet_usd)>=5;
  document.getElementById("withdrawStatus").textContent=!currentWallet ? "Wallet unavailable. Please reopen CashNova in Telegram." : eligibleInr || eligibleUsd ? "Minimum reached. Payout setup is still pending; withdrawal requests are not enabled yet." : "Minimum withdrawal: ₹500 (INR) or $5 (USD). Withdrawal requests are not enabled yet.";
  document.getElementById("profile-panel").scrollIntoView({behavior:"smooth",block:"center"});
}
document.getElementById("withdraw").addEventListener("click",openWithdrawPanel);
document.getElementById("balanceWithdraw").addEventListener("click",openWithdrawPanel);


async function loadWallet(){
  if(!tg?.initData){document.getElementById("balanceUsd").textContent="Open in Telegram";return;}
  try{
    const response=await fetch("/api/wallet",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
    const data=await response.json();if(!response.ok||!data.ok)throw new Error("Wallet unavailable");
    const w=data.wallet, usd="$"+Number(w.wallet_usd).toFixed(2);
    currentWallet=w;
    
    document.getElementById("balanceUsd").textContent=usd;
    document.getElementById("walletUsd").textContent=usd;
    document.getElementById("walletInr").textContent="₹"+Number(w.wallet_inr).toFixed(2);
    document.getElementById("homeInr").textContent="₹"+Number(w.wallet_inr).toFixed(2);
    document.getElementById("walletStars").textContent=String(w.wallet_stars ?? 0)+" ⭐";
  }catch(e){document.getElementById("balanceUsd").textContent="Unavailable";}
}
if(!tg?.initData){document.getElementById("telegramNotice").hidden=false;}
loadWallet();
setInterval(loadWallet,30000);

let adBusy=false;
const adZone="12545119";
async function waitForAdSdk(){
  for(let i=0;i<40;i++){
    if(typeof window.show_12545119==="function")return window.show_12545119;
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw new Error("Monetag SDK could not load. Check your connection and reopen the app.");
}
function getTelegramUserId(){
  const direct=tg?.initDataUnsafe?.user?.id;
  if(direct!==undefined && direct!==null) return String(direct);
  try{
    const user=JSON.parse(new URLSearchParams(tg?.initData||"").get("user")||"null");
    return user?.id ? String(user.id) : "";
  }catch(e){return "";}
}
async function getServerAdStatus(ymid){
  const response=await fetch("/api/ad-status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData,ymid})});
  if(!response.ok) throw new Error("Could not check provider verification");
  return response.json();
}
async function waitForServerAdStatus(ymid){
  for(let attempt=0;attempt<20;attempt++){
    const result=await getServerAdStatus(ymid);
    if(result.status!=="pending") return result;
    await new Promise(resolve=>setTimeout(resolve,2000));
  }
  return {ok:true,status:"pending"};
}
async function showCashNovaAd(buttonId,statusId,placement){
  const button=document.getElementById(buttonId),status=document.getElementById(statusId);
  if(adBusy)return;
  if(!tg?.initData){status.textContent="Open the official bot in Telegram, then tap Open CashNova to watch ads.";return;}
  const telegramId=getTelegramUserId();
  if(!telegramId || !/^[0-9]{1,15}$/.test(telegramId)){status.textContent="Telegram user verification unavailable. Reopen CashNova from the bot.";return;}
  adBusy=true;button.disabled=true;status.textContent="Loading ad…";
  try{
    const show=await waitForAdSdk();
    const startResponse=await fetch("/api/ad-start",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
    const startData=await startResponse.json();
    if(!startResponse.ok||!startData.ok||!startData.ymid) throw new Error(startData.error||"Could not prepare a verified ad session");
    const ymid=startData.ymid;
    const result=await show({ymid,requestVar:String(placement||"watch_ad").replace(/[^a-zA-Z0-9_.-]/g,"-").slice(0,40)});
    if(result?.reward_event_type==="non_valued"){
      status.textContent="Monetag checked this ad but marked it non-valued. No reward is due for this view.";
      return "non_valued";
    }
    status.textContent="Ad finished. Checking Monetag's server confirmation…";
    const verified=await waitForServerAdStatus(ymid);
    if(verified.status==="valued"){
      await loadWallet();
      showStarReward();
      status.textContent="Ad verified. +1 CashNova Star credited.";
      return "valued";
    }else if(verified.status==="non_valued"){
      status.textContent="Monetag marked this ad non-valued. No reward is due for this view.";
    }else{
      status.textContent="Ad completed. Reward pending provider verification. You can check again shortly.";
      return "pending";
    }
  }catch(e){
    status.textContent="Ad unavailable or not verified: "+String(e?.message||e||"Please try again later.");
    return "error";
  }finally{adBusy=false;button.disabled=false;}
}
document.getElementById("watchAd").addEventListener("click",()=>showCashNovaAd("watchAd","adStatus","usd-earning"));
const linkStages=[
  {key:"link-share-group-1",step:"group-1",button:"ad-group-1",status:"status-group-1",open:"open-group-1"},
  {key:"link-share-group-2",step:"group-2",button:"ad-group-2",status:"status-group-2",open:"open-group-2"},
  {key:"link-share-whatsapp",step:"whatsapp",button:"ad-whatsapp",status:"status-whatsapp",open:"open-whatsapp"},
  {key:"link-share-telegram",step:"telegram",button:"ad-telegram",status:"status-telegram",open:"open-telegram"},
  {key:"link-share-updates",step:"updates",button:"ad-updates",status:"status-updates",open:"open-updates"}
];
async function refreshLinkShareProgress(){
  if(!tg?.initData)return;
  try{
    const response=await fetch("/api/link-share/progress",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error(data.error||"Progress unavailable");
    let previousUnlocked=true;
    linkStages.forEach(stage=>{
      const unlocked=Boolean(data.progress?.[stage.key]);
      const step=document.getElementById("step-"+stage.step);
      const adButton=document.getElementById(stage.button);
      const openButton=document.getElementById(stage.open);
      const state=document.getElementById("state-"+stage.step);
      const status=document.getElementById(stage.status);
      step.hidden=!previousUnlocked;
      adButton.hidden=unlocked;
      openButton.hidden=!unlocked;
      state.textContent=unlocked?"Unlocked":"Locked";
      state.classList.toggle("is-unlocked",unlocked);
      if(unlocked)status.textContent="Verified ad complete. Tap the button below to open your link.";
      previousUnlocked=unlocked;
    });
    document.getElementById("linkStatus").textContent="Progress synced securely. Each link needs one verified ad.";
  }catch(e){document.getElementById("linkStatus").textContent="Could not sync unlock progress. Please try again.";}
}
linkStages.forEach(stage=>{
  document.getElementById(stage.button).addEventListener("click",async()=>{
    const outcome=await showCashNovaAd(stage.button,stage.status,stage.key);
    if(outcome==="valued")await refreshLinkShareProgress();
  });
});
refreshLinkShareProgress();

let themeIndex=0;
function rotateTheme(){themeIndex=(themeIndex+1)%5;document.body.dataset.theme=String(themeIndex);}
document.body.dataset.theme="0";
setInterval(rotateTheme,4500);

function showStarReward(){
  document.getElementById("starRewardToast")?.remove();
  const toast=document.createElement("div");
  toast.id="starRewardToast";
  toast.setAttribute("role","status");
  toast.innerHTML='<span class="gold-star">★</span><span><b>+1 Star</b><small>Reward added to your wallet</small></span>';
  document.body.appendChild(toast);
  setTimeout(()=>toast.remove(),3500);
}



/* Live activity from verified server records only */
const feed=document.createElement("section");feed.id="cashnovaLiveFeed";feed.className="cn-live";
feed.innerHTML='<div class="cn-live-head"><strong>🟡 Live Activity</strong><small>Real-time updates</small></div><div class="cn-events" role="status"></div>';
document.querySelector(".cn-actions").after(feed);
const list=feed.querySelector(".cn-events");let events=[],offset=0;
function paintActivity(){
 list.replaceChildren();
 if(!events.length){list.textContent="No verified activity yet";return;}
 for(let i=0;i<Math.min(5,events.length);i++){
  const e=events[(offset+i)%events.length],kind=e.kind==="withdrawal"?"withdrawal":e.kind==="ad"?"ad":"star";
  const name=typeof e.name==="string"&&e.name.trim()&&!/^[-—*\s]+$/.test(e.name)?e.name:"CashNova user";
  const item=document.createElement("div");item.className="cn-live-event cn-"+kind;
  const icon=document.createElement("span");icon.className="cn-event-icon";icon.textContent=kind==="withdrawal"?"✓":kind==="ad"?"▶":"★";
  const msg=document.createElement("span");msg.textContent=kind==="withdrawal"?name+" withdrew $"+Number(e.amount).toFixed(2)+" successfully":kind==="ad"?name+" completed a verified ad":name+" earned 1 CashNova Star";
  const avatar=document.createElement("span");avatar.className="cn-event-icon";avatar.textContent=name.charAt(0).toUpperCase();avatar.setAttribute("aria-label",name);
 const details=document.createElement("div");details.append(msg);
 const time=e.created_at||e.timestamp||e.event_time||e.at;
 if(time){const d=new Date(time);if(!Number.isNaN(d.getTime())){const t=document.createElement("small");t.style.display="block";t.textContent=d.toLocaleString();details.append(t);}}
 item.append(avatar,icon,details);list.append(item);
 }
 offset=(offset+1)%events.length;
}
async function refreshLiveActivity(){
 if(!tg?.initData)return;
 try{const response=await fetch("/api/live-activity",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
 const data=await response.json();if(!response.ok||!data.ok)throw Error();
 events=Array.isArray(data.events)?data.events:[];paintActivity();
 }catch(e){list.textContent="Live activity unavailable";}
}
refreshLiveActivity();setInterval(refreshLiveActivity,30000);
document.getElementById("homeWatch").addEventListener("click",()=>{
 const b=document.querySelector('[aria-controls="usd-panel"]');
 if(b.getAttribute("aria-expanded")!=="true")b.click();
 document.getElementById("usd-panel").scrollIntoView({behavior:"smooth",block:"nearest"});
});
document.getElementById("homeWallet").addEventListener("click",()=>{
 const b=document.querySelector('[aria-controls="profile-panel"]');
 if(b.getAttribute("aria-expanded")!=="true")b.click();
 document.getElementById("profile-panel").scrollIntoView({behavior:"smooth",block:"nearest"});
});

const nav=document.createElement("nav");nav.className="cn-nav";nav.setAttribute("aria-label","CashNova navigation");
const navItems=[["⌂","Home",null],["★","Rewards","usd-panel"],["◷","Activity","cashnovaLiveFeed"],["▣","Wallet","profile-panel"],["⚙","Settings",null]];
navItems.forEach(([icon,label,target])=>{const btn=document.createElement("button");btn.type="button";btn.innerHTML="<span>"+icon+"</span><small>"+label+"</small>";btn.addEventListener("click",()=>{
 if(label==="Settings"){if(tg?.SettingsButton?.show){tg.SettingsButton.show();}else{alert("Settings are not available in this version.");}return;}
 if(target==="usd-panel")document.getElementById("homeWatch").click();
 else if(target==="profile-panel")document.getElementById("homeWallet").click();
 else if(target)document.getElementById(target).scrollIntoView({behavior:"smooth"});
 else window.scrollTo({top:0,behavior:"smooth"});
 nav.querySelectorAll("button").forEach(b=>b.classList.remove("active"));btn.classList.add("active");
 });nav.append(btn);});document.body.append(nav);nav.firstChild.classList.add("active");

// Star earning uses the same server-verified ad flow.
document.getElementById("withdrawStars").addEventListener("click",()=>{document.getElementById("starWithdrawStatus").textContent=!currentWallet?"Wallet unavailable. Open in Telegram.":Number(currentWallet.wallet_stars)>=25?"Minimum reached. Star payouts are not enabled yet.":"Minimum withdrawal: 25 Stars. Payouts are not enabled yet.";});
document.getElementById("earnStar").addEventListener("click",()=>showCashNovaAd("earnStar","starStatus","stars-earning"));
