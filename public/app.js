document.querySelectorAll(".feature-toggle").forEach(button=>{button.addEventListener("click",()=>{const panel=document.getElementById(button.getAttribute("aria-controls"));const opening=button.getAttribute("aria-expanded")!=="true";button.setAttribute("aria-expanded",String(opening));panel.hidden=!opening;});});
const tg=window.Telegram?.WebApp;if(tg){tg.ready();tg.expand();}
document.getElementById("submitGroup").addEventListener("click",()=>{document.getElementById("submitStatus").textContent="Demo only — connect a secure backend to accept group submissions.";});
