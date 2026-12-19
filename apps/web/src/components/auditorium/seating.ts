// Shapes from GET /showtimes/:id, and the geometry shared by the seat map and the view preview.

export interface Seat {
  id: string;
  row: string;
  col: number;
  tier: string;
  price: number;
  status: "available" | "booked" | "held";
}

export interface SeatRow {
  row: string;
  tier: string;
  seats: Seat[];
}

export interface SeatMapData {
  showtime: {
    id: string;
    movieTitle: string;
    movieTmdbId: number;
    showDate: string;
    showTime: string;
    priceMultiplier: string;
    screen: {
      id: string;
      name: string;
      rows: number;
      cols: number;
      seatLayout: { tier: string; rows: number[]; price: number }[];
      theater: { name: string; city: string; address: string };
    };
  };
  /** Front row first. */
  seatMap: SeatRow[];
  summary: { totalSeats: number; booked: number; held: number; available: number };
}

const AISLE = 0.55;

/** Wide rows have an aisle after the fourth seat from each side. */
function aislesBefore(index: number, count: number): number {
  if (count <= 10) return 0;
  return (index > 3 ? 1 : 0) + (index > count - 5 ? 1 : 0);
}

/** How far a seat is from the centre line, in seat widths (negative is left). */
export function seatOffset(index: number, count: number): number {
  const aisles = count <= 10 ? 0 : 2;
  const width = count + aisles * AISLE;
  return index + aislesBefore(index, count) * AISLE + 0.5 - width / 2;
}

/** Rows bend towards the screen at their ends: lift in seat widths, turn in degrees. */
const BEND = 0.0105;
export const seatLift = (offset: number) => BEND * offset * offset;
export const seatTurn = (offset: number) => (Math.atan(-2 * BEND * offset) * 180) / Math.PI;

/** Where everything is, in metres. An illustration: real auditoriums vary. */
export const ROOM = {
  screenWidth: 11,
  screenHeight: 4.7,
  screenBottom: 1.5,
  seatWidth: 0.56,
  rowDistance: (rowIndex: number) => 5.2 + rowIndex * 1.15,
  rowFloor: (rowIndex: number) => rowIndex * 0.32,
  eyeHeight: 1.18,
};

export interface SeatPlace {
  seat: Seat;
  rowIndex: number;
  offset: number;
}

export function findSeat(rows: SeatRow[], id: string | null): SeatPlace | null {
  for (const [rowIndex, row] of rows.entries()) {
    const index = row.seats.findIndex((s) => s.id === id);
    if (index >= 0) return { seat: row.seats[index]!, rowIndex, offset: seatOffset(index, row.seats.length) };
  }
  return null;
}

/** One sentence on what it is like to sit there. */
export function describeView({ rowIndex, offset }: SeatPlace): string {
  const distance = ROOM.rowDistance(rowIndex);
  const x = offset * ROOM.seatWidth;
  const half = ROOM.screenWidth / 2;
  const degrees = ((Math.atan((half - x) / distance) + Math.atan((half + x) / distance)) * 180) / Math.PI;
  const size =
    degrees > 78
      ? "Very close: you look up, and turn your head to follow the picture"
      : degrees > 52
        ? "The screen fills most of your view"
        : "The whole screen sits easily in view";
  const side = Math.abs(offset) < 2.2 ? "in the middle" : `well to the ${offset < 0 ? "left" : "right"}`;
  return Math.abs(offset) < 5 && Math.abs(offset) >= 2.2
    ? `${size}, a little to the ${offset < 0 ? "left" : "right"}.`
    : `${size}, ${side}.`;
}
