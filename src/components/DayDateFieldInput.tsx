import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTHS_MAP: Record<string, number> = MONTHS_ID.reduce(
  (acc, m, i) => {
    acc[m.toLowerCase()] = i;
    acc[m.slice(0, 3).toLowerCase()] = i;
    return acc;
  },
  {} as Record<string, number>
);

const DAY_HEADERS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(year: number, monthIdx: number, day: number): string {
  return `${year}-${pad2(monthIdx + 1)}-${pad2(day)}`;
}

function parseIsoDate(iso: string): { year: number; monthIdx: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return null;
  return { year, monthIdx, day };
}

export function getIndonesianDayName(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  const dt = new Date(parsed.year, parsed.monthIdx, parsed.day);
  if (Number.isNaN(dt.getTime())) return '';
  return DAYS_ID[dt.getDay()];
}

function formatIsoToIndonesian(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  return `${pad2(parsed.day)} ${MONTHS_ID[parsed.monthIdx]} ${parsed.year}`;
}

export function parseDayDateValue(raw: string): { dayName: string; isoDate: string } {
  const text = (raw || '').trim();
  if (!text) return { dayName: '', isoDate: '' };

  const commaIdx = text.indexOf(',');
  const datePart = commaIdx >= 0 ? text.slice(commaIdx + 1).trim() : text;

  // Check ISO YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(datePart);
  if (isoMatch) {
    const isoDate = toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return { dayName: getIndonesianDayName(isoDate), isoDate };
  }

  // Check Indonesian "12 Desember 2026" or "12 Des 2026"
  const idMatch = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(datePart);
  if (idMatch) {
    const day = Number(idMatch[1]);
    const monthIdx = MONTHS_MAP[idMatch[2].toLowerCase()];
    const year = Number(idMatch[3]);
    if (monthIdx !== undefined && day >= 1 && day <= 31 && year >= 1900 && year <= 2100) {
      const isoDate = toIsoDate(year, monthIdx, day);
      return { dayName: getIndonesianDayName(isoDate), isoDate };
    }
  }

  // Check numeric "12-12-2026" or "12/12/2026"
  const numMatch = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(datePart);
  if (numMatch) {
    const day = Number(numMatch[1]);
    const monthIdx = Number(numMatch[2]) - 1;
    const year = Number(numMatch[3]);
    if (monthIdx >= 0 && monthIdx <= 11 && day >= 1 && day <= 31) {
      const isoDate = toIsoDate(year, monthIdx, day);
      return { dayName: getIndonesianDayName(isoDate), isoDate };
    }
  }

  return { dayName: '', isoDate: '' };
}

export function combineDayDateValue(isoDate: string): string {
  const dayName = getIndonesianDayName(isoDate);
  const formattedDate = formatIsoToIndonesian(isoDate);
  if (dayName && formattedDate) return `${dayName}, ${formattedDate}`;
  return '';
}

interface DayDateFieldInputProps {
  dayLabel?: string;
  dateLabel?: string;
  value: string;
  required?: boolean;
  onChange: (combinedValue: string) => void;
}

export const DayDateFieldInput: React.FC<DayDateFieldInputProps> = ({
  dayLabel = 'Hari Meninggal',
  dateLabel = 'Tanggal Meninggal',
  value,
  required = false,
  onChange,
}) => {
  const parsed = useMemo(() => parseDayDateValue(value), [value]);
  const [isoDate, setIsoDate] = useState(parsed.isoDate);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();

  const initialParsed = parseIsoDate(parsed.isoDate);
  const [viewYear, setViewYear] = useState(initialParsed ? initialParsed.year : currentYear);
  const [viewMonth, setViewMonth] = useState(initialParsed ? initialParsed.monthIdx : now.getMonth());

  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const next = parseDayDateValue(value);
    if (next.isoDate !== isoDate && combineDayDateValue(isoDate) !== value) {
      setIsoDate(next.isoDate);
      const p = parseIsoDate(next.isoDate);
      if (p) {
        setViewYear(p.year);
        setViewMonth(p.monthIdx);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    if (!calendarOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setCalendarOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCalendarOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [calendarOpen]);

  const emitChange = (nextIso: string) => {
    setIsoDate(nextIso);
    onChange(combineDayDateValue(nextIso));
  };

  const yearOptions = useMemo(() => {
    const years: number[] = [];
    for (let y = currentYear; y >= 1915; y -= 1) {
      years.push(y);
    }
    return years;
  }, [currentYear]);

  const calendarDays = useMemo(() => {
    const firstDayWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDayWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) cells.push(d);
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      if (viewYear > 1915) {
        setViewYear((y) => y - 1);
        setViewMonth(11);
      }
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      if (viewYear < currentYear) {
        setViewYear((y) => y + 1);
        setViewMonth(0);
      }
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handlePickDay = (day: number) => {
    const picked = toIsoDate(viewYear, viewMonth, day);
    emitChange(picked);
    setCalendarOpen(false);
  };

  const selectedParsed = parseIsoDate(isoDate);
  const autoDayName = getIndonesianDayName(isoDate);
  const formattedDisplay = formatIsoToIndonesian(isoDate);

  return (
    <div ref={wrapperRef} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {/* Kolom 1: Hari (Otomatis) */}
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          {dayLabel} <span className="font-normal text-slate-400">(Otomatis)</span>
        </label>
        <input
          type="text"
          readOnly
          value={autoDayName}
          placeholder="Terisi otomatis dari tanggal"
          className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-300 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none cursor-default"
        />
      </div>

      {/* Kolom 2: Tanggal, Bulan, Tahun (Kalender Interaktif) */}
      <div className="relative">
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          {dateLabel} {required ? '*' : ''}
        </label>
        <div className="relative flex items-center">
          <button
            type="button"
            onClick={() => {
              const p = parseIsoDate(isoDate);
              if (p) {
                setViewYear(p.year);
                setViewMonth(p.monthIdx);
              }
              setCalendarOpen((open) => !open);
            }}
            className={`w-full text-left flex items-center justify-between gap-2 px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              formattedDisplay ? 'text-slate-900' : 'text-slate-400'
            }`}
          >
            <span className="truncate">
              {formattedDisplay || 'Pilih Tanggal, Bulan, Tahun'}
            </span>
            <Calendar className="w-4 h-4 text-slate-500 shrink-0" />
          </button>
          {formattedDisplay && (
            <button
              type="button"
              onClick={() => emitChange('')}
              className="absolute right-8 p-1 text-slate-400 hover:text-slate-700"
              title="Hapus tanggal"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {required && (
          <input
            type="text"
            tabIndex={-1}
            aria-hidden="true"
            value={isoDate}
            required
            onChange={() => {}}
            onInvalid={(e) => {
              e.preventDefault();
              setCalendarOpen(true);
            }}
            className="sr-only"
          />
        )}

        {calendarOpen && (
          <div className="mt-1.5 z-40 absolute left-0 right-auto w-72 sm:w-80 bg-white border border-slate-300 rounded-xl shadow-lg p-3">
            <div className="flex items-center gap-1.5 mb-2.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 shrink-0"
                title="Bulan sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={viewMonth}
                onChange={(e) => setViewMonth(Number(e.target.value))}
                className="flex-1 min-w-0 px-2 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {MONTHS_ID.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => setViewYear(Number(e.target.value))}
                className="w-20 px-2 py-1.5 text-xs font-semibold font-mono border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 shrink-0"
                title="Bulan berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
              {DAY_HEADERS.map((d) => (
                <div key={d} className="text-[11px] font-semibold text-slate-500 py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-0.5 text-center">
              {calendarDays.map((day, idx) => {
                if (day === null) {
                  return <div key={`empty-${idx}`} className="h-8" />;
                }
                const isSelected =
                  selectedParsed &&
                  selectedParsed.year === viewYear &&
                  selectedParsed.monthIdx === viewMonth &&
                  selectedParsed.day === day;
                const isToday =
                  now.getFullYear() === viewYear &&
                  now.getMonth() === viewMonth &&
                  now.getDate() === day;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handlePickDay(day)}
                    className={`h-8 rounded-lg text-xs font-medium tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-[#0F2942] text-white font-semibold'
                        : isToday
                        ? 'bg-blue-50 text-blue-800 font-semibold hover:bg-blue-100'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            <div className="mt-2.5 pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
                  setViewYear(now.getFullYear());
                  setViewMonth(now.getMonth());
                  emitChange(todayIso);
                  setCalendarOpen(false);
                }}
                className="font-semibold text-blue-700 hover:underline"
              >
                Hari Ini
              </button>
              <div className="flex items-center gap-3">
                {isoDate && (
                  <button
                    type="button"
                    onClick={() => emitChange('')}
                    className="text-slate-500 hover:text-slate-800"
                  >
                    Hapus
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCalendarOpen(false)}
                  className="font-semibold text-slate-700 hover:text-slate-900"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
