import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

export function MonthYearPicker({ value, onChange }: { value: Date; onChange: (date: Date) => void }) {
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(value.getFullYear());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setViewYear(value.getFullYear());
    const handlePointer = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, value]);

  const selectMonth = (monthIndex: number) => {
    onChange(new Date(viewYear, monthIndex, 1));
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Selecionar mês e ano"
        className="flex items-center gap-1.5 bg-[#f6f7f9] hover:bg-[#eef0f2] rounded-full px-3 py-1.5 text-[0.72rem] sm:text-[0.82rem] font-semibold text-[#1a1d21] capitalize transition-colors cursor-pointer border-none"
      >
        <Calendar className="w-3.5 h-3.5 text-[#9aa1ac]" />
        {format(value, 'MMM / yyyy', { locale: ptBR })}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Selecionar mês e ano"
          className="absolute right-0 top-full z-50 mt-2 w-64 rounded-2xl border border-[#f0f1ee] bg-white p-3 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setViewYear((year) => year - 1)}
              aria-label="Ano anterior"
              className="rounded-full p-1.5 text-[#9aa1ac] hover:bg-[#f6f7f9] hover:text-[#1a1d21] cursor-pointer border-none bg-transparent"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-bold text-[#1a1d21]">{viewYear}</span>
            <button
              type="button"
              onClick={() => setViewYear((year) => year + 1)}
              aria-label="Próximo ano"
              className="rounded-full p-1.5 text-[#9aa1ac] hover:bg-[#f6f7f9] hover:text-[#1a1d21] cursor-pointer border-none bg-transparent"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {Array.from({ length: 12 }, (_, monthIndex) => {
              const isSelected = value.getFullYear() === viewYear && value.getMonth() === monthIndex;
              return (
                <button
                  key={monthIndex}
                  type="button"
                  onClick={() => selectMonth(monthIndex)}
                  aria-pressed={isSelected}
                  className={`rounded-lg px-2 py-1.5 text-[0.78rem] font-medium capitalize transition-colors cursor-pointer border-none ${
                    isSelected ? 'bg-primary text-white' : 'bg-transparent text-[#5f6672] hover:bg-[#f6f7f9] hover:text-[#1a1d21]'
                  }`}
                >
                  {format(new Date(2020, monthIndex, 1), 'MMM', { locale: ptBR })}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
