import webpush from "npm:web-push@3.6.7";

export function initPush(pub: string, priv: string): boolean {
  if (!pub || !priv) return false;
  webpush.setVapidDetails("mailto:contact@alkamil.app", pub, priv);
  return true;
}

export async function sendPush(
  sub: { endpoint: string; p256dh: string; auth: string },
  payload: unknown
): Promise<"ok" | "gone" | "err"> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload)
    );
    return "ok";
  } catch (e) {
    const code = Number((e as { statusCode?: number })?.statusCode ?? 0);
    return code === 404 || code === 410 ? "gone" : "err";
  }
}

export async function sendWA(
  phone: string,
  text: string,
  isReleaseQuestion: boolean,
  token?: string,
  phoneNumberId?: string
): Promise<boolean> {
  if (!token || !phoneNumberId) return false;
  const to = phone.replace(/[^0-9]/g, "");
  if (to.length < 8) return false;

  const body = isReleaseQuestion
    ? {
        messaging_product: "whatsapp",
        to,
        type: "interactive",
        interactive: {
          type: "button",
          body: { text },
          action: {
            buttons: [
              { type: "reply", reply: { id: "confirm_juz", title: "Je confirme" } },
              { type: "reply", reply: { id: "release_juz", title: "Liberer mon juz" } },
            ],
          },
        },
      }
    : { messaging_product: "whatsapp", to, type: "text", text: { preview_url: false, body: text } };

  const res = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.ok;
}
