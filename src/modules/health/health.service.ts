const STARTED_AT_MS = Date.now();

export class HealthService {
  getSystemStatus() {
    return {
      status: "UP",
      uptime: Math.floor((Date.now() - STARTED_AT_MS) / 1000),
      system: "Anami BFF Stateless v2.0",
    };
  }
}
