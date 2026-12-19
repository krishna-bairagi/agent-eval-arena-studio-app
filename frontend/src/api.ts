import type {
  HealthResponse,
  PassKCalibrateRequest,
  PassKCalibrateResponse,
  PresetsResponse,
  TrajectoryAnalyzeRequest,
  TrajectoryAnalyzeResponse,
  VerifyRequest,
  VerifyResponse,
} from "./types";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}: ${body || res.statusText}`);
  }
  return (await res.json()) as T;
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health");
}

export function fetchPresets(): Promise<PresetsResponse> {
  return requestJson<PresetsResponse>("/api/presets");
}

export function runVerifierAudit(payload: VerifyRequest): Promise<VerifyResponse> {
  return requestJson<VerifyResponse>("/api/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function calibratePassK(payload: PassKCalibrateRequest): Promise<PassKCalibrateResponse> {
  return requestJson<PassKCalibrateResponse>("/api/passk/calibrate", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function analyzeTrajectories(
  payload: TrajectoryAnalyzeRequest
): Promise<TrajectoryAnalyzeResponse> {
  return requestJson<TrajectoryAnalyzeResponse>("/api/trajectories/analyze", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
