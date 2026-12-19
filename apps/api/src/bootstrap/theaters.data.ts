// Theatres and screens of the demo city (Ahmedabad). Shared by the dev seed
// (prisma/seed.ts) and the production bootstrap (src/bootstrap/bootstrap.ts).
// ═══════════════════════════════════════════════════════════════════════════
// Real Ahmedabad Theaters
// ═══════════════════════════════════════════════════════════════════════════
export interface TheaterDef {
  id: string;
  name: string;
  address: string;
  screens: ScreenDef[];
}

export interface ScreenDef {
  id: string;
  name: string;
  format: string; // Standard, IMAX, 3D, 4DX
  rows: number;
  cols: number;
  seatLayout: { tier: string; rows: number[]; price: number }[];
}

// 4-tier layout: Classic (3 rows) → Prime (3 rows) → Prime Plus (2 rows) → Recliner (1 row)
export function standardLayout(basePrice: number): ScreenDef['seatLayout'] {
  return [
    { tier: 'Classic',    rows: [0, 1, 2],    price: basePrice },
    { tier: 'Prime',      rows: [3, 4, 5],    price: Math.round(basePrice * 1.5) },
    { tier: 'Prime Plus', rows: [6, 7],       price: Math.round(basePrice * 2.0) },
    { tier: 'Recliner',   rows: [9],          price: Math.round(basePrice * 3.0) }, // row 9 = J, gap at row 8
  ];
}

export const THEATERS: TheaterDef[] = [
  {
    id: '00000000-0000-0000-0001-000000000001',
    name: 'PVR INOX — Acropolis Mall',
    address: 'Acropolis Mall, 3rd Floor, Thaltej Cross Road, SG Highway, Ahmedabad 380054',
    screens: [
      {
        id: '00000000-0000-0000-0001-000000000101',
        name: 'Screen 1',
        format: 'Standard',
        rows: 10, cols: 16,
        seatLayout: standardLayout(150),
      },
      {
        id: '00000000-0000-0000-0001-000000000102',
        name: 'Screen 2',
        format: 'Standard',
        rows: 10, cols: 16,
        seatLayout: standardLayout(150),
      },
      {
        id: '00000000-0000-0000-0001-000000000103',
        name: 'Screen 3 — IMAX',
        format: 'IMAX',
        rows: 10, cols: 18,
        seatLayout: standardLayout(200),
      },
    ],
  },
  {
    id: '00000000-0000-0000-0002-000000000001',
    name: 'INOX — Palladium Mall',
    address: 'Palladium Mall, 1st Floor, 136 ft Ring Road, Prahladnagar, Ahmedabad 380015',
    screens: [
      {
        id: '00000000-0000-0000-0002-000000000101',
        name: 'Screen 1',
        format: 'Standard',
        rows: 10, cols: 14,
        seatLayout: standardLayout(140),
      },
      {
        id: '00000000-0000-0000-0002-000000000102',
        name: 'Screen 2 — 3D',
        format: '3D',
        rows: 10, cols: 16,
        seatLayout: standardLayout(170),
      },
      {
        id: '00000000-0000-0000-0002-000000000103',
        name: 'Screen 3 — IMAX',
        format: 'IMAX',
        rows: 10, cols: 18,
        seatLayout: standardLayout(210),
      },
    ],
  },
  {
    id: '00000000-0000-0000-0003-000000000001',
    name: 'Cinépolis — Ahmedabad One Mall',
    address: 'Ahmedabad One Mall, 3rd Floor, Vastrapur Lake Road, Vastrapur, Ahmedabad 380015',
    screens: [
      {
        id: '00000000-0000-0000-0003-000000000101',
        name: 'Screen 1',
        format: 'Standard',
        rows: 10, cols: 14,
        seatLayout: standardLayout(160),
      },
      {
        id: '00000000-0000-0000-0003-000000000102',
        name: 'Screen 2 — Macro XL',
        format: 'IMAX',
        rows: 10, cols: 18,
        seatLayout: standardLayout(220),
      },
      {
        id: '00000000-0000-0000-0003-000000000103',
        name: 'Screen 3 — 4DX',
        format: '4DX',
        rows: 10, cols: 12,
        seatLayout: standardLayout(250),
      },
    ],
  },
  {
    id: '00000000-0000-0000-0004-000000000001',
    name: 'PVR INOX — Motera',
    address: 'Sardar Patel Stadium Complex, Motera, Ahmedabad 380005',
    screens: [
      {
        id: '00000000-0000-0000-0004-000000000101',
        name: 'Screen 1',
        format: 'Standard',
        rows: 10, cols: 14,
        seatLayout: standardLayout(130),
      },
      {
        id: '00000000-0000-0000-0004-000000000102',
        name: 'Screen 2',
        format: 'Standard',
        rows: 10, cols: 14,
        seatLayout: standardLayout(130),
      },
    ],
  },
  {
    id: '00000000-0000-0000-0005-000000000001',
    name: 'Rajhans Cineplex — Naranpura',
    address: 'Rajhans Complex, Naranpura Cross Rd, Naranpura, Ahmedabad 380013',
    screens: [
      {
        id: '00000000-0000-0000-0005-000000000101',
        name: 'Screen 1',
        format: 'Standard',
        rows: 10, cols: 14,
        seatLayout: standardLayout(120),
      },
      {
        id: '00000000-0000-0000-0005-000000000102',
        name: 'Screen 2',
        format: 'Standard',
        rows: 10, cols: 14,
        seatLayout: standardLayout(120),
      },
    ],
  },
];
