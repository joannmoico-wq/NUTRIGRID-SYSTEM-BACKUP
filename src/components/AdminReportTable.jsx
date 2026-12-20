import { useEffect, useState } from 'react';
import { Download, Plus, X } from 'lucide-react';
import ReportRowActions from './ReportRowActions';
import RecordDetailsDialog from './RecordDetailsDialog';
import {
  comparePurokRecords,
  normalizeEnvironmentalPurokName,
  PUROK_FILTER_OPTIONS,
} from '../utils/purok';
import { getRecordSyncStatus, isRecordEdited } from '../utils/bnsStorage';
import { filterRecordsByMonth } from '../utils/monthFilter';
import { filterRowsByReportFilters } from '../utils/adminReportFilters';
import MonthYearPicker from './MonthYearPicker';
import { getPhilippineMonthKey } from '../utils/philippineDateTime';

const reportGeneratedAt = new Date();
const currentMonthKey = getPhilippineMonthKey(reportGeneratedAt);
const [currentReportYear, currentReportMonth] = currentMonthKey.split('-').map(Number);
const currentReportMonthLabel = new Date(currentReportYear, currentReportMonth - 1, 1)
  .toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const currentReportDay = new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Manila',
  day: '2-digit',
}).format(reportGeneratedAt);

export const REPORT_META = {
  barangay: 'ALAWIHAO',
  municipality: 'DAET',
  province: 'CAMARINES NORTE',
  reportYear: String(currentReportYear),
  visitPeriodStart: currentReportMonthLabel,
  visitPeriodEnd: currentReportMonthLabel,
  formsSubmitDate: `${currentMonthKey}-${currentReportDay}`,
  bnsGuide: 'LAARNI B. POMADA / BNS',
  monthYear: currentReportMonthLabel,
};

/** Append to multi-row header definitions (row 0) for edit/delete column */
export const ACTIONS_HEAD_CELL = { label: 'Actions', rowSpan: 2 };

const thClass =
  'border border-gray-200 bg-[#F3EEF9] px-2 py-2.5 text-[10px] font-bold uppercase leading-tight text-gray-700 dark:border-gray-600 dark:bg-gray-700/60 dark:text-gray-200';
const tdClass =
  'border border-gray-200 px-2 py-2 text-xs font-semibold text-gray-800 dark:border-gray-600 dark:text-gray-200';
const SYNC_STATUS_DETAILS = {
  pending_sync: {
    label: 'Pending Sync',
    className: 'bg-amber-100 text-amber-800',
    rowClassName: 'border-l-4 border-amber-500 bg-amber-50/70 dark:bg-amber-950/20',
  },
  syncing: {
    label: 'Syncing',
    className: 'bg-blue-100 text-blue-800',
    rowClassName: 'border-l-4 border-blue-500 bg-blue-50/70 dark:bg-blue-950/20',
  },
  sync_failed: {
    label: 'Sync Failed',
    className: 'bg-red-100 text-red-800',
    rowClassName: 'border-l-4 border-red-500 bg-red-50/70 dark:bg-red-950/20',
  },
};

const addSoftHyphensToLongWords = (value) =>
  value.split(' ').map((word) => {
    const characters = Array.from(word);
    if (characters.length <= 24) return word;

    return characters.reduce((result, character, index) => {
      const addBreak = (index + 1) % 16 === 0 && index < characters.length - 1;
      return `${result}${character}${addBreak ? '\u00ad' : ''}`;
    }, '');
  }).join(' ');

export function ExpandableNote({ value, darkMode = false }) {
  const [open, setOpen] = useState(false);
  const text = String(value ?? '');
  const fullNoteText = addSoftHyphensToLongWords(text.replace(/\s+/g, ' ').trim());
  if (text.length <= 56) {
    return <span className="block min-w-0 max-w-full whitespace-pre-wrap break-words">{text || '—'}</span>;
  }

  return (
    <>
      <span className="flex w-full min-w-0 max-w-full flex-col items-center gap-0.5">
        <span className="block w-full min-w-0 max-w-[10rem] truncate" title={text}>{text}</span>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="max-w-full truncate text-center font-bold text-violet-700 hover:underline dark:text-violet-300"
          aria-label="Show full note"
        >
          … Show more
        </button>
      </span>
      {open && (
        <div
          className="fixed inset-0 z-[5000] flex items-center justify-center bg-slate-950/60 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section
            className={`relative max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-2xl p-5 shadow-2xl ${
              darkMode ? 'bg-[#26263B] text-slate-100' : 'bg-white text-slate-800'
            }`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="full-note-title"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="full-note-title" className="font-bold">Full note</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
                aria-label="Close note"
              >
                <X size={18} />
              </button>
            </div>
            <p
              className="whitespace-pre-wrap break-words text-left text-sm leading-relaxed"
              style={{
                textAlign: 'left',
                overflowWrap: 'break-word',
                hyphens: 'manual',
              }}
            >
              {fullNoteText}
            </p>
          </section>
        </div>
      )}
    </>
  );
}

export function ReportHeader({ title, subtitle, fields = [] }) {
  return (
    <div className="border-b border-[#E8DCEF] bg-white dark:border-gray-600 dark:bg-[#26263B]">
      <div className="bg-gradient-to-r from-[#FFE8F3] via-[#FFF0F8] to-[#FFE8F3] px-4 py-4 text-center dark:from-pink-900/30 dark:via-pink-900/20 dark:to-pink-900/30">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#2D2D3A] dark:text-white">{title}</h2>
        {subtitle ? <p className="mt-1 text-xs font-semibold text-gray-600 dark:text-gray-300">{subtitle}</p> : null}
      </div>
      {fields.length > 0 && (
        <div className="grid grid-cols-1 gap-3 px-4 py-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(({ label, value }) => (
            <div key={label}>
              <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">{label}</p>
              <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">{value}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminReportTable({
  darkMode,
  data = [],
  columnKeys,
  headRows,
  singleRowHeaders,
  reportHeader,
  legend,
  onAdd,
  onEdit,
  onDelete,
  allowView = false,
  recordCategory,
  onExport,
  exportActions,
  importAction,
  scrollToRecordId,
  getCellValue,
  emptyMessage = 'No records yet.',
  minTableWidth = 720,
  showPurokFilter = true,
  showSyncStatus = true,
  showUpdatedStatus = true,
  getMonthFilterDate,
  monthFilterLabel = 'Filter records by month and year',
  monthFilterEmptyLabel = 'All months',
  recordFilters = [],
  recordFilterSize = 'default',
  purokFilter: controlledPurokFilter,
  onPurokFilterChange,
}) {
  const [localPurokFilter, setLocalPurokFilter] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [recordFilterValues, setRecordFilterValues] = useState({});
  const [viewingRecord, setViewingRecord] = useState(null);
  const [highlightedRecordId, setHighlightedRecordId] = useState(null);
  const purokFilter = controlledPurokFilter ?? localPurokFilter;
  const setPurokFilter = onPurokFilterChange || setLocalPurokFilter;
  const recordFilteredData = filterRowsByReportFilters(data, recordFilters, recordFilterValues);
  const monthFilteredData = getMonthFilterDate
    ? filterRecordsByMonth(recordFilteredData, monthFilter, getMonthFilterDate)
    : recordFilteredData;
  const visibleData = showPurokFilter && purokFilter === '__sorted__'
    ? [...monthFilteredData].sort(comparePurokRecords)
    : showPurokFilter && purokFilter
      ? monthFilteredData.filter((row) => normalizeEnvironmentalPurokName(row.purok) === purokFilter)
      : monthFilteredData;
  const resolvedExportActions = typeof exportActions === 'function'
    ? exportActions(visibleData, {
        monthFilter,
        purokFilter,
        recordFilterValues,
      })
    : exportActions;
  const resolvedReportHeader = typeof reportHeader === 'function'
    ? reportHeader({ monthFilter, purokFilter, recordFilterValues })
    : reportHeader;
  const showActions = Boolean(allowView || onEdit || onDelete);
  const totalColumns = columnKeys.length + (showActions ? 1 : 0);
  const nameColumnNames = new Set([
    'head',
    'householdhead',
    'mothername',
    'childname',
    'firstname',
    'lastname',
    'name',
  ]);
  const updatedColumn = columnKeys.find((key) =>
    nameColumnNames.has(key.toLowerCase().replace(/[_\s-]/g, ''))
  ) || columnKeys[0];

  const cellValue =
    getCellValue ||
    ((row, key) => {
      const val = row[key];
      return val == null || val === '' ? '—' : val;
    });

  const resolvedHeadRows =
    headRows ||
    (singleRowHeaders
      ? [
          [
            ...singleRowHeaders.map((label) => ({ label })),
            ...(showActions ? [{ label: 'Actions' }] : []),
          ],
        ]
      : [
          [
            ...columnKeys.map((key) => ({ label: key })),
            ...(showActions ? [{ label: 'Actions' }] : []),
          ],
        ]);

  const headHasActions = resolvedHeadRows.some((row) => row.some((c) => c.label === 'Actions'));

  const actionTh = `${thClass} text-center`;
  const actionTd = `${tdClass} text-center`;

  useEffect(() => {
    if (scrollToRecordId == null) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const target = Array.from(document.querySelectorAll('[data-record-id]'))
        .find((element) => element.dataset.recordId === String(scrollToRecordId));
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      setHighlightedRecordId(String(scrollToRecordId));
    });
    const timeout = window.setTimeout(() => setHighlightedRecordId(null), 5000);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [scrollToRecordId]);

  return (
    <div
      className="overflow-hidden rounded-3xl border shadow-sm dark:border-gray-600"
      style={
        darkMode
          ? {
              background: '#26263B',
              borderColor: '#333348',
            }
          : {
              background: '#FFFFFF',
              borderColor: '#E8C4F0',
            }
      }
    >
      {resolvedReportHeader}
      {legend ? (
        <div className="border-b border-[#E8DCEF] bg-[#EAF3FF] px-4 py-2.5 text-center text-[11px] font-semibold text-[#2D4A7A] dark:border-gray-600 dark:bg-blue-900/20 dark:text-blue-200">
          {legend}
        </div>
      ) : null}

      <div
        className={`flex flex-wrap items-center justify-between ${
          recordFilterSize === 'compact' ? 'gap-2' : 'gap-3'
        } border-b px-4 py-3 dark:border-gray-600`}
        style={{ borderColor: darkMode ? '#333348' : '#E8DCEF' }}
      >
        <div className={`flex flex-wrap items-center ${
          recordFilterSize === 'compact' ? 'gap-2' : 'gap-3'
        }`}>
          <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
            {visibleData.length} record(s)
          </span>
          {getMonthFilterDate && (
            <MonthYearPicker
              value={monthFilter}
              onChange={setMonthFilter}
              label={monthFilterLabel}
              emptyLabel={monthFilterEmptyLabel}
              darkMode={darkMode}
              compact
              buttonClassName={recordFilterSize === 'compact'
                ? '!h-8 !min-h-8 !min-w-0 !gap-1 !rounded-lg !px-2 !py-1 !text-xs'
                : ''}
            />
          )}
          {recordFilters.length > 0 && (
            <div className={`flex flex-wrap items-center ${
              recordFilterSize === 'compact' ? 'gap-x-1.5 gap-y-1' : 'gap-3'
            }`}>
              {recordFilters.map((filter) => (
                <label
                  key={filter.key}
                  className={`flex items-center ${
                    recordFilterSize === 'compact' ? 'gap-1 text-xs' : 'gap-2 text-sm'
                  } font-medium text-gray-700 dark:text-gray-200`}
                >
                  <span>{filter.label}:</span>
                  <select
                    value={recordFilterValues[filter.key] || ''}
                    onChange={(event) => setRecordFilterValues((current) => ({
                      ...current,
                      [filter.key]: event.target.value,
                    }))}
                    className={`rounded-lg border border-[#E8DCEF] bg-white ${
                      recordFilterSize === 'compact'
                        ? 'h-8 px-2 py-1 text-xs'
                        : 'px-3 py-2 text-sm'
                    } text-gray-800 shadow-sm outline-none focus:border-pink-300 focus:ring-2 focus:ring-pink-100 dark:border-gray-500 dark:bg-[#26263B] dark:text-gray-100`}
                    aria-label={`Filter records by ${filter.label}`}
                  >
                    <option value="">All</option>
                    {filter.options.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
          {showPurokFilter && (
            <label className={`flex items-center ${
              recordFilterSize === 'compact' ? 'gap-1 text-xs' : 'gap-2 text-sm'
            } font-medium text-gray-700 dark:text-gray-200`}>
              <span>Filter:</span>
              <select
                value={purokFilter}
                onChange={(event) => setPurokFilter(event.target.value)}
                className={`rounded-lg border border-[#E8DCEF] bg-white ${
                  recordFilterSize === 'compact'
                    ? 'h-8 px-2 py-1 text-xs'
                    : 'px-3 py-2 text-sm'
                } text-gray-800 shadow-sm outline-none focus:border-pink-300 focus:ring-2 focus:ring-pink-100 dark:border-gray-500 dark:bg-[#26263B] dark:text-gray-100`}
                aria-label="Filter records by Purok"
              >
                <option value="">All Puroks</option>
                <option value="__sorted__">Purok 1-10</option>
                {PUROK_FILTER_OPTIONS.map((purok) => (
                  <option key={purok} value={purok}>{purok}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="flex items-center gap-2">
          {onAdd && (
            <button
              type="button"
              onClick={onAdd}
              className="flex items-center gap-2 rounded-lg bg-[#FCE7F3] px-4 py-2 text-sm font-semibold text-[#9D174D] shadow-sm transition hover:bg-[#FBCFE8]"
            >
              <Plus size={16} />
              Add New
            </button>
          )}
          {resolvedExportActions || (onExport && (
            <button
              type="button"
              onClick={onExport}
              className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition dark:border-gray-500 dark:text-gray-100"
              style={{ borderColor: darkMode ? '#333348' : '#E8DCEF', color: darkMode ? '#fff' : '#2D2D3A' }}
            >
              <Download size={16} />
              Export
            </button>
          ))}
          {importAction}
        </div>
      </div>

      <div className="overflow-x-auto px-3 pb-4 pt-3 sm:px-4">
        <table className="w-full border-collapse" style={{ minWidth: minTableWidth }}>
          <thead>
            {resolvedHeadRows.map((row, rowIndex) => (
              <tr key={`head-${rowIndex}`}>
                {row.map((cell, cellIndex) => (
                  <th
                    key={`${rowIndex}-${cellIndex}-${cell.label}`}
                    colSpan={cell.colSpan || 1}
                    rowSpan={cell.rowSpan || 1}
                    className={`${
                      cell.label === 'Actions' ? actionTh : thClass
                    } ${cell.align === 'left' ? 'text-left' : 'text-center'}`}
                  >
                    {cell.label}
                  </th>
                ))}
                {showActions && rowIndex === 0 && !headHasActions && (
                  <th rowSpan={resolvedHeadRows.length} className={actionTh}>
                    Actions
                  </th>
                )}
              </tr>
            ))}
          </thead>
          <tbody>
            {visibleData.length === 0 ? (
              <tr>
                <td
                  colSpan={totalColumns}
                  className={`${tdClass} py-10 text-center text-sm text-gray-500 dark:text-gray-400`}
                >
                  {monthFilter
                    ? 'No records match the selected filters.'
                    : Object.values(recordFilterValues).some(Boolean) || purokFilter
                      ? 'No records match the selected filters.'
                      : emptyMessage}
                </td>
              </tr>
            ) : (
              visibleData.map((row) => {
                const syncStatus = showSyncStatus ? getRecordSyncStatus(row._raw || row) : null;
                const syncStatusDetails = SYNC_STATUS_DETAILS[syncStatus];
                return (
                <tr
                  key={row.id}
                  data-record-id={row.id}
                  className={`hover:bg-violet-50/40 dark:hover:bg-violet-900/10 ${syncStatusDetails?.rowClassName || ''} ${
                    highlightedRecordId === String(row.id) ? 'ring-2 ring-inset ring-violet-500 bg-violet-50' : ''
                  }`}
                >
                  {columnKeys.map((key) => (
                    <td
                      key={key}
                      className={`${tdClass} text-center`}
                    >
                      {['notes', 'remarks'].includes(key.toLowerCase()) ? (
                        <ExpandableNote value={cellValue(row, key)} darkMode={darkMode} />
                      ) : (
                        <span className="inline-flex max-w-full flex-wrap items-center justify-center gap-1">
                          <span className={`min-w-0 ${
                            key === updatedColumn ? 'whitespace-normal break-words' : 'truncate'
                          }`}>{cellValue(row, key)}</span>
                          <span className="flex max-w-full flex-wrap items-center justify-center gap-1">
                            {key === columnKeys[0] && syncStatusDetails && (
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${syncStatusDetails.className}`}
                                title={row._raw?.sync_error || syncStatusDetails.label}
                              >
                                {syncStatusDetails.label}
                              </span>
                            )}
                            {showUpdatedStatus &&
                              key === updatedColumn &&
                              isRecordEdited(row._raw || row) && (
                              <span className="inline-flex shrink-0 items-center justify-center rounded-full bg-pink-100 px-1.5 py-0.5 text-[9px] font-semibold text-pink-700">
                                Updated
                              </span>
                            )}
                          </span>
                        </span>
                      )}
                    </td>
                  ))}
                  {showActions && (
                    <td className={actionTd}>
                      <ReportRowActions
                        darkMode={darkMode}
                        onView={allowView ? () => setViewingRecord(row._raw || row) : undefined}
                        onEdit={onEdit ? () => onEdit(row.id) : undefined}
                        onDelete={onDelete ? () => onDelete(row.id) : undefined}
                      />
                    </td>
                  )}
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <RecordDetailsDialog
        record={viewingRecord}
        records={visibleData.map((row) => row._raw || row)}
        recordCategory={recordCategory}
        onClose={() => setViewingRecord(null)}
      />
    </div>
  );
}
