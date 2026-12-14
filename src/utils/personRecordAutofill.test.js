import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPersonAutofillUpdates,
  getHouseholdHeadOptions,
} from './personRecordAutofill.js';

test('Infant Feeding selection merges the newest saved method per visit age', () => {
  const updates = buildPersonAutofillUpdates({
    category: 'infantfeeding',
    selectedField: 'mother_name',
    selectedName: 'Anna Anderson',
    records: [
      {
        category: 'infantfeeding',
        mother_name: 'Anna Anderson',
        child_name: 'Baby Anderson',
        visit_date: '2026-03-01',
        feeding_1_month: 'M',
        created_at: '2026-03-01T10:00:00Z',
      },
      {
        category: 'infantfeeding',
        mother_name: 'Anna Anderson',
        child_name: 'Baby Anderson',
        visit_date: '2026-02-01',
        feeding_1_week: 'E',
        feeding_1_month: 'E',
        feeding_2_month: 'N',
        created_at: '2026-02-01T10:00:00Z',
      },
    ],
    currentFormData: {
      mother_name: '',
      child_name: '',
      visit_date: '',
      feeding_1_week: '',
      feeding_1_month: '',
      feeding_2_month: '',
      notes: '',
      photo_url: null,
      purok: '',
    },
  });

  assert.equal(updates.mother_name, 'Anna Anderson');
  assert.equal(updates.child_name, 'Baby Anderson');
  assert.equal(updates.feeding_1_week, 'E');
  assert.equal(updates.feeding_1_month, 'M');
  assert.equal(updates.feeding_2_month, 'N');
});

test('same-category details take precedence while shared photo and demographic data can fill gaps', () => {
  const updates = buildPersonAutofillUpdates({
    category: 'pregnantwoman',
    selectedField: 'first_name',
    selectedName: 'Anna Anderson',
    records: [
      {
        category: 'lactatingwoman',
        first_name: 'Anna',
        last_name: 'Anderson',
        birthday: '1997-04-03',
        weight: '62',
        photo_url: 'lactating-photo',
        created_at: '2026-06-01T10:00:00Z',
      },
      {
        category: 'pregnantwoman',
        first_name: 'Anna',
        last_name: 'Anderson',
        birthday: '1997-04-03',
        weight: '58',
        notes: 'Pregnancy visit notes',
        photo_url: 'pregnancy-photo',
        created_at: '2026-01-01T10:00:00Z',
      },
    ],
    currentFormData: {
      first_name: '',
      last_name: '',
      birthday: '',
      weight: '',
      notes: '',
      photo_url: null,
      purok: '',
    },
  });

  assert.equal(updates.birthday, '1997-04-03');
  assert.equal(updates.weight, '58');
  assert.equal(updates.notes, 'Pregnancy visit notes');
  assert.equal(updates.photo_url, 'pregnancy-photo');
});

test('formatted admin rows retain nested record values for form autofill', () => {
  const updates = buildPersonAutofillUpdates({
    category: 'pregnantwoman',
    selectedField: 'first_name',
    selectedName: 'Anna Anderson',
    records: [{
      category: 'pregnantwoman',
      firstName: 'Anna',
      lastName: 'Anderson',
      _raw: {
        first_name: 'Anna',
        last_name: 'Anderson',
        birthday: '1997-04-03',
        family_serial_number: 'FSN-123',
        contact_number: '09170000000',
        category: undefined,
      },
    }],
    currentFormData: {
      first_name: '',
      last_name: '',
      birthday: '',
      family_serial_number: '',
      contact_number: '',
      photo_url: null,
    },
  });

  assert.equal(updates.birthday, '1997-04-03');
  assert.equal(updates.family_serial_number, 'FSN-123');
  assert.equal(updates.contact_number, '09170000000');
});

test('Monthly Natality can reuse a saved mother birthday without replacing an assigned Purok', () => {
  const updates = buildPersonAutofillUpdates({
    category: 'monthlynatal',
    selectedField: 'mother_name',
    selectedName: 'Anna Anderson',
    assignedPurok: 'Purok 4',
    records: [{
      category: 'pregnantwoman',
      first_name: 'Anna',
      last_name: 'Anderson',
      birthday: '1997-04-03',
      purok: 'Purok 2',
      photo_url: 'saved-photo',
    }],
    currentFormData: {
      mother_name: '',
      mother_birthday: '',
      mother_age: '',
      purok: '',
      photo_url: null,
    },
  });

  assert.equal(updates.mother_birthday, '1997-04-03');
  assert.equal(updates.photo_url, 'saved-photo');
  assert.equal('purok' in updates, false);
});

test('household head options only include resident records in the selected Purok', () => {
  const options = getHouseholdHeadOptions([
    { category: 'residents', household_head: 'Anna Anderson', purok: 'Purok 1', total_members: 4 },
    { category: 'residents', household_head: 'Maria Santos', purok: 'Purok 2', total_members: 3 },
    { category: 'pregnantwoman', first_name: 'Anna', last_name: 'Anderson', purok: 'Purok 1' },
    {
      category: 'environmental',
      household_head: 'Anna Anderson',
      purok: 'Purok 1',
      total_hh: 4,
      selling_iodized_sari: true,
      selling_iodized_grocery: true,
      child_re: true,
    },
  ], 'purok 1');

  assert.deepEqual(options.map((option) => option.name), ['Anna Anderson']);
  assert.equal(options[0].records.length, 2);

  const updates = buildPersonAutofillUpdates({
    category: 'environmental',
    selectedField: 'household_head',
    selectedName: options[0].name,
    records: options[0].records,
    currentFormData: {
      household_head: '',
      total_hh: '',
      selling_iodized_sari: false,
      selling_iodized_grocery: false,
      child_re: false,
    },
  });

  assert.equal(updates.total_hh, 4);
  assert.equal(updates.selling_iodized_sari, true);
  assert.equal(updates.selling_iodized_grocery, true);
  assert.equal(updates.child_re, true);
});