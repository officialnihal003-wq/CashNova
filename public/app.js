const tg=window.Telegram?.WebApp;
if(tg){tg.ready();tg.expand();}
let audio;
function tap(){
  try{
    const C=window.AudioContext||window.webkitAudioContext;
    if(C){audio=audio||new C();if(audio.state==="suspended")audio.resume().catch(()=>{});
      const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;
      o.type="sine";o.frequency.setValueAtTime(660,t);o.frequency.exponentialRampToValueAtTime(440,t+.07);
      g.gain.setValueAtTime(.045,t);g.gain.exponentialRampToValueAtTime(.001,t+.09);
      o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.1);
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
  if(typeof window.show_12545119!=="function"){status.textContent="Ad SDK is loading or unavailable. Please try again.";return;}
  adBusy=true;button.disabled=true;status.textContent="Loading ad…";
  try{
    const eventId=typeof crypto.randomUUID==="function"?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
    const result=await window.show_12545119({type:"end",ymid:eventId,requestVar:placement});
    status.textContent=result?.reward_event_type==="valued"
      ?"Ad view reported. Reward or link unlock awaits server verification and activation."
      :"Ad closed without a confirmed rewarded view.";
  }catch(e){status.textContent="No ad available or ad failed. Please try again later.";}
  finally{adBusy=false;button.disabled=false;}
}
document.getElementById("watchAd").addEventListener("click",()=>showCashNovaAd("watchAd","adStatus","usd-earning"));
document.getElementById("unlockLinks").addEventListener("click",()=>showCashNovaAd("unlockLinks","linkStatus","group-link"));
