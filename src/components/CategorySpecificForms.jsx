import React, { useEffect, useRef, useState } from 'react';
import { Camera, MapPin, X } from 'lucide-react';
import {
  calculateAgeInDays,
  calculateAgeInMonths as getCompletedAgeInMonths,
  calculateAgeInYears,
  calculateWhoBmiForAge,
  calculateWhoGrowthStatuses,
} from '../utils/childGrowth';
import { PUROK_FORM_OPTIONS } from '../utils/purok';
import {
  capitalizePersonNameInitials,
  sanitizePersonName,
} from '../utils/personName';
import { attachFormFieldProgression } from '../utils/formFieldProgression';
import { digitsOnly, toPhilippineMobileStorageValue } from '../utils/contactNumber';
import PhilippinePhoneInput from './PhilippinePhoneInput';
import CancelConfirmationButton from './CancelConfirmationButton';
import {
  buildPersonAutofillUpdates,
  getHouseholdHeadOptions,
} from '../utils/personRecordAutofill';
import { getEnvironmentalTotalPopulation } from '../utils/environmentalPopulation';
import { hasUserEnteredFormData } from '../utils/formDataPresence';
import {
  getEnvironmentalHouseholdCountErrors,
  isTotalHouseholdCountInputAllowed,
} from '../utils/environmentalHouseholdCounts';
import {
  getVitaminAForAge,
  getVitaminADisplay,
  getVitaminADose,
  isPostpartumVitaminAEligible,
} from '../utils/vitaminA';
import { getPhilippineDateInputValue } from '../utils/philippineDateTime';

/**
 * CATEGORY-SPECIFIC FORMS FOR NUTRIGRID
 * Each category has its own data collection form
 */

const FormNotes = ({ title, entries }) => (
  <section className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
    <h3 className="mb-2 font-bold">Notes &amp; Abbreviations</h3>
    <p className="mb-1 font-semibold">{title}</p>
    <ul className="list-inside list-disc text-xs">
      {entries.map(([abbreviation, meaning]) => (
        <li key={abbreviation}><strong>{abbreviation}</strong>: {meaning}</li>
      ))}
    </ul>
  </section>
);

const withoutDigits = (value) => value.replace(/\d/g, '');

function isNewbornByWeighingDate(dob, dow) {
  const ageInDays = calculateAgeInDays(dob, dow);
  return ageInDays !== '' && Number(ageInDays) <= 28;
}

function isFullyImmunizedAgeEligible(ageInMonths) {
  const age = Number(ageInMonths);
  return Number.isFinite(age) && age >= 9 && age <= 12;
}

function buildPersonNameSuggestions(records = [], { allowPeriod = false } = {}) {
  const suggestions = [];
  const indexesByName = new Map();
  const addSuggestion = (value, record, parts = null) => {
    const name = sanitizePersonName(String(value || ''), { allowPeriod }).trim().replace(/\s+/g, ' ');
    const normalizedName = name.toLocaleLowerCase();
    if (name.length < 2) return;
    const existingIndex = indexesByName.get(normalizedName);
    if (existingIndex !== undefined) {
      const existing = suggestions[existingIndex];
      const relatedRecords = existing.records || [existing.record];
      const records = relatedRecords.includes(record)
        ? relatedRecords
        : [...relatedRecords, record];
      if (parts && !existing.hasStructuredName) {
        suggestions[existingIndex] = {
          ...existing,
          record,
          records,
          hasStructuredName: true,
          firstName: parts.firstName || '',
          middleName: parts.middleName || '',
          lastName: parts.lastName || '',
        };
      } else if (records !== relatedRecords) {
        suggestions[existingIndex] = { ...existing, records };
      }
      return;
    }
    indexesByName.set(normalizedName, suggestions.length);
    suggestions.push({
      name,
      record,
      records: [record],
      hasStructuredName: Boolean(parts),
      firstName: parts?.firstName || '',
      middleName: parts?.middleName || '',
      lastName: parts?.lastName || '',
      detail: [
        record.purok,
        record.total_members ? `${record.total_members} members` : '',
      ].filter(Boolean).join(' · '),
    });
  };

  records.forEach((record) => {
    const source = record?._raw || record?.data || record;
    if (!source || typeof source !== 'object') return;
    const autofillSource = source === record
      ? source
      : {
        ...record,
        ...source,
        ...(!source.category && record.category ? { category: record.category } : {}),
      };
    const firstName = String(source.first_name || record.firstName || '').trim();
    const middleName = String(source.middle_name || record.middleName || '').trim();
    const lastName = String(source.last_name || record.lastName || '').trim();
    const structuredName = [firstName, middleName, lastName].filter(Boolean).join(' ');
    if (structuredName) {
      addSuggestion(structuredName, autofillSource, { firstName, middleName, lastName });
    }

    [
      source.household_head,
      record.head,
      source.household_name,
      source.full_name,
      source.person_name,
      source.name,
      source.mother_name || record.motherName,
      source.child_name || record.childName,
      source.name_of_child,
      source.guardian_name || record.guardianName,
      source.spouse_name || record.spouseName,
    ].forEach((name) => addSuggestion(name, autofillSource));
  });

  return suggestions;
}

function splitPersonNameSuggestion(suggestion) {
  if (suggestion.hasStructuredName) {
    return {
      first_name: suggestion.firstName,
      middle_name: suggestion.middleName,
      last_name: suggestion.lastName,
    };
  }

  const parts = suggestion.name.split(/\s+/).filter(Boolean);
  return {
    first_name: parts[0] || '',
    middle_name: parts.length > 2 ? parts.slice(1, -1).join(' ') : '',
    last_name: parts.length > 1 ? parts[parts.length - 1] : '',
  };
}

function NameAutocompleteInput({
  value,
  onChange,
  onSelect,
  suggestions = [],
  className,
  placeholder,
  required = false,
  optional = false,
  autoComplete = 'off',
  minQueryLength = 2,
  disabled = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const query = value.trim().toLocaleLowerCase();
  const matches = query.length >= minQueryLength
    ? suggestions
      .filter((suggestion) => suggestion.name.toLocaleLowerCase().includes(query))
      .sort((left, right) =>
        Number(right.name.toLocaleLowerCase() === query) -
        Number(left.name.toLocaleLowerCase() === query)
      )
      .slice(0, 5)
    : [];
  const showSuggestions = isOpen && matches.length > 0;

  return (
    <div className="relative">
      <input
        type="text"
        required={required}
        data-optional={optional ? 'true' : undefined}
        autoComplete={autoComplete}
        autoCapitalize="words"
        disabled={disabled}
        aria-autocomplete="list"
        aria-expanded={showSuggestions}
        value={value}
        onChange={(event) => {
          onChange(capitalizePersonNameInitials(event.target.value));
          setIsOpen(true);
        }}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        className={className}
        placeholder={placeholder}
      />
      {showSuggestions && (
        <div
          role="listbox"
          aria-label="Saved names"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-56 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-xl"
        >
          {matches.map((suggestion) => (
            <button
              key={suggestion.name}
              type="button"
              role="option"
              aria-label={`Use saved name ${suggestion.name}`}
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => {
                onSelect(suggestion);
                setIsOpen(false);
              }}
              className="block w-full rounded-md px-3 py-2 text-left hover:bg-blue-50 focus:bg-blue-50"
            >
              <span className="block font-medium text-gray-900">{suggestion.name}</span>
              {suggestion.detail ? (
                <span className="block text-xs text-gray-500">{suggestion.detail}</span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const FormValidationStyles = () => {
  const markerRef = useRef(null);

  useEffect(() => {
    const addPlaceholders = () => {
      document.querySelectorAll('.category-record-form input, .category-record-form textarea').forEach((control) => {
        if (control.placeholder || ['checkbox', 'file', 'hidden', 'radio', 'submit', 'button'].includes(control.type)) return;
        const label = control.closest('label')?.textContent?.replace(/\*/g, '').trim();
        const fieldName = label || control.getAttribute('aria-label') || 'value';
        control.placeholder = control.type === 'date'
          ? `Select ${fieldName.toLowerCase()}`
          : `Enter ${fieldName.toLowerCase()}`;
      });
    };

    addPlaceholders();
    const observer = new MutationObserver(addPlaceholders);
    observer.observe(document.body, { childList: true, subtree: true });

    const form = markerRef.current?.closest('form');
    const detachFormProgression = form ? attachFormFieldProgression(form) : null;
    return () => {
      observer.disconnect();
      detachFormProgression?.();
    };
  }, []);

  return (
    <>
    <style>{`
      .category-record-form.show-validation-errors :is(input, select, textarea):invalid {
        border-color: #dc2626 !important;
        background-color: #fef2f2 !important;
      }
      .category-record-form.show-validation-errors input:is([type="checkbox"], [type="radio"]):invalid {
        outline: 2px solid #dc2626;
        outline-offset: 2px;
      }
      .category-record-form :is(input, select, textarea)[data-entry-complete="true"]:valid {
        border-color: #86efac !important;
        background-color: #f0fdf4 !important;
      }
      .category-record-form.show-validation-errors [data-required-checkbox-group]:has(input:invalid) {
        border-color: #dc2626 !important;
        box-shadow: 0 0 0 1px #dc2626;
      }
    `}</style>
    <span ref={markerRef} hidden />
    </>
  );
};

const PurokField = ({ value, onChange, assignedPurok, className }) => (
  <div>
    <label className="block text-sm font-semibold text-gray-700 mb-2">Purok *</label>
    {assignedPurok ? (
      <input
        type="text"
        required
        readOnly
        aria-readonly="true"
        value={assignedPurok}
        placeholder={assignedPurok}
        className={`${className} cursor-not-allowed bg-gray-50`}
      />
    ) : (
      <select required value={value} onChange={(event) => onChange(event.target.value)} className={className}>
        <option value="">Select Purok</option>
        {PUROK_FORM_OPTIONS.map((purok) => <option key={purok} value={purok}>{purok}</option>)}
      </select>
    )}
  </div>
);

const setExclusiveChoice = (formData, keys, selectedKey, additionalValues = {}) => ({
  ...formData,
  ...keys.reduce((choices, key) => ({ ...choices, [key]: key === selectedKey }), {}),
  ...additionalValues,
});

function getIncompleteFormControls(form) {
  const controls = Array.from(form.elements);
  const incompleteControls = controls.filter((control) => {
    if (
      control.disabled ||
      control.readOnly ||
      control.dataset.optional === 'true' ||
      ['button', 'checkbox', 'file', 'hidden', 'radio', 'reset', 'submit'].includes(control.type)
    ) {
      return false;
    }

    return !String(control.value ?? '').trim();
  });

  const checkboxGroups = new Map();
  controls.forEach((control) => {
    const group = control.dataset.requiredCheckboxGroup;
    if (!group || control.disabled) return;
    const groupControls = checkboxGroups.get(group) || [];
    groupControls.push(control);
    checkboxGroups.set(group, groupControls);
  });

  checkboxGroups.forEach((groupControls) => {
    if (!groupControls.some((control) => control.checked)) {
      incompleteControls.push(...groupControls);
    }
  });

  return incompleteControls;
}

function highlightIncompleteFormControls(form) {
  const incompleteControls = new Set(getIncompleteFormControls(form));
  Array.from(form.elements).forEach((control) => {
    if (typeof control.setCustomValidity === 'function') {
      control.setCustomValidity(
        incompleteControls.has(control) ? 'Complete this field before saving.' : ''
      );
    }
  });
  form.classList.add('show-validation-errors');
}

function validateCompleteForm(event) {
  const form = event.currentTarget;
  const incompleteControls = getIncompleteFormControls(form);
  if (incompleteControls.length > 0) {
    highlightIncompleteFormControls(form);
    incompleteControls[0].focus();
    incompleteControls[0].reportValidity();
    return false;
  }

  const controls = Array.from(form.elements);
  controls.forEach((control) => {
    if (typeof control.setCustomValidity === 'function') control.setCustomValidity('');
  });
  const invalidControl = controls.find((control) =>
    control.willValidate && !control.validity.valid
  );
  if (invalidControl) {
    form.classList.add('show-validation-errors');
    invalidControl.focus();
    invalidControl.reportValidity();
    return false;
  }

  form.classList.remove('show-validation-errors');
  return true;
}

function updateVisibleFormValidation(form) {
  if (!form.classList.contains('show-validation-errors')) return;
  highlightIncompleteFormControls(form);
}

const ResidentNotes = () => (
  <FormNotes title="Residents" entries={[['HH', 'Household']]} />
);

const EnvironmentalNotes = () => (
  <FormNotes
    title="Environmental Sanitation"
    entries={[
      ['HH', 'Household'],
      ['POP.', 'Population'],
      ['WS', 'Water-Sealed toilet'],
      ['OP', 'Open Pit toilet'],
      ['VEG.', 'Vegetable'],
      ['LS', 'Livestock'],
      ['MAL.', 'Fruit Bearing Trees / Mahogany / Malapapaya'],
      ['CH.', 'Children or Child'],
      ['RE.', 'Rel. / Relation (Relasyon sa kapamilya o Head of the Family)'],
    ]}
  />
);

const WomenNotes = () => (
  <FormNotes
    title="Pregnant / Lactating Women"
    entries={[
      ['WT', 'Weight'],
      ['HT', 'Height'],
      ['BMI', 'Body Mass Index'],
      ['MUAC', 'Mid-Upper Arm Circumference'],
    ]}
  />
);

const NatalityNotes = () => (
  <FormNotes
    title="Monthly Natality"
    entries={[
      ['AIM', 'Age in Months'],
      ['W/A', 'Weight for Age'],
      ['H/A', 'Height for Age'],
      ['W/L/H', 'Weight for Length/Height'],
      ['Vitamin A Dosage Equivalents', '100,000 IU = 30,000 mcg (micrograms) = 30 mg (milligrams); 200,000 IU = 60,000 mcg (micrograms) = 60 mg (milligrams)'],
      ['Conversion Formula', '1 IU of Vitamin A = 0.3 mcg Retinol (0.0003 mg)'],
    ]}
  />
);

const InfantFeedingNotes = () => (
  <FormNotes
    title="Infant Feeding"
    entries={[
      ['E', 'Exclusive breastfeeding'],
      ['M', 'Mixed feeding'],
      ['N', 'Not breastfeeding'],
      ['N/A', 'Not yet applicable'],
    ]}
  />
);

export function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);

    image.onload = () => {
      try {
        const maxDimension = 640;
        const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Photo processing is not supported on this device.');
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.48));
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('The selected photo could not be opened.'));
    };
    image.src = objectUrl;
  });
}

const OptionalPhotoField = ({ value, onChange, color }) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');
  const inputRef = React.useRef(null);
  const colors = {
    pink: 'border-pink-300 text-pink-700 hover:bg-pink-50',
    red: 'border-red-300 text-red-700 hover:bg-red-50',
    purple: 'border-purple-300 text-purple-700 hover:bg-purple-50',
    amber: 'border-amber-300 text-amber-700 hover:bg-amber-50',
  };
  const colorClass = colors[color] || colors.pink;

  const handlePhotoChange = async (event) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = '';
    setError('');
    setIsProcessing(true);
    try {
      if (file.size > 20 * 1024 * 1024) {
        throw new Error('Choose a photo smaller than 20 MB.');
      }
      onChange(await compressPhoto(file));
    } catch (photoError) {
      console.error('Could not process documentation photo:', photoError);
      setError(photoError.message || 'Could not process this photo.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div>
      <label className="mb-1 block text-sm font-semibold text-gray-700">Photo</label>
      <p className="mb-2 text-xs text-gray-500">Optional only; for documentation purposes.</p>
      {value && (
        <div className="relative mb-3 overflow-hidden rounded-lg">
          <img src={value} alt="Documentation preview" className="h-40 w-full rounded-lg border object-cover" />
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Remove documentation photo"
            className="absolute right-2 top-2 rounded-full bg-red-600 p-2 text-white"
          >
            <X size={16} />
          </button>
        </div>

      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handlePhotoChange}
        className="hidden"
        aria-label="Choose optional documentation photo"
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={isProcessing}
        className={`flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-3 disabled:opacity-50 ${colorClass}`}
      >
        <Camera size={20} />
        <span>{isProcessing ? 'Preparing photo…' : value ? 'Retake Photo' : 'Capture Photo'}</span>
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
};

// Environmental Sanitation Form
export const EnvironmentalSanitationForm = ({
  onSubmit,
  onCancel,
  currentLocation,
  userName,
  initialData = null,
  showPhotoCapture = true,
  assignedPurok,
  personNameRecords = [],
  enablePersonNameAutofill = true,
}) => {
  const [formData, setFormData] = useState({
    purok: '',
    household_head: '',
    total_hh: '',
    total_families: '',
    male_count: '',
    female_count: '',
    total_population: '',
    hh_with_occupation: '',
    electricity_owned: false,
    electricity_connected: false,
    has_veg_garden: false,
    has_herbal_garden: false,
    has_backyard_poultry: false,
    has_swine: false,
    has_fish_pond: false,
    uses_iodized_salt: false,
    has_malunggay_tree: false,
    child_re: false,
    father_re: false,
    household_nonsmoker: false,
    household_smoker: false,
    water_source: '',
    toilet_type: '',
    toilet_communal: false,
    toilet_none: false,
    compost_pit: false,
    garbage_collect: false,
    garbage_others: false,
    water_level_i: false,
    water_level_ii: false,
    water_level_iii: false,
    without_potable_water: false,
    toilet_sanitary: false,
    toilet_not_sanitary: false,
    selling_iodized_sari: false,
    selling_iodized_grocery: false,
    selling_iodized_bakery: false,
    selling_iodized_carenderia: false,
    selling_iodized_restaurant: false,
    selling_iodized_hotel: false,
    selling_fortified_grocery: false,
    selling_fortified_bakery: false,
    selling_fortified_restaurant: false,
    selling_fortified_sari: false,
    selling_fortified_carenderia: false,
    selling_fortified_hotel: false,
    establishments_hospital: false,
    establishments_hotel: false,
    establishments_restaurant: false,
    establishments_carenderia: false,
    establishments_bakery: false,
    establishments_grocery: false,
    establishments_sari: false,
    visit_date: new Date().toISOString().split('T')[0],
    visited_by: userName,
    notes: '',
    photo_url: null,
  });
  const hasFormData = hasUserEnteredFormData(formData, {
    existingRecord: Boolean(initialData),
    ignoredFields: ['total_population', 'visited_by'],
    defaultValues: { visit_date: new Date().toISOString().split('T')[0] },
  });
  const totalPopulation = getEnvironmentalTotalPopulation(
    formData.male_count,
    formData.female_count
  );

  const [photoPreview, setPhotoPreview] = useState(initialData?.photo_url || null);
  const [photoError, setPhotoError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const autofilledHouseholdHead = useRef('');
  const householdHeadAutofillBaseline = useRef(null);
  const householdHeadAutofillPhotoBaseline = useRef(null);
  const householdHeadOptions = React.useMemo(
    () => enablePersonNameAutofill
      ? getHouseholdHeadOptions(personNameRecords, assignedPurok || formData.purok)
      : [],
    [enablePersonNameAutofill, personNameRecords, assignedPurok, formData.purok]
  );

  const resetHouseholdHeadAutofill = (householdHead, purok) => {
    const baseline = householdHeadAutofillBaseline.current;
    setFormData((previous) => ({
      ...(baseline || previous),
      household_head: householdHead,
      ...(purok !== undefined ? { purok } : {}),
    }));
    if (baseline) {
      setPhotoPreview(householdHeadAutofillPhotoBaseline.current || null);
    }
    autofilledHouseholdHead.current = '';
    householdHeadAutofillBaseline.current = null;
    householdHeadAutofillPhotoBaseline.current = null;
  };

  const handleHouseholdHeadChange = (value) => {
    const householdHead = sanitizePersonName(value);
    const normalizeName = (name) =>
      String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

    if (
      autofilledHouseholdHead.current &&
      normalizeName(householdHead) !== normalizeName(autofilledHouseholdHead.current)
    ) {
      resetHouseholdHeadAutofill(householdHead);
      return;
    }

    setFormData((previous) => ({ ...previous, household_head: householdHead }));
  };

  React.useEffect(() => {
    if (initialData) {
      setFormData((prev) => {
        const restoredData = { ...prev, ...initialData };
        [
          ['water_level_i', 'water_level_ii', 'water_level_iii', 'without_potable_water'],
          ['electricity_owned', 'electricity_connected'],
          ['toilet_sanitary', 'toilet_not_sanitary', 'toilet_communal', 'toilet_none'],
          ['compost_pit', 'garbage_collect', 'garbage_others'],
        ].forEach((group) => {
          const selectedKey = group.find((key) => restoredData[key]);
          group.forEach((key) => {
            restoredData[key] = key === selectedKey;
          });
        });
        return restoredData;
      });
      setPhotoPreview(initialData.photo_url || null);
    }
  }, [initialData]);

  const handlePhotoCapture = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (file) {
        try {
          if (file.size > 20 * 1024 * 1024) throw new Error('Choose a photo smaller than 20 MB.');
          const photo = await compressPhoto(file);
          setPhotoPreview(photo);
          setFormData((prev) => ({ ...prev, photo_url: photo }));
          setPhotoError('');
        } catch (error) {
          console.error('Could not process environmental photo:', error);
          setPhotoError(error.message || 'Could not process this photo.');
        }
      }
    };
    input.click();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const householdCountErrors = getEnvironmentalHouseholdCountErrors(formData);
    const householdCountFields = ['total_hh', 'total_families', 'hh_with_occupation'];
    householdCountFields.forEach((name) => {
      form.elements.namedItem(name)?.setCustomValidity(householdCountErrors[name] || '');
    });
    const firstInvalidCount = householdCountFields.find((name) => householdCountErrors[name]);
    if (firstInvalidCount) {
      const field = form.elements.namedItem(firstInvalidCount);
      field?.focus();
      field?.reportValidity();
      return;
    }
    if (!validateCompleteForm(e)) return;
    setIsSubmitting(true);
    
    const visitData = {
      ...formData,
      household_smoker: Boolean(formData.household_smoker),
      household_nonsmoker: Boolean(formData.household_nonsmoker),
      child_re: Boolean(formData.child_re),
      father_re: Boolean(formData.father_re),
      total_population: totalPopulation,
      purok: assignedPurok || formData.purok,
      category: 'environmental',
      id: initialData?.id || Date.now(),
      synced: initialData?.synced ?? false,
      created_at: initialData?.created_at || new Date().toISOString(),
      status: initialData?.status || 'pending',
      gps_lat: currentLocation?.lat || initialData?.gps_lat || '',
      gps_lng: currentLocation?.lng || initialData?.gps_lng || ''
    };

    onSubmit(visitData);
    setIsSubmitting(false);
  };

  return (
    <form
      onSubmit={handleSubmit}
      onInvalidCapture={(event) => highlightIncompleteFormControls(event.currentTarget)}
      onChangeCapture={(event) => {
        event.target.setCustomValidity('');
        if (['total_hh', 'total_families', 'hh_with_occupation'].includes(event.target.name)) {
          ['total_hh', 'total_families', 'hh_with_occupation'].forEach((name) => {
            event.currentTarget.elements.namedItem(name)?.setCustomValidity('');
          });
        }
        updateVisibleFormValidation(event.currentTarget);
      }}
      className="category-record-form space-y-4"
    >
      <FormValidationStyles />
      <p className="text-xs text-gray-500">Fill in every text, number, date, and selection field before saving. Photos are optional.</p>
      <div className={`grid gap-4 ${enablePersonNameAutofill ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <PurokField
          value={formData.purok}
          onChange={(value) => resetHouseholdHeadAutofill('', value)}
          assignedPurok={assignedPurok}
          className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500"
        />
        {enablePersonNameAutofill ? (
          <label className="block text-sm font-semibold text-gray-700">
            Household Head *
            <NameAutocompleteInput
              value={formData.household_head}
              onChange={handleHouseholdHeadChange}
              onSelect={(selected) => {
                if (!autofilledHouseholdHead.current) {
                  householdHeadAutofillBaseline.current = { ...formData };
                  householdHeadAutofillPhotoBaseline.current = photoPreview;
                }
                autofilledHouseholdHead.current = selected.name;
                const updates = buildPersonAutofillUpdates({
                  records: selected.records || [selected.record].filter(Boolean),
                  selectedName: selected.name,
                  selectedField: 'household_head',
                  category: 'environmental',
                  currentFormData: formData,
                  assignedPurok,
                });
                const photo = selected.record?.photo_url || updates.photo_url || null;
                setFormData((previous) => ({
                  ...previous,
                  ...updates,
                  household_head: selected.name,
                }));
                setPhotoPreview(photo);
              }}
              suggestions={householdHeadOptions}
              required
              autoComplete="name"
              minQueryLength={1}
              disabled={!(assignedPurok || formData.purok)}
              className="mt-2 w-full rounded-lg border-2 border-blue-300 px-4 py-2 focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
              placeholder={
                assignedPurok || formData.purok
                  ? householdHeadOptions.length
                    ? 'Type household head name'
                    : 'No saved heads; enter name'
                  : 'Select Purok first'
              }
            />
          </label>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Total HH *</label>
          <input
            type="number"
            required
            min="1"
            max="5"
            step="1"
            name="total_hh"
            value={formData.total_hh}
            onChange={(e) => {
              const { value } = e.target;
              if (isTotalHouseholdCountInputAllowed(value)) {
                setFormData((previous) => ({ ...previous, total_hh: value }));
              }
            }}
            className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            placeholder="e.g., 1"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Total Families *</label>
          <input
            type="number"
            required
            min={Math.max(1, Number(formData.total_hh) || 1)}
            max="10"
            step="1"
            name="total_families"
            value={formData.total_families}
            onChange={(e) => {
              const { value } = e.target;
              if (value === '' || (/^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 10)) {
                setFormData((previous) => ({ ...previous, total_families: value }));
              }
            }}
            className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            placeholder="e.g., 2"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        {[
          ['male_count', 'Male'],
          ['female_count', 'Female'],
          ['total_population', 'Total Population'],
          ['hh_with_occupation', 'HH with Occupation'],
        ].map(([key, label]) => (
          <label key={key} className="block text-sm font-semibold text-gray-700">
            {label}
            <input
              type="number"
              min="0"
              step="1"
              name={key}
              value={key === 'total_population' ? totalPopulation : formData[key]}
              readOnly={key === 'total_population'}
              onChange={key === 'total_population'
                ? undefined
                : (e) => setFormData((previous) => ({
                  ...previous,
                  [key]: e.target.value,
                }))}
              className={`mt-2 w-full rounded-lg border-2 border-blue-300 px-4 py-2 focus:ring-2 focus:ring-blue-500 ${
                key === 'total_population' ? 'cursor-not-allowed bg-gray-100' : ''
              }`}
              placeholder="e.g., 1"
            />
          </label>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div data-required-checkbox-group="water-source" className="rounded-lg border-2 border-cyan-200 bg-cyan-50 p-4">
          <h3 className="mb-3 font-semibold text-cyan-900">Water Source</h3>
          <div className="space-y-2">
            {[
              ['water_level_i', 'Level I'],
              ['water_level_ii', 'Level II'],
              ['water_level_iii', 'Level III'],
              ['without_potable_water', 'Without potable water source'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="radio"
                  name="water-source"
                  data-required-checkbox-group="water-source"
                  checked={formData[key]}
                  onChange={() => setFormData(setExclusiveChoice(formData, [
                    'water_level_i',
                    'water_level_ii',
                    'water_level_iii',
                    'without_potable_water',
                  ], key, { water_source: label }))}
                  className="h-5 w-5 rounded text-cyan-600"
                />
                {label}
              </label>
            ))}
          </div>
        </div>
        <div data-required-checkbox-group="electricity" className="rounded-lg border-2 border-yellow-200 bg-yellow-50 p-4">
          <h3 className="mb-3 font-semibold text-yellow-900">Electricity</h3>
          <div className="space-y-2">
            {[
              ['electricity_owned', 'Electricity owned'],
              ['electricity_connected', 'Electricity connected'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="radio"
                  name="electricity"
                  data-required-checkbox-group="electricity"
                  checked={formData[key]}
                  onChange={() => setFormData(setExclusiveChoice(formData, [
                    'electricity_owned',
                    'electricity_connected',
                  ], key))}
                  className="h-5 w-5 rounded text-yellow-600"
                />
                {label}
              </label>
            ))}
          </div>
        </div>
        <div data-required-checkbox-group="toilet-type" className="rounded-lg border-2 border-purple-200 bg-purple-50 p-4">
          <h3 className="mb-3 font-semibold text-purple-900">Toilet Type</h3>
          <div className="space-y-2">
            {[
              ['toilet_sanitary', 'WS'],
              ['toilet_not_sanitary', 'OP'],
              ['toilet_communal', 'Communal'],
              ['toilet_none', 'No Sanitary toilet'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="radio"
                  name="toilet-type"
                  data-required-checkbox-group="toilet-type"
                  checked={formData[key]}
                  onChange={() => setFormData(setExclusiveChoice(formData, [
                    'toilet_sanitary',
                    'toilet_not_sanitary',
                    'toilet_communal',
                    'toilet_none',
                  ], key))}
                  className="h-5 w-5 rounded text-purple-600"
                />
                {label}
              </label>
            ))}
          </div>
        </div>
      </div>

      <div data-required-checkbox-group="food-production" className="rounded-lg border-2 border-green-200 bg-green-50 p-4">
        <h3 className="mb-3 font-semibold text-green-900">Food Production</h3>
        <div className="grid grid-cols-2 gap-2">
          {[
            ['has_veg_garden', 'Vegetable garden'],
            ['has_herbal_garden', 'Herbal garden'],
            ['has_backyard_poultry', 'Backyard poultry / livestock'],
            ['has_swine', 'Swine'],
            ['has_fish_pond', 'Fish pond'],
            ['uses_iodized_salt', 'Uses iodized salt'],
            ['has_malunggay_tree', 'With malunggay tree'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                data-required-checkbox-group="food-production"
                checked={formData[key]}
                onChange={(e) => setFormData({ ...formData, [key]: e.target.checked })}
                className="h-5 w-5 rounded text-green-600"
              />
              {label}
            </label>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-lg border-2 border-slate-200 bg-slate-50 p-4">
          <h3 className="mb-3 font-semibold text-slate-900">Household Smoking</h3>
          <div className="space-y-2">
            {[
              ['household_smoker', 'HH W/ SMOKER'],
              ['household_nonsmoker', 'HH W/ NON-SMOKER'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={Boolean(formData[key])}
                  onChange={(event) => setFormData((previous) => ({
                    ...previous,
                    [key]: event.target.checked,
                  }))}
                  aria-label={label}
                  className="h-5 w-5 shrink-0 rounded accent-slate-600"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </section>
        <section className="rounded-lg border-2 border-indigo-200 bg-indigo-50 p-4">
          <h3 className="mb-3 font-semibold text-indigo-900">CH. NL / FATHER</h3>
          <div className="space-y-2">
            {[
              ['child_re', 'CH. NL'],
              ['father_re', 'FATHER'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={Boolean(formData[key])}
                  onChange={(event) => setFormData((previous) => ({
                    ...previous,
                    [key]: event.target.checked,
                  }))}
                  aria-label={label}
                  className="h-5 w-5 shrink-0 rounded accent-indigo-600"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </section>
      </div>

      {/* Garbage Disposal Section */}
      <div data-required-checkbox-group="garbage-disposal" className="bg-blue-50 p-4 rounded-lg border-2 border-blue-200">
        <h3 className="font-semibold text-blue-900 mb-3">🗑️ Garbage Disposal</h3>
        <div className="space-y-2">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="garbage-disposal"
              data-required-checkbox-group="garbage-disposal"
              checked={formData.compost_pit}
              onChange={() => setFormData(setExclusiveChoice(formData, [
                'compost_pit',
                'garbage_collect',
                'garbage_others',
              ], 'compost_pit'))}
              className="w-5 h-5 text-blue-600 rounded"
            />
            <span className="text-gray-700">Compost Pit</span>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="garbage-disposal"
              data-required-checkbox-group="garbage-disposal"
              checked={formData.garbage_collect}
              onChange={() => setFormData(setExclusiveChoice(formData, [
                'compost_pit',
                'garbage_collect',
                'garbage_others',
              ], 'garbage_collect'))}
              className="w-5 h-5 text-blue-600 rounded"
            />
            <span className="text-gray-700">Collect by Barangay</span>
          </label>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="radio"
              name="garbage-disposal"
              data-required-checkbox-group="garbage-disposal"
              checked={formData.garbage_others}
              onChange={() => setFormData(setExclusiveChoice(formData, [
                'compost_pit',
                'garbage_collect',
                'garbage_others',
              ], 'garbage_others'))}
              className="w-5 h-5 text-blue-600 rounded"
            />
            <span className="text-gray-700">Burned</span>
          </label>
        </div>
      </div>

      {/* Selling Iodized Salt Section */}
      <div data-required-checkbox-group="iodized-salt-selling" className="bg-yellow-50 p-4 rounded-lg border-2 border-yellow-200">
        <h3 className="font-semibold text-yellow-900 mb-3">🧂 Selling Iodized Salt</h3>
        <div className="space-y-2">
          {[
            ['selling_iodized_sari', 'Sari-Sari Store'],
            ['selling_iodized_grocery', 'Grocery Stores'],
            ['selling_iodized_bakery', 'Bakery'],
            ['selling_iodized_carenderia', 'Carenderia'],
            ['selling_iodized_restaurant', 'Restaurant'],
            ['selling_iodized_hotel', 'Hotel'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                data-required-checkbox-group="iodized-salt-selling"
                checked={formData[key]}
                onChange={(event) => setFormData((previous) => ({
                  ...previous,
                  [key]: event.target.checked,
                }))}
                className="w-5 h-5 rounded text-yellow-600"
              />
              <span className="text-gray-700">{label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Selling Fortified Foods Section */}
      <div data-required-checkbox-group="fortified-foods-selling" className="bg-orange-50 p-4 rounded-lg border-2 border-orange-200">
        <h3 className="font-semibold text-orange-900 mb-3">🍞 Selling Fortified Foods</h3>
        <div className="space-y-2">
          {[
            ['selling_fortified_grocery', 'Grocery Stores'],
            ['selling_fortified_bakery', 'Bakery'],
            ['selling_fortified_restaurant', 'Restaurant'],
            ['selling_fortified_sari', 'Sari-Sari Store'],
            ['selling_fortified_carenderia', 'Carenderia'],
            ['selling_fortified_hotel', 'Hotel'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                data-required-checkbox-group="fortified-foods-selling"
                checked={formData[key]}
                onChange={(event) => setFormData((previous) => ({
                  ...previous,
                  [key]: event.target.checked,
                }))}
                className="w-5 h-5 rounded text-orange-600"
              />
              <span className="text-gray-700">{label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Establishments Using Iodized Salt Section */}
      <div data-required-checkbox-group="iodized-salt-establishments" className="bg-pink-50 p-4 rounded-lg border-2 border-pink-200">
        <h3 className="font-semibold text-pink-900 mb-3">🏢 Establishments Using Iodized Salt</h3>
        <div className="space-y-2">
          {[
            ['establishments_hotel', 'Hotel'],
            ['establishments_restaurant', 'Restaurant'],
            ['establishments_carenderia', 'Carenderia'],
            ['establishments_bakery', 'Bakery'],
            ['establishments_grocery', 'Grocery Store'],
            ['establishments_sari', 'Sari-Sari Store'],
          ].map(([key, label]) => (
            <label key={key} className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                data-required-checkbox-group="iodized-salt-establishments"
                checked={formData[key]}
                onChange={(event) => setFormData((previous) => ({
                  ...previous,
                  [key]: event.target.checked,
                }))}
                className="w-5 h-5 rounded text-pink-600"
              />
              <span className="text-gray-700">{label}</span>
            </label>
          ))}
        </div>
      </div>

      {/* GPS */}
      {currentLocation && (
        <div className="bg-green-50 p-3 rounded-lg border-2 border-green-300">
          <div className="flex items-center gap-2 mb-2">
            <MapPin size={16} className="text-green-600" />
            <span className="text-sm font-semibold text-green-700">GPS Location Tagged</span>
          </div>
          <p className="text-xs text-green-600 font-mono">📍 {currentLocation.lat.toFixed(6)}, {currentLocation.lng.toFixed(6)}</p>
        </div>
      )}

      {/* Notes */}
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Additional Notes</label>
        <textarea
          data-optional="true"
          value={formData.notes}
          onChange={(e) => setFormData({...formData, notes: e.target.value})}
          className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg focus:ring-2 focus:ring-blue-500"
          rows="3"
          placeholder="e.g., Water source needs inspection"
        />
      </div>

      {showPhotoCapture && <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Photo</label>
        <p className="mb-2 text-xs text-gray-500">Optional only; for documentation purposes.</p>
        {photoPreview && (
          <div className="relative mb-4 rounded-lg overflow-hidden">
            <img src={photoPreview} alt="Preview" className="w-full h-32 object-cover rounded-lg border-2 border-green-500" />
            <button
              type="button"
              onClick={() => {setPhotoPreview(null); setFormData((prev) => ({...prev, photo_url: null}));}}
              className="absolute top-2 right-2 bg-red-500 text-white p-2 rounded-full"
            >
              ×
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={handlePhotoCapture}
          className="w-full flex items-center justify-center gap-3 px-4 py-3 border-2 border-dashed border-blue-400 rounded-lg hover:bg-blue-50"
        >
          <Camera size={20} className="text-blue-600" />
          <span className="font-semibold text-blue-600">Capture Photo</span>
        </button>
        {photoError && <p role="alert" className="mt-2 text-sm text-red-700">{photoError}</p>}
      </div>}
      <EnvironmentalNotes />

      {/* Buttons */}
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex-1 bg-gradient-to-r from-emerald-500 to-green-700 text-white py-3 rounded-lg text-sm sm:text-base font-bold hover:from-emerald-600 hover:to-green-800 disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {isSubmitting ? (
            <>
              <div className="animate-spin h-5 w-5 border-2 border-white border-t-transparent rounded-full"></div>
              Saving...
            </>
          ) : (
            initialData ? 'Update Record' : 'Save Record'
          )}
        </button>
        <CancelConfirmationButton
          type="button"
          onConfirm={onCancel}
          hasData={hasFormData}
          className="px-6 bg-gray-100 text-gray-700 py-3 rounded-lg font-bold hover:bg-gray-200"
        >
          Cancel
        </CancelConfirmationButton>
      </div>
    </form>
  );
};

// Simple Residents Form (columns: Purok, Head, Members, Status, Last Visit)
export const ResidentsForm = ({
  onSubmit,
  onCancel,
  currentLocation,
  userName,
  initialData = null,
  showPhotoCapture = true,
  assignedPurok,
  personNameRecords = [],
  residentSuggestions = [],
}) => {
  const today = getPhilippineDateInputValue();
  const buildDefaults = () => ({
    purok: '',
    household_head: '',
    total_members: '',
    visit_date: new Date().toISOString().split('T')[0],
    visited_by: userName,
    notes: '',
    photo_url: null,
  });

  const [formData, setFormData] = useState(() => {
    const defaults = initialData ? { ...buildDefaults(), ...initialData } : buildDefaults();
    return {
      ...defaults,
      household_head: sanitizePersonName(defaults.household_head, { allowPeriod: true }),
    };
  });
  const hasFormData = hasUserEnteredFormData(formData, {
    existingRecord: Boolean(initialData),
    ignoredFields: ['visited_by'],
    defaultValues: { visit_date: new Date().toISOString().split('T')[0] },
  });
  const [photoPreview, setPhotoPreview] = useState(initialData?.photo_url || null);
  const [photoError, setPhotoError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const nameRecords = personNameRecords.length ? personNameRecords : residentSuggestions;
  const residentNameSuggestions = React.useMemo(
    () => buildPersonNameSuggestions(
      nameRecords.filter((record) => initialData?.id == null || String(record.id) !== String(initialData.id)),
      { allowPeriod: true }
    ),
    [nameRecords, initialData?.id]
  );

  const selectResidentSuggestion = (suggestion) => {
    const isResidentRecord = (record) => record.category === 'residents' ||
      (!record.category && (record.household_head || record.head) && record.total_members != null);
    const record = suggestion.records?.find(isResidentRecord) || suggestion.record;
    const selectedResidentRecord = isResidentRecord(record);
    const updates = buildPersonAutofillUpdates({
      records: suggestion.records || [suggestion.record].filter(Boolean),
      selectedName: suggestion.name,
      selectedField: 'household_head',
      category: 'residents',
      currentFormData: formData,
      assignedPurok,
    });
    setFormData((previous) => ({
      ...previous,
      ...updates,
      household_head: suggestion.name,
      ...(selectedResidentRecord ? {
        purok: assignedPurok || record.purok || previous.purok,
        total_members: record.total_members ?? previous.total_members,
        visit_date: String(record.visit_date || record.lastVisit || previous.visit_date).slice(0, 10),
        notes: record.notes || '',
        photo_url: updates.photo_url || record.photo_url || record.residents_photo || null,
      } : {}),
    }));
    setPhotoPreview(updates.photo_url || (selectedResidentRecord
      ? record.photo_url || record.residents_photo || null
      : null));
  };

  const handlePhotoCapture = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.capture = 'environment';
    input.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        if (file.size > 20 * 1024 * 1024) throw new Error('Choose a photo smaller than 20 MB.');
        const photo = await compressPhoto(file);
        setPhotoPreview(photo);
        setFormData((prev) => ({ ...prev, photo_url: photo }));
        setPhotoError('');
      } catch (error) {
        console.error('Could not process resident photo:', error);
        setPhotoError(error.message || 'Could not process this photo.');
      }
    };
    input.click();
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateCompleteForm(e)) return;
    try {
      onSubmit({
        ...formData,
        household_head: sanitizePersonName(formData.household_head, { allowPeriod: true }).trim(),
        purok: assignedPurok || formData.purok,
        category: 'residents',
        id: initialData?.id || Date.now(),
        synced: initialData?.synced ?? false,
        created_at: initialData?.created_at || new Date().toISOString(),
        status: initialData?.status || 'pending',
        gps_lat: currentLocation?.lat || initialData?.gps_lat || '',
        gps_lng: currentLocation?.lng || initialData?.gps_lng || '',
      });
      setSubmitError('');
    } catch (error) {
      console.error('Could not submit resident record:', error);
      setSubmitError(error.message || 'Could not submit this resident record.');
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      onInvalidCapture={(event) => highlightIncompleteFormControls(event.currentTarget)}
      onChangeCapture={(event) => {
        event.target.setCustomValidity('');
        updateVisibleFormValidation(event.currentTarget);
      }}
      className="category-record-form space-y-4"
    >
      <FormValidationStyles />
      <p className="text-xs text-gray-500">Fill in every text, number, date, and selection field before saving. Photos are optional.</p>
      <PurokField
        value={formData.purok}
        onChange={(value) => setFormData((previous) => ({ ...previous, purok: value }))}
        assignedPurok={assignedPurok}
        className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg"
      />
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Head (Household Head) *</label>
        <NameAutocompleteInput
          value={formData.household_head}
          onChange={(value) => setFormData((previous) => ({
            ...previous,
            household_head: sanitizePersonName(value, { allowPeriod: true }),
          }))}
          onSelect={selectResidentSuggestion}
          suggestions={residentNameSuggestions}
          required
          autoComplete="name"
          className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg"
          placeholder="Juan Dela Cruz"
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Members *</label>
          <input
            type="number"
            required
            min="1"
            value={formData.total_members}
            onChange={(e) => setFormData({ ...formData, total_members: e.target.value })}
            className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg"
            placeholder="e.g., 5"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Last Visit *</label>
          <input
            type="date"
            required
            max={today}
            value={formData.visit_date}
            onChange={(e) => setFormData({ ...formData, visit_date: e.target.value })}
            className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg"
          />
        </div>
      </div>
      <p className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2">
        Status is set automatically as <span className="font-semibold">Pending</span> until the record is synced.
      </p>
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Notes (optional)</label>
        <textarea data-optional="true" value={formData.notes} onChange={(e) => setFormData({...formData, notes: e.target.value})} className="w-full px-4 py-2 border-2 border-blue-300 rounded-lg" rows="3" placeholder="e.g., Household needs follow-up visit" />
      </div>
      {showPhotoCapture && <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Household Photo (optional)</label>
        {photoPreview && (
          <div className="relative mb-3 rounded-lg overflow-hidden">
            <img src={photoPreview} alt="Household" className="w-full h-40 object-cover rounded-lg border-2 border-blue-400" />
            <button
              type="button"
              onClick={() => {
                setPhotoPreview(null);
                setFormData((prev) => ({ ...prev, photo_url: null }));
              }}
              className="absolute top-2 right-2 bg-red-500 text-white p-1.5 rounded-full text-xs"
            >
              ×
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={handlePhotoCapture}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 border-2 border-dashed border-blue-400 rounded-lg text-blue-700 font-semibold hover:bg-blue-50"
        >
          <Camera size={20} />
          Capture Photo
        </button>
        {photoError && <p role="alert" className="mt-2 text-sm text-red-700">{photoError}</p>}
      </div>}
      <ResidentNotes />
      {submitError && <p role="alert" className="text-sm text-red-700">{submitError}</p>}
      <div className="flex gap-3">
        <button type="submit" className="flex-1 bg-gradient-to-r from-blue-600 to-blue-700 text-white py-3 rounded-lg font-bold">
          {initialData ? 'Update Record' : 'Save Record'}
        </button>
        <CancelConfirmationButton type="button" onConfirm={onCancel} hasData={hasFormData} className="px-6 bg-gray-100 text-gray-700 py-3 rounded-lg font-bold">
          Cancel
        </CancelConfirmationButton>
      </div>
    </form>
  );
};

// Pregnant Woman registration form (BNS template)
export const PregnantWomanForm = ({ onSubmit, onCancel, currentLocation, userName, initialData = null, showPhotoCapture = true, assignedPurok, personNameRecords = [] }) => {
  const today = getPhilippineDateInputValue();
  const fieldClass = 'box-border w-full min-w-0 px-4 py-2 border-2 border-pink-300 rounded-lg text-sm';
  const nameSuggestions = React.useMemo(
    () => buildPersonNameSuggestions(personNameRecords),
    [personNameRecords]
  );

  const [formData, setFormData] = useState(() => ({
    purok: '',
    date_of_registration: new Date().toISOString().split('T')[0],
    family_serial_number: '',
    last_name: '',
    first_name: '',
    middle_name: '',
    spouse_name: '',
    birthday: '',
    age: '',
    civil_status: '',
    lmp: '',
    expected_date_of_delivery: '',
    philhealth_member: '',
    four_ps_beneficiary: '',
    weight: '',
    height: '',
    bmi: '',
    muac: '',
    iron_folic_acid_type: '',
    notes: '',
    photo_url: null,
    visited_by: userName,
    ...initialData,
    contact_number: toPhilippineMobileStorageValue(initialData?.contact_number),
    iron_folic_acid: digitsOnly(initialData?.iron_folic_acid),
  }));
  const hasFormData = hasUserEnteredFormData(formData, {
    existingRecord: Boolean(initialData),
    ignoredFields: ['age', 'bmi', 'visited_by'],
    defaultValues: { date_of_registration: new Date().toISOString().split('T')[0] },
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  React.useEffect(() => {
    if (initialData) {
      setFormData((prev) => ({
        ...prev,
        ...initialData,
        contact_number: toPhilippineMobileStorageValue(initialData.contact_number),
        iron_folic_acid: digitsOnly(initialData.iron_folic_acid),
      }));
    }
  }, [initialData]);

  const updateField = (key, value) => {
    setFormData((prev) => {
      const next = { ...prev, [key]: value };
      const wt = parseFloat(next.weight);
      const htCm = parseFloat(next.height);
      if (wt > 0 && htCm > 0) {
        const htM = htCm / 100;
        next.bmi = (wt / (htM * htM)).toFixed(1);
      } else {
        next.bmi = '';
      }
      return next;
    });
  };

  const selectPersonSuggestion = (suggestion, selectedField) => {
    setFormData((previous) => {
      const updates = buildPersonAutofillUpdates({
        records: suggestion.records || [suggestion.record].filter(Boolean),
        selectedName: suggestion.name,
        selectedField,
        category: 'pregnantwoman',
        currentFormData: previous,
        assignedPurok,
      });
      return {
        ...previous,
        ...updates,
        ...splitPersonNameSuggestion(suggestion),
        contact_number: toPhilippineMobileStorageValue(updates.contact_number ?? previous.contact_number),
      };
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateCompleteForm(e)) return;
    setIsSubmitting(true);
    onSubmit({
      ...formData,
      contact_number: toPhilippineMobileStorageValue(formData.contact_number),
      iron_folic_acid: digitsOnly(formData.iron_folic_acid),
      purok: assignedPurok || formData.purok,
      age: calculateAgeInYears(formData.birthday),
      category: 'pregnantwoman',
      id: initialData?.id || Date.now(),
      synced: initialData?.synced ?? false,
      created_at: initialData?.created_at || new Date().toISOString(),
      status: initialData?.status || 'pending',
      gps_lat: currentLocation?.lat || initialData?.gps_lat || '',
      gps_lng: currentLocation?.lng || initialData?.gps_lng || '',
    });
    setIsSubmitting(false);
  };

  return (
    <form
      onSubmit={handleSubmit}
      onInvalidCapture={(event) => highlightIncompleteFormControls(event.currentTarget)}
      onChangeCapture={(event) => {
        event.target.setCustomValidity('');
        updateVisibleFormValidation(event.currentTarget);
      }}
      className="category-record-form space-y-4"
    >
      <FormValidationStyles />
      <p className="text-xs text-gray-500">Fill in every text, number, date, and selection field before saving. Photos are optional.</p>
      <PurokField
        value={formData.purok}
        onChange={(value) => updateField('purok', value)}
        assignedPurok={assignedPurok}
        className={fieldClass}
      />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Date of Registration *</label>
          <input
            type="date"
            required
            max={today}
            value={formData.date_of_registration}
            onChange={(e) => updateField('date_of_registration', e.target.value)}
            className={fieldClass}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Family Serial Number *</label>
          <input
            type="text"
            required
            value={formData.family_serial_number}
            onChange={(e) => updateField('family_serial_number', e.target.value)}
            className={fieldClass}
            placeholder="e.g., FSN-001"
          />
        </div>
      </div>

      <p className="text-xs font-bold text-purple-800 uppercase tracking-wide">Name of PW</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Last Name *</label>
          <NameAutocompleteInput
            value={formData.last_name}
            onChange={(value) => updateField('last_name', withoutDigits(value))}
            onSelect={(suggestion) => selectPersonSuggestion(suggestion, 'last_name')}
            suggestions={nameSuggestions}
            required
            className={fieldClass}
            placeholder="e.g., Santos"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">First Name *</label>
          <NameAutocompleteInput
            value={formData.first_name}
            onChange={(value) => updateField('first_name', withoutDigits(value))}
            onSelect={(suggestion) => selectPersonSuggestion(suggestion, 'first_name')}
            suggestions={nameSuggestions}
            required
            className={fieldClass}
            placeholder="e.g., Maria"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Middle Name (optional)</label>
          <NameAutocompleteInput
            value={formData.middle_name}
            onChange={(value) => updateField('middle_name', withoutDigits(value))}
            onSelect={(suggestion) => selectPersonSuggestion(suggestion, 'middle_name')}
            suggestions={nameSuggestions}
            optional
            className={fieldClass}
            placeholder="e.g., Reyes"
          />
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-sm font-semibold leading-tight text-gray-700 mb-2">
            Given Iron with Folic Acid for:
          </label>
          <select
            value={formData.iron_folic_acid_type}
            onChange={(e) => updateField('iron_folic_acid_type', e.target.value)}
            className={fieldClass}
          >
            <option value="">Select...</option>
            <option value="Pregnant (180 tabs)">Pregnant (180 tabs)</option>
            <option value="Adolescent Pregnant (180 tabs)">Adolescent Pregnant (180 tabs)</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-semibold leading-tight text-gray-700 mb-2">
            Amount of Tabs
          </label>
          <input
            type="text"
            value={formData.iron_folic_acid}
            onChange={(e) => updateField('iron_folic_acid', digitsOnly(e.target.value))}
            className={fieldClass}
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder="e.g., 180"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Name of Spouse</label>
        <NameAutocompleteInput
          value={formData.spouse_name}
          onChange={(value) => updateField('spouse_name', withoutDigits(value))}
          onSelect={(suggestion) => updateField('spouse_name', suggestion.name)}
          suggestions={nameSuggestions}
          className={fieldClass}
          placeholder="e.g., Juan Santos"
        />
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Contact Number *</label>
        <PhilippinePhoneInput
          required
          value={formData.contact_number}
          onChange={(value) => updateField('contact_number', value)}
          className={`${fieldClass} !px-0 !py-0`}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Birthday *</label>
          <input type="date" required max={today} value={formData.birthday} onChange={(e) => updateField('birthday', e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Age *</label>
          <input type="number" required min="10" max="60" readOnly value={calculateAgeInYears(formData.birthday)} className={`${fieldClass} bg-gray-50`} placeholder="Auto-calculated" />
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Civil Status *</label>
        <select required value={formData.civil_status} onChange={(e) => updateField('civil_status', e.target.value)} className={fieldClass}>
          <option value="">Select...</option>
          <option value="Single">Single</option>
          <option value="Married">Married</option>
          <option value="Widowed">Widowed</option>
          <option value="Separated">Separated</option>
          <option value="Live-in">Live-in</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block h-[2.75rem] text-sm leading-5 font-semibold text-gray-700 mb-2">LMP *</label>
          <input type="date" required max={today} value={formData.lmp} onChange={(e) => updateField('lmp', e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className="block h-[2.75rem] text-sm leading-5 font-semibold text-gray-700 mb-2">Expected Date of Delivery *</label>
          <input type="date" required value={formData.expected_date_of_delivery} onChange={(e) => updateField('expected_date_of_delivery', e.target.value)} className={fieldClass} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block h-[2.75rem] text-sm leading-5 font-semibold text-gray-700 mb-2">PhilHealth Member (Y/N) *</label>
          <select required value={formData.philhealth_member} onChange={(e) => updateField('philhealth_member', e.target.value)} className={fieldClass}>
            <option value="">Select...</option>
            <option value="Y">Y</option>
            <option value="N">N</option>
          </select>
        </div>
        <div>
          <label className="block h-[2.75rem] text-sm leading-5 font-semibold text-gray-700 mb-2">4Ps Beneficiary (Y/N) *</label>
          <select required value={formData.four_ps_beneficiary} onChange={(e) => updateField('four_ps_beneficiary', e.target.value)} className={fieldClass}>
            <option value="">Select...</option>
            <option value="Y">Y</option>
            <option value="N">N</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Wt (kg) *</label>
          <input type="number" required step="0.1" min="30" value={formData.weight} onChange={(e) => updateField('weight', e.target.value)} className={fieldClass} placeholder="e.g., 55.0" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Ht (cm) *</label>
          <input type="number" required step="0.1" min="100" value={formData.height} onChange={(e) => updateField('height', e.target.value)} className={fieldClass} placeholder="e.g., 160" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">BMI</label>
          <input type="text" readOnly value={formData.bmi} className={`${fieldClass} bg-gray-50`} placeholder="Auto" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">MUAC (cm) *</label>
          <input type="number" required step="0.1" min="15" max="40" value={formData.muac} onChange={(e) => updateField('muac', e.target.value)} className={fieldClass} placeholder="e.g., 25.0" />
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Notes (optional)</label>
        <textarea data-optional="true" rows="3" value={formData.notes} onChange={(e) => updateField('notes', e.target.value)} className={fieldClass} placeholder="e.g., Additional observations" />
      </div>
      {showPhotoCapture && (
        <OptionalPhotoField
          value={formData.photo_url}
          onChange={(photo) => updateField('photo_url', photo)}
          color="pink"
        />
      )}
      <WomenNotes />

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={isSubmitting} className="flex-1 bg-gradient-to-r from-pink-500 to-rose-600 text-white py-3 rounded-lg font-bold disabled:opacity-50">
          {isSubmitting ? 'Saving...' : initialData ? 'Update Record' : 'Save Record'}
        </button>
        <CancelConfirmationButton type="button" onConfirm={onCancel} hasData={hasFormData} className="px-6 bg-gray-100 text-gray-700 py-3 rounded-lg font-bold">
          Cancel
        </CancelConfirmationButton>
      </div>
    </form>
  );
};

// Lactating Woman registration form (BNS template)
export const LactatingWomanForm = ({ onSubmit, onCancel, currentLocation, userName, initialData = null, showPhotoCapture = true, assignedPurok, personNameRecords = [] }) => {
  const today = getPhilippineDateInputValue();
  const fieldClass = 'box-border w-full min-w-0 px-4 py-2 border-2 border-red-300 rounded-lg text-sm';
  const nameSuggestions = React.useMemo(
    () => buildPersonNameSuggestions(personNameRecords),
    [personNameRecords]
  );

  const [formData, setFormData] = useState(() => ({
    purok: '',
    date_of_registration: new Date().toISOString().split('T')[0],
    family_serial_number: '',
    last_name: '',
    first_name: '',
    middle_name: '',
    spouse_name: '',
    birthday: '',
    age: '',
    civil_status: '',
    philhealth_member: '',
    four_ps_beneficiary: '',
    weight: '',
    height: '',
    bmi: '',
    muac: '',
    date_delivered: '',
    vitamin_a: '',
    notes: '',
    photo_url: null,
    visited_by: userName,
    ...initialData,
    contact_number: toPhilippineMobileStorageValue(initialData?.contact_number),
    iron_folic_acid: digitsOnly(initialData?.iron_folic_acid),
    vitamin_a_count: initialData?.vitamin_a === 'Post-partum Women (200,000 IU)'
      ? '200000'
      : '',
  }));
  const hasFormData = hasUserEnteredFormData(formData, {
    existingRecord: Boolean(initialData),
    ignoredFields: ['age', 'bmi', 'vitamin_a_count', 'visited_by'],
    defaultValues: { date_of_registration: new Date().toISOString().split('T')[0] },
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateField = (key, value) => {
    setFormData((prev) => {
      const next = { ...prev, [key]: value };
      const wt = parseFloat(next.weight);
      const htCm = parseFloat(next.height);
      if (wt > 0 && htCm > 0) {
        const htM = htCm / 100;
        next.bmi = (wt / (htM * htM)).toFixed(1);
      } else {
        next.bmi = '';
      }
      if (key === 'vitamin_a') {
        next.vitamin_a_count = value === 'Post-partum Women (200,000 IU)' ? '200000' : '';
      }
      return next;
    });
  };

  const selectPersonSuggestion = (suggestion, selectedField) => {
    setFormData((previous) => {
      const updates = buildPersonAutofillUpdates({
        records: suggestion.records || [suggestion.record].filter(Boolean),
        selectedName: suggestion.name,
        selectedField,
        category: 'lactatingwoman',
        currentFormData: previous,
        assignedPurok,
      });
      return {
        ...previous,
        ...updates,
        ...splitPersonNameSuggestion(suggestion),
        contact_number: toPhilippineMobileStorageValue(updates.contact_number ?? previous.contact_number),
      };
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateCompleteForm(e)) return;
    setIsSubmitting(true);
    onSubmit({
      ...formData,
      contact_number: toPhilippineMobileStorageValue(formData.contact_number),
      iron_folic_acid: digitsOnly(formData.iron_folic_acid),
      vitamin_a: postpartumVitaminAEligible && postpartumVitaminAGiven
        ? 'Post-partum Women (200,000 IU)'
        : 'Not Given',
      vitamin_a_count: postpartumVitaminAEligible && postpartumVitaminAGiven
        ? digitsOnly(formData.vitamin_a_count)
        : '',
      purok: assignedPurok || formData.purok,
      age: calculateAgeInYears(formData.birthday),
      category: 'lactatingwoman',
      id: initialData?.id || Date.now(),
      synced: initialData?.synced ?? false,
      created_at: initialData?.created_at || new Date().toISOString(),
      status: initialData?.status || 'pending',
      gps_lat: currentLocation?.lat || initialData?.gps_lat || '',
      gps_lng: currentLocation?.lng || initialData?.gps_lng || '',
    });
    setIsSubmitting(false);
  };

  const postpartumDays = calculateAgeInDays(formData.date_delivered, today);
  const postpartumVitaminAEligible = isPostpartumVitaminAEligible(formData.date_delivered, today);
  const postpartumVitaminAGiven = formData.vitamin_a === 'Post-partum Women (200,000 IU)';

  return (
    <form
      onSubmit={handleSubmit}
      onInvalidCapture={(event) => highlightIncompleteFormControls(event.currentTarget)}
      onChangeCapture={(event) => {
        event.target.setCustomValidity('');
        updateVisibleFormValidation(event.currentTarget);
      }}
      className="category-record-form space-y-4"
    >
      <FormValidationStyles />
      <p className="text-xs text-gray-500">Fill in every text, number, date, and selection field before saving. Photos are optional.</p>
      <PurokField
        value={formData.purok}
        onChange={(value) => updateField('purok', value)}
        assignedPurok={assignedPurok}
        className={fieldClass}
      />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Date of Registration *</label>
          <input
            type="date"
            required
            max={today}
            value={formData.date_of_registration}
            onChange={(e) => updateField('date_of_registration', e.target.value)}
            className={fieldClass}
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Family Serial Number *</label>
          <input
            type="text"
            required
            value={formData.family_serial_number}
            onChange={(e) => updateField('family_serial_number', e.target.value)}
            className={fieldClass}
            placeholder="e.g., FSN-001"
          />
        </div>
      </div>

      <p className="text-xs font-bold text-red-800 uppercase tracking-wide">Name of LW</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Last Name *</label>
          <NameAutocompleteInput
            value={formData.last_name}
            onChange={(value) => updateField('last_name', withoutDigits(value))}
            onSelect={(suggestion) => selectPersonSuggestion(suggestion, 'last_name')}
            suggestions={nameSuggestions}
            required
            className={fieldClass}
            placeholder="e.g., Santos"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">First Name *</label>
          <NameAutocompleteInput
            value={formData.first_name}
            onChange={(value) => updateField('first_name', withoutDigits(value))}
            onSelect={(suggestion) => selectPersonSuggestion(suggestion, 'first_name')}
            suggestions={nameSuggestions}
            required
            className={fieldClass}
            placeholder="e.g., Maria"
          />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Middle Name (optional)</label>
          <NameAutocompleteInput
            value={formData.middle_name}
            onChange={(value) => updateField('middle_name', withoutDigits(value))}
            onSelect={(suggestion) => selectPersonSuggestion(suggestion, 'middle_name')}
            suggestions={nameSuggestions}
            optional
            className={fieldClass}
            placeholder="e.g., Reyes"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">
          No. Given Iron with Folic Acid for Lactating Women
        </label>
        <input
          type="text"
          value={formData.iron_folic_acid}
          onChange={(e) => updateField('iron_folic_acid', digitsOnly(e.target.value))}
          className={fieldClass}
          inputMode="numeric"
          pattern="[0-9]*"
          placeholder="e.g., 90"
        />
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Name of Spouse</label>
        <NameAutocompleteInput
          value={formData.spouse_name}
          onChange={(value) => updateField('spouse_name', withoutDigits(value))}
          onSelect={(suggestion) => updateField('spouse_name', suggestion.name)}
          suggestions={nameSuggestions}
          className={fieldClass}
          placeholder="e.g., Juan Santos"
        />
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Contact Number *</label>
        <PhilippinePhoneInput
          required
          value={formData.contact_number}
          onChange={(value) => updateField('contact_number', value)}
          className={`${fieldClass} !px-0 !py-0`}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Birthday *</label>
          <input type="date" required max={today} value={formData.birthday} onChange={(e) => updateField('birthday', e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Age *</label>
          <input type="number" required min="10" max="60" readOnly value={calculateAgeInYears(formData.birthday)} className={`${fieldClass} bg-gray-50`} placeholder="Auto-calculated" />
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Civil Status *</label>
        <select required value={formData.civil_status} onChange={(e) => updateField('civil_status', e.target.value)} className={fieldClass}>
          <option value="">Select...</option>
          <option value="Single">Single</option>
          <option value="Married">Married</option>
          <option value="Widowed">Widowed</option>
          <option value="Separated">Separated</option>
          <option value="Live-in">Live-in</option>
        </select>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block min-h-[2.75rem] text-sm font-semibold text-gray-700 mb-2">PhilHealth Member (Y/N) *</label>
          <select required value={formData.philhealth_member} onChange={(e) => updateField('philhealth_member', e.target.value)} className={fieldClass}>
            <option value="">Select...</option>
            <option value="Y">Y</option>
            <option value="N">N</option>
          </select>
        </div>
        <div>
          <label className="block min-h-[2.75rem] text-sm font-semibold text-gray-700 mb-2">4Ps Beneficiary (Y/N) *</label>
          <select required value={formData.four_ps_beneficiary} onChange={(e) => updateField('four_ps_beneficiary', e.target.value)} className={fieldClass}>
            <option value="">Select...</option>
            <option value="Y">Y</option>
            <option value="N">N</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Wt (kg) *</label>
          <input type="number" required step="0.1" min="30" value={formData.weight} onChange={(e) => updateField('weight', e.target.value)} className={fieldClass} placeholder="e.g., 55.0" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Ht (cm) *</label>
          <input type="number" required step="0.1" min="100" value={formData.height} onChange={(e) => updateField('height', e.target.value)} className={fieldClass} placeholder="e.g., 160" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">BMI</label>
          <input type="text" readOnly value={formData.bmi} className={`${fieldClass} bg-gray-50`} placeholder="Auto" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">MUAC (cm) *</label>
          <input type="number" required step="0.1" min="15" max="40" value={formData.muac} onChange={(e) => updateField('muac', e.target.value)} className={fieldClass} placeholder="e.g., 25.0" />
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Date Delivered *</label>
        <input type="date" required max={today} value={formData.date_delivered} onChange={(e) => updateField('date_delivered', e.target.value)} className={fieldClass} />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-3">
        <p className="mb-2 text-sm font-semibold text-gray-700">Post-partum Vitamin A (200,000 IU)</p>
        <label className="flex items-start gap-3 text-sm font-semibold text-gray-700">
          <input
            type="checkbox"
            checked={postpartumVitaminAEligible && postpartumVitaminAGiven}
            disabled={!postpartumVitaminAEligible}
            onChange={(e) => updateField(
              'vitamin_a',
              e.target.checked ? 'Post-partum Women (200,000 IU)' : 'Not Given'
            )}
            className="mt-0.5 h-4 w-4 shrink-0 accent-red-600"
          />
          <span>
            Vitamin A capsule given
            <span className="mt-1 block text-xs font-normal text-gray-600">
              {postpartumVitaminAEligible
                ? 'Eligible within 1 month (0–30 days) after delivery.'
                : postpartumDays !== '' && Number(postpartumDays) > 30
                  ? 'Not Given: eligible only within 1 month (0–30 days) after delivery.'
                  : 'Enter a valid Date Delivered within the eligible period.'}
            </span>
          </span>
        </label>
        <div className="mt-3 flex items-center gap-2">
          <label htmlFor="lactating-vitamin-a-dose" className="text-sm font-semibold text-gray-700">
            Dosage
          </label>
          <input
            id="lactating-vitamin-a-dose"
            type="text"
            inputMode="numeric"
            pattern="[0-9]{1,6}"
            maxLength={6}
            disabled={!postpartumVitaminAEligible || !postpartumVitaminAGiven}
            value={postpartumVitaminAGiven ? '200000' : ''}
            readOnly
            className={`${fieldClass} max-w-48`}
            aria-describedby="lactating-vitamin-a-unit"
          />
          <span id="lactating-vitamin-a-unit" className="text-sm font-semibold text-gray-700">IU</span>
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Notes (optional)</label>
        <textarea data-optional="true" rows="3" value={formData.notes} onChange={(e) => updateField('notes', e.target.value)} className={fieldClass} placeholder="e.g., Additional observations" />
      </div>
      {showPhotoCapture && (
        <OptionalPhotoField
          value={formData.photo_url}
          onChange={(photo) => updateField('photo_url', photo)}
          color="red"
        />
      )}
      <WomenNotes />

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={isSubmitting} className="flex-1 bg-gradient-to-r from-red-600 to-red-700 text-white py-3 rounded-lg font-bold disabled:opacity-50">
          {isSubmitting ? 'Saving...' : initialData ? 'Update Record' : 'Save Record'}
        </button>
        <CancelConfirmationButton type="button" onConfirm={onCancel} hasData={hasFormData} className="px-6 bg-gray-100 text-gray-700 py-3 rounded-lg font-bold">
          Cancel
        </CancelConfirmationButton>
      </div>
    </form>
  );
};

// Monthly Natality with weight, length, and height (BNS template)
export const MonthlyNatalityForm = ({ onSubmit, onCancel, currentLocation, userName, initialData = null, showPhotoCapture = true, assignedPurok, personNameRecords = [] }) => {
  const today = getPhilippineDateInputValue();
  const fieldClass = 'box-border w-full min-w-0 px-4 py-2 border-2 border-amber-300 rounded-lg text-sm';
  const nameSuggestions = React.useMemo(
    () => buildPersonNameSuggestions(personNameRecords),
    [personNameRecords]
  );

  const [formData, setFormData] = useState(() => {
    const initial = {
      purok: '',
      month: new Date().toISOString().slice(0, 7),
      mother_name: '',
      mother_age: '',
      mother_birthday: '',
      child_name: '',
      sex: '',
      dob: '',
      birth_weight: '',
      dow: new Date().toISOString().split('T')[0],
      weight_kg: '',
      height_cm: '',
      length_cm: '',
      aim: '',
      w_a: '',
      h_a: '',
      w_l_h: '',
      iron_status: '',
      vitamin_a: '',
      vitamin_a_count: '',
      fully_immunized: false,
      newborn_babies: false,
      remarks: '',
      photo_url: null,
      visited_by: userName,
      ...initialData,
    };
    const initialAim = getCompletedAgeInMonths(initial.dob, initial.dow);
    const initialVitaminA = getVitaminAForAge(initial.dob, initial.dow);
    return {
      ...initial,
      aim: initialAim,
      fully_immunized: isFullyImmunizedAgeEligible(initialAim) && Boolean(initial.fully_immunized),
      newborn_babies: isNewbornByWeighingDate(initial.dob, initial.dow),
      mother_age: calculateAgeInYears(initial.mother_birthday) || initial.mother_age,
      vitamin_a: initialVitaminA,
      vitamin_a_count: getVitaminADose(initialVitaminA),
      remarks: initialData?.remarks || initialData?.notes || '',
      notes: undefined,
    };
  });
  const hasFormData = hasUserEnteredFormData(formData, {
    existingRecord: Boolean(initialData),
    ignoredFields: [
      'aim',
      'mother_age',
      'newborn_babies',
      'vitamin_a',
      'vitamin_a_count',
      'visited_by',
      'w_a',
      'h_a',
      'w_l_h',
    ],
    defaultValues: {
      month: new Date().toISOString().slice(0, 7),
      dow: new Date().toISOString().split('T')[0],
    },
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateField = (key, value) => {
    setFormData((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'dob' || key === 'dow') {
        const dob = key === 'dob' ? value : prev.dob;
        const dow = key === 'dow' ? value : prev.dow;
        next.aim = getCompletedAgeInMonths(dob, dow);
        next.newborn_babies = isNewbornByWeighingDate(dob, dow);
        next.vitamin_a = getVitaminAForAge(dob, dow);
        next.vitamin_a_count = getVitaminADose(next.vitamin_a);
        if (!isFullyImmunizedAgeEligible(next.aim) || !isFullyImmunizedAgeEligible(prev.aim)) {
          next.fully_immunized = false;
        }
      }
      if (key === 'fully_immunized') {
        next.fully_immunized = isFullyImmunizedAgeEligible(prev.aim) && Boolean(value);
      }
      if (key === 'mother_birthday') {
        next.mother_age = calculateAgeInYears(value);
      }
      return next;
    });
  };

  const selectPersonSuggestion = (suggestion, selectedField) => {
    setFormData((previous) => {
      const updates = buildPersonAutofillUpdates({
        records: suggestion.records || [suggestion.record].filter(Boolean),
        selectedName: suggestion.name,
        selectedField,
        category: 'monthlynatal',
        currentFormData: previous,
        assignedPurok,
      });
      const motherBirthday = updates.mother_birthday || previous.mother_birthday;
      const dob = updates.dob || previous.dob;
      const weighingDate = updates.dow || previous.dow;
      const aim = getCompletedAgeInMonths(dob, weighingDate);
      const childChanged = (
        (updates.child_name && updates.child_name !== previous.child_name)
        || (selectedField === 'child_name' && suggestion.name !== previous.child_name)
        || dob !== previous.dob
        || weighingDate !== previous.dow
      );
      return {
        ...previous,
        ...updates,
        mother_age: calculateAgeInYears(motherBirthday) || updates.mother_age || previous.mother_age,
        aim,
        vitamin_a: childChanged
          ? getVitaminAForAge(dob, weighingDate)
          : previous.vitamin_a,
        vitamin_a_count: childChanged
          ? getVitaminADose(getVitaminAForAge(dob, weighingDate))
          : previous.vitamin_a_count,
        fully_immunized: !childChanged
          && isFullyImmunizedAgeEligible(aim)
          && isFullyImmunizedAgeEligible(previous.aim)
          && Boolean(previous.fully_immunized),
        newborn_babies: isNewbornByWeighingDate(dob, weighingDate),
      };
    });
  };

  const growthStatuses = calculateWhoGrowthStatuses({
    sex: formData.sex,
    birthday: formData.dob,
    weighingDate: formData.dow,
    weightKg: formData.weight_kg,
    lengthCm: formData.length_cm,
    heightCm: formData.height_cm,
  });
  const bmiForAge = calculateWhoBmiForAge({
    sex: formData.sex,
    birthday: formData.dob,
    weighingDate: formData.dow,
    weightKg: formData.weight_kg,
    lengthCm: formData.length_cm,
    heightCm: formData.height_cm,
  });
  const useHeight = Number(formData.aim) >= 24;
  const fullyImmunizedEligible = isFullyImmunizedAgeEligible(formData.aim);
  const vitaminADisplay = getVitaminADisplay(formData.dob, formData.dow);
  const vitaminAEligible = Boolean(getVitaminAForAge(formData.dob, formData.dow));
  const isLowBirthWeight = Number(formData.birth_weight) > 0 && Number(formData.birth_weight) < 2.5;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateCompleteForm(e)) return;
    setIsSubmitting(true);
    onSubmit({
      ...formData,
      purok: assignedPurok || formData.purok,
      vitamin_a_count: digitsOnly(formData.vitamin_a_count),
      aim: getCompletedAgeInMonths(formData.dob, formData.dow),
      fully_immunized: fullyImmunizedEligible && Boolean(formData.fully_immunized),
      newborn_babies: isNewbornByWeighingDate(formData.dob, formData.dow),
      mother_age: calculateAgeInYears(formData.mother_birthday) || formData.mother_age,
      ...growthStatuses,
      category: 'monthlynatal',
      id: initialData?.id || Date.now(),
      synced: initialData?.synced ?? false,
      created_at: initialData?.created_at || new Date().toISOString(),
      status: initialData?.status || 'pending',
      gps_lat: currentLocation?.lat || initialData?.gps_lat || '',
      gps_lng: currentLocation?.lng || initialData?.gps_lng || '',
    });
    setIsSubmitting(false);
  };

  return (
    <form
      onSubmit={handleSubmit}
      onInvalidCapture={(event) => highlightIncompleteFormControls(event.currentTarget)}
      onChangeCapture={(event) => {
        event.target.setCustomValidity('');
        updateVisibleFormValidation(event.currentTarget);
      }}
      className="category-record-form space-y-4"
    >
      <FormValidationStyles />
      <p className="text-xs text-gray-500">Fill in every text, number, date, and selection field before saving. Photos are optional.</p>
      <p className="text-xs font-bold text-amber-800 uppercase tracking-wide">
        Monthly Natality with Weight, Length &amp; Height — Barangay Alawihao
      </p>

      <PurokField
        value={formData.purok}
        onChange={(value) => updateField('purok', value)}
        assignedPurok={assignedPurok}
        className={fieldClass}
      />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Month *</label>
          <input type="month" required max={today.slice(0, 7)} value={formData.month} onChange={(e) => updateField('month', e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Sex of Child *</label>
          <select required value={formData.sex} onChange={(e) => updateField('sex', e.target.value)} className={fieldClass}>
            <option value="">Select...</option>
            <option value="boys">Male</option>
            <option value="girls">Female</option>
          </select>
        </div>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Name of Mother *</label>
          <NameAutocompleteInput
            value={formData.mother_name}
            onChange={(value) => updateField('mother_name', withoutDigits(value))}
            onSelect={(suggestion) => selectPersonSuggestion(suggestion, 'mother_name')}
            suggestions={nameSuggestions}
            required
            className={fieldClass}
            placeholder="e.g., Maria Santos"
          />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <label className="block min-h-5 text-sm font-semibold leading-tight text-gray-700 mb-2">Mother Birthday *</label>
            <input type="date" required max={today} value={formData.mother_birthday} onChange={(e) => updateField('mother_birthday', e.target.value)} className={fieldClass} />
          </div>
          <div className="min-w-0">
            <label className="block min-h-5 text-sm font-semibold leading-tight text-gray-700 mb-2">Mother Age</label>
            <input type="number" readOnly value={formData.mother_age} className={`${fieldClass} bg-gray-50`} placeholder="Auto-calculated" />
          </div>
        </div>
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Name of Child *</label>
        <NameAutocompleteInput
          value={formData.child_name}
          onChange={(value) => updateField('child_name', withoutDigits(value))}
          onSelect={(suggestion) => selectPersonSuggestion(suggestion, 'child_name')}
          suggestions={nameSuggestions}
          required
          className={fieldClass}
          placeholder="e.g., Juan Santos"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">DOB *</label>
          <input type="date" required max={formData.dow && formData.dow < today ? formData.dow : today} value={formData.dob} onChange={(e) => updateField('dob', e.target.value)} className={fieldClass} />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Birth Weight (kg)</label>
          <input type="number" step="0.01" min="0" value={formData.birth_weight} onChange={(e) => updateField('birth_weight', e.target.value)} className={fieldClass} placeholder="e.g., 3.2" />
        </div>
      </div>
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">DOW (Date of Weighing) *</label>
        <input type="date" required min={formData.dob || undefined} max={today} value={formData.dow} onChange={(e) => updateField('dow', e.target.value)} className={fieldClass} />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Wt (kg) *</label>
          <input type="number" required step="0.01" min="0.01" value={formData.weight_kg} onChange={(e) => updateField('weight_kg', e.target.value)} className={fieldClass} placeholder="e.g., 8.5" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Height (cm) {useHeight ? '*' : ''}</label>
          <input
            type="number"
            required={useHeight}
            step="0.1"
            min={useHeight ? '65' : '45'}
            max="120"
            value={formData.height_cm}
            onChange={(e) => updateField('height_cm', e.target.value)}
            className={fieldClass}
            placeholder="e.g., 72"
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">AIM (Age in Months)</label>
          <input type="text" readOnly value={formData.aim} className={`${fieldClass} bg-gray-50`} placeholder="Auto from DOB & DOW" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-2">Length (cm) {useHeight ? '' : '*'}</label>
          <input
            type="number"
            required={!useHeight}
            step="0.1"
            min="45"
            max="110"
            value={formData.length_cm}
            onChange={(e) => updateField('length_cm', e.target.value)}
            className={fieldClass}
            placeholder="e.g., 72"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['W/A (WHO)', growthStatuses.w_a],
          ['H/A (WHO)', growthStatuses.h_a],
          ['W/L/H (WHO)', growthStatuses.w_l_h],
          ['BMI-for-age (WHO)', bmiForAge.classification],
        ].map(([label, value]) => (
          <div key={label}>
            <label className="block text-sm font-semibold text-gray-700 mb-2">{label}</label>
            <input
              type="text"
              readOnly
              value={value}
              placeholder="Auto-calculated"
              className={`${fieldClass} bg-gray-50`}
            />
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-600">
        Nutrition classifications update automatically from the child’s sex, age, weight, and length/height using WHO Child Growth Standards (2006). Use length 45–110 cm under 24 months and height 65–120 cm from 24–60 months.
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="monthly-natality-iron-card">
          <label className="block sm:min-h-[2.5rem] text-sm font-semibold text-gray-700 mb-2">
            No. of Infants Given Iron Drops for LBW/Preterm Babies
          </label>
          <input
            type="number"
            min="0"
            max="1"
            step="1"
            value={formData.iron_status}
            onChange={(e) => {
              const { value } = e.target;
              if (value === '' || value === '0' || value === '1') {
                updateField('iron_status', value);
              }
            }}
            className={fieldClass}
            placeholder="e.g., 1"
          />
          <p
            className={`mt-2 text-xs font-semibold ${
              isLowBirthWeight ? 'text-gray-700' : 'text-gray-500'
            }`}
            role={isLowBirthWeight ? 'status' : undefined}
          >
            {isLowBirthWeight
              ? 'Low birth weight detected (< 2.5 kg). Verify whether iron drops were given: enter 1 if yes or 0 if no.'
              : 'For LBW/preterm babies, verify whether iron drops were given: enter 1 if yes or 0 if no.'}
          </p>
        </div>
        <div>
          <label className="block sm:min-h-[2.5rem] text-sm font-semibold text-gray-700 mb-2">Given Vitamin A</label>
          <input
            type="text"
            value={vitaminADisplay}
            readOnly
            disabled={!vitaminAEligible}
            className={`${fieldClass} bg-gray-50 disabled:bg-gray-50 disabled:text-gray-500 disabled:opacity-100`}
            placeholder="Auto-calculated from DOB & DOW"
          />
        </div>
        <div className="sm:col-span-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex items-start gap-3 rounded-lg border border-gray-200 bg-white p-3 text-sm font-semibold leading-tight text-gray-700">
            <input
              type="checkbox"
              checked={Boolean(formData.newborn_babies)}
              disabled
              aria-describedby="newborn-age-rule"
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className={`grid h-5 w-5 shrink-0 place-items-center rounded border text-xs font-extrabold ${
                formData.newborn_babies
                  ? 'border-gray-600 bg-gray-600 text-white'
                  : 'border-gray-400 bg-white text-gray-500'
              }`}
            >
              {formData.newborn_babies ? '✓' : '✕'}
            </span>
            <span>
              Newborn Babies
              <span id="newborn-age-rule" className="pwa-normal-case mt-1 block text-xs font-normal text-gray-500">
                Automatically based on age at weighing (0–28 days).
              </span>
            </span>
          </label>
          <div className="rounded-lg border border-gray-200 bg-white p-3">
            <label className="flex items-start gap-3 text-sm font-semibold leading-tight text-gray-700">
              <input
                type="checkbox"
                checked={fullyImmunizedEligible && Boolean(formData.fully_immunized)}
                disabled={!fullyImmunizedEligible}
                onChange={(e) => updateField('fully_immunized', e.target.checked)}
                aria-describedby="fully-immunized-note"
                className="mt-0.5 h-4 w-4 shrink-0 accent-gray-600"
              />
              <span>
                Fully Immunized Children (9–12 months)
                <span
                  id="fully-immunized-note"
                  className="pwa-normal-case mt-2 block text-xs font-normal text-gray-500"
                >
                  {fullyImmunizedEligible
                    ? formData.fully_immunized
                      ? 'Verified: Complete immunization recorded.'
                      : "9–12 mos: Check (✓) only if all vaccines are complete on the child's card; leave (✕) if incomplete."
                    : 'Eligible only at 9–12 months'}
                </span>
              </span>
            </label>
          </div>
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-semibold text-gray-700 mb-2">Remarks</label>
          <textarea data-optional="true" rows="1" value={formData.remarks} onChange={(e) => updateField('remarks', e.target.value)} className={`${fieldClass} resize-none`} placeholder="Additional notes" />
        </div>
      </div>

      {showPhotoCapture && (
        <OptionalPhotoField
          value={formData.photo_url}
          onChange={(photo) => updateField('photo_url', photo)}
          color="amber"
        />
      )}
      <NatalityNotes />

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={isSubmitting} className="flex-1 bg-gradient-to-r from-amber-500 to-yellow-600 text-white py-3 rounded-lg font-bold disabled:opacity-50">
          {isSubmitting ? 'Saving...' : initialData ? 'Update Record' : 'Save Record'}
        </button>
        <CancelConfirmationButton type="button" onConfirm={onCancel} hasData={hasFormData} className="px-6 bg-gray-100 text-gray-700 py-3 rounded-lg font-bold">
          Cancel
        </CancelConfirmationButton>
      </div>
    </form>
  );
};

const FEEDING_METHODS = [
  { value: 'NA', label: 'Not yet / N/A' },
  { value: 'E', label: 'E — Exclusive Breastfeeding' },
  { value: 'M', label: 'M — Mixed Feeding' },
  { value: 'N', label: 'N — Not Breastfeeding' },
];

function normalizeFeedingMethod(value) {
  const method = String(value || '').trim().toLowerCase();
  if (!method) return '';
  if (['na', 'n/a', 'not yet'].includes(method)) return 'NA';
  if (['e', 'ebf', 'exclusive breastfeeding'].includes(method)) return 'E';
  if (['m', 'mixed', 'mixed feeding'].includes(method)) return 'M';
  if (['n', 'not breastfeeding', 'formula', 'water/tea', 'other'].includes(method)) return 'N';
  return '';
}

// Infant Feeding — Edad ng Sanggol sa Pagbisita (BNS template)
export const InfantFeedingForm = ({ onSubmit, onCancel, currentLocation, userName, initialData = null, showPhotoCapture = true, assignedPurok, personNameRecords = [] }) => {
  const today = getPhilippineDateInputValue();
  const fieldClass = 'box-border w-full min-w-0 px-4 py-2 border-2 border-violet-300 rounded-lg text-sm';
  const nameSuggestions = React.useMemo(
    () => buildPersonNameSuggestions(personNameRecords),
    [personNameRecords]
  );

  const [formData, setFormData] = useState(() => {
    const initial = {
      purok: '',
      visit_date: initialData?.visit_date || (initialData ? '' : new Date().toISOString().split('T')[0]),
      mother_name: '',
      child_name: '',
      feeding_1_week: '',
      feeding_1_month: '',
      feeding_2_month: '',
      feeding_3_month: '',
      feeding_4_month: '',
      feeding_5_month: '',
      feeding_6_month: '',
      feeding_7_month: '',
      feeding_8_month: '',
      notes: '',
      photo_url: null,
      visited_by: userName,
      ...initialData,
    };
    return Object.fromEntries([
      ...Object.entries(initial),
      ...[
        'feeding_1_week',
        'feeding_1_month',
        'feeding_2_month',
        'feeding_3_month',
        'feeding_4_month',
        'feeding_5_month',
        'feeding_6_month',
        'feeding_7_month',
        'feeding_8_month',
      ].map((key) => [key, normalizeFeedingMethod(initial[key])]),
    ]);
  });
  const hasFormData = hasUserEnteredFormData(formData, {
    existingRecord: Boolean(initialData),
    ignoredFields: ['visited_by'],
    defaultValues: { visit_date: new Date().toISOString().split('T')[0] },
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateField = (key, value) => setFormData((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!validateCompleteForm(e)) return;
    setIsSubmitting(true);
    onSubmit({
      ...formData,
      purok: assignedPurok || formData.purok,
      category: 'infantfeeding',
      id: initialData?.id || Date.now(),
      synced: initialData?.synced ?? false,
      created_at: initialData?.created_at || new Date().toISOString(),
      status: initialData?.status || 'pending',
      gps_lat: currentLocation?.lat || initialData?.gps_lat || '',
      gps_lng: currentLocation?.lng || initialData?.gps_lng || '',
    });
    setIsSubmitting(false);
  };

  const feedingFields = [
    { key: 'feeding_1_week', label: '1 Linggo (1 Week)' },
    { key: 'feeding_1_month', label: '1 Buwan (1 Month)' },
    { key: 'feeding_2_month', label: '2 Buwan (2 Months)' },
    { key: 'feeding_3_month', label: '3 Buwan (3 Months)' },
    { key: 'feeding_4_month', label: '4 Buwan (4 Months)' },
    { key: 'feeding_5_month', label: '5 Buwan (5 Months)' },
    { key: 'feeding_6_month', label: '6 Buwan (6 Months)' },
    { key: 'feeding_7_month', label: '7 Buwan (7 Months)' },
    { key: 'feeding_8_month', label: '8 Buwan (8 Months)' },
  ];

  const selectInfantFeedingSuggestion = (suggestion, selectedField) => {
    setFormData((previous) => {
      const updates = buildPersonAutofillUpdates({
        records: suggestion.records || [suggestion.record].filter(Boolean),
        selectedName: suggestion.name,
        selectedField,
        category: 'infantfeeding',
        currentFormData: previous,
        assignedPurok,
      });
      feedingFields.forEach(({ key }) => {
        if (updates[key]) updates[key] = normalizeFeedingMethod(updates[key]);
      });
      return { ...previous, ...updates };
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      onInvalidCapture={(event) => highlightIncompleteFormControls(event.currentTarget)}
      onChangeCapture={(event) => {
        event.target.setCustomValidity('');
        updateVisibleFormValidation(event.currentTarget);
      }}
      className="category-record-form space-y-4"
    >
      <FormValidationStyles />
      <p className="text-xs text-gray-500">Fill in every text, number, date, and selection field before saving. Photos are optional.</p>
      <p className="text-xs font-bold text-violet-800 uppercase tracking-wide">
        Edad ng Sanggol sa Pagbisita — Paraan ng Pagpapakain o Pagpapainom
      </p>

      <PurokField
        value={formData.purok}
        onChange={(value) => updateField('purok', value)}
        assignedPurok={assignedPurok}
        className={fieldClass}
      />
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Date of Visit *</label>
        <input
          type="date"
          required
          max={today}
          value={formData.visit_date}
          onChange={(event) => updateField('visit_date', event.target.value)}
          className={fieldClass}
        />
      </div>
      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Pangalan ng Nanay *</label>
        <NameAutocompleteInput
          value={formData.mother_name}
          onChange={(value) => updateField('mother_name', withoutDigits(value))}
          onSelect={(suggestion) => selectInfantFeedingSuggestion(suggestion, 'mother_name')}
          suggestions={nameSuggestions}
          required
          className={fieldClass}
          placeholder="Hal. Maria Santos"
        />
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Pangalan ng Bata *</label>
        <NameAutocompleteInput
          value={formData.child_name}
          onChange={(value) => updateField('child_name', withoutDigits(value))}
          onSelect={(suggestion) => selectInfantFeedingSuggestion(suggestion, 'child_name')}
          suggestions={nameSuggestions}
          required
          className={fieldClass}
          placeholder="Hal. Juan Santos"
        />
      </div>

      <div className="space-y-3 bg-violet-50 rounded-xl p-4 border border-violet-200">
        <p className="text-xs font-semibold text-violet-900">Feeding method at each visit age</p>
        <p className="text-xs text-violet-800">E — Exclusive Breastfeeding | M — Mixed Feeding | N — Not Breastfeeding</p>
        {feedingFields.map(({ key, label }) => (
          <div key={key}>
            <label className="block text-sm font-semibold text-gray-700 mb-2">{label} *</label>
            <select
              required
              value={formData[key]}
              onChange={(e) => updateField(key, e.target.value)}
              className={fieldClass}
            >
              <option value="" disabled>Select feeding method</option>
              {FEEDING_METHODS.map((method) => (
                <option key={method.value || `blank-${key}`} value={method.value}>{method.label}</option>
              ))}
            </select>
          </div>
        ))}
      </div>

      <div>
        <label className="block text-sm font-semibold text-gray-700 mb-2">Notes (optional)</label>
        <textarea data-optional="true" rows="3" value={formData.notes} onChange={(e) => updateField('notes', e.target.value)} className={fieldClass} placeholder="Hal. Karagdagang obserbasyon" />
      </div>
      {showPhotoCapture && (
        <OptionalPhotoField
          value={formData.photo_url}
          onChange={(photo) => updateField('photo_url', photo)}
          color="purple"
        />
      )}
      <InfantFeedingNotes />

      <div className="flex gap-3 pt-2">
        <button type="submit" disabled={isSubmitting} className="flex-1 bg-gradient-to-r from-violet-500 to-purple-600 text-white py-3 rounded-lg font-bold disabled:opacity-50">
          {isSubmitting ? 'Saving...' : initialData ? 'Update Record' : 'Save Record'}
        </button>
        <CancelConfirmationButton type="button" onConfirm={onCancel} hasData={hasFormData} className="px-6 bg-gray-100 text-gray-700 py-3 rounded-lg font-bold">
          Cancel
        </CancelConfirmationButton>
      </div>
    </form>
  );
};

// Export form selector
export const getCategoryForm = (category) => {
  const forms = {
    'residents': ResidentsForm,
    'environmental': EnvironmentalSanitationForm,
    'infantfeeding': InfantFeedingForm,
    'lactatingwoman': LactatingWomanForm,
    'pregnantwoman': PregnantWomanForm,
    'monthlynatal': MonthlyNatalityForm,
    // 'monthlyreport': No form needed
  };
  return forms[category] || ResidentsForm;
};

export default {
  EnvironmentalSanitationForm,
  ResidentsForm,
  PregnantWomanForm,
  LactatingWomanForm,
  InfantFeedingForm,
  MonthlyNatalityForm,
  getCategoryForm
};