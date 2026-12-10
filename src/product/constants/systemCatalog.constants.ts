/**
 * Systems offered by the grid's system picker.
 *
 * These are data values written into `TakeoffItem.system`, not UI copy, so they stay English like
 * every imported system. The four historical defaults come first; the rest covers the civil /
 * utility trades the parser sees plus the building trades a takeoff can grow into.
 *
 * The picker is not limited to this list: estimators can type any category, and whatever the AI (or
 * a spreadsheet) already put on a row is merged in at runtime — see `TakeoffGrid`.
 */
export const COMMON_SYSTEMS: readonly string[] = [
  // The original four, kept first so existing takeoffs keep their familiar order.
  'Sanitary',
  'Storm',
  'Domestic Water',
  'Equipment & Mobilization',

  // Sitework & civil
  'Site Preparation',
  'Clearing & Grubbing',
  'Demolition',
  'Earthwork',
  'Excavation',
  'Trenching',
  'Backfill & Compaction',
  'Dewatering',
  'Shoring & Bracing',
  'Erosion Control',
  'Grading',
  'Paving & Restoration',
  'Asphalt Paving',
  'Concrete Paving',
  'Curb & Gutter',
  'Sidewalks & Ramps',
  'Striping & Signage',
  'Traffic Control',
  'Fencing',
  'Landscaping',
  'Seeding & Sod',

  // Utilities
  'Site Utilities',
  'Water Utilities',
  'Sewer Utilities',
  'Sanitary Sewer',
  'Storm Drainage',
  'Stormwater Management',
  'Water Main',
  'Force Main',
  'Lift Station',
  'Pump Station',
  'Water Treatment',
  'Wastewater Treatment',
  'Irrigation',
  'Fire Protection',
  'Fire Sprinkler',
  'Natural Gas',
  'Process Piping',
  'Hydrants & Valves',
  'Manholes & Structures',

  // Concrete & structures
  'Concrete',
  'Cast-in-Place Concrete',
  'Precast Concrete',
  'Reinforcing Steel',
  'Formwork',
  'Concrete Structures',
  'Structural Steel',
  'Masonry',

  // Building envelope & finishes
  'Carpentry & Millwork',
  'Roofing',
  'Waterproofing',
  'Doors & Hardware',
  'Windows & Glazing',
  'Drywall',
  'Acoustical Ceilings',
  'Flooring',
  'Painting & Coatings',
  'Specialties',

  // Mechanical, electrical, plumbing
  'Plumbing',
  'HVAC',
  'Mechanical',
  'Electrical',
  'Lighting & Power',
  'Low Voltage & Technology',
  'Controls & Instrumentation',
  'Elevators & Conveying',
  'Solar & Renewables',

  // Project-wide
  'General Conditions',
  'General Scope',
  'Surveying',
  'Testing & Inspection',
  'Temporary Facilities',
  'Cleanup & Disposal',
  'Bonds & Insurance',
];
