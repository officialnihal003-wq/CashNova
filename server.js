const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { startCashNovaNotifications } = require("./cashnova-telegram-notifications");

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "256kb" }));

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const APP_URL = process.env.MINI_APP_URL || "https://cashnova-o6z4.onrender.com";
const WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET || crypto.randomBytes(32).toString("hex");
const OWNER_TELEGRAM_ID = process.env.OWNER_TELEGRAM_ID;
const API = BOT_TOKEN ? `https://api.telegram.org/bot${BOT_TOKEN}` : null;

async function telegram(method, body) {
  if (!API) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  const response = await fetch(`${API}/${method}`, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.description || `Telegram API ${method} failed`);
  return data.result;
}

function verifyInitData(initData) {
  if (!BOT_TOKEN || typeof initData !== "string" || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;
  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = crypto.createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const calculated = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  const a = Buffer.from(calculated, "hex");
  const b = Buffer.from(hash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || Math.abs(Date.now() / 1000 - authDate) > 86400) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    return user && Number.isSafeInteger(user.id)
      ? { ...user, start_param: params.get("start_param") || "" }
      : null;
  } catch {
    return null;
  }
}


const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY;
async function db(path, options={}) {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("Database not configured");
  const response = await fetch((SUPABASE_URL.endsWith("/") ? SUPABASE_URL.slice(0,-1) : SUPABASE_URL) + "/rest/v1/" + path, {
    ...options, signal: options.signal || AbortSignal.timeout(15000), headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json", ...(options.headers || {}) }
  });
  if (!response.ok) throw new Error("Database request failed (" + response.status + ")");
  const body = await response.text();
  return body ? JSON.parse(body) : null;
}
app.post("/api/wallet", async (req,res) => {
  const user = verifyInitData(req.body?.initData);
  if (!user) return res.status(401).json({ok:false,error:"Open CashNova in Telegram"});
  try {
    const id=String(user.id);
    const referralCode=typeof req.body?.referralCode==="string"?req.body.referralCode:"";
    const referralSig=typeof req.body?.referralSig==="string"?req.body.referralSig:"";
    const expectedReferralSig=BOT_TOKEN&&/^[a-f0-9]{32}$/i.test(referralCode)
      ?crypto.createHmac("sha256",BOT_TOKEN).update("cashnova-ref:"+referralCode).digest("hex").slice(0,24)
      :"";
    const validReferral=expectedReferralSig&&/^[a-f0-9]{24}$/i.test(referralSig)&&
      crypto.timingSafeEqual(Buffer.from(expectedReferralSig),Buffer.from(referralSig));
    await db("rpc/cashnova_register_user",{
      method:"POST",
      body:JSON.stringify({
        p_user_id:id,
        p_username:user.username||null,
        p_first_name:user.first_name||"",
        p_referral_code:validReferral?referralCode:""
      })
    });
    const rows=await db("cashnova_users?telegram_user_id=eq."+id+"&select=wallet_usd,wallet_inr,wallet_stars,referral_code");
    if(!rows?.length) throw new Error("Wallet unavailable");
    res.json({ok:true,wallet:rows[0]});
  } catch(e) { console.error("Wallet:",e.message);res.status(503).json({ok:false,error:"Wallet unavailable"}); }
});

app.post("/api/referrals/summary", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user) return res.status(401).json({ok:false,error:"Open CashNova in Telegram"});
  try {
    const rows=await db("cashnova_referrals?referrer_id=eq."+String(user.id)+"&select=status,reward_inr");
    const referrals=Array.isArray(rows)?rows:[];
    const qualified=referrals.filter(x=>x.status==="qualified");
    const pending=referrals.filter(x=>x.status==="pending");
    const earned=qualified.reduce((sum,x)=>sum+Number(x.reward_inr||0),0);
    const users=await db("cashnova_users?telegram_user_id=eq."+String(user.id)+"&select=referral_code&limit=1");
    const code=users?.[0]?.referral_code||"";
    const signature=code&&BOT_TOKEN?crypto.createHmac("sha256",BOT_TOKEN).update("cashnova-ref:"+code).digest("hex").slice(0,24):"";
    const share_url=code&&signature?"https://t.me/TheCashNovaBot?start=ref_"+code+"_"+signature:"";
    return res.set("Cache-Control","no-store").json({
      ok:true,total:referrals.length,qualified:qualified.length,pending:pending.length,earned_inr:earned,share_url
    });
  } catch(e) {
    console.error("[Referral] summary lookup failed:",e.message);
    return res.status(503).json({ok:false,error:"Referral summary unavailable"});
  }
});

// Return only the signed-in Telegram user's own recent wallet ledger.
app.post("/api/wallet/history", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user) return res.status(401).json({ok:false,error:"Open CashNova in Telegram"});
  try {
    const rows=await db("cashnova_transactions?telegram_user_id=eq."+String(user.id)+
      "&select=currency,amount,transaction_type,status,note,created_at&order=created_at.desc&limit=20");
    return res.set("Cache-Control","no-store").json({ok:true,transactions:Array.isArray(rows)?rows:[]});
  } catch(e) {
    console.error("Wallet history:",e.message);
    return res.status(503).json({ok:false,error:"Transaction history unavailable"});
  }
});

// Group promotion is accepted only against a fresh, server-verified Monetag ad.
app.post("/api/groups/submit", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user) return res.status(401).json({ok:false,error:"Open CashNova in Telegram"});
  const title=typeof req.body?.title==="string"?req.body.title.trim():"";
  const telegramLink=typeof req.body?.telegramLink==="string"?req.body.telegramLink.trim():"";
  const category=typeof req.body?.category==="string"?req.body.category.trim():"";
  const description=typeof req.body?.description==="string"?req.body.description.trim():"";
  const adYmid=typeof req.body?.adYmid==="string"?req.body.adYmid:"";
  if(title.length<3||title.length>60) return res.status(400).json({ok:false,error:"Group name must be 3–60 characters"});
  if(description.length>280) return res.status(400).json({ok:false,error:"Description must be 280 characters or less"});
  if(!["community","education","earning","technology","entertainment","other"].includes(category))
    return res.status(400).json({ok:false,error:"Choose a valid category"});
  let parsed;
  try { parsed=new URL(telegramLink); } catch { return res.status(400).json({ok:false,error:"Enter a valid Telegram group link"}); }
  if(parsed.protocol!=="https:"||!["t.me","www.t.me","telegram.me","www.telegram.me"].includes(parsed.hostname.toLowerCase())||!parsed.pathname||parsed.pathname==="/")
    return res.status(400).json({ok:false,error:"Use a public https://t.me/ group or channel link"});
  if(readAdYmid(adYmid)!==String(user.id))
    return res.status(403).json({ok:false,error:"Watch and verify the promotion ad before submitting"});
  try {
    const id=String(user.id);
    await db("cashnova_users?on_conflict=telegram_user_id",{
      method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},
      body:JSON.stringify({telegram_user_id:id,username:user.username||null,first_name:user.first_name||"",referral_code:crypto.randomBytes(12).toString("hex")})
    });
    const since=new Date(Date.now()-24*60*60*1000).toISOString();
    const recent=await db("cashnova_groups?owner_telegram_user_id=eq."+id+"&created_at=gte."+encodeURIComponent(since)+"&select=id&limit=5");
    if(Array.isArray(recent)&&recent.length>=5) return res.status(429).json({ok:false,error:"You can submit up to 5 groups per 24 hours"});
    const rows=await db("rpc/cashnova_submit_group_after_ad",{
      method:"POST",headers:{Prefer:"return=representation"},
      body:JSON.stringify({p_user_id:id,p_ymid:adYmid,p_title:title,p_link:parsed.toString(),p_category:category,p_description:description})
    });
    const groupId=typeof rows==="string"?rows:(Array.isArray(rows)?rows[0]:rows);
    let channelNotified=false;
    const safe=value=>String(value||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    try {
      await telegram("sendMessage",{
        chat_id:"@CashNovaUpdates",
        text:"📢 <b>New Group Promotion Submission</b>\n\n"+
          "👤 <b>Submitted by:</b> "+safe(user.first_name||"CashNova user")+(user.username?" (@"+safe(user.username)+")":"")+"\n"+
          "🆔 <b>Telegram ID:</b> <code>"+id+"</code>\n"+
          "📌 <b>Name:</b> "+safe(title)+"\n"+
          "🏷 <b>Category:</b> "+safe(category)+"\n"+
          "📝 <b>Description:</b> "+safe(description||"Not provided")+"\n"+
          "⏳ <b>Status:</b> Pending review\n"+
          "🔗 <b>Submitted link:</b> "+safe(parsed.toString()),
        parse_mode:"HTML",
        reply_markup:{inline_keyboard:[[
          {text:"🔎 Check Submitted Group",url:parsed.toString()},
          {text:"🚀 Open CashNova",url:APP_URL}
        ]]}
      });
      channelNotified=true;
    } catch(notifyError) {
      console.error("CashNova Updates notification failed. Ensure bot is an admin of @CashNovaUpdates:",notifyError.message);
    }
    return res.status(201).json({ok:true,submission:{id:groupId,title,telegram_link:parsed.toString(),status:"pending"},channelNotified,message:"Submitted for review"});
  } catch(e) {
    console.error("Group submission:",e.message);
    if(String(e.message||"").includes("fresh verified promotion ad"))
      return res.status(403).json({ok:false,error:"This ad was already used or is not verified. Watch a new ad and try again."});
    return res.status(503).json({ok:false,error:"Could not save your group right now"});
  }
});
app.post("/api/groups/mine", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user) return res.status(401).json({ok:false,error:"Open CashNova in Telegram"});
  try {
    const rows=await db("cashnova_groups?owner_telegram_user_id=eq."+String(user.id)+
      "&select=id,title,category,status,created_at&order=created_at.desc&limit=10");
    return res.set("Cache-Control","no-store").json({ok:true,groups:Array.isArray(rows)?rows:[]});
  } catch(e) {
    console.error("My group submissions:",e.message);
    return res.status(503).json({ok:false,error:"Your submissions could not be loaded"});
  }
});


function makeAdYmid(userId) {
  const secret=process.env.MONETAG_POSTBACK_SECRET;
  if(!secret) throw new Error("MONETAG_POSTBACK_SECRET is not configured");
  const nonce=crypto.randomBytes(12).toString("hex");
  const base="u"+String(userId)+"_"+nonce;
  const signature=crypto.createHmac("sha256",secret).update(base).digest("hex").slice(0,32);
  return base+"_"+signature;
}
function readAdYmid(value) {
  const secret=process.env.MONETAG_POSTBACK_SECRET;
  const match=typeof value==="string"?value.match(/^u([0-9]{1,15})_([a-f0-9]{24})_([a-f0-9]{32})$/):null;
  if(!secret || !match) return null;
  const base="u"+match[1]+"_"+match[2];
  const expected=crypto.createHmac("sha256",secret).update(base).digest("hex").slice(0,32);
  const a=Buffer.from(expected),b=Buffer.from(match[3]);
  return a.length===b.length && crypto.timingSafeEqual(a,b) ? match[1] : null;
}
app.post("/api/ad-start", (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user) return res.status(401).json({ok:false,error:"Open CashNova in Telegram"});
  try { return res.json({ok:true,ymid:makeAdYmid(user.id)}); }
  catch(e) { return res.status(503).json({ok:false,error:"Ad verification is not configured"}); }
});

// Monetag server-to-server callback. The user ID is embedded in the server-validated ymid
// so the callback still works when Monetag cannot populate its optional telegram_id macro.
app.get("/api/monetag-postback", async (req,res) => {
  const secret=process.env.MONETAG_POSTBACK_SECRET;
  const supplied=typeof req.query.secret==="string"?req.query.secret:"";
  if(!secret || Buffer.byteLength(secret)!==Buffer.byteLength(supplied) ||
     !crypto.timingSafeEqual(Buffer.from(secret),Buffer.from(supplied))) {
    console.warn("[Monetag] rejected postback: invalid secret");
    return res.sendStatus(403);
  }
  const q=req.query;
  const userId=readAdYmid(q.ymid);
  if(q.zone_id!=="12545119" || q.event_type!=="impression" ||
     !["valued","non_valued"].includes(q.reward_event_type) || !userId) {
    console.warn("[Monetag] rejected postback: invalid event parameters");
    return res.sendStatus(400);
  }
  if(typeof q.telegram_id==="string" && q.telegram_id!=="" && q.telegram_id!==userId) {
    console.warn("[Monetag] rejected postback: Telegram ID mismatch");
    return res.sendStatus(400);
  }
  const price=Number(q.estimated_price);
  if(!Number.isFinite(price)||price<0) return res.sendStatus(400);
  try {
    const payload={event_type:q.event_type,reward_event_type:q.reward_event_type,ymid:q.ymid,request_var:typeof q.request_var==="string"?q.request_var.slice(0,100):"",sub_zone_id:typeof q.sub_zone_id==="string"?q.sub_zone_id.slice(0,30):""};
    if(q.reward_event_type==="valued"){
      const result=await db("rpc/cashnova_credit_monetag_ad",{method:"POST",body:JSON.stringify({
        p_user_id:userId,p_ymid:q.ymid,p_estimated_price:price,p_raw_payload:payload
      })});
      console.log("[Monetag] valued reward processed:",JSON.stringify(result));
    }else{
      await db("cashnova_ad_events",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=minimal"},body:JSON.stringify({
        telegram_user_id:userId,provider:"monetag",provider_event_id:q.ymid,
        ad_unit:q.zone_id,reward_amount:0,revenue_amount:price,verified:false,raw_payload:payload
      })});
      console.log("[Monetag] non-valued event recorded; no wallet reward");
    }
    return res.sendStatus(200);
  } catch(e) {
    console.error("[Monetag] postback processing failed:",e.message);
    return res.sendStatus(503);
  }
});

app.post("/api/link-share/progress", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user) return res.status(401).json({ok:false,error:"Open CashNova in Telegram"});
  const stages=["link-share-group-1","link-share-group-2","link-share-whatsapp","link-share-telegram","link-share-updates"];
  try {
    const progress={};
    for(const stage of stages){
      const rows=await db("cashnova_ad_events?telegram_user_id=eq."+String(user.id)+"&provider=eq.monetag&verified=eq.true&raw_payload->>request_var=eq."+encodeURIComponent(stage)+"&select=provider_event_id&limit=1");
      progress[stage]=Boolean(rows?.length);
    }
    return res.json({ok:true,progress});
  } catch(e) {
    console.error("[Link Share] progress lookup failed:",e.message);
    return res.status(503).json({ok:false,error:"Link Share progress unavailable"});
  }
});

app.post("/api/ad-status", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  const ymid=typeof req.body?.ymid==="string"?req.body.ymid:"";
  if(!user) return res.status(401).json({ok:false,error:"Open CashNova in Telegram"});
  if(readAdYmid(ymid)!==String(user.id)) return res.status(400).json({ok:false,error:"Invalid ad reference"});
  try {
    const rows=await db("cashnova_ad_events?provider=eq.monetag&provider_event_id=eq."+encodeURIComponent(ymid)+"&telegram_user_id=eq."+String(user.id)+"&select=verified,revenue_amount,raw_payload,created_at&limit=1");
    if(!rows?.length) return res.json({ok:true,status:"pending"});
    const event=rows[0];
    return res.json({ok:true,status:event.verified?"valued":"non_valued",revenue:event.revenue_amount,created_at:event.created_at});
  } catch(e) {
    console.error("[Ad status] lookup failed:",e.message);
    return res.status(503).json({ok:false,error:"Ad status unavailable"});
  }
});


const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const nihalAiRate = new Map();
const CASHNOVA_AI_KNOWLEDGE = `
You are Nihal AI, the helpful assistant inside CashNova. Answer naturally in the user's language (Hindi/Hinglish/English).
ABOUT THE PRODUCT:
- CashNova is a Telegram Mini App for rewards, verified ad earning, Stars, Link Share Groups, Promote Your Group, wallet and activity.
- Users should open CashNova from its official Telegram bot to use authenticated wallet, ads and account features.
- Monetag rewards are credited only after a server-verified valued callback. USD earning ads credit $0.11 and ₹10; Star earning ads credit 1 CashNova Star only. Other verified ad placements credit USD and INR only. Ad availability and actual revenue are not guaranteed.
- Link Share destinations unlock step-by-step only after the relevant ad is verified. Users must tap the unlocked button to open a destination.
- Promote Your Group: submit a public Telegram group/channel after watching a verified promotion ad. Submissions enter pending review; they are not automatically approved. Up to 5 submissions per 24 hours. A channel notification is attempted in CashNova Updates.
- Live Activity displays only genuine verified ad events and actual paid withdrawals. Never invent users, earnings, Stars, views, or withdrawals.
- IMPORTANT: Withdrawals/payouts are currently NOT enabled. Never claim a withdrawal was processed or promise a payout date. If asked, explain this clearly.
- CashNova support/update channel: https://t.me/CashNovaUpdates
- If asked about app owner/developer: CashNova is operated by its project owner/developer, Nihal. Do not invent private details, phone numbers, address, biography, income, or personal facts. Say you only know the public project information provided here.
- If asked about Nihal AI: it is the assistant brand integrated into CashNova to help users with CashNova and general questions. Do not claim access to private user data or account balances.
RULES:
- Be accurate, concise, friendly, and helpful. Do not fabricate features, policy, personal facts, or payment status.
- For account-specific balance, ad verification, submission status, or support issues, explain that you cannot inspect their private account in this chat and guide them to the relevant CashNova screen or official update channel.
- For unrelated general questions, answer normally using your general knowledge. If unsure or information may be current, say so.
- Never ask for passwords, OTPs, Telegram login codes, API keys, or payment credentials.
`;
app.post("/api/nihal-ai/chat", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user) return res.status(401).json({ok:false,error:"CashNova ko official Telegram bot se open karein."});
  const message=typeof req.body?.message==="string"?req.body.message.trim():"";
  if(!message||message.length>1200) return res.status(400).json({ok:false,error:"Message 1–1200 characters ka hona chahiye."});
  const now=Date.now(),key=String(user.id),recent=(nihalAiRate.get(key)||[]).filter(t=>now-t<60000);
  if(recent.length>=12) return res.status(429).json({ok:false,error:"Thoda wait karein. Aap 1 minute mein 12 messages bhej sakte hain."});
  recent.push(now);nihalAiRate.set(key,recent);
  if(!GEMINI_API_KEY) return res.status(503).json({ok:false,error:"Nihal AI abhi connect ho raha hai. Thodi der baad dobara try karein."});
  const history=Array.isArray(req.body?.history)?req.body.history.slice(-8).map(item=>({
    role:item?.role==="model"?"model":"user",
    parts:[{text:String(item?.text||"").slice(0,1200)}]
  })).filter(item=>item.parts[0].text):[];
  try{
    const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key="+encodeURIComponent(GEMINI_API_KEY),{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({
        systemInstruction:{parts:[{text:CASHNOVA_AI_KNOWLEDGE}]},
        contents:[...history,{role:"user",parts:[{text:message}]}],
        generationConfig:{temperature:0.45,maxOutputTokens:700}
      }),
      signal:AbortSignal.timeout(25000)
    });
    const data=await response.json();
    if(!response.ok) throw new Error(data?.error?.message||"AI provider request failed");
    const answer=(data?.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join("").trim();
    if(!answer) throw new Error("AI returned an empty response");
    return res.set("Cache-Control","no-store").json({ok:true,answer});
  }catch(e){
    console.error("[Nihal AI] request failed:",e.message);
    return res.status(502).json({ok:false,error:"Nihal AI ka response abhi nahi aa paaya. Please thodi der baad try karein."});
  }
});

app.get("/health", (_req, res) => res.json({ ok: true, app: "CashNova", botConfigured: Boolean(BOT_TOKEN) }));

app.post("/api/telegram/auth", async (req, res) => {
  const user = verifyInitData(req.body?.initData);
  if (!user) return res.status(401).json({ ok: false, error: "Invalid or expired Telegram session" });
  try { await db("cashnova_app_opens", {method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({telegram_user_id:String(user.id)})}); } catch(e) { console.error("App open tracking:",e.message); }
  res.json({
    ok: true,
    user: { id: user.id, first_name: user.first_name || "", username: user.username || null }
  });
});

app.post("/api/admin/auth", (req, res) => {
  const user = verifyInitData(req.body?.initData);
  if (!user) return res.status(401).json({ ok: false, error: "Invalid or expired Telegram session" });
  if (!OWNER_TELEGRAM_ID || String(user.id) !== String(OWNER_TELEGRAM_ID)) {
    return res.status(403).json({ ok: false, error: "Owner access only" });
  }
  res.json({ ok: true, isOwner: true, user: { id: user.id, first_name: user.first_name || "", username: user.username || null } });
});


app.post("/api/admin/groups/list", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user) return res.status(401).json({ok:false,error:"Invalid Telegram session"});
  if(!OWNER_TELEGRAM_ID||String(user.id)!==String(OWNER_TELEGRAM_ID))
    return res.status(403).json({ok:false,error:"Owner access only"});
  try {
    const groups=await db("cashnova_groups?status=eq.pending&select=id,title,telegram_link,category,description,created_at&order=created_at.asc&limit=50");
    return res.set("Cache-Control","no-store").json({ok:true,groups:Array.isArray(groups)?groups:[]});
  } catch(e) {
    console.error("Admin group queue:",e.message);
    return res.status(503).json({ok:false,error:"Review queue unavailable"});
  }
});

app.post("/api/admin/groups/review", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user) return res.status(401).json({ok:false,error:"Invalid Telegram session"});
  if(!OWNER_TELEGRAM_ID||String(user.id)!==String(OWNER_TELEGRAM_ID))
    return res.status(403).json({ok:false,error:"Owner access only"});
  const groupId=typeof req.body?.groupId==="string"?req.body.groupId:"";
  const decision=req.body?.decision;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(groupId)||!["approved","rejected"].includes(decision))
    return res.status(400).json({ok:false,error:"Invalid review request"});
  try {
    const rows=await db("cashnova_groups?id=eq."+encodeURIComponent(groupId)+"&status=eq.pending",{
      method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status:decision})
    });
    if(!rows?.length) return res.status(409).json({ok:false,error:"This submission was already reviewed"});
    try {
      await db("cashnova_audit_log",{method:"POST",headers:{Prefer:"return=minimal"},body:JSON.stringify({
        actor_telegram_user_id:String(user.id),action:"group_"+decision,target_type:"group",target_id:groupId,
        details:{title:rows[0].title}
      })});
    } catch(auditError) { console.warn("Group review audit log failed:",auditError.message); }
    return res.json({ok:true,status:decision});
  } catch(e) {
    console.error("Admin group review:",e.message);
    return res.status(503).json({ok:false,error:"Could not update group status"});
  }
});

app.post("/api/telegram/webhook", async (req, res) => {
  if (req.get("X-Telegram-Bot-Api-Secret-Token") !== WEBHOOK_SECRET) {
    return res.sendStatus(401);
  }
  res.sendStatus(200);
  const message = req.body?.message;
  const chatId = message?.chat?.id;
  const text = message?.text || "";
  if (chatId && /^\/admin(?:@\w+)?(?:\s|$)/i.test(text)) {
    if (message.chat.type !== "private" || !OWNER_TELEGRAM_ID || String(message.from?.id) !== String(OWNER_TELEGRAM_ID)) return;
    try {
      const a = await db("rpc/cashnova_owner_analytics",{method:"POST",body:"{}"});
      const o = await db("rpc/cashnova_open_analytics",{method:"POST",body:"{}"});
      const v = {...a,...o};
      const n = x => x == null ? "Unavailable" : String(x);
      const lines = ["CashNova • Owner Admin", "",
        "Total users: "+n(v.users), "New users today: "+n(v.new_today),
        "App opens: "+n(v.opens), "Unique openers: "+n(v.unique_openers),
        "Active today: "+n(v.active_today), "Verified ads: "+n(v.verified_ads),
        "Ads today: "+n(v.ads_today), "Ad viewers: "+n(v.ad_users),
        "Star ads: "+n(v.ads_by_placement?.["stars-earning"]),
        "Dollar ads: "+n(v.ads_by_placement?.["usd-earning"]),
        "Paid withdrawals: "+n(v.withdrawals), "Group submissions: "+n(v.groups)];
      for (const [k,val] of Object.entries(v.revenue||{})) lines.push("Reported revenue "+k+": "+n(val));
      for (const [k,val] of Object.entries(v.rewards||{})) lines.push("Rewards "+k+": "+n(val));
      lines.push("", "Use /admin to refresh. Open CashNova → Settings for group review.");
      await telegram("sendMessage",{chat_id:chatId,text:lines.join("\n"),reply_markup:{inline_keyboard:[[{text:"Open CashNova",web_app:{url:APP_URL}}]]}});
    } catch(e) {
      console.error("Owner bot dashboard:",e.message);
      await telegram("sendMessage",{chat_id:chatId,text:"Admin analytics unavailable. Please try /admin again."}).catch(()=>{});
    }
    return;
  }
  if (chatId && text.startsWith("/start")) {
    try {
      const referralMatch=text.match(/^\/start(?:@\w+)?\s+ref_([a-f0-9]{32})_([a-f0-9]{24})$/i);
      let appUrl=APP_URL;
      let welcome="Welcome to CashNova!\n\nOpen the app to explore rewards, Telegram Stars, group sharing and your wallet. Rewards are credited only after verified actions.";
      if(referralMatch&&BOT_TOKEN){
        const code=referralMatch[1].toLowerCase();
        const supplied=referralMatch[2].toLowerCase();
        const expected=crypto.createHmac("sha256",BOT_TOKEN).update("cashnova-ref:"+code).digest("hex").slice(0,24);
        if(crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(supplied))){
          const target=new URL(APP_URL);
          target.searchParams.set("ref",code);
          target.searchParams.set("sig",supplied);
          appUrl=target.toString();
          welcome="You opened CashNova with a friend's invite!\n\nOpen the app and complete your first verified ad. Your friend will receive ₹20 after verification.";
        }
      }
      await telegram("sendMessage", {
        chat_id: chatId,
        text: welcome,
        reply_markup: {
          inline_keyboard: [
            [{ text: "🚀 Open CashNova", web_app: { url: appUrl } }],
            [{ text: "📢 Transactions & Updates", url: "https://t.me/CashNovaUpdates" }]
          ]
        }
      });
    } catch (error) {
      console.error("Telegram reply failed:", error.message);
    }
  }
});

app.post("/api/live-activity", async (req,res) => {
  if(!verifyInitData(req.body?.initData)) return res.status(401).json({ok:false});
  try {
    const events=await db("rpc/cashnova_live_activity",{method:"POST",body:"{}"});
    res.set("Cache-Control","no-store").json({ok:true,events:Array.isArray(events)?events:[]});
  } catch(e){res.status(503).json({ok:false});}
});

// Owner analytics: uses the existing verified Telegram owner session.
app.post("/api/admin/analytics", async (req,res) => {
  const user=verifyInitData(req.body?.initData);
  if(!user || !OWNER_TELEGRAM_ID || String(user.id)!==String(OWNER_TELEGRAM_ID))
    return res.status(403).json({ok:false,error:"Owner access only"});
  try {
    const result=await db("rpc/cashnova_owner_analytics",{method:"POST",body:"{}"});
    const opens=await db("rpc/cashnova_open_analytics",{method:"POST",body:"{}"});
    return res.set("Cache-Control","no-store").json({ok:true,analytics:{...result,...opens}});
  } catch(e){return res.status(503).json({ok:false,error:"Analytics unavailable"});}
});

app.use(express.static(path.join(__dirname, "public")));

const port = process.env.PORT || 3000;
app.listen(port, "0.0.0.0", async () => {
  console.log(`CashNova running on ${port}`);
  if (BOT_TOKEN && SUPABASE_URL && SUPABASE_KEY) {
    startCashNovaNotifications({ db, telegram });
    console.log("CashNova Telegram earning notification worker started");
  }
  if (!BOT_TOKEN) {
    console.error("Telegram bot is not connected: TELEGRAM_BOT_TOKEN missing");
    return;
  }
  try {
    const webhookUrl = `${APP_URL.replace(/\/$/, "")}/api/telegram/webhook`;
    await telegram("setWebhook", {
      url: webhookUrl,
      secret_token: WEBHOOK_SECRET,
      allowed_updates: ["message"]
    });
    await telegram("setChatMenuButton", {
      menu_button: {
        type: "web_app",
        text: "Open CashNova",
        web_app: { url: APP_URL }
      }
    });
    console.log("Telegram webhook and Mini App menu button configured");
  } catch (error) {
    console.error("Telegram setup failed:", error.message);
  }
});
