export type SupportedLocale = 'en-IN' | 'ml-IN' | 'hi-IN';

export const LOCALE_LABELS: Record<SupportedLocale, string> = {
  'en-IN': 'English (IN)',
  'ml-IN': 'മലയാളം',
  'hi-IN': 'हिन्दी',
};

const DICTIONARY: Record<SupportedLocale, Record<string, string>> = {
  'en-IN': {
    portalTitle: 'Tenant Portal',
    outstandingDue: 'Current Outstanding Due',
    payNowUpi: 'Pay Now via UPI / GPay / PhonePe',
    allCleared: 'All Dues Cleared!',
    monthlyRent: 'Monthly Rent',
    depositHeld: 'Security Deposit Held',
    paymentHistory: 'Payment History & Receipts',
    viewReceipt: 'View Receipt',
    needMaintenance: 'Need Maintenance or Repairs?',
    submitTicket: 'Submit Ticket to Landlord',
    dueLabel: 'Due',
    virtualAccount: 'Dedicated NEFT/IMPS Virtual Account',
    autopayActive: 'UPI AutoPay Mandate Active',
  },
  'ml-IN': {
    portalTitle: 'വാടകക്കാരൻ പോർട്ടൽ',
    outstandingDue: 'നിലവിലുള്ള വാടക കുടിശ്ശിക',
    payNowUpi: 'UPI / GPay വഴി ഇപ്പോൾ അടയ്ക്കുക',
    allCleared: 'എല്ലാ കുടിശ്ശികയും തീർന്നു!',
    monthlyRent: 'പ്രതിമാസ വാടക',
    depositHeld: 'സെക്യൂരിറ്റി ഡെപ്പോസിറ്റ്',
    paymentHistory: 'പേയ്‌മെന്റ് ചരിത്രവും രസീതുകളും',
    viewReceipt: 'രസീത് കാണുക',
    needMaintenance: 'അറ്റകുറ്റപ്പണികൾ ആവശ്യമുണ്ടോ?',
    submitTicket: 'ഉടമയ്ക്ക് പരാതി അയയ്ക്കുക',
    dueLabel: 'അവസാന തീയതി',
    virtualAccount: 'പ്രത്യേക NEFT/IMPS വെർച്വൽ അക്കൗണ്ട്',
    autopayActive: 'UPI ഓട്ടോപേ സജീവമാണ്',
  },
  'hi-IN': {
    portalTitle: 'किरायेदार पोर्टल',
    outstandingDue: 'वर्तमान बकाया किराया',
    payNowUpi: 'UPI / GPay से अभी भुगतान करें',
    allCleared: 'सभी बकाया राशि चुकता!',
    monthlyRent: 'मासिक किराया',
    depositHeld: 'सिक्योरिटी डिपॉजिट',
    paymentHistory: 'भुगतान इतिहास और रसीदें',
    viewReceipt: 'रसीद देखें',
    needMaintenance: 'मरम्मत या रखरखाव की आवश्यकता है?',
    submitTicket: 'मकान मालिक को अनुरोध भेजें',
    dueLabel: 'देय तिथि',
    virtualAccount: 'समर्पित NEFT/IMPS वर्चुअल खाता',
    autopayActive: 'UPI ऑटोपे सक्रिय है',
  },
};

export function normalizeLocale(input?: string | null): SupportedLocale {
  if (input === 'ml-IN' || input === 'hi-IN' || input === 'en-IN') return input;
  return 'en-IN';
}

export function t(locale: SupportedLocale, key: string): string {
  return DICTIONARY[locale]?.[key] || DICTIONARY['en-IN'][key] || key;
}
