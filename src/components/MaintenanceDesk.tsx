import React, { useState } from 'react';
import { formatDateBn, formatTaka, parseTakaInputToPaisa, todayIsoDhaka } from '../core/format';
import type { AppLanguage, NibashDatabase } from '../core/types';
import { Plus, Wrench } from 'lucide-react';

interface MaintenanceDeskProps {
  db: NibashDatabase;
  lang: AppLanguage;
  onUpdateDb: (next: NibashDatabase) => Promise<void>;
}

export interface MaintenanceTask {
  id: string;
  ownerId: string;
  propertyId: string;
  unitId?: string;
  title: string;
  category: string;
  costPaisa: number;
  status: 'open' | 'in_progress' | 'completed' | 'cancelled';
  notes: string;
  createdAt: string;
}

export const MaintenanceDesk: React.FC<MaintenanceDeskProps> = ({
  db,
  lang,
  onUpdateDb,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [propertyId, setPropertyId] = useState(db.properties[0]?.id ?? '');
  const [category, setCategory] = useState('প্লাম্বিং');
  const [costInput, setCostInput] = useState('');
  const [notes, setNotes] = useState('');

  const tasks: MaintenanceTask[] = (db as any).maintenanceTasks ?? [];

  return (
    <div className="space-y-6" data-testid="maintenance-desk">
      <div className="desk-header-plaque rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#153833]">
            {lang === 'bn' ? 'মেরামত ও রক্ষণাবেক্ষণ' : 'Maintenance & Repairs'}
          </h2>
          <p className="text-xs text-[#525B57] mt-0.5">
            {lang === 'bn' ? 'বিল্ডিং ও ইউনিটের যেকোনো সমস্যা ও কাজের তালিকা' : 'Track repair issues and maintenance costs across properties.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer shadow-md"
        >
          <Plus className="w-4 h-4" />
          <span>{lang === 'bn' ? 'নতুন কাজ যোগ করুন' : 'Add Maintenance'}</span>
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const costPaisa = parseTakaInputToPaisa(costInput) || 0;
            if (!title.trim()) return;
            const newTask: MaintenanceTask = {
              id: `maint_${Date.now().toString(36)}`,
              ownerId: db.owner.id,
              propertyId,
              title: title.trim(),
              category,
              costPaisa,
              status: 'open',
              notes: notes.trim(),
              createdAt: new Date().toISOString(),
            };
            const nextDb = {
              ...db,
              maintenanceTasks: [newTask, ...tasks],
            };
            await onUpdateDb(nextDb);
            setTitle('');
            setCostInput('');
            setNotes('');
            setShowAdd(false);
          }}
          className="card-physical rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end"
        >
          <div>
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'সমস্যার বিবরণ *' : 'Issue / Title *'}
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'bn' ? 'যেমন: পানির পাইপ লিকেজ' : 'e.g. Water leak'}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'সম্পত্তি' : 'Property'}
            </label>
            <select
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6]"
            >
              {db.properties.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              {lang === 'bn' ? 'আনুমানিক খরচ (৳)' : 'Estimated Cost (৳)'}
            </label>
            <input
              type="number"
              min="0"
              value={costInput}
              onChange={(e) => setCostInput(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[#234C46]/25 bg-[#FAF4E6] tabular-nums"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              className="min-h-[44px] px-6 rounded-xl bg-[#234C46] text-white font-semibold cursor-pointer"
            >
              {lang === 'bn' ? 'সংরক্ষণ করুন' : 'Save Task'}
            </button>
          </div>
        </form>
      )}

      <div className="desk-header-plaque rounded-2xl p-5 space-y-4">
        {tasks.length === 0 ? (
          <div className="text-center py-8 text-sm text-[#525B57]">
            {lang === 'bn' ? 'কোনো রক্ষণাবেক্ষণের কাজ নেই।' : 'No maintenance tasks recorded.'}
          </div>
        ) : (
          <div className="space-y-3">
            {tasks.map((task) => {
              const prop = db.properties.find((p) => p.id === task.propertyId);
              return (
                <div
                  key={task.id}
                  className="rounded-2xl bg-[#FAF4E6] border border-[#234C46]/20 p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#234C46]/10 flex items-center justify-center text-[#234C46]">
                      <Wrench className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#252A28]">{task.title}</p>
                      <p className="text-xs text-[#525B57]">
                        {prop?.name ?? ''} · {task.category} · {formatDateBn(task.createdAt.slice(0, 10), lang)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {task.costPaisa > 0 && (
                      <span className="text-sm font-bold text-[#252A28] tabular-nums">
                        {formatTaka(task.costPaisa)}
                      </span>
                    )}
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-semibold ${
                        task.status === 'completed'
                          ? 'bg-[#144732]/15 text-[#144732]'
                          : 'bg-[#9C2B20]/15 text-[#9C2B20]'
                      }`}
                    >
                      {task.status === 'completed' ? (lang === 'bn' ? 'সম্পন্ন' : 'Completed') : (lang === 'bn' ? 'চলমান' : 'Open')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
