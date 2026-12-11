import type { AppLanguage, PaymentMethod } from './types';

export const METHOD_LABELS: Record<AppLanguage, Record<PaymentMethod, string>> = {
  bn: {
    cash: 'নগদ',
    bKash: 'বিকাশ (হাতে লেখা)',
    Nagad: 'নগদ অ্যাপ (হাতে লেখা)',
    Rocket: 'রকেট (হাতে লেখা)',
    bank: 'ব্যাংক ট্রান্সফার',
    cheque: 'চেক',
    other: 'অন্যান্য',
  },
  en: {
    cash: 'Cash',
    bKash: 'bKash (Manual)',
    Nagad: 'Nagad (Manual)',
    Rocket: 'Rocket (Manual)',
    bank: 'Bank Transfer',
    cheque: 'Cheque',
    other: 'Other',
  },
};

export interface CopyBundle {
  appName: string;
  tagline: string;
  desks: {
    home: string;
    buildings: string;
    tenants: string;
    loans: string;
    more: string;
  };
  moneyWords: {
    pawna: string;
    joma: string;
    jomaHoyeche: string;
    baki: string;
    angshik: string;
    ogrim: string;
    jamanot: string;
    khoroch: string;
    ferot: string;
  };
  actions: {
    saveDropZone: string;
    depositDropZone: string;
    reverseDropZone: string;
    archiveDropZone: string;
    backupDropZone: string;
    restoreDropZone: string;
    confirmReplace: string;
    cancel: string;
    flipToStatement: string;
    flipToFront: string;
    sharePng: string;
    downloadPdf: string;
    generateRent: string;
    addBuilding: string;
    addUnit: string;
    addTenant: string;
    addOpeningArrears: string;
    addExpense: string;
    addLoan: string;
    revealNid: string;
    hideNid: string;
    placeByKeyboard: string;
  };
  empty: {
    buildings: string;
    units: string;
    tenants: string;
    loans: string;
    charges: string;
    bakiHome: string;
  };
  hints: {
    missedDrop: string;
    saving: string;
    backupWarning: string;
    forgotPasswordWarning: string;
    offlinePrivateNote: string;
    vacant: string;
    occupied: string;
  };
}

export const COPY: Record<AppLanguage, CopyBundle> = {
  bn: {
    appName: 'নিবাস ফ্লো',
    tagline: 'সহজ হিসাব। সুন্দর ব্যবস্থাপনা।',
    desks: {
      home: 'হোম',
      buildings: 'বাড়ি',
      tenants: 'মানুষ',
      loans: 'লোন',
      more: 'আরও',
    },
    moneyWords: {
      pawna: 'পাওনা',
      joma: 'জমা',
      jomaHoyeche: 'জমা হয়েছে',
      baki: 'বাকি',
      angshik: 'আংশিক',
      ogrim: 'অগ্রিম',
      jamanot: 'জামানত',
      khoroch: 'খরচ',
      ferot: 'ফেরত',
    },
    actions: {
      saveDropZone: 'জমা রাখুন',
      depositDropZone: 'জামানত রাখুন',
      reverseDropZone: 'ফেরত দিন',
      archiveDropZone: 'আর্কাইভ করুন',
      backupDropZone: 'ব্যাকআপ তৈরি করুন',
      restoreDropZone: 'ডেটা পুনরুদ্ধার করুন',
      confirmReplace: 'নিশ্চিত করে বদলান',
      cancel: 'ফিরিয়ে আনুন',
      flipToStatement: 'হিসাব পাতা দেখুন',
      flipToFront: 'সামনের পিঠ',
      sharePng: 'ছবি (PNG) নিন',
      downloadPdf: 'PDF নামান',
      generateRent: 'এই মাসের ভাড়া তৈরি করুন',
      addBuilding: 'নতুন বাড়ি যোগ করুন',
      addUnit: 'নতুন ফ্ল্যাট/দোকান যোগ করুন',
      addTenant: 'নতুন ভাড়াটিয়া যোগ করুন',
      addOpeningArrears: 'খাতার পুরনো বকেয়া',
      addExpense: 'নতুন খরচ লিখুন',
      addLoan: 'নতুন লোন কার্ড',
      revealNid: 'NID নম্বর দেখুন',
      hideNid: 'লুকান',
      placeByKeyboard: 'জোন-এ রাখুন',
    },
    empty: {
      buildings: 'এখনও কোনো বাড়ি নেই।',
      units: 'এই বাড়িতে এখনও কোনো ফ্ল্যাট বা ইউনিট নেই।',
      tenants: 'এখনও কোনো ভাড়াটিয়া নেই।',
      loans: 'কাউকে লোন দেওয়া কার্ড এখনও নেই।',
      charges: 'এই ভাড়াটিয়ার কোনো পাওনা কার্ড নেই।',
      bakiHome: 'এই মুহূর্তে কারও বাকি নেই।',
    },
    hints: {
      missedDrop: 'কার্ডটি নির্দিষ্ট ঘরের বাইরে পড়েছে — কিছুই লেখা হয়নি।',
      saving: 'হিসাব লেখা হচ্ছে...',
      backupWarning:
        'অ্যাপ মুছে ফেললে, ডেটা ক্লিয়ার করলে বা ফোন হারিয়ে গেলে ব্যাকআপ ছাড়া সব হিসাব চিরতরে হারিয়ে যাবে।',
      forgotPasswordWarning:
        'ব্যাকআপ পাসওয়ার্ড ভুলে গেলে তা পুনরুদ্ধার করার কোনো উপায় নেই। নিরাপদ জায়গায় লিখে রাখুন।',
      offlinePrivateNote:
        'সম্পূর্ণ অফলাইন হিসাবখাতা। কোনো অ্যাকাউন্ট বা ক্লাউড নেই — সব তথ্য আপনার এই ডিভাইসে এনক্রিপ্টেড থাকে।',
      vacant: 'খালি',
      occupied: 'ভাড়া আছে',
    },
  },
  en: {
    appName: 'NibashFlow',
    tagline: 'Simple ledger. Calm management.',
    desks: {
      home: 'Home',
      buildings: 'Buildings',
      tenants: 'Tenants',
      loans: 'Loans',
      more: 'More',
    },
    moneyWords: {
      pawna: 'Charged',
      joma: 'Received',
      jomaHoyeche: 'Paid',
      baki: 'Unpaid',
      angshik: 'Partial',
      ogrim: 'Advance',
      jamanot: 'Deposit',
      khoroch: 'Expense',
      ferot: 'Reversed',
    },
    actions: {
      saveDropZone: 'Record Payment',
      depositDropZone: 'Record Deposit',
      reverseDropZone: 'Reverse Payment',
      archiveDropZone: 'Archive Building',
      backupDropZone: 'Create Backup',
      restoreDropZone: 'Restore Backup',
      confirmReplace: 'Confirm Replace',
      cancel: 'Cancel',
      flipToStatement: 'View Statement Back',
      flipToFront: 'Front Face',
      sharePng: 'Save PNG',
      downloadPdf: 'Download PDF',
      generateRent: 'Generate Monthly Rent',
      addBuilding: 'Add Building',
      addUnit: 'Add Unit',
      addTenant: 'Add Tenant',
      addOpeningArrears: 'Notebook Opening Arrears',
      addExpense: 'Add Expense',
      addLoan: 'Add Loan Card',
      revealNid: 'Reveal NID',
      hideNid: 'Hide',
      placeByKeyboard: 'Place in Zone',
    },
    empty: {
      buildings: 'No buildings added yet.',
      units: 'No units inside this building yet.',
      tenants: 'No tenants added yet.',
      loans: 'No personal loan cards yet.',
      charges: 'No charge cards for this tenant yet.',
      bakiHome: 'No unpaid rent right now.',
    },
    hints: {
      missedDrop: 'Dropped outside the target zone — nothing was saved.',
      saving: 'Recording entry...',
      backupWarning:
        'Uninstalling the app, clearing site data, or losing this device deletes anything not backed up.',
      forgotPasswordWarning:
        'A forgotten backup password cannot be reset or recovered. Store it safely.',
      offlinePrivateNote:
        'Completely offline ledger. No account or cloud sync — everything stays encrypted locally.',
      vacant: 'Vacant',
      occupied: 'Occupied',
    },
  },
};
