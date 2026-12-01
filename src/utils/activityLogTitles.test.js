import test from 'node:test';
import assert from 'node:assert/strict';
import { getResidentPurokTransferTitle } from './activityLogTitles.js';

test('formats a new resident record in a different Purok as a transfer', () => {
  assert.equal(
    getResidentPurokTransferTitle({
      action: 'created',
      category: 'residents',
      field_changes: [
        { field: 'household_head', new_value: 'Joann' },
        { field: 'purok', old_value: 'Purok 1', new_value: 'Purok 2' },
      ],
    }),
    'Resident Joann Transfer Purok 1 to 2'
  );
});

test('does not format other resident activity as a transfer', () => {
  assert.equal(
    getResidentPurokTransferTitle({
      action: 'created',
      category: 'residents',
      field_changes: [{ field: 'purok', old_value: '', new_value: 'Purok 2' }],
    }),
    null
  );
});
