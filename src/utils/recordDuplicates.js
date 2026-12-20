import { normalizeEnvironmentalPurokName, normalizePurokName } from './purok.js';

const IDENTITY_FIELDS_BY_CATEGORY = {
  residents: {
    names: [['household_head', 'head']],
    date: ['visit_date', 'lastVisit'],
  },
  pregnantwoman: {
    names: [['first_name', 'firstName'], ['middle_name', 'middleName'], ['last_name', 'lastName']],
    requiredNameIndexes: [0, 2],
    date: ['date_of_registration', 'dateRegistration'],
  },
  lactatingwoman: {
    names: [['first_name', 'firstName'], ['middle_name', 'middleName'], ['last_name', 'lastName']],
    requiredNameIndexes: [0, 2],
    date: ['date_of_registration', 'dateRegistration'],
  },
  monthlynatal: {
    names: [['mother_name', 'motherName'], ['child_name', 'childName']],
    date: ['dow'],
  },
  infantfeeding: {
    names: [['mother_name', 'motherName'], ['child_name', 'childName']],
    date: ['visit_date', 'visitDate'],
  },
};

const NON_RECORD_FIELDS = new Set([
  'id',
  'category',
  'purok',
  'created_at',
  'updated_at',
  'last_edited_at',
  'created_by_user_id',
  'visited_by',
  'synced',
  'status',
  'sync_status',
  'sync_error',
  'gps_lat',
  'gps_lng',
  'photo_url',
  'residents_photo',
  'environmental_sanitation_photo',
  'import_source',
  'no',
  '_raw',
]);

const FIELD_ALIASES = [
  ['household_head', 'head'],
  ['first_name', 'firstName'],
  ['middle_name', 'middleName'],
  ['last_name', 'lastName'],
  ['date_of_registration', 'dateRegistration'],
  ['mother_name', 'motherName', 'name_of_mother'],
  ['child_name', 'childName', 'name_of_child'],
  ['visit_date', 'visitDate', 'lastVisit'],
];

const RECORD_CATEGORY_LABELS = {
  residents: 'Resident',
  environmental: 'Environmental Sanitation',
  infantfeeding: 'Infant Feeding',
  lactatingwoman: 'Lactating Woman',
  pregnantwoman: 'Pregnant Woman',
  monthlynatal: 'Monthly Natality',
};

function normalizedText(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function readFirstValue(record, fieldNames) {
  for (const fieldName of fieldNames) {
    if (record[fieldName] != null && String(record[fieldName]).trim()) return record[fieldName];
  }
  return '';
}

function normalizedDate(value) {
  const text = String(value ?? '').trim();
  if (!text) return '';

  const isoDate = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoDate) {
    return `${isoDate[1]}-${isoDate[2].padStart(2, '0')}-${isoDate[3].padStart(2, '0')}`;
  }

  const usDate = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (usDate) {
    return `${usDate[3]}-${usDate[1].padStart(2, '0')}-${usDate[2].padStart(2, '0')}`;
  }

  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return normalizedText(text).slice(0, 10);
  return [
    parsed.getFullYear(),
    String(parsed.getMonth() + 1).padStart(2, '0'),
    String(parsed.getDate()).padStart(2, '0'),
  ].join('-');
}

function identityFor(category, record) {
  const identityFields = IDENTITY_FIELDS_BY_CATEGORY[category];
  if (!identityFields) return null;
  const names = identityFields.names.map((fieldNames) =>
    normalizedText(readFirstValue(record, fieldNames))
  );
  const date = normalizedDate(readFirstValue(record, identityFields.date));
  const requiredNames = identityFields.requiredNameIndexes || names.map((_, index) => index);
  if (requiredNames.some((index) => !names[index]) || !date) return null;
  return { names, date };
}

export function getResidentFormNameParts(record) {
  const fullName = String(readFirstValue(record, ['household_head', 'head']) ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  const nameParts = fullName ? fullName.split(' ') : [];
  if (nameParts.length) {
    return {
      firstName: nameParts[0],
      middleName: nameParts.length > 2 ? nameParts.slice(1, -1).join(' ') : '',
      lastName: nameParts.length > 1 ? nameParts[nameParts.length - 1] : '',
    };
  }
  return {
    firstName: String(readFirstValue(record, ['first_name', 'firstName']) || '').trim(),
    middleName: String(record.middle_name ?? record.middleName ?? '').trim(),
    lastName: String(readFirstValue(record, ['last_name', 'lastName']) || '').trim(),
  };
}

function residentFormIdentity(record) {
  const nameParts = getResidentFormNameParts(record);
  const names = [
    normalizedText(nameParts.firstName),
    normalizedText(nameParts.middleName),
    normalizedText(nameParts.lastName),
  ];
  const date = normalizedDate(readFirstValue(record, ['visit_date', 'lastVisit']));
  if (!names[0] || !names[2] || !date) return null;
  return { names, date };
}

export function findResidentFormDuplicate(candidate, records, { ignoreId } = {}) {
  const identity = residentFormIdentity(candidate);
  if (!identity) return null;

  const existingRecords = records.filter((record) =>
    ignoreId == null || String(record.id) !== String(ignoreId)
  );
  const sameNameAndDate = existingRecords.filter((record) => {
    const existingIdentity = residentFormIdentity(record);
    return existingIdentity?.date === identity.date &&
      existingIdentity.names[0] === identity.names[0] &&
      existingIdentity.names[2] === identity.names[2];
  });

  const exactDuplicate = sameNameAndDate.find((record) => {
    const existingIdentity = residentFormIdentity(record);
    return samePurok(record, candidate) &&
      existingIdentity.names[1] === identity.names[1];
  });
  if (exactDuplicate) return { type: 'same-purok', record: exactDuplicate };

  const differentMiddleName = sameNameAndDate.find((record) =>
    samePurok(record, candidate) &&
    residentFormIdentity(record).names[1] !== identity.names[1]
  );
  if (differentMiddleName) {
    return { type: 'different-middle-name', record: differentMiddleName };
  }

  const differentPurok = sameNameAndDate.find((record) =>
    !samePurok(record, candidate) &&
    residentFormIdentity(record).names[1] === identity.names[1]
  );
  return differentPurok
    ? { type: 'different-purok', record: differentPurok }
    : null;
}

export function getResidentMiddleNameDuplicateMessage(record) {
  const { firstName, lastName } = getResidentFormNameParts(record);
  const visitDate = String(readFirstValue(record, ['visit_date', 'lastVisit']) ?? '').trim();
  return `A record with the same name (${firstName} ${lastName}), purok, and visit date (${visitDate}) already exists, but with a different middle name. This is a rare case—are you sure you want to save this as a separate household?`;
}

function normalizedPurok(value) {
  return normalizeEnvironmentalPurokName(value) ||
    normalizePurokName(value) ||
    normalizedText(value);
}

function samePurok(left, right) {
  return normalizedPurok(left?.purok) === normalizedPurok(right?.purok);
}

function normalizedFieldValue(value) {
  if (value == null) return '';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  return normalizedText(value);
}

function sameEnteredInformation(left, right, { sharedFieldsOnly = false } = {}) {
  const fields = new Set(sharedFieldsOnly
    ? Object.keys(left).filter((field) => Object.prototype.hasOwnProperty.call(right, field))
    : [...Object.keys(left), ...Object.keys(right)]);
  fields.delete('purok');
  const aliasedFields = new Set(FIELD_ALIASES.flat());
  const comparableFields = [...fields].filter((field) =>
    !NON_RECORD_FIELDS.has(field) && !aliasedFields.has(field)
  );
  const aliasesMatch = FIELD_ALIASES.every((aliases) => {
    const comparedAliases = sharedFieldsOnly
      ? aliases.filter((field) =>
          Object.prototype.hasOwnProperty.call(left, field) &&
          Object.prototype.hasOwnProperty.call(right, field)
        )
      : aliases;
    if (!comparedAliases.length) return true;
    const leftValue = readFirstValue(left, comparedAliases);
    const rightValue = readFirstValue(right, comparedAliases);
    if (!leftValue && !rightValue) return true;
    return normalizedFieldValue(leftValue) === normalizedFieldValue(rightValue);
  });
  if (!aliasesMatch) return false;
  const hasInformation = comparableFields.length > 0 ||
    FIELD_ALIASES.some((aliases) => aliases.some((field) =>
      sharedFieldsOnly
        ? Object.prototype.hasOwnProperty.call(left, field) &&
          Object.prototype.hasOwnProperty.call(right, field)
        : Object.prototype.hasOwnProperty.call(left, field) ||
          Object.prototype.hasOwnProperty.call(right, field)
    ));
  return hasInformation && comparableFields.every((field) =>
    normalizedFieldValue(left[field]) === normalizedFieldValue(right[field])
  );
}

export function findRecordDuplicate(
  category,
  candidate,
  records,
  { ignoreId, includeEnvironmental = false } = {}
) {
  if (category === 'environmental' && !includeEnvironmental) return null;
  const identity = identityFor(category, candidate);
  const existingRecords = records.filter((record) =>
    ignoreId == null || String(record.id) !== String(ignoreId)
  );

  if (category === 'environmental') {
    const requiredExportFields = [
      'purok',
      'total_hh',
      'total_families',
      'male_count',
      'female_count',
    ];
    if (!requiredExportFields.every((field) =>
      Object.prototype.hasOwnProperty.call(candidate, field)
    )) return null;

    const samePurokRecord = existingRecords.find((record) =>
      samePurok(record, candidate) &&
      sameEnteredInformation(record, candidate, { sharedFieldsOnly: true })
    );
    if (samePurokRecord) return { type: 'same-purok', record: samePurokRecord };
  } else if (identity) {
    const samePurokRecord = existingRecords.find((record) => {
      const existingIdentity = identityFor(category, record);
      return samePurok(record, candidate) &&
        existingIdentity?.date === identity.date &&
        existingIdentity?.names.every((name, index) => name === identity.names[index]);
    });
    if (samePurokRecord) return { type: 'same-purok', record: samePurokRecord };
  }

  const differentPurokRecord = existingRecords.find((record) => {
    if (
      samePurok(record, candidate) ||
      !sameEnteredInformation(record, candidate, {
        sharedFieldsOnly: category === 'environmental',
      })
    ) {
      return false;
    }
    if (category === 'environmental') return true;
    const existingIdentity = identityFor(category, record);
    return Boolean(
      identity &&
      existingIdentity?.date === identity.date &&
      existingIdentity.names.every((name, index) => name === identity.names[index])
    );
  });
  return differentPurokRecord
    ? { type: 'different-purok', record: differentPurokRecord }
    : null;
}

export function removeImportedExcelDuplicates(category, records) {
  const nonImportedRecords = records.filter((record) => record.import_source !== 'excel');
  const importedRecords = records.filter((record) => record.import_source === 'excel');
  const uniqueImportedRecords = importedRecords.filter((record) =>
    !findRecordDuplicate(category, record, nonImportedRecords, {
      includeEnvironmental: category === 'environmental',
    })
  );
  return [...nonImportedRecords, ...uniqueImportedRecords];
}

export function getDuplicateRecordName(category, record) {
  if (category === 'residents') {
    return readFirstValue(record, ['household_head', 'head']) || 'this household';
  }
  if (category === 'pregnantwoman' || category === 'lactatingwoman') {
    return [
      readFirstValue(record, ['first_name', 'firstName']),
      readFirstValue(record, ['middle_name', 'middleName']),
      readFirstValue(record, ['last_name', 'lastName']),
    ].filter(Boolean).join(' ') || 'this person';
  }
  if (category === 'monthlynatal' || category === 'infantfeeding') {
    const mother = readFirstValue(record, ['mother_name', 'motherName']);
    const child = readFirstValue(record, ['child_name', 'childName']);
    return [child, mother ? `(mother: ${mother})` : ''].filter(Boolean).join(' ') || 'this child';
  }
  return 'this record';
}

export function getRecordCategoryLabel(category) {
  return RECORD_CATEGORY_LABELS[category] || 'Record';
}

export function updateDuplicateRecord(
  existingRecord,
  submittedRecord,
  { preservePurok = false, preserveMissingPhotos = true } = {}
) {
  const updatedRecord = {
    ...existingRecord,
    ...submittedRecord,
    id: existingRecord.id,
    created_at: existingRecord.created_at || submittedRecord.created_at,
  };
  if (preservePurok) updatedRecord.purok = existingRecord.purok;
  if (preserveMissingPhotos) {
    for (const photoField of ['photo_url', 'residents_photo', 'environmental_sanitation_photo']) {
      if (!submittedRecord[photoField] && existingRecord[photoField]) {
        updatedRecord[photoField] = existingRecord[photoField];
      }
    }
  }
  return updatedRecord;
}
