import { INotificationProvider, SendNotificationParams } from './mock.provider';
import { NotificationChannel } from '@prisma/client';
import { prisma } from '../../lib/db/prisma';

export class SmsProvider implements INotificationProvider {
  channel = NotificationChannel.SMS;

  private authKey: string;

  constructor() {
    this.authKey = process.env.MSG91_AUTH_KEY || '';
  }

  async send(params: SendNotificationParams): Promise<{ success: boolean; messageId: string; error?: string }> {
    const to = params.recipient.replace(/\D/g, '');

    const payload = {
      sender: 'RENTFL',
      route: '4', // Transactional
      country: '91',
      sms: [
        {
          message: params.messageBody,
          to: [to],
        },
      ],
    };

    try {
      const res = await fetch('https://api.msg91.com/api/v2/sendsms', {
        method: 'POST',
        headers: {
          authkey: this.authKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      const messageId = data.request_id || `sms_msg91_${Date.now()}`;

      await prisma.notificationLog.create({
        data: {
          organizationId: params.organizationId,
          tenantId: params.tenantId,
          channel: NotificationChannel.SMS,
          recipient: params.recipient,
          messageBody: params.messageBody,
          status: res.ok ? 'SENT' : 'FAILED',
          providerMessageId: messageId,
        },
      });

      return { success: res.ok, messageId };
    } catch (err: any) {
      console.error('MSG91 SMS call failed:', err);
      return { success: false, messageId: '', error: err.message };
    }
  }
}
