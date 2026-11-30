import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api';

const client = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json'
  }
});

// In-memory caches & in-flight deduplication for instantaneous facility details (DS-02)
const DETAIL_CACHE_FRESH_MS = 10000;
const facilityCache = new Map();
const facilityDetailCache = new Map();
const inFlightFacilityRequests = new Map();
const inFlightFacilitiesRequests = new Map();

function mergeFacilityDistance(target, fallback) {
  if (!target) return target;
  if (
    fallback &&
    fallback.id === target.id &&
    target.distanceKm == null &&
    fallback.distanceKm != null
  ) {
    return { ...target, distanceKm: fallback.distanceKm };
  }
  return target;
}

function cacheFacilitiesList(list) {
  if (!Array.isArray(list)) return;
  for (const fac of list) {
    if (fac && fac.id) {
      const prevSummary = facilityCache.get(fac.id);
      facilityCache.set(fac.id, mergeFacilityDistance(fac, prevSummary));
      const detailEntry = facilityDetailCache.get(fac.id);
      if (detailEntry?.data && fac.distanceKm != null) {
        facilityDetailCache.set(fac.id, {
          ...detailEntry,
          data: { ...detailEntry.data, distanceKm: fac.distanceKm }
        });
      }
    }
  }
}

function readCachedFacilitiesPayload() {
  try {
    const cached = localStorage.getItem('cached_facilities');
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed?.facilities)) {
        cacheFacilitiesList(parsed.facilities);
        return parsed;
      }
    }
  } catch {
    // Ignore localStorage parse errors
  }
  return null;
}

function readLocalFacilityById(id) {
  if (!id) return null;
  const cachedPayload = readCachedFacilitiesPayload();
  if (cachedPayload?.facilities) {
    const found = cachedPayload.facilities.find((f) => f && f.id === id);
    if (found) return found;
  }

  try {
    const savedFavs = localStorage.getItem('local_favorites');
    if (savedFavs) {
      const parsedFavs = JSON.parse(savedFavs);
      if (Array.isArray(parsedFavs)) {
        for (const fav of parsedFavs) {
          const fac = fav?.facility || fav;
          if (fac && fac.id === id && fac.name) {
            return fac;
          }
        }
      }
    }
  } catch {
    // Ignore localStorage parse errors
  }
  return null;
}

function buildParamsKey(params = {}) {
  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(entries);
}

// Attach JWT token from localStorage if present
client.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/**
 * Synchronously returns the best cached facility record for `id` if present.
 */
export function getCachedFacilityById(id, candidate = null) {
  if (!id) return null;
  const detailEntry = facilityDetailCache.get(id);
  const validCandidate = candidate && candidate.id === id && candidate.name ? candidate : null;
  const summary = facilityCache.get(id) || readLocalFacilityById(id);

  if (detailEntry?.data) {
    return mergeFacilityDistance(detailEntry.data, validCandidate || summary);
  }
  if (validCandidate) {
    const candidateHasSchedules = Array.isArray(validCandidate.regularSchedules);
    const summaryHasSchedules = Array.isArray(summary?.regularSchedules);
    if (!candidateHasSchedules && summaryHasSchedules) {
      return mergeFacilityDistance(summary, validCandidate);
    }
    return mergeFacilityDistance(validCandidate, summary);
  }
  return summary || null;
}

/**
 * Fetches full facility details by ID with in-flight deduplication and cache hydration.
 */
export async function getFacilityById(id, at, options = {}) {
  if (!id) return null;
  const { force = false } = options;
  if (!at && !force) {
    const cachedDetail = facilityDetailCache.get(id);
    if (cachedDetail && Date.now() - cachedDetail.fetchedAt < DETAIL_CACHE_FRESH_MS) {
      return cachedDetail.data;
    }
  }

  const requestKey = `${id}::${at || ''}`;
  if (!force && inFlightFacilityRequests.has(requestKey)) {
    return inFlightFacilityRequests.get(requestKey);
  }

  const requestPromise = (async () => {
    try {
      const res = await client.get(`/facilities/${encodeURIComponent(id)}`, {
        params: at ? { at } : {}
      });
      if (res.data && res.data.id) {
        const prevSummary = facilityCache.get(res.data.id);
        const enrichedDetail = mergeFacilityDistance(res.data, prevSummary);
        facilityDetailCache.set(res.data.id, {
          data: enrichedDetail,
          fetchedAt: Date.now()
        });
        facilityCache.set(res.data.id, enrichedDetail);
        return enrichedDetail;
      }
      return res.data;
    } catch (err) {
      const status = err?.response?.status;
      // Do not mask explicit 400/404 client errors with stale local cache
      if (status === 400 || status === 404) {
        facilityDetailCache.delete(id);
        facilityCache.delete(id);
        throw err;
      }

      // Offline / network fallback: find unit in local/memory facilities cache
      const cached = getCachedFacilityById(id);
      if (cached) return cached;
      throw err;
    } finally {
      if (inFlightFacilityRequests.get(requestKey) === requestPromise) {
        inFlightFacilityRequests.delete(requestKey);
      }
    }
  })();

  inFlightFacilityRequests.set(requestKey, requestPromise);
  return requestPromise;
}

export const api = {
  seedFacilities(list) {
    cacheFacilitiesList(list);
  },

  getCachedFacilities() {
    const payload = readCachedFacilitiesPayload();
    if (payload?.facilities?.length) {
      return payload.facilities;
    }
    if (facilityCache.size > 0) {
      return Array.from(facilityCache.values());
    }
    return [];
  },

  getCachedFacilityById,
  getCachedFacility: getCachedFacilityById,

  invalidateFacilityCache(id) {
    if (id) {
      facilityDetailCache.delete(id);
    } else {
      facilityDetailCache.clear();
    }
  },

  prefetchFacility(id) {
    if (!id) return Promise.resolve(null);
    const cachedDetail = facilityDetailCache.get(id);
    if (cachedDetail && Date.now() - cachedDetail.fetchedAt < DETAIL_CACHE_FRESH_MS) {
      return Promise.resolve(cachedDetail.data);
    }
    return getFacilityById(id).catch(() => null);
  },

  // Facilities & Status (C-001, C-002) with in-flight deduplication & offline caching
  async getFacilities(params = {}) {
    const requestKey = buildParamsKey(params);
    if (inFlightFacilitiesRequests.has(requestKey)) {
      return inFlightFacilitiesRequests.get(requestKey);
    }

    const requestPromise = (async () => {
      try {
        const res = await client.get('/facilities', { params });
        if (res.data && res.data.facilities) {
          cacheFacilitiesList(res.data.facilities);
          try {
            localStorage.setItem('cached_facilities', JSON.stringify(res.data));
            localStorage.setItem('cached_facilities_at', new Date().toISOString());
          } catch {
            // Ignore localStorage quota errors
          }
        }
        return { ...res.data, isOffline: false };
      } catch (err) {
        // Offline fallback: load last cached facilities from localStorage
        const parsed = readCachedFacilitiesPayload();
        if (parsed) {
          return { ...parsed, isOffline: true };
        }
        throw err;
      } finally {
        inFlightFacilitiesRequests.delete(requestKey);
      }
    })();

    inFlightFacilitiesRequests.set(requestKey, requestPromise);
    return requestPromise;
  },

  getFacilityById,
  getFacility: getFacilityById,

  // Auth & Roles (D-003)
  async login(email, password) {
    const res = await client.post('/auth/login', { email, password });
    return res.data;
  },

  async register(email, password, name) {
    const res = await client.post('/auth/register', { email, password, name });
    return res.data;
  },

  // Favorites (DS-04) with offline local caching
  async getFavorites() {
    try {
      const res = await client.get('/favorites');
      if (Array.isArray(res.data)) {
        cacheFacilitiesList(res.data.map((fav) => fav?.facility || fav));
        localStorage.setItem('local_favorites', JSON.stringify(res.data));
      }
      return res.data;
    } catch {
      // Offline fallback: read from local_favorites
      const saved = localStorage.getItem('local_favorites');
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch {
          // Fall through
        }
      }
      return [];
    }
  },

  async toggleFavorite(facilityId) {
    const res = await client.post(`/favorites/${facilityId}`);
    return res.data;
  },

  // Community Corrections (C-003, D-001)
  async submitCorrection(data) {
    const res = await client.post('/corrections', data);
    if (data?.facilityId) {
      facilityDetailCache.delete(data.facilityId);
    }
    return res.data;
  },

  async confirmCorrection(id) {
    const res = await client.post(`/corrections/${id}/confirm`);
    const facId = res.data?.correction?.facilityId;
    if (facId) {
      facilityDetailCache.delete(facId);
    } else {
      facilityDetailCache.clear();
    }
    return res.data;
  },

  // Moderation (MODERATOR & ADMIN)
  async getModerationQueue() {
    const res = await client.get('/moderation/corrections');
    return res.data;
  },

  async reviewCorrection(id, decision) {
    const res = await client.patch(`/moderation/corrections/${id}`, { decision });
    facilityDetailCache.clear();
    return res.data;
  },

  // Admin Facility Management (ADMIN Only)
  async createFacility(data) {
    const res = await client.post('/admin/facilities', data);
    return res.data;
  },

  async updateFacility(id, data) {
    const res = await client.put(`/admin/facilities/${id}`, data);
    facilityDetailCache.delete(id);
    return res.data;
  },

  async deleteFacility(id) {
    const res = await client.delete(`/admin/facilities/${id}`);
    facilityDetailCache.delete(id);
    facilityCache.delete(id);
    return res.data;
  },

  // CSV Import (C-004, ADMIN Only)
  async importRotations(csvData) {
    const res = await client.post('/rotations/import', { csvData });
    facilityDetailCache.clear();
    return res.data;
  },

  // OSRM Driving Routing (Q-006)
  async getOsrmRoute(from, to) {
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('OSRM routing unavailable');
      const data = await res.json();
      if (!data.routes || data.routes.length === 0) return null;

      const route = data.routes[0];
      const coords = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
      const distanceKm = Math.round((route.distance / 1000) * 10) / 10;
      const durationMin = Math.round(route.duration / 60);

      return {
        coordinates: coords,
        distanceKm,
        durationMin
      };
    } catch (err) {
      console.warn('OSRM route fetch failed, fallback to straight line:', err.message);
      return {
        coordinates: [[from.lat, from.lng], [to.lat, to.lng]],
        distanceKm: null,
        durationMin: null,
        isFallback: true
      };
    }
  }
};
