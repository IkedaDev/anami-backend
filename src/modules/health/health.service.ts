export class HealthService {
  getSystemStatus() {
    return {
      status: "UP",
      uptime: process.uptime(),
      system: "Anami BFF Stateless v2.0",
    };
  }
}
