import { NotificationChannel, NotificationTrigger } from '@prisma/client';
import { prisma } from '../../lib/db/prisma';

export interface SendNotificationParams {
  organizationId: string;
  tenantId?: string;
  channel: NotificationChannel;
  trigger: NotificationTrigger;
  recipient: string; // Phone or Email
  messageBody: string;
  variables?: Record<string, string>;
}

export interface INotificationProvider {
  channel: NotificationChannel;
  send(params: SendNotificationParams): Promise<{ success: boolean; messageId: string; error?: string }>;
}

export class MockNotificationProvider implements INotificationProvider {
  channel: NotificationChannel;

  constructor(channel: NotificationChannel = NotificationChannel.WHATSAPP) {
    this.channel = channel;
  }

  async send(params: SendNotificationParams): Promise<{ success: boolean; messageId: string; error?: string }> {
    const messageId = `mock_msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    // Store in DB notification log for full audit trail
    await prisma.notificationLog.create({
      data: {
        organizationId: params.organizationId,
        tenantId: params.tenantId,
        channel: params.channel,
        recipient: params.recipient,
        messageBody: params.messageBody,
        status: 'SENT',
        providerMessageId: messageId,
      },
    });

    console.log(`[MOCK NOTIFICATION][${params.channel}] Sent to ${params.recipient}: "${params.messageBody}"`);

    return { success: true, messageId };
  }
}

export const mockNotificationProvider = new MockNotificationProvider();
