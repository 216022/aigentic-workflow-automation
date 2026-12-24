import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export async function writeAuditLog(
  userId: number,
  action: string,
  resourceType: string,
  resourceId: string | number = '',
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId,
      action,
      resourceType,
      resourceId: String(resourceId),
      detailsJson: details,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
