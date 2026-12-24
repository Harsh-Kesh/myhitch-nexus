/** Events worth an email unless the person turns it off. Everything else stays in the app unless they turn email on. */
const EMAILED_BY_DEFAULT = new Set(["account-registered", "purchase-receipt", "subscription-updated", "payout", "policy"]);

/** What applies to an event the person has never changed. Used by the settings page and by the sender. */
export function defaultNotificationPrefs(event: string): { inApp: boolean; email: boolean; push: boolean } {
  return { inApp: true, email: EMAILED_BY_DEFAULT.has(event), push: false };
}
