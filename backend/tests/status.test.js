import { describe, it, expect } from 'vitest';
import { getFacilityStatus, shouldAutoApproveCorrection } from '../src/status.js';

const basePharmacy = {
  id: 'fac-1',
  name: 'Farmacia Test Sibiu',
  regularSchedules: [
    // Luni (1): 08:00-13:00 și 14:00-20:00 (cu pauză de prânz)
    { dayOfWeek: 1, openMinute: 8 * 60, closeMinute: 13 * 60, crossesMidnight: false },
    { dayOfWeek: 1, openMinute: 14 * 60, closeMinute: 20 * 60, crossesMidnight: false },
    // Vineri (5): tură de noapte 22:00-06:00
    { dayOfWeek: 5, openMinute: 22 * 60, closeMinute: 6 * 60, crossesMidnight: true }
  ],
  holidaySchedules: [],
  onCallRotations: [],
  corrections: []
};

describe('getFacilityStatus - 5 surse de adevăr (Europe/Bucharest)', () => {
  it('1. Deschis în program normal dimineața', () => {
    const res = getFacilityStatus(basePharmacy, new Date('2026-11-16T10:00:00+02:00')); // Luni
    expect(res.isOpen).toBe(true);
    expect(res.code).toBe('OPEN');
    expect(res.source).toBe('REGULAR_SCHEDULE');
  });

  it('2. Închis în pauza de prânz și afișează ora redeschiderii', () => {
    const res = getFacilityStatus(basePharmacy, new Date('2026-11-16T13:30:00+02:00'));
    expect(res.isOpen).toBe(false);
    expect(res.label).toBe('Se deschide la 14:00');
  });

  it('3. Se închide în mai puțin de 30 de minute (CLOSING_SOON)', () => {
    const res = getFacilityStatus(basePharmacy, new Date('2026-11-16T19:40:00+02:00'));
    expect(res.isOpen).toBe(true);
    expect(res.code).toBe('CLOSING_SOON');
    expect(res.label).toContain('20 min');
  });

  it('4. Închis după terminarea programului de seară', () => {
    const res = getFacilityStatus(basePharmacy, new Date('2026-11-16T21:00:00+02:00'));
    expect(res.isOpen).toBe(false);
    expect(res.label).toBe('Închis acum');
  });

  it('5. Închis dimineața devreme înainte de deschidere', () => {
    const res = getFacilityStatus(basePharmacy, new Date('2026-11-16T07:15:00+02:00'));
    expect(res.isOpen).toBe(false);
    expect(res.label).toBe('Se deschide la 08:00');
  });

  it('6. Deschis în tură peste miezul nopții (înainte de 00:00)', () => {
    const res = getFacilityStatus(basePharmacy, new Date('2026-11-20T23:30:00+02:00')); // Vineri 23:30
    expect(res.isOpen).toBe(true);
    expect(res.label).toBe('Deschis până la 06:00');
  });

  it('7. Deschis în tură peste miezul nopții (după 00:00, sâmbătă dimineața)', () => {
    const res = getFacilityStatus(basePharmacy, new Date('2026-11-21T03:15:00+02:00')); // Sâmbătă 03:15
    expect(res.isOpen).toBe(true);
    expect(res.source).toBe('REGULAR_SCHEDULE');
  });

  it('8. Excepție de sărbătoare legală - închis toată ziua', () => {
    const fac = {
      ...basePharmacy,
      holidaySchedules: [{ date: '2026-12-25', holidayName: 'Crăciun', isClosed: true }]
    };
    const res = getFacilityStatus(fac, new Date('2026-12-25T10:30:00+02:00'));
    expect(res.isOpen).toBe(false);
    expect(res.source).toBe('HOLIDAY_SCHEDULE');
    expect(res.label).toContain('Crăciun');
  });

  it('9. Excepție de sărbătoare legală - program redus (deschis în interval)', () => {
    const fac = {
      ...basePharmacy,
      holidaySchedules: [
        { date: '2026-12-24', holidayName: 'Ajun Crăciun', isClosed: false, openMinute: 9 * 60, closeMinute: 14 * 60 }
      ]
    };
    const res = getFacilityStatus(fac, new Date('2026-12-24T11:00:00+02:00'));
    expect(res.isOpen).toBe(true);
    expect(res.source).toBe('HOLIDAY_SCHEDULE');
  });

  it('10. Rotație de gardă în noaptea de Revelion suprascrie sărbătoarea și programul normal', () => {
    const fac = {
      ...basePharmacy,
      holidaySchedules: [{ date: '2027-01-01', holidayName: 'Anul Nou', isClosed: true }],
      onCallRotations: [
        {
          startsAt: '2026-12-31T20:00:00+02:00',
          endsAt: '2027-01-01T08:00:00+02:00'
        }
      ]
    };
    const res = getFacilityStatus(fac, new Date('2027-01-01T02:30:00+02:00'));
    expect(res.isOpen).toBe(true);
    expect(res.isOnCall).toBe(true);
    expect(res.source).toBe('ON_CALL_ROTATION');
  });

  it('11. Corecție aprobată de utilizator suprascrie programul normal', () => {
    const fac = {
      ...basePharmacy,
      corrections: [
        {
          status: 'APPROVED',
          proposedNote: 'Program prelungit azi',
          proposedOpenMin: 8 * 60,
          proposedCloseMin: 22 * 60,
          isClosedOverride: false,
          validFrom: '2026-11-16T00:00:00+02:00',
          validUntil: '2026-11-16T23:59:59+02:00'
        }
      ]
    };
    const res = getFacilityStatus(fac, new Date('2026-11-16T21:00:00+02:00'));
    expect(res.isOpen).toBe(true);
    expect(res.source).toBe('APPROVED_CORRECTION');
  });

  it('12. Corecție aprobată pentru închidere temporară (inventar / pană curent)', () => {
    const fac = {
      ...basePharmacy,
      corrections: [
        {
          status: 'APPROVED',
          proposedNote: 'Închis pentru inventar',
          isClosedOverride: true,
          validFrom: '2026-11-16T08:00:00+02:00',
          validUntil: '2026-11-16T18:00:00+02:00'
        }
      ]
    };
    const res = getFacilityStatus(fac, new Date('2026-11-16T10:30:00+02:00'));
    expect(res.isOpen).toBe(false);
    expect(res.source).toBe('APPROVED_CORRECTION');
    expect(res.label).toContain('inventar');
  });

  it('13. Corecție expirată este ignorată', () => {
    const fac = {
      ...basePharmacy,
      corrections: [
        {
          status: 'APPROVED',
          proposedNote: 'Corecție veche',
          isClosedOverride: true,
          validFrom: '2026-11-10T08:00:00+02:00',
          validUntil: '2026-11-10T18:00:00+02:00'
        }
      ]
    };
    const res = getFacilityStatus(fac, new Date('2026-11-16T10:30:00+02:00'));
    expect(res.isOpen).toBe(true);
    expect(res.source).toBe('REGULAR_SCHEDULE');
  });

  it('14. Corecție PENDING (neaprobată încă) nu afectează starea publică', () => {
    const fac = {
      ...basePharmacy,
      corrections: [
        {
          status: 'PENDING',
          proposedNote: 'Neconfirmat',
          isClosedOverride: true,
          validFrom: '2026-11-16T00:00:00+02:00',
          validUntil: '2026-11-16T23:59:59+02:00'
        }
      ]
    };
    const res = getFacilityStatus(fac, new Date('2026-11-16T10:30:00+02:00'));
    expect(res.isOpen).toBe(true);
  });

  it('15. Unitate Non-Stop (00:00 - 24:00)', () => {
    const nonstop = {
      ...basePharmacy,
      regularSchedules: [{ dayOfWeek: 0, openMinute: 0, closeMinute: 1440, crossesMidnight: false }]
    };
    const res = getFacilityStatus(nonstop, new Date('2026-11-15T04:00:00+02:00')); // Duminică
    expect(res.isOpen).toBe(true);
    expect(res.label).toBe('Deschis Non-Stop');
  });

  it('16. Schimbarea orei în Europe/Bucharest (trecerea la ora de vară în ultima duminică din martie)', () => {
    const dstFacility = {
      ...basePharmacy,
      regularSchedules: [{ dayOfWeek: 0, openMinute: 0, closeMinute: 1440, crossesMidnight: false }]
    };
    // 29 martie 2026 ora 03:30 EEST (+03:00)
    const res = getFacilityStatus(dstFacility, new Date('2026-03-29T03:30:00+03:00'));
    expect(res.isOpen).toBe(true);
    expect(res.source).toBe('REGULAR_SCHEDULE');
  });

  it('17. Spital veterinar de urgență Non-Stop (EMERGENCY_VET)', () => {
    const emergencyVet = {
      id: 'vet-1',
      name: 'Spital Veterinar Non-Stop Sibiu',
      type: 'EMERGENCY_VET',
      regularSchedules: [0, 1, 2, 3, 4, 5, 6].map((day) => ({
        dayOfWeek: day,
        openMinute: 0,
        closeMinute: 1440,
        crossesMidnight: false
      })),
      holidaySchedules: [],
      onCallRotations: [],
      corrections: []
    };
    const res = getFacilityStatus(emergencyVet, new Date('2026-11-17T03:00:00+02:00'));
    expect(res.isOpen).toBe(true);
    expect(res.code).toBe('OPEN');
    expect(res.label).toBe('Deschis Non-Stop');
  });

  it('18. Cabinet veterinar (EMERGENCY_VET) cu rotație activă de gardă în afara programului', () => {
    const vetClinic = {
      id: 'vet-2',
      name: 'Clinica Veterinară Sibiu',
      type: 'EMERGENCY_VET',
      regularSchedules: [
        { dayOfWeek: 2, openMinute: 9 * 60, closeMinute: 19 * 60, crossesMidnight: false }
      ],
      holidaySchedules: [],
      onCallRotations: [
        {
          startsAt: '2026-11-17T19:00:00+02:00',
          endsAt: '2026-11-18T08:00:00+02:00'
        }
      ],
      corrections: []
    };
    // Marți ora 22:30 (în afara programului de lucru de zi 09:00-19:00)
    const res = getFacilityStatus(vetClinic, new Date('2026-11-17T22:30:00+02:00'));
    expect(res.isOpen).toBe(true);
    expect(res.isOnCall).toBe(true);
    expect(res.source).toBe('ON_CALL_ROTATION');
    expect(res.label).toBe('Deschis acum (De gardă)');
  });

  it('19. Cabinet veterinar (EMERGENCY_VET) închis de sărbători fără gardă', () => {
    const vetClinic = {
      id: 'vet-3',
      name: 'Cabinet Veterinar Mediaș',
      type: 'EMERGENCY_VET',
      regularSchedules: [
        { dayOfWeek: 5, openMinute: 9 * 60, closeMinute: 17 * 60, crossesMidnight: false }
      ],
      holidaySchedules: [
        { date: '2026-12-25', holidayName: 'Crăciun', isClosed: true }
      ],
      onCallRotations: [],
      corrections: []
    };
    const res = getFacilityStatus(vetClinic, new Date('2026-12-25T11:00:00+02:00'));
    expect(res.isOpen).toBe(false);
    expect(res.code).toBe('CLOSED');
    expect(res.source).toBe('HOLIDAY_SCHEDULE');
    expect(res.label).toContain('Crăciun');
  });

  it('20. Excepție de sărbătoare legală cu paranteze în nume nu generează paranteze imbricate', () => {
    const vetEmergencyHoliday = {
      ...basePharmacy,
      holidaySchedules: [
        {
          date: '2026-11-30',
          holidayName: 'Sfântul Andrei (Urgențe telefonice la 0740 227 766)',
          isClosed: false,
          openMinute: 0,
          closeMinute: 1440
        }
      ]
    };
    const res = getFacilityStatus(vetEmergencyHoliday, new Date('2026-11-30T14:30:00+02:00'));
    expect(res.isOpen).toBe(true);
    expect(res.source).toBe('HOLIDAY_SCHEDULE');
    expect(res.label).toBe('Deschis până la 00:00 • Sfântul Andrei — Urgențe telefonice la 0740 227 766');
    expect(res.label).not.toContain('(');
    expect(res.label).not.toContain(')');
  });

  it('21. Excepție de sărbătoare cu paranteze multiple/imbricate (închidere în curând / înainte de deschidere / închis)', () => {
    const fac = {
      ...basePharmacy,
      holidaySchedules: [
        {
          date: '2026-12-01',
          holidayName: 'Ziua Națională a României (Program redus (urgențe))',
          isClosed: false,
          openMinute: 9 * 60,
          closeMinute: 13 * 60
        }
      ]
    };

    const beforeOpen = getFacilityStatus(fac, new Date('2026-12-01T08:15:00+02:00'));
    expect(beforeOpen.isOpen).toBe(false);
    expect(beforeOpen.label).toBe('Se deschide la 09:00 • Ziua Națională a României — Program redus — urgențe');

    const closingSoon = getFacilityStatus(fac, new Date('2026-12-01T12:45:00+02:00'));
    expect(closingSoon.isOpen).toBe(true);
    expect(closingSoon.code).toBe('CLOSING_SOON');
    expect(closingSoon.label).toBe('Se închide în 15 min • Ziua Națională a României — Program redus — urgențe');

    const afterClose = getFacilityStatus(fac, new Date('2026-12-01T15:00:00+02:00'));
    expect(afterClose.isOpen).toBe(false);
    expect(afterClose.label).toBe('Închis • Ziua Națională a României — Program redus — urgențe');
  });

  describe('D-001: Praguri confirmare comunitară (4 voturi pauză / 8 voturi orar general)', () => {
    it('20. Corecție pauză/închidere temporară (isClosedOverride) necesită 4 confirmări pentru auto-aprobare', () => {
      const pauseCorrection = {
        isClosedOverride: true,
        confirmations: 3
      };
      expect(shouldAutoApproveCorrection(pauseCorrection)).toBe(false);

      pauseCorrection.confirmations = 4;
      expect(shouldAutoApproveCorrection(pauseCorrection)).toBe(true);

      pauseCorrection.confirmations = 6;
      expect(shouldAutoApproveCorrection(pauseCorrection)).toBe(true);
    });

    it('21. Corecție orar general necesită 8 confirmări pentru auto-aprobare', () => {
      const generalCorrection = {
        isClosedOverride: false,
        confirmations: 7
      };
      expect(shouldAutoApproveCorrection(generalCorrection)).toBe(false);

      generalCorrection.confirmations = 8;
      expect(shouldAutoApproveCorrection(generalCorrection)).toBe(true);

      generalCorrection.confirmations = 10;
      expect(shouldAutoApproveCorrection(generalCorrection)).toBe(true);
    });

    it('22. Corecție invalidă sau fără confirmări nu se auto-aprobă', () => {
      expect(shouldAutoApproveCorrection(null)).toBe(false);
      expect(shouldAutoApproveCorrection({})).toBe(false);
      expect(shouldAutoApproveCorrection({ confirmations: 0 })).toBe(false);
    });
  });
});
