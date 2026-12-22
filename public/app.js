const tg=window.Telegram?.WebApp;
if(tg){tg.ready();tg.expand();}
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
loadWallet();

let adBusy=false;
async function showCashNovaAd(buttonId,statusId,placement){
  const button=document.getElementById(buttonId), status=document.getElementById(statusId);
  if(adBusy)return;
  if(!tg?.initData){status.textContent="Open CashNova inside Telegram to watch ads.";return;}
  if(typeof window.show_12545119!=="function"){status.textContent="Monetag SDK could not load. Reopen the mini app and try again.";return;}
  adBusy=true;button.disabled=true;status.textContent="Loading ad…";
  try{
    const eventId=typeof crypto.randomUUID==="function"?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
    const result=await window.show_12545119({ymid:eventId,requestVar:placement});
    status.textContent=result?.reward_event_type==="valued"
      ?"Ad view reported. Reward or link unlock awaits server verification and activation."
      :"Ad closed without a confirmed rewarded view.";
  }catch(e){status.textContent="Ad unavailable: "+(e?.message||"Please try again later.");}
  finally{adBusy=false;button.disabled=false;}
}
document.getElementById("watchAd").addEventListener("click",()=>showCashNovaAd("watchAd","adStatus","usd-earning"));
document.getElementById("unlockLinks").addEventListener("click",()=>showCashNovaAd("unlockLinks","linkStatus","group-link"));

let themeIndex=0;
function rotateTheme(){themeIndex=(themeIndex+1)%5;document.body.dataset.theme=String(themeIndex);}
document.body.dataset.theme="0";
setInterval(rotateTheme,4500);
