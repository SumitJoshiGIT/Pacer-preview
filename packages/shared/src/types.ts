export type Role = "admin" | "lead" | "developer";

export interface BusFactorModuleRisk {
  moduleId: string;
  moduleName: string;
  busFactor: number;
  ownerCount: number;
  riskLevel: "low" | "medium" | "high";
}

export interface DebtHeatmapPoint {
  moduleId: string;
  moduleName: string;
  churnScore: number;
  supportVolumeScore: number;
  zone: "green" | "yellow" | "red";
}

export interface IngestionJob<TPayload = Record<string, unknown>> {
  source: "github" | "slack" | "discord";
  eventType: string;
  tenantId: string;
  payload: TPayload;
  receivedAt: string;
}
