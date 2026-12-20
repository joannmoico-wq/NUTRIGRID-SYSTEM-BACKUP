import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findRecordDuplicate,
  findResidentFormDuplicate,
  getResidentMiddleNameDuplicateMessage,
  removeImportedExcelDuplicates,
  updateDuplicateRecord,
} from './recordDuplicates.js';

test('matches resident name and visit date in the same Purok', () => {
  const existing = {
    id: 'existing',
    household_head: 'Joann Moico',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
    total_members: 4,
  };
  const candidate = { ...existing, id: 'new', total_members: 5 };

  assert.deepEqual(
    findRecordDuplicate('residents', candidate, [existing]),
    { type: 'same-purok', record: existing }
  );
});

test('resident form blocks an exact name, middle name, Purok, and date match regardless of member count', () => {
  const existing = {
    id: 'existing',
    household_head: 'Maria E. Santos',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
    total_members: 4,
  };

  assert.deepEqual(findResidentFormDuplicate({
    ...existing,
    id: 'new',
    household_head: '  MARIA   e. SANTOS ',
    total_members: 9,
  }, [existing]), { type: 'same-purok', record: existing });
});

test('resident form treats null, undefined, and blank middle names as the same', () => {
  const existing = {
    id: 'existing',
    first_name: 'Maria',
    middle_name: null,
    last_name: 'Santos',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
  };

  assert.deepEqual(findResidentFormDuplicate({
    ...existing,
    id: 'new',
    middle_name: undefined,
  }, [existing]), { type: 'same-purok', record: existing });
  assert.deepEqual(findResidentFormDuplicate({
    ...existing,
    id: 'new',
    middle_name: '',
  }, [existing]), { type: 'same-purok', record: existing });
});

test('resident form derives name parts from the household-head field when present', () => {
  const existing = {
    id: 'existing',
    household_head: 'Maria E. Santos',
    middle_name: '',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
  };
  assert.deepEqual(findResidentFormDuplicate({
    ...existing,
    id: 'new',
    middle_name: 'Different hidden value',
  }, [existing]), { type: 'same-purok', record: existing });
});

test('resident form identifies a same-date household with a different middle name for confirmation', () => {
  const existing = {
    id: 'existing',
    household_head: 'Maria E. Santos',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
    total_members: 4,
  };

  assert.deepEqual(findResidentFormDuplicate({
    ...existing,
    id: 'new',
    household_head: 'Maria S. Santos',
    total_members: 8,
  }, [existing]), { type: 'different-middle-name', record: existing });

  assert.deepEqual(findResidentFormDuplicate({
    ...existing,
    id: 'new',
    household_head: 'Maria Santos',
  }, [{
    ...existing,
    household_head: 'Maria E. Santos',
  }]), { type: 'different-middle-name', record: existing });
});

test('resident form includes Purok and visit date in duplicate matching', () => {
  const existing = {
    id: 'existing',
    household_head: 'Maria E. Santos',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
  };

  assert.equal(findResidentFormDuplicate({
    ...existing,
    id: 'new',
    visit_date: '2026-11-21',
  }, [existing]), null);
  assert.deepEqual(findResidentFormDuplicate({
    ...existing,
    id: 'new',
    purok: 'Purok 3',
  }, [existing]), { type: 'different-purok', record: existing });
});

test('resident form warning uses the specified name and visit date', () => {
  assert.equal(
    getResidentMiddleNameDuplicateMessage({
      household_head: 'Maria E. Santos',
      visit_date: '2026-11-20',
    }),
    'A record with the same name (Maria Santos), purok, and visit date (2026-11-20) already exists, but with a different middle name. This is a rare case—are you sure you want to save this as a separate household?'
  );
});

test('matches resident import dates formatted differently by Excel', () => {
  const existing = {
    id: 'existing',
    household_head: 'Maria Santos',
    visit_date: '2026-12-11',
    purok: 'Purok 5',
  };
  assert.deepEqual(findRecordDuplicate('residents', {
    household_head: 'Maria Santos',
    visit_date: '12/11/2026',
    purok: '5',
  }, [existing]), { type: 'same-purok', record: existing });
});

test('does not match resident visits on different dates or Puroks', () => {
  const existing = {
    id: 'existing',
    household_head: 'Joann Moico',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
  };

  assert.equal(findRecordDuplicate('residents', {
    ...existing,
    id: 'new',
    visit_date: '2026-11-21',
  }, [existing]), null);

  assert.equal(findRecordDuplicate('residents', {
    ...existing,
    id: 'new',
    purok: 'Purok 3',
    total_members: 5,
  }, [existing]), null);
});

test('finds an exact cross-Purok match without matching sync metadata', () => {
  const existing = {
    id: 'existing',
    household_head: 'Joann Moico',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
    total_members: 4,
    synced: true,
  };

  assert.deepEqual(
    findRecordDuplicate('residents', {
      ...existing,
      id: 'new',
      purok: 'Purok 3',
      synced: false,
    }, [existing]),
    { type: 'different-purok', record: existing }
  );
});

test('matches cross-Purok records with legacy field aliases', () => {
  const existing = {
    id: 'existing',
    head: 'Joann Moico',
    lastVisit: '2026-11-20',
    purok: 'Purok 2',
    total_members: 4,
  };

  assert.deepEqual(
    findRecordDuplicate('residents', {
      id: 'new',
      household_head: 'Joann Moico',
      visit_date: '2026-11-20',
      purok: 'Purok 3',
      total_members: 4,
    }, [existing]),
    { type: 'different-purok', record: existing }
  );
});

test('matches cross-Purok records when the identity is the only entered information', () => {
  const existing = {
    id: 'existing',
    household_head: 'Joann Moico',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
  };

  assert.deepEqual(
    findRecordDuplicate('residents', {
      id: 'new',
      household_head: 'Joann Moico',
      visit_date: '2026-11-20',
      purok: 'Purok 3',
    }, [existing]),
    { type: 'different-purok', record: existing }
  );
});

test('does not treat a record with a different visit date as a cross-Purok duplicate', () => {
  const existing = {
    id: 'existing',
    household_head: 'Joann Moico',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
    total_members: 4,
  };

  assert.equal(findRecordDuplicate('residents', {
    ...existing,
    id: 'new',
    visit_date: '2026-11-21',
    purok: 'Purok 3',
  }, [existing]), null);
});

test('environmental duplicates require exact submitted fields and explicit PWA opt-in', () => {
  const existing = {
    id: 'existing',
    category: 'environmental',
    purok: 'Purok 2',
    visit_date: '2026-11-20',
    total_hh: 12,
    total_families: 15,
    male_count: 20,
    female_count: 22,
    created_at: '2026-11-20T08:00:00Z',
  };
  const candidate = { ...existing, id: 'new', created_at: '2026-11-20T09:00:00Z' };

  assert.equal(findRecordDuplicate('environmental', candidate, [existing]), null);
  assert.deepEqual(
    findRecordDuplicate('environmental', candidate, [existing], { includeEnvironmental: true }),
    { type: 'same-purok', record: existing }
  );
  assert.equal(findRecordDuplicate('environmental', {
    ...candidate,
    total_hh: 13,
  }, [existing], { includeEnvironmental: true }), null);
});

test('Infant Feeding imports match the same child, mother, and visit date', () => {
  const existing = {
    id: 'existing',
    mother_name: 'Maria Santos',
    child_name: 'Juan Santos',
    visit_date: '2026-11-20',
    purok: 'Purok 2',
  };

  assert.deepEqual(findRecordDuplicate('infantfeeding', {
    ...existing,
    id: 'imported',
  }, [existing]), { type: 'same-purok', record: existing });

  assert.equal(findRecordDuplicate('infantfeeding', {
    ...existing,
    id: 'new',
    visit_date: '2026-12-20',
  }, [existing]), null);
});

test('Pregnant Woman identity allows an optional middle name and uses registration date', () => {
  const existing = {
    id: 'existing',
    first_name: 'Maria',
    last_name: 'Santos',
    date_of_registration: '2026-11-20',
    purok: 'Purok 2',
  };

  assert.deepEqual(
    findRecordDuplicate('pregnantwoman', {
      ...existing,
      id: 'new',
      middle_name: '',
    }, [existing]),
    { type: 'same-purok', record: existing }
  );
  assert.equal(findRecordDuplicate('pregnantwoman', {
    ...existing,
    id: 'new',
    date_of_registration: '2027-01-20',
  }, [existing]), null);
});

test('Monthly Natality identity uses the weighing date', () => {
  const existing = {
    id: 'existing',
    mother_name: 'Maria Santos',
    child_name: 'Juan Santos',
    dow: '2026-11-20',
    purok: 'Purok 2',
  };

  assert.equal(findRecordDuplicate('monthlynatal', {
    ...existing,
    id: 'new',
    dow: '2026-12-20',
  }, [existing]), null);
});

test('updates the matched record while preserving its ID, creation date, and Purok', () => {
  const existing = {
    id: 'existing',
    created_at: '2026-10-01T10:00:00Z',
    purok: 'Purok 2',
    household_head: 'Joann Moico',
  };
  const updated = updateDuplicateRecord({
    ...existing,
    notes: 'Existing photo',
    photo_url: 'data:image/jpeg;base64,photo',
  }, {
    ...existing,
    id: 'new',
    purok: 'Purok 3',
    created_at: '2026-11-20T10:00:00Z',
    notes: 'Updated notes',
    photo_url: null,
  }, { preservePurok: true });

  assert.equal(updated.id, 'existing');
  assert.equal(updated.created_at, existing.created_at);
  assert.equal(updated.purok, 'Purok 2');
  assert.equal(updated.notes, 'Updated notes');
  assert.equal(updated.photo_url, 'data:image/jpeg;base64,photo');
});

test('drops synced Excel imports when an equivalent BHW record already exists', () => {
  const existing = {
    id: 'bhw-record',
    household_head: 'Maria Santos',
    visit_date: '2026-12-20',
    purok: 'Purok 2',
  };
  const duplicateImport = {
    ...existing,
    id: 'excel-record',
    import_source: 'excel',
    synced: true,
  };
  const newImport = {
    ...duplicateImport,
    id: 'new-excel-record',
    visit_date: '2026-12-21',
  };

  assert.deepEqual(
    removeImportedExcelDuplicates('residents', [existing, duplicateImport, newImport]),
    [existing, newImport]
  );
});
