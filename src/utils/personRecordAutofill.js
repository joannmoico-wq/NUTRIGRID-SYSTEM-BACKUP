const NAME_FIELDS = [
  'household_head',
  'head',
  'full_name',
  'fullName',
  'person_name',
  'personName',
  'name',
  'mother_name',
  'motherName',
  'child_name',
  'childName',
  'name_of_child',
  'nameOfChild',
];

const COMMON_FIELDS = [
  'purok',
  'photo_url',
  'contact_number',
  'birthday',
  'civil_status',
  'philhealth_member',
  'four_ps_beneficiary',
  'spouse_name',
  'first_name',
  'middle_name',
  'last_name',
];

const SHARED_PERSON_FIELDS = new Set([
  ...COMMON_FIELDS,
  'date_of_registration',
  'family_serial_number',
  'weight',
  'height',
  'bmi',
  'muac',
  'iron_folic_acid',
  'mother_name',
  'mother_birthday',
  'mother_age',
  'child_name',
  'sex',
  'dob',
  'birth_weight',
]);

const CATEGORY_FIELDS = {
  residents: ['household_head', 'total_members', 'visit_date', 'notes'],
  environmental: [
    'household_head',
    'total_hh',
    'total_families',
    'male_count',
    'female_count',
    'total_population',
    'hh_with_occupation',
    'electricity_owned',
    'electricity_connected',
    'has_veg_garden',
    'has_herbal_garden',
    'has_backyard_poultry',
    'has_swine',
    'has_fish_pond',
    'uses_iodized_salt',
    'has_malunggay_tree',
    'child_re',
    'father_re',
    'household_nonsmoker',
    'household_smoker',
    'water_source',
    'toilet_type',
    'toilet_communal',
    'toilet_none',
    'compost_pit',
    'garbage_collect',
    'garbage_others',
    'water_level_i',
    'water_level_ii',
    'water_level_iii',
    'without_potable_water',
    'toilet_sanitary',
    'toilet_not_sanitary',
    'selling_iodized_sari',
    'selling_iodized_grocery',
    'selling_iodized_bakery',
    'selling_iodized_carenderia',
    'selling_iodized_restaurant',
    'selling_iodized_hotel',
    'selling_fortified_grocery',
    'selling_fortified_bakery',
    'selling_fortified_restaurant',
    'selling_fortified_sari',
    'selling_fortified_carenderia',
    'selling_fortified_hotel',
    'establishments_hospital',
    'establishments_hotel',
    'establishments_restaurant',
    'establishments_carenderia',
    'establishments_bakery',
    'establishments_grocery',
    'establishments_sari',
    'visit_date',
    'notes',
  ],
  pregnantwoman: [
    'date_of_registration',
    'family_serial_number',
    'lmp',
    'expected_date_of_delivery',
    'weight',
    'height',
    'bmi',
    'muac',
    'iron_folic_acid',
    'iron_folic_acid_type',
    'notes',
  ],
  lactatingwoman: [
    'date_of_registration',
    'family_serial_number',
    'weight',
    'height',
    'bmi',
    'muac',
    'iron_folic_acid',
    'date_delivered',
    'notes',
  ],
  monthlynatal: [
    'month',
    'mother_name',
    'mother_age',
    'mother_birthday',
    'child_name',
    'sex',
    'dob',
    'birth_weight',
    'dow',
    'weight_kg',
    'height_cm',
    'length_cm',
    'aim',
    'w_a',
    'h_a',
    'w_l_h',
    'iron_status',
    'vitamin_a',
    'vitamin_a_count',
    'fully_immunized',
    'newborn_babies',
    'remarks',
  ],
  infantfeeding: [
    'mother_name',
    'child_name',
    'visit_date',
    'feeding_1_week',
    'feeding_1_month',
    'feeding_2_month',
    'feeding_3_month',
    'feeding_4_month',
    'feeding_5_month',
    'feeding_6_month',
    'feeding_7_month',
    'feeding_8_month',
    'notes',
  ],
};

const FIELD_ALIASES = {
  first_name: ['firstName'],
  middle_name: ['middleName'],
  last_name: ['lastName'],
  household_head: ['head'],
  total_members: ['members'],
  visit_date: ['visitDate', 'lastVisit'],
  photo_url: ['residents_photo', 'environmental_sanitation_photo'],
  contact_number: ['contactNumber'],
  civil_status: ['civilStatus'],
  philhealth_member: ['philhealth'],
  four_ps_beneficiary: ['fourPs'],
  spouse_name: ['spouseName'],
  date_of_registration: ['dateRegistration'],
  family_serial_number: ['familySerial'],
  expected_date_of_delivery: ['expectedDelivery'],
  iron_folic_acid: ['ironFolicAcid'],
  iron_folic_acid_type: ['ironFolicAcidType'],
  date_delivered: ['dateDelivered'],
  mother_name: ['motherName', 'name_of_mother'],
  mother_birthday: ['motherBirthday'],
  mother_age: ['motherAge'],
  child_name: ['childName', 'name_of_child'],
  birth_weight: ['birthWeight'],
  weight_kg: ['weight'],
  height_cm: ['height'],
  length_cm: ['length'],
  iron_status: ['ironStatus'],
  w_a: ['wA'],
  h_a: ['hA'],
  w_l_h: ['wLH'],
  vitamin_a: ['vitaminA'],
  vitamin_a_count: ['vitaminACount'],
  fully_immunized: ['fullyImmunized'],
  newborn_babies: ['newbornBabies'],
  remarks: ['notes'],
  feeding_1_week: ['week1'],
  feeding_1_month: ['month1'],
  feeding_2_month: ['month2'],
  feeding_3_month: ['month3'],
  feeding_4_month: ['month4'],
  feeding_5_month: ['month5'],
  feeding_6_month: ['month6'],
  feeding_7_month: ['month7'],
  feeding_8_month: ['month8'],
};

const unwrapRecord = (entry) => {
  const source = entry?._raw || entry?.data;
  return source && typeof source === 'object'
    ? {
      ...entry,
      ...source,
      ...(!source.category && entry.category ? { category: entry.category } : {}),
    }
    : entry;
};
const normalizePersonName = (name) =>
  String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
const hasValue = (value) =>
  value !== null &&
  value !== undefined &&
  value !== '' &&
  value !== '—' &&
  value !== '-';

function getRecordNames(record) {
  const firstName = record.first_name || record.firstName || '';
  const middleName = record.middle_name || record.middleName || '';
  const lastName = record.last_name || record.lastName || '';
  const structuredName = [firstName, middleName, lastName].filter(Boolean).join(' ');
  return [
    structuredName,
    ...NAME_FIELDS.map((field) => record[field]),
  ].filter(Boolean);
}

function getRecordTimestamp(record) {
  const date = [
    record.updated_at,
    record.last_edited_at,
    record.created_at,
    record.visit_date,
    record.date_of_registration,
    record.dow,
    record.month,
  ].find((value) => value && !Number.isNaN(Date.parse(value)));
  return date ? Date.parse(date) : 0;
}

function isCategoryRecord(record, category) {
  const categoryAliases = {
    infant_feeding: 'infantfeeding',
    lactating_women: 'lactatingwoman',
    pregnant_women: 'pregnantwoman',
    monthly_natality: 'monthlynatal',
  };
  if (record.category) {
    return (categoryAliases[record.category] || record.category) === category;
  }
  if (category === 'residents') {
    return Boolean(
      (record.household_head || record.head) &&
      (record.total_members != null || record.members != null)
    );
  }
  if (category === 'infantfeeding') {
    return ['feeding_1_week', 'feeding_1_month', 'week1', 'month1']
      .some((key) => Object.prototype.hasOwnProperty.call(record, key));
  }
  if (category === 'pregnantwoman') {
    return Boolean(
      record.lmp ||
      record.expected_date_of_delivery ||
      record.expectedDelivery ||
      record.iron_folic_acid_type
    );
  }
  if (category === 'lactatingwoman') {
    return Boolean(record.date_delivered || record.dateDelivered);
  }
  if (category === 'monthlynatal') {
    return Boolean(
      record.dob ||
      record.birth_weight ||
      record.birthWeight ||
      record.weight_kg ||
      record.month ||
      record.mother_birthday
    );
  }
  if (category === 'environmental') {
    return record.total_hh != null || record.totalHH != null;
  }
  return false;
}

function getAliasedFieldValue(record, field) {
  if (hasValue(record[field])) return record[field];
  return (FIELD_ALIASES[field] || [])
    .map((alias) => record[alias])
    .find(hasValue);
}

function getFieldValue(record, field, category, selectedName) {
  if (
    field === 'birthday' &&
    ['pregnantwoman', 'lactatingwoman'].includes(category) &&
    normalizePersonName(record.mother_name) === normalizePersonName(selectedName)
  ) {
    return record.birthday || getAliasedFieldValue(record, 'mother_birthday');
  }
  if (
    field === 'mother_birthday' &&
    category === 'monthlynatal' &&
    !isCategoryRecord(record, 'monthlynatal')
  ) {
    return getAliasedFieldValue(record, 'mother_birthday') || record.birthday;
  }
  return getAliasedFieldValue(record, field);
}

function getPhotoUrl(record) {
  return record.photo_url ||
    record.residents_photo ||
    record.pregnant_woman_photo ||
    record.lactating_woman_photo ||
    record.environmental_sanitation_photo ||
    null;
}

export function getHouseholdHeadOptions(records = [], purok = '') {
  const selectedPurok = normalizePersonName(purok);
  if (!selectedPurok) return [];

  const normalizedRecords = records.map(unwrapRecord).filter(
    (record) => record && typeof record === 'object'
  );
  const optionsByName = new Map();
  normalizedRecords.forEach((record) => {
    const isResident = isCategoryRecord(record, 'residents');
    const name = String(record.household_head || record.head || '').trim();
    if (!isResident || !name || normalizePersonName(record.purok) !== selectedPurok) return;

    const normalizedName = normalizePersonName(name);
    if (!optionsByName.has(normalizedName)) {
      const relatedRecords = normalizedRecords.filter((related) =>
        normalizePersonName(related.purok) === selectedPurok &&
        normalizePersonName(related.household_head || related.head) === normalizedName
      );
      optionsByName.set(normalizedName, {
        name,
        record: { ...record, photo_url: getPhotoUrl(record) },
        records: relatedRecords,
      });
    }
  });
  return [...optionsByName.values()].sort((left, right) =>
    left.name.localeCompare(right.name)
  );
}

export function buildPersonAutofillUpdates({
  records = [],
  selectedName,
  selectedField,
  category,
  currentFormData = {},
  assignedPurok = '',
}) {
  const normalizedName = normalizePersonName(selectedName);
  const matchingRecords = [...new Set(records.map(unwrapRecord))]
    .filter((record) =>
      record &&
      typeof record === 'object' &&
      getRecordNames(record).some((name) => normalizePersonName(name) === normalizedName)
    )
    .sort((left, right) => getRecordTimestamp(right) - getRecordTimestamp(left));
  const sameCategoryRecords = matchingRecords.filter((record) =>
    isCategoryRecord(record, category)
  );
  const prioritizedRecords = [...sameCategoryRecords, ...matchingRecords.filter(
    (record) => !sameCategoryRecords.includes(record)
  )];
  const updates = { [selectedField]: selectedName };

  const fields = [...new Set([...COMMON_FIELDS, ...(CATEGORY_FIELDS[category] || [])])];
  fields.forEach((field) => {
    if (!(field in currentFormData) || (field === 'purok' && assignedPurok)) return;
    const categorySpecific = CATEGORY_FIELDS[category]?.includes(field);
    const candidates = categorySpecific && !SHARED_PERSON_FIELDS.has(field)
      ? sameCategoryRecords
      : prioritizedRecords;
    const source = candidates.find((record) => hasValue(
      field === 'photo_url'
        ? getPhotoUrl(record)
        : getFieldValue(record, field, category, selectedName)
    ));
    const fallbackSource = field === 'mother_birthday' && category === 'monthlynatal'
      ? matchingRecords.find((record) => hasValue(
        getFieldValue(record, field, category, selectedName)
      ))
      : null;
    const selectedSource = source || fallbackSource;
    if (!selectedSource) return;
    const value = field === 'photo_url'
      ? getPhotoUrl(selectedSource)
      : getFieldValue(selectedSource, field, category, selectedName);
    if (hasValue(value)) updates[field] = value;
  });

  if ('photo_url' in currentFormData) {
    updates.photo_url = prioritizedRecords.map(getPhotoUrl).find(hasValue) || null;
  }

  if (['mother_name', 'child_name'].includes(selectedField)) {
    const counterpart = selectedField === 'mother_name' ? 'child_name' : 'mother_name';
    const currentCounterpart = normalizePersonName(currentFormData[counterpart]);
    const pairedRecords = currentCounterpart
      ? prioritizedRecords.filter((record) =>
        normalizePersonName(record[counterpart]) === currentCounterpart
      )
      : prioritizedRecords;
    const recordsToUse = pairedRecords.length ? pairedRecords : prioritizedRecords;
    [selectedField, counterpart].forEach((field) => {
      const source = recordsToUse.find((record) => hasValue(record[field]));
      if (source) updates[field] = source[field];
    });
  }

  return updates;
}