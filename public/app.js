// Telegram may launch the WebView before its SDK is available.
const launchParams=new URLSearchParams(location.hash.slice(1));
const signedLaunchData=launchParams.get("tgWebAppData")||"";
const sdk=window.Telegram?.WebApp;
const tg=sdk?.initData ? sdk : (signedLaunchData ? {initData:signedLaunchData} : sdk);
if(tg){try{tg.ready?.();tg.expand?.();}catch(e){}}
let audio;
function tap(){
  try{if(localStorage.getItem("cashnova_feedback")==="off")return;}catch(e){}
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
    if(opening&&panel.id==="promote-panel")refreshMyGroups();
  });
});
async function refreshMyGroups(){
 const box=document.getElementById("myGroupSubmissions");if(!box)return;box.replaceChildren();
 if(!tg?.initData){box.textContent="Open CashNova in Telegram to view your submissions.";return;}
 try{
  const r=await fetch("/api/groups/mine",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
  const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"Unable to load submissions");
  if(!d.groups?.length){box.textContent="No group submissions yet.";return;}
  const h=document.createElement("b");h.textContent="Your submissions";box.append(h);
  d.groups.forEach(g=>{const row=document.createElement("div");row.className="my-group-row";const name=document.createElement("span");name.textContent=g.title;const state=document.createElement("small");state.textContent=g.status==="pending"?"Pending review":g.status;row.append(name,state);box.append(row);});
 }catch(e){box.textContent=String(e?.message||"Could not load submissions");}
}
document.getElementById("submitGroup").addEventListener("click",async()=>{
 const button=document.getElementById("submitGroup"),status=document.getElementById("submitStatus");
 if(!tg?.initData){status.textContent="Open CashNova from the official Telegram bot to submit a group.";return;}
 const title=document.getElementById("groupTitle").value.trim();
 const telegramLink=document.getElementById("groupLink").value.trim();
 const category=document.getElementById("groupCategory").value;
 const description=document.getElementById("groupDescription").value.trim();
 if(title.length<3||!telegramLink){status.textContent="Enter your group name and public Telegram link first.";return;}
 button.disabled=true;lastVerifiedAdYmid="";
 try{
  status.textContent="First, watch the promotion ad. Your group will submit only after Monetag verifies it.";
  const adResult=await showCashNovaAd("submitGroup","submitStatus","promote-group");
  if(adResult!=="valued"||!lastVerifiedAdYmid){
    if(adResult==="pending")status.textContent="Ad verification is still pending. Please wait and try again shortly.";
    return;
  }
  status.textContent="Ad verified. Submitting your group…";
  const payload={initData:tg.initData,title,telegramLink,category,description,adYmid:lastVerifiedAdYmid};
  const r=await fetch("/api/groups/submit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"Submission failed");
  status.textContent=d.channelNotified
    ?"✓ Submission successful! Your post is sent to CashNova Updates. Status: Pending review."
    :"✓ Submission saved! Channel alert could not be sent. Please contact CashNova support.";
  const check=document.getElementById("checkPromotion");
  if(check){check.href=d.submission?.telegram_link||telegramLink;check.hidden=false;}
  document.getElementById("groupTitle").value="";document.getElementById("groupLink").value="";document.getElementById("groupDescription").value="";
  await refreshMyGroups();
 }catch(e){status.textContent=String(e?.message||"Could not submit group. Please try again.");}
 finally{button.disabled=false;}
});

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
    const starEarnBalance=document.getElementById("starEarnBalance");
    if(starEarnBalance)starEarnBalance.textContent=String(w.wallet_stars ?? 0)+" ⭐";
    refreshReferralSummary();
  }catch(e){document.getElementById("balanceUsd").textContent="Unavailable";}
}
if(!tg?.initData){document.getElementById("telegramNotice").hidden=false;}
loadWallet();
setInterval(loadWallet,30000);

let adBusy=false;
let lastVerifiedAdYmid="";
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
      lastVerifiedAdYmid=ymid;
      const previousUsd=Number(currentWallet?.wallet_usd||0);
      await loadWallet();
      if(String(placement)==="stars-earning"){
        showStarReward();
        status.textContent="Ad verified. +1 CashNova Star credited.";
      }else if(String(placement)==="usd-earning"){
        const creditedUsd=Math.max(0,Number(currentWallet?.wallet_usd||0)-previousUsd);
        showUsdReward(creditedUsd);
        status.textContent="Ad verified. USD and INR reward credited. No Stars added.";
      }else{
        status.textContent="Ad verified successfully.";
      }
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
async function refreshReferralSummary(){
  if(!tg?.initData)return;
  try{
    const response=await fetch("/api/referrals/summary",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
    const data=await response.json();
    if(!response.ok||!data.ok)throw new Error("Referral details unavailable");
    document.getElementById("referralQualified").textContent=String(data.qualified);
    document.getElementById("referralPending").textContent=String(data.pending);
    document.getElementById("referralEarned").textContent="₹"+Number(data.earned_inr||0).toFixed(0);
    document.getElementById("referralStatus").textContent="Send your personal link. ₹20 is credited only after your invited friend completes the first verified ad.";
  }catch(e){
    document.getElementById("referralStatus").textContent="Referral details could not load. Refresh your wallet and try again.";
  }
}
document.getElementById("referralShare").addEventListener("click",()=>{
  const code=currentWallet?.referral_code;
  const status=document.getElementById("referralStatus");
  if(!code){status.textContent="Your referral link is not ready yet. Please refresh your wallet.";return;}
  const inviteLink="https://t.me/TheCashNovaBot/CashNova?startapp=ref_"+encodeURIComponent(code);
  const message="Join me on CashNova! Open the app using my invite link and complete your first verified ad. I earn ₹20 when your first ad is verified: "+inviteLink;
  const shareUrl="https://t.me/share/url?url="+encodeURIComponent(inviteLink)+"&text="+encodeURIComponent("Join me on CashNova! Open my invite link and complete your first verified ad.");
  status.textContent="Choose a Telegram chat or friend to send your personal referral link.";
  if(tg?.openTelegramLink)tg.openTelegramLink(shareUrl);
  else window.location.href=shareUrl;
});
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

let themeIndex=0;try{themeIndex=Number(localStorage.getItem("cashnova_theme")||"0");}catch(e){}
if(!Number.isInteger(themeIndex)||themeIndex<0||themeIndex>4)themeIndex=0;document.body.dataset.theme=String(themeIndex);

function showStarReward(){
  document.getElementById("starRewardToast")?.remove();
  const toast=document.createElement("div");
  toast.id="starRewardToast";
  toast.setAttribute("role","status");
  toast.innerHTML='<span class="gold-star">★</span><span><b>+1 Star</b><small>Reward added to your wallet</small></span>';
  document.body.appendChild(toast);
  setTimeout(()=>toast.remove(),3500);
}

function showUsdReward(amount){
  document.getElementById("starRewardToast")?.remove();
  const toast=document.createElement("div");
  toast.id="starRewardToast";
  toast.className="usd-reward-toast";
  toast.setAttribute("role","status");
  const credited=Number(amount);
  const label=Number.isFinite(credited)&&credited>0?"+$"+credited.toFixed(2):"USD Reward Added";
  toast.innerHTML='<span class="gold-star usd-coin">$</span><span><b>'+label+'</b><small>Verified reward added to your USD wallet</small></span>';
  document.body.appendChild(toast);
  setTimeout(()=>toast.remove(),3500);
}



/* Live activity from verified server records only */
const feed=document.createElement("section");feed.id="cashnovaLiveFeed";feed.className="cn-live";
feed.innerHTML='<div class="cn-live-head"><strong>🟡 Live Activity</strong><small>Real-time updates</small></div><div class="cn-events" role="status"></div>';
feed.hidden=true; // Activity is shown only in its dedicated dashboard, never on Home.
const list=feed.querySelector(".cn-events");let events=[],offset=0;
function maskActivityName(value){
 const raw=String(value||"CashNova user").trim();
 if(raw==="CashNova user")return raw;
 const first=raw.split(/\\s+/)[0];
 return first.length>3?first.slice(0,Math.min(5,first.length-1))+"***":first+"***";
}
function activityAge(value){
 if(!value)return "Recently";
 const d=new Date(value);if(Number.isNaN(d.getTime()))return "Recently";
 const seconds=Math.max(0,Math.floor((Date.now()-d.getTime())/1000));
 if(seconds<30)return "Just now";
 if(seconds<60)return seconds+"s ago";
 if(seconds<3600)return Math.floor(seconds/60)+" min ago";
 if(seconds<86400)return Math.floor(seconds/3600)+" hr ago";
 return d.toLocaleDateString();
}
function paintActivity(){
 list.replaceChildren();
 if(!events.length){list.textContent="No verified activity yet";return;}
 for(let i=0;i<Math.min(5,events.length);i++){
  const e=events[(offset+i)%events.length],kind=e.kind==="withdrawal"?"withdrawal":e.kind==="ad"?"ad":"star";
  const name=maskActivityName(e.name);
  const item=document.createElement("div");item.className="cn-live-event cn-"+kind;
  const icon=document.createElement("span");icon.className="cn-event-icon";icon.textContent=kind==="withdrawal"?"▣":kind==="ad"?"▶":"★";
  const avatar=document.createElement("span");avatar.className="cn-event-avatar";avatar.textContent=(String(e.name||"C").trim()[0]||"C").toUpperCase();
  const details=document.createElement("div");details.className="cn-event-details";
  const msg=document.createElement("span");msg.className="cn-event-message";
  msg.textContent=kind==="withdrawal"?name+" received $"+Number(e.amount||0).toFixed(2)+" payout successfully":kind==="ad"?name+" completed a verified ad":name+" earned 1 CashNova Star";
  const when=document.createElement("small");when.textContent=activityAge(e.created_at||e.timestamp||e.event_time||e.at);
  details.append(msg,when);
  const verified=document.createElement("span");verified.className="cn-verified";verified.textContent="✓";
  item.append(icon,avatar,details,verified);list.append(item);
 }
 offset=(offset+1)%events.length;
}
async function refreshLiveActivity(){
 if(!tg?.initData)return;
 try{const response=await fetch("/api/live-activity",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
 const data=await response.json();if(!response.ok||!data.ok)throw Error();
 events=Array.isArray(data.events)?data.events:[];paintActivity();if(typeof renderDashboardActivity==="function"&&dashboard.open&&document.getElementById("cnDashTitle").textContent==="Live Activity")renderDashboardActivity();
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
 if(label==="Settings"){settingsDashboard();nav.querySelectorAll("button").forEach(b=>b.classList.remove("active"));btn.classList.add("active");return;}
 if(target==="usd-panel")document.getElementById("homeWatch").click();
 else if(target==="profile-panel")document.getElementById("homeWallet").click();
 else if(target)document.getElementById(target).scrollIntoView({behavior:"smooth"});
 else window.scrollTo({top:0,behavior:"smooth"});
 nav.querySelectorAll("button").forEach(b=>b.classList.remove("active"));btn.classList.add("active");
 });nav.append(btn);});document.body.append(nav);nav.firstChild.classList.add("active");

// Star earning uses the same server-verified ad flow.
document.getElementById("withdrawStars").addEventListener("click",()=>{document.getElementById("starWithdrawStatus").textContent=!currentWallet?"Wallet unavailable. Open in Telegram.":Number(currentWallet.wallet_stars)>=25?"Minimum reached. Star payouts are not enabled yet.":"Minimum withdrawal: 25 Stars. Payouts are not enabled yet.";});
document.getElementById("earnStar").addEventListener("click",()=>showCashNovaAd("earnStar","starStatus","stars-earning"));


/* Wallet and activity dashboards */
const dashboard=document.createElement("dialog");
dashboard.id="cnDashboard";
dashboard.innerHTML='<div class="cn-dash-head"><h2 id="cnDashTitle"></h2><button type="button" id="cnDashClose" aria-label="Close">✕</button></div><div id="cnDashBody"></div>';
document.body.append(dashboard);
const dashStyle=document.createElement("style");
dashStyle.textContent=`
#cnDashboard{box-sizing:border-box;width:min(94vw,480px);max-height:85vh;overflow:auto;border:1px solid #a78bfa;border-radius:22px;padding:20px;background:#21173b;color:#fff;box-shadow:0 20px 70px #0008}
#cnDashboard::backdrop{background:#0009}
.cn-dash-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
#cnDashClose{border:0;border-radius:50%;background:#ffffff22;color:white;padding:9px 13px;cursor:pointer}
.cn-dash-card{background:#ffffff10;border:1px solid #ffffff25;border-radius:16px;padding:16px;margin:12px 0}
.cn-dash-card strong{display:block;font-size:26px;margin:6px 0}
.cn-dash-card small{display:block;color:#ddd0f7;margin:8px 0}
.cn-dash-card button{width:100%;border:0;border-radius:12px;padding:12px;background:#8855e8;color:white;font-weight:700;cursor:pointer}
.cn-dash-event{display:flex;gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid #ffffff25}
.cn-dash-avatar{width:40px;height:40px;flex:none;border-radius:50%;background:#7544ce;display:grid;place-items:center;font-weight:bold}
`;
document.head.append(dashStyle);
const dashBody=document.getElementById("cnDashBody");
document.getElementById("cnDashClose").onclick=()=>dashboard.close();
function openDashboard(title){document.getElementById("cnDashTitle").textContent=title;dashBody.replaceChildren();if(!dashboard.open)dashboard.showModal();}
async function loadWalletHistory(list,button){
 if(!list)return;list.replaceChildren();
 if(!tg?.initData){list.textContent="Open CashNova in Telegram to load transactions.";return;}
 if(button)button.disabled=true;const loading=document.createElement("small");loading.textContent="Loading recent transactions…";list.append(loading);
 try{
  const r=await fetch("/api/wallet/history",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
  const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"History unavailable");
  list.replaceChildren();if(!d.transactions?.length){list.textContent="No wallet transactions yet.";return;}
  d.transactions.forEach(tx=>{
   const row=document.createElement("div");row.className="cn-history-row";const left=document.createElement("div");
   const title=document.createElement("b");const labels={ad_reward:"Verified ad reward",stars_reward:"Star reward",referral_reward:"Referral reward",withdrawal_request:"Withdrawal request",withdrawal_paid:"Withdrawal paid",admin_adjustment:"Wallet adjustment",reversal:"Reward reversal"};title.textContent=labels[tx.transaction_type]||"Wallet transaction";
   const meta=document.createElement("small");const date=new Date(tx.created_at);meta.textContent=(Number.isNaN(date.getTime())?"":date.toLocaleString())+" · "+String(tx.status||"pending").toUpperCase();left.append(title,meta);
   const amount=document.createElement("strong"),n=Number(tx.amount||0);amount.textContent=tx.currency==="STARS"?(tx.transaction_type==="withdrawal_paid"?"−":"+")+n+" ⭐":(tx.transaction_type==="withdrawal_paid"?"−":"+")+(tx.currency==="INR"?"₹":"$")+n.toFixed(2);
   row.append(left,amount);list.append(row);
  });
 }catch(e){list.replaceChildren();list.textContent=String(e?.message||"Transaction history unavailable");}
 finally{if(button)button.disabled=false;}
}
function walletDashboard(){
 openDashboard("My Wallet");
 const cards=[["⭐ Star Balance","wallet_stars","25 Stars","Withdraw Stars"],["💵 Dollar Balance","wallet_usd","$5.00","Withdraw Dollars"],["🇮🇳 INR Balance","wallet_inr","₹500","Withdraw INR"]];
 cards.forEach(([label,key,min,action])=>{
  const card=document.createElement("div");card.className="cn-dash-card";
  const title=document.createElement("b");title.textContent=label;
  const amount=document.createElement("strong");amount.dataset.walletKey=key;
  const note=document.createElement("small");note.textContent="Minimum withdrawal: "+min;
  const btn=document.createElement("button");btn.textContent=action;
  const status=document.createElement("small");
  btn.onclick=()=>{status.textContent="Payouts are not enabled yet. Minimum withdrawal: "+min+".";};
  card.append(title,amount,note,btn,status);dashBody.append(card);
 });

 const historyCard=document.createElement("div");historyCard.className="cn-dash-card";
 const historyTitle=document.createElement("b");historyTitle.textContent="Recent Transactions";
 const historyRefresh=document.createElement("button");historyRefresh.textContent="↻ Refresh Transactions";
 const historyList=document.createElement("div");historyList.className="cn-history-list";
 historyRefresh.onclick=()=>loadWalletHistory(historyList,historyRefresh);
 historyCard.append(historyTitle,historyRefresh,historyList);dashBody.append(historyCard);
 updateDashWallet();loadWallet().then(updateDashWallet);loadWalletHistory(historyList,historyRefresh);
}
function updateDashWallet(){
 if(!dashboard.open||document.getElementById("cnDashTitle").textContent!=="My Wallet")return;
 dashBody.querySelectorAll("[data-wallet-key]").forEach(el=>{
  const k=el.dataset.walletKey,v=currentWallet?.[k];
  el.textContent=v==null?"Unavailable":k==="wallet_stars"?String(v)+" Stars":(k==="wallet_usd"?"$":"₹")+Number(v).toFixed(2);
 });
}
async function loadAdminGroupQueue(container,card){
 if(!tg?.initData){card.hidden=true;return;}
 try{
  const r=await fetch("/api/admin/groups/list",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
  if(r.status===403||r.status===401){card.hidden=true;return;}
  const d=await r.json();if(!r.ok||!d.ok)throw new Error(d.error||"Review queue unavailable");
  card.hidden=false;container.replaceChildren();
  if(!d.groups?.length){container.textContent="No pending group submissions.";return;}
  d.groups.forEach(group=>{
   const item=document.createElement("div");item.className="cn-admin-group";
   const title=document.createElement("b");title.textContent=group.title;
   const category=document.createElement("small");category.textContent=String(group.category||"Other")+" · "+new Date(group.created_at).toLocaleDateString();
   const description=document.createElement("p");description.textContent=group.description||"No description";
   const link=document.createElement("a");link.href=group.telegram_link;link.target="_blank";link.rel="noopener noreferrer";link.textContent="Open Telegram group ↗";
   const actions=document.createElement("div");actions.className="cn-admin-actions";
   const approve=document.createElement("button");approve.textContent="✓ Approve";approve.className="cn-admin-approve";
   const reject=document.createElement("button");reject.textContent="Reject";reject.className="cn-admin-reject";
   const status=document.createElement("small");
   async function review(decision,button){
    approve.disabled=true;reject.disabled=true;status.textContent="Saving review…";
    try{
     const response=await fetch("/api/admin/groups/review",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData,groupId:group.id,decision})});
     const result=await response.json();if(!response.ok||!result.ok)throw new Error(result.error||"Review failed");
     status.textContent=decision==="approved"?"Approved successfully.":"Rejected successfully.";
     item.remove();
     if(!container.children.length)container.textContent="No pending group submissions.";
    }catch(e){status.textContent=String(e?.message||"Could not save review");approve.disabled=false;reject.disabled=false;}
   }
   approve.onclick=()=>review("approved",approve);reject.onclick=()=>review("rejected",reject);
   actions.append(approve,reject);item.append(title,category,description,link,actions,status);container.append(item);
  });
 }catch(e){card.hidden=false;container.textContent=String(e?.message||"Review queue unavailable");}
}
async function ownerAnalytics(){
 const card=document.createElement("div");card.className="cn-dash-card";
 const heading=document.createElement("b");heading.textContent="CashNova Owner Admin";
 const content=document.createElement("div");const refresh=document.createElement("button");refresh.textContent="↻ Refresh analytics";
 card.append(heading,refresh,content);
 async function load(){
  try{
   const r=await fetch("/api/admin/analytics",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg?.initData})});
   if(!r.ok){card.remove();clearInterval(timer);return;}
   const {analytics:a}=await r.json();if(!a)throw Error("Unavailable");
   content.replaceChildren();
   const rows=[["App opens (tracked)",a.opens],["Unique app openers",a.unique_openers],["App opens today",a.opens_today],["Active openers today",a.active_today],["Total users",a.users],["New users today",a.new_today],["Verified ads",a.verified_ads],["Ads today",a.ads_today],["Ad viewers",a.ad_users],["Star Ads",a.ads_by_placement?.["stars-earning"]||0],["Dollar Ads",a.ads_by_placement?.["usd-earning"]||0],["Paid withdrawals",a.withdrawals],["Group submissions",a.groups]];
   for(const [k,v] of Object.entries(a.revenue||{}))rows.push(["Reported ad revenue "+k,v]);
   for(const [k,v] of Object.entries(a.rewards||{}))rows.push(["Approved/paid rewards "+k,v]);
   for(const [k,v] of rows){const line=document.createElement("p");line.textContent=k+": "+v;content.append(line);}
   const note=document.createElement("small");note.textContent="Updated "+new Date().toLocaleTimeString()+" · refreshes every 30 seconds";content.append(note);
  }catch(e){content.textContent="Analytics unavailable. Try again.";}
 }
 refresh.onclick=load;const timer=setInterval(()=>{if(!card.isConnected){clearInterval(timer);return;}load();},30000);
 dashBody.append(card);load();
}
function settingsDashboard(){
 openDashboard("Settings");const card=document.createElement("div");card.className="cn-dash-card";
 const themeTitle=document.createElement("b");themeTitle.textContent="App Color";
 const themeSelect=document.createElement("select");themeSelect.className="cn-settings-select";
 [["0","Sky Blue"],["1","Violet"],["2","Rose Pink"],["3","Teal"],["4","Amber"]].forEach(([v,l])=>{const o=document.createElement("option");o.value=v;o.textContent=l;themeSelect.append(o);});
 themeSelect.value=String(themeIndex);themeSelect.addEventListener("change",()=>{themeIndex=Number(themeSelect.value);document.body.dataset.theme=String(themeIndex);try{localStorage.setItem("cashnova_theme",String(themeIndex));}catch(e){}});
 const note=document.createElement("small");note.textContent="Your selected color stays saved on this device.";
 const toggleLabel=document.createElement("label");toggleLabel.className="cn-settings-toggle";const toggle=document.createElement("input");toggle.type="checkbox";try{toggle.checked=localStorage.getItem("cashnova_feedback")!=="off";}catch(e){toggle.checked=true;}
 toggle.addEventListener("change",()=>{try{localStorage.setItem("cashnova_feedback",toggle.checked?"on":"off");}catch(e){}});
 const toggleText=document.createElement("span");toggleText.textContent="Sound and vibration feedback";toggleLabel.append(toggle,toggleText);
 const refresh=document.createElement("button");refresh.textContent="↻ Refresh Wallet";const refreshStatus=document.createElement("small");refreshStatus.textContent="Balances refresh automatically every 30 seconds.";
 refresh.onclick=async()=>{refresh.disabled=true;refresh.textContent="Refreshing…";await loadWallet();refresh.disabled=false;refresh.textContent="↻ Refresh Wallet";refreshStatus.textContent=currentWallet?"Wallet refreshed just now.":"Wallet unavailable. Open in Telegram.";};
 const help=document.createElement("button");help.textContent="Open CashNova Telegram Bot";help.onclick=()=>{if(tg?.openTelegramLink)tg.openTelegramLink("https://t.me/TheCashNovaBot");else window.open("https://t.me/TheCashNovaBot","_blank","noopener");};
 card.append(themeTitle,themeSelect,note,toggleLabel,refresh,refreshStatus,help);dashBody.append(card);
 const adminCard=document.createElement("div");adminCard.className="cn-dash-card cn-admin-card";adminCard.hidden=true;
 const adminTitle=document.createElement("b");adminTitle.textContent="Group Review · Owner";
 const adminList=document.createElement("div");adminList.className="cn-admin-list";
 const adminRefresh=document.createElement("button");adminRefresh.textContent="↻ Refresh Review Queue";adminRefresh.onclick=()=>loadAdminGroupQueue(adminList,adminCard);
 ownerAnalytics();adminCard.append(adminTitle,adminRefresh,adminList);dashBody.append(adminCard);loadAdminGroupQueue(adminList,adminCard);
}
function activityDashboard(){
 openDashboard("Live Activity");
 const list=document.createElement("div");list.id="cnDashEvents";dashBody.append(list);
 window.renderDashboardActivity=function renderDashboardActivity(){
  list.replaceChildren();
  if(!events.length){list.textContent="No verified activity yet";return;}
  events.forEach(e=>{
   const kind=e.kind==="withdrawal"?"withdrawal":e.kind==="ad"?"ad":"star";
   const row=document.createElement("div");row.className="cn-dash-event cn-dash-"+kind;
   const name=typeof e.name==="string"&&e.name.trim()?e.name:"CashNova user";
   const avatar=document.createElement("span");avatar.className="cn-dash-avatar";avatar.textContent=name.charAt(0).toUpperCase();
   const detail=document.createElement("div");detail.className="cn-dash-event-details";
   const title=document.createElement("b");title.textContent=name;
   const msg=document.createElement("div");msg.className="cn-dash-event-message";
   msg.textContent=kind==="withdrawal"?"Paid successfully · "+(e.currency==="USD"?"$":"")+Number(e.amount||0).toFixed(2)+" "+(e.currency||"USD"):kind==="ad"?"Verified ad completed":"Star reward earned";
   const icon=document.createElement("span");icon.className="cn-dash-event-icon";icon.textContent=kind==="withdrawal"?"💸":kind==="ad"?"✓":"⭐";
   detail.append(title,msg);
   const time=e.created_at||e.timestamp||e.event_time||e.at;
   if(time){const d=new Date(time);if(!Number.isNaN(d.getTime())){const t=document.createElement("small");t.textContent=d.toLocaleString();detail.append(t);}}
   row.append(icon,avatar,detail);list.append(row);
  });
 }
 window.renderDashboardActivity();refreshLiveActivity();
}
document.getElementById("homeWallet").addEventListener("click",e=>{e.stopImmediatePropagation();walletDashboard();},true);
nav.querySelectorAll("button").forEach(b=>{
 const label=b.querySelector("small")?.textContent;
 if(label==="Activity")b.addEventListener("click",e=>{e.stopImmediatePropagation();activityDashboard();},true);
 if(label==="Wallet")b.addEventListener("click",e=>{e.stopImmediatePropagation();walletDashboard();},true);
});
setInterval(updateDashWallet,30000);




// Count one authenticated app open per page launch.
if(tg?.initData){fetch("/api/telegram/auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})}).catch(()=>{});}
