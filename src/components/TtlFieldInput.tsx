import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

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

function formatIsoToIndonesian(iso: string): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  return `${pad2(parsed.day)} ${MONTHS_ID[parsed.monthIdx]} ${parsed.year}`;
}

export function parseTtlValue(raw: string): { place: string; isoDate: string } {
  const text = (raw || '').trim();
  if (!text) return { place: '', isoDate: '' };

  const commaIdx = text.indexOf(',');
  const placePart = commaIdx >= 0 ? text.slice(0, commaIdx).trim() : '';
  const datePart = commaIdx >= 0 ? text.slice(commaIdx + 1).trim() : text;

  // Check ISO YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(datePart);
  if (isoMatch) {
    return {
      place: commaIdx >= 0 ? placePart : '',
      isoDate: toIsoDate(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3])),
    };
  }

  // Check Indonesian "15 Agustus 1990" or "15 Agu 1990"
  const idMatch = /^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})$/.exec(datePart);
  if (idMatch) {
    const day = Number(idMatch[1]);
    const monthIdx = MONTHS_MAP[idMatch[2].toLowerCase()];
    const year = Number(idMatch[3]);
    if (monthIdx !== undefined && day >= 1 && day <= 31 && year >= 1900 && year <= 2100) {
      return {
        place: commaIdx >= 0 ? placePart : '',
        isoDate: toIsoDate(year, monthIdx, day),
      };
    }
  }

  // Check numeric "15-08-1990" or "15/08/1990"
  const numMatch = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(datePart);
  if (numMatch) {
    const day = Number(numMatch[1]);
    const monthIdx = Number(numMatch[2]) - 1;
    const year = Number(numMatch[3]);
    if (monthIdx >= 0 && monthIdx <= 11 && day >= 1 && day <= 31) {
      return {
        place: commaIdx >= 0 ? placePart : '',
        isoDate: toIsoDate(year, monthIdx, day),
      };
    }
  }

  // Unrecognized date text: keep as place if no comma
  if (commaIdx < 0) return { place: text, isoDate: '' };
  return { place: placePart, isoDate: '' };
}

export function combineTtlValue(place: string, isoDate: string): string {
  const cleanPlace = place.trim();
  const formattedDate = formatIsoToIndonesian(isoDate);
  if (cleanPlace && formattedDate) return `${cleanPlace}, ${formattedDate}`;
  if (cleanPlace) return cleanPlace;
  if (formattedDate) return formattedDate;
  return '';
}

interface TtlFieldInputProps {
  label?: string;
  section?: string;
  value: string;
  required?: boolean;
  compact?: boolean;
  onChange: (combinedValue: string) => void;
}

export const TtlFieldInput: React.FC<TtlFieldInputProps> = ({
  label,
  section,
  value,
  required = false,
  compact = false,
  onChange,
}) => {
  const parsed = useMemo(() => parseTtlValue(value), [value]);
  const [place, setPlace] = useState(parsed.place);
  const [isoDate, setIsoDate] = useState(parsed.isoDate);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();

  const initialParsed = parseIsoDate(parsed.isoDate);
  const [viewYear, setViewYear] = useState(initialParsed ? initialParsed.year : 1995);
  const [viewMonth, setViewMonth] = useState(initialParsed ? initialParsed.monthIdx : now.getMonth());

  const wrapperRef = useRef<HTMLDivElement>(null);

  // Sync when parent value changes externally (e.g., letter type switch)
  useEffect(() => {
    const next = parseTtlValue(value);
    if (next.place !== place && combineTtlValue(place, isoDate) !== value) {
      setPlace(next.place);
    }
    if (next.isoDate !== isoDate && combineTtlValue(place, isoDate) !== value) {
      setIsoDate(next.isoDate);
      const p = parseIsoDate(next.isoDate);
      if (p) {
        setViewYear(p.year);
        setViewMonth(p.monthIdx);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Close popover on outside click / Escape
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

  const emitChange = (nextPlace: string, nextIso: string) => {
    setPlace(nextPlace);
    setIsoDate(nextIso);
    onChange(combineTtlValue(nextPlace, nextIso));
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
    emitChange(place, picked);
    setCalendarOpen(false);
  };

  const selectedParsed = parseIsoDate(isoDate);
  const formattedDisplay = formatIsoToIndonesian(isoDate);

  // Strip prefix "Tempat / Tgl. Lahir" if label specifies subject (e.g. Jenazah, Pelapor, Orang Tua, Anak)
  const suffix = label
    ? label.replace(/^Tempat\s*\/?\s*Tgl\.?\s*Lahir\s*/i, '').trim()
    : '';
  const placeLabel = suffix ? `Tempat Lahir ${suffix}` : 'Tempat Lahir';
  const dateLabel = suffix ? `Tanggal Lahir ${suffix}` : 'Tanggal Lahir';
  const showSection = section && section !== 'UTAMA';

  const inputSizeClass = compact
    ? 'px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md'
    : 'px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg';

  return (
    <div ref={wrapperRef} className={compact ? 'grid grid-cols-1 sm:grid-cols-2 gap-2' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'}>
      {/* Kolom 1: Tempat Lahir */}
      <div>
        {!compact && (
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {placeLabel} {required ? '*' : ''}
            {showSection ? (
              <span className="text-slate-400 font-normal"> · {section}</span>
            ) : null}
          </label>
        )}
        <input
          type="text"
          required={required}
          value={place}
          placeholder="Contoh: Banjar"
          onChange={(e) => emitChange(e.target.value, isoDate)}
          className={`w-full ${inputSizeClass} focus:outline-none focus:ring-2 focus:ring-blue-600`}
        />
      </div>

      {/* Kolom 2: Tanggal Lahir (Kalender Interaktif) */}
      <div className="relative">
        {!compact && (
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            {dateLabel} {required ? '*' : ''}
            {showSection ? (
              <span className="text-slate-400 font-normal"> · {section}</span>
            ) : null}
          </label>
        )}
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
            className={`w-full text-left flex items-center justify-between gap-2 ${inputSizeClass} focus:outline-none focus:ring-2 focus:ring-blue-600 ${
              formattedDisplay ? 'text-slate-900' : 'text-slate-400'
            }`}
          >
            <span className="truncate">
              {formattedDisplay || (compact ? 'Pilih Tgl. Lahir' : 'Pilih Tanggal, Bulan, Tahun')}
            </span>
            <Calendar className={compact ? 'w-3.5 h-3.5 text-slate-500 shrink-0' : 'w-4 h-4 text-slate-500 shrink-0'} />
          </button>
          {formattedDisplay && !compact && (
            <button
              type="button"
              onClick={() => emitChange(place, '')}
              className="absolute right-8 p-1 text-slate-400 hover:text-slate-700"
              title="Hapus tanggal"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Hidden input so native required validation also catches empty date */}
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
            {/* Header Bulan & Tahun */}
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

            {/* Day headers */}
            <div className="grid grid-cols-7 gap-0.5 text-center mb-1">
              {DAY_HEADERS.map((d) => (
                <div key={d} className="text-[11px] font-semibold text-slate-500 py-1">
                  {d}
                </div>
              ))}
            </div>

            {/* Calendar cells */}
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

            {/* Footer actions */}
            <div className="mt-2.5 pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
                  setViewYear(now.getFullYear());
                  setViewMonth(now.getMonth());
                  emitChange(place, todayIso);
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
                    onClick={() => emitChange(place, '')}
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
