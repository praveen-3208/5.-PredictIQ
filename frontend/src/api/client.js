const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const config = {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  };

  const response = await fetch(url, config);
  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      const payload = await response.json();
      if (payload?.detail) {
        detail = typeof payload.detail === 'string' ? payload.detail : JSON.stringify(payload.detail);
      }
    } catch {
      // keep fallback detail
    }
    throw new Error(detail);
  }

  return response.json();
}

export const api = {
  getOverview: () => request('/api/overview'),
  getMachines: () => request('/api/machines'),
  getMachineDetail: (machineId, limit = 30) =>
    request(`/api/machines/${machineId}?limit=${limit}`),
  getMachineReadings: (machineId, limit = 50) =>
    request(`/api/machines/${machineId}/readings?limit=${limit}`),
  getPredictions: (limit = 30) => request(`/api/predictions?limit=${limit}`),
  evaluatePrediction: (payload) =>
    request('/api/predictions/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSimulatorStatus: () => request('/api/simulator/status'),
  startSimulator: (machineId = null) =>
    request('/api/simulator/start', {
      method: 'POST',
      body: JSON.stringify(machineId ? { machine_id: machineId } : {}),
    }),
  pauseSimulator: (machineId = null) =>
    request('/api/simulator/pause', {
      method: 'POST',
      body: JSON.stringify(machineId ? { machine_id: machineId } : {}),
    }),
  tickSimulator: (machineId = null, count = 1) =>
    request('/api/simulator/tick', {
      method: 'POST',
      body: JSON.stringify({ machine_id: machineId, count }),
    }),
  injectFault: (machineId, faultMode) =>
    request('/api/simulator/fault', {
      method: 'POST',
      body: JSON.stringify({ machine_id: machineId, fault_mode: faultMode }),
    }),
  resetSimulator: () =>
    request('/api/simulator/reset', {
      method: 'POST',
    }),

  getAlerts: (params = {}) => {
    const q = new URLSearchParams();
    if (params.severity && params.severity !== 'all') q.set('severity', params.severity);
    if (params.machineId && params.machineId !== 'all') q.set('machine_id', params.machineId);
    if (params.limit) q.set('limit', String(params.limit));
    const qs = q.toString();
    return request(`/api/alerts${qs ? `?${qs}` : ''}`);
  },
  acknowledgeAlert: (alertId) =>
    request(`/api/alerts/${alertId}/acknowledge`, { method: 'POST' }),

  getFeedback: () => request('/api/feedback'),
  submitFeedback: (alertId, label, notes = '') =>
    request('/api/feedback', {
      method: 'POST',
      body: JSON.stringify({ alert_id: alertId, label, notes }),
    }),

  getModels: () => request('/api/models'),
  retrainModel: (force = false) =>
    request('/api/models/retrain', {
      method: 'POST',
      body: JSON.stringify({ force }),
    }),

  getAnalytics: (limit = 40) => request(`/api/analytics?limit=${limit}`),
  getExportCsvUrl: () => `${API_BASE}/api/analytics/export`,
};

export function formatShortTime(isoStr) {
  if (!isoStr) return '--';
  try {
    const d = new Date(isoStr);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return isoStr;
  }
}

export function formatDateTime(isoStr) {
  if (!isoStr) return '--';
  try {
    const d = new Date(isoStr);
    return d.toLocaleString([], {
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return isoStr;
  }
}
