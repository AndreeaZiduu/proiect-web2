import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../services/api';
import { FacilityCard } from './FacilityCard';
import { SibiuMap } from './SibiuMap';
import { LocationConsentModal } from './LocationConsentModal';

export const DEFAULT_SIBIU_CENTER = { lat: 45.7983, lng: 24.1256 };
const LOCATION_CONSENT_KEY = 'p10_location_consent';
const LOCATION_COORDS_KEY = 'p10_location_coords';
const LOCATION_SOURCE_KEY = 'p10_location_source';

function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  if (
    lat1 === null || lat1 === undefined ||
    lng1 === null || lng1 === undefined ||
    lat2 === null || lat2 === undefined ||
    lng2 === null || lng2 === undefined
  ) {
    return null;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function readStoredConsent() {
  try {
    return sessionStorage.getItem(LOCATION_CONSENT_KEY);
  } catch {
    return null;
  }
}

function readStoredCoords() {
  try {
    const raw = sessionStorage.getItem(LOCATION_COORDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.lat === 'number' && typeof parsed?.lng === 'number') {
      return { lat: parsed.lat, lng: parsed.lng };
    }
    return null;
  } catch {
    return null;
  }
}

function readStoredLocationSource() {
  try {
    return sessionStorage.getItem(LOCATION_SOURCE_KEY);
  } catch {
    return null;
  }
}

const EMPTY_MATCHED_SERVICES = [];

function readInitialUserLocation() {
  const consent = readStoredConsent();
  const source = readStoredLocationSource();
  if (source === 'manual' || consent === 'granted') {
    return readStoredCoords();
  }
  return null;
}

function sortFacilitiesByOrigin(list, origin) {
  return [...list]
    .map((fac) => ({
      ...fac,
      distanceKm: calculateDistanceKm(origin.lat, origin.lng, fac.latitude, fac.longitude)
    }))
    .sort((a, b) => {
      const distA = a.distanceKm !== null && a.distanceKm !== undefined ? a.distanceKm : 9999;
      const distB = b.distanceKm !== null && b.distanceKm !== undefined ? b.distanceKm : 9999;
      return distA - distB;
    });
}

const QUICK_SERVICE_SUGGESTIONS = [
  { label: 'Parasinus', query: 'Parasinus', icon: '💊' },
  { label: 'Nurofen Forte', query: 'Nurofen Forte', icon: '💊' },
  { label: 'Ventolin', query: 'Ventolin', icon: '🫁' },
  { label: 'Bravecto (antiparazitar câini)', query: 'Bravecto (antiparazitar câini)', icon: '🐾' },
  { label: 'Vaccinare antigripală în farmacie', query: 'Vaccinare antigripală în farmacie', icon: '💉' },
  { label: 'Eliberare rețete compensate CAS', query: 'Eliberare rețete compensate CAS', icon: '📋' },
  { label: 'Urgențe veterinare 24/7', query: 'Urgențe veterinare 24/7', icon: '🏥' },
  { label: 'Ecografie veterinară', query: 'Ecografie veterinară', icon: '🩻' }
];

/**
 * Normalizes Romanian search queries and facility strings:
 * - converts to lowercase
 * - strips Romanian diacritics (ă, â, î, ș/ş, ț/ţ)
 * - replaces punctuation (. - _ / , etc.) with spaces
 * - normalizes multiple whitespace
 */
export function normalizeSearchText(str) {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[șş]/g, 's')
    .replace(/[țţ]/g, 't')
    .replace(/[.\-_,/()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns facility services/medications matching the user's current search query.
 */
export function getMatchingServices(facility, query) {
  const normQ = normalizeSearchText(query);
  if (!normQ || normQ.length < 2 || !Array.isArray(facility?.services)) return [];
  const tokens = normQ.split(' ').filter(Boolean);
  if (tokens.length === 0) return [];

  return facility.services
    .map((s) => s.serviceName || s.name || s)
    .filter((name) => {
      const normService = normalizeSearchText(name);
      return (
        normService.includes(normQ) ||
        tokens.every((token) => normService.includes(token))
      );
    });
}

/**
 * Filters and ranks catalog services & medications for live autocomplete suggestions.
 */
export function getAutocompleteSuggestions(catalogItems, query, limit = 10) {
  const normQ = normalizeSearchText(query);
  if (!normQ || !Array.isArray(catalogItems)) return [];
  const tokens = normQ.split(' ').filter(Boolean);

  const scored = [];
  for (const item of catalogItems) {
    const normLabel = normalizeSearchText(item.label);
    const fullIdx = normLabel.indexOf(normQ);
    const allTokensMatch = tokens.every((t) => normLabel.includes(t));
    if (fullIdx === -1 && !allTokensMatch) continue;

    // Prioritize prefix matches, then earlier substring matches, then higher facility count
    const score =
      (normLabel.startsWith(normQ) ? 0 : fullIdx >= 0 ? 100 + fullIdx : 500) -
      Math.min(item.count || 0, 50) * 0.01;
    scored.push({ ...item, _score: score });
  }

  scored.sort((a, b) => a._score - b._score || a.label.localeCompare(b.label, 'ro'));
  return scored.slice(0, limit);
}

const STREET_PREFIX_TOKENS = new Set([
  'str', 'strada', 'b', 'dul', 'bdul', 'bd', 'bulevardul', 'bulevard',
  'calea', 'sos', 'soseaua', 'p', 'ta', 'piata', 'aleea', 'nr', 'bl', 'bloc', 'ap', 'sc'
]);

const STREET_ABBREVIATION_EXPANSIONS = [
  [/\bm\s+viteazu\b/g, 'm viteazu mihai viteazu'],
  [/\bnic\s+iorga\b/g, 'nic iorga nicolae iorga'],
  [/\bn\s+iorga\b/g, 'n iorga nicolae iorga'],
  [/\bn\s+balcescu\b/g, 'n balcescu nicolae balcescu'],
  [/\be\s+a\s+bielz\b/g, 'e a bielz eduard albert bielz'],
  [/\bgh\s+lazar\b/g, 'gh lazar gheorghe lazar'],
  [/\bc\s+gusteritei\b/g, 'c gusteritei calea gusteritei']
];

function stripStreetPrefixes(normalizedText) {
  if (!normalizedText) return '';
  return normalizedText
    .replace(/\bb\s+dul\b/g, ' ')
    .replace(/\bp\s+ta\b/g, ' ')
    .split(' ')
    .filter((token) => token && !STREET_PREFIX_TOKENS.has(token))
    .join(' ')
    .trim();
}

function expandStreetAbbreviations(normalizedText) {
  let expanded = normalizedText || '';
  for (const [pattern, replacement] of STREET_ABBREVIATION_EXPANSIONS) {
    expanded = expanded.replace(pattern, replacement);
  }
  return expanded;
}

/**
 * Checks whether a facility matches a normalized query across name, address, city, and services
 * (including diacritic-insensitive street matching and ignoring Str. / B-dul prefixes).
 */
export function matchesFacilityQuery(facility, normalizedQuery) {
  if (!normalizedQuery) return true;

  const normAddress = normalizeSearchText(facility.address || '');
  const expandedAddress = expandStreetAbbreviations(normAddress);
  const strippedAddress = stripStreetPrefixes(expandedAddress);
  const servicesText = Array.isArray(facility.services)
    ? facility.services.map((s) => s.serviceName || s.name || s).join(' ')
    : '';

  const rawText = `${facility.name || ''} ${facility.address || ''} ${facility.city || ''} ${servicesText}`;
  const target = `${normalizeSearchText(rawText)} ${expandedAddress} ${strippedAddress}`.trim();
  const targetNoSpaces = target.replace(/\s+/g, '');

  const strippedQuery = stripStreetPrefixes(normalizedQuery);
  const queriesToCheck = strippedQuery && strippedQuery !== normalizedQuery
    ? [normalizedQuery, strippedQuery]
    : [normalizedQuery];

  return queriesToCheck.some((q) => {
    const qNoSpaces = q.replace(/\s+/g, '');
    if (target.includes(q) || targetNoSpaces.includes(qNoSpaces)) {
      return true;
    }
    const tokens = q.split(' ').filter(Boolean);
    return tokens.length > 0 && tokens.every((token) => target.includes(token));
  });
}

export function isFacilityOnDuty(facility) {
  if (!facility) return false;
  const status = facility.status;
  if (typeof status === 'string') {
    return status === 'ON_DUTY' || status === 'ON_CALL';
  }
  if (
    status?.isOnCall ||
    status?.isOnDuty ||
    status?.code === 'ON_DUTY' ||
    status?.source === 'ON_CALL_ROTATION' ||
    status?.label === 'Deschis Non-Stop' ||
    facility.isOnDuty ||
    facility.onDuty ||
    facility.isOnCall
  ) {
    return true;
  }
  return Boolean(
    status?.isOpen &&
      Array.isArray(facility.regularSchedules) &&
      facility.regularSchedules.some((s) => s.openMinute === 0 && s.closeMinute === 1440)
  );
}

export function ExplorerView({
  theme,
  favorites = [],
  onToggleFavorite,
  onOpenDetails,
  routeTargetFacility = null,
  onClearRouteTarget,
  onOfflineChange
}) {
  const [searchParams, setSearchParams] = useSearchParams();

  // Parse incoming navigation parameters / query params (e.g. from DS-03 Emergency Guide)
  const parseFiltersFromUrl = useCallback((params) => {
    // 1. Category: PHARMACY, VET (or EMERGENCY_VET), or ALL
    const cat = (params.get('category') || params.get('type') || '').toUpperCase();
    let domain = 'all';
    if (cat === 'PHARMACY' || cat === 'FARMACII') {
      domain = 'PHARMACY';
    } else if (cat === 'VET' || cat === 'EMERGENCY_VET') {
      domain = 'EMERGENCY_VET';
    }

    // 2. Open Now: openNow=true or filter=open
    const openParam = params.get('openNow') || params.get('open');
    const filterParam = params.get('filter');
    const isOpen = openParam === 'true' || filterParam === 'open';

    // 3. On Duty: onDuty=true, onCall=true or filter=duty
    const dutyParam = params.get('onDuty') || params.get('onCall') || params.get('duty');
    const isOnDuty = dutyParam === 'true' || filterParam === 'duty';

    // 4. City: city=ALL or specific city name
    const cityParam = params.get('city');
    const city = (cityParam && cityParam.toUpperCase() !== 'ALL') ? cityParam : 'all';

    // 5. Search query: q
    const q = params.get('q') || '';

    return {
      domain,
      openNow: isOpen,
      onCall: isOnDuty,
      city,
      searchQuery: q
    };
  }, []);

  const [allFacilities, setAllFacilities] = useState(() => {
    const cached = api.getCachedFacilities();
    if (!cached || cached.length === 0) return [];
    const origin = readInitialUserLocation() || DEFAULT_SIBIU_CENTER;
    const sorted = sortFacilitiesByOrigin(cached, origin);
    api.seedFacilities(sorted);
    return sorted;
  });
  const allFacilitiesRef = useRef(allFacilities);
  useEffect(() => {
    allFacilitiesRef.current = allFacilities;
  }, [allFacilities]);
  const [loading, setLoading] = useState(() => allFacilities.length === 0);
  const [error, setError] = useState(null);

  // Initialize filters state from URL on mount
  const initialFilters = useMemo(() => parseFiltersFromUrl(searchParams), [parseFiltersFromUrl, searchParams]);

  const [searchQuery, setSearchQuery] = useState(initialFilters.searchQuery);
  const [selectedCity, setSelectedCity] = useState(initialFilters.city);
  const [selectedDomain, setSelectedDomain] = useState(initialFilters.domain);
  const [filterOpenNow, setFilterOpenNow] = useState(initialFilters.openNow);
  const [filterOnCall, setFilterOnCall] = useState(initialFilters.onCall);

  // Sync state when URL search params change (e.g. navigation from DS-03 emergency buttons or browser history)
  useEffect(() => {
    const updated = parseFiltersFromUrl(searchParams);
    setSelectedDomain(updated.domain);
    setFilterOpenNow(updated.openNow);
    setFilterOnCall(updated.onCall);
    setSelectedCity(updated.city);
    if (searchParams.has('q')) {
      setSearchQuery(updated.searchQuery);
    }
  }, [searchParams, parseFiltersFromUrl]);

  // Synchronize user filter interactions into URL search params
  const updateUrlParams = useCallback((overrides = {}) => {
    const domain = overrides.domain !== undefined ? overrides.domain : selectedDomain;
    const openNow = overrides.openNow !== undefined ? overrides.openNow : filterOpenNow;
    const onCall = overrides.onCall !== undefined ? overrides.onCall : filterOnCall;
    const city = overrides.city !== undefined ? overrides.city : selectedCity;
    const q = overrides.q !== undefined ? overrides.q : searchQuery;

    const next = {};
    if (domain === 'PHARMACY') next.category = 'PHARMACY';
    else if (domain === 'EMERGENCY_VET') next.category = 'VET';

    if (openNow) next.openNow = 'true';
    if (onCall) next.onDuty = 'true';

    if (city && city !== 'all') next.city = city;
    if (q && q.trim()) next.q = q.trim();

    setSearchParams(next, { replace: true });
  }, [selectedDomain, filterOpenNow, filterOnCall, selectedCity, searchQuery, setSearchParams]);

  // Geolocation consent & active origin (no silent navigator.geolocation call before user consent)
  const [showLocationPrompt, setShowLocationPrompt] = useState(() => readStoredConsent() === null);
  const [userLocation, setUserLocation] = useState(readInitialUserLocation);
  const [isRealLocation, setIsRealLocation] = useState(
    () => readStoredConsent() === 'granted' && Boolean(readStoredCoords()) && readStoredLocationSource() !== 'manual'
  );
  const [isManualLocation, setIsManualLocation] = useState(
    () => Boolean(readStoredCoords()) && readStoredLocationSource() === 'manual'
  );
  const [isPickingOrigin, setIsPickingOrigin] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState(null);

  const activeOrigin = useMemo(() => userLocation || DEFAULT_SIBIU_CENTER, [userLocation]);

  // Selected facility and routing
  const [selectedFacility, setSelectedFacility] = useState(null);
  const [selectedRouteFacility, setSelectedRouteFacility] = useState(null);
  const [routeData, setRouteData] = useState(null);
  const selectedRouteFacilityRef = useRef(null);
  const routeDataRef = useRef(null);
  const routeRequestIdRef = useRef(0);

  useEffect(() => {
    selectedRouteFacilityRef.current = selectedRouteFacility;
    routeDataRef.current = routeData;
  }, [selectedRouteFacility, routeData]);

  const cardsListRef = useRef(null);
  const handleSelectCard = useCallback((f) => {
    setSelectedFacility(f);
  }, []);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const searchContainerRef = useRef(null);

  const handleClearRoute = useCallback(() => {
    routeRequestIdRef.current += 1;
    setRouteData(null);
    setSelectedRouteFacility(null);
  }, []);

  const recalculateActiveRoute = useCallback((originCoords) => {
    if (routeDataRef.current && selectedRouteFacilityRef.current) {
      const target = selectedRouteFacilityRef.current;
      const reqId = ++routeRequestIdRef.current;
      api
        .getOsrmRoute(originCoords, { lat: target.latitude, lng: target.longitude })
        .then((updatedRoute) => {
          if (routeRequestIdRef.current === reqId) {
            setRouteData(updatedRoute);
          }
        });
    }
  }, []);

  const requestBrowserLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setUserLocation(null);
      setIsRealLocation(false);
      setIsManualLocation(false);
      setLocationError(
        'Browserul nu suportă localizarea GPS — folosim Centrul Sibiului ca punct de plecare.'
      );
      setIsLocating(false);
      return;
    }

    setIsLocating(true);
    setLocationError(null);
    setIsPickingOrigin(false);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };
        try {
          sessionStorage.setItem(LOCATION_CONSENT_KEY, 'granted');
          sessionStorage.setItem(LOCATION_COORDS_KEY, JSON.stringify(coords));
          sessionStorage.setItem(LOCATION_SOURCE_KEY, 'real');
        } catch {
          // Ignore storage restrictions
        }
        setUserLocation(coords);
        setIsRealLocation(true);
        setIsManualLocation(false);
        setIsLocating(false);
        setLocationError(null);
        setAllFacilities((prev) => {
          if (prev.length === 0) return prev;
          const sorted = sortFacilitiesByOrigin(prev, coords);
          api.seedFacilities(sorted);
          return sorted;
        });
        recalculateActiveRoute(coords);
      },
      (geoErr) => {
        const code = geoErr?.code;
        if (code === 1) {
          try {
            sessionStorage.setItem(LOCATION_CONSENT_KEY, 'denied');
            sessionStorage.removeItem(LOCATION_COORDS_KEY);
            sessionStorage.removeItem(LOCATION_SOURCE_KEY);
          } catch {
            // Ignore storage restrictions
          }
          setLocationError(
            'Accesul la locație este blocat în browser sau în setările sistemului (OS) — folosim Centrul Sibiului.'
          );
        } else if (code === 2) {
          try {
            sessionStorage.removeItem(LOCATION_COORDS_KEY);
            sessionStorage.removeItem(LOCATION_SOURCE_KEY);
          } catch {
            // Ignore storage restrictions
          }
          setLocationError(
            'Poziția dispozitivului este indisponibilă (setări OS / Wi-Fi) — folosim Centrul Sibiului.'
          );
        } else if (code === 3) {
          try {
            sessionStorage.removeItem(LOCATION_COORDS_KEY);
            sessionStorage.removeItem(LOCATION_SOURCE_KEY);
          } catch {
            // Ignore storage restrictions
          }
          setLocationError(
            'Detectarea locației a expirat (timeout) — folosim Centrul Sibiului ca punct de plecare.'
          );
        } else {
          setLocationError(
            'Nu am putut detecta locația curentă — folosim Centrul Sibiului ca punct de plecare.'
          );
        }
        setUserLocation(null);
        setIsRealLocation(false);
        setIsManualLocation(false);
        setIsLocating(false);
        recalculateActiveRoute(DEFAULT_SIBIU_CENTER);
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 300000
      }
    );
  }, [recalculateActiveRoute]);

  // Only refresh geolocation on mount if the user already granted consent for real GPS in this session
  useEffect(() => {
    if (readStoredConsent() === 'granted' && readStoredLocationSource() !== 'manual') {
      requestBrowserLocation();
    }
  }, [requestBrowserLocation]);

  const handleAllowLocation = useCallback(() => {
    try {
      sessionStorage.setItem(LOCATION_CONSENT_KEY, 'granted');
    } catch {
      // Ignore storage restrictions
    }
    setShowLocationPrompt(false);
    requestBrowserLocation();
  }, [requestBrowserLocation]);

  const handleDeclineLocation = useCallback(() => {
    try {
      sessionStorage.setItem(LOCATION_CONSENT_KEY, 'denied');
      sessionStorage.removeItem(LOCATION_COORDS_KEY);
      sessionStorage.removeItem(LOCATION_SOURCE_KEY);
    } catch {
      // Ignore storage restrictions
    }
    setShowLocationPrompt(false);
    setUserLocation(null);
    setIsRealLocation(false);
    setIsManualLocation(false);
    setIsPickingOrigin(false);
    setLocationError(null);
  }, []);

  const handlePickOriginOnMap = useCallback((coords) => {
    const nextCoords = {
      lat: Number(coords.lat),
      lng: Number(coords.lng)
    };
    try {
      sessionStorage.setItem(LOCATION_CONSENT_KEY, 'granted');
      sessionStorage.setItem(LOCATION_COORDS_KEY, JSON.stringify(nextCoords));
      sessionStorage.setItem(LOCATION_SOURCE_KEY, 'manual');
    } catch {
      // Ignore storage restrictions
    }
    setShowLocationPrompt(false);
    setUserLocation(nextCoords);
    setIsRealLocation(false);
    setIsManualLocation(true);
    setIsPickingOrigin(false);
    setLocationError(null);
    setAllFacilities((prev) => {
      if (prev.length === 0) return prev;
      const sorted = sortFacilitiesByOrigin(prev, nextCoords);
      api.seedFacilities(sorted);
      return sorted;
    });
    recalculateActiveRoute(nextCoords);
  }, [recalculateActiveRoute]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Mobile layout switch (List vs Map)
  const [mobileView, setMobileView] = useState('list'); // 'list' | 'map'

  useEffect(() => {
    const handleOnline = () => {
      if (onOfflineChange) onOfflineChange(false);
    };
    const handleOffline = () => {
      if (onOfflineChange) onOfflineChange(true);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [onOfflineChange]);

  // Fetch full facility dataset from backend with Haversine distances
  const fetchFacilities = useCallback(async (isBackground = false) => {
    if (!isBackground) {
      setLoading(true);
    }
    setError(null);
    try {
      const data = await api.getFacilities({
        lat: activeOrigin.lat,
        lng: activeOrigin.lng
      });
      if (data.isOffline) {
        if (onOfflineChange) onOfflineChange(true);
      } else {
        if (onOfflineChange) onOfflineChange(false);
      }
      const rawList = data.facilities || [];
      const withDistances = data.isOffline
        ? rawList.map((fac) => ({
            ...fac,
            distanceKm: calculateDistanceKm(
              activeOrigin.lat,
              activeOrigin.lng,
              fac.latitude,
              fac.longitude
            )
          }))
        : rawList;

      // Sort by Haversine distance ascending from active origin (D-005)
      const sorted = [...withDistances].sort((a, b) => {
        const distA = a.distanceKm !== null && a.distanceKm !== undefined ? a.distanceKm : 9999;
        const distB = b.distanceKm !== null && b.distanceKm !== undefined ? b.distanceKm : 9999;
        return distA - distB;
      });
      api.seedFacilities(sorted);
      setAllFacilities(sorted);
    } catch (err) {
      if (allFacilitiesRef.current.length === 0) {
        setError(err.message || 'Eroare la preluarea catalogului');
      }
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (onOfflineChange) onOfflineChange(true);
      }
    } finally {
      setLoading(false);
    }
  }, [activeOrigin.lat, activeOrigin.lng, onOfflineChange]);

  useEffect(() => {
    fetchFacilities(allFacilitiesRef.current.length > 0);
    // Auto re-evaluate every 60 seconds silently in the background without UI skeleton flickering
    const interval = setInterval(() => fetchFacilities(true), 60000);
    return () => clearInterval(interval);
  }, [fetchFacilities]);

  const catalogItems = useMemo(() => {
    const map = new Map();
    for (const fac of allFacilities) {
      const isVet = fac.type === 'EMERGENCY_VET';
      for (const srv of fac.services || []) {
        const label = srv.serviceName || srv.name || srv;
        if (!label) continue;
        const entry = map.get(label) || { label, count: 0, hasPharm: false, hasVet: false };
        entry.count += 1;
        if (isVet) entry.hasVet = true;
        else entry.hasPharm = true;
        map.set(label, entry);
      }
    }
    return Array.from(map.values()).map((entry) => ({
      ...entry,
      icon: entry.hasVet && !entry.hasPharm ? '🐾' : '💊'
    }));
  }, [allFacilities]);

  const autocompleteSuggestions = useMemo(
    () => getAutocompleteSuggestions(catalogItems, searchQuery, 10),
    [catalogItems, searchQuery]
  );

  // 1. Filter all facilities ONLY by city and search query
  const filteredBySearchAndCity = useMemo(() => {
    const normQ = normalizeSearchText(searchQuery);
    return allFacilities.filter((fac) => {
      // City filter
      if (selectedCity && selectedCity !== 'all' && fac.city !== selectedCity) {
        return false;
      }
      // Search filter with normalization
      if (normQ && !matchesFacilityQuery(fac, normQ)) {
        return false;
      }
      return true;
    });
  }, [allFacilities, selectedCity, searchQuery]);

  // 2. Requirement 1: Category counts computed from dataset filtered ONLY by city/search, NEVER by the active category tab!
  const counts = useMemo(() => {
    const total = filteredBySearchAndCity.length;
    const pharm = filteredBySearchAndCity.filter((f) => f.type === 'PHARMACY').length;
    const vet = filteredBySearchAndCity.filter((f) => f.type === 'EMERGENCY_VET').length;
    const open = filteredBySearchAndCity.filter((f) => f.status?.isOpen || isFacilityOnDuty(f)).length;
    const duty = filteredBySearchAndCity.filter((f) => isFacilityOnDuty(f)).length;
    return { total, pharm, vet, open, duty };
  }, [filteredBySearchAndCity]);

  // 3. Displayed facilities: apply category pill and status pills on top of filteredBySearchAndCity
  const displayedFacilities = useMemo(() => {
    return filteredBySearchAndCity.filter((fac) => {
      // Category pill filter: 'all', 'PHARMACY', 'EMERGENCY_VET'
      if (selectedDomain === 'PHARMACY' && fac.type !== 'PHARMACY') {
        return false;
      }
      if (selectedDomain === 'EMERGENCY_VET' && fac.type !== 'EMERGENCY_VET') {
        return false;
      }

      // Status filters
      if (filterOpenNow && !fac.status?.isOpen && !isFacilityOnDuty(fac)) {
        return false;
      }
      if (filterOnCall && !isFacilityOnDuty(fac)) {
        return false;
      }

      return true;
    });
  }, [filteredBySearchAndCity, selectedDomain, filterOpenNow, filterOnCall]);

  // Ensure selectedFacility updates when displayed facilities change so stale filtered-out facilities are not retained
  useEffect(() => {
    setSelectedFacility((prev) => {
      if (prev && displayedFacilities.some((f) => f.id === prev.id)) {
        return displayedFacilities.find((f) => f.id === prev.id) || prev;
      }
      return displayedFacilities[0] || null;
    });
  }, [displayedFacilities]);

  // Handle OSRM route calculation using user's detected coordinates or default Sibiu center
  const handleDrawRoute = useCallback(async (facility) => {
    const reqId = ++routeRequestIdRef.current;
    setSelectedFacility(facility);
    setSelectedRouteFacility(facility);
    setMobileView('map');
    const startPoint = activeOrigin;
    const endPoint = { lat: facility.latitude, lng: facility.longitude };
    const route = await api.getOsrmRoute(startPoint, endPoint);
    if (routeRequestIdRef.current === reqId) {
      if (route) {
        setRouteData(route);
      } else {
        setRouteData(null);
        setSelectedRouteFacility(null);
      }
    }
  }, [activeOrigin]);

  // Clear active route on Escape key
  useEffect(() => {
    if (!routeData && !selectedRouteFacility) return;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        handleClearRoute();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [routeData, selectedRouteFacility, handleClearRoute]);

  // Trigger route drawing if requested externally (e.g. from FacilityDetailModal or Favorites)
  useEffect(() => {
    if (routeTargetFacility) {
      handleDrawRoute(routeTargetFacility);
      if (onClearRouteTarget) {
        onClearRouteTarget();
      }
    }
  }, [routeTargetFacility, onClearRouteTarget, handleDrawRoute]);

  // Handle facility selection from map pin click with smooth scroll to matching card
  const handleSelectFacilityFromMap = (facility) => {
    setSelectedFacility(facility);
    requestAnimationFrame(() => {
      const children = cardsListRef.current?.children;
      const cardEl = children
        ? Array.from(children).find((el) => el.dataset?.facilityId === facility.id)
        : null;
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
  };

  const handleSelectDomain = (domain) => {
    setSelectedDomain(domain);
    updateUrlParams({ domain });
  };

  const handleToggleOpenNow = () => {
    const next = !filterOpenNow;
    setFilterOpenNow(next);
    updateUrlParams({ openNow: next });
  };

  const handleToggleOnCall = () => {
    const next = !filterOnCall;
    setFilterOnCall(next);
    updateUrlParams({ onCall: next });
  };

  const handleSelectCity = (city) => {
    setSelectedCity(city);
    updateUrlParams({ city });
  };

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCity('all');
    setSelectedDomain('all');
    setFilterOpenNow(false);
    setFilterOnCall(false);
    setSearchParams({}, { replace: true });
  };

  const isFavorited = (id) => favorites.some((f) => (f.facilityId || f.id) === id);

  return (
    <section className="screen-pane active-screen" id="paneDs01">
      <LocationConsentModal
        isOpen={showLocationPrompt}
        onAllow={handleAllowLocation}
        onDecline={handleDeclineLocation}
      />

      {/* 1. Explorer Filters Bar */}
      <div className="explorer-filters-row">
        {/* Search capsule, City dropdown & Quick Service Suggestions */}
        <div className="search-capsule-container" ref={searchContainerRef}>
          <div className="search-city-capsule">
            <span aria-hidden="true">🔍</span>
            <input
              type="text"
              placeholder='Caută farmacie, cabinet, stradă, serviciu sau medicament (ex: "Parasinus", "Bravecto", "Vaccinare antigripală")...'
              value={searchQuery}
              aria-label="Căutare unități, servicii și medicamente"
              onFocus={() => setIsSearchFocused(true)}
              onChange={(e) => {
                const nextVal = e.target.value;
                setSearchQuery(nextVal);
                setIsSearchFocused(true);
                if (!nextVal) {
                  updateUrlParams({ q: '' });
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  updateUrlParams({ q: searchQuery });
                  setIsSearchFocused(false);
                } else if (e.key === 'Escape') {
                  setIsSearchFocused(false);
                }
              }}
              onBlur={() => updateUrlParams({ q: searchQuery })}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                title="Șterge căutarea"
                aria-label="Șterge căutarea"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setSearchQuery('');
                  updateUrlParams({ q: '' });
                }}
              >
                ✕
              </button>
            )}
            <select
              className="city-dropdown-select"
              value={selectedCity}
              onChange={(e) => handleSelectCity(e.target.value)}
            >
              <option value="all">Tot Județul Sibiu</option>
              <option value="Sibiu">Sibiu</option>
              <option value="Mediaș">Mediaș</option>
              <option value="Cisnădie">Cisnădie</option>
              <option value="Șelimbăr">Șelimbăr</option>
              <option value="Avrig">Avrig</option>
            </select>
          </div>

          {isSearchFocused && (
            <div
              className="search-suggestions-dropdown"
              role="region"
              aria-label="Sugestii servicii și medicamente"
            >
              {searchQuery.trim() ? (
                <>
                  <div className="search-suggestions-header">
                    <span className="originle-kicker" style={{ margin: 0, fontSize: '10px' }}>
                      ● SUGESTII MEDICAMENTE & SERVICII
                    </span>
                    <span className="search-suggestions-hint">
                      {autocompleteSuggestions.length > 0
                        ? `${autocompleteSuggestions.length} potriviri în catalog`
                        : 'Filtrare după nume, stradă sau serviciu'}
                    </span>
                  </div>
                  {autocompleteSuggestions.length > 0 ? (
                    <div className="search-suggestions-chips">
                      {autocompleteSuggestions.map((item) => {
                        const isActive =
                          normalizeSearchText(searchQuery) === normalizeSearchText(item.label);
                        return (
                          <button
                            key={item.label}
                            type="button"
                            className={`service-suggestion-chip ${isActive ? 'active' : ''}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setSearchQuery(item.label);
                              updateUrlParams({ q: item.label });
                              setIsSearchFocused(false);
                            }}
                          >
                            <span aria-hidden="true">{item.icon}</span>
                            <span>{item.label}</span>
                            <span className="suggestion-count-badge">({item.count})</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="search-suggestions-hint" style={{ padding: '4px 0' }}>
                      Nicio etichetă exactă de medicament/serviciu — se caută și în numele sau adresa unităților.
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="search-suggestions-header">
                    <span className="originle-kicker" style={{ margin: 0, fontSize: '10px' }}>
                      ● CĂUTARE RAPIDĂ SERVICII & MEDICAMENTE
                    </span>
                    <span className="search-suggestions-hint">Click pentru filtrare instantanee</span>
                  </div>
                  <div className="search-suggestions-chips">
                    {QUICK_SERVICE_SUGGESTIONS.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className="service-suggestion-chip"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setSearchQuery(item.query);
                          updateUrlParams({ q: item.query });
                          setIsSearchFocused(false);
                        }}
                      >
                        <span aria-hidden="true">{item.icon}</span>
                        <span>{item.label}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Filter Chips */}
        <div className="chips-group">
          <button
            className={`filter-chip ${selectedDomain === 'all' ? 'active' : ''}`}
            onClick={() => handleSelectDomain('all')}
          >
            Toate ({counts.total})
          </button>
          <button
            className={`filter-chip ${selectedDomain === 'PHARMACY' ? 'active' : ''}`}
            onClick={() => handleSelectDomain(selectedDomain === 'PHARMACY' ? 'all' : 'PHARMACY')}
          >
            💊 Farmacii ({counts.pharm})
          </button>
          <button
            className={`filter-chip ${selectedDomain === 'EMERGENCY_VET' ? 'active' : ''}`}
            onClick={() => handleSelectDomain(selectedDomain === 'EMERGENCY_VET' ? 'all' : 'EMERGENCY_VET')}
          >
            🐾 Vet ({counts.vet})
          </button>
          <button
            className={`filter-chip ${filterOpenNow ? 'active' : ''}`}
            onClick={handleToggleOpenNow}
          >
            <span className="status-dot-core" style={{ background: 'var(--status-open-dot)' }} />
            Deschis Acum
          </button>
          <button
            className={`filter-chip ${filterOnCall ? 'active-duty' : ''}`}
            onClick={handleToggleOnCall}
          >
            <span className="status-dot-core pulse-dot" style={{ background: 'var(--status-duty-dot)' }} />
            De Gardă ({counts.duty})
          </button>
          <button
            type="button"
            className={`filter-chip location-chip ${isRealLocation ? 'active-location' : ''}`}
            onClick={handleAllowLocation}
            disabled={isLocating}
            title={
              isRealLocation
                ? 'Actualizează locația curentă din browser pentru sortare și traseu OSRM'
                : 'Detectează locația curentă din browser pentru sortare și traseu OSRM'
            }
          >
            <span>{isLocating ? '⏳ Se localizează...' : '📍 Locația mea'}</span>
          </button>
          <button
            type="button"
            className={`filter-chip location-chip ${isPickingOrigin || isManualLocation ? 'active-location' : ''}`}
            aria-pressed={isPickingOrigin}
            onClick={() => {
              setIsPickingOrigin((prev) => {
                const next = !prev;
                if (next) {
                  setMobileView('map');
                  setLocationError(null);
                }
                return next;
              });
            }}
            title="Activează și dă click oriunde pe hartă pentru a seta manual punctul de plecare"
          >
            <span>📌 Setează plecarea pe hartă</span>
          </button>
        </div>
      </div>

      {locationError && (
        <div className="location-feedback-banner" role="status">
          <span>ℹ️ {locationError}</span>
          <button
            type="button"
            className="location-feedback-close"
            onClick={() => setLocationError(null)}
            aria-label="Închide notificarea de locație"
          >
            ✕
          </button>
        </div>
      )}

      {/* Mobile Toggle Switch (Visible only on <1024px screens) */}
      <div className="mobile-view-toggle">
        <button
          className={`mobile-toggle-btn ${mobileView === 'list' ? 'active' : ''}`}
          onClick={() => setMobileView('list')}
        >
          📋 Listă Unități ({displayedFacilities.length})
        </button>
        <button
          className={`mobile-toggle-btn ${mobileView === 'map' ? 'active' : ''}`}
          onClick={() => setMobileView('map')}
        >
          🗺️ Hartă Interactivă
        </button>
      </div>

      {/* 2. Main Explorer Grid (Split-screen 40% list / 60% map) */}
      <div className="explorer-grid">
        {/* Left: Scrollable Cards Pane */}
        <div className={`cards-scroll-pane ${mobileView === 'map' ? 'mobile-hidden' : ''}`}>
          {/* Header row in list */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
            <span className="originle-kicker">
              ● CATALOG DISPONIBILITATE ({displayedFacilities.length} UNITĂȚI)
            </span>
            <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--text-muted)' }}>
              {isManualLocation
                ? 'Sortat după distanța de la punctul ales'
                : isRealLocation
                  ? 'Sortat după distanța de la locația ta'
                  : 'Sortat după distanță (Centrul Sibiului)'}
            </span>
          </div>

          {/* Loading Skeleton */}
          {loading && allFacilities.length === 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {[1, 2, 3].map((n) => (
                <div key={n} className="originle-card" style={{ padding: '20px' }}>
                  <div className="skeleton-bar" style={{ width: '40%', height: '14px', marginBottom: '10px' }} />
                  <div className="skeleton-bar" style={{ width: '70%', height: '20px', marginBottom: '8px' }} />
                  <div className="skeleton-bar" style={{ width: '50%', height: '14px', marginBottom: '14px' }} />
                  <div className="skeleton-bar" style={{ width: '100%', height: '36px', borderRadius: '9999px' }} />
                </div>
              ))}
            </div>
          )}

          {/* Empty State */}
          {!loading && !error && displayedFacilities.length === 0 && (
            <div className="originle-card" style={{ textAlign: 'center', padding: '48px 24px' }}>
              <div style={{ fontSize: '40px', marginBottom: '12px' }}>📭</div>
              <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 'var(--font-weight-bold)' }}>
                Nicio unitate găsită
              </h3>
              <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--text-secondary)', margin: '8px auto 20px auto', maxWidth: '320px' }}>
                Nu există unități care să corespundă filtrelor alese în Județul Sibiu.
              </p>
              <button
                type="button"
                className="pill-btn pill-btn-primary"
                onClick={handleResetFilters}
              >
                Resetează filtrele
              </button>
            </div>
          )}

          {/* Error State */}
          {error && (
            <div className="error-alert-banner">
              <div style={{ fontSize: '36px', marginBottom: '8px' }}>⚠️</div>
              <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 'var(--font-weight-bold)' }}>
                Eroare conectare Catalog Sibiu
              </h3>
              <p style={{ fontSize: 'var(--font-size-sm)', margin: '6px 0 16px 0' }}>
                {error || 'Nu s-au putut prelua datele în timp real (503 Service Unavailable).'}
              </p>
              <button
                type="button"
                className="pill-btn pill-btn-emergency"
                onClick={() => fetchFacilities(false)}
              >
                Reîncearcă conexiunea
              </button>
            </div>
          )}

          {/* Real Facilities List */}
          {(!loading || displayedFacilities.length > 0) && !error && displayedFacilities.length > 0 && (
            <div ref={cardsListRef} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {displayedFacilities.map((fac) => (
                <FacilityCard
                  key={fac.id}
                  facility={fac}
                  searchQuery={searchQuery}
                  matchedServices={searchQuery ? getMatchingServices(fac, searchQuery) : EMPTY_MATCHED_SERVICES}
                  isSelected={selectedFacility?.id === fac.id}
                  isRouteActive={Boolean(routeData && selectedRouteFacility?.id === fac.id)}
                  isFavorited={isFavorited(fac.id)}
                  onSelect={handleSelectCard}
                  onToggleFavorite={onToggleFavorite}
                  onOpenDetails={onOpenDetails}
                  onDrawRoute={handleDrawRoute}
                  onClearRoute={handleClearRoute}
                />
              ))}
            </div>
          )}
        </div>

        {/* Right: Interactive Map Pane */}
        <div className={`map-container-pane ${mobileView === 'map' ? 'mobile-visible' : ''}`}>
          <SibiuMap
            facilities={displayedFacilities}
            selectedFacility={selectedFacility}
            selectedRouteFacility={selectedRouteFacility}
            routeData={routeData}
            userLocation={userLocation}
            isRealLocation={isRealLocation}
            isManualLocation={isManualLocation}
            isPickingOrigin={isPickingOrigin}
            theme={theme}
            onSelectFacility={handleSelectFacilityFromMap}
            onOpenDetails={onOpenDetails}
            onPickOrigin={handlePickOriginOnMap}
            onCancelPickOrigin={() => setIsPickingOrigin(false)}
            onClearRoute={handleClearRoute}
          />
        </div>
      </div>
    </section>
  );
}
