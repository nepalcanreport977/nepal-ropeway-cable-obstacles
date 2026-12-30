/**
 * Verified technical catalog of 10 widely operated civil, utility, rescue, and
 * military helicopter models in Nepal. Performance values are compiled from
 * manufacturer technical datasheets (Airbus, Bell Textron, Robinson, Leonardo,
 * Russian Helicopters) and EASA/FAA type-certificate references.
 */

export type TailRotorType = "open" | "fenestron";
export type LandingGearType = "skids" | "wheels_fixed" | "wheels_retractable";

export type HelicopterSilhouetteId =
  | "h125"
  | "as350b2"
  | "bell407"
  | "bell505"
  | "h130"
  | "r66"
  | "bell206"
  | "mi17"
  | "bell412"
  | "aw139";

export interface HelicopterSpec {
  id: HelicopterSilhouetteId;
  name: string;
  shortName: string;
  roleInNepal: string;
  nepalOperators: string;
  engineSummary: string;
  engineCount: 1 | 2;
  takeoffPowerKw: number;
  cruiseSpeedKt: number;
  vneKt: number;
  mtowKg: number;
  emptyWeightKg: number;
  rotorDiameterM: number;
  mainBlades: 2 | 3 | 4 | 5;
  tailType: TailRotorType;
  gearType: LandingGearType;
  serviceCeilingM: number;
  hogeCeilingM: number;
  seaLevelRocMs: number;
  /** Main rotor blade tip speed Omega*R (m/s) */
  rotorTipSpeedMs: number;
  /** Mean main rotor blade chord (m) for solidity & blade Reynolds number */
  bladeChordM: number;
  /** Equivalent fuselage flat-plate parasite drag area f_e (m^2, Leishman/Prouty) */
  flatPlateDragAreaM2: number;
  /** Reference airfoil section profile drag coefficient Cd0 at Re=3.5e6 */
  bladeCd0Ref: number;
  primaryColor: string;
  accentColor: string;
  bellyColor: string;
  sources: string;
}

export const NEPAL_HELICOPTERS: readonly HelicopterSpec[] = [
  {
    id: "h125",
    name: "Airbus H125 (AS350 B3e)",
    shortName: "Airbus H125",
    roleInNepal: "Primary Himalayan charter, utility & high-altitude rescue",
    nepalOperators: "Simrik, Air Dynasty, Altitude, Heli Everest, Kailash, Fishtail, Prabhu, Manang, Nepal Army",
    engineSummary: "1× Safran Arriel 2D (710 kW / 952 shp)",
    engineCount: 1,
    takeoffPowerKw: 710,
    cruiseSpeedKt: 136,
    vneKt: 155,
    mtowKg: 2370,
    emptyWeightKg: 1277,
    rotorDiameterM: 10.69,
    mainBlades: 3,
    tailType: "open",
    gearType: "skids",
    serviceCeilingM: 7010,
    hogeCeilingM: 3871,
    seaLevelRocMs: 9.0,
    rotorTipSpeedMs: 216,
    bladeChordM: 0.35,
    flatPlateDragAreaM2: 0.88,
    bladeCd0Ref: 0.0095,
    primaryColor: "#ffffff",
    accentColor: "#dc2626",
    bellyColor: "#1e293b",
    sources: "Airbus H125 Technical Information (2026); EASA TCDS"
  },
  {
    id: "as350b2",
    name: "Airbus / Eurocopter AS350 B2",
    shortName: "AS350 B2",
    roleInNepal: "Mid-altitude mountain charter, sling utility & medevac",
    nepalOperators: "Nepal civil charter fleets & mountain utility operators",
    engineSummary: "1× Safran Arriel 1D1 (546 kW / 732 shp)",
    engineCount: 1,
    takeoffPowerKw: 546,
    cruiseSpeedKt: 122,
    vneKt: 155,
    mtowKg: 2250,
    emptyWeightKg: 1174,
    rotorDiameterM: 10.69,
    mainBlades: 3,
    tailType: "open",
    gearType: "skids",
    serviceCeilingM: 4600,
    hogeCeilingM: 2300,
    seaLevelRocMs: 8.5,
    rotorTipSpeedMs: 216,
    bladeChordM: 0.35,
    flatPlateDragAreaM2: 0.92,
    bladeCd0Ref: 0.0098,
    primaryColor: "#f8fafc",
    accentColor: "#0284c7",
    bellyColor: "#0f172a",
    sources: "Eurocopter AS350 B2 Technical Data & RFM"
  },
  {
    id: "bell407",
    name: "Bell 407GXi",
    shortName: "Bell 407GXi",
    roleInNepal: "Mid-altitude mountain charter, corporate & army utility",
    nepalOperators: "Simrik Air, Fishtail, Nepalese Army Air Service",
    engineSummary: "1× Rolls-Royce 250-C47E/4 (503 kW / 674 shp xmsn)",
    engineCount: 1,
    takeoffPowerKw: 503,
    cruiseSpeedKt: 133,
    vneKt: 140,
    mtowKg: 2268,
    emptyWeightKg: 1224,
    rotorDiameterM: 10.67,
    mainBlades: 4,
    tailType: "open",
    gearType: "skids",
    serviceCeilingM: 5773,
    hogeCeilingM: 3639,
    seaLevelRocMs: 9.4,
    rotorTipSpeedMs: 230,
    bladeChordM: 0.27,
    flatPlateDragAreaM2: 0.86,
    bladeCd0Ref: 0.0095,
    primaryColor: "#e2e8f0",
    accentColor: "#1d4ed8",
    bellyColor: "#1e3a8a",
    sources: "Bell 407GXi Product Specifications (2026); FAA TCDS"
  },
  {
    id: "bell505",
    name: "Bell 505 Jet Ranger X",
    shortName: "Bell 505",
    roleInNepal: "Scenic valley tours, light medevac & short-hop charter",
    nepalOperators: "Simrik Air",
    engineSummary: "1× Safran Arrius 2R (377 kW / 505 shp)",
    engineCount: 1,
    takeoffPowerKw: 377,
    cruiseSpeedKt: 125,
    vneKt: 135,
    mtowKg: 1669,
    emptyWeightKg: 989,
    rotorDiameterM: 11.28,
    mainBlades: 2,
    tailType: "open",
    gearType: "skids",
    serviceCeilingM: 5672,
    hogeCeilingM: 3188,
    seaLevelRocMs: 7.6,
    rotorTipSpeedMs: 228,
    bladeChordM: 0.33,
    flatPlateDragAreaM2: 0.72,
    bladeCd0Ref: 0.0095,
    primaryColor: "#ffffff",
    accentColor: "#ea580c",
    bellyColor: "#334155",
    sources: "Bell 505 Product Specification PDF; Transport Canada / FAA TCDS"
  },
  {
    id: "h130",
    name: "Airbus H130 (EC130 T2)",
    shortName: "Airbus H130",
    roleInNepal: "Wide-cabin sightseeing, quiet valley tours & EMS",
    nepalOperators: "Mountain Helicopters & regional tourism fleets",
    engineSummary: "1× Safran Arriel 2D (710 kW / 952 shp)",
    engineCount: 1,
    takeoffPowerKw: 710,
    cruiseSpeedKt: 128,
    vneKt: 155,
    mtowKg: 2500,
    emptyWeightKg: 1454,
    rotorDiameterM: 10.69,
    mainBlades: 3,
    tailType: "fenestron",
    gearType: "skids",
    serviceCeilingM: 7010,
    hogeCeilingM: 2957,
    seaLevelRocMs: 8.1,
    rotorTipSpeedMs: 216,
    bladeChordM: 0.35,
    flatPlateDragAreaM2: 1.0,
    bladeCd0Ref: 0.0095,
    primaryColor: "#f8fafc",
    accentColor: "#0d9488",
    bellyColor: "#134e4a",
    sources: "Airbus H130 Technical Information (2026); Vertipedia"
  },
  {
    id: "r66",
    name: "Robinson R66 Turbine",
    shortName: "Robinson R66",
    roleInNepal: "Light 5-seat sightseeing, lower-valley transfer & training",
    nepalOperators: "Private & light charter operators in Pokhara / Kathmandu",
    engineSummary: "1× Rolls-Royce RR300 (201 kW / 270 shp)",
    engineCount: 1,
    takeoffPowerKw: 201,
    cruiseSpeedKt: 110,
    vneKt: 140,
    mtowKg: 1225,
    emptyWeightKg: 581,
    rotorDiameterM: 10.06,
    mainBlades: 2,
    tailType: "open",
    gearType: "skids",
    serviceCeilingM: 4267,
    hogeCeilingM: 3048,
    seaLevelRocMs: 5.1,
    rotorTipSpeedMs: 215,
    bladeChordM: 0.254,
    flatPlateDragAreaM2: 0.52,
    bladeCd0Ref: 0.0092,
    primaryColor: "#facc15",
    accentColor: "#111827",
    bellyColor: "#1f2937",
    sources: "Robinson R66 Specification Sheet; FAA TCDS R00015LA"
  },
  {
    id: "bell206",
    name: "Bell 206B-3 JetRanger III",
    shortName: "Bell 206B-3",
    roleInNepal: "Army pilot training, liaison & light valley utility",
    nepalOperators: "Nepalese Army Air Service (11 Brigade)",
    engineSummary: "1× Rolls-Royce 250-C20J (313 kW / 420 shp)",
    engineCount: 1,
    takeoffPowerKw: 313,
    cruiseSpeedKt: 115,
    vneKt: 130,
    mtowKg: 1451,
    emptyWeightKg: 777,
    rotorDiameterM: 10.16,
    mainBlades: 2,
    tailType: "open",
    gearType: "skids",
    serviceCeilingM: 4115,
    hogeCeilingM: 2680,
    seaLevelRocMs: 6.9,
    rotorTipSpeedMs: 210,
    bladeChordM: 0.33,
    flatPlateDragAreaM2: 0.64,
    bladeCd0Ref: 0.0098,
    primaryColor: "#4d7c0f",
    accentColor: "#f8fafc",
    bellyColor: "#365314",
    sources: "Bell 206B-3 Flight Manual Summary; FAA TCDS H2SW"
  },
  {
    id: "mi17",
    name: "Mil Mi-17 / Mi-171E",
    shortName: "Mil Mi-171E",
    roleInNepal: "Heavy freight, hydropower sling cargo & disaster relief",
    nepalOperators: "Shree Airlines, Nepalese Army Air Service",
    engineSummary: "2× Klimov TV3-117VM / VK-2500 (2× 1,491 kW)",
    engineCount: 2,
    takeoffPowerKw: 2982,
    cruiseSpeedKt: 124,
    vneKt: 135,
    mtowKg: 13000,
    emptyWeightKg: 6932,
    rotorDiameterM: 21.29,
    mainBlades: 5,
    tailType: "open",
    gearType: "wheels_fixed",
    serviceCeilingM: 6000,
    hogeCeilingM: 3980,
    seaLevelRocMs: 8.0,
    rotorTipSpeedMs: 214,
    bladeChordM: 0.52,
    flatPlateDragAreaM2: 2.85,
    bladeCd0Ref: 0.0105,
    primaryColor: "#f1f5f9",
    accentColor: "#0369a1",
    bellyColor: "#475569",
    sources: "Russian Helicopters Mi-171E Technical Proposal (at 11,100 kg normal TOW)"
  },
  {
    id: "bell412",
    name: "Bell 412EP",
    shortName: "Bell 412EP",
    roleInNepal: "Medium twin utility, disaster SAR & military transport",
    nepalOperators: "Nepalese Army Air Service",
    engineSummary: "2× P&WC PT6T-3DF Twin-Pac (1,342 kW / 1,800 shp)",
    engineCount: 2,
    takeoffPowerKw: 1342,
    cruiseSpeedKt: 122,
    vneKt: 140,
    mtowKg: 5398,
    emptyWeightKg: 3102,
    rotorDiameterM: 14.02,
    mainBlades: 4,
    tailType: "open",
    gearType: "skids",
    serviceCeilingM: 6096,
    hogeCeilingM: 1585,
    seaLevelRocMs: 6.9,
    rotorTipSpeedMs: 238,
    bladeChordM: 0.4,
    flatPlateDragAreaM2: 1.55,
    bladeCd0Ref: 0.01,
    primaryColor: "#f8fafc",
    accentColor: "#b91c1c",
    bellyColor: "#1e293b",
    sources: "Bell 412EP Product Specification & Performance Manual"
  },
  {
    id: "aw139",
    name: "Leonardo AW139",
    shortName: "Leonardo AW139",
    roleInNepal: "High-speed VIP transport, IFR & mountain SAR",
    nepalOperators: "Nepalese Army Air Service",
    engineSummary: "2× P&WC PT6C-67C (2× 1,142 kW / 1,531 shp)",
    engineCount: 2,
    takeoffPowerKw: 2284,
    cruiseSpeedKt: 165,
    vneKt: 167,
    mtowKg: 6400,
    emptyWeightKg: 3622,
    rotorDiameterM: 13.8,
    mainBlades: 5,
    tailType: "open",
    gearType: "wheels_retractable",
    serviceCeilingM: 6096,
    hogeCeilingM: 2478,
    seaLevelRocMs: 10.9,
    rotorTipSpeedMs: 215,
    bladeChordM: 0.42,
    flatPlateDragAreaM2: 1.15,
    bladeCd0Ref: 0.0092,
    primaryColor: "#1e293b",
    accentColor: "#eab308",
    bellyColor: "#0f172a",
    sources: "Leonardo AW139 SAR Brochure; EASA TCDS R.006"
  }
];

export function getHelicopterById(id: string): HelicopterSpec {
  return NEPAL_HELICOPTERS.find((h) => h.id === id) ?? NEPAL_HELICOPTERS[0]!;
}
