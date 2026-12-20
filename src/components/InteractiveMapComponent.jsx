import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MapContainer, TileLayer, Marker, Polygon, Popup, Tooltip, ZoomControl, useMapEvents } from 'react-leaflet';
import { divIcon } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Baby,
  CheckCircle2,
  Droplets,
  FileDown,
  Heart,
  HeartPulse,
  Home,
  Info,
  MapPin,
  Minus,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Utensils,
  Users,
  X,
} from 'lucide-react';
import { calculateWhoGrowthStatuses } from '../utils/childGrowth';
import { normalizeEnvironmentalPurokName, normalizePurokName, PUROK_OPTIONS } from '../utils/purok';
import { ADMIN_CARD_LIFT_CLASSES } from '../utils/nutriGridTheme';
import { getDominantNutritionIntervention } from '../utils/nutritionIntervention';
import { filterRecordsByMonth } from '../utils/monthFilter';
import {
  buildNutritionComparisonSummary,
  buildWashComparisonSummary,
  formatMonthComparisonLabel,
  getSummaryMonthKeys,
  getSummaryPdfPageBreaks,
  rankMapSummary,
} from '../utils/mapSummary';
import MonthYearPicker from './MonthYearPicker';

const COLORS = {
  green: '#22c55e',
  yellow: '#eab308',
  red: '#ef4444',
  orange: '#f97316',
  pink: '#ec4899',
  violet: '#a855f7',
  maroon: '#7c2d12',
  purple: '#9333ea',
  brown: '#78350f',
  blue: '#3b82f6',
  black: '#000000',
  gray: '#6b7280',
};

const POPUP_CATEGORY_ICONS = {
  green: Baby,
  yellow: AlertTriangle,
  red: AlertTriangle,
  orange: AlertTriangle,
  pink: Heart,
  violet: Heart,
  maroon: Baby,
  purple: Utensils,
  brown: Baby,
  blue: Home,
  black: Droplets,
  gray: Home,
};

function tintColor(color, opacity = 0.12) {
  const value = Number.parseInt(color.slice(1), 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${opacity})`;
}

const ALAWIHAO_CENTERS = [
  [14.1093473, 122.9291014],
  [14.1102473, 122.9297514],
  [14.1102473, 122.9284514],
  [14.1093473, 122.9304014],
  [14.1093473, 122.9278014],
  [14.1084473, 122.9297514],
  [14.1084473, 122.9284514],
  [14.1108973, 122.9304014],
  [14.1108973, 122.9278014],
  [14.1077973, 122.9291014],
];

const PUROK_BOUNDARY_COLORS = [
  { fill: '#EFF7DF', border: '#83A84F' },
  { fill: '#DDEBC3', border: '#799B42' },
  { fill: '#C9E7F5', border: '#5D9FBE' },
  { fill: '#B7CBE6', border: '#607DAF' },
  { fill: '#E7C3DD', border: '#A96C9A' },
  { fill: '#C4EEF2', border: '#55A9B2' },
  { fill: '#B8C2F3', border: '#6575C0' },
  { fill: '#F5CFE3', border: '#C16C99' },
  { fill: '#F4B6D2', border: '#B94E80' },
  { fill: '#F8EAB7', border: '#B59638' },
];

function buildIllustrativePurokBoundaries() {
  const points = ALAWIHAO_CENTERS.map(([lat, lng]) => [lng, lat]);
  const longitudes = points.map(([lng]) => lng);
  const latitudes = points.map(([, lat]) => lat);
  const paddingLng = 0.00115;
  const paddingLat = 0.00105;
  const bounds = [
    [Math.min(...longitudes) - paddingLng, Math.min(...latitudes) - paddingLat],
    [Math.max(...longitudes) + paddingLng, Math.min(...latitudes) - paddingLat],
    [Math.max(...longitudes) + paddingLng, Math.max(...latitudes) + paddingLat],
    [Math.min(...longitudes) - paddingLng, Math.max(...latitudes) + paddingLat],
  ];

  return points.map(([x, y], index) => {
    let polygon = bounds;
    points.forEach(([otherX, otherY], otherIndex) => {
      if (otherIndex === index || !polygon.length) return;
      const a = 2 * (otherX - x);
      const b = 2 * (otherY - y);
      const c = otherX * otherX + otherY * otherY - x * x - y * y;
      const clipped = [];
      polygon.forEach((point, pointIndex) => {
        const next = polygon[(pointIndex + 1) % polygon.length];
        const value = a * point[0] + b * point[1] - c;
        const nextValue = a * next[0] + b * next[1] - c;
        const inside = value <= 0;
        const nextInside = nextValue <= 0;
        if (inside) clipped.push(point);
        if (inside !== nextInside) {
          const ratio = value / (value - nextValue);
          clipped.push([
            point[0] + ratio * (next[0] - point[0]),
            point[1] + ratio * (next[1] - point[1]),
          ]);
        }
      });
      polygon = clipped;
    });
    return polygon.map(([lng, lat]) => [lat, lng]);
  });
}

const ILLUSTRATIVE_PUROK_BOUNDARIES = buildIllustrativePurokBoundaries();

const LANDMARKS = [
  {
    name: 'Alawihao Elementary School',
    position: [14.1096995, 122.9303074],
  },
];

const COLOR_CATEGORIES = [
  { key: 'green', label: 'Normal weight / length / height' },
  { key: 'yellow', label: 'Underweight / stunted / wasted' },
  { key: 'red', label: 'Severely underweight / stunted / wasted' },
  { key: 'orange', label: 'Overweight / obese' },
  { key: 'pink', label: 'Pregnant women' },
  { key: 'violet', label: 'Lactating women' },
  { key: 'maroon', label: 'Exclusive breastfeeding' },
  { key: 'purple', label: 'Complementary feeding' },
  { key: 'brown', label: 'Infants 0–11 months' },
  { key: 'blue', label: 'Households with more than 5 members' },
  { key: 'black', label: 'No potable water source' },
  { key: 'gray', label: 'No sanitary toilet' },
];

const unwrap = (record) => record?._raw || record || {};

function getRecordMonthDate(record, fields) {
  const raw = unwrap(record);
  return fields
    .map((field) => raw[field] ?? record?.[field])
    .find((value) => value && !['—', '-'].includes(String(value).trim()));
}

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

function filterMapDatasetsByMonth(datasets, month) {
  return {
    households: filterRecordsByMonth(
      datasets.households,
      month,
      (record) => getRecordMonthDate(record, ['visit_date', 'last_visit', 'lastVisit', 'created_at'])
    ),
    pregnant: filterRecordsByMonth(
      datasets.pregnant,
      month,
      (record) => getRecordMonthDate(record, ['date_of_registration', 'dateRegistration', 'created_at'])
    ),
    lactating: filterRecordsByMonth(
      datasets.lactating,
      month,
      (record) => getRecordMonthDate(record, ['date_of_registration', 'dateRegistration', 'created_at'])
    ),
    feeding: filterRecordsByMonth(
      datasets.feeding,
      month,
      (record) => getRecordMonthDate(record, ['visit_date', 'date_of_visit', 'visitDate', 'created_at'])
    ),
    environmental: filterRecordsByMonth(
      datasets.environmental,
      month,
      (record) => getRecordMonthDate(record, ['visit_date', 'date_of_visit', 'created_at'])
    ),
    natality: filterRecordsByMonth(
      datasets.natality,
      month,
      (record) => getRecordMonthDate(record, ['dow', 'month', 'created_at'])
    ),
  };
}

function toBoolean(value) {
  if (value === true || value === 1 || value === '1') return true;
  if (value === false || value === 0 || value === '0') return false;
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return null;
}

function hasRecordedStatus(value) {
  const status = String(value || '').trim().toLowerCase();
  return status !== '' && !['—', '-', 'n/a', 'na'].includes(status);
}

function normalizeGrowthStatus(value) {
  const status = String(value || '').trim().toLowerCase();
  const abbreviations = {
    n: 'normal',
    uw: 'underweight',
    st: 'stunted',
    w: 'wasted',
    suw: 'severely underweight',
    sst: 'severely stunted',
    sw: 'severely wasted',
    ow: 'overweight',
    ob: 'obese',
  };
  return abbreviations[status] || status;
}

function numericCount(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  const count = Number(value);
  return Number.isFinite(count) && count >= 0 ? count : null;
}

function normalizeMapPurokName(value) {
  const normalized = normalizeEnvironmentalPurokName(value);
  if (!normalized) return normalizePurokName(value);
  return normalized.replace(/[AB]$/, '');
}

function getChildKey(record, index) {
  const raw = unwrap(record);
  const birthDate = raw.dob || '';
  const childName = raw.child_name || raw.name_of_child || '';
  const childKey = birthDate && childName
    ? `${birthDate}:${childName.toLowerCase()}`
    : String(record.id ?? `${raw.dow || ''}:${index}`);
  return `${normalizeMapPurokName(raw.purok) || ''}:${childKey}`;
}

function getNutritionClassification(record) {
  const raw = unwrap(record);
  const sex = String(raw.sex || '').trim().toLowerCase();
  const calculated = calculateWhoGrowthStatuses({
    sex: sex === 'male' ? 'boys' : sex === 'female' ? 'girls' : sex,
    birthday: raw.dob,
    weighingDate: raw.dow,
    weightKg: raw.weight_kg ?? raw.wt_kg,
    lengthCm: raw.length_cm,
    heightCm: raw.height_cm ?? raw.ht_cm,
  });
  const storedStatuses = [raw.w_a, raw.h_a, raw.w_l_h];
  const calculatedStatuses = [calculated.w_a, calculated.h_a, calculated.w_l_h];
  const statuses = storedStatuses.map((status, index) =>
    hasRecordedStatus(status) ? status : calculatedStatuses[index]
  ).map(normalizeGrowthStatus)
    .map((status) => ['—', '-', 'n/a', 'na'].includes(status) ? '' : status);
  const recordedStatuses = statuses.filter(Boolean);
  if (!recordedStatuses.length) return null;

  const severelyUnderweight = statuses.includes('severely underweight');
  const underweight = statuses.includes('underweight');
  const severelyStunted = statuses.includes('severely stunted');
  const stunted = statuses.includes('stunted');
  const severelyWasted = statuses.includes('severely wasted');
  const wasted = statuses.includes('wasted');
  const overweight = statuses.includes('overweight');
  const obese = statuses.includes('obese');
  const critical =
    severelyUnderweight || severelyStunted || severelyWasted;
  const atRisk =
    underweight ||
    stunted ||
    wasted ||
    overweight ||
    obese ||
    statuses.includes('high weight-for-age') ||
    statuses.includes('at risk of overweight');

  return {
    statuses,
    normal: recordedStatuses.every((status) => status === 'normal'),
    critical,
    atRisk: !critical && atRisk,
    underweight,
    severelyUnderweight,
    stunted,
    severelyStunted,
    wasted,
    severelyWasted,
    overweight,
    obese,
  };
}

function makePurokStats(name, datasets) {
  const recordsForPurok = (records) =>
    records.filter((record) => normalizeMapPurokName(record.purok) === name);
  const residents = recordsForPurok(datasets.households);
  const children = recordsForPurok(datasets.natality);
  const pregnant = recordsForPurok(datasets.pregnant);
  const lactating = recordsForPurok(datasets.lactating);
  const feeding = recordsForPurok(datasets.feeding);
  const wash = recordsForPurok(datasets.environmental);
  const latestWashRecord = wash.reduce((latest, record) => {
    const raw = unwrap(record);
    const latestRaw = latest ? unwrap(latest) : null;
    return !latest || String(raw.visit_date || raw.created_at || '') >
      String(latestRaw.visit_date || latestRaw.created_at || '')
      ? record
      : latest;
  }, null);

  const latestChildRecords = new Map();
  children.forEach((record, index) => {
    const raw = unwrap(record);
    const key = getChildKey(record, index);
    const current = latestChildRecords.get(key);
    const visitDate = raw.dow || '';
    if (!current || visitDate > current.visitDate) {
      latestChildRecords.set(key, { record, raw, visitDate });
    }
  });

  const stats = {
    children: latestChildRecords.size,
    classifiedChildren: 0,
    normal: 0,
    normalRate: null,
    atRisk: 0,
    criticallyMalnourished: 0,
    underweightStuntedWasted: 0,
    overweightObese: 0,
    underweight: 0,
    severelyUnderweight: 0,
    stunted: 0,
    severelyStunted: 0,
    wasted: 0,
    severelyWasted: 0,
    overweight: 0,
    obese: 0,
    pregnant: pregnant.length,
    lactating: lactating.length,
    exclusiveBreastfeeding: 0,
    complementaryFeeding: 0,
    infants: feeding.length,
    largeFamilies: 0,
    noPotableWater: 0,
    noSanitaryToilets: 0,
    washRecords: wash.length,
    households: residents.length,
    population: 0,
    families: numericCount(
      latestWashRecord
        ? unwrap(latestWashRecord).total_families ?? latestWashRecord.totalFamilies
        : null
    ) ?? 0,
    categoryCounts: {
      green: 0,
      yellow: 0,
      red: 0,
      orange: 0,
      pink: pregnant.length,
      violet: lactating.length,
      maroon: 0,
      purple: 0,
      brown: feeding.length,
      blue: 0,
    },
  };

  latestChildRecords.forEach(({ record, raw }) => {
    const classification = getNutritionClassification(record);
    if (!classification) return;
    stats.classifiedChildren += 1;
    if (classification.critical) stats.categoryCounts.red += 1;
    else if (classification.overweight || classification.obese) stats.categoryCounts.orange += 1;
    else if (classification.atRisk) stats.categoryCounts.yellow += 1;
    else if (classification.normal) stats.categoryCounts.green += 1;
    if (classification.normal) stats.normal += 1;
    if (classification.critical) stats.criticallyMalnourished += 1;
    else if (classification.atRisk) stats.atRisk += 1;
    if (
      !classification.critical &&
      (classification.underweight || classification.stunted || classification.wasted)
    ) stats.underweightStuntedWasted += 1;
    if (classification.overweight || classification.obese) stats.overweightObese += 1;
    if (classification.underweight) stats.underweight += 1;
    if (classification.severelyUnderweight) stats.severelyUnderweight += 1;
    if (classification.stunted) stats.stunted += 1;
    if (classification.severelyStunted) stats.severelyStunted += 1;
    if (classification.wasted) stats.wasted += 1;
    if (classification.severelyWasted) stats.severelyWasted += 1;
    if (classification.overweight) stats.overweight += 1;
    if (classification.obese) stats.obese += 1;
  });
  if (stats.classifiedChildren > 0) {
    stats.normalRate = (stats.normal / stats.classifiedChildren) * 100;
  }

  feeding.forEach((record) => {
    const raw = unwrap(record);
    const values = [
      raw.feeding_1_week,
      raw.feeding_1_month,
      raw.feeding_2_month,
      raw.feeding_3_month,
      raw.feeding_4_month,
      raw.feeding_5_month,
      raw.feeding_6_month,
      raw.feeding_7_month,
      raw.feeding_8_month,
      record.week1,
      record.month1,
      record.month2,
      record.month3,
      record.month4,
      record.month5,
      record.month6,
      record.month7,
      record.month8,
    ].map((value) => String(value || '').trim().toLowerCase());
    if (values.some((value) => ['e', 'ebf'].includes(value) || value.includes('exclusive'))) {
      stats.exclusiveBreastfeeding += 1;
      stats.categoryCounts.maroon += 1;
    }
    if (
      values.some((value) =>
        ['m', 'mixed'].includes(value) || value.includes('complementary')
      )
    ) {
      stats.complementaryFeeding += 1;
      stats.categoryCounts.purple += 1;
    }
  });

  wash.forEach((record) => {
    const raw = unwrap(record);
    if (toBoolean(raw.toilet_not_sanitary) === true) stats.noSanitaryToilets += 1;
    if (toBoolean(raw.without_potable_water) === true) stats.noPotableWater += 1;
  });

  residents.forEach((record) => {
    const raw = unwrap(record);
    const members = numericCount(raw.total_members ?? record.members);
    if (members !== null) {
      stats.population += members;
      if (members > 5) {
        stats.largeFamilies += 1;
        stats.categoryCounts.blue += 1;
      }
    }
  });

  const reportedHouseholds = numericCount(
    latestWashRecord
      ? unwrap(latestWashRecord).total_hh ?? latestWashRecord.totalHH
      : null
  );
  if (reportedHouseholds !== null) stats.households = reportedHouseholds;

  stats.categoryMarkers = COLOR_CATEGORIES
    .filter(({ key }) => (stats.categoryCounts[key] || 0) > 0)
    .map(({ key, label }) => ({
      key,
      label,
      color: COLORS[key],
      count: stats.categoryCounts[key],
    }));

  return stats;
}

function createPurokSummaryIcon(markers, size) {
  const total = markers.reduce((sum, marker) => sum + marker.count, 0);
  let startAngle = 0;
  const slices = markers.map((marker) => {
    const endAngle = startAngle + (marker.count / total) * 360;
    const slice = `${marker.color} ${startAngle}deg ${endAngle}deg`;
    startAngle = endAngle;
    return slice;
  });
  const badgeSize = 20;
  const radius = size * 0.9;
  const canvasSize = Math.ceil(size + radius * 2 + badgeSize);
  const center = canvasSize / 2;
  const iconForCategory = (key) => {
    if (key === 'pink') {
      return '<circle cx="8" cy="3" r="2" fill="#fff"/><path d="M7 6h2.5a3 3 0 0 1 3 3v1.5a2.5 2.5 0 0 1-2.5 2.5H9v2H6.5v-4h3V9H7V6Z" fill="#fff"/><path d="M9.5 9.5a2.5 2.5 0 0 1 2.5 2.5" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/>';
    }
    if (key === 'violet' || key === 'maroon') {
      return '<circle cx="6" cy="3" r="2" fill="#fff"/><circle cx="10.5" cy="9.5" r="1.7" fill="#fff"/><path d="M3 14v-2a3 3 0 0 1 3-3h1l2 2-1.5 1.5L9 15H6l-1.5-2V15H3Z" fill="#fff"/><path d="M7 8.5c1.8-1 4.5-.2 5 1.8" fill="none" stroke="#fff" stroke-width="1.4" stroke-linecap="round"/>';
    }
    if (key === 'brown' || key === 'purple') {
      return '<circle cx="8" cy="5" r="3" fill="#fff"/><path d="M3.5 14a4.5 4.5 0 0 1 9 0v1h-9v-1Z" fill="#fff"/><circle cx="5" cy="5" r=".6" fill="' + COLORS.brown + '"/><circle cx="11" cy="5" r=".6" fill="' + COLORS.brown + '"/>';
    }
    if (key === 'blue') {
      return '<circle cx="5" cy="5" r="2" fill="#fff"/><circle cx="11" cy="5" r="2" fill="#fff"/><circle cx="8" cy="3.5" r="2" fill="#fff"/><path d="M1.5 14a3.5 3.5 0 0 1 7 0v1h-7v-1Zm6 1v-1a3.5 3.5 0 0 1 7 0v1h-7Z" fill="#fff"/>';
    }
    if (key === 'black') {
      return '<path d="M8 1.5S3.5 7 3.5 10.2a4.5 4.5 0 0 0 9 0C12.5 7 8 1.5 8 1.5Z" fill="#fff"/><path d="M6 10.5a2.2 2.2 0 0 0 2.2 2.2" fill="none" stroke="' + COLORS.black + '" stroke-width="1.2" stroke-linecap="round"/>';
    }
    if (key === 'gray') {
      return '<path d="M4 2h7v4H4zM5 6v2h5V6m-5 2v3a3 3 0 0 0 6 0V8" fill="none" stroke="#fff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    return '<circle cx="8" cy="3.7" r="2.2" fill="#fff"/><path d="M4.2 14.3v-2.1c0-2 1.6-3.6 3.8-3.6s3.8 1.6 3.8 3.6v2.1H9.9v-2.1c0-1-.7-1.8-1.9-1.8s-1.9.8-1.9 1.8v2.1z" fill="#fff"/>';
  };
  const badges = markers.map((marker, index) => {
    const angle = (-90 + (360 * index) / markers.length) * (Math.PI / 180);
    const left = center + Math.cos(angle) * radius - badgeSize / 2;
    const top = center + Math.sin(angle) * radius - badgeSize / 2;
    return `<span title="${marker.label}: ${marker.count}" style="position:absolute;left:${left}px;top:${top}px;display:grid;place-items:center;width:${badgeSize}px;height:${badgeSize}px;border:1px solid #fff;border-radius:50%;background:${marker.color};box-shadow:0 1px 3px rgba(15,23,42,.35)">
      <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">${iconForCategory(marker.key)}</svg>
    </span>`;
  }).join('');
  return divIcon({
    className: 'nutrigrid-map-summary',
    html: `<div aria-hidden="true" style="position:relative;width:${canvasSize}px;height:${canvasSize}px">
      <div style="position:absolute;left:${center - size / 2}px;top:${center - size / 2}px;width:${size}px;height:${size}px;border:2px solid #fff;border-radius:50%;background:conic-gradient(${slices.join(',')});box-shadow:0 2px 5px rgba(15,23,42,.45)"></div>
      ${badges}
    </div>`,
    iconSize: [canvasSize, canvasSize],
    iconAnchor: [center, center],
    popupAnchor: [0, -center],
    tooltipAnchor: [0, -center],
  });
}

function createLandmarkIcon() {
  return divIcon({
    className: 'nutrigrid-map-landmark',
    html: '<div style="display:flex;align-items:center;gap:5px;width:max-content;border:1px solid #cbd5e1;border-radius:8px;background:#fff;padding:5px 8px;color:#1e293b;font:600 12px/1.2 system-ui;box-shadow:0 2px 5px rgba(15,23,42,.25)"><span aria-hidden="true">🏫</span><span>Alawihao Elementary School</span></div>',
    iconSize: [230, 30],
    iconAnchor: [115, 15],
    popupAnchor: [0, -15],
  });
}

function MapZoomTracker({ onZoomChange }) {
  useMapEvents({
    zoomend(event) {
      onZoomChange(event.target.getZoom());
    },
  });
  return null;
}

function MapColorKeyDismiss({ onMapClick }) {
  useMapEvents({
    click(event) {
      const target = event.originalEvent?.target;
      if (target instanceof Element && target.closest('[data-map-key], [data-map-key-toggle]')) return;
      onMapClick();
    },
  });
  return null;
}

const InteractiveMapComponent = ({
  darkMode = false,
  households = [],
  pregnantWomenData = [],
  lactatingWomenData = [],
  infantFeedingData = [],
  environmentalSanitationData = [],
  natalityData = [],
  dataStatus = 'loading',
  highlightedPuroks = [],
}) => {
  const [mapMode, setMapMode] = useState('nutritional');
  const [mapZoom, setMapZoom] = useState(17);
  const [showMapColorKey, setShowMapColorKey] = useState(true);
  const [selectedPurokId, setSelectedPurokId] = useState(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [mapMonth, setMapMonth] = useState(currentMonthKey);
  const [comparisonMonth, setComparisonMonth] = useState('');
  const [summaryZoom, setSummaryZoom] = useState(60);
  const [summaryExporting, setSummaryExporting] = useState(false);
  const [summaryExportError, setSummaryExportError] = useState('');
  const summaryContentRef = useRef(null);
  const summaryScrollRef = useRef(null);
  const summaryTableContainerRef = useRef(null);
  const selectMapMonth = (month) => {
    if (!month) return;
    if (month === comparisonMonth) setComparisonMonth(mapMonth);
    setMapMonth(month);
    setSummaryExportError('');
  };
  useEffect(() => {
    if (!summaryOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [summaryOpen]);

  const highlightedPurokNames = useMemo(
    () => new Set(highlightedPuroks.map(normalizeMapPurokName).filter(Boolean)),
    [highlightedPuroks]
  );
  const panelClass = darkMode ? 'bg-[#26263B] border-[#333348]' : 'bg-white border-gray-200';
  const mapLegendClass = darkMode
    ? 'bg-[#26263B] border-[#333348]'
    : 'border-white/60 bg-white/35 shadow-sm backdrop-blur-md';
  const primaryTextClass = darkMode ? 'text-white' : 'text-gray-900';
  const secondaryTextClass = darkMode ? 'text-slate-300' : 'text-gray-600';
  const mapCardClass = darkMode
    ? 'bg-[#302338] border-[#67445F]'
    : 'border-white/60 bg-white/15 shadow-sm backdrop-blur-sm';
  const mapCardTextClass = darkMode ? 'text-[#FCE7F3]' : 'text-gray-900';
  const mapCardMutedTextClass = darkMode ? 'text-pink-200' : 'text-gray-600';

  const allDatasets = useMemo(() => ({
    households,
    pregnant: pregnantWomenData,
    lactating: lactatingWomenData,
    feeding: infantFeedingData,
    environmental: environmentalSanitationData,
    natality: natalityData,
  }), [
    households,
    pregnantWomenData,
    lactatingWomenData,
    infantFeedingData,
    environmentalSanitationData,
    natalityData,
  ]);
  const datasets = useMemo(
    () => filterMapDatasetsByMonth(allDatasets, mapMonth),
    [allDatasets, mapMonth]
  );

  const puroks = useMemo(
    () =>
      PUROK_OPTIONS.map((name, index) => {
        const stats = makePurokStats(name, datasets);
        const [lat, lng] = ALAWIHAO_CENTERS[index];
        return {
          id: index + 1,
          name,
          lat,
          lng,
          stats,
        };
      }),
    [datasets]
  );
  const totals = puroks.reduce(
    (sum, purok) => ({
      households: sum.households + purok.stats.households,
      population: sum.population + purok.stats.population,
      families: sum.families + purok.stats.families,
      children: sum.children + purok.stats.children,
      normal: sum.normal + purok.stats.normal,
      atRisk: sum.atRisk + purok.stats.atRisk,
      criticallyMalnourished: sum.criticallyMalnourished + purok.stats.criticallyMalnourished,
    }),
    { households: 0, population: 0, families: 0, children: 0, normal: 0, atRisk: 0, criticallyMalnourished: 0 }
  );
  const washTotals = puroks.reduce(
    (summary, { stats }) => ({
      records: summary.records + stats.washRecords,
      households: summary.households + stats.households,
      noPotableWater: summary.noPotableWater + stats.noPotableWater,
      noSanitaryToilets: summary.noSanitaryToilets + stats.noSanitaryToilets,
    }),
    { records: 0, households: 0, noPotableWater: 0, noSanitaryToilets: 0 }
  );
  const summaryView = mapMode === 'wash' ? 'wash' : 'nutrition';
  const summaryMonthKeys = useMemo(
    () => getSummaryMonthKeys(mapMonth, comparisonMonth),
    [mapMonth, comparisonMonth]
  );
  const monthTables = useMemo(
    () => summaryMonthKeys.map((month) => {
      const monthDatasets = filterMapDatasetsByMonth(allDatasets, month);
      return {
        key: month,
        label: formatMonthLabel(month).toUpperCase(),
        rows: rankMapSummary(
          PUROK_OPTIONS.map((name) => ({
            name,
            stats: makePurokStats(name, monthDatasets),
          })),
          summaryView
        ),
      };
    }),
    [allDatasets, summaryMonthKeys, summaryView]
  );
  const hasMonthComparison = monthTables.length === 2;
  const comparisonLabel = hasMonthComparison
    ? formatMonthComparisonLabel(summaryMonthKeys[0], summaryMonthKeys[1])
    : formatMonthLabel(mapMonth).toUpperCase();
  const comparisonPeriod = hasMonthComparison
    ? summaryMonthKeys[0].slice(0, 4) === summaryMonthKeys[1].slice(0, 4)
      ? `${formatMonthLabel(summaryMonthKeys[0]).replace(/ \d{4}$/, '')} to ${formatMonthLabel(summaryMonthKeys[1])}`
      : `${formatMonthLabel(summaryMonthKeys[0])} to ${formatMonthLabel(summaryMonthKeys[1])}`
    : formatMonthLabel(mapMonth);
  const summaryTitle = `${mapMode === 'wash' ? 'WASH' : 'Nutrition'} Summary · ${comparisonLabel}`;
  const summaryParagraphs = summaryView === 'wash'
    ? buildWashComparisonSummary(comparisonPeriod, monthTables[monthTables.length - 1].rows)
    : buildNutritionComparisonSummary(comparisonPeriod, monthTables[monthTables.length - 1].rows);
  const markerSize = Math.min(46, Math.max(34, 34 + (mapZoom - 15) * 3));
  const selectedPurok = puroks.find(({ id }) => id === selectedPurokId);
  const selectedPurokBoundary = selectedPurok
    ? PUROK_BOUNDARY_COLORS[selectedPurok.id - 1]
    : null;

  useEffect(() => {
    if (!highlightedPurokNames.size) return;
    setMapMode('nutritional');
    const highlightedName = PUROK_OPTIONS.find((name) => highlightedPurokNames.has(name));
    setSelectedPurokId(highlightedName ? PUROK_OPTIONS.indexOf(highlightedName) + 1 : null);
  }, [highlightedPurokNames]);
  const selectedWashMarkers = selectedPurok
    ? [
        { key: 'black', label: 'Without potable water source', color: COLORS.black, count: selectedPurok.stats.noPotableWater },
        { key: 'gray', label: 'Without sanitary toilet', color: COLORS.gray, count: selectedPurok.stats.noSanitaryToilets },
      ].filter((marker) => marker.count > 0)
    : [];
  const selectedVisibleMarkers = selectedPurok
    ? mapMode === 'nutritional' ? selectedPurok.stats.categoryMarkers : selectedWashMarkers
    : [];
  const dominantNutritionIntervention = selectedPurok
    ? getDominantNutritionIntervention(selectedPurok.stats)
    : null;

  const exportSummaryPdf = async () => {
    const content = summaryContentRef.current;
    if (!content) throw new Error('The summary is not ready to export.');

    const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
      import('html2canvas'),
      import('jspdf'),
    ]);
    const exportClone = content.cloneNode(true);
    exportClone.querySelectorAll('[data-summary-zoom]').forEach((table) => {
      table.style.zoom = '1';
    });
    exportClone.style.position = 'fixed';
    exportClone.style.left = '0';
    exportClone.style.top = '0';
    exportClone.style.zIndex = '-1';
    exportClone.style.width = 'max-content';
    exportClone.style.minWidth = '0';
    exportClone.querySelectorAll('.overflow-x-auto').forEach((container) => {
      container.style.width = 'max-content';
      container.style.maxWidth = 'none';
      container.style.overflow = 'visible';
    });
    document.body.appendChild(exportClone);

    try {
      const canvas = await html2canvas(exportClone, {
        backgroundColor: '#ffffff',
        scale: 2,
        width: exportClone.scrollWidth,
        height: exportClone.scrollHeight,
        windowWidth: Math.max(window.innerWidth, exportClone.scrollWidth),
        windowHeight: Math.max(window.innerHeight, exportClone.scrollHeight),
      });
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a3' });
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const canvasScale = canvas.width / exportClone.scrollWidth;
      const preferredBreaks = Array.from(
        exportClone.querySelectorAll('[data-summary-pdf-section]')
      ).flatMap((section, index, sections) => {
        const bounds = section.getBoundingClientRect();
        const rootTop = exportClone.getBoundingClientRect().top;
        const top = Math.round((bounds.top - rootTop) * canvasScale);
        const bottom = Math.round((bounds.bottom - rootTop) * canvasScale);
        return [...(index > 0 ? [top] : []), bottom];
      });
      const rowBreaks = Array.from(exportClone.querySelectorAll('tr')).map((row) => {
        const bounds = row.getBoundingClientRect();
        return Math.round((bounds.bottom - exportClone.getBoundingClientRect().top) * canvasScale);
      });
      const pageBreaks = getSummaryPdfPageBreaks(
        canvas.height,
        pageHeight * canvas.width / pageWidth,
        preferredBreaks,
        rowBreaks
      );
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      const pageCanvasContext = pageCanvas.getContext('2d');
      if (!pageCanvasContext) throw new Error('Could not prepare PDF page images.');
      let pageStart = 0;

      pageBreaks.forEach((pageEnd, index) => {
        const sliceHeight = Math.min(canvas.height - pageStart, pageEnd - pageStart);
        if (sliceHeight <= 0) return;
        pageCanvas.height = sliceHeight;
        pageCanvasContext.drawImage(
          canvas,
          0,
          pageStart,
          canvas.width,
          sliceHeight,
          0,
          0,
          canvas.width,
          sliceHeight
        );
        if (index > 0) pdf.addPage();
        const sliceImage = pageCanvas.toDataURL('image/png');
        const slicePdfHeight = (sliceHeight * pageWidth) / canvas.width;
        pdf.addImage(sliceImage, 'PNG', 0, 0, pageWidth, slicePdfHeight);
        pageStart += sliceHeight;
      });

      pdf.save(`alawihao-${mapMode}-summary-${summaryMonthKeys.join('-vs-')}.pdf`);
    } finally {
      exportClone.remove();
    }
  };

  const confirmSummaryExport = async () => {
    setSummaryExporting(true);
    setSummaryExportError('');
    try {
      await exportSummaryPdf();
      setSummaryOpen(false);
    } catch (error) {
      console.error('Could not export the map summary:', error);
      setSummaryExportError(`Could not export PDF: ${error.message}`);
    } finally {
      setSummaryExporting(false);
    }
  };

  const nutritionSummary = mapMode === 'nutritional';
  const summaryColumns = nutritionSummary
    ? [
        ['rank', 'Rank'],
        ['purok', 'Purok'],
        ['severe', 'Severely Underweight/Stunted/Wasted'],
        ['underweight', 'Underweight/Stunted/Wasted'],
        ['overweight', 'Overweight/Obese'],
        ['pregnant', 'Pregnant'],
        ['lactating', 'Lactating'],
        ['exclusiveBreastfeeding', 'Exclusive Breastfeeding'],
        ['complementaryFeeding', 'Complementary Feeding'],
        ['infants', 'Infants 0-11 Months'],
        ['largeFamilies', 'Households >5 Members'],
        ['priorityScore', 'Priority Score'],
        ['status', 'Status'],
      ]
    : [
        ['rank', 'Rank'],
        ['purok', 'Purok'],
        ['noPotableWater', 'No Potable Water Source'],
        ['noSanitaryToilets', 'No Sanitary Toilet'],
        ['largeFamilies', 'Households >5 Members'],
        ['priorityScore', 'Priority Score'],
        ['status', 'Status'],
      ];
  const fitSummaryTable = () => {
    const availableWidth = summaryTableContainerRef.current?.clientWidth;
    if (!availableWidth) return;
    const tableWidth = nutritionSummary ? 1900 : 1050;
    setSummaryZoom(Math.max(40, Math.min(120, Math.floor((availableWidth / tableWidth) * 100))));
  };

  return (
    <div className={`space-y-6 rounded-3xl border p-3 backdrop-blur-sm sm:p-5 ${
      darkMode
        ? `border-[#67445F] bg-[#302338] ${ADMIN_CARD_LIFT_CLASSES}`
        : 'border-white/50 bg-white/10 shadow-xl shadow-[#D94E9F]/10'
    }`}>
      <style>{`
        .nutrigrid-map-summary, .nutrigrid-map-landmark { background: transparent; border: 0; }
        .nutrigrid-purok-label {
          padding: 2px 6px;
          border: 1px solid rgba(120, 100, 145, .35);
          border-radius: 9999px;
          background: rgba(255, 255, 255, .88);
          color: #3f3650;
          font: 600 11px/1.35 system-ui, sans-serif;
          box-shadow: 0 1px 3px rgba(15, 23, 42, .16);
        }
      `}</style>
      <div className={`rounded-lg border p-6 ${mapCardClass}`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className={`text-2xl font-bold ${mapCardTextClass}`}>Barangay Alawihao, Daet, Camarines Norte</h2>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <div className="flex gap-2" role="group" aria-label="Map view">
              {[
                ['nutritional', 'Nutrition'],
                ['wash', 'WASH'],
              ].map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={mapMode === mode}
                  onClick={() => {
                    setMapMode(mode);
                    setSelectedPurokId(null);
                  }}
                  className={`min-h-10 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                    mapMode === mode
                      ? 'border-[#D94E9F] bg-gradient-to-r from-[#F0A0D4] to-[#D94E9F] text-white shadow-md'
                      : darkMode
                        ? 'border-[#E9C9E1] bg-gradient-to-r from-[#F5DDF2] to-[#F3D5E9] text-[#713D65] hover:from-[#F1D2EA] hover:to-[#EFCBE0]'
                        : 'border-[#E8C4F0] bg-white text-gray-700 hover:bg-[#FFF5FB]'
                  }`}
                  aria-current={mapMode === mode ? 'true' : undefined}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center">
              <MonthYearPicker
                value={mapMonth}
                onChange={selectMapMonth}
                label="Filter map by month and year"
                includeAllMonths={false}
                compact
                buttonClassName="border-violet-300 text-slate-800"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setSummaryZoom(mapMode === 'nutritional' ? 60 : 100);
                setSummaryExportError('');
                setSummaryOpen(true);
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[#D94E9F] bg-[#D94E9F] px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-[#C63E8E]"
            >
              <FileDown size={16} />
              Generate Summary
            </button>
          </div>
        </div>
        <dl className={`grid grid-cols-3 gap-3 border-t pt-4 text-center ${darkMode ? 'border-[#67445F]' : 'border-gray-200'}`}>
          <div><dd className={`text-xl font-bold ${mapCardTextClass}`}>{totals.population.toLocaleString()}</dd><dt className={`text-xs ${mapCardMutedTextClass}`}>Population</dt></div>
          <div><dd className={`text-xl font-bold ${mapCardTextClass}`}>{totals.households.toLocaleString()}</dd><dt className={`text-xs ${mapCardMutedTextClass}`}>Households</dt></div>
          <div><dd className={`text-xl font-bold ${mapCardTextClass}`}>{totals.families.toLocaleString()}</dd><dt className={`text-xs ${mapCardMutedTextClass}`}>Families</dt></div>
        </dl>
      </div>

      <div className="space-y-5">
        <p className={`text-xs ${secondaryTextClass}`}>
          Purok outlines are illustrative guides based on marker locations, not official surveyed boundaries.
        </p>
        <div>
          <div className={`relative z-0 isolate overflow-hidden rounded-lg border shadow-lg ${panelClass}`}>
            <MapContainer
              center={[14.1093473, 122.9291014]}
              zoom={17}
              minZoom={13}
              maxZoom={19}
              scrollWheelZoom
              touchZoom
              doubleClickZoom={false}
              zoomControl={false}
              style={{ height: 'min(72vh, 760px)', minHeight: '560px', width: '100%' }}
              className="rounded-lg"
            >
              <MapZoomTracker onZoomChange={setMapZoom} />
              <MapColorKeyDismiss onMapClick={() => setShowMapColorKey(false)} />
              <ZoomControl position="topright" />
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution="&copy; OpenStreetMap contributors"
                maxNativeZoom={19}
                maxZoom={19}
              />
              {puroks.map((purok, index) => (
                <Polygon
                  key={`boundary-${purok.id}`}
                  positions={ILLUSTRATIVE_PUROK_BOUNDARIES[index]}
                  pathOptions={{
                    color: PUROK_BOUNDARY_COLORS[index].border,
                    weight: 2,
                    opacity: 0.95,
                    fillColor: PUROK_BOUNDARY_COLORS[index].fill,
                    fillOpacity: 0.52,
                  }}
                >
                  <Tooltip
                    direction="center"
                    permanent
                    className="nutrigrid-purok-label"
                  >
                    {purok.name}
                  </Tooltip>
                </Polygon>
              ))}
              {mapZoom >= 16 && LANDMARKS.map((landmark) => (
                <Marker
                  key={landmark.name}
                  position={landmark.position}
                  icon={createLandmarkIcon()}
                  zIndexOffset={1000}
                >
                  <Popup>{landmark.name}</Popup>
                </Marker>
              ))}
              {puroks.map((purok) => {
                const washMarkers = [
                  { key: 'black', label: 'Without potable water source', color: COLORS.black, count: purok.stats.noPotableWater },
                  { key: 'gray', label: 'Without sanitary toilet', color: COLORS.gray, count: purok.stats.noSanitaryToilets },
                ].filter((marker) => marker.count > 0);
                const visibleMarkers = mapMode === 'nutritional'
                  ? purok.stats.categoryMarkers
                  : washMarkers;
                if (!visibleMarkers.length) return null;
                return (
                  <Marker
                    key={purok.id}
                    position={[purok.lat, purok.lng]}
                    icon={createPurokSummaryIcon(visibleMarkers, markerSize)}
                    eventHandlers={{ click: () => setSelectedPurokId(purok.id) }}
                  />
                );
              })}
            </MapContainer>
            {showMapColorKey ? (
              <section
                aria-label="Map color key"
                data-map-key
                className="pointer-events-auto absolute left-[4%] top-[18%] z-[500] w-[min(270px,30%)] rounded-xl border border-slate-200 bg-white/95 p-4 text-slate-800 shadow-lg backdrop-blur-sm"
              >
                  <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                    {COLOR_CATEGORIES.map(({ key, label }) => (
                      <div key={key} className="flex items-start gap-2 text-xs leading-snug">
                        <span
                          className="mt-0.5 h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: COLORS[key] }}
                        />
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMapColorKey(false)}
                    aria-label="Hide map color key"
                    className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full border border-slate-200 bg-white text-slate-500 shadow hover:bg-slate-100"
                  >
                    <X size={14} />
                  </button>
              </section>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowMapColorKey(true)}
                  data-map-key-toggle
                  className="absolute left-3 top-3 z-[500] rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1.5 text-[10px] font-bold text-slate-700 shadow-lg"
                >
                  Show color key
                </button>
              )}
            {selectedPurok && selectedVisibleMarkers.length > 0 && (
              <section
                aria-label={`${selectedPurok.name} information`}
                className="pointer-events-none absolute inset-x-3 top-1/2 z-[1000] flex -translate-y-1/2 justify-center"
              >
                <div className="pointer-events-auto relative w-full max-w-[360px] overflow-hidden rounded-[18px] bg-white text-slate-800 shadow-2xl">
                <header
                  className="flex items-center gap-3 px-4 py-3 pr-12 text-white"
                  style={{ backgroundColor: selectedPurokBoundary?.border || '#607DAF' }}
                >
                  <MapPin size={26} className="shrink-0" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/80">Barangay Alawihao</p>
                    <h3 className="truncate text-xl font-extrabold leading-tight">{selectedPurok.name}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPurokId(null)}
                    aria-label="Close purok details"
                    className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full text-white hover:bg-white/15"
                  >
                    <X size={20} />
                  </button>
                </header>
                <div className="px-3 py-1.5">
                  {selectedVisibleMarkers.map((marker) => (
                    <div key={marker.key} className="flex items-center gap-2.5 border-b border-slate-100 py-1.5 last:border-0">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full" style={{ backgroundColor: tintColor(marker.color), color: marker.color }}>
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: marker.color }} />
                      </span>
                      <span className="grid h-7 w-7 shrink-0 place-items-center" style={{ color: marker.color }}>
                        {React.createElement(POPUP_CATEGORY_ICONS[marker.key] || Info, {
                          size: 20,
                          strokeWidth: 2.2,
                          'aria-hidden': true,
                        })}
                      </span>
                      <span className="min-w-0 flex-1 text-[13px] font-medium leading-snug">{marker.label}</span>
                      <span className="min-w-10 rounded-full px-3 py-1 text-center text-sm font-extrabold" style={{ backgroundColor: tintColor(marker.color, 0.16), color: marker.color }}>
                        {marker.count}
                      </span>
                    </div>
                  ))}
                </div>
                {mapMode === 'nutritional' && dominantNutritionIntervention && (
                  <div
                    role={dominantNutritionIntervention.key === 'green' ? 'status' : 'alert'}
                    className={`mx-3 mb-3 flex items-center gap-2 rounded-xl border p-2.5 text-[12px] font-extrabold ${
                      dominantNutritionIntervention.key === 'green'
                        ? 'border-emerald-200 bg-[#e6f4ea] text-[#137333]'
                        : dominantNutritionIntervention.key === 'yellow'
                          ? 'border-amber-200 bg-amber-50 text-amber-900'
                          : 'border-red-200 bg-red-50 text-red-800'
                    }`}
                  >
                    {dominantNutritionIntervention.key === 'green'
                      ? <ShieldCheck size={19} className="shrink-0" aria-hidden="true" />
                      : dominantNutritionIntervention.key === 'yellow'
                        ? <Users size={19} className="shrink-0" aria-hidden="true" />
                        : <Utensils size={19} className="shrink-0" aria-hidden="true" />}
                    <span className="flex-1">
                      {dominantNutritionIntervention.key === 'green' ? '✓ ' : ''}
                      {dominantNutritionIntervention.message}
                    </span>
                    {dominantNutritionIntervention.key === 'green' && (
                      <span className="flex shrink-0 items-center gap-1" aria-hidden="true">
                        <CheckCircle2 size={16} />
                        <HeartPulse size={16} />
                      </span>
                    )}
                  </div>
                )}
                {mapMode === 'wash' && selectedPurok.stats.noSanitaryToilets > 0 && (
                  <div
                    role="status"
                    className="mx-3 mb-3 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[12px] font-extrabold text-amber-800"
                  >
                    <ShieldAlert size={19} className="shrink-0" aria-hidden="true" />
                    <span className="flex-1">UNSANITARY TOILET FACILITY</span>
                  </div>
                )}
                {mapMode === 'wash' && selectedPurok.stats.noPotableWater > 0 && (
                  <div
                    role="status"
                    className="mx-3 mb-3 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-2.5 text-[12px] font-extrabold text-blue-900"
                  >
                    <Droplets size={19} className="shrink-0" aria-hidden="true" />
                    <span className="flex-1">NO SAFE WATER SOURCE</span>
                  </div>
                )}
                </div>
              </section>
            )}
          </div>
          <p className={`mt-2 text-xs ${secondaryTextClass}`}>
            Use the map zoom buttons or pinch to reveal mapped roads and landmarks. Color-coded people icons show the categories recorded in each purok.
          </p>
          <div className={`mt-4 rounded-lg border p-4 ${mapLegendClass}`}>
            <h3 className={`mb-1 text-center font-bold ${primaryTextClass}`}>Color legend</h3>
            <p className={`mb-4 text-center text-xs ${secondaryTextClass}`}>
              {mapMode === 'nutritional'
                ? 'Share of children with normal nutritional status'
                : 'Environmental records from Supabase: water source and toilet sanitation'}
            </p>
            <div className={`grid grid-cols-2 justify-items-center gap-3 ${mapMode === 'nutritional' ? 'sm:grid-cols-4' : 'sm:grid-cols-2'}`}>
              {(mapMode === 'nutritional'
                ? [
                  { color: COLORS.green, label: '≥95%' },
                  { color: COLORS.yellow, label: '85–94%' },
                  { color: COLORS.orange, label: '70–84%' },
                  { color: COLORS.red, label: '<70%' },
                ]
                : [
                  { color: COLORS.black, label: 'Without potable water source' },
                  { color: COLORS.gray, label: 'Without sanitary toilet' },
                ]
              ).map(({ color, label }) => (
                <div className={`flex items-center justify-center gap-2 text-center text-sm ${secondaryTextClass}`} key={label}>
                  <span className="h-4 w-4 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                  {label}
                </div>
              ))}
            </div>
          </div>
        </div>

      </div>

      <section className={`rounded-lg border p-5 sm:p-6 ${mapCardClass}`}>
        <h3 className={`mb-4 text-center font-bold ${mapCardTextClass}`}>
          Barangay Summary ({mapMonth.slice(0, 4)}) · {mapMode === 'nutritional' ? 'Nutrition' : 'Environmental'}
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {(mapMode === 'nutritional' ? [
            { label: 'Total Children', value: totals.children, color: COLORS.green, border: 'border-emerald-200' },
            {
              label: 'Children with normal nutritional status',
              value: totals.normal,
              color: COLORS.yellow,
              border: 'border-amber-200',
            },
            { label: 'At-Risk Children', value: totals.atRisk, color: COLORS.orange, border: 'border-orange-200' },
            {
              label: 'Critically Malnourished',
              value: totals.criticallyMalnourished,
              color: COLORS.red,
              border: 'border-red-200',
            },
          ] : [
            { label: 'Environmental records', value: washTotals.records, color: COLORS.blue, border: 'border-blue-200' },
            { label: 'Households reported', value: washTotals.households, color: COLORS.violet, border: 'border-violet-200' },
            { label: 'Without potable water', value: washTotals.noPotableWater, color: COLORS.black, border: 'border-slate-300' },
            { label: 'Without sanitary toilet', value: washTotals.noSanitaryToilets, color: COLORS.gray, border: 'border-gray-300' },
          ]).map(({ label, value, color, border }) => (
            <div
              key={label}
              className={`rounded-lg border ${darkMode ? 'border-[#76536C] bg-[#39293A]' : `${border} bg-white/20 backdrop-blur-sm`} p-4 text-center`}
            >
              <p className={`text-sm ${mapCardMutedTextClass}`}>{label}</p>
              <p className="text-2xl font-bold" style={{ color }}>{value}</p>
            </div>
          ))}
        </div>
      </section>

      {summaryOpen && createPortal(
        <div
          className="fixed inset-0 z-[3000] flex items-center justify-center bg-slate-950/55 p-2 sm:p-5"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !summaryExporting) setSummaryOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="map-summary-title"
            className="flex max-h-[96vh] w-full max-w-[96vw] flex-col overflow-hidden rounded-2xl border border-pink-200 bg-white text-slate-900 shadow-2xl sm:max-w-7xl"
          >
            <header className="flex items-center justify-between gap-4 border-b border-pink-100 bg-gradient-to-r from-pink-50 to-white px-5 py-4 sm:px-7">
              <h2 id="map-summary-title" className="text-xl font-extrabold text-pink-800 sm:text-2xl">
                Generate Summary
              </h2>
              <button
                type="button"
                onClick={() => setSummaryOpen(false)}
                disabled={summaryExporting}
                aria-label="Close summary"
                className="rounded-full p-2 text-slate-500 transition hover:bg-pink-100 hover:text-pink-800 disabled:opacity-50"
              >
                <X size={21} />
              </button>
            </header>

            <div
              ref={summaryScrollRef}
              onWheel={(event) => {
                if (!event.deltaY || event.ctrlKey) return;
                event.preventDefault();
                event.currentTarget.scrollTop += event.deltaY;
              }}
              className="space-y-4 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-4 sm:px-7 sm:py-6"
            >
              <div
                className="space-y-3 rounded-xl border border-pink-100 bg-pink-50 p-3 shadow-sm sm:p-4"
              >
                <div className="flex flex-wrap items-end justify-center gap-3">
                  <div className="flex flex-col gap-1">
                    <span className="text-center text-xs font-bold uppercase tracking-wide text-pink-900">Select 1 or 2 months</span>
                    <div className="flex items-center justify-center gap-2">
                      <MonthYearPicker
                        value={mapMonth}
                        onChange={selectMapMonth}
                        label="Summary month and year"
                        includeAllMonths={false}
                        compact
                        buttonClassName="border-violet-300 text-slate-800"
                      />
                      {comparisonMonth && (
                        <span className="text-xs font-bold uppercase text-pink-700">vs.</span>
                      )}
                      <MonthYearPicker
                        value={comparisonMonth}
                        onChange={(month) => {
                          setComparisonMonth(month === mapMonth ? '' : month);
                          setSummaryExportError('');
                        }}
                        label="Optional comparison month"
                        emptyLabel="Add month"
                        includeAllMonths={false}
                        defaultYear={Number(mapMonth.slice(0, 4))}
                        compact
                        buttonClassName="border-violet-300 text-slate-800"
                      />
                      {comparisonMonth && (
                        <button
                          type="button"
                          onClick={() => {
                            setComparisonMonth('');
                            setSummaryExportError('');
                          }}
                          aria-label="Remove comparison month"
                          className="rounded-lg border border-pink-200 bg-white p-2 text-pink-800 hover:bg-pink-100"
                        >
                          <X size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-1">
                    <span className="text-xs font-bold uppercase tracking-wide text-pink-900">View</span>
                    <div className="flex rounded-lg border border-pink-200 bg-white p-1" role="group" aria-label="Summary view">
                      {[
                        ['nutritional', 'Nutrition'],
                        ['wash', 'WASH'],
                      ].map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={mapMode === mode}
                          onClick={() => {
                            setMapMode(mode);
                            setSummaryZoom(mode === 'nutritional' ? 60 : 100);
                            setSummaryExportError('');
                          }}
                          className={`rounded-md px-4 py-2 text-sm font-bold transition ${
                            mapMode === mode ? 'bg-pink-600 text-white shadow-sm' : 'text-pink-800 hover:bg-pink-50'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col items-center gap-1">
                    <span className="text-xs font-bold uppercase tracking-wide text-pink-900">
                      {hasMonthComparison ? 'Comparison' : 'Selected month'}
                    </span>
                    <span className="rounded-lg border border-pink-200 bg-white px-3 py-2 text-sm font-extrabold text-pink-800">
                      {comparisonLabel}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-pink-200 pt-3">
                  <span className="text-xs font-bold text-pink-900" aria-live="polite">
                    Table zoom: {summaryZoom}%
                  </span>
                  <div className="flex items-center gap-1" role="group" aria-label="Summary table zoom controls">
                    <button
                      type="button"
                      onClick={() => setSummaryZoom((current) => Math.max(40, current - 10))}
                      disabled={summaryZoom <= 40}
                      aria-label="Zoom out table"
                      className="rounded-md border border-pink-200 bg-white p-2 text-pink-800 hover:bg-pink-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Minus size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={fitSummaryTable}
                      className="rounded-md border border-pink-200 bg-white px-3 py-2 text-xs font-bold text-pink-800 hover:bg-pink-100"
                    >
                      Fit
                    </button>
                    <button
                      type="button"
                      onClick={() => setSummaryZoom((current) => Math.min(140, current + 10))}
                      disabled={summaryZoom >= 140}
                      aria-label="Zoom in table"
                      className="rounded-md border border-pink-200 bg-white p-2 text-pink-800 hover:bg-pink-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Plus size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              <div
                ref={summaryContentRef}
                className="w-full min-w-0 space-y-6 bg-white px-1 py-2 sm:px-3"
              >
                <h3 className="text-center text-2xl font-extrabold text-slate-900 sm:text-3xl">
                  {summaryTitle}
                </h3>
                <div className="space-y-5">
                  {monthTables.map(({ key, label, rows }, index) => (
                    <section key={key} data-summary-pdf-section className="space-y-2">
                      <h4 className="text-center text-lg font-extrabold text-pink-900">{label}</h4>
                      <div
                        ref={index === 0 ? summaryTableContainerRef : undefined}
                        className="scroll-mt-40 max-w-full overflow-x-auto"
                      >
                        <div
                          data-summary-zoom
                          style={{ zoom: summaryZoom / 100 }}
                          className="w-max overflow-hidden rounded-xl border border-pink-200"
                        >
                          <table className={`border-collapse text-center text-sm text-slate-800 ${nutritionSummary ? 'min-w-[1900px]' : 'min-w-[1050px]'}`}>
                            <thead>
                              <tr className="bg-pink-100">
                                {summaryColumns.map(([columnKey, columnLabel]) => (
                                  <th
                                    key={columnKey}
                                    scope="col"
                                    className="whitespace-nowrap border-b border-r border-pink-200 px-4 py-3 text-center text-sm font-extrabold text-pink-950 last:border-r-0"
                                  >
                                    {columnLabel}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map((row) => (
                                <tr
                                  key={row.purok}
                                  className={`border-b border-pink-100 last:border-b-0 ${
                                    row.rank === 1 ? 'bg-red-50' : 'bg-white even:bg-pink-50/40'
                                  }`}
                                >
                                  {summaryColumns.map(([columnKey]) => (
                                    <td
                                      key={columnKey}
                                      className={`border-r border-pink-100 px-4 py-3 last:border-r-0 ${
                                        columnKey === 'purok' || columnKey === 'rank' || columnKey === 'priorityScore' ? 'font-bold' : ''
                                      } ${columnKey === 'purok' ? 'whitespace-nowrap text-left' : ''}`}
                                    >
                                      {columnKey === 'status' ? (
                                        <span className={`inline-flex rounded-full px-3 py-1 text-xs font-extrabold ${
                                          row.status === 'URGENT'
                                            ? 'bg-red-100 text-red-800'
                                            : row.status === 'WATCH'
                                              ? 'bg-orange-100 text-orange-800'
                                              : 'bg-green-100 text-green-800'
                                        }`}>
                                          {row.status}
                                        </span>
                                      ) : row[columnKey]}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </section>
                  ))}
                </div>

                <section data-summary-pdf-section className="rounded-xl border border-pink-200 bg-pink-50/70 p-4 sm:p-5">
                  <h4 className="mb-3 text-center text-xl font-extrabold text-pink-900 sm:text-2xl">
                    {hasMonthComparison ? 'Comparison Summary' : 'Monthly Summary'}
                  </h4>
                  <div className="mx-auto max-w-5xl space-y-3 text-base leading-relaxed text-slate-800 sm:text-lg">
                    {summaryParagraphs.map((paragraph, index) => (
                      <p key={`summary-${index}`}>{paragraph}</p>
                    ))}
                  </div>
                </section>
              </div>

              <div className="border-t border-pink-100 pt-4 text-center">
                <p className="text-lg font-bold text-slate-900 sm:text-xl">
                  Do you want to export it as a PDF file?
                </p>
                {summaryExportError && (
                  <p role="alert" className="mt-2 text-sm font-semibold text-red-700">{summaryExportError}</p>
                )}
                <div className="mt-3 flex justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void confirmSummaryExport()}
                    disabled={summaryExporting}
                    className="min-w-24 rounded-lg bg-pink-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-pink-700 disabled:opacity-60"
                  >
                    {summaryExporting ? 'Exporting…' : 'Yes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSummaryOpen(false)}
                    disabled={summaryExporting}
                    className="min-w-24 rounded-lg border border-pink-200 bg-white px-5 py-2.5 text-sm font-bold text-pink-800 hover:bg-pink-50 disabled:opacity-60"
                  >
                    No
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>,
        document.body
      )}

    </div>
  );
};

export default InteractiveMapComponent;
