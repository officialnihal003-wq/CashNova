document.querySelectorAll(".feature-toggle").forEach(button=>{button.addEventListener("click",()=>{const panel=document.getElementById(button.getAttribute("aria-controls"));const opening=button.getAttribute("aria-expanded")!=="true";button.setAttribute("aria-expanded",String(opening));panel.hidden=!opening;});});
const tg=window.Telegram?.WebApp;if(tg){tg.ready();tg.expand();}
document.getElementById("submitGroup").addEventListener("click",()=>{document.getElementById("submitStatus").textContent="Demo only — connect a secure backend to accept group submissions.";});

document.getElementById("watchAd").addEventListener("click",()=>{document.getElementById("adStatus").textContent="Ads are not available yet. Reward rate is proposed, not guaranteed.";});
document.getElementById("withdraw").addEventListener("click",()=>{document.getElementById("withdrawStatus").textContent="Withdrawals are not enabled yet. Minimum $5.00.";});
