import { MessageSquare, GripVertical } from 'lucide-react';
import type { AppointmentWithServices } from './useBookingData';

const STATUS_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  pending: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  confirmed: { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200' },
  checked_in: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-300' },
  completed: { bg: 'bg-gray-50', text: 'text-gray-500', border: 'border-gray-200' },
  cancelled: { bg: 'bg-gray-50', text: 'text-gray-400', border: 'border-gray-200' },
  no_show: { bg: 'bg-red-50', text: 'text-red-600', border: 'border-red-200' },
  late_cancel: { bg: 'bg-orange-50', text: 'text-orange-600', border: 'border-orange-200' },
};

interface AppointmentCardProps {
  appointment: AppointmentWithServices;
  compact?: boolean;
  onClick: () => void;
  onDragStart?: (e: React.MouseEvent, mode: 'move' | 'resize') => void;
}

export default function AppointmentCard({
  appointment,
  compact = false,
  onClick,
  onDragStart,
}: AppointmentCardProps) {
  const colors = STATUS_COLORS[appointment.status] || STATUS_COLORS.pending;
  const phone4 = appointment.customer_phone.slice(-4);
  const canDrag = !['checked_in', 'completed'].includes(appointment.status);
  const mainSvc = appointment.services.find((s) => !s.is_addon);

  return (
    <div
      onClick={onClick}
      className={`h-full rounded-lg border ${colors.border} ${colors.bg} px-2 py-1 cursor-pointer group transition-shadow hover:shadow-md overflow-hidden relative`}
    >
      {canDrag && onDragStart && (
        <div
          className="absolute top-0 left-0 right-0 h-5 cursor-grab opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
          onMouseDown={(e) => onDragStart(e, 'move')}
        >
          <GripVertical className="w-3 h-3 text-gray-400" />
        </div>
      )}

      <div className="flex items-center gap-1 min-w-0">
        <span className={`text-xs font-semibold ${colors.text} truncate`}>
          {appointment.customer_name || '--'}
        </span>
        {phone4 && <span className="text-[10px] text-gray-400">{phone4}</span>}
        {appointment.notes && <MessageSquare className="w-2.5 h-2.5 text-gray-400 flex-shrink-0" />}
      </div>

      {!compact && (
        <>
          {mainSvc && (
            <p className="text-[10px] text-gray-500 truncate mt-0.5">{mainSvc.service_name}</p>
          )}
          {appointment.services.filter((s) => s.is_addon).length > 0 && (
            <p className="text-[10px] text-sky-500 truncate">
              +{appointment.services.filter((s) => s.is_addon).length}
            </p>
          )}
        </>
      )}

      {canDrag && onDragStart && (
        <div
          className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize opacity-0 group-hover:opacity-100 bg-gradient-to-t from-gray-200/40 transition-opacity"
          onMouseDown={(e) => onDragStart(e, 'resize')}
        />
      )}
    </div>
  );
}

export { STATUS_COLORS };
