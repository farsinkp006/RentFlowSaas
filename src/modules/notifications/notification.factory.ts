import { INotificationProvider, MockNotificationProvider, mockNotificationProvider } from './mock.provider';
import { WhatsAppProvider } from './whatsapp.provider';
import { SmsProvider } from './sms.provider';
import { NotificationChannel } from '@prisma/client';

/**
 * Renders template body by replacing placeholders with actual values:
 * {tenant_name}, {amount}, {due_date}, {payment_link}, {unit_number}
 */
export function interpolateTemplate(
  templateBody: string,
  variables: Record<string, string | number>
): string {
  let result = templateBody;
  for (const [key, value] of Object.entries(variables)) {
    const regex = new RegExp(`\\{${key}\\}`, 'gi');
    result = result.replace(regex, String(value));
  }
  return result;
}

/**
 * Returns the configured notification provider for the selected channel.
 */
export function getNotificationProvider(channel: NotificationChannel = NotificationChannel.WHATSAPP): INotificationProvider {
  const mode = (process.env.NOTIFICATION_PROVIDER || 'mock').toLowerCase();

  if (mode === 'mock') {
    return mockNotificationProvider;
  }

  switch (channel) {
    case NotificationChannel.WHATSAPP:
      return new WhatsAppProvider();
    case NotificationChannel.SMS:
      return new SmsProvider();
    default:
      return new MockNotificationProvider(channel);
  }
}
