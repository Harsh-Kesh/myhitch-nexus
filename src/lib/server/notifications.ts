import { defaultNotificationPrefs } from "@/lib/notificationDefaults";
import { query } from "./db";
import { nexusEmail, sendEmail } from "./email";

export async function emitNotification(
  accountId: string,
  event: string,
  title: string,
  body: string,
  href: string
): Promise<void> {
  try {
    const res = await query(
      `SELECT email, notification_preferences FROM accounts WHERE id = $1`,
      [accountId]
    );

    if (res.length === 0) return;

    const prefs = res[0].notification_preferences || {};
    const eventPrefs = prefs[event] || defaultNotificationPrefs(event);

    // Only insert if inApp is enabled for this event
    if (eventPrefs.inApp) {
      await query(
        `INSERT INTO notifications (account_id, event, title, body, href)
         VALUES ($1, $2, $3, $4, $5)`,
        [accountId, event, title, body, href]
      );
    }

    if (eventPrefs.email) {
      // Not awaited: a slow email service must not hold up the sign-up or purchase itself.
      void sendEmail(
        res[0].email,
        nexusEmail({ subject: title, paragraphs: [body], action: { label: "Open MYHitch Nexus", path: href } }),
      );
    }
  } catch (err) {
    console.error("Failed to emit notification:", err);
  }
}
