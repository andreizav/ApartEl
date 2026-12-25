export function sanitizeStaff<T extends { password?: unknown }>(
  staff: T,
): Omit<T, 'password'> {
  const { password: _password, ...safe } = staff;
  return safe;
}

export function parseTenantFeatures(raw: string | null | undefined): {
  staffBot: boolean;
  multiCalendar: boolean;
  reports: boolean;
} {
  if (!raw) {
    return { staffBot: true, multiCalendar: true, reports: true };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<{
      staffBot: boolean;
      multiCalendar: boolean;
      reports: boolean;
    }>;
    return {
      staffBot: parsed.staffBot ?? true,
      multiCalendar: parsed.multiCalendar ?? true,
      reports: parsed.reports ?? true,
    };
  } catch {
    return { staffBot: true, multiCalendar: true, reports: true };
  }
}

export function sanitizeTenant<T extends { features?: string | null; tgBotToken?: string | null; aiApiKey?: string | null }>(
  tenant: T,
) {
  return {
    ...tenant,
    features: parseTenantFeatures(tenant.features),
  };
}
