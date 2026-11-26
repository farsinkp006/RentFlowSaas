import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { parseRequestBody } from '@/lib/http/parse-body';
import { DocumentEntityType, DocumentType } from '@prisma/client';

export async function POST(req: NextRequest) {
  try {
    const { data, isFormSubmission } = await parseRequestBody(req);
    const {
      organizationId,
      entityType = 'TENANT',
      entityId,
      title,
      documentType = 'OTHER',
      fileUrl,
      expiresAt,
      redirect_to,
    } = data;

    if (!organizationId || !entityId || !title || !fileUrl) {
      return NextResponse.json(
        { error: 'organizationId, entityId, title, and fileUrl are required' },
        { status: 400 }
      );
    }

    const doc = await prisma.$transaction(async (tx) => {
      const created = await tx.document.create({
        data: {
          organizationId,
          entityType: entityType as DocumentEntityType,
          entityId,
          title,
          documentType: documentType as DocumentType,
          fileUrl,
          expiresAt: expiresAt ? new Date(expiresAt) : null,
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId,
          action: 'CREATE',
          entityType: 'DOCUMENT',
          entityId: created.id,
          newValues: { title, documentType, entityType },
        },
      });

      return created;
    });

    if (isFormSubmission) {
      return NextResponse.redirect(new URL(`${redirect_to || '/documents'}?added=true`, req.url), { status: 303 });
    }

    return NextResponse.json({ success: true, documentId: doc.id });
  } catch (error: any) {
    console.error('Document save error:', error);
    return NextResponse.json({ error: error.message || 'Internal error' }, { status: 500 });
  }
}
