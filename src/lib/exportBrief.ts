import type { DashboardData } from '../types/resqnet';

function csvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadEocBriefCsv(data: DashboardData): void {
  const lines: string[] = [];

  lines.push('RESQNET EMERGENCY OPERATIONS CENTER BRIEF');
  lines.push(`Generated At,${csvCell(new Date().toISOString())}`);
  lines.push(`Weather Source,${csvCell(data.weather.sourceLabel)}`);
  lines.push(`Active Emergencies,${data.summary.activeEmergencies}`);
  lines.push(`Affected Population,${data.summary.affectedPopulation}`);
  lines.push(`Available Vehicles,${data.summary.availableVehicles}/${data.summary.totalVehicles}`);
  lines.push(`Completed Deliveries,${data.summary.completedDeliveries}`);
  lines.push('');

  lines.push('ACTIVE EMERGENCIES');
  lines.push('Code,Title,Type,Location,Severity,Affected Population,Rainfall (mm),Wind (km/h),Water Level (m),Source');
  for (const e of data.emergencies) {
    lines.push(
      [
        e.code,
        e.title,
        e.disasterType,
        e.locationName,
        e.severity,
        e.affectedPopulation,
        e.rainfallMm,
        e.windKmh,
        e.waterLevelM,
        e.dataSource,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  lines.push('');

  lines.push('EMERGENCY REQUESTS & TRIAGE');
  lines.push('Request Code,Location,Requester,Urgency,Priority Score,Status,Food,Water,Medicine,Blankets,Equipment');
  for (const r of data.requests) {
    lines.push(
      [
        r.requestCode,
        r.locationName,
        r.requesterName,
        r.urgency,
        r.priorityScore,
        r.status,
        r.requiredSupplies.food,
        r.requiredSupplies.water,
        r.requiredSupplies.medicine,
        r.requiredSupplies.blankets,
        r.requiredSupplies.equipment,
      ]
        .map(csvCell)
        .join(','),
    );
  }
  lines.push('');

  lines.push('WAREHOUSE INVENTORY');
  lines.push('Warehouse Code,Warehouse Name,Status,Category,Item,Quantity,Safety Buffer,Unit');
  for (const wh of data.warehouses) {
    for (const item of wh.items) {
      lines.push(
        [
          wh.code,
          wh.name,
          wh.status,
          item.itemType,
          item.itemName,
          item.quantity,
          item.minThreshold,
          item.unit,
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }
  lines.push('');

  lines.push('DELIVERIES & AI RATIONALE');
  lines.push('Delivery Code,Status,Progress %,ETA (min),Decision Summary');
  for (const d of data.deliveries) {
    lines.push(
      [d.deliveryCode, d.status, d.progressPct, d.etaMinutes, d.decisionSummary]
        .map(csvCell)
        .join(','),
    );
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `resqnet-eoc-brief-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
