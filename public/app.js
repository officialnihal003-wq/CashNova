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

document.getElementById("withdraw").addEventListener("click",()=>{document.getElementById("withdrawStatus").textContent="Withdrawals are not enabled yet. Minimum $5.00.";});


async function loadWallet(){
  if(!tg?.initData){document.getElementById("balanceUsd").textContent="Open in Telegram";return;}
  try{
    const response=await fetch("/api/wallet",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({initData:tg.initData})});
    const data=await response.json();if(!response.ok||!data.ok)throw new Error("Wallet unavailable");
    const w=data.wallet, usd="$"+Number(w.wallet_usd).toFixed(2);
    document.getElementById("balanceUsd").textContent=usd;
    document.getElementById("walletUsd").textContent=usd;
    document.getElementById("walletInr").textContent="₹"+Number(w.wallet_inr).toFixed(2);
    document.getElementById("walletStars").textContent=String(w.wallet_stars);
  }catch(e){document.getElementById("balanceUsd").textContent="Unavailable";}
}
if(!tg?.initData){document.getElementById("telegramNotice").hidden=false;}
loadWallet();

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
      return;
    }
    status.textContent="Ad finished. Checking Monetag's server confirmation…";
    const verified=await waitForServerAdStatus(ymid);
    if(verified.status==="valued"){
      await loadWallet();
      status.textContent="Reward credited: $0.11 (about ₹10). Your wallet has been updated.";
    }else if(verified.status==="non_valued"){
      status.textContent="Monetag marked this ad non-valued. No reward is due for this view.";
    }else{
      status.textContent="Ad completed. Reward pending provider verification. You can check again shortly.";
    }
  }catch(e){
    status.textContent="Ad unavailable or not verified: "+String(e?.message||e||"Please try again later.");
  }finally{adBusy=false;button.disabled=false;}
}
document.getElementById("watchAd").addEventListener("click",()=>showCashNovaAd("watchAd","adStatus","usd-earning"));
document.getElementById("unlockLinks").addEventListener("click",()=>showCashNovaAd("unlockLinks","linkStatus","group-link"));

let themeIndex=0;
function rotateTheme(){themeIndex=(themeIndex+1)%5;document.body.dataset.theme=String(themeIndex);}
document.body.dataset.theme="0";
setInterval(rotateTheme,4500);
