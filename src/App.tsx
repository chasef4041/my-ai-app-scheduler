import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight, Calendar, List, BarChart2, X, Check, Lock, Loader2, Copy } from 'lucide-react';
import { seedData } from './seed';
import { GoogleGenAI, Type } from '@google/genai';

// --- Types ---
type Entry = {
  location: string;
  notes: string;
  internalNotes?: string;
};
type ScheduleMap = Record<string, Entry>;

// --- Constants ---
const STORAGE_KEY = 'rdo-schedule-2026-v4';

const COLOR_MAP: Record<string, string> = {
  Cabarrus: '#1B5299',
  Carver: '#1A8A5C',
  'Maple Leaf': '#C47E12',
  Pinehurst: '#0E8E82',
  Pineville: '#7B44B0',
  Ridgewood: '#C7432B',
  Office: '#64748B',
  'Financial Reviews': '#1B5299',
  PTO: '#B8960F',
  Holiday: '#B8960F',
  Conference: '#B34D7A',
  Default: '#64748B',
};

const FACILITIES = ['Cabarrus', 'Carver', 'Maple Leaf', 'Pinehurst', 'Pineville', 'Ridgewood'];
const ALL_LOCATIONS = [...FACILITIES, 'Office', 'Financial Reviews', 'PTO', 'Holiday', 'Conference'];

// --- Helpers ---
const storage = (window as any).storage || {
  get: async (k: string) => JSON.parse(localStorage.getItem(k) || 'null'),
  set: async (k: string, v: any) => localStorage.setItem(k, JSON.stringify(v)),
  delete: async (k: string) => localStorage.removeItem(k),
};

const parseTags = (location: string) => location.split(',').map(t => t.trim()).filter(Boolean);

const classifyLocation = (loc: string) => {
  const l = loc.toLowerCase();
  for (const f of FACILITIES) {
    if (l.includes(f.toLowerCase())) return f;
  }
  if (l.includes('financial review')) return 'Financial Reviews';
  if (l === 'office') return 'Office';
  if (l === 'pto') return 'PTO';
  if (l === 'holiday') return 'Holiday';
  if (l.includes('conference')) return 'Conference';
  return 'Default';
};

const getAllFacilities = (loc: string) => {
  const l = loc.toLowerCase();
  return FACILITIES.filter(f => l.includes(f.toLowerCase()));
};

const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const addDays = (dateStr: string, days: number) => {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const getMonthStart = (dateStr: string) => dateStr.substring(0, 8) + '01';
const getMonday = (dateStr: string) => {
  const d = new Date(dateStr + 'T12:00:00');
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  d.setDate(diff);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatDate = (dateStr: string, format: 'full' | 'short' | 'month' | 'day') => {
  const d = new Date(dateStr + 'T12:00:00');
  if (format === 'full') return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  if (format === 'short') return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (format === 'month') return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  if (format === 'day') return d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  return '';
};

const isQSRMonth = (dateStr: string) => {
  const month = dateStr.split('-')[1];
  return ['03', '06', '09', '12'].includes(month);
};

const isFacility = (loc: string) => FACILITIES.includes(loc);

// --- Components ---
const Tag = ({ text }: { text: string }) => {
  const color = COLOR_MAP[classifyLocation(text)] || COLOR_MAP.Default;
  return (
    <span
      className="inline-block px-2.5 py-1 rounded-full text-sm font-medium mr-1 mb-1 truncate max-w-full"
      style={{ backgroundColor: `${color}14`, color }}
      title={text}
    >
      {text}
    </span>
  );
};

export default function App() {
  const [schedule, setSchedule] = useState<ScheduleMap>({});
  const [view, setView] = useState<'month' | 'week' | 'stats'>('month');
  const [currentDate, setCurrentDate] = useState(getTodayStr());
  const [loading, setLoading] = useState(true);

  // Modals
  const [editDate, setEditDate] = useState<string | null>(null);
  const [showCopy, setShowCopy] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  useEffect(() => {
    const loadData = async () => {
      try {
        const data = await storage.get(STORAGE_KEY);
        if (data) {
          setSchedule(data);
        } else {
          const initial: ScheduleMap = {};
          seedData.forEach(d => {
            if (d.location || d.notes) {
              initial[d.date] = { location: d.location, notes: d.notes };
            }
          });
          await storage.set(STORAGE_KEY, initial);
          setSchedule(initial);
        }
      } catch (e) {
        console.error('Failed to load data', e);
      } finally {
        setLoading(false);
      }
    };
    loadData();
  }, []);

  const saveSchedule = async (newSchedule: ScheduleMap) => {
    setSchedule(newSchedule);
    await storage.set(STORAGE_KEY, newSchedule);
  };

  const executeReset = async () => {
    const initial: ScheduleMap = {};
    seedData.forEach(d => {
      if (d.location || d.notes) {
        initial[d.date] = { location: d.location, notes: d.notes };
      }
    });
    await saveSchedule(initial);
    setShowResetConfirm(false);
  };

  if (loading) return <div className="flex items-center justify-center h-screen">Loading...</div>;

  return (
    <div className="min-h-screen pb-12">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">NC East Travel Schedule</h1>
            <p className="text-sm text-slate-500">{currentDate.substring(0, 4)} Regional Operations Calendar</p>
          </div>
          <div className="flex bg-slate-100 p-1 rounded-lg self-start sm:self-auto">
            {(['month', 'week', 'stats'] as const).map(v => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`px-4 py-1.5 rounded-md text-sm font-medium capitalize transition-colors ${
                  view === v ? 'bg-[#1B5299] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Quick Actions */}
      {view !== 'stats' && (
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap gap-2">
          <button
            onClick={() => setCurrentDate(getTodayStr())}
            className="px-3 py-1.5 bg-[#1B5299] text-white text-sm font-medium rounded-md hover:bg-blue-800 transition-colors"
          >
            Go to Today
          </button>
          <button
            onClick={() => setShowAI(true)}
            className="px-3 py-1.5 bg-[#0E8E82] text-white text-sm font-medium rounded-md hover:bg-teal-700 transition-colors"
          >
            Generate Week
          </button>
          <button
            onClick={() => setShowResetConfirm(true)}
            className="px-3 py-1.5 bg-white border border-slate-300 text-slate-700 text-sm font-medium rounded-md hover:bg-slate-50 transition-colors ml-auto"
          >
            Reset to Original
          </button>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 py-4">
        {view === 'month' && <MonthView currentDate={currentDate} setCurrentDate={setCurrentDate} schedule={schedule} onEdit={setEditDate} />}
        {view === 'week' && <WeekView currentDate={currentDate} setCurrentDate={setCurrentDate} schedule={schedule} onEdit={setEditDate} onCopy={() => setShowCopy(true)} />}
        {view === 'stats' && <StatsView schedule={schedule} />}
      </main>

      {/* Modals */}
      {editDate && (
        <EditModal
          date={editDate}
          entry={schedule[editDate]}
          onClose={() => setEditDate(null)}
          onSave={async (entry) => {
            const newSchedule = { ...schedule };
            if (!entry.location && !entry.notes && !entry.internalNotes) {
              delete newSchedule[editDate];
            } else {
              newSchedule[editDate] = entry;
            }
            await saveSchedule(newSchedule);
            setEditDate(null);
          }}
        />
      )}
      {showCopy && <CopyModal date={currentDate} schedule={schedule} onClose={() => setShowCopy(false)} />}
      {showAI && <AIModal currentDate={currentDate} schedule={schedule} onClose={() => setShowAI(false)} onSave={async (updates) => {
        const newSchedule = { ...schedule };
        for (const [date, entry] of Object.entries(updates)) {
          newSchedule[date] = { ...newSchedule[date], ...entry };
        }
        await saveSchedule(newSchedule);
        setCurrentDate(Object.keys(updates)[0] || currentDate);
        setView('week');
        setShowAI(false);
      }} />}
      {showResetConfirm && (
        <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full">
            <h3 className="text-lg font-bold text-slate-800 mb-2">Reset Schedule?</h3>
            <p className="text-sm text-slate-600 mb-6">Are you sure you want to reset to the original seed data? All your edits, AI-generated days, and notes will be permanently lost.</p>
            <div className="flex justify-end gap-2">
              <button onClick={() => setShowResetConfirm(false)} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-md">Cancel</button>
              <button onClick={executeReset} className="px-4 py-2 text-sm font-medium text-white bg-red-600 hover:bg-red-700 rounded-md">Yes, Reset</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- Views ---

function MonthView({ currentDate, setCurrentDate, schedule, onEdit }: { currentDate: string, setCurrentDate: (d: string) => void, schedule: ScheduleMap, onEdit: (d: string) => void }) {
  const monthStart = getMonthStart(currentDate);
  const startDate = new Date(monthStart + 'T12:00:00');
  const startDay = startDate.getDay();
  const daysInMonth = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 0).getDate();
  
  const gridStart = new Date(startDate);
  gridStart.setDate(gridStart.getDate() - startDay);

  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setDate(d.getDate() + i);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    cells.push(dateStr);
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
        <h2 className="text-lg font-bold text-slate-800">{formatDate(currentDate, 'month')}</h2>
        <div className="flex gap-2">
          <button onClick={() => setCurrentDate(addDays(monthStart, -1))} className="p-1.5 hover:bg-slate-100 rounded-md"><ChevronLeft size={20} /></button>
          <button onClick={() => setCurrentDate(addDays(monthStart, 32))} className="p-1.5 hover:bg-slate-100 rounded-md"><ChevronRight size={20} /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => (
          <div key={d} className="py-2 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 auto-rows-fr">
        {cells.map((dateStr, i) => {
          const isCurrentMonth = dateStr.startsWith(monthStart.substring(0, 7));
          const isToday = dateStr === getTodayStr();
          const isWeekend = i % 7 === 0 || i % 7 === 6;
          const entry = schedule[dateStr];
          const tags = entry?.location ? parseTags(entry.location) : [];

          return (
            <div
              key={dateStr}
              onClick={() => onEdit(dateStr)}
              className={`min-h-[88px] p-2 border-r border-b border-slate-100 cursor-pointer transition-colors
                ${!isCurrentMonth ? 'opacity-40 bg-slate-50' : ''}
                ${isWeekend && isCurrentMonth ? 'bg-[#f8fafc]' : 'bg-white'}
                ${isToday ? 'bg-[#EFF6FF] ring-1 ring-inset ring-[#1B5299] z-10' : 'hover:bg-slate-50'}
              `}
            >
              <div className="flex justify-between items-start mb-1">
                <span className={`text-sm ${isToday ? 'font-bold text-[#1B5299]' : 'font-medium text-slate-700'}`}>
                  {parseInt(dateStr.split('-')[2], 10)}
                </span>
                <div className="flex gap-1">
                  {entry?.notes && <div className="w-2 h-2 rounded-full bg-[#C47E12]" title="Has notes" />}
                  {entry?.internalNotes && <div className="w-2 h-2 rounded-full bg-[#B8960F]" title="Has internal notes" />}
                </div>
              </div>
              <div className="flex flex-wrap gap-y-1 items-center">
                {tags.length > 0 ? tags.map((t, j) => <Tag key={j} text={t} />) : (
                  !isWeekend && <span className="text-slate-300 text-xs">---</span>
                )}
                {tags.some(t => isQSRMonth(dateStr) && isFacility(t)) && (
                  <span className="inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700 border border-red-200 ml-1 mb-1 shadow-sm" title="Quarterly Strategy Review">QSR</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekView({ currentDate, setCurrentDate, schedule, onEdit, onCopy }: { currentDate: string, setCurrentDate: (d: string) => void, schedule: ScheduleMap, onEdit: (d: string) => void, onCopy: () => void }) {
  const monday = getMonday(currentDate);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const isCurrentWeek = days.includes(getTodayStr());
  const [emailStatus, setEmailStatus] = useState<'idle' | 'opening'>('idle');

  const handleEmail = () => {
    const headerText = `${formatDate(days[0], 'short')} - ${formatDate(days[4], 'short')}, ${days[0].substring(0, 4)}`;
    const subject = `Schedule: ${headerText}`;
    
    // Create a temporary div to hold the HTML table for copying
    const tempDiv = document.createElement('div');
    tempDiv.style.position = 'absolute';
    tempDiv.style.left = '-9999px';
    tempDiv.innerHTML = `
      <table style="width: 100%; border-collapse: collapse; font-family: Calibri, sans-serif; font-size: 11pt;">
        <thead>
          <tr>
            <th style="background-color: #f1f5f9; color: #1e293b; padding: 8px; text-align: left; border: 1px solid #cbd5e1; width: 10%;">Day</th>
            <th style="background-color: #f1f5f9; color: #1e293b; padding: 8px; text-align: left; border: 1px solid #cbd5e1; width: 15%;">Date</th>
            <th style="background-color: #f1f5f9; color: #1e293b; padding: 8px; text-align: left; border: 1px solid #cbd5e1; width: 25%;">Location</th>
            <th style="background-color: #f1f5f9; color: #1e293b; padding: 8px; text-align: left; border: 1px solid #cbd5e1; width: 50%;">Notes</th>
          </tr>
        </thead>
        <tbody>
          ${days.slice(0, 5).map((d, i) => {
            const entry = schedule[d];
            const bg = i % 2 === 0 ? '#ffffff' : '#f8fafc';
            return `
              <tr style="background-color: ${bg};">
                <td style="padding: 8px; border: 1px solid #e2e8f0; vertical-align: top;">${formatDate(d, 'day')}</td>
                <td style="padding: 8px; border: 1px solid #e2e8f0; vertical-align: top;">${formatDate(d, 'short')}</td>
                <td style="padding: 8px; border: 1px solid #e2e8f0; vertical-align: top;">${entry?.location || ''}</td>
                <td style="padding: 8px; border: 1px solid #e2e8f0; vertical-align: top; white-space: pre-wrap;">${entry?.notes || ''}</td>
              </tr>
            `;
          }).join('')}
        </tbody>
      </table>
    `;
    document.body.appendChild(tempDiv);
    
    const range = document.createRange();
    range.selectNode(tempDiv);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    
    try {
      document.execCommand('copy');
      setEmailStatus('opening');
      setTimeout(() => setEmailStatus('idle'), 3000);
      
      const bodyText = "I've copied the schedule table to my clipboard. Just press Paste (Ctrl+V or Cmd+V) right here!";
      window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyText)}`;
    } catch (err) {
      console.error('Copy failed', err);
    }
    
    sel?.removeAllRanges();
    document.body.removeChild(tempDiv);
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200">
      <div className="sticky top-0 z-10 bg-white rounded-t-xl flex items-center justify-between px-6 py-4 border-b border-slate-200 shadow-sm">
        <div className="flex items-center gap-4">
          <h2 className="text-lg font-bold text-slate-800">{formatDate(days[0], 'short')} - {formatDate(days[6], 'short')}, {days[0].substring(0, 4)}</h2>
          {!isCurrentWeek && (
            <button onClick={() => setCurrentDate(getTodayStr())} className="text-xs font-medium text-[#1B5299] hover:underline">
              Today
            </button>
          )}
        </div>
        <div className="flex gap-2 items-center">
          <button onClick={handleEmail} className="px-3 py-1.5 text-sm font-medium text-[#1B5299] bg-blue-50 rounded-md hover:bg-blue-100 flex items-center gap-1.5 transition-colors">
            {emailStatus === 'opening' ? <Check size={16} className="text-[#1B5299]" /> : null}
            {emailStatus === 'opening' ? 'Copied & Opening...' : 'Email Week'}
          </button>
          <button onClick={onCopy} className="px-3 py-1.5 text-sm font-medium text-[#1B5299] bg-blue-50 rounded-md hover:bg-blue-100 mr-2">
            Copy Week
          </button>
          <button onClick={() => setCurrentDate(addDays(monday, -7))} className="p-1.5 hover:bg-slate-100 rounded-md"><ChevronLeft size={20} /></button>
          <button onClick={() => setCurrentDate(addDays(monday, 7))} className="p-1.5 hover:bg-slate-100 rounded-md"><ChevronRight size={20} /></button>
        </div>
      </div>
      <div className="flex flex-col">
        {days.map((dateStr, i) => {
          const isToday = dateStr === getTodayStr();
          const isWeekend = i > 4;
          const entry = schedule[dateStr];
          const tags = entry?.location ? parseTags(entry.location) : [];
          const isEmptyWeekend = isWeekend && !entry?.location && !entry?.notes;

          return (
            <div
              key={dateStr}
              onClick={() => onEdit(dateStr)}
              className={`flex border-b border-slate-100 cursor-pointer transition-colors group
                ${isToday ? 'bg-[#EFF6FF] border-l-4 border-l-[#1B5299]' : 'hover:bg-slate-50 border-l-4 border-l-transparent'}
                ${isEmptyWeekend ? 'opacity-45 bg-slate-50' : ''}
              `}
            >
              <div className="w-20 py-4 flex flex-col items-center justify-center border-r border-slate-100 shrink-0">
                <span className={`text-sm font-bold uppercase ${isToday ? 'text-[#1B5299]' : 'text-slate-500'}`}>{formatDate(dateStr, 'day')}</span>
                <span className={`text-2xl ${isToday ? 'font-bold text-[#1B5299]' : 'font-medium text-slate-800'}`}>{parseInt(dateStr.split('-')[2], 10)}</span>
              </div>
              <div className="p-4 flex-1 min-w-0">
                <div className="flex flex-wrap gap-2 mb-2 items-center">
                  {tags.length > 0 ? tags.map((t, j) => <Tag key={j} text={t} />) : (
                    <span className="text-slate-400 text-base italic">Empty</span>
                  )}
                  {tags.some(t => isQSRMonth(dateStr) && isFacility(t)) && (
                    <span className="inline-block px-2 py-1 rounded text-xs font-bold bg-red-100 text-red-700 border border-red-200 mb-1 shadow-sm" title="Quarterly Strategy Review">QSR</span>
                  )}
                </div>
                {entry?.notes && <p className="text-base text-slate-700 mt-2 whitespace-pre-wrap">{entry.notes}</p>}
                {entry?.internalNotes && (
                  <div className="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded flex items-start gap-2">
                    <div className="w-2 h-2 rounded-full bg-[#B8960F] mt-1.5 shrink-0" />
                    <span className="whitespace-pre-wrap">{entry.internalNotes}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatsView({ schedule }: { schedule: ScheduleMap }) {
  const today = getTodayStr();
  const [activeStat, setActiveStat] = useState<string | null>(null);

  const stats = useMemo(() => {
    let daysCompleted = 0;
    let siteVisits = 0;
    let officeDays = 0;
    let fieldDays = 0;
    let finReviews = 0;
    let ptoUsed = 0;
    let ptoPlanned = 0;
    let holidays = 0;
    let conference = 0;
    
    const facilityCounts: Record<string, number> = {};
    FACILITIES.forEach(f => facilityCounts[f] = 0);
    
    const monthlyVisits: Record<string, Record<string, number>> = {};
    const currentYear = today.substring(0, 4);
    for (let i = 1; i <= 12; i++) {
      const m = `${currentYear}-${String(i).padStart(2, '0')}`;
      monthlyVisits[m] = {};
      FACILITIES.forEach(f => monthlyVisits[m][f] = 0);
    }

    const drillDowns: Record<string, { date: string, entry: Entry }[]> = {
      daysCompleted: [], siteVisits: [], officeDays: [], fieldDays: [], finReviews: [],
      ptoUsed: [], ptoPlanned: [], holidays: [], conference: []
    };
    FACILITIES.forEach(f => drillDowns[f] = []);

    Object.entries(schedule).forEach(([date, entry]) => {
      const isPast = date < today;
      const loc = entry.location || '';
      const notes = (entry.notes || '').toLowerCase();
      const tags = parseTags(loc);
      
      const hasFacility = FACILITIES.some(f => loc.includes(f));
      const hasFR = loc.includes('Financial Reviews') || notes.includes('financial review');
      const hasPTO = loc.toLowerCase().includes('pto') || notes.includes('pto');
      const hasHoliday = loc.includes('Holiday');
      const hasConference = loc.includes('Conference');
      const hasOffice = loc.includes('Office');

      if (hasPTO) {
        drillDowns.ptoPlanned.push({ date, entry });
        ptoPlanned++;
        if (isPast) {
          ptoUsed++;
          drillDowns.ptoUsed.push({ date, entry });
        }
      }

      if (isPast) {
        if (loc || notes) {
          daysCompleted++;
          drillDowns.daysCompleted.push({ date, entry });
        }
        
        if (hasFacility) {
          fieldDays++;
          drillDowns.fieldDays.push({ date, entry });
          const facs = getAllFacilities(loc);
          facs.forEach(f => {
            siteVisits++;
            facilityCounts[f]++;
            drillDowns.siteVisits.push({ date, entry });
            drillDowns[f].push({ date, entry });
            const month = date.substring(0, 7);
            if (monthlyVisits[month]) monthlyVisits[month][f]++;
          });
        }
        
        if (hasOffice) {
          officeDays++;
          drillDowns.officeDays.push({ date, entry });
        }
        
        if (hasFR) {
          finReviews++;
          drillDowns.finReviews.push({ date, entry });
        }
        
        if (hasHoliday) {
          holidays++;
          drillDowns.holidays.push({ date, entry });
        }
        
        if (hasConference) {
          conference++;
          drillDowns.conference.push({ date, entry });
        }
      }
    });

    // Sort drilldowns by date
    Object.values(drillDowns).forEach(arr => arr.sort((a, b) => a.date.localeCompare(b.date)));

    return {
      daysCompleted, siteVisits, officeDays, fieldDays, finReviews,
      ptoUsed, ptoPlanned, holidays, conference,
      facilityCounts, monthlyVisits, drillDowns
    };
  }, [schedule, today]);

  const yesterday = addDays(today, -1);

  const StatBox = ({ id, label, value, color }: { id: string, label: string, value: number, color: string }) => {
    const isActive = activeStat === id;
    return (
      <div 
        onClick={() => setActiveStat(isActive ? null : id)}
        className={`bg-white p-4 rounded-xl shadow-sm border cursor-pointer transition-all relative ${isActive ? 'ring-1' : 'border-slate-200 hover:border-slate-300'}`}
        style={{ borderColor: isActive ? color : undefined, boxShadow: isActive ? `0 0 0 1px ${color}` : undefined }}
      >
        <div className="text-3xl font-bold text-slate-800 mb-1">{value}</div>
        <div className="text-xs font-medium text-slate-500 uppercase tracking-wide">{label}</div>
        {isActive && (
          <div className="absolute -bottom-2.5 left-1/2 -translate-x-1/2 w-4 h-4 bg-white border-b border-r transform rotate-45" style={{ borderColor: color }} />
        )}
      </div>
    );
  };

  const activeDrillDown = activeStat ? stats.drillDowns[activeStat] : null;

  return (
    <div className="max-w-[800px] mx-auto space-y-6">
      <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-lg flex items-center gap-3">
        <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
        <span className="font-medium">Stats through {formatDate(yesterday, 'full')}</span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
        <StatBox id="daysCompleted" label="Days Completed" value={stats.daysCompleted} color="#1B5299" />
        <StatBox id="siteVisits" label="Site Visits" value={stats.siteVisits} color="#1A8A5C" />
        <StatBox id="officeDays" label="Office Days" value={stats.officeDays} color="#64748B" />
        <StatBox id="fieldDays" label="Field Days" value={stats.fieldDays} color="#C47E12" />
        <StatBox id="finReviews" label="Fin. Reviews" value={stats.finReviews} color="#1B5299" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatBox id="ptoUsed" label="PTO Used" value={stats.ptoUsed} color="#B8960F" />
        <StatBox id="ptoPlanned" label="PTO Planned" value={stats.ptoPlanned} color="#B8960F" />
        <StatBox id="holidays" label="Holidays" value={stats.holidays} color="#B8960F" />
        <StatBox id="conference" label="Conference" value={stats.conference} color="#B34D7A" />
      </div>

      {activeDrillDown && (
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden mt-4 animate-in fade-in slide-in-from-top-4">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
            <h3 className="font-bold text-slate-800 capitalize">{activeStat.replace(/([A-Z])/g, ' $1').trim()} ({activeDrillDown.length})</h3>
            <button onClick={() => setActiveStat(null)} className="p-1 hover:bg-slate-200 rounded-md text-slate-500"><X size={16} /></button>
          </div>
          <div className="max-h-64 overflow-y-auto p-2">
            {activeDrillDown.length === 0 ? (
              <div className="p-4 text-center text-slate-500 italic">No records found.</div>
            ) : (
              <div className="flex flex-col gap-1">
                {activeDrillDown.map(({ date, entry }) => (
                  <div key={date} className="flex flex-col sm:flex-row sm:items-center gap-2 p-2 hover:bg-slate-50 rounded-lg text-sm">
                    <div className="w-24 font-medium text-slate-600 shrink-0">{formatDate(date, 'short')}</div>
                    <div className="flex flex-wrap gap-1 w-48 shrink-0">
                      {parseTags(entry.location || '').map((t, i) => <Tag key={i} text={t} />)}
                    </div>
                    <div className="text-slate-600 truncate">{entry.notes}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Facility Visits */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
          <h3 className="text-lg font-bold text-slate-800 mb-4">Facility Visits</h3>
          <div className="space-y-3">
            {Object.entries(stats.facilityCounts)
              .sort((a, b) => b[1] - a[1])
              .map(([fac, count]) => {
                const pct = stats.siteVisits ? Math.round((count / stats.siteVisits) * 100) : 0;
                const color = COLOR_MAP[fac] || COLOR_MAP.Default;
                const isActive = activeStat === fac;
                return (
                  <div 
                    key={fac} 
                    onClick={() => setActiveStat(isActive ? null : fac)}
                    className={`cursor-pointer group p-2 -mx-2 rounded-lg transition-colors ${isActive ? 'bg-slate-50 ring-1 ring-slate-200' : 'hover:bg-slate-50'}`}
                  >
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-medium text-slate-700 group-hover:text-slate-900">{fac}</span>
                      <span className="text-slate-500">{count} ({pct}%)</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: color }} />
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        {/* Time Allocation */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
          <h3 className="text-lg font-bold text-slate-800 mb-4">Time Allocation</h3>
          <div className="space-y-3 mb-6">
            {[
              { label: 'Facility Visits', count: stats.fieldDays, color: '#1A8A5C' },
              { label: 'Office', count: stats.officeDays, color: '#64748B' },
              { label: 'Fin. Reviews', count: stats.finReviews, color: '#1B5299' },
              { label: 'PTO (Used)', count: stats.ptoUsed, color: '#B8960F' },
              { label: 'Holidays', count: stats.holidays, color: '#B8960F' },
              { label: 'Conference', count: stats.conference, color: '#B34D7A' },
            ].map(item => {
              const total = stats.daysCompleted || 1;
              const pct = Math.round((item.count / total) * 100);
              return (
                <div key={item.label}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-slate-700">{item.label}</span>
                    <span className="text-slate-500">{item.count} ({pct}%)</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: item.color }} />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="pt-4 border-t border-slate-100">
            <div className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-2">Summary</div>
            <div className="h-4 rounded-full overflow-hidden flex w-full">
              {[
                { count: stats.fieldDays, color: '#1A8A5C' },
                { count: stats.officeDays, color: '#64748B' },
                { count: stats.finReviews, color: '#1B5299' },
                { count: stats.ptoUsed, color: '#B8960F' },
                { count: stats.holidays, color: '#B8960F' },
                { count: stats.conference, color: '#B34D7A' },
              ].map((item, i) => {
                const total = stats.daysCompleted || 1;
                const pct = (item.count / total) * 100;
                if (pct === 0) return null;
                return <div key={i} style={{ width: `${pct}%`, backgroundColor: item.color }} className="h-full" title={`${Math.round(pct)}%`} />;
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Monthly Breakdown */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 overflow-x-auto">
        <h3 className="text-lg font-bold text-slate-800 mb-4">Monthly Breakdown</h3>
        <table className="w-full text-sm text-left">
          <thead>
            <tr>
              <th className="pb-3 font-medium text-slate-500">Month</th>
              {FACILITIES.map(f => <th key={f} className="pb-3 font-medium text-slate-500 text-center">{f.substring(0, 3)}</th>)}
            </tr>
          </thead>
          <tbody>
            {Object.entries(stats.monthlyVisits).map(([month, counts]) => {
              const d = new Date(month + '-01T12:00:00');
              return (
                <tr key={month} className="border-t border-slate-100">
                  <td className="py-2 font-medium text-slate-700">{d.toLocaleDateString('en-US', { month: 'short' })}</td>
                  {FACILITIES.map(f => {
                    const count = counts[f];
                    const color = COLOR_MAP[f];
                    const opacity = count === 0 ? 0 : Math.max(0.15, Math.min(1, count / 8));
                    return (
                      <td key={f} className="py-2 px-1 text-center">
                        <div 
                          className="w-8 h-8 mx-auto rounded flex items-center justify-center text-xs font-medium"
                          style={{ 
                            backgroundColor: count > 0 ? color : 'transparent',
                            opacity: count > 0 ? opacity : 1,
                            color: count > 0 ? (opacity > 0.5 ? 'white' : '#0f172a') : '#cbd5e1'
                          }}
                        >
                          {count > 0 ? count : '-'}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Legend */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200">
        <h3 className="text-sm font-bold text-slate-800 mb-3 uppercase tracking-wider">Legend</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
          {ALL_LOCATIONS.map(loc => (
            <div key={loc} className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full" style={{ backgroundColor: COLOR_MAP[loc] || COLOR_MAP.Default }} />
              <span className="text-sm text-slate-600">{loc}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// --- Modals ---

function EditModal({ date, entry, onClose, onSave }: { date: string, entry?: Entry, onClose: () => void, onSave: (e: Entry) => void }) {
  const [selected, setSelected] = useState<string[]>(entry?.location ? parseTags(entry.location) : []);
  const [notes, setNotes] = useState(entry?.notes || '');
  const [internalNotes, setInternalNotes] = useState(entry?.internalNotes || '');

  const toggleTag = (tag: string) => {
    setSelected(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-800">{formatDate(date, 'full')}</h2>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 rounded-md text-slate-500"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-3">Location</label>
            <div className="flex flex-wrap gap-2">
              {ALL_LOCATIONS.map(loc => {
                const isSel = selected.includes(loc);
                const color = COLOR_MAP[loc] || COLOR_MAP.Default;
                return (
                  <button
                    key={loc}
                    onClick={() => toggleTag(loc)}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors
                      ${isSel ? 'text-white border-transparent' : 'bg-white hover:bg-slate-50'}
                    `}
                    style={{ 
                      backgroundColor: isSel ? color : undefined,
                      borderColor: isSel ? undefined : color,
                      color: isSel ? 'white' : color
                    }}
                  >
                    {loc}
                  </button>
                );
              })}
            </div>
            {selected.length > 0 && (
              <div className="mt-3 p-3 bg-slate-50 rounded-lg border border-slate-200 flex flex-wrap gap-1">
                {selected.map(t => <Tag key={t} text={t} />)}
              </div>
            )}
          </div>
          
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-1">Notes <span className="text-slate-400 font-normal">(included in copy/export)</span></label>
            <textarea
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full border border-slate-300 rounded-lg p-3 text-sm focus:ring-2 focus:ring-[#1B5299] focus:border-transparent outline-none min-h-[100px]"
              placeholder="Add shared notes..."
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-amber-800 mb-1">Internal Notes <span className="text-amber-600/70 font-normal">(private, not shared)</span></label>
            <textarea
              value={internalNotes}
              onChange={e => setInternalNotes(e.target.value)}
              className="w-full border border-amber-200 bg-[#FFFBEB] rounded-lg p-3 text-sm focus:ring-2 focus:ring-amber-400 focus:border-transparent outline-none min-h-[80px] text-amber-900 placeholder:text-amber-300"
              placeholder="Add private notes..."
            />
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-between">
          <button onClick={() => setSelected([])} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900">Clear Tags</button>
          <div className="flex gap-2">
            <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-md">Cancel</button>
            <button 
              onClick={() => onSave({ location: selected.join(', '), notes, internalNotes })}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1B5299] hover:bg-blue-800 rounded-md"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CopyModal({ date, schedule, onClose }: { date: string, schedule: ScheduleMap, onClose: () => void }) {
  const monday = getMonday(date);
  const days = Array.from({ length: 5 }, (_, i) => addDays(monday, i)); // Mon-Fri
  const tableRef = useRef<HTMLTableElement>(null);
  const [copied, setCopied] = useState(false);
  const [subjectCopied, setSubjectCopied] = useState(false);

  const subjectLine = `Schedule: ${formatDate(days[0], 'short')} - ${formatDate(days[4], 'short')}, ${days[0].substring(0, 4)}`;

  const handleCopy = () => {
    if (!tableRef.current) return;
    const range = document.createRange();
    range.selectNode(tableRef.current);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    try {
      document.execCommand('copy');
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Copy failed', err);
    }
  };

  const handleCopySubject = () => {
    navigator.clipboard.writeText(subjectLine);
    setSubjectCopied(true);
    setTimeout(() => setSubjectCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-800">Copy Week Schedule</h2>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 rounded-md text-slate-500"><X size={20} /></button>
        </div>
        <div className="p-6 overflow-y-auto flex-1 bg-slate-50">
          <div className="mb-6">
            <label className="block text-sm font-semibold text-slate-700 mb-2">Email Subject Line</label>
            <div className="flex gap-2">
              <input type="text" readOnly value={subjectLine} className="flex-1 border border-slate-300 rounded-md px-3 py-2 text-sm bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1B5299]" />
              <button onClick={handleCopySubject} className="px-4 py-2 bg-white border border-slate-300 rounded-md text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 transition-colors">
                {subjectCopied ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} className="text-slate-500" />}
                {subjectCopied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
          <div className="mb-2">
            <label className="block text-sm font-semibold text-slate-700 mb-2">Email Body (HTML Table)</label>
          </div>
          <div className="bg-white p-4 border border-slate-200 shadow-sm rounded-lg overflow-x-auto">
            <table ref={tableRef} style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'Calibri, sans-serif', fontSize: '11pt' }}>
              <thead>
                <tr>
                  <th style={{ backgroundColor: '#f1f5f9', color: '#1e293b', padding: '8px', textAlign: 'left', border: '1px solid #cbd5e1', width: '10%' }}>Day</th>
                  <th style={{ backgroundColor: '#f1f5f9', color: '#1e293b', padding: '8px', textAlign: 'left', border: '1px solid #cbd5e1', width: '15%' }}>Date</th>
                  <th style={{ backgroundColor: '#f1f5f9', color: '#1e293b', padding: '8px', textAlign: 'left', border: '1px solid #cbd5e1', width: '25%' }}>Location</th>
                  <th style={{ backgroundColor: '#f1f5f9', color: '#1e293b', padding: '8px', textAlign: 'left', border: '1px solid #cbd5e1', width: '50%' }}>Notes</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d, i) => {
                  const entry = schedule[d];
                  const bg = i % 2 === 0 ? '#ffffff' : '#f8fafc';
                  return (
                    <tr key={d} style={{ backgroundColor: bg }}>
                      <td style={{ padding: '8px', border: '1px solid #e2e8f0', verticalAlign: 'top' }}>{formatDate(d, 'day')}</td>
                      <td style={{ padding: '8px', border: '1px solid #e2e8f0', verticalAlign: 'top' }}>{formatDate(d, 'short')}</td>
                      <td style={{ padding: '8px', border: '1px solid #e2e8f0', verticalAlign: 'top' }}>{entry?.location || ''}</td>
                      <td style={{ padding: '8px', border: '1px solid #e2e8f0', verticalAlign: 'top', whiteSpace: 'pre-wrap' }}>{entry?.notes || ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-200 flex justify-between items-center">
          <div className="text-sm text-slate-500">
            {copied ? <span className="flex items-center text-emerald-600"><Check size={16} className="mr-1" /> Copied to clipboard</span> : 'Click "Select All & Copy" to copy to clipboard'}
          </div>
          <div className="flex gap-2">
            <button onClick={handleCopy} className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md">Select All & Copy</button>
            <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-white bg-[#1B5299] hover:bg-blue-800 rounded-md">Done</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function AIModal({ currentDate, schedule, onClose, onSave }: { currentDate: string, schedule: ScheduleMap, onClose: () => void, onSave: (u: ScheduleMap) => void }) {
  const [weekStart, setWeekStart] = useState(() => {
    const today = getTodayStr();
    const d = new Date(today + 'T12:00:00');
    if (d.getDay() === 0 || d.getDay() === 6) {
      return getMonday(addDays(today, d.getDay() === 0 ? 1 : 2));
    }
    return getMonday(today);
  });
  
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<any[] | null>(null);

  const days = Array.from({ length: 5 }, (_, i) => addDays(weekStart, i));
  const filledCount = days.filter(d => schedule[d]?.location).length;
  
  let statusColor = 'text-emerald-600';
  let statusText = 'Open week';
  if (filledCount === 5) {
    statusColor = 'text-red-600';
    statusText = 'Fully scheduled';
  } else if (filledCount > 0) {
    statusColor = 'text-amber-600';
    statusText = `${filledCount}/5 days filled`;
  }

  const generate = async () => {
    setLoading(true);
    setError(null);
    try {
      if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is missing.");
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      // Calculate YTD stats
      const ytdCounts: Record<string, number> = {};
      FACILITIES.forEach(f => ytdCounts[f] = 0);
      Object.entries(schedule).forEach(([d, e]) => {
        if (d < weekStart && e.location) {
          getAllFacilities(e.location).forEach(f => ytdCounts[f]++);
        }
      });

      // Get last 8 weeks history
      const historyStart = addDays(weekStart, -56);
      const history = Object.entries(schedule)
        .filter(([d, e]) => d >= historyStart && d < weekStart && e.location)
        .map(([d, e]) => `${d}: ${e.location}`)
        .join('\n');

      const currentWeekStatus = days.map(d => {
        const e = schedule[d];
        return e?.location ? `${d}: [ALREADY SCHEDULED: ${e.location}] DO NOT CHANGE. Notes: ${e.notes || 'none'}` : `${d}: Empty`;
      }).join('\n');

      const prompt = `
Target Week: ${days[0]} to ${days[4]}

YTD Facility Visits (up to target week):
${JSON.stringify(ytdCounts, null, 2)}

Last 8 Weeks History:
${history || 'None'}

Current Target Week Status:
${currentWeekStatus}
`;

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: prompt,
        config: {
          temperature: 0.2,
          responseMimeType: 'application/json',
          systemInstruction: `You are a scheduling assistant for Chase Flowers, RDO for CCH Healthcare's NC East Region, overseeing 6 SNFs: Cabarrus, Carver, Maple Leaf, Pinehurst, Pineville, Ridgewood.
Other tags: Office, Financial Reviews, PTO, Holiday, Conference.

RULES:
1. Monday & Thursday: Charlotte Metro ONLY (Cabarrus, Pineville, or Maple Leaf).
2. Tuesday & Wednesday: Any facility. Balance based on YTD and history.
3. Wednesday: Only day Ridgewood can be scheduled (roughly once per month).
4. Friday: Default to "Office".
5. 2nd Thursday of each month is "Financial Reviews".
6. ONE FACILITY PER DAY ONLY. No split days. No comma-separated locations.
7. Use exact standardized names.
8. For days marked [ALREADY SCHEDULED], you MUST output them exactly as they are with reasoning "Already scheduled." DO NOT CHANGE THEM.`,
          responseSchema: {
            type: Type.ARRAY,
            description: "A schedule of exactly 5 days from Monday to Friday.",
            items: {
              type: Type.OBJECT,
              properties: {
                date: { type: Type.STRING, description: "YYYY-MM-DD" },
                location: { type: Type.STRING },
                notes: { type: Type.STRING },
                reasoning: { type: Type.STRING, description: "One sentence explaining why." }
              },
              required: ["date", "location", "notes", "reasoning"]
            }
          }
        }
      });

      const text = response.text || '[]';
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed) || parsed.length !== 5) throw new Error("Invalid response format from AI.");
      setResults(parsed);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to generate schedule.");
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-xl shadow-xl p-8 flex flex-col items-center max-w-sm w-full">
          <Loader2 className="animate-spin text-[#0E8E82] mb-4" size={48} />
          <h3 className="text-lg font-bold text-slate-800">Generating schedule...</h3>
          <p className="text-sm text-slate-500 mt-2 text-center">Analyzing history and balancing facility visits for {formatDate(days[0], 'short')} - {formatDate(days[4], 'short')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-xl shadow-xl p-6 max-w-sm w-full">
          <h3 className="text-lg font-bold text-red-600 mb-2">Generation Failed</h3>
          <p className="text-sm text-slate-700 mb-6">{error}</p>
          <div className="flex justify-end gap-2">
            <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-md">Cancel</button>
            <button onClick={generate} className="px-4 py-2 text-sm font-medium text-white bg-[#0E8E82] hover:bg-teal-700 rounded-md">Try Again</button>
          </div>
        </div>
      </div>
    );
  }

  if (results) {
    return (
      <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
        <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
            <h2 className="text-lg font-bold text-slate-800">Proposed Schedule</h2>
            <button onClick={onClose} className="p-1 hover:bg-slate-100 rounded-md text-slate-500"><X size={20} /></button>
          </div>
          <div className="p-6 overflow-y-auto flex-1 bg-slate-50 space-y-3">
            {results.map((r, i) => {
              const isLocked = r.reasoning === "Already scheduled." || schedule[r.date]?.location;
              return (
                <div key={r.date} className={`bg-white p-4 rounded-lg border border-slate-200 shadow-sm flex gap-4 ${isLocked ? 'opacity-60 bg-slate-50' : ''}`}>
                  <div className="w-16 shrink-0 text-center">
                    <div className="text-xs font-bold text-slate-500 uppercase">{formatDate(r.date, 'day')}</div>
                    <div className="text-lg font-bold text-slate-800">{parseInt(r.date.split('-')[2], 10)}</div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      {r.location ? <Tag text={r.location} /> : <span className="text-sm text-slate-400 italic">Empty</span>}
                      {isLocked && <span className="flex items-center text-xs font-medium text-slate-500 bg-slate-200 px-2 py-0.5 rounded"><Lock size={12} className="mr-1" /> Locked</span>}
                    </div>
                    {r.notes && <p className="text-sm text-slate-700 mb-1">{r.notes}</p>}
                    {!isLocked && r.reasoning && <p className="text-xs text-slate-500 italic mt-2">{r.reasoning}</p>}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="px-6 py-4 border-t border-slate-200 flex justify-between bg-white">
            <button onClick={() => setResults(null)} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-md">Pick Week</button>
            <div className="flex gap-2">
              <button onClick={generate} className="px-4 py-2 text-sm font-medium text-[#0E8E82] bg-teal-50 hover:bg-teal-100 rounded-md">Regenerate</button>
              <button 
                onClick={() => {
                  const updates: ScheduleMap = {};
                  results.forEach(r => {
                    if (r.reasoning !== "Already scheduled.") {
                      updates[r.date] = { location: r.location, notes: r.notes || '' };
                    }
                  });
                  onSave(updates);
                }} 
                className="px-4 py-2 text-sm font-medium text-white bg-[#0E8E82] hover:bg-teal-700 rounded-md"
              >
                Accept & Save
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-slate-900/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 className="text-lg font-bold text-slate-800">Generate Schedule</h2>
          <button onClick={onClose} className="p-1 hover:bg-slate-100 rounded-md text-slate-500"><X size={20} /></button>
        </div>
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <button onClick={() => setWeekStart(addDays(weekStart, -7))} className="p-2 hover:bg-slate-100 rounded-full"><ChevronLeft size={24} /></button>
            <div className="text-center">
              <div className="font-bold text-slate-800">{formatDate(days[0], 'short')} - {formatDate(days[4], 'short')}</div>
              <div className={`text-sm font-medium ${statusColor}`}>{statusText}</div>
            </div>
            <button onClick={() => setWeekStart(addDays(weekStart, 7))} className="p-2 hover:bg-slate-100 rounded-full"><ChevronRight size={24} /></button>
          </div>
          
          <div className="space-y-2 mb-6">
            {days.map(d => {
              const e = schedule[d];
              return (
                <div key={d} className="flex items-center text-sm p-2 bg-slate-50 rounded border border-slate-100">
                  <span className="w-12 font-medium text-slate-500">{formatDate(d, 'day')}</span>
                  <div className="flex-1 flex flex-wrap gap-1">
                    {e?.location ? parseTags(e.location).map((t, i) => <Tag key={i} text={t} />) : <span className="text-slate-400 italic">Empty</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded-md">Cancel</button>
          <button 
            onClick={generate}
            className="px-4 py-2 text-sm font-medium text-white bg-[#0E8E82] hover:bg-teal-700 rounded-md"
          >
            {filledCount === 0 ? 'Generate Schedule' : filledCount === 5 ? 'Regenerate All' : `Fill ${5 - filledCount} Empty Days`}
          </button>
        </div>
      </div>
    </div>
  );
}
