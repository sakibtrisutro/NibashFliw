import React from 'react';
import { formatTaka } from '../core/format';
import type { AppLanguage, NibashDatabase } from '../core/types';
import { BarChart3, FileSpreadsheet } from 'lucide-react';

interface ReportsDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
}

export const ReportsDesk: React.FC<ReportsDeskProps> = ({ db, lang }) => {
  const totalRentCollectedPaisa = db.payments
    .filter((p) => p.status === 'posted' && p.paymentDirection === 'inflow')
    .reduce((sum, p) => sum + p.amountPaisa, 0);

  const totalExpensesPaisa = db.expenses
    .filter((e) => e.status === 'posted')
    .reduce((sum, e) => sum + e.amountPaisa, 0);

  const totalSecurityDepositsPaisa = db.depositEntries
    .filter((d) => d.entryType === 'received')
    .reduce((sum, d) => sum + d.amountPaisa, 0);

  const totalActiveTenants = db.tenants.filter((t) => t.status === 'active').length;

  return (
    <div className="space-y-6" data-testid="reports-desk">
      <div className="desk-header-plaque rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#153833]">
            {lang === 'bn' ? 'বিস্তারিত প্রতিবেদন ও হিসাব' : 'Financial Reports & Statements'}
          </h2>
          <p className="text-xs text-[#525B57] mt-0.5">
            {lang === 'bn' ? 'ভাড়া আদায়, খরচ, ও সম্পত্তিভিত্তিক পূর্ণাঙ্গ সারাংশ' : 'Comprehensive ledger reports, rent collection summaries, and income statements.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer shadow-md"
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>{lang === 'bn' ? 'প্রিন্ট / PDF রিপোর্ট' : 'Print / Export'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="card-block-emerald rounded-2xl p-5 space-y-1">
          <span className="text-xs font-semibold text-[#1B4D3E]">
            {lang === 'bn' ? 'মোট সংগৃহীত ভাড়া' : 'Total Rent Collected'}
          </span>
          <p className="text-2xl font-bold text-[#153833] tabular-nums">
            {formatTaka(totalRentCollectedPaisa)}
          </p>
        </div>

        <div className="card-block-coral rounded-2xl p-5 space-y-1">
          <span className="text-xs font-semibold text-[#5C2419]">
            {lang === 'bn' ? 'মোট অপারেটিং খরচ' : 'Total Operating Expenses'}
          </span>
          <p className="text-2xl font-bold text-[#4C190E] tabular-nums">
            {formatTaka(totalExpensesPaisa)}
          </p>
        </div>

        <div className="card-block-amber rounded-2xl p-5 space-y-1">
          <span className="text-xs font-semibold text-[#5C410C]">
            {lang === 'bn' ? 'জমানত (Security Deposits)' : 'Security Deposits'}
          </span>
          <p className="text-2xl font-bold text-[#2E2005] tabular-nums">
            {formatTaka(totalSecurityDepositsPaisa)}
          </p>
        </div>

        <div className="card-block-indigo rounded-2xl p-5 space-y-1">
          <span className="text-xs font-semibold text-[#1F2E5C]">
            {lang === 'bn' ? 'সক্রিয় ভাড়াটিয়া' : 'Active Tenants'}
          </span>
          <p className="text-2xl font-bold text-[#15203D] tabular-nums">
            {totalActiveTenants} {lang === 'bn' ? 'জন' : 'active'}
          </p>
        </div>
      </div>

      <div className="desk-header-plaque rounded-2xl p-6 space-y-4">
        <h3 className="text-lg font-bold text-[#252A28] flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-[#234C46]" />
          <span>{lang === 'bn' ? 'সম্পত্তি ও ইউনিট পারফরম্যান্স' : 'Property & Unit Performance'}</span>
        </h3>

        <div className="divide-y divide-[#234C46]/15">
          {db.properties.map((prop) => {
            const units = db.units.filter((u) => u.propertyId === prop.id);
            const occupied = units.filter((u) => u.status === 'occupied').length;
            return (
              <div key={prop.id} className="py-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h4 className="text-base font-bold text-[#252A28]">{prop.name}</h4>
                  <p className="text-xs text-[#525B57]">{prop.addressLine} · {units.length} {lang === 'bn' ? 'ইউনিট' : 'units'}</p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-sm font-semibold text-[#234C46]">
                    {occupied} / {units.length} {lang === 'bn' ? 'ভাড়াকৃত' : 'Occupied'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
