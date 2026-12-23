
const CHANNEL = "@CashNovaUpdates";

function formatNotice(type, payload) {
  const name = String(payload?.name || "A***").slice(0, 24);
  if (type === "earning") {
    if (Number(payload?.stars) > 0) {
      return "⭐ CashNova Star Earning!\n\n👤 User: " + name +
        "\n🎁 Earned: " + Number(payload.stars) + " Star(s)" +
        "\n✅ Monetag verified";
    }
    return "💰 CashNova Earning Update!\n\n👤 User: " + name +
      "\n💵 Earned: ₹" + Number(payload?.inr || 0).toFixed(2) +
      " + $" + Number(payload?.usd || 0).toFixed(2) +
      "\n✅ Monetag verified";
  }
  if (type === "referral") {
    return "🤝 CashNova Referral Successful!\n\n👤 Referrer: " + name +
      "\n🎉 Invited user: " + String(payload?.invited || "A***").slice(0, 24) +
      "\n💰 Referral reward: ₹" + Number(payload?.reward_inr || 0).toFixed(2) +
      "\n✅ First verified ad completed";
  }
  if (type === "withdrawal") {
    return "🏦 CashNova Withdrawal Paid!\n\n👤 User: " + name +
      "\n💸 Amount: $" + Number(payload?.amount_usd || 0).toFixed(2) +
      "\n✅ Payment marked as paid";
  }
  throw new Error("Unknown CashNova notification type");
}

function startCashNovaNotifications({ db, telegram }) {
  let running = false;
  async function flush() {
    if (running) return;
    running = true;
    try {
      const rows = await db(
        "cashnova_telegram_outbox?sent_at=is.null&next_attempt_at=lte." +
        encodeURIComponent(new Date().toISOString()) +
        "&select=id,event_type,payload,attempts&order=id.asc&limit=20"
      );
      for (const row of Array.isArray(rows) ? rows : []) {
        try {
          await telegram("sendMessage", {
            chat_id: CHANNEL,
            text: formatNotice(row.event_type, row.payload)
          });
          await db("cashnova_telegram_outbox?id=eq." + encodeURIComponent(row.id) + "&sent_at=is.null", {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({ sent_at: new Date().toISOString(), last_error: null })
          });
        } catch (error) {
          const attempts = Number(row.attempts || 0) + 1;
          const delaySeconds = Math.min(3600, 15 * Math.pow(2, Math.min(attempts, 8)));
          await db("cashnova_telegram_outbox?id=eq." + encodeURIComponent(row.id) + "&sent_at=is.null", {
            method: "PATCH",
            headers: { Prefer: "return=minimal" },
            body: JSON.stringify({
              attempts,
              next_attempt_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
              last_error: String(error?.message || error).slice(0, 300)
            })
          }).catch(updateError => console.error("[CashNova notifications] retry state failed:", updateError.message));
          console.error("[CashNova notifications] delivery failed:", error.message);
        }
      }
    } catch (error) {
      console.error("[CashNova notifications] outbox poll failed:", error.message);
    } finally {
      running = false;
    }
  }
  const timer = setInterval(flush, 5000);
  if (typeof timer.unref === "function") timer.unref();
  flush();
  return () => clearInterval(timer);
}

module.exports = { startCashNovaNotifications };
