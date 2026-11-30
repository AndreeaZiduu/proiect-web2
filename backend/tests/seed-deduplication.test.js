import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  normalizeFacilityName,
  normalizeStreetAddress,
  buildFacilityNormalizedKey,
  areFacilitiesDuplicates,
  deduplicateFacilityCatalog,
  deduplicateDatabaseFacilities,
  seedDatabase
} from '../prisma/seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Facility Deduplication, Name Normalization & Idempotent Upsert Seed', () => {
  it('1. normalizes redundant names such as "Farmacia CATENA FARMACIE" -> "Farmacia Catena"', () => {
    expect(normalizeFacilityName('Farmacia CATENA FARMACIE')).toBe('Farmacia Catena');
    expect(normalizeFacilityName('  Farmacia   CATENA   FARMACIE  ')).toBe('Farmacia Catena');
    expect(normalizeFacilityName('Farmacia CATENA PHARMA')).toBe('Farmacia Catena Pharma');
    expect(normalizeFacilityName('Adefarm Plus')).toBe('Adefarm Plus');
    expect(normalizeFacilityName('DR.MAX Sibiu 24')).toBe('DR.MAX Sibiu 24');
  });

  it('2. normalizes equivalent street addresses and keeps distinct chains at the same address separate', () => {
    expect(normalizeStreetAddress('B-dul M.Viteazu nr.15')).toBe('m viteazu 15');
    expect(normalizeStreetAddress('Str. B-dul M.Viteazu 15')).toBe('m viteazu 15');
    expect(normalizeStreetAddress('Str.Râului nr.20')).toBe('raului 20');
    expect(normalizeStreetAddress('Str. Raului nr.20')).toBe('raului 20');

    const catena1 = {
      id: 'FAC-PHARM-016',
      name: 'Farmacia CATENA FARMACIE',
      type: 'PHARMACY',
      address: 'B-dul M.Viteazu nr.15',
      city: 'Sibiu',
      latitude: 45.7818,
      longitude: 24.1475
    };
    const catena2 = {
      id: 'FAC-PHARM-019',
      name: 'Farmacia CATENA FARMACIE',
      type: 'PHARMACY',
      address: 'Str. B-dul M.Viteazu 15',
      city: 'Sibiu',
      latitude: 45.7818,
      longitude: 24.1475
    };
    const drMaxSameAddr = {
      id: 'FAC-PHARM-034',
      name: 'Dr.MAX Sibiu 10',
      type: 'PHARMACY',
      address: 'B-dul M.Viteazu nr.15',
      city: 'Sibiu',
      latitude: 45.7818,
      longitude: 24.1475
    };

    expect(buildFacilityNormalizedKey(catena1)).toBe(buildFacilityNormalizedKey(catena2));
    expect(areFacilitiesDuplicates(catena1, catena2)).toBe(true);
    expect(buildFacilityNormalizedKey(catena1)).not.toBe(buildFacilityNormalizedKey(drMaxSameAddr));
    expect(areFacilitiesDuplicates(catena1, drMaxSameAddr)).toBe(false);
  });

  it('3. deduplicateFacilityCatalog removes duplicates in sibiu-facilities.json and merges metadata', () => {
    const facilitiesPath = path.resolve(__dirname, '../../sibiu-facilities.json');
    const rawFacilities = JSON.parse(fs.readFileSync(facilitiesPath, 'utf8'));

    const deduped = deduplicateFacilityCatalog(rawFacilities);

    expect(rawFacilities).toHaveLength(65);
    expect(deduped).toHaveLength(63);

    const ids = new Set(deduped.map((f) => f.id));
    expect(ids.has('FAC-PHARM-016')).toBe(true);
    expect(ids.has('FAC-PHARM-019')).toBe(false);
    expect(ids.has('FAC-PHARM-018')).toBe(true);
    expect(ids.has('FAC-PHARM-022')).toBe(false);
    expect(ids.has('FAC-PHARM-034')).toBe(true);

    const keys = new Set(deduped.map((f) => f.normalizedKey));
    expect(keys.size).toBe(63);

    const keptMviteazu = deduped.find((f) => f.id === 'FAC-PHARM-016');
    expect(keptMviteazu.name).toBe('Farmacia Catena');
    expect(keptMviteazu.services).toContain('Program prelungit');
    expect(keptMviteazu.services).toContain('Medicamente fără prescripție (OTC)');

    const keptRaului = deduped.find((f) => f.id === 'FAC-PHARM-018');
    expect(keptRaului.name).toBe('Farmacia Catena');
    expect(keptRaului.services).toContain('Farmacie cu receptură');
    expect(keptRaului.holidayScheduleRaw).toContain('15.08.2026');
    expect(keptRaului.holidayScheduleRaw).toContain('09.06.2025');
  });

  it('4. deduplicateDatabaseFacilities reassigns schedules, rotations, favorites, corrections, and services before deleting duplicates', async () => {
    const start1 = new Date('2026-11-29T08:00:00Z');
    const end1 = new Date('2026-11-29T20:00:00Z');
    const start2 = new Date('2026-12-01T08:00:00Z');
    const end2 = new Date('2026-12-01T20:00:00Z');

    const dbRows = [
      {
        id: 'FAC-PHARM-016',
        normalizedKey: null,
        name: 'Farmacia CATENA FARMACIE',
        type: 'PHARMACY',
        address: 'B-dul M.Viteazu nr.15',
        city: 'Sibiu',
        latitude: 45.7818,
        longitude: 24.1475,
        services: [{ id: 'srv-1', serviceName: 'Eliberare rețete compensate CAS' }],
        regularSchedules: [{ id: 'reg-1', dayOfWeek: 1, openMinute: 420, closeMinute: 1320, crossesMidnight: false }],
        holidaySchedules: [{ id: 'hol-1', date: new Date('2026-08-15T00:00:00Z') }],
        onCallRotations: [{ id: 'rot-1', startsAt: start1, endsAt: end1 }],
        corrections: [],
        favorites: [{ userId: 'usr-1', facilityId: 'FAC-PHARM-016' }]
      },
      {
        id: 'FAC-PHARM-019',
        normalizedKey: null,
        name: 'Farmacia CATENA FARMACIE',
        type: 'PHARMACY',
        address: 'Str. B-dul M.Viteazu 15',
        city: 'Sibiu',
        latitude: 45.7818,
        longitude: 24.1475,
        services: [
          { id: 'srv-2', serviceName: 'Eliberare rețete compensate CAS' },
          { id: 'srv-3', serviceName: 'Măsurare tensiune arterială' }
        ],
        regularSchedules: [
          { id: 'reg-2', dayOfWeek: 1, openMinute: 420, closeMinute: 1320, crossesMidnight: false },
          { id: 'reg-3', dayOfWeek: 6, openMinute: 480, closeMinute: 1320, crossesMidnight: false }
        ],
        holidaySchedules: [
          { id: 'hol-2', date: new Date('2026-08-15T00:00:00Z') },
          { id: 'hol-3', date: new Date('2026-12-01T00:00:00Z') }
        ],
        onCallRotations: [
          { id: 'rot-2', startsAt: start1, endsAt: end1 },
          { id: 'rot-3', startsAt: start2, endsAt: end2 }
        ],
        corrections: [{ id: 'corr-1', facilityId: 'FAC-PHARM-019' }],
        favorites: [
          { userId: 'usr-1', facilityId: 'FAC-PHARM-019' },
          { userId: 'usr-2', facilityId: 'FAC-PHARM-019' }
        ]
      }
    ];

    const callOrder = [];
    const mockTx = {
      regularSchedule: {
        update: vi.fn(async (args) => { callOrder.push(`reg.update:${args.where.id}`); }),
        delete: vi.fn(async (args) => { callOrder.push(`reg.delete:${args.where.id}`); })
      },
      holidaySchedule: {
        update: vi.fn(async (args) => { callOrder.push(`hol.update:${args.where.id}`); }),
        delete: vi.fn(async (args) => { callOrder.push(`hol.delete:${args.where.id}`); })
      },
      onCallRotation: {
        update: vi.fn(async (args) => { callOrder.push(`rot.update:${args.where.id}`); }),
        delete: vi.fn(async (args) => { callOrder.push(`rot.delete:${args.where.id}`); })
      },
      favorite: {
        update: vi.fn(async (args) => { callOrder.push(`fav.update:${args.where.userId_facilityId.userId}`); }),
        delete: vi.fn(async (args) => { callOrder.push(`fav.delete:${args.where.userId_facilityId.userId}`); })
      },
      scheduleCorrection: {
        updateMany: vi.fn(async () => { callOrder.push('corr.updateMany'); })
      },
      facilityService: {
        update: vi.fn(async (args) => { callOrder.push(`srv.update:${args.where.id}`); }),
        delete: vi.fn(async (args) => { callOrder.push(`srv.delete:${args.where.id}`); })
      },
      facility: {
        delete: vi.fn(async (args) => { callOrder.push(`fac.delete:${args.where.id}`); }),
        update: vi.fn(async (args) => { callOrder.push(`fac.update:${args.where.id}`); })
      }
    };

    const mockPrisma = {
      facility: {
        findMany: vi.fn(async () => dbRows),
        update: mockTx.facility.update
      },
      $transaction: vi.fn(async (fn) => fn(mockTx))
    };

    const summary = await deduplicateDatabaseFacilities(mockPrisma);

    expect(summary).toEqual({
      totalBefore: 2,
      totalAfter: 1,
      mergedDuplicatesCount: 1,
      normalizedCount: 1
    });

    // Non-overlapping records reassigned to primary FAC-PHARM-016
    expect(mockTx.regularSchedule.update).toHaveBeenCalledWith({
      where: { id: 'reg-3' },
      data: { facilityId: 'FAC-PHARM-016' }
    });
    expect(mockTx.holidaySchedule.update).toHaveBeenCalledWith({
      where: { id: 'hol-3' },
      data: { facilityId: 'FAC-PHARM-016' }
    });
    expect(mockTx.onCallRotation.update).toHaveBeenCalledWith({
      where: { id: 'rot-3' },
      data: { facilityId: 'FAC-PHARM-016' }
    });
    expect(mockTx.favorite.update).toHaveBeenCalledWith({
      where: { userId_facilityId: { userId: 'usr-2', facilityId: 'FAC-PHARM-019' } },
      data: { facilityId: 'FAC-PHARM-016' }
    });
    expect(mockTx.scheduleCorrection.updateMany).toHaveBeenCalledWith({
      where: { facilityId: 'FAC-PHARM-019' },
      data: { facilityId: 'FAC-PHARM-016' }
    });
    expect(mockTx.facilityService.update).toHaveBeenCalledWith({
      where: { id: 'srv-3' },
      data: { facilityId: 'FAC-PHARM-016' }
    });

    // Conflicting records on duplicate deleted cleanly
    expect(mockTx.regularSchedule.delete).toHaveBeenCalledWith({ where: { id: 'reg-2' } });
    expect(mockTx.holidaySchedule.delete).toHaveBeenCalledWith({ where: { id: 'hol-2' } });
    expect(mockTx.onCallRotation.delete).toHaveBeenCalledWith({ where: { id: 'rot-2' } });
    expect(mockTx.favorite.delete).toHaveBeenCalledWith({
      where: { userId_facilityId: { userId: 'usr-1', facilityId: 'FAC-PHARM-019' } }
    });
    expect(mockTx.facilityService.delete).toHaveBeenCalledWith({ where: { id: 'srv-2' } });

    // Reassignment happened strictly BEFORE deleting duplicate facility
    const deleteIdx = callOrder.indexOf('fac.delete:FAC-PHARM-019');
    expect(deleteIdx).toBeGreaterThan(callOrder.indexOf('rot.update:rot-3'));
    expect(deleteIdx).toBeGreaterThan(callOrder.indexOf('fav.update:usr-2'));
    expect(deleteIdx).toBeGreaterThan(callOrder.indexOf('reg.update:reg-3'));
    expect(deleteIdx).toBeGreaterThan(callOrder.indexOf('corr.updateMany'));

    // Primary updated with normalized name and normalizedKey
    expect(mockTx.facility.update).toHaveBeenCalledWith({
      where: { id: 'FAC-PHARM-016' },
      data: {
        name: 'Farmacia Catena',
        normalizedKey: 'PHARMACY|farmacia catena|sibiu|m viteazu 15'
      }
    });
  });

  it('5. seedDatabase uses upsert on normalizedKey and preserves favorites/corrections without wiping facilities', async () => {
    const facilityUpsertCalls = [];
    const mockPrisma = {
      user: { upsert: vi.fn(async () => ({})) },
      facility: {
        findMany: vi.fn(async () => []),
        findUnique: vi.fn(async () => null),
        update: vi.fn(async () => ({})),
        deleteMany: vi.fn(),
        upsert: vi.fn(async (args) => {
          facilityUpsertCalls.push(args);
          return args.create;
        })
      },
      favorite: { deleteMany: vi.fn() },
      scheduleCorrection: { deleteMany: vi.fn() },
      onCallRotation: { upsert: vi.fn(async () => ({})) }
    };

    const result = await seedDatabase(mockPrisma, { now: new Date('2026-11-29T12:00:00Z') });

    expect(result.facilitiesCount).toBe(63);
    expect(mockPrisma.facility.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.favorite.deleteMany).not.toHaveBeenCalled();
    expect(mockPrisma.scheduleCorrection.deleteMany).not.toHaveBeenCalled();

    expect(facilityUpsertCalls).toHaveLength(63);
    for (const call of facilityUpsertCalls) {
      expect(typeof call.where.normalizedKey).toBe('string');
      expect(call.where.normalizedKey.length).toBeGreaterThan(0);
      expect(call.create.normalizedKey).toBe(call.where.normalizedKey);
    }

    const catenaSample = facilityUpsertCalls.find(
      (c) => c.create.id === 'FAC-PHARM-016'
    );
    expect(catenaSample).toBeDefined();
    expect(catenaSample.where.normalizedKey).toBe('PHARMACY|farmacia catena|sibiu|m viteazu 15');
    expect(catenaSample.create.name).toBe('Farmacia Catena');
    expect(catenaSample.update.name).toBe('Farmacia Catena');

    expect(mockPrisma.onCallRotation.upsert).toHaveBeenCalledTimes(12);
  });
});
