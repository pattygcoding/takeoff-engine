/**
 * Calculation Constants & Default Rates (Frontend Mirror)
 */

export const DEFAULT_TRENCH_WIDTH_FT = 2;
export const DEFAULT_WORKDAY_HOURS = 8.0;

export const DEFAULT_LABOR_ROLES = [
  { id: 'foreman', title: 'Foreman / Supervisor', hourlyRate: 95.0, dailyRate: 760.0 },
  { id: 'journeyman', title: 'Journeyman / Plumber', hourlyRate: 75.0, dailyRate: 600.0 },
  { id: 'apprentice', title: 'Apprentice / Helper', hourlyRate: 45.0, dailyRate: 360.0 },
  { id: 'operator', title: 'Equipment Operator', hourlyRate: 70.0, dailyRate: 560.0 },
  { id: 'laborer', title: 'General Laborer', hourlyRate: 35.0, dailyRate: 280.0 },
];

export const DEFAULT_RATES = {
  laborRateBasis: 'hourly',
  laborHourlyRate: 65.0,
  laborDailyRate: 520.0,
  workdayHours: DEFAULT_WORKDAY_HOURS,
  standardWorkdayHours: DEFAULT_WORKDAY_HOURS,
  workdayHoursMode: 'standard',
  laborMode: 'hours',
  laborRoles: DEFAULT_LABOR_ROLES,
  defaultLaborRoleId: 'journeyman',
  overheadPct: 10,
  overheadType: 'percent',
  contingencyPct: 5,
  contingencyType: 'percent',
  profitPct: 15,
  profitType: 'percent',
  equipmentLumpSum: 12000.0,
  equipmentType: 'fixed',
  miscCost: 0,
  miscItems: [],
  miscType: 'fixed',
  trenchWidthFt: DEFAULT_TRENCH_WIDTH_FT,
  scopeItems: [],
};
