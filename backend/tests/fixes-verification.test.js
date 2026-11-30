import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { app, prisma } from '../src/server.js';
import {
  resolveCanonicalFacilityName,
  deduplicateDatabaseFacilities,
  buildFacilityNormalizedKey
} from '../prisma/seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

describe('Verification of Fixes 2, 3, and 4', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('Fix 2: GET /api/facilities/:id returns 200 with status, 404 when missing, and 400 on invalid ?at', async () => {
    vi.spyOn(prisma.facility, 'findUnique').mockResolvedValueOnce({
      id: 'FAC-PHARM-002',
      name: 'Farmacia Catena',
      type: 'PHARMACY',
      address: 'B-dul M.Viteazu nr.11',
      city: 'Sibiu',
      latitude: 45.7824,
      longitude: 24.1481,
      phone: '0269/420162',
      sourceName: 'Colegiul Farmaciștilor Sibiu',
      services: [{ id: 's1', serviceName: 'Program Non-Stop' }],
      regularSchedules: [0, 1, 2, 3, 4, 5, 6].map((d) => ({
        id: `reg-${d}`,
        dayOfWeek: d,
        openMinute: 0,
        closeMinute: 1440,
        crossesMidnight: false
      })),
      holidaySchedules: [],
      onCallRotations: [],
      corrections: []
    });

    const okRes = await request(app).get('/api/facilities/FAC-PHARM-002');
    expect(okRes.status).toBe(200);
    expect(okRes.body.id).toBe('FAC-PHARM-002');
    expect(okRes.body.status).toBeDefined();
    expect(okRes.body.status.isOpen).toBe(true);

    vi.spyOn(prisma.facility, 'findUnique').mockResolvedValueOnce(null);
    const notFoundRes = await request(app).get('/api/facilities/FAC-DOES-NOT-EXIST');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error).toBe('Unitatea nu a fost găsită');

    const badDateRes = await request(app).get('/api/facilities/FAC-PHARM-002?at=invalid-date');
    expect(badDateRes.status).toBe(400);
  });

  it('Fix 3: sibiu-facilities.json and deduplicateDatabaseFacilities rename all Adefarm Plus to Farmacia Catena without duplicates', async () => {
    expect(resolveCanonicalFacilityName('Adefarm Plus')).toBe('Farmacia Catena');
    expect(resolveCanonicalFacilityName('Adefarm Plus Cedonia')).toBe('Farmacia Catena');

    const facilitiesPath = path.resolve(__dirname, '../../sibiu-facilities.json');
    const rawFacilities = JSON.parse(fs.readFileSync(facilitiesPath, 'utf8'));
    const adefarmEntries = rawFacilities.filter((f) => /adefarm/i.test(f.name));
    expect(adefarmEntries).toHaveLength(0);

    for (const id of ['FAC-PHARM-001', 'FAC-PHARM-002', 'FAC-PHARM-003']) {
      const fac = rawFacilities.find((f) => f.id === id);
      expect(fac?.name).toBe('Farmacia Catena');
    }

    const mockTx = {
      regularSchedule: { update: vi.fn(), delete: vi.fn() },
      holidaySchedule: { update: vi.fn(), delete: vi.fn() },
      onCallRotation: { update: vi.fn(), delete: vi.fn() },
      favorite: { update: vi.fn(), delete: vi.fn() },
      scheduleCorrection: { updateMany: vi.fn() },
      facilityService: { update: vi.fn(), delete: vi.fn() },
      facility: { delete: vi.fn(), update: vi.fn() }
    };
    const mockPrisma = {
      facility: {
        findMany: vi.fn(async () => [
          {
            id: 'FAC-PHARM-001',
            normalizedKey: 'PHARMACY|adefarm plus|sibiu|tribunei 1',
            name: 'Adefarm Plus',
            type: 'PHARMACY',
            address: 'str.Tribunei nr.1',
            city: 'Sibiu',
            latitude: 45.7931,
            longitude: 24.1486,
            services: [],
            regularSchedules: [],
            holidaySchedules: [],
            onCallRotations: [],
            corrections: [],
            favorites: []
          },
          {
            id: 'FAC-PHARM-999',
            normalizedKey: 'PHARMACY|farmacia catena|sibiu|tribunei 1',
            name: 'Farmacia Catena',
            type: 'PHARMACY',
            address: 'Str. Tribunei, nr. 1',
            city: 'Sibiu',
            latitude: 45.7931,
            longitude: 24.1486,
            services: [],
            regularSchedules: [],
            holidaySchedules: [],
            onCallRotations: [],
            corrections: [],
            favorites: []
          }
        ]),
        update: mockTx.facility.update
      },
      $transaction: vi.fn(async (fn) => fn(mockTx))
    };

    const summary = await deduplicateDatabaseFacilities(mockPrisma);
    expect(summary.mergedDuplicatesCount).toBe(1);
    expect(mockTx.facility.delete).toHaveBeenCalledWith({ where: { id: 'FAC-PHARM-999' } });
    expect(mockTx.facility.update).toHaveBeenCalledWith({
      where: { id: 'FAC-PHARM-001' },
      data: {
        name: 'Farmacia Catena',
        normalizedKey: buildFacilityNormalizedKey({
          type: 'PHARMACY',
          name: 'Farmacia Catena',
          city: 'Sibiu',
          address: 'str.Tribunei nr.1'
        })
      }
    });
  });

  it('Fix 4: GET /api/facilities?q= matches street/address queries ignoring diacritics, prefixes, and abbreviations', async () => {
    const sampleFacilities = [
      {
        id: 'FAC-PHARM-002',
        name: 'Farmacia Catena',
        type: 'PHARMACY',
        address: 'B-dul M.Viteazu nr.11',
        city: 'Sibiu',
        latitude: 45.7824,
        longitude: 24.1481,
        phone: '0269/420162',
        services: [],
        regularSchedules: [],
        holidaySchedules: [],
        onCallRotations: [],
        corrections: []
      },
      {
        id: 'FAC-PHARM-028',
        name: 'Help Net Farma 405',
        type: 'PHARMACY',
        address: 'str.Constituţiei nr.23',
        city: 'Sibiu',
        latitude: 45.7954,
        longitude: 24.1582,
        phone: '0732/500137',
        services: [],
        regularSchedules: [],
        holidaySchedules: [],
        onCallRotations: [],
        corrections: []
      },
      {
        id: 'FAC-PHARM-030',
        name: 'Sanmarco',
        type: 'PHARMACY',
        address: 'Str. Nic. Iorga nr..52 complex Cedonia',
        city: 'Sibiu',
        latitude: 45.7795,
        longitude: 24.1558,
        phone: '0269232187',
        services: [],
        regularSchedules: [],
        holidaySchedules: [],
        onCallRotations: [],
        corrections: []
      }
    ];

    vi.spyOn(prisma.facility, 'findMany').mockResolvedValue(sampleFacilities);

    const resViteazu = await request(app).get('/api/facilities?q=mihai%20viteazu');
    expect(resViteazu.status).toBe(200);
    expect(resViteazu.body.facilities.map((f) => f.id)).toEqual(['FAC-PHARM-002']);

    const resPrefix = await request(app).get('/api/facilities?q=B-dul%20Viteazu');
    expect(resPrefix.status).toBe(200);
    expect(resPrefix.body.facilities.map((f) => f.id)).toEqual(['FAC-PHARM-002']);

    const resConstitutiei = await request(app).get('/api/facilities?q=constitutiei');
    expect(resConstitutiei.status).toBe(200);
    expect(resConstitutiei.body.facilities.map((f) => f.id)).toEqual(['FAC-PHARM-028']);

    const resIorga = await request(app).get('/api/facilities?q=nicolae%20iorga');
    expect(resIorga.status).toBe(200);
    expect(resIorga.body.facilities.map((f) => f.id)).toEqual(['FAC-PHARM-030']);
  });
});
