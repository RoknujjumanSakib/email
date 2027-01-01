import { useMemo, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCrm } from '../context/CrmContext';
import { finishFollowUp, rescheduleFollowUp } from '../firebase/crmService';
import type { FollowUp } from '../types/crm';
import {
  formatDateShort,
  getMonthGridDays,
  getTodayDateStr,
  getWeekDays,
  isFollowUpOverdue,
  isSunday,
  parseDateStr,
} from '../utils/crmLogic';
import { Modal } from './Modal';

const DAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun (Off)'];

export function CalendarView() {
  const { user } = useAuth();
  const { followUps, leads, refresh, notify } = useCrm();
  const todayStr = getTodayDateStr();

  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [anchorDate, setAnchorDate] = useState(todayStr);
  const [selectedTask, setSelectedTask] = useState<FollowUp | null>(null);
  const [moveDate, setMoveDate] = useState('');
  const [moveError, setMoveError] = useState('');
  const [moving, setMoving] = useState(false);

  const anchor = parseDateStr(anchorDate);
  const year = anchor.getFullYear();
  const monthIndex = anchor.getMonth();

  const scheduledByDate = useMemo(() => {
    const map = new Map<string, FollowUp[]>();
    followUps
      .filter((f) => f.status === 'Scheduled')
      .forEach((f) => {
        const list = map.get(f.dueDate) || [];
        list.push(f);
        map.set(f.dueDate, list);
      });
    return map;
  }, [followUps]);

  const monthCells = useMemo(() => getMonthGridDays(year, monthIndex), [year, monthIndex]);
  const weekDays = useMemo(() => getWeekDays(anchorDate), [anchorDate]);

  const stepPeriod = (dir: -1 | 1) => {
    const dt = parseDateStr(anchorDate);
    if (mode === 'month') {
      dt.setMonth(dt.getMonth() + dir);
    } else {
      dt.setDate(dt.getDate() + dir * 7);
    }
    setAnchorDate(getTodayDateStr(dt));
  };

  const openTaskModal = (task: FollowUp) => {
    setSelectedTask(task);
    setMoveDate(task.dueDate);
    setMoveError('');
  };

  const handleMoveTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !selectedTask) return;
    setMoveError('');
    if (isSunday(moveDate)) {
      setMoveError('Sunday is a non-working day. Select Monday through Saturday.');
      return;
    }
    setMoving(true);
    try {
      await rescheduleFollowUp(user.uid, user.email || '', selectedTask, moveDate);
      notify(`Moved follow-up for ${selectedTask.leadName} to ${formatDateShort(moveDate)}.`);
      setSelectedTask(null);
      await refresh();
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : 'Unable to move task.');
    } finally {
      setMoving(false);
    }
  };

  const handleMarkOutcome = async (outcome: 'Completed' | 'Cancelled - Replied') => {
    if (!user || !selectedTask) return;
    setMoving(true);
    try {
      const lead = leads.find((l) => l.id === selectedTask.leadId);
      await finishFollowUp(user.uid, user.email || '', selectedTask, outcome, lead, followUps);
      notify(`Marked follow-up ${outcome}.`);
      setSelectedTask(null);
      await refresh();
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : 'Failed to update task.');
    } finally {
      setMoving(false);
    }
  };

  const headerLabel =
    mode === 'month'
      ? anchor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
      : `${formatDateShort(weekDays[0])} – ${formatDateShort(weekDays[6])}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#0F2547] tracking-tight">Calendar</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Click any scheduled or overdue task to manually reschedule it to another business day. Sunday is a non-working day.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setMode('week')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'week' ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600'
              }`}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setMode('month')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === 'month' ? 'bg-white text-[#0F2547] shadow-sm' : 'text-slate-600'
              }`}
            >
              Monthly
            </button>
          </div>
          <button
            type="button"
            onClick={() => setAnchorDate(todayStr)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Today
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Period Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#0F2547]">{headerLabel}</h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label="Previous period"
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label="Next period"
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Grid */}
        <div className="overflow-x-auto">
          <div className="min-w-[720px]">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
              {DAY_HEADERS.map((label, idx) => (
                <div
                  key={label}
                  className={`px-3 py-2 text-[11px] font-medium ${
                    idx === 6 ? 'text-slate-400 bg-slate-100/80' : 'text-slate-600'
                  }`}
                >
                  {label}
                </div>
              ))}
            </div>

            {mode === 'month' ? (
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
                {monthCells.map((cell) => {
                  const items = scheduledByDate.get(cell.dateStr) || [];
                  const dayNum = Number(cell.dateStr.slice(8, 10));
                  const isToday = cell.dateStr === todayStr;
                  return (
                    <div
                      key={cell.dateStr}
                      className={`min-h-[106px] p-2 ${
                        cell.isSunday
                          ? 'bg-slate-100/70'
                          : cell.inCurrentMonth
                            ? 'bg-white'
                            : 'bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`text-xs tabular-nums font-medium ${
                            isToday
                              ? 'px-1.5 py-0.5 rounded bg-[#0F2547] text-white'
                              : cell.isSunday
                                ? 'text-slate-400'
                                : cell.inCurrentMonth
                                  ? 'text-slate-700'
                                  : 'text-slate-400'
                          }`}
                        >
                          {dayNum}
                        </span>
                        {cell.isSunday && (
                          <span className="text-[10px] text-slate-400">Non-working</span>
                        )}
                      </div>
                      <div className="space-y-1">
                        {items.slice(0, 3).map((task) => {
                          const overdue = isFollowUpOverdue(task, todayStr);
                          return (
                            <button
                              key={task.id}
                              type="button"
                              onClick={() => openTaskModal(task)}
                              className={`w-full text-left px-1.5 py-1 rounded text-[11px] truncate border transition-colors ${
                                overdue
                                  ? 'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
                                  : 'bg-[#F3F6FA] border-slate-200 text-[#0F2547] hover:bg-[#E8EEF6]'
                              }`}
                            >
                              {task.leadName}
                            </button>
                          );
                        })}
                        {items.length > 3 && (
                          <p className="text-[10px] text-slate-500 px-1 tabular-nums">
                            +{items.length - 3} more
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-7 divide-x divide-slate-100 min-h-[340px]">
                {weekDays.map((dateStr) => {
                  const sun = isSunday(dateStr);
                  const items = scheduledByDate.get(dateStr) || [];
                  const isToday = dateStr === todayStr;
                  return (
                    <div
                      key={dateStr}
                      className={`p-3 ${sun ? 'bg-slate-100/70' : 'bg-white'}`}
                    >
                      <p
                        className={`text-xs font-medium tabular-nums mb-3 ${
                          isToday
                            ? 'text-[#0F2547] underline underline-offset-4'
                            : sun
                              ? 'text-slate-400'
                              : 'text-slate-700'
                        }`}
                      >
                        {parseDateStr(dateStr).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                        })}
                      </p>
                      {sun ? (
                        <p className="text-[11px] text-slate-400">Non-working day</p>
                      ) : items.length === 0 ? (
                        <p className="text-[11px] text-slate-400">No tasks</p>
                      ) : (
                        <div className="space-y-2">
                          {items.map((task) => {
                            const overdue = isFollowUpOverdue(task, todayStr);
                            return (
                              <button
                                key={task.id}
                                type="button"
                                onClick={() => openTaskModal(task)}
                                className={`w-full text-left p-2 rounded-lg border text-xs transition-colors ${
                                  overdue
                                    ? 'bg-red-50 border-red-200 text-red-900 hover:bg-red-100'
                                    : 'bg-[#F3F6FA] border-slate-200 text-[#0F2547] hover:bg-[#E8EEF6]'
                                }`}
                              >
                                <p className="font-medium truncate">{task.leadName}</p>
                                <p className="text-[11px] opacity-80 truncate">{task.businessName}</p>
                                <p className="text-[10px] opacity-70 mt-1">
                                  #{task.sequenceNumber} · {overdue ? 'Overdue' : 'Scheduled'}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Reschedule / Complete Task Modal */}
      <Modal
        open={Boolean(selectedTask)}
        onClose={() => setSelectedTask(null)}
        title={selectedTask?.leadName || 'Follow-up task'}
        subtitle={
          selectedTask
            ? `${selectedTask.businessName} · ${selectedTask.leadEmail} · Follow-up #${selectedTask.sequenceNumber}`
            : ''
        }
        maxWidth="md"
      >
        <form onSubmit={(e) => void handleMoveTask(e)} className="space-y-4">
          {moveError && (
            <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {moveError}
            </div>
          )}
          <label className="block text-xs font-medium text-slate-700">
            Move to business day (Monday–Saturday)
            <input
              type="date"
              value={moveDate}
              onChange={(e) => setMoveDate(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-900 tabular-nums"
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={moving}
                onClick={() => void handleMarkOutcome('Completed')}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
              >
                Complete
              </button>
              <button
                type="button"
                disabled={moving}
                onClick={() => void handleMarkOutcome('Cancelled - Replied')}
                className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Mark replied
              </button>
            </div>
            <button
              type="submit"
              disabled={moving}
              className="px-4 py-2 rounded-lg bg-[#0F2547] text-white text-xs font-medium hover:bg-[#17345E] disabled:opacity-60"
            >
              {moving ? 'Saving...' : 'Move date'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
