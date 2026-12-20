import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../utils/supabaseClient';
import {
  cacheBhwProfiles,
  createLocalTaskId,
  deleteTaskLocally,
  deduplicateTasks,
  getCachedBhwProfiles,
  getLocalTasks,
  loadTasks,
  saveTaskLocally,
  syncPendingTasks,
  isTaskOverdue,
} from '../utils/taskSyncService';
import { Plus, Trash2, Calendar, MapPin, Flag, X, Edit } from 'lucide-react';
import TaskIcon from './TaskIcon';
import ConfirmActionDialog from './ConfirmActionDialog';
import MonthYearPicker from './MonthYearPicker';
import SegmentedToggle from './SegmentedToggle';
import { TASK_PUROK_OPTIONS } from '../utils/purok';
import { ADMIN_ACTION_GRADIENT, ADMIN_CARD_LIFT_CLASSES } from '../utils/nutriGridTheme';
import CancelConfirmationButton from './CancelConfirmationButton';
import { hasUserEnteredFormData } from '../utils/formDataPresence';

const PRIORITIES = ['High', 'Normal', 'Low'];
const FILTERS = ['All', 'Overdue', 'Pending', 'In Progress', 'Completed'];

const emptyForm = {
  title: '',
  description: '',
  purok: '',
  priority: 'Normal',
  due_date: '',
  assigned_to_user_id: '',
};

const STATUS_STYLE = {
  Pending: 'border border-slate-200 bg-slate-50 text-slate-700',
  'In Progress': 'border border-blue-200 bg-blue-50 text-blue-700',
  Completed: 'border border-emerald-200 bg-emerald-50 text-emerald-700',
};

const PRIORITY_STYLE = {
  High: 'border border-rose-200 bg-rose-50 text-rose-700',
  Normal: 'border border-violet-200 bg-violet-50 text-violet-700',
  Low: 'border border-slate-200 bg-slate-50 text-slate-600',
};

function localDateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatTaskDueDate(dateValue) {
  if (!dateValue) return '';
  const [year, month, day] = String(dateValue).split('-').map(Number);
  if (!year || !month || !day) return dateValue;
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function AdminTasks({
  darkMode = false,
  initialPurok = '',
  onInitialTaskHandled,
  searchQuery = '',
  onSearchResultsChange,
  selectedTaskFilter,
}) {
  const [tasks, setTasks] = useState([]);
  const [bhws, setBhws] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [filter, setFilter] = useState('All');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [reschedulingTask, setReschedulingTask] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [bhwLoadError, setBhwLoadError] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [confirmationBusy, setConfirmationBusy] = useState(false);
  const [, setOverdueClock] = useState(0);

  const runConfirmedAction = async () => {
    if (!confirmation) return;
    setConfirmationBusy(true);
    try {
      await confirmation.action();
      setConfirmation(null);
    } finally {
      setConfirmationBusy(false);
    }
  };

  useEffect(() => {
    if (selectedTaskFilter) setFilter(selectedTaskFilter);
  }, [selectedTaskFilter]);

  const load = async () => {
    try {
      const taskData = await loadTasks();
      setTasks(taskData);
    } catch (error) {
      console.error('Could not load tasks:', error);
      setTasks(deduplicateTasks(getLocalTasks()));
      setMessage(`Could not refresh tasks: ${error.message}`);
    }

    if (!navigator.onLine) {
      setBhws(getCachedBhwProfiles());
      setBhwLoadError('Offline: showing previously loaded approved BHW accounts.');
      return;
    }

    try {
      const { data, error } = await supabase.rpc('get_approved_bhws');
      if (error) throw new Error(error.message);
      const workers = data || [];
      workers.sort((left, right) =>
        (left.full_name || left.email || '').localeCompare(right.full_name || right.email || '')
      );
      cacheBhwProfiles(workers);
      setBhws(workers);
      setBhwLoadError('');
    } catch (error) {
      console.error('Could not fetch approved BHW accounts:', error);
      setBhws(getCachedBhwProfiles());
      setBhwLoadError(`Could not fetch approved BHW accounts: ${error.message}`);
    }
  };

  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (active) void load();
    };
    const sync = async () => {
      const result = await syncPendingTasks();
      if (result.errors?.length) {
        console.error('Some tasks are waiting to sync:', result.errors);
        setMessage(`Task sync failed; the change is still saved on this device and will retry: ${result.errors[0]}`);
      } else if (result.migrationPending) {
        setMessage('Saved on this device. Apply the latest task migration in Supabase to sync overdue details.');
      }
      if (result.synced > 0) refresh();
    };
    const refreshFromLocalCache = () => {
      if (active) setTasks(deduplicateTasks(getLocalTasks()));
    };
    const handleStorage = (event) => {
      if (event.key === 'nutrigrid_tasks' || event.key === 'nutrigrid_pending_task_changes') {
        refreshFromLocalCache();
      }
    };
    refresh();
    if (navigator.onLine) void sync();
    const channel = supabase
      .channel('admin-tasks-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, refresh)
      .subscribe();
    const interval = window.setInterval(() => {
      if (navigator.onLine) void sync();
    }, 60000);
    const overdueInterval = window.setInterval(() => setOverdueClock(Date.now()), 60000);
    window.addEventListener('online', sync);
    window.addEventListener('bns-tasks-changed', refreshFromLocalCache);
    window.addEventListener('storage', handleStorage);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.clearInterval(overdueInterval);
      window.removeEventListener('online', sync);
      window.removeEventListener('bns-tasks-changed', refreshFromLocalCache);
      window.removeEventListener('storage', handleStorage);
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (!initialPurok) return;
    setEditingTask(null);
    setForm({
      ...emptyForm,
      title: `Schedule a community visit to ${initialPurok}`,
      description: 'Follow up on the selected purok and review community health needs.',
      purok: initialPurok,
    });
    setShowForm(true);
    onInitialTaskHandled?.();
  }, [initialPurok, onInitialTaskHandled]);

  const bhwName = (id) => {
    const b = bhws.find((x) => x.id === id);
    return b ? b.full_name || b.email : 'Unassigned';
  };
  const selectedBhw = bhws.find(
    (bhw) => String(bhw.id) === String(form.assigned_to_user_id)
  );
  const hasTaskFormData = hasUserEnteredFormData(form, {
    existingRecord: Boolean(editingTask),
    defaultValues: { priority: 'Normal' },
  });

  const monthFilteredTasks = useMemo(
    () => selectedMonth
      ? tasks.filter((task) => String(task.due_date || '').slice(0, 7) === selectedMonth)
      : tasks,
    [tasks, selectedMonth]
  );

  const counts = useMemo(
    () => ({
      All: monthFilteredTasks.length,
      Pending: monthFilteredTasks.filter((t) => t.status === 'Pending' && !isTaskOverdue(t)).length,
      Overdue: monthFilteredTasks.filter((t) => isTaskOverdue(t)).length,
      'In Progress': monthFilteredTasks.filter((t) => t.status === 'In Progress').length,
      Completed: monthFilteredTasks.filter((t) => t.status === 'Completed').length,
    }),
    [monthFilteredTasks]
  );

  const taskSuggestions = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    return monthFilteredTasks
      .filter((task) => {
        const values = [
          task.title,
          task.description,
          task.purok,
          task.status,
          task.priority,
          task.due_date,
          bhwName(task.assigned_to_user_id),
        ];
        return values.some((value) => String(value || '').toLowerCase().includes(query));
      })
      .slice(0, 20)
      .map((task) => ({
        id: task.task_id,
        categoryId: 'tasks',
        categoryName: `${bhwName(task.assigned_to_user_id)} · ${isTaskOverdue(task) ? 'Overdue' : task.status}`,
        displayTitle: task.title,
        data: task,
        timestamp: task.due_date,
        synced: true,
      }));
  }, [monthFilteredTasks, searchQuery, bhws]);
  useEffect(() => {
    onSearchResultsChange?.(taskSuggestions);
  }, [taskSuggestions, onSearchResultsChange]);

  const searchedTasks = searchQuery.trim()
    ? monthFilteredTasks.filter((task) =>
        [
          task.title,
          task.description,
          task.purok,
          task.status,
          task.priority,
          task.due_date,
          bhwName(task.assigned_to_user_id),
        ].some((value) => String(value || '').toLowerCase().includes(searchQuery.trim().toLowerCase()))
      )
    : monthFilteredTasks;
  const visible = (searchQuery.trim()
    ? searchedTasks
    : filter === 'All'
      ? searchedTasks
      : filter === 'Overdue'
        ? searchedTasks.filter((t) => isTaskOverdue(t))
        : filter === 'Pending'
          ? searchedTasks.filter((t) => t.status === 'Pending' && !isTaskOverdue(t))
          : searchedTasks.filter((t) => t.status === filter)
  ).slice().sort((left, right) => {
    const rightTimestamp = Date.parse(right.created_at || '');
    const leftTimestamp = Date.parse(left.created_at || '');
    if (Number.isFinite(rightTimestamp) && Number.isFinite(leftTimestamp) && rightTimestamp !== leftTimestamp) {
      return rightTimestamp - leftTimestamp;
    }
    const rightLocalId = /^-\d+$/.test(String(right.task_id)) ? Number(String(right.task_id).slice(1)) : 0;
    const leftLocalId = /^-\d+$/.test(String(left.task_id)) ? Number(String(left.task_id).slice(1)) : 0;
    if (rightLocalId !== leftLocalId) return rightLocalId - leftLocalId;
    return Number(isTaskOverdue(right)) - Number(isTaskOverdue(left));
  });

  const saveTask = async (e) => {
    e.preventDefault();
    if (!form.assigned_to_user_id) {
      setMessage('Choose a BHW to assign this task to.');
      return;
    }
    if (!editingTask && form.due_date && form.due_date < localDateInputValue()) {
      setMessage('Choose today or a future date for a new task.');
      return;
    }
    const task = {
      ...(editingTask || {}),
      task_id: editingTask?.task_id ?? createLocalTaskId(),
      title: form.title.trim(),
      description: form.description.trim() || null,
      purok: editingTask
        ? editingTask.purok || null
        : (selectedBhw?.assigned_purok || form.purok).trim() || null,
      priority: form.priority,
      due_date: form.due_date || null,
      assigned_to_user_id: editingTask
        ? editingTask.assigned_to_user_id
        : form.assigned_to_user_id,
      status: editingTask?.status || 'Pending',
      completed_at: editingTask?.completed_at || null,
      created_at: editingTask?.created_at || new Date().toISOString(),
    };
    setConfirmation({
      message: `Are you sure you want to ${editingTask ? 'edit' : 'save'} this task?`,
      confirmLabel: editingTask ? 'Save changes' : 'Save',
      action: async () => {
        setBusy(true);
        const actionLabel = editingTask ? 'Task updated' : 'Task assigned';
        const taskFieldsToSync = editingTask && !String(task.task_id).startsWith('-')
          ? [
              'title',
              'description',
              'purok',
              'priority',
              'due_date',
              'assigned_to_user_id',
              'status',
              'completed_at',
            ]
          : undefined;
        saveTaskLocally(task, taskFieldsToSync, Boolean(editingTask && taskFieldsToSync?.length));
        setTasks(deduplicateTasks(getLocalTasks()));
        setForm(emptyForm);
        setShowForm(false);
        setEditingTask(null);
        setMessage(`${actionLabel} locally. Syncing to Supabase…`);
        setBusy(false);

        void (async () => {
          try {
            const result = await syncPendingTasks({ taskIds: [task.task_id] });
            if (result.errors?.length) {
              setMessage(`Task sync failed; saved on this device and will retry: ${result.errors[0]}`);
            } else if (result.skipped) {
              setMessage('Saved on this device. The task will sync when this device is online and signed in.');
            } else if (result.migrationPending) {
              setMessage('Saved on this device. Apply the latest task migration in Supabase to sync overdue details.');
            } else if (result.notificationErrors?.length) {
              setMessage(`Task saved, but push notification was not sent: ${result.notificationErrors[0]}`);
            } else {
              setMessage(`${actionLabel} to ${bhwName(task.assigned_to_user_id)}.`);
              await load();
            }
          } catch (error) {
            console.error('Could not sync task:', error);
            setMessage('Saved on this device. The task will sync when Supabase is available.');
          }
        })();
      },
    });
  };

  const deleteTask = async (task) => {
    setConfirmation({
      title: 'Delete task',
      message: 'Are you sure you want to delete this task?',
      confirmLabel: 'Delete',
      destructive: true,
      action: async () => {
    deleteTaskLocally(task);
    setTasks(deduplicateTasks(getLocalTasks()));
    try {
      const result = await syncPendingTasks({ taskIds: [task.task_id] });
      if (result.errors?.length) {
        setMessage(`Delete sync failed; the task is hidden on this device and will retry: ${result.errors[0]}`);
        await load();
      } else if (result.skipped === 'not-signed-in') {
        setMessage('The task is hidden on this device. Sign in again to finish deleting it from Supabase and other devices.');
      } else {
        setMessage(result.skipped
          ? 'Deleted on this device. The deletion will sync when online.'
          : 'Task deleted.');
      }
    } catch (error) {
      console.error('Could not sync task deletion:', error);
      setMessage('Deleted on this device. The deletion will sync when Supabase is available.');
    }
      },
    });
  };

  const openReschedule = (task) => {
    setReschedulingTask(task);
    setRescheduleDate(localDateInputValue());
  };

  const saveReschedule = async (event) => {
    event.preventDefault();
    if (!reschedulingTask || !rescheduleDate) return;
    if (rescheduleDate < localDateInputValue()) {
      setMessage('Choose today or a future date.');
      return;
    }

    const updatedTask = { ...reschedulingTask, due_date: rescheduleDate };
    setConfirmation({
      message: 'Are you sure you want to save this new due date?',
      confirmLabel: 'Save new date',
      action: async () => {
    saveTaskLocally(updatedTask, ['due_date']);
    setTasks(deduplicateTasks(getLocalTasks()));
    setReschedulingTask(null);
    setRescheduleDate('');

    try {
      const result = await syncPendingTasks({ taskIds: [updatedTask.task_id] });
      setMessage(result.errors?.length
        ? `Task sync failed; the new due date is saved on this device and will retry: ${result.errors[0]}`
        : result.skipped
          ? 'New due date saved on this device. It will sync when online.'
          : 'Task rescheduled.');
    } catch (error) {
      console.error('Could not sync task reschedule:', error);
      setMessage('New due date saved on this device. It will sync when Supabase is available.');
    }
      },
    });
  };

  const editTask = (task) => {
    setEditingTask(task);
    setForm({
      title: task.title || '',
      description: task.description || '',
      purok: task.purok || '',
      priority: task.priority || 'Normal',
      due_date: task.due_date || '',
      assigned_to_user_id: task.assigned_to_user_id || '',
    });
    setShowForm(true);
  };

  const inputClass = `box-border w-full min-w-0 rounded-xl border px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#8F65FF]/30 ${
    darkMode
      ? 'border-[#67445F] bg-[#302338] text-white placeholder:text-slate-400'
      : 'border-[#E8DCEF] bg-white text-gray-800'
  }`;
  const mutedTextClass = darkMode ? 'text-white/90' : 'text-gray-600';
  const modalClass = darkMode
    ? 'border border-[#67445F] bg-[#2B2038] text-white'
    : 'bg-white text-gray-900';

  return (
    <div className={`space-y-5 ${darkMode ? 'text-slate-100' : 'text-gray-900'}`}>
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedToggle
          ariaLabel="Filter tasks by status"
          options={FILTERS.map((filterName) => ({
            value: filterName,
            label: filterName.toUpperCase(),
            count: counts[filterName],
          }))}
          value={filter}
          onChange={setFilter}
          theme={darkMode ? 'dark' : 'light'}
        />
        <button
          type="button"
          onClick={() => { setShowForm(true); void load(); }}
          className="flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold text-white shadow-md"
          style={{ background: ADMIN_ACTION_GRADIENT }}
        >
          <Plus size={18} /> New task
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className={`flex items-center gap-2 text-sm font-semibold ${mutedTextClass}`}>
          <Calendar size={16} />
          Month
          <MonthYearPicker
            value={selectedMonth}
            onChange={setSelectedMonth}
            label="Filter tasks by month"
            darkMode={darkMode}
          />
        </label>
        {selectedMonth && (
          <button
            type="button"
            onClick={() => setSelectedMonth('')}
            className={`rounded-full border px-3 py-2 text-xs font-semibold ${
              darkMode ? 'border-[#67445F] text-slate-200' : 'border-[#E8DCEF] text-gray-600'
            }`}
          >
            All months
          </button>
        )}
      </div>

      {message && (
        <div className={`flex justify-between rounded-xl px-4 py-3 text-sm ${darkMode ? 'bg-[#392A45] text-pink-100' : 'bg-violet-50 text-violet-800'}`}>
          {message}
          <button type="button" onClick={() => setMessage('')} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}

      {/* Task grid */}
      {visible.length === 0 ? (
        <div className={`rounded-3xl border-2 border-dashed p-12 text-center ${
          darkMode ? `border-white/40 bg-[#353A4C] ${ADMIN_CARD_LIFT_CLASSES}` : 'border-[#E8C4F0] bg-white/60'
        }`}>
          <TaskIcon size={48} className="mx-auto text-[#8F65FF]/70" />
          <p className={`mt-3 font-semibold ${darkMode ? 'text-white' : 'text-gray-700'}`}>No tasks here yet</p>
          <p className={`text-sm ${darkMode ? 'text-slate-300' : 'text-gray-500'}`}>Create a task and assign it to a BHW.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((t) => {
            const overdue = isTaskOverdue(t);
            const displayedStatus = overdue ? 'Overdue' : t.status;
            return (
              <article
                key={t.task_id}
                className={`group relative flex min-h-[21rem] flex-col rounded-3xl border p-6 ${
                  darkMode
                    ? `border-white/25 bg-[#353A4C] ${ADMIN_CARD_LIFT_CLASSES}`
                    : 'border-white/60 bg-white/35 shadow-lg shadow-[#D94E9F]/10 backdrop-blur-sm transition-all duration-200 hover:-translate-y-1 hover:bg-white/45 hover:shadow-xl hover:shadow-[#E8C4F0]/40'
                }`}
              >
              <div className="mb-3 flex items-start justify-between gap-2">
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${PRIORITY_STYLE[t.priority]}`}>
                  <Flag size={11} className="mr-1 inline" />
                  {t.priority}
                </span>
                <span className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase ${
                  overdue ? 'border border-rose-200 bg-rose-50 text-rose-700' : STATUS_STYLE[t.status]
                }`}>
                  {displayedStatus.toUpperCase()}
                </span>
              </div>

              <h3 className={`text-base font-bold leading-snug ${darkMode ? 'text-white' : 'text-gray-900'}`}>{t.title}</h3>
              {t.description && (
                <p className={`mt-1 line-clamp-2 text-sm ${mutedTextClass}`}>{t.description}</p>
              )}

              <div className={`mt-5 border-t pt-4 ${darkMode ? 'border-white/30' : 'border-slate-100'}`} />
              <div className={`space-y-2 text-sm uppercase ${mutedTextClass}`}>
                <p className="flex items-center gap-1.5">
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-gradient-to-br from-[#8F65FF] to-[#FF75C3] text-[10px] font-bold text-white">
                    {(bhwName(t.assigned_to_user_id) || '?').charAt(0).toUpperCase()}
                  </span>
                  {bhwName(t.assigned_to_user_id)}
                </p>
                {t.purok && (
                  <p className="flex items-center gap-1.5"><MapPin size={13} /> {t.purok}</p>
                )}
                {t.due_date && (
                  <p className={`flex flex-wrap items-center gap-1.5 ${isTaskOverdue(t) ? 'font-bold text-rose-500' : ''}`}>
                    <Calendar size={15} /> Due {formatTaskDueDate(t.due_date)}
                  </p>
                )}
              </div>

              <div className={`mt-auto flex min-h-14 items-center justify-between gap-2 border-t pt-3 ${
                darkMode ? 'border-white/30' : 'border-slate-100'
              }`}>
                <div>
                  {overdue && (
                    <button
                      type="button"
                      onClick={() => openReschedule(t)}
                      className="flex h-10 items-center gap-1.5 rounded-2xl bg-violet-50 px-4 text-sm font-semibold text-violet-700 transition hover:bg-violet-100"
                      aria-label={`Reschedule ${t.title}`}
                    >
                      <Calendar size={16} /> Re-schedule
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {t.status !== 'Completed' && (
                    <button
                      type="button"
                      onClick={() => editTask(t)}
                      className={`grid h-9 w-9 place-items-center rounded-lg transition hover:bg-violet-50 hover:text-violet-600 ${darkMode ? 'text-slate-300' : 'text-slate-400'}`}
                      aria-label="EDIT TASK"
                    >
                      <Edit size={18} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteTask(t)}
                    className={`grid h-9 w-9 place-items-center rounded-lg transition hover:bg-rose-50 hover:text-rose-600 ${darkMode ? 'text-slate-300' : 'text-slate-400'}`}
                    aria-label="DELETE TASK"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
              </article>
            );
          })}
        </div>
      )}

      {reschedulingTask && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={saveReschedule}
            className={`w-full max-w-sm space-y-4 rounded-3xl p-6 shadow-2xl ${modalClass}`}
          >
            <div className="flex items-center justify-between">
              <h2 className={`text-lg font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>Re-schedule task</h2>
              <button
                type="button"
                onClick={() => setReschedulingTask(null)}
                aria-label="Close reschedule dialog"
              >
                <X size={20} />
              </button>
            </div>
            <p className={`text-sm ${mutedTextClass}`}>{reschedulingTask.title}</p>
            <label className={`block text-xs font-semibold ${mutedTextClass}`}>
              New due date
              <input
                type="date"
                required
                min={localDateInputValue()}
                className={`${inputClass} mt-1`}
                value={rescheduleDate}
                onChange={(event) => setRescheduleDate(event.target.value)}
              />
            </label>
            <div className="flex justify-end gap-2">
              <CancelConfirmationButton
                type="button"
                onConfirm={() => setReschedulingTask(null)}
                className={`rounded-full border px-4 py-2 text-sm font-semibold ${
                  darkMode ? 'border-slate-600 text-slate-200 hover:bg-white/10' : 'border-gray-200 text-gray-600'
                }`}
              >
                Cancel
              </CancelConfirmationButton>
              <button
                type="submit"
                className="rounded-full px-4 py-2 text-sm font-semibold text-white"
                style={{ background: ADMIN_ACTION_GRADIENT }}
              >
                Save new date
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create modal */}
      {showForm && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={saveTask}
            className={`w-full max-w-lg space-y-4 rounded-3xl p-6 shadow-2xl ${modalClass}`}
          >
            <div className="flex items-center justify-between">
              <h2 className={`text-lg font-bold ${darkMode ? 'text-white' : 'text-gray-900'}`}>{editingTask ? 'Edit task' : 'New task'}</h2>
              <CancelConfirmationButton
                type="button"
                hasData={hasTaskFormData}
                onConfirm={() => { setShowForm(false); setEditingTask(null); setForm(emptyForm); }}
                aria-label="Close"
              >
                <X size={20} />
              </CancelConfirmationButton>
            </div>

            <label className={`block text-xs font-semibold ${mutedTextClass}`}>
              Task title
              <input
                className={`${inputClass} mt-1`}
                required
                placeholder="e.g. Weigh children in Purok 3"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </label>
            <label className={`block text-xs font-semibold ${mutedTextClass}`}>
              Task details (optional)
              <textarea
                className={`${inputClass} mt-1`}
                rows="3"
                placeholder="Add instructions for the BHW"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </label>

            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              <label className={`block text-xs font-semibold ${mutedTextClass}`}>
                Assign to approved BHW
                <select
                  className={`${inputClass} mt-1 ${editingTask ? 'cursor-not-allowed opacity-80' : ''}`}
                  required
                  disabled={Boolean(editingTask)}
                  value={form.assigned_to_user_id}
                  onChange={(event) => {
                    const selectedBhw = bhws.find((bhw) => String(bhw.id) === event.target.value);
                    setForm((current) => ({
                      ...current,
                      assigned_to_user_id: event.target.value,
                      purok: selectedBhw?.assigned_purok || '',
                    }));
                  }}
                >
                  <option value="">Select approved BHW…</option>
                  {bhws.map((b) => (
                    <option key={b.id} value={b.id}>{b.full_name || b.email}</option>
                  ))}
                </select>
              </label>
              <label className={`block min-w-0 text-xs font-semibold ${mutedTextClass}`}>
                Purok
                {selectedBhw ? (
                  <input
                    type="text"
                    readOnly
                    aria-readonly="true"
                    value={editingTask ? form.purok : selectedBhw.assigned_purok || form.purok}
                    className={`${inputClass} mt-1 cursor-not-allowed opacity-80`}
                  />
                ) : (
                  <select
                    className={`${inputClass} mt-1 ${editingTask ? 'cursor-not-allowed opacity-80' : ''}`}
                    disabled={Boolean(editingTask)}
                    value={form.purok}
                    onChange={(e) => setForm({ ...form, purok: e.target.value })}
                  >
                    <option value="">Select a purok…</option>
                    {form.purok && !TASK_PUROK_OPTIONS.includes(form.purok) && (
                      <option value={form.purok}>{form.purok}</option>
                    )}
                    {TASK_PUROK_OPTIONS.map((purok) => <option key={purok} value={purok}>{purok}</option>)}
                  </select>
                )}
                <span className={`mt-1 block text-[10px] font-normal ${mutedTextClass}`}>
                  {selectedBhw?.assigned_purok
                    ? 'Locked to this BHW’s assigned Purok.'
                    : selectedBhw
                      ? 'This BHW has no assigned Purok.'
                      : 'Purok 1 through Purok 10'}
                </span>
              </label>
              <label className={`block min-w-0 text-xs font-semibold ${mutedTextClass}`}>
                Priority
                <select
                  className={`${inputClass} mt-1`}
                  value={form.priority}
                  onChange={(e) => setForm({ ...form, priority: e.target.value })}
                >
                  {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
                </select>
              </label>
              <label className={`block text-xs font-semibold ${mutedTextClass}`}>
                Due date
                <input
                  type="date"
                  className={`${inputClass} mt-1`}
                  min={!editingTask ? localDateInputValue() : undefined}
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                />
              </label>
            </div>

            {bhwLoadError && <p className="text-xs text-amber-700">{bhwLoadError}</p>}
            {!bhwLoadError && bhws.length === 0 && (
              <p className={`text-xs ${darkMode ? 'text-slate-300' : 'text-gray-500'}`}>No approved BHW accounts found in Supabase.</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-full py-3 font-bold text-white shadow-md disabled:opacity-60"
              style={{ background: ADMIN_ACTION_GRADIENT }}
            >
              {busy ? 'Saving…' : editingTask ? 'Save changes' : 'Assign task'}
            </button>
          </form>
        </div>
      )}
      <ConfirmActionDialog
        open={Boolean(confirmation)}
        title={confirmation?.title || 'Confirm changes'}
        message={confirmation?.message}
        confirmLabel={confirmation?.confirmLabel || 'Save'}
        destructive={confirmation?.destructive}
        busy={confirmationBusy}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => void runConfirmedAction()}
      />
    </div>
  );
}