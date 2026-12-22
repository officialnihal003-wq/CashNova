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
const adCache=new Map();
function newAdId(){
  if(window.crypto?.randomUUID)return crypto.randomUUID();
  if(window.crypto?.getRandomValues)return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
  throw new Error("Secure ad session unavailable. Open in Telegram.");
}
async function waitForAdSdk(){
  for(let i=0;i<40;i++){
    if(typeof window.show_12545119==="function")return window.show_12545119;
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw new Error("Monetag SDK could not load. Check your connection and reopen the app.");
}
async function preloadAd(placement){
  if(adCache.has(placement))return adCache.get(placement);
  const promise=(async()=>{
    const show=await waitForAdSdk(),ymid=newAdId();
    await show({type:"preload",ymid,requestVar:placement});
    return {show,ymid};
  })();
  adCache.set(placement,promise);
  try{return await promise;}catch(e){adCache.delete(placement);throw e;}
}
async function showCashNovaAd(buttonId,statusId,placement){
  const button=document.getElementById(buttonId),status=document.getElementById(statusId);
  if(adBusy)return;
  if(!tg?.initData){status.textContent="Open the official bot in Telegram, then tap Open CashNova to watch ads."; const link=document.createElement("a");link.href="https://t.me/TheCashNovaBot";link.textContent=" Open CashNova Bot ↗";link.target="_blank";link.rel="noopener";status.appendChild(link);return;}
  adBusy=true;button.disabled=true;status.textContent="Loading ad…";
  try{
    const {show,ymid}=await preloadAd(placement);
    adCache.delete(placement);
    status.textContent="Opening ad…";
    const result=await show({ymid,requestVar:placement});
    status.textContent=result?.reward_event_type==="valued"
      ?"Ad confirmed by Monetag. Reward awaits server verification."
      :"Ad closed without a confirmed rewarded view.";
  }catch(e){
    adCache.delete(placement);
    const msg=String(e?.message||e||"");
    status.textContent=/empty feed|no feed/i.test(msg)?"No ads available right now. Try again later.":"Ad unavailable: "+(msg||"Please try again later.");
  }finally{adBusy=false;button.disabled=false;}
}
document.getElementById("watchAd").addEventListener("click",()=>showCashNovaAd("watchAd","adStatus","usd-earning"));
document.getElementById("unlockLinks").addEventListener("click",()=>showCashNovaAd("unlockLinks","linkStatus","group-link"));

let themeIndex=0;
function rotateTheme(){themeIndex=(themeIndex+1)%5;document.body.dataset.theme=String(themeIndex);}
document.body.dataset.theme="0";
setInterval(rotateTheme,4500);
