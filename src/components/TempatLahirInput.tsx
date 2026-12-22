import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  findStandardTempatLahir,
  LUAR_NEGERI_TEMPAT_LAHIR_OPTION,
  normalizeTempatLahir,
  RESOLVED_PRIORITAS_TEMPAT_LAHIR,
  TEMPAT_LAHIR_OPTIONS,
} from '../constants/tempatLahir';

interface TempatLahirInputProps {
  label?: string;
  value: string;
  required?: boolean;
  compact?: boolean;
  placeholder?: string;
  onChange: (value: string) => void;
}

export const TempatLahirInput: React.FC<TempatLahirInputProps> = ({
  label,
  value,
  required = false,
  compact = false,
  placeholder = 'Tuliskan tempat lahir (luar negeri / khusus)...',
  onChange,
}) => {
  const isCustomValue = (val: string) => {
    const trimmed = (val || '').trim();
    if (!trimmed) return false;
    if (normalizeTempatLahir(trimmed) === normalizeTempatLahir(LUAR_NEGERI_TEMPAT_LAHIR_OPTION)) {
      return true;
    }
    return !findStandardTempatLahir(trimmed);
  };

  const [open, setOpen] = useState(false);
  const [searchMode, setSearchMode] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);
  const [manualMode, setManualMode] = useState<boolean>(() => isCustomValue(value));
  const [customText, setCustomText] = useState<string>(() =>
    value &&
    normalizeTempatLahir(value) !== normalizeTempatLahir(LUAR_NEGERI_TEMPAT_LAHIR_OPTION) &&
    isCustomValue(value)
      ? value
      : ''
  );

  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const manualInputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const shouldFocusManualRef = useRef(false);

  // Sync when external value changes (e.g., edit/resubmit load or letter type change)
  useEffect(() => {
    const trimmed = (value || '').trim();
    if (!trimmed) {
      return;
    }
    if (normalizeTempatLahir(trimmed) === normalizeTempatLahir(LUAR_NEGERI_TEMPAT_LAHIR_OPTION)) {
      setManualMode(true);
      return;
    }
    const matched = findStandardTempatLahir(trimmed);
    if (matched) {
      setManualMode(false);
      setCustomText('');
    } else {
      setManualMode(true);
      setCustomText(trimmed);
    }
  }, [value]);

  // Focus manual input when user actively switches to "Luar Negeri / Input Manual"
  useEffect(() => {
    if (manualMode && shouldFocusManualRef.current) {
      shouldFocusManualRef.current = false;
      manualInputRef.current?.focus();
    }
  }, [manualMode]);

  // Focus search input when entering "Cari tempat lahir lainnya..." mode
  useEffect(() => {
    if (open && searchMode) {
      const id = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [open, searchMode]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSearchMode(false);
        setQuery('');
        setActiveIndex(-1);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setSearchMode(false);
        setQuery('');
        setActiveIndex(-1);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const normalizedQuery = normalizeTempatLahir(query);

  const displayedOptions = useMemo(() => {
    if (normalizedQuery) {
      const matches = TEMPAT_LAHIR_OPTIONS.filter((opt) =>
        normalizeTempatLahir(opt).includes(normalizedQuery)
      );
      return matches.length > 0 ? [...matches, LUAR_NEGERI_TEMPAT_LAHIR_OPTION] : [];
    }
    if (searchMode) {
      return [...TEMPAT_LAHIR_OPTIONS, LUAR_NEGERI_TEMPAT_LAHIR_OPTION];
    }
    return RESOLVED_PRIORITAS_TEMPAT_LAHIR;
  }, [normalizedQuery, searchMode]);

  // Reset highlighted option whenever list changes
  useEffect(() => {
    if (!open) {
      setActiveIndex(-1);
      return;
    }
    if (normalizedQuery && displayedOptions.length > 0) {
      setActiveIndex(0);
    } else {
      setActiveIndex(-1);
    }
  }, [open, normalizedQuery, searchMode, displayedOptions.length]);

  // Scroll highlighted option into view
  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-option-index="${activeIndex}"]`);
    if (el && typeof (el as HTMLElement).scrollIntoView === 'function') {
      (el as HTMLElement).scrollIntoView({ block: 'nearest' });
    }
  }, [open, activeIndex]);

  const standardDisplay = findStandardTempatLahir(value);
  const displayLabel = manualMode ? LUAR_NEGERI_TEMPAT_LAHIR_OPTION : standardDisplay || '';

  const selectOption = (opt: string, prefillCustom = '') => {
    setOpen(false);
    setSearchMode(false);
    setQuery('');
    setActiveIndex(-1);

    if (opt === LUAR_NEGERI_TEMPAT_LAHIR_OPTION) {
      shouldFocusManualRef.current = true;
      setManualMode(true);
      const nextText = prefillCustom || customText;
      setCustomText(nextText);
      onChange(nextText);
    } else {
      setManualMode(false);
      setCustomText('');
      onChange(opt);
    }
  };

  const handleToggleOpen = () => {
    if (open) {
      setOpen(false);
      setSearchMode(false);
      setQuery('');
      setActiveIndex(-1);
    } else {
      setOpen(true);
      setSearchMode(false);
      setQuery('');
      setActiveIndex(-1);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!open) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
        e.preventDefault();
        setOpen(true);
        setActiveIndex(0);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (displayedOptions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % displayedOptions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (displayedOptions.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? displayedOptions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0 && activeIndex < displayedOptions.length) {
        selectOption(displayedOptions[activeIndex]);
      } else if (normalizedQuery && displayedOptions.length === 0) {
        selectOption(LUAR_NEGERI_TEMPAT_LAHIR_OPTION, query.trim());
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      setSearchMode(false);
      setQuery('');
      setActiveIndex(-1);
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    setManualMode(false);
    setCustomText('');
    setSearchMode(false);
    setQuery('');
    setActiveIndex(-1);
    onChange('');
  };

  const handleCustomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value;
    setCustomText(next);
    onChange(next);
  };

  const triggerSizeClass = compact
    ? 'px-2.5 py-1.5 text-xs rounded-md'
    : 'px-3 py-2 text-sm rounded-lg';

  return (
    <div ref={containerRef} className="relative">
      {label && !compact && (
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
          value={standardDisplay || ''}
          onChange={() => {}}
          onInvalid={(e) => {
            e.preventDefault();
            setOpen(true);
          }}
          className="sr-only"
        />
      )}

      <div className="relative">
        <button
          type="button"
          onClick={handleToggleOpen}
          onKeyDown={handleKeyDown}
          aria-expanded={open}
          aria-haspopup="listbox"
          className={`w-full text-left border bg-white flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-blue-600 transition-colors ${triggerSizeClass} ${
            open ? 'border-blue-600 ring-2 ring-blue-600/20' : 'border-slate-300 hover:border-slate-400'
          }`}
        >
          <span className={`truncate ${displayLabel ? 'text-slate-900' : 'text-slate-400'}`}>
            {displayLabel || (compact ? 'Tempat Lahir' : 'Pilih Tempat Lahir')}
          </span>
          <span className="flex items-center gap-1 shrink-0">
            {(displayLabel || manualMode) && (
              <span
                role="button"
                tabIndex={-1}
                onClick={handleClear}
                title="Hapus pilihan"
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
          <div className="absolute z-40 left-0 right-0 min-w-[240px] mt-1 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
            {searchMode && (
              <div className="p-2 border-b border-slate-200 bg-slate-50">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ketik nama kabupaten / kota..."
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

            <ul ref={listRef} role="listbox" className="max-h-60 overflow-y-auto py-1">
              {displayedOptions.length > 0 ? (
                displayedOptions.map((opt, idx) => {
                  const isOther = opt === LUAR_NEGERI_TEMPAT_LAHIR_OPTION;
                  const isSelected = isOther
                    ? manualMode
                    : !manualMode &&
                      standardDisplay !== null &&
                      normalizeTempatLahir(standardDisplay) === normalizeTempatLahir(opt);
                  const isActive = idx === activeIndex;
                  return (
                    <li key={opt}>
                      <button
                        type="button"
                        role="option"
                        data-option-index={idx}
                        aria-selected={isSelected}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => selectOption(opt)}
                        className={`w-full px-3 py-2 text-xs text-left flex items-center justify-between gap-2 transition-colors ${
                          isActive
                            ? 'bg-blue-100 text-blue-950 font-semibold'
                            : isSelected
                            ? 'bg-blue-50 text-blue-900 font-semibold'
                            : isOther
                            ? 'text-slate-700 border-t border-slate-100 mt-1 hover:bg-slate-100'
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
                  <div>Tempat lahir tidak ditemukan</div>
                  <button
                    type="button"
                    onClick={() => selectOption(LUAR_NEGERI_TEMPAT_LAHIR_OPTION, query.trim())}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                  >
                    Input manual{query.trim() ? `: "${query.trim()}"` : ''}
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
                  Cari tempat lahir lainnya...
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
          className={`w-full border border-blue-300 bg-blue-50/30 focus:outline-none focus:ring-2 focus:ring-blue-600 ${
            compact ? 'mt-1.5' : 'mt-2'
          } ${triggerSizeClass}`}
        />
      )}
    </div>
  );
};
