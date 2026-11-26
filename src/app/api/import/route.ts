import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { parseAndValidateCsv } from '@/modules/imports/csv-importer.service';

export async function POST(req: NextRequest) {
  try {
    const { organizationId, csvContent, action = 'preview' } = await req.json();

    if (!organizationId || !csvContent) {
      return NextResponse.json(
        { error: 'organizationId and csvContent are required' },
        { status: 400 }
      );
    }

    const preview = parseAndValidateCsv(csvContent);

    if (action === 'preview') {
      return NextResponse.json({
        success: true,
        preview: {
          ...preview,
          rows: preview.rows.map((r) => ({
            ...r,
            rentPaise: r.rentPaise.toString(),
            depositPaise: r.depositPaise.toString(),
          })),
        },
      });
    }

    if (action === 'commit') {
      const validRows = preview.rows.filter((r) => r.isValid);
      const errorRows = preview.rows.filter((r) => !r.isValid);

      let importedCount = 0;

      await prisma.$transaction(async (tx) => {
        for (const row of validRows) {
          // 1. Find or create Property
          let property = await tx.property.findFirst({
            where: { organizationId, name: row.propertyName },
          });

          if (!property) {
            property = await tx.property.create({
              data: {
                organizationId,
                name: row.propertyName,
                type: row.propertyType,
                address: row.address,
                city: row.city,
                state: row.state,
                pincode: row.pincode,
              },
            });
          }

          // 2. Upsert Unit
          const unit = await tx.unit.upsert({
            where: {
              propertyId_unitNumber: {
                propertyId: property.id,
                unitNumber: row.unitNumber,
              },
            },
            update: {
              defaultRentPaise: row.rentPaise,
              defaultDepositPaise: row.depositPaise,
            },
            create: {
              organizationId,
              propertyId: property.id,
              unitNumber: row.unitNumber,
              type: row.unitType,
              defaultRentPaise: row.rentPaise,
              defaultDepositPaise: row.depositPaise,
              status: row.tenantName ? 'OCCUPIED' : 'VACANT',
            },
          });

          // 3. Create Tenant & Active Lease if provided
          if (row.tenantName && row.tenantPhone) {
            const tenant = await tx.tenant.upsert({
              where: {
                organizationId_phone: {
                  organizationId,
                  phone: row.tenantPhone,
                },
              },
              update: {
                fullName: row.tenantName,
                email: row.tenantEmail || undefined,
              },
              create: {
                organizationId,
                fullName: row.tenantName,
                phone: row.tenantPhone,
                whatsappNumber: row.tenantPhone,
                email: row.tenantEmail || null,
                status: 'ACTIVE',
              },
            });

            const existingActiveLease = await tx.lease.findFirst({
              where: { unitId: unit.id, status: 'ACTIVE' },
            });

            if (!existingActiveLease) {
              const startDate = new Date();
              const endDate = new Date();
              endDate.setMonth(endDate.getMonth() + 11);

              await tx.lease.create({
                data: {
                  organizationId,
                  unitId: unit.id,
                  leaseNumber: `IMP-LSE-${Date.now()}-${importedCount + 1}`,
                  startDate,
                  endDate,
                  rentAmountPaise: row.rentPaise,
                  securityDepositPaise: row.depositPaise,
                  status: 'ACTIVE',
                  tenants: {
                    create: {
                      tenantId: tenant.id,
                      isPrimaryPayer: true,
                    },
                  },
                },
              });
            }
          }

          importedCount += 1;
        }

        // 4. Record ImportJob audit trail
        await tx.importJob.create({
          data: {
            organizationId,
            fileUrl: 'csv-inline-upload',
            status: 'COMPLETED',
            totalRows: preview.totalRows,
            successfulRows: importedCount,
            errorReport: errorRows.map((e) => ({
              rowNumber: e.rowNumber,
              errors: e.errors,
            })),
          },
        });
      }, { maxWait: 10000, timeout: 30000 });

      return NextResponse.json({
        success: true,
        totalRows: preview.totalRows,
        importedCount,
        skippedInvalidCount: errorRows.length,
      });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    console.error('Import error:', error);
    return NextResponse.json({ error: error.message || 'Import failed' }, { status: 500 });
  }
}
