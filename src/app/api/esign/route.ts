import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { parseRequestBody } from '@/lib/http/parse-body';
import { esignProvider } from '@/modules/agreements/esign.service';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const { documentId, action = 'send', signerName = 'Tenant', signerPhone = '+919847012345', redirect_to } = data;

    if (!documentId) {
      return NextResponse.json({ error: 'documentId is required' }, { status: 400 });
    }

    const doc = await prisma.document.findUnique({ where: { id: documentId } });
    if (!doc) {
      return NextResponse.json({ error: 'Document not found' }, { status: 404 });
    }

    if (action === 'send') {
      const esign = await esignProvider.sendForSignature(doc.title, signerName, signerPhone);
      await prisma.document.update({
        where: { id: doc.id },
        data: {
          esignRequestId: esign.esignRequestId,
          esignStatus: 'SENT',
        },
      });
    } else if (action === 'complete') {
      await prisma.document.update({
        where: { id: doc.id },
        data: {
          esignStatus: 'SIGNED',
          esignSignedAt: new Date(),
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        organizationId: doc.organizationId,
        action: 'STATUS_CHANGE',
        entityType: 'DOCUMENT',
        entityId: doc.id,
        newValues: { esignAction: action },
      },
    });

    if (isFormSubmission) {
      return NextResponse.redirect(new URL(`${redirect_to || '/documents'}?esign=${action}`, req.url), { status: 303 });
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('E-Sign error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
