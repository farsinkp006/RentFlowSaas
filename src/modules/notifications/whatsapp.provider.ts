import { INotificationProvider, SendNotificationParams } from './mock.provider';
import { NotificationChannel } from '@prisma/client';
import { prisma } from '../../lib/db/prisma';

export class WhatsAppProvider implements INotificationProvider {
  channel = NotificationChannel.WHATSAPP;

  private apiToken: string;
  private phoneNumberId: string;

  constructor() {
    this.apiToken = process.env.WHATSAPP_API_TOKEN || '';
    this.phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
  }

  async send(params: SendNotificationParams): Promise<{ success: boolean; messageId: string; error?: string }> {
    // Clean phone number (needs international format without + for Meta)
    const to = params.recipient.replace(/\D/g, '');

    const payload = {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: {
        preview_url: true,
        body: params.messageBody,
      },
    };

    try {
      const res = await fetch(`https://graph.facebook.com/v21.0/${this.phoneNumberId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      const messageId = data.messages?.[0]?.id || `wa_meta_${Date.now()}`;

      await prisma.notificationLog.create({
        data: {
          organizationId: params.organizationId,
          tenantId: params.tenantId,
          channel: NotificationChannel.WHATSAPP,
          recipient: params.recipient,
          messageBody: params.messageBody,
          status: res.ok ? 'SENT' : 'FAILED',
          providerMessageId: messageId,
          errorMessage: res.ok ? undefined : JSON.stringify(data.error),
        },
      });

      return { success: res.ok, messageId, error: res.ok ? undefined : data.error?.message };
    } catch (err: any) {
      console.error('Meta WhatsApp API call failed:', err);
      return { success: false, messageId: '', error: err.message };
    }
  }
}
