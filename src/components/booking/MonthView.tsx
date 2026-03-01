import { useState, useEffect, useMemo } from 'react';
import { useI18n } from '../../i18n/context';

interface MonthViewProps {
  year: number;
  month: number;
  loadMonthAppointments: (year: number, month: number) => Promise<{ id: string; start_time: string; status: string }[]>;
  onSelectDay: (date: Date) => void;
}

export default function MonthView({
  year,
  month,
  loadMonthAppointments,
  onSelectDay,
}: MonthViewProps) {
  const { locale } = useI18n();
  const [dayData, setDayData] = useState<Record<number, { total: number; hasNoShow: boolean }>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    loadMonthAppointments(year, month).then((data) => {
      const map: Record<number, { total: number; hasNoShow: boolean }> = {};
      for (const appt of data) {
        const d = new Date(appt.start_time).getDate();
        if (!map[d]) map[d] = { total: 0, hasNoShow: false };
        map[d].total += 1;
        if (appt.status === 'no_show') map[d].hasNoShow = true;
      }
      setDayData(map);
      setLoading(false);
    });
  }, [year, month, loadMonthAppointments]);

  const weeks = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startWeekday = firstDay.getDay();
    const totalDays = lastDay.getDate();

    const cells: (number | null)[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let d = 1; d <= totalDays; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);

    const result: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      result.push(cells.slice(i, i + 7));
    }
    return result;
  }, [year, month]);

  const dateLocale = locale === 'zh' ? 'zh-CN' : 'en-US';
  const today = new Date();
  const isThisMonth = today.getFullYear() === year && today.getMonth() === month;
  const todayDate = today.getDate();

  const weekDays = useMemo(() => {
    const base = new Date(2024, 0, 7);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(d.getDate() + i);
      return d.toLocaleDateString(dateLocale, { weekday: 'short' });
    });
  }, [dateLocale]);

  return (
    <div className="flex-1 bg-white rounded-xl border border-gray-100 overflow-hidden">
      <div className="grid grid-cols-7 border-b border-gray-100">
        {weekDays.map((day, i) => (
          <div key={i} className="px-2 py-2 text-center text-xs text-gray-400 font-medium">
            {day}
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-3 border-rose-200 border-t-rose-500 rounded-full animate-spin" />
        </div>
      ) : (
        <div className="divide-y divide-gray-50">
          {weeks.map((week, wi) => (
            <div key={wi} className="grid grid-cols-7">
              {week.map((day, di) => {
                if (day === null) {
                  return <div key={di} className="h-24 bg-gray-50/50" />;
                }
                const info = dayData[day];
                const isToday = isThisMonth && day === todayDate;
                return (
                  <div
                    key={di}
                    onClick={() => onSelectDay(new Date(year, month, day))}
                    className="h-24 p-2 border-r border-gray-50 last:border-r-0 cursor-pointer hover:bg-rose-50/30 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-sm font-medium w-7 h-7 flex items-center justify-center rounded-full ${
                          isToday ? 'bg-rose-500 text-white' : 'text-gray-700'
                        }`}
                      >
                        {day}
                      </span>
                    </div>
                    {info && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        <span className="inline-block px-1.5 py-0.5 bg-sky-50 text-sky-600 text-[10px] rounded font-medium">
                          {info.total}
                        </span>
                        {info.hasNoShow && (
                          <span className="inline-block px-1.5 py-0.5 bg-red-50 text-red-500 text-[10px] rounded font-medium">
                            NS
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
