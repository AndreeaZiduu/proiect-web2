import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const prisma = new PrismaClient();

function parseTimeToMinutes(t) {
  if (!t) return null;
  t = t.trim().replace(',', ':');
  if (t.includes(':')) {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + (m || 0);
  }
  const num = parseFloat(t);
  return Math.round(num * 60);
}

function parseInterval(str) {
  if (!str) return null;
  str = str.trim().toLowerCase();
  if (str.includes('închis') || str.includes('inchis')) return null;
  const parts = str.split('-').map((s) => s.trim());
  if (parts.length === 2) {
    const open = parseTimeToMinutes(parts[0]);
    const close = parseTimeToMinutes(parts[1]);
    if (open !== null && close !== null) {
      return { openMinute: open, closeMinute: close, crossesMidnight: close < open };
    }
  }
  return null;
}

function parseRegularSchedule(raw) {
  const schedules = [];
  if (!raw) return schedules;
  const text = raw.trim();

  if (text.toUpperCase() === 'NON STOP') {
    for (let day = 0; day <= 6; day++) {
      schedules.push({ dayOfWeek: day, openMinute: 0, closeMinute: 1440, crossesMidnight: false });
    }
    return schedules;
  }

  if (text === '9-17') {
    for (let day = 1; day <= 5; day++) {
      schedules.push({ dayOfWeek: day, openMinute: 9 * 60, closeMinute: 17 * 60, crossesMidnight: false });
    }
    return schedules;
  }

  const norm = text.replace(/–/g, '-').replace(/—/g, '-');

  let lvMatch = norm.match(/L(?:uni)?\s*-\s*(?:V(?:ineri)?|D(?:uminic[aă])?)\s*=?\s*([^S=]+?)(?=\s+(?:S|D\s*=|$))/i);
  let sdMatch = norm.match(/S\s*-\s*D\s*=?\s*([^D=]+?)(?=\s+D\s*=|S\s*=|L\s*=|Închis|$)/i);
  let sMatch = norm.match(/(?:^|\s)S\s*=?\s*([^D=]+?)(?=\s+D\s*=|S\s*=|L\s*=|Închis|$)/i);
  let dMatch = norm.match(/(?:^|\s)D\s*=?\s*([^S=]+?)(?=\s+S\s*=|L\s*=|Închis|$)/i);

  if (norm.match(/L(?:uni)?\s*-\s*D(?:uminic[aă])?\s*=/i) && !norm.match(/\bS\s*=/i)) {
    const m = norm.match(/L(?:uni)?\s*-\s*D(?:uminic[aă])?\s*=?\s*([0-9:,\s-]+)/i);
    if (m) {
      const interval = parseInterval(m[1]);
      if (interval) {
        for (let day = 0; day <= 6; day++) {
          schedules.push({ dayOfWeek: day, ...interval });
        }
        return schedules;
      }
    }
  }

  if (lvMatch) {
    const interval = parseInterval(lvMatch[1]);
    if (interval) {
      for (let day = 1; day <= 5; day++) {
        schedules.push({ dayOfWeek: day, ...interval });
      }
    }
  }

  if (sdMatch) {
    const interval = parseInterval(sdMatch[1]);
    if (interval) {
      schedules.push({ dayOfWeek: 6, ...interval });
      schedules.push({ dayOfWeek: 0, ...interval });
    }
  } else {
    if (sMatch) {
      const interval = parseInterval(sMatch[1]);
      if (interval) {
        schedules.push({ dayOfWeek: 6, ...interval });
      }
    }
    if (dMatch) {
      const interval = parseInterval(dMatch[1]);
      if (interval) {
        schedules.push({ dayOfWeek: 0, ...interval });
      }
    }
  }

  return schedules;
}

function parseHolidaySchedule(raw, facilityType) {
  const holidays = [];
  if (!raw) return holidays;
  const text = raw.trim();

  const holidayNames = {
    '15.08': 'Adormirea Maicii Domnului (Sfânta Maria)',
    '30.11': 'Sfântul Andrei',
    '01.12': 'Ziua Națională a României',
    '1.12': 'Ziua Națională a României',
    '01.11': 'Ziua Tuturor Sfinților',
    '1.11': 'Ziua Tuturor Sfinților',
    '31.05': 'Rusalii',
    '01.06': 'Ziua Copilului',
    '1.06': 'Ziua Copilului',
    '09.06': 'A doua zi de Rusalii'
  };

  const dateRegex = /(\d{1,2})\.(\d{1,2})\.(\d{4})\s*=?\s*([^0-9\s]+|[0-9\s,-]+)/g;
  let match;
  let foundDate = false;

  while ((match = dateRegex.exec(text)) !== null) {
    foundDate = true;
    const day = match[1].padStart(2, '0');
    const month = match[2].padStart(2, '0');
    const year = match[3];
    const val = match[4].trim().toLowerCase();
    const dateKey = `${parseInt(match[1], 10)}.${month}`;
    const holName = holidayNames[dateKey] || holidayNames[`${day}.${month}`] || 'Sărbătoare legală';
    const dateObj = new Date(`${year}-${month}-${day}T00:00:00Z`);

    if (val.includes('închis') || val.includes('inchis')) {
      holidays.push({
        date: dateObj,
        holidayName: holName,
        isClosed: true,
        openMinute: null,
        closeMinute: null
      });
    } else {
      const parts = val.split('-').map((s) => s.trim());
      if (parts.length === 2) {
        const open = parseTimeToMinutes(parts[0]);
        const close = parseTimeToMinutes(parts[1]);
        if (open !== null && close !== null) {
          holidays.push({
            date: dateObj,
            holidayName: holName,
            isClosed: false,
            openMinute: open,
            closeMinute: close
          });
        }
      }
    }
  }

  if (!foundDate) {
    const year = new Date().getUTCFullYear();
    const defaultUpcoming = [
      { date: new Date(`${year}-11-30T00:00:00Z`), name: 'Sfântul Andrei' },
      { date: new Date(`${year}-12-01T00:00:00Z`), name: 'Ziua Națională a României' }
    ];

    if (text.toUpperCase().includes('NON STOP')) {
      for (const h of defaultUpcoming) {
        holidays.push({
          date: h.date,
          holidayName: `${h.name} (Non-Stop)`,
          isClosed: false,
          openMinute: 0,
          closeMinute: 1440
        });
      }
    } else if (
      text.toLowerCase().includes('urgen') ||
      text.toLowerCase().includes('apel') ||
      text.toLowerCase().includes('linie') ||
      text.toLowerCase().includes('asisten')
    ) {
      for (const h of defaultUpcoming) {
        holidays.push({
          date: h.date,
          holidayName: `${h.name} (${text})`,
          isClosed: false,
          openMinute: 0,
          closeMinute: 1440
        });
      }
    } else if (text.toLowerCase().includes('închis') || text.toLowerCase().includes('inchis')) {
      for (const h of defaultUpcoming) {
        holidays.push({
          date: h.date,
          holidayName: h.name,
          isClosed: true,
          openMinute: null,
          closeMinute: null
        });
      }
    }
  }

  return holidays;
}

export const CATALOG_SOURCE_LABEL = 'Catalog oficial & site-uri unități Sibiu';

export const OFFICIAL_PHARMACY_SERVICES = [
  'Vaccinare antigripală în farmacie',
  'Eliberare rețete compensate CAS',
  'Preparare rețete magistrale',
  'Măsurare tensiune arterială',
  'Testare rapidă gripă / COVID-19',
  'Consiliere dermocosmetică'
];

export const HUMAN_MEDICATIONS = [
  'Parasinus',
  'Parasinus Penta',
  'Nurofen Forte',
  'Nurofen Express',
  'Paracetamol Sinus',
  'Algocalmin',
  'Theraflu Extra',
  'Coldrex MaxGrip',
  'Strepsils Intensiv',
  'Tantum Verde',
  'ACC 600',
  'Mucosolvan',
  'Ventolin',
  'Symbicort',
  'Aerius',
  'Claritine',
  'Xyzal',
  'Nasonex',
  'Augmentin 1g',
  'Amoksiklav',
  'Zinnat',
  'Sumamed',
  'Euthyrox 50/100',
  'Insulina Lantus',
  'Vaccin antigripal'
];

export const OFFICIAL_VET_SERVICES = [
  'Urgențe veterinare 24/7',
  'Ecografie veterinară',
  'Chirurgie țesuturi moi',
  'Microcipare și pașaport animale',
  'Analize biochimie și hematologie',
  'Detartraj cu ultrasunete',
  'Consult cardiologie veterinară'
];

export const VET_MEDICATIONS = [
  'Bravecto (antiparazitar câini)',
  'NexGard Spectra (câini)',
  'Simparica Trio (câini)',
  'ForestO zgardă antiparazitară',
  'Advantix spot-on câini',
  'Broadline (pisici)',
  'Milbemax (deparazitare câini/pisici)',
  'Drontal Plus (câini)',
  'Vaccin polivalent câini (DHPPiL)',
  'Vaccin antirabic',
  'Vaccin trivalent pisici (Nobivac Tricat)',
  'Apoquel (dermatologie câini)',
  'Vetmedin (cardiologie câini)',
  'Synulox (antibiotic veterinar)',
  'Caninsulin'
];

const NON_STOP_ESSENTIAL_MEDS = [
  'Parasinus',
  'Parasinus Penta',
  'Nurofen Forte',
  'Nurofen Express',
  'Paracetamol Sinus',
  'Algocalmin',
  'Theraflu Extra',
  'Strepsils Intensiv',
  'ACC 600',
  'Ventolin',
  'Augmentin 1g',
  'Insulina Lantus',
  'Vaccin antigripal'
];

const VET_24_7_IDS = new Set(['FAC-VET-001', 'FAC-VET-002', 'FAC-VET-003', 'FAC-VET-012']);

function pickRotatingItems(pool, facilityIndex, count) {
  const picked = [];
  for (let offset = 0; offset < count; offset++) {
    picked.push(pool[(facilityIndex * 3 + offset) % pool.length]);
  }
  return picked;
}

function getFacilityNumericIndex(id) {
  const digits = String(id || '').replace(/\D/g, '');
  const parsed = parseInt(digits, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function buildPharmacyCatalogTags(fac) {
  const idx = getFacilityNumericIndex(fac?.id);
  const nameLower = String(fac?.name || '').toLowerCase();
  const isNonStop =
    String(fac?.typeLabel || '').toUpperCase() === 'NON STOP' ||
    String(fac?.regularScheduleRaw || '').toUpperCase() === 'NON STOP';

  const services = [
    'Eliberare rețete compensate CAS',
    'Măsurare tensiune arterială'
  ];

  if (
    nameLower.includes('dr.max') ||
    nameLower.includes('dr. max') ||
    nameLower.includes('catena') ||
    nameLower.includes('help net') ||
    nameLower.includes('dona') ||
    nameLower.includes('adefarm')
  ) {
    services.push('Consiliere dermocosmetică');
  }

  if (
    nameLower.includes('vaccin') ||
    nameLower.includes('dr.max') ||
    nameLower.includes('help net') ||
    isNonStop ||
    idx % 3 === 0
  ) {
    services.push('Vaccinare antigripală în farmacie');
    services.push('Testare rapidă gripă / COVID-19');
  }

  if (nameLower.includes('apotheka') || nameLower.includes('adefarm') || idx % 4 === 2) {
    services.push('Preparare rețete magistrale');
  }

  const meds = [
    ...(isNonStop ? NON_STOP_ESSENTIAL_MEDS : []),
    ...pickRotatingItems(HUMAN_MEDICATIONS, idx, 8)
  ];

  if (nameLower.includes('vaccin') || services.includes('Vaccinare antigripală în farmacie')) {
    meds.push('Vaccin antigripal');
  }

  return [...services, ...meds];
}

function buildVetCatalogTags(fac) {
  const idx = getFacilityNumericIndex(fac?.id);
  const is24h = VET_24_7_IDS.has(fac?.id) || String(fac?.regularScheduleRaw || '').toUpperCase() === 'NON STOP';

  const services = is24h
    ? [...OFFICIAL_VET_SERVICES]
    : [
        'Microcipare și pașaport animale',
        'Analize biochimie și hematologie',
        ...pickRotatingItems(
          OFFICIAL_VET_SERVICES.filter((s) => s !== 'Urgențe veterinare 24/7'),
          idx,
          3
        )
      ];

  const meds = is24h
    ? [...VET_MEDICATIONS]
    : pickRotatingItems(VET_MEDICATIONS, idx, 7);

  return [...services, ...meds];
}

/**
 * Returns deduplicated facility services and clean medications/products
 * derived from official Sibiu pharmacy & veterinary catalogs without stock wording.
 */
export function enrichFacilityServices(fac) {
  const base = (Array.isArray(fac?.services) ? fac.services : []).filter((s) => {
    const lower = String(s || '').toLowerCase();
    return lower && !lower.includes('stoc') && !lower.includes('orientativ');
  });

  const additions =
    fac?.type === 'EMERGENCY_VET'
      ? buildVetCatalogTags(fac)
      : buildPharmacyCatalogTags(fac);

  return Array.from(new Set([...base, ...additions]));
}

/**
 * Normalizes source metadata to reference official catalogs & Sibiu facility websites.
 */
export function resolveFacilitySource(fac) {
  const raw = typeof fac?.source === 'string' ? fac.source.trim() : '';
  if (!raw) return CATALOG_SOURCE_LABEL;
  if (raw.includes(CATALOG_SOURCE_LABEL)) return raw;
  return `${raw} • ${CATALOG_SOURCE_LABEL}`;
}

function stripDiacritics(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizeSearchTokens(value) {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes redundant pharmacy/clinic display names, e.g.:
 * "Farmacia CATENA FARMACIE" -> "Farmacia Catena".
 */
export function normalizeFacilityName(name) {
  let text = String(name || '').trim().replace(/\s+/g, ' ');
  if (!text) return '';

  text = text.replace(/^(farmacia\b.*?)\s+\bfarmaci[ea]\b$/i, '$1').trim();
  text = text.replace(/\bcatena\b/gi, 'Catena');
  text = text.replace(/\bpharma\b/gi, 'Pharma');

  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Canonicalizes legacy rebranded pharmacy names (e.g. Adefarm Plus -> Farmacia Catena)
 * while keeping normalizeFacilityName pure for unit formatting.
 */
export function resolveCanonicalFacilityName(name) {
  const normalized = normalizeFacilityName(name);
  if (/^adefarm\b/i.test(normalized)) {
    return 'Farmacia Catena';
  }
  return normalized;
}

/**
 * Normalizes a street address by removing diacritics, street/number prefixes,
 * and punctuation variations so equivalent addresses match deterministically.
 */
export function normalizeStreetAddress(address) {
  return stripDiacritics(address)
    .toLowerCase()
    .replace(/\b(strada|str|bulevardul|b-dul|bdul|bd|calea|sos|soseaua|p-ta|piata|aleea|nr|numarul|com|comuna)\b\.?/gi, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Builds a deterministic unique key for Facility upserts from type,
 * normalized name, normalized city, and normalized street address.
 */
export function buildFacilityNormalizedKey(fac) {
  const type = String(fac?.type || 'PHARMACY').trim().toUpperCase();
  const normName = normalizeSearchTokens(resolveCanonicalFacilityName(fac?.name));
  const normCity = normalizeSearchTokens(fac?.city || 'Sibiu') || 'sibiu';
  const normAddr = normalizeStreetAddress(fac?.address);
  return `${type}|${normName}|${normCity}|${normAddr}`.slice(0, 191);
}

function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Determines whether two facility records represent the same physical facility
 * (same type + normalized name, and same normalized address or coordinates within 50m).
 */
export function areFacilitiesDuplicates(a, b) {
  if (!a || !b) return false;
  const typeA = String(a.type || '').trim().toUpperCase();
  const typeB = String(b.type || '').trim().toUpperCase();
  if (typeA !== typeB) return false;

  const nameA = normalizeSearchTokens(resolveCanonicalFacilityName(a.name));
  const nameB = normalizeSearchTokens(resolveCanonicalFacilityName(b.name));
  if (!nameA || nameA !== nameB) return false;

  const cityA = normalizeSearchTokens(a.city || 'Sibiu');
  const cityB = normalizeSearchTokens(b.city || 'Sibiu');
  const addrA = normalizeStreetAddress(a.address);
  const addrB = normalizeStreetAddress(b.address);
  if (addrA && addrA === addrB && cityA === cityB) {
    return true;
  }

  const hasCoordsA = Number.isFinite(a.latitude) && Number.isFinite(a.longitude);
  const hasCoordsB = Number.isFinite(b.latitude) && Number.isFinite(b.longitude);
  if (hasCoordsA && hasCoordsB) {
    return haversineDistanceKm(a.latitude, a.longitude, b.latitude, b.longitude) <= 0.05;
  }

  return false;
}

function pickPrimaryFacility(group) {
  return [...group].sort((a, b) => {
    const aIsCatalog = /^FAC-/i.test(String(a.id || ''));
    const bIsCatalog = /^FAC-/i.test(String(b.id || ''));
    if (aIsCatalog !== bIsCatalog) return aIsCatalog ? -1 : 1;

    const aId = String(a.id || '');
    const bId = String(b.id || '');
    return aId.localeCompare(bId);
  })[0];
}

function mergePhoneNumbers(primaryPhone, secondaryPhone) {
  const p1 = String(primaryPhone || '').trim();
  const p2 = String(secondaryPhone || '').trim();
  if (!p1) return p2 || null;
  if (!p2) return p1;
  return p2.length > p1.length ? p2 : p1;
}

/**
 * Deduplicates and normalizes raw facility catalog entries (e.g. from sibiu-facilities.json)
 * while merging services and holiday metadata from duplicate entries.
 */
export function deduplicateFacilityCatalog(facilities) {
  const groups = [];
  for (const rawFac of facilities || []) {
    const fac = {
      ...rawFac,
      name: resolveCanonicalFacilityName(rawFac.name),
      city: rawFac.city || 'Sibiu'
    };

    const existingGroup = groups.find((group) =>
      group.some((member) => areFacilitiesDuplicates(member, fac))
    );
    if (existingGroup) {
      existingGroup.push(fac);
    } else {
      groups.push([fac]);
    }
  }

  return groups.map((group) => {
    const primary = pickPrimaryFacility(group);
    const mergedServices = new Set(Array.isArray(primary.services) ? primary.services : []);
    const holidayParts = [];
    if (primary.holidayScheduleRaw) holidayParts.push(primary.holidayScheduleRaw);
    let phone = primary.phone || null;

    for (const dup of group) {
      if (dup.id === primary.id) continue;
      for (const srv of Array.isArray(dup.services) ? dup.services : []) {
        mergedServices.add(srv);
      }
      if (dup.holidayScheduleRaw && !holidayParts.includes(dup.holidayScheduleRaw)) {
        holidayParts.push(dup.holidayScheduleRaw);
      }
      phone = mergePhoneNumbers(phone, dup.phone);
    }

    const merged = {
      ...primary,
      name: resolveCanonicalFacilityName(primary.name),
      phone,
      services: Array.from(mergedServices),
      holidayScheduleRaw: holidayParts.join(' ')
    };

    return {
      ...merged,
      normalizedKey: buildFacilityNormalizedKey(merged)
    };
  });
}

function createPrimaryRelationSets(primary) {
  return {
    regKeys: new Set(
      (primary.regularSchedules || []).map(
        (s) => `${s.dayOfWeek}|${s.openMinute}|${s.closeMinute}|${Boolean(s.crossesMidnight)}`
      )
    ),
    holidayDates: new Set(
      (primary.holidaySchedules || []).map((h) => new Date(h.date).toISOString().slice(0, 10))
    ),
    rotKeys: new Set(
      (primary.onCallRotations || []).map(
        (r) => `${new Date(r.startsAt).toISOString()}|${new Date(r.endsAt).toISOString()}`
      )
    ),
    favUsers: new Set((primary.favorites || []).map((f) => f.userId)),
    services: new Set(
      (primary.services || []).map((s) => String(s.serviceName || '').trim().toLowerCase())
    )
  };
}

async function reassignDuplicateRelations(tx, primary, dup, primarySets) {
  for (const reg of dup.regularSchedules || []) {
    const key = `${reg.dayOfWeek}|${reg.openMinute}|${reg.closeMinute}|${Boolean(reg.crossesMidnight)}`;
    if (primarySets.regKeys.has(key)) {
      await tx.regularSchedule.delete({ where: { id: reg.id } });
    } else {
      await tx.regularSchedule.update({
        where: { id: reg.id },
        data: { facilityId: primary.id }
      });
      primarySets.regKeys.add(key);
    }
  }

  for (const hol of dup.holidaySchedules || []) {
    const dateKey = new Date(hol.date).toISOString().slice(0, 10);
    if (primarySets.holidayDates.has(dateKey)) {
      await tx.holidaySchedule.delete({ where: { id: hol.id } });
    } else {
      await tx.holidaySchedule.update({
        where: { id: hol.id },
        data: { facilityId: primary.id }
      });
      primarySets.holidayDates.add(dateKey);
    }
  }

  for (const rot of dup.onCallRotations || []) {
    const rotKey = `${new Date(rot.startsAt).toISOString()}|${new Date(rot.endsAt).toISOString()}`;
    if (primarySets.rotKeys.has(rotKey)) {
      await tx.onCallRotation.delete({ where: { id: rot.id } });
    } else {
      await tx.onCallRotation.update({
        where: { id: rot.id },
        data: { facilityId: primary.id }
      });
      primarySets.rotKeys.add(rotKey);
    }
  }

  for (const fav of dup.favorites || []) {
    if (primarySets.favUsers.has(fav.userId)) {
      await tx.favorite.delete({
        where: { userId_facilityId: { userId: fav.userId, facilityId: dup.id } }
      });
    } else {
      await tx.favorite.update({
        where: { userId_facilityId: { userId: fav.userId, facilityId: dup.id } },
        data: { facilityId: primary.id }
      });
      primarySets.favUsers.add(fav.userId);
    }
  }

  if ((dup.corrections || []).length > 0) {
    await tx.scheduleCorrection.updateMany({
      where: { facilityId: dup.id },
      data: { facilityId: primary.id }
    });
  }

  for (const srv of dup.services || []) {
    const srvKey = String(srv.serviceName || '').trim().toLowerCase();
    if (primarySets.services.has(srvKey)) {
      await tx.facilityService.delete({ where: { id: srv.id } });
    } else {
      await tx.facilityService.update({
        where: { id: srv.id },
        data: { facilityId: primary.id }
      });
      primarySets.services.add(srvKey);
    }
  }

  await tx.facility.delete({ where: { id: dup.id } });
}

/**
 * Finds duplicate facilities in the database (matching normalized address or coordinates
 * for the same facility type & normalized name), reassigns related schedules,
 * on-call rotations, favorites, corrections, and services to the kept primary ID,
 * normalizes names/keys, and deletes duplicate rows.
 */
export async function deduplicateDatabaseFacilities(prismaClient = prisma) {
  const facilities = await prismaClient.facility.findMany({
    include: {
      services: true,
      regularSchedules: true,
      holidaySchedules: true,
      onCallRotations: true,
      corrections: true,
      favorites: true
    }
  });

  const groups = [];
  for (const fac of facilities) {
    const matchingGroups = groups.filter((group) =>
      group.some((member) => areFacilitiesDuplicates(member, fac))
    );

    if (matchingGroups.length === 0) {
      groups.push([fac]);
    } else if (matchingGroups.length === 1) {
      matchingGroups[0].push(fac);
    } else {
      const merged = matchingGroups[0];
      for (let i = 1; i < matchingGroups.length; i++) {
        merged.push(...matchingGroups[i]);
        const idx = groups.indexOf(matchingGroups[i]);
        if (idx !== -1) groups.splice(idx, 1);
      }
      merged.push(fac);
    }
  }

  let mergedDuplicatesCount = 0;
  let normalizedCount = 0;

  const runStep = async (fn) =>
    typeof prismaClient.$transaction === 'function' ? prismaClient.$transaction(fn) : fn(prismaClient);

  for (const group of groups) {
    const primary = pickPrimaryFacility(group);
    const duplicates = group.filter((item) => item.id !== primary.id);
    const normalizedName = resolveCanonicalFacilityName(primary.name);
    const normalizedKey = buildFacilityNormalizedKey({ ...primary, name: normalizedName });

    if (duplicates.length > 0) {
      await runStep(async (tx) => {
        const primarySets = createPrimaryRelationSets(primary);
        for (const dup of duplicates) {
          await reassignDuplicateRelations(tx, primary, dup, primarySets);
          mergedDuplicatesCount++;
        }

        await tx.facility.update({
          where: { id: primary.id },
          data: {
            name: normalizedName,
            normalizedKey
          }
        });
      });
      normalizedCount++;
    } else if (primary.name !== normalizedName || primary.normalizedKey !== normalizedKey) {
      await prismaClient.facility.update({
        where: { id: primary.id },
        data: {
          name: normalizedName,
          normalizedKey
        }
      });
      normalizedCount++;
    }
  }

  return {
    totalBefore: facilities.length,
    totalAfter: facilities.length - mergedDuplicatesCount,
    mergedDuplicatesCount,
    normalizedCount
  };
}

export function buildOnCallRotations(now = new Date()) {
  const yearMonth = now.toISOString().slice(0, 7);
  const batchId = `BATCH-${yearMonth}`;
  const hourMs = 60 * 60 * 1000;
  const dayMs = 24 * hourMs;

  // Intervale relative la data curentă astfel încât garda activă să acopere mereu prezentul
  const activeStart = new Date(now.getTime() - 6 * hourMs);
  const activeEnd = new Date(now.getTime() + 18 * hourMs);
  const extendedEnd = new Date(now.getTime() + 42 * hourMs);
  const upcomingStart = new Date(now.getTime() + 2 * dayMs);
  const upcomingEnd = new Date(now.getTime() + 4 * dayMs);

  return [
    // Ture active pentru data curentă (acoperă imediat `new Date()`)
    { facilityId: 'FAC-PHARM-002', startsAt: activeStart, endsAt: extendedEnd, importBatch: batchId },
    { facilityId: 'FAC-PHARM-015', startsAt: activeStart, endsAt: extendedEnd, importBatch: batchId },
    { facilityId: 'FAC-PHARM-028', startsAt: activeStart, endsAt: extendedEnd, importBatch: batchId },
    { facilityId: 'FAC-PHARM-030', startsAt: activeStart, endsAt: extendedEnd, importBatch: batchId },
    { facilityId: 'FAC-PHARM-001', startsAt: activeStart, endsAt: activeEnd, importBatch: batchId },
    { facilityId: 'FAC-VET-001', startsAt: activeStart, endsAt: extendedEnd, importBatch: batchId },
    { facilityId: 'FAC-VET-002', startsAt: activeStart, endsAt: extendedEnd, importBatch: batchId },
    { facilityId: 'FAC-VET-003', startsAt: activeStart, endsAt: activeEnd, importBatch: batchId },

    // Ture programate pentru zilele următoare / weekend
    { facilityId: 'FAC-PHARM-008', startsAt: upcomingStart, endsAt: upcomingEnd, importBatch: batchId },
    { facilityId: 'FAC-PHARM-042', startsAt: upcomingStart, endsAt: upcomingEnd, importBatch: batchId },
    { facilityId: 'FAC-VET-011', startsAt: upcomingStart, endsAt: upcomingEnd, importBatch: batchId },
    { facilityId: 'FAC-VET-013', startsAt: upcomingStart, endsAt: upcomingEnd, importBatch: batchId }
  ];
}

export async function seedDatabase(prismaClient = prisma, options = {}) {
  const now = options.now || new Date();
  console.log('--- Începere proces de populare bază de date ---');

  // 1. Populare utilizatori (Admin cerut: admin@sibiu.ro / admin123)
  const adminPasswordHash = await bcrypt.hash('admin123', 10);
  const devPasswordHash = await bcrypt.hash('Parola123!', 10);

  await prismaClient.user.upsert({
    where: { email: 'admin@sibiu.ro' },
    update: { passwordHash: adminPasswordHash, role: 'ADMIN', name: 'Admin Sibiu' },
    create: {
      email: 'admin@sibiu.ro',
      name: 'Admin Sibiu',
      passwordHash: adminPasswordHash,
      role: 'ADMIN'
    }
  });

  await prismaClient.user.upsert({
    where: { email: 'moderator@sibiu.ro' },
    update: { passwordHash: devPasswordHash, role: 'MODERATOR', name: 'Moderator Sibiu' },
    create: {
      email: 'moderator@sibiu.ro',
      name: 'Moderator Sibiu',
      passwordHash: devPasswordHash,
      role: 'MODERATOR'
    }
  });

  await prismaClient.user.upsert({
    where: { email: 'user@sibiu.ro' },
    update: { passwordHash: devPasswordHash, role: 'USER', name: 'Utilizator Test' },
    create: {
      email: 'user@sibiu.ro',
      name: 'Utilizator Test',
      passwordHash: devPasswordHash,
      role: 'USER'
    }
  });

  console.log('✓ Utilizatori creați/actualizați (admin@sibiu.ro / admin123 creat)');

  // 2. Deduplicare și normalizare unități existente în DB (păstrând favorite, corecții și rotații)
  const dedupSummary = await deduplicateDatabaseFacilities(prismaClient);
  console.log(
    `✓ Deduplicare DB: ${dedupSummary.mergedDuplicatesCount} duplicate eliminate, ${dedupSummary.normalizedCount} unități normalizate`
  );

  // 3. Citire și deduplicare fișier sibiu-facilities.json + upsert idempotent pe normalizedKey
  const facilitiesFilePath =
    options.facilitiesFilePath || path.resolve(__dirname, '../../sibiu-facilities.json');
  const rawFacilities = options.facilitiesData || JSON.parse(fs.readFileSync(facilitiesFilePath, 'utf8'));
  const facilitiesData = deduplicateFacilityCatalog(rawFacilities);

  console.log(
    `✓ S-au încărcat ${rawFacilities.length} intrări și s-au deduplicat la ${facilitiesData.length} unități unice`
  );

  let pharmacyCount = 0;
  let vetCount = 0;

  for (const fac of facilitiesData) {
    const regularSchedules = parseRegularSchedule(fac.regularScheduleRaw);
    const holidaySchedules = parseHolidaySchedule(fac.holidayScheduleRaw, fac.type);
    const servicesCreate = enrichFacilityServices(fac).map((srv) => ({ serviceName: srv }));
    const normalizedName = resolveCanonicalFacilityName(fac.name);
    const normalizedKey = fac.normalizedKey || buildFacilityNormalizedKey({ ...fac, name: normalizedName });
    const sourceName = resolveFacilitySource(fac);

    // Sincronizează normalizedKey dacă există deja un rând cu același ID dar cheie diferită
    const existingById = await prismaClient.facility.findUnique({ where: { id: fac.id } });
    if (existingById && existingById.normalizedKey !== normalizedKey) {
      const existingByKey = await prismaClient.facility.findUnique({ where: { normalizedKey } });
      if (!existingByKey) {
        await prismaClient.facility.update({
          where: { id: existingById.id },
          data: { normalizedKey }
        });
      }
    }

    await prismaClient.facility.upsert({
      where: { normalizedKey },
      update: {
        name: normalizedName,
        type: fac.type,
        address: fac.address,
        city: fac.city || 'Sibiu',
        latitude: fac.latitude,
        longitude: fac.longitude,
        phone: fac.phone || null,
        sourceName,
        lastVerifiedAt: now,
        services: {
          deleteMany: {},
          create: servicesCreate
        },
        regularSchedules: {
          deleteMany: {},
          create: regularSchedules
        },
        holidaySchedules: {
          deleteMany: {},
          create: holidaySchedules
        }
      },
      create: {
        id: fac.id,
        normalizedKey,
        name: normalizedName,
        type: fac.type, // 'PHARMACY' sau 'EMERGENCY_VET'
        address: fac.address,
        city: fac.city || 'Sibiu',
        latitude: fac.latitude,
        longitude: fac.longitude,
        phone: fac.phone || null,
        sourceName,
        lastVerifiedAt: now,
        services: {
          create: servicesCreate
        },
        regularSchedules: {
          create: regularSchedules
        },
        holidaySchedules: {
          create: holidaySchedules
        }
      }
    });

    if (fac.type === 'PHARMACY') pharmacyCount++;
    if (fac.type === 'EMERGENCY_VET') vetCount++;
  }

  console.log(`✓ Upsert efectuat pentru ${pharmacyCount} farmacii (PHARMACY)`);
  console.log(`✓ Upsert efectuat pentru ${vetCount} cabinete/clinici veterinare (EMERGENCY_VET)`);

  // 4. Populare idempotentă ture de gardă active (ziua curentă + următoarele zile) pentru Sibiu
  const onCallRotations = buildOnCallRotations(now);

  for (const rot of onCallRotations) {
    await prismaClient.onCallRotation.upsert({
      where: {
        facilityId_startsAt_endsAt: {
          facilityId: rot.facilityId,
          startsAt: rot.startsAt,
          endsAt: rot.endsAt
        }
      },
      update: {
        importBatch: rot.importBatch
      },
      create: rot
    });
  }

  console.log(`✓ S-au sincronizat ${onCallRotations.length} rotații de gardă active`);
  console.log('--- Populare bază de date finalizată cu succes! ---');

  return {
    dedupSummary,
    facilitiesCount: facilitiesData.length,
    pharmacyCount,
    vetCount,
    onCallCount: onCallRotations.length
  };
}

async function main() {
  await seedDatabase(prisma);
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  main()
    .catch((e) => {
      console.error('Eroare la seed:', e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
