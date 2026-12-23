import { NextResponse, type NextRequest } from "next/server";
import { getAccountPreferences } from "@/lib/server/accountSettings";
import { query } from "@/lib/server/db";
import { getRequestAccount } from "@/lib/server/rbac";
import { emitNotification } from "@/lib/server/notifications";

export async function GET(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const preferences = await getAccountPreferences(account.id);
  if (!preferences) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(preferences);
}

export async function PATCH(request: NextRequest) {
  const account = await getRequestAccount(request);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const updates: string[] = [];
  const values: unknown[] = [];
  let paramIndex = 1;

  if (body.notificationPreferences !== undefined) {
    updates.push(`notification_preferences = $${paramIndex++}::jsonb`);
    values.push(JSON.stringify(body.notificationPreferences));
  }
  
  if (body.privacy !== undefined) {
    updates.push(`privacy_settings = $${paramIndex++}::jsonb`);
    values.push(JSON.stringify(body.privacy));
  }
  
  if (body.parentalControls !== undefined) {
    updates.push(`parental_controls = $${paramIndex++}::jsonb`);
    values.push(JSON.stringify(body.parentalControls));
  }

  if (updates.length > 0) {
    values.push(account.id);
    await query(
      `UPDATE accounts SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
      values
    );

    await emitNotification(
      account.id,
      "settings-updated",
      "Account settings updated",
      "Your privacy or notification preferences have been successfully updated.",
      "/settings"
    );
  }

  return NextResponse.json({ success: true });
}
