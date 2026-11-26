import { PrismaClient, UserRole, PropertyType, UnitStatus, LeaseStatus, InvoiceStatus, PaymentMethod, PaymentStatus, PaymentGatewayProvider, DepositStatus, DepositTransactionType } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting RentFlow seed...');

  // 1. Create Organization
  const org = await prisma.organization.upsert({
    where: { slug: 'greenview-properties' },
    update: {},
    create: {
      name: 'GreenView Properties India',
      slug: 'greenview-properties',
      businessType: 'Proprietorship',
      pan: 'AABCU9603R',
      gstin: '32AABCU9603R1ZM',
      addressLine1: 'Door No. 42/1890, MG Road',
      addressLine2: 'Ravipuram',
      city: 'Kochi',
      state: 'Kerala',
      pincode: '682016',
      receiptPrefix: 'GVP-REC-',
      receiptNextNumber: 1004,
      invoicePrefix: 'GVP-INV-',
      invoiceNextNumber: 1005,
      bankAccountName: 'GreenView Properties',
      bankAccountNumber: '987654321098',
      bankIfsc: 'ICIC0000042',
      upiId: 'greenview@icici',
      defaultBillingDay: 1,
      defaultGracePeriodDays: 5,
    },
  });

  console.log(`✓ Organization created: ${org.name} (${org.id})`);

  // 2. Create Owner User
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash('Password@123', salt);

  const ownerUser = await prisma.user.upsert({
    where: { phone: '+919876543210' },
    update: {},
    create: {
      name: 'Rajesh Menon',
      email: 'rajesh@greenviewproperties.in',
      phone: '+919876543210',
      passwordHash,
      isEmailVerified: true,
      isPhoneVerified: true,
      memberships: {
        create: {
          organizationId: org.id,
          role: UserRole.OWNER,
          status: 'ACTIVE',
        },
      },
    },
  });

  console.log(`✓ Owner created: ${ownerUser.name} (${ownerUser.phone})`);

  // 3. Create Agreement Template (Standard 11-Month Residential with Kerala legal notice)
  await prisma.agreementTemplate.upsert({
    where: { id: 'default-kerala-residential-template' },
    update: {},
    create: {
      id: 'default-kerala-residential-template',
      organizationId: org.id,
      name: 'Standard 11-Month Residential Rental Agreement (Kerala)',
      version: 1,
      isDefault: true,
      isLawyerReviewedNotice: true,
      variables: [
        'landlord_name',
        'tenant_name',
        'property_address',
        'unit_number',
        'rent_amount_words',
        'rent_amount_figures',
        'security_deposit_words',
        'security_deposit_figures',
        'lease_start_date',
        'lease_end_date',
        'lock_in_months',
        'notice_period_days',
        'witness_1_name',
        'witness_2_name',
      ],
      content: `# RENT AGREEMENT (11 MONTHS)
**DISCLAIMER:** *This agreement format is a standardized template. Rental laws and stamp duty regulations vary by state. Have this document reviewed by a qualified advocate prior to execution and stamp duty payment.*

This Rent Agreement is made and executed on this **{{lease_start_date}}** at Kochi, Kerala:
BETWEEN:
**{{landlord_name}}**, residing at Kochi, Kerala (hereinafter referred to as the "LESSOR / OWNER").
AND
**{{tenant_name}}**, residing at {{permanent_address}} (hereinafter referred to as the "LESSEE / TENANT").

WHEREAS the Lessor is the absolute lawful owner of the premises situated at: **{{property_address}}, Unit: {{unit_number}}**.

**TERMS AND CONDITIONS:**
1. **Tenure:** The lease shall be for an 11-month period commencing from {{lease_start_date}} to {{lease_end_date}}.
2. **Monthly Rent:** The Lessee agrees to pay a monthly rent of **₹{{rent_amount_figures}}** (Rupees {{rent_amount_words}}) on or before the {{billing_day}} of each English calendar month.
3. **Security Deposit:** The Lessee has deposited an interest-free refundable security deposit of **₹{{security_deposit_figures}}** with the Lessor.
4. **Notice Period:** Either party may terminate this agreement by providing **{{notice_period_days}} days** prior written notice.
5. **Escalation:** Rent shall escalate by **{{escalation_percentage}}%** upon renewal after 11 months.

IN WITNESS WHEREOF the parties have set their hands in the presence of witnesses:
- Lessor: __________________
- Lessee: __________________
- Witness 1: {{witness_1_name}}
- Witness 2: {{witness_2_name}}`,
    },
  });

  // 4. Create 2 Properties
  const prop1 = await prisma.property.create({
    data: {
      organizationId: org.id,
      name: 'GreenView Heights',
      type: PropertyType.RESIDENTIAL,
      address: 'Plot 14, Panampilly Nagar',
      city: 'Kochi',
      state: 'Kerala',
      pincode: '682036',
      notes: 'G+3 Premium residential apartment complex with elevator and backup generator.',
    },
  });

  const prop2 = await prisma.property.create({
    data: {
      organizationId: org.id,
      name: 'Menon Commercial Arcade',
      type: PropertyType.COMMERCIAL,
      address: 'Mavoor Road',
      city: 'Kozhikode',
      state: 'Kerala',
      pincode: '673004',
      notes: 'Prime street-facing retail shops and first-floor offices with 3-phase commercial electricity.',
    },
  });

  console.log(`✓ 2 Properties created: ${prop1.name}, ${prop2.name}`);

  // 5. Create 6 Units (4 in GreenView Heights, 2 in Menon Arcade)
  const unit1 = await prisma.unit.create({
    data: {
      organizationId: org.id,
      propertyId: prop1.id,
      unitNumber: 'Flat A-101',
      floor: '1st Floor',
      type: '2BHK',
      carpetAreaSqft: 1100.0,
      defaultRentPaise: 2200000n, // ₹22,000
      defaultDepositPaise: 6600000n, // ₹66,000
      status: UnitStatus.OCCUPIED,
      amenities: ['Covered Parking', 'Modular Kitchen', 'Geyser', 'Balcony'],
      electricityMeterNumber: 'KSEB-ERN-9012',
      waterMeterNumber: 'KWA-KOCH-102',
    },
  });

  const unit2 = await prisma.unit.create({
    data: {
      organizationId: org.id,
      propertyId: prop1.id,
      unitNumber: 'Flat A-102',
      floor: '1st Floor',
      type: '2BHK',
      carpetAreaSqft: 1100.0,
      defaultRentPaise: 2200000n,
      defaultDepositPaise: 6600000n,
      status: UnitStatus.OCCUPIED,
      amenities: ['Covered Parking', 'Modular Kitchen', 'Geyser'],
      electricityMeterNumber: 'KSEB-ERN-9013',
    },
  });

  const unit3 = await prisma.unit.create({
    data: {
      organizationId: org.id,
      propertyId: prop1.id,
      unitNumber: 'Flat B-201',
      floor: '2nd Floor',
      type: '3BHK',
      carpetAreaSqft: 1550.0,
      defaultRentPaise: 3200000n, // ₹32,000
      defaultDepositPaise: 9600000n,
      status: UnitStatus.OCCUPIED,
      amenities: ['2 Covered Parkings', 'Full Woodwork', 'Air Conditioners'],
      electricityMeterNumber: 'KSEB-ERN-9021',
    },
  });

  const unit4 = await prisma.unit.create({
    data: {
      organizationId: org.id,
      propertyId: prop1.id,
      unitNumber: 'Flat B-202',
      floor: '2nd Floor',
      type: '3BHK',
      carpetAreaSqft: 1550.0,
      defaultRentPaise: 3200000n,
      defaultDepositPaise: 9600000n,
      status: UnitStatus.VACANT,
      amenities: ['Covered Parking', 'Balcony'],
    },
  });

  const unit5 = await prisma.unit.create({
    data: {
      organizationId: org.id,
      propertyId: prop2.id,
      unitNumber: 'Shop G-1',
      floor: 'Ground Floor',
      type: 'Retail Shop',
      carpetAreaSqft: 650.0,
      defaultRentPaise: 4500000n, // ₹45,000
      defaultDepositPaise: 20000000n, // ₹2,00,000
      status: UnitStatus.OCCUPIED,
      amenities: ['Rolling Shutter', 'Glass Façade', '3-Phase Power'],
      electricityMeterNumber: 'KSEB-CLT-COMM-44',
    },
  });

  const unit6 = await prisma.unit.create({
    data: {
      organizationId: org.id,
      propertyId: prop2.id,
      unitNumber: 'Office 1-A',
      floor: '1st Floor',
      type: 'Commercial Office',
      carpetAreaSqft: 950.0,
      defaultRentPaise: 6000000n, // ₹60,000
      defaultDepositPaise: 30000000n,
      status: UnitStatus.VACANT,
      amenities: ['False Ceiling', 'Pantry Space', 'Elevator Access'],
    },
  });

  console.log('✓ 6 Units created across both properties');

  // 6. Create 4 Tenants
  const tenant1 = await prisma.tenant.create({
    data: {
      organizationId: org.id,
      fullName: 'Arun Kumar',
      phone: '+919847012345',
      whatsappNumber: '+919847012345',
      email: 'arun.kumar@gmail.com',
      occupation: 'Senior Software Engineer, Infopark',
      permanentAddress: 'Kallada House, Thiruvalla, Pathanamthitta, Kerala - 689101',
      idProofType: 'AADHAAR',
      idProofNumberMasked: 'XXXX-XXXX-4512',
      status: 'ACTIVE',
      contacts: {
        create: {
          name: 'Priya Arun',
          relation: 'Spouse',
          phone: '+919847012346',
          isEmergency: true,
        },
      },
    },
  });

  const tenant2 = await prisma.tenant.create({
    data: {
      organizationId: org.id,
      fullName: 'Sneha Varma',
      phone: '+919847054321',
      whatsappNumber: '+919847054321',
      email: 'sneha.varma@outlook.com',
      occupation: 'Architect, Varma Design Studio',
      permanentAddress: 'Varma Villa, Vaikom, Kottayam, Kerala - 686141',
      idProofType: 'AADHAAR',
      idProofNumberMasked: 'XXXX-XXXX-8923',
      status: 'ACTIVE',
    },
  });

  const tenant3 = await prisma.tenant.create({
    data: {
      organizationId: org.id,
      fullName: 'Dr. Mathew Thomas',
      phone: '+919847098765',
      whatsappNumber: '+919847098765',
      email: 'mathew.t@yahoo.com',
      occupation: 'Consultant Cardiologist, Aster Medcity',
      permanentAddress: 'Thomas Bhavanam, Pala, Kottayam, Kerala - 686575',
      idProofType: 'AADHAAR',
      idProofNumberMasked: 'XXXX-XXXX-1122',
      status: 'ACTIVE',
    },
  });

  const tenant4 = await prisma.tenant.create({
    data: {
      organizationId: org.id,
      fullName: 'Apex Retail Solutions (Prop. Suresh Babu)',
      phone: '+919847088990',
      whatsappNumber: '+919847088990',
      email: 'suresh@apexretail.in',
      occupation: 'Electronics & Mobile Retailer',
      permanentAddress: 'Commercial Street, Kozhikode, Kerala - 673001',
      idProofType: 'PAN',
      idProofNumberMasked: 'XXXXX1234A',
      status: 'ACTIVE',
    },
  });

  console.log('✓ 4 Tenants created');

  // 7. Create Leases & Security Deposits
  const lease1 = await prisma.lease.create({
    data: {
      organizationId: org.id,
      unitId: unit1.id,
      leaseNumber: 'GVP-LSE-2026-001',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-11-30'), // 11-month lease
      billingCycle: 'MONTHLY',
      billingDay: 1,
      rentAmountPaise: 2200000n, // ₹22,000
      maintenanceAmountPaise: 150000n, // ₹1,500 CAM
      securityDepositPaise: 6600000n, // ₹66,000 (3 months)
      escalationPercentage: 5.0,
      escalationPeriodMonths: 11,
      lateFeeType: 'FLAT',
      lateFeeAmountPaise: 50000n, // ₹500 flat
      lateFeeGraceDays: 5,
      tenants: {
        create: {
          tenantId: tenant1.id,
          isPrimaryPayer: true,
        },
      },
      deposits: {
        create: {
          organizationId: org.id,
          tenantId: tenant1.id,
          totalReceivedPaise: 6600000n,
          totalHeldPaise: 6600000n,
          status: DepositStatus.HELD,
          transactions: {
            create: {
              organizationId: org.id,
              type: DepositTransactionType.COLLECTION,
              amountPaise: 6600000n,
              description: 'Initial 3-month security deposit received via NEFT',
            },
          },
        },
      },
    },
  });

  const lease2 = await prisma.lease.create({
    data: {
      organizationId: org.id,
      unitId: unit2.id,
      leaseNumber: 'GVP-LSE-2026-002',
      startDate: new Date('2026-02-01'),
      endDate: new Date('2026-12-31'),
      billingDay: 1,
      rentAmountPaise: 2200000n,
      maintenanceAmountPaise: 150000n,
      securityDepositPaise: 6600000n,
      lateFeeType: 'PER_DAY',
      lateFeeAmountPaise: 10000n, // ₹100/day
      lateFeeGraceDays: 5,
      tenants: {
        create: {
          tenantId: tenant2.id,
          isPrimaryPayer: true,
        },
      },
    },
  });

  const lease3 = await prisma.lease.create({
    data: {
      organizationId: org.id,
      unitId: unit3.id,
      leaseNumber: 'GVP-LSE-2026-003',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-11-30'),
      billingDay: 1,
      rentAmountPaise: 3200000n,
      maintenanceAmountPaise: 200000n,
      securityDepositPaise: 9600000n,
      tenants: {
        create: {
          tenantId: tenant3.id,
          isPrimaryPayer: true,
        },
      },
    },
  });

  const lease4 = await prisma.lease.create({
    data: {
      organizationId: org.id,
      unitId: unit5.id,
      leaseNumber: 'GVP-LSE-2026-004',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2028-12-31'), // 3-year commercial lease
      billingDay: 1,
      rentAmountPaise: 4500000n, // ₹45,000
      isGstApplicable: true,
      gstRatePercent: 18.0,
      securityDepositPaise: 20000000n, // ₹2,00,000
      escalationPercentage: 10.0,
      escalationPeriodMonths: 12,
      tenants: {
        create: {
          tenantId: tenant4.id,
          isPrimaryPayer: true,
        },
      },
    },
  });

  console.log('✓ 4 Leases created with security deposit records');

  // 8. Create Invoices and Payment History

  // Invoice 1: Fully Paid (Arun Kumar - April 2026)
  const inv1 = await prisma.invoice.create({
    data: {
      organizationId: org.id,
      leaseId: lease1.id,
      tenantId: tenant1.id,
      invoiceNumber: 'GVP-INV-1001',
      issueDate: new Date('2026-04-01'),
      dueDate: new Date('2026-04-05'),
      billingCycleStart: new Date('2026-04-01'),
      billingCycleEnd: new Date('2026-04-30'),
      subtotalPaise: 2350000n, // ₹22,000 rent + ₹1,500 CAM
      taxPaise: 0n,
      totalAmountPaise: 2350000n,
      paidAmountPaise: 2350000n,
      balanceAmountPaise: 0n,
      status: InvoiceStatus.PAID,
      lineItems: {
        create: [
          {
            itemType: 'BASE_RENT',
            description: 'Monthly Base Rent (April 2026)',
            unitRatePaise: 2200000n,
            amountPaise: 2200000n,
            totalPaise: 2200000n,
          },
          {
            itemType: 'MAINTENANCE_CAM',
            description: 'Common Area Maintenance (CAM)',
            unitRatePaise: 150000n,
            amountPaise: 150000n,
            totalPaise: 150000n,
          },
        ],
      },
    },
  });

  // Payment 1 for Invoice 1
  const pay1 = await prisma.payment.create({
    data: {
      organizationId: org.id,
      tenantId: tenant1.id,
      paymentNumber: 'PAY-2026-001',
      amountPaise: 2350000n, // ₹23,500 paid in full
      paymentDate: new Date('2026-04-03T11:30:00Z'),
      method: PaymentMethod.UPI,
      status: PaymentStatus.SUCCESS,
      gatewayProvider: PaymentGatewayProvider.MOCK,
      gatewayPaymentId: 'mock_pay_upi_001',
      utrOrReferenceNumber: 'UPI/610423987123',
      receiptNumber: 'GVP-REC-1001',
      isReconciled: true,
      allocations: {
        create: {
          organizationId: org.id,
          invoiceId: inv1.id,
          allocatedAmountPaise: 2350000n,
        },
      },
    },
  });

  // Invoice 2: Partially Paid (Sneha Varma - April 2026)
  const inv2 = await prisma.invoice.create({
    data: {
      organizationId: org.id,
      leaseId: lease2.id,
      tenantId: tenant2.id,
      invoiceNumber: 'GVP-INV-1002',
      issueDate: new Date('2026-04-01'),
      dueDate: new Date('2026-04-05'),
      billingCycleStart: new Date('2026-04-01'),
      billingCycleEnd: new Date('2026-04-30'),
      subtotalPaise: 2350000n,
      taxPaise: 0n,
      totalAmountPaise: 2350000n,
      paidAmountPaise: 1500000n, // ₹15,000 paid
      balanceAmountPaise: 850000n, // ₹8,500 remaining balance
      status: InvoiceStatus.PARTIALLY_PAID,
      lineItems: {
        create: [
          {
            itemType: 'BASE_RENT',
            description: 'Monthly Base Rent (April 2026)',
            unitRatePaise: 2200000n,
            amountPaise: 2200000n,
            totalPaise: 2200000n,
          },
          {
            itemType: 'MAINTENANCE_CAM',
            description: 'Common Area Maintenance (CAM)',
            unitRatePaise: 150000n,
            amountPaise: 150000n,
            totalPaise: 150000n,
          },
        ],
      },
    },
  });

  await prisma.payment.create({
    data: {
      organizationId: org.id,
      tenantId: tenant2.id,
      paymentNumber: 'PAY-2026-002',
      amountPaise: 1500000n,
      paymentDate: new Date('2026-04-04T15:00:00Z'),
      method: PaymentMethod.BANK_TRANSFER,
      status: PaymentStatus.SUCCESS,
      gatewayProvider: PaymentGatewayProvider.MANUAL,
      utrOrReferenceNumber: 'NEFT/HDFC26095411',
      receiptNumber: 'GVP-REC-1002',
      isReconciled: true,
      allocations: {
        create: {
          organizationId: org.id,
          invoiceId: inv2.id,
          allocatedAmountPaise: 1500000n,
        },
      },
    },
  });

  // Invoice 3: Overdue with Late Fee (Dr. Mathew Thomas - March 2026)
  await prisma.invoice.create({
    data: {
      organizationId: org.id,
      leaseId: lease3.id,
      tenantId: tenant3.id,
      invoiceNumber: 'GVP-INV-1003',
      issueDate: new Date('2026-03-01'),
      dueDate: new Date('2026-03-05'),
      billingCycleStart: new Date('2026-03-01'),
      billingCycleEnd: new Date('2026-03-31'),
      subtotalPaise: 3400000n,
      taxPaise: 0n,
      lateFeePaise: 50000n, // ₹500 late fee added
      totalAmountPaise: 3450000n, // ₹34,500
      paidAmountPaise: 0n,
      balanceAmountPaise: 3450000n,
      status: InvoiceStatus.OVERDUE,
      lineItems: {
        create: [
          {
            itemType: 'BASE_RENT',
            description: 'Monthly Base Rent (March 2026)',
            unitRatePaise: 3200000n,
            amountPaise: 3200000n,
            totalPaise: 3200000n,
          },
          {
            itemType: 'MAINTENANCE_CAM',
            description: 'Common Area Maintenance (CAM)',
            unitRatePaise: 200000n,
            amountPaise: 200000n,
            totalPaise: 200000n,
          },
          {
            itemType: 'LATE_FEE',
            description: 'Late Payment Fee (Exceeded 5-day grace period)',
            unitRatePaise: 50000n,
            amountPaise: 50000n,
            totalPaise: 50000n,
          },
        ],
      },
    },
  });

  // Invoice 4: Commercial Invoice with 18% GST (Apex Retail - April 2026)
  await prisma.invoice.create({
    data: {
      organizationId: org.id,
      leaseId: lease4.id,
      tenantId: tenant4.id,
      invoiceNumber: 'GVP-INV-1004',
      issueDate: new Date('2026-04-01'),
      dueDate: new Date('2026-04-10'),
      billingCycleStart: new Date('2026-04-01'),
      billingCycleEnd: new Date('2026-04-30'),
      subtotalPaise: 4500000n, // ₹45,000
      taxPaise: 810000n, // 18% GST = ₹8,100
      totalAmountPaise: 5310000n, // ₹53,100
      paidAmountPaise: 0n,
      balanceAmountPaise: 5310000n,
      status: InvoiceStatus.ISSUED,
      lineItems: {
        create: [
          {
            itemType: 'BASE_RENT',
            description: 'Commercial Shop Rental (Shop G-1) - April 2026',
            unitRatePaise: 4500000n,
            amountPaise: 4500000n,
            gstRatePercent: 18.0,
            gstAmountPaise: 810000n,
            totalPaise: 5310000n,
          },
        ],
      },
    },
  });

  console.log('✓ 4 Invoices and payments created (Paid, Partially Paid, Overdue with Late Fee, Commercial GST)');
  console.log('🎉 RentFlow database seeded successfully!');
}

main()
  .catch((e) => {
    console.error('Error during database seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
