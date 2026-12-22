import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  JENIS_PEKERJAAN_OPTIONS,
  PRIORITAS_PEKERJAAN_OPTIONS,
  STANDARD_PEKERJAAN_SET,
} from '../constants/jenisPekerjaan';

interface JenisPekerjaanInputProps {
  label?: string;
  value: string;
  required?: boolean;
  placeholder?: string;
  onChange: (value: string) => void;
}

export const JenisPekerjaanInput: React.FC<JenisPekerjaanInputProps> = ({
  label,
  value,
  required = false,
  placeholder = 'Tuliskan jenis pekerjaan secara manual...',
  onChange,
}) => {
  const isCustomValue = (val: string) =>
    val === 'Lainnya' || (val.trim().length > 0 && !STANDARD_PEKERJAAN_SET.has(val));

  const [open, setOpen] = useState(false);
  const [searchMode, setSearchMode] = useState(false);
  const [query, setQuery] = useState('');
  const [manualMode, setManualMode] = useState<boolean>(() => isCustomValue(value));
  const [customText, setCustomText] = useState<string>(() =>
    value !== 'Lainnya' && isCustomValue(value) ? value : ''
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const shouldFocusManualRef = useRef(false);

  // Sync when external value changes (e.g., switching letter types or loading edit data)
  useEffect(() => {
    if (!value) {
      return;
    }
    if (value === 'Lainnya') {
      setManualMode(true);
    } else if (STANDARD_PEKERJAAN_SET.has(value)) {
      setManualMode(false);
      setCustomText('');
    } else {
      setManualMode(true);
      setCustomText(value);
    }
  }, [value]);

  // Focus manual input when user selects "Lainnya"
  useEffect(() => {
    if (manualMode && shouldFocusManualRef.current) {
      shouldFocusManualRef.current = false;
      manualInputRef.current?.focus();
    }
  }, [manualMode]);

  // Focus search input when entering "Cari pekerjaan lainnya..." mode
  useEffect(() => {
    if (open && searchMode) {
      const id = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [open, searchMode]);

  // Close dropdown on outside click or Escape key
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearchMode(false);
        setQuery('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearchMode(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const trimmedQuery = query.trim().toLowerCase();

  const displayedOptions = useMemo(() => {
    if (trimmedQuery) {
      return JENIS_PEKERJAAN_OPTIONS.filter((opt) =>
        opt.toLowerCase().includes(trimmedQuery)
      );
    }
    if (searchMode) {
      return JENIS_PEKERJAAN_OPTIONS;
    }
    return PRIORITAS_PEKERJAAN_OPTIONS;
  }, [searchMode, trimmedQuery]);

  const displayLabel = manualMode
    ? 'Lainnya'
    : STANDARD_PEKERJAAN_SET.has(value)
    ? value
    : '';

  const handleToggleOpen = () => {
    if (open) {
      setOpen(false);
      setSearchMode(false);
      setQuery('');
    } else {
      setOpen(true);
      setSearchMode(false);
      setQuery('');
    }
  };

  const handleSelectOption = (opt: string) => {
    setOpen(false);
    setSearchMode(false);
    setQuery('');
    if (opt === 'Lainnya') {
      shouldFocusManualRef.current = true;
      setManualMode(true);
      onChange(customText);
    } else {
      setManualMode(false);
      setCustomText('');
      onChange(opt);
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    setManualMode(false);
    setCustomText('');
    setSearchMode(false);
    setQuery('');
    onChange('');
  };

  const handleCustomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setCustomText(next);
    onChange(next);
  };

  return (
    <div ref={containerRef} className="relative">
      {label && (
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          {label} {required ? '*' : ''}
        </label>
      )}

      {/* Hidden input keeps native HTML5 required form validation working cleanly */}
      {required && !manualMode && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={displayLabel}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      <div className="relative">
        <button
          type="button"
          onClick={handleToggleOpen}
          aria-expanded={open}
          aria-haspopup="listbox"
          className={`w-full px-3 py-2 text-sm text-left border rounded-lg bg-white flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-blue-600 transition-colors ${
            open ? 'border-blue-600 ring-2 ring-blue-600/20' : 'border-slate-300 hover:border-slate-400'
          }`}
        >
          <span className={`truncate ${displayLabel ? 'text-slate-900' : 'text-slate-400'}`}>
            {displayLabel || 'Pilih Jenis Pekerjaan'}
          </span>
          <span className="flex items-center gap-1 shrink-0">
            {(displayLabel || manualMode) && (
              <span
                role="button"
                tabIndex={-1}
                onClick={handleClear}
                title="Kosongkan pilihan"
                className="p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-3.5 h-3.5" />
              </span>
            )}
            <ChevronDown
              className={`w-4 h-4 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        {open && (
          <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
            {searchMode && (
              <div className="p-2 border-b border-slate-200 bg-slate-50">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Ketik nama pekerjaan (dari 99 daftar resmi)..."
                    className="w-full pl-8 pr-7 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Hapus pencarian"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <ul role="listbox" className="max-h-60 overflow-y-auto py-1">
              {displayedOptions.length > 0 ? (
                displayedOptions.map((opt) => {
                  const isSelected = opt === 'Lainnya' ? manualMode : !manualMode && value === opt;
                  return (
                    <li key={opt}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleSelectOption(opt)}
                        className={`w-full px-3 py-2 text-xs text-left flex items-center justify-between gap-2 transition-colors ${
                          isSelected
                            ? 'bg-blue-50 text-blue-900 font-semibold'
                            : 'text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <span>{opt}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 text-blue-700 shrink-0" />}
                      </button>
                    </li>
                  );
                })
              ) : (
                <li className="px-3 py-3 text-xs text-slate-500 text-center space-y-2">
                  <div>Pekerjaan &ldquo;{query}&rdquo; tidak ditemukan dalam daftar.</div>
                  <button
                    type="button"
                    onClick={() => {
                      const typed = query.trim();
                      setOpen(false);
                      setSearchMode(false);
                      setQuery('');
                      shouldFocusManualRef.current = true;
                      setManualMode(true);
                      setCustomText(typed);
                      onChange(typed);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                  >
                    Gunakan &ldquo;Lainnya&rdquo; ({query.trim()})
                  </button>
                </li>
              )}
            </ul>

            {!searchMode && (
              <div className="border-t border-slate-200 bg-slate-50 p-1.5">
                <button
                  type="button"
                  onClick={() => setSearchMode(true)}
                  className="w-full px-2.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-md flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Search className="w-3.5 h-3.5" />
                  Cari pekerjaan lainnya...
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {manualMode && (
        <input
          ref={manualInputRef}
          type="text"
          required={required}
          value={customText}
          onChange={handleCustomChange}
          placeholder={placeholder}
          className="mt-2 w-full px-3 py-2 text-sm border border-blue-300 bg-blue-50/30 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
        />
      )}
    </div>
  );
};
