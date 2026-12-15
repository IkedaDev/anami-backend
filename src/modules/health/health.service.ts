let startedAtMs: number | null = null;

export class HealthService {
  getSystemStatus() {
    const now = Date.now();
    if (startedAtMs === null) {
      startedAtMs = now;
    }
    return {
      status: "UP",
      uptime: Math.floor((now - startedAtMs) / 1000),
      system: "Anami BFF Stateless v2.0",
    };
  }
}
