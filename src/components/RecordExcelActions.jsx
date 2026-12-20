import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { exportRecordsToExcel, readRecordsFromExcel } from '../utils/recordExcel';

export function ExportRecordsExcelButton({ records, fileName }) {
  return (
    <button
      type="button"
      onClick={() => exportRecordsToExcel(records, fileName)}
      disabled={!records.length}
      className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <Download size={16} />
      Save as Excel File
    </button>
  );
}

export function ImportRecordsExcelButton({ onImport, onError }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const importFile = async (file) => {
    if (!file) return;

    setBusy(true);
    try {
      if (!/\.(xlsx|xls)$/i.test(file.name)) {
        throw new Error('Choose an Excel file (.xlsx or .xls).');
      }
      const records = await readRecordsFromExcel(file);
      await onImport(records);
    } catch (error) {
      console.error('Could not import records from Excel:', error);
      onError(error);
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (event) => {
    const input = event.currentTarget;
    await importFile(input.files?.[0]);
    input.value = '';
  };

  return (
    <div
      className="relative inline-flex"
      role="region"
      aria-label="Excel import drop zone"
      onDragEnter={(event) => {
        event.preventDefault();
        if (!busy && Array.from(event.dataTransfer?.types || []).includes('Files')) {
          setDragging(true);
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        if (busy) return;
        const files = Array.from(event.dataTransfer?.files || []);
        if (files.length > 1) {
          onError(new Error('Drop one Excel file at a time.'));
          return;
        }
        if (files[0]) void importFile(files[0]);
      }}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        aria-label="Choose an Excel records file"
        onChange={handleFileChange}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-lg border border-blue-300 bg-white px-3 py-2 text-sm font-semibold text-blue-800 shadow-sm transition hover:bg-blue-50 disabled:cursor-wait disabled:opacity-50"
      >
        <Upload size={16} />
        {busy ? 'Reading Excel File…' : 'Import Excel File'}
      </button>
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-lg border-2 border-dashed border-blue-500 bg-white/75 px-2 text-center text-xs font-bold text-blue-900 backdrop-blur-[1px]">
          Drop files here
        </div>
      )}
    </div>
  );
}
