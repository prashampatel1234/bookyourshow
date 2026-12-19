import type { CSSProperties } from "react";
import { ROOM, seatOffset, type SeatPlace, type SeatRow } from "./seating";

const M = 40; // pixels per metre
const WIDTH = 340;
const HEIGHT = 190;
const FOCAL = 245; // about a 70 degree field of view across WIDTH
const deg = (rad: number) => (rad * 180) / Math.PI;

/**
 * The screen as seen from one seat: a small 3D room built from flat planes, with
 * the camera placed at that seat. Moving to another seat only changes the camera
 * transform, so the view glides there. People in front are the seats really sold.
 */
export function SeatView({ rows, place, still, width = WIDTH }: {
  rows: SeatRow[];
  place: SeatPlace;
  still: string | null;
  width?: number;
}) {
  const x = place.offset * ROOM.seatWidth;
  const z = ROOM.rowDistance(place.rowIndex);
  const eye = ROOM.rowFloor(place.rowIndex) + ROOM.eyeHeight;
  const screenCentre = ROOM.screenBottom + ROOM.screenHeight / 2;

  // Look most of the way towards the middle of the screen, as people do
  const yaw = deg(Math.atan(-x / z)) * 0.72;
  const pitch = deg(Math.atan((screenCentre - eye) / Math.hypot(x, z))) * 0.8;
  const camera = `translateZ(${FOCAL}px) rotateX(${pitch.toFixed(2)}deg) rotateY(${yaw.toFixed(2)}deg) translate3d(${(-x * M).toFixed(1)}px, ${(eye * M).toFixed(1)}px, ${(-z * M).toFixed(1)}px)`;

  return (
    <div className="relative overflow-hidden bg-[#0f0306]" style={{ width, height: (width / WIDTH) * HEIGHT }} aria-hidden="true">
      <div
        className="absolute left-0 top-0 origin-top-left"
        style={{ width: WIDTH, height: HEIGHT, scale: String(width / WIDTH), perspective: FOCAL }}
      >
        <div
          className="absolute left-1/2 top-1/2 transition-transform duration-500 ease-out [transform-style:preserve-3d]"
          style={{ transform: camera }}
        >
          <Plane w={20} h={9} y={4.5} z={-0.1} style={{ background: "#1c070d" }} />
          <Plane w={17} h={5} y={0} z={2.5} turn="rotateX(90deg)" style={{ background: "#2b0d16" }} />
          {[-1, 1].map((side) => (
            <Plane
              key={side}
              w={3.2}
              h={7.4}
              x={side * (ROOM.screenWidth / 2 + 1.75)}
              y={3.7}
              z={0.15}
              style={{ background: "repeating-linear-gradient(to right, #6a1023 0 9px, #500b1a 9px 18px)" }}
            />
          ))}
          <Plane
            w={ROOM.screenWidth}
            h={ROOM.screenHeight}
            y={screenCentre}
            z={0}
            style={{ background: still ? `#f3e9dc url("${still}") center / cover` : "#f3e9dc" }}
          />
          {rows.slice(0, place.rowIndex).map((row, i) => (
            <RowAhead key={row.row} row={row} index={i} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** A flat rectangle standing in the room, centred on (x, y, z) in metres. */
function Plane({ w, h, x = 0, y, z, turn = "", style }: {
  w: number;
  h: number;
  x?: number;
  y: number;
  z: number;
  turn?: string;
  style: CSSProperties;
}) {
  return (
    <div
      className="absolute"
      style={{
        width: w * M,
        height: h * M,
        left: (-w * M) / 2,
        top: (-h * M) / 2,
        transform: `translate3d(${x * M}px, ${-y * M}px, ${z * M}px) ${turn}`,
        ...style,
      }}
    />
  );
}

/** The backs of one row of seats, with a head above each taken seat. */
function RowAhead({ row, index }: { row: SeatRow; index: number }) {
  const count = row.seats.length;
  const width = (count + 3) * ROOM.seatWidth;
  const at = (i: number) => (width / 2 + seatOffset(i, count) * ROOM.seatWidth) * M;
  const top = 1.35; // metres above the row's floor
  const seat = ROOM.seatWidth * M;
  // Rows nearer the screen catch more of its light
  const lit = Math.max(0, 1 - index * 0.1);

  return (
    <svg
      className="absolute overflow-visible"
      width={width * M}
      height={top * M}
      style={{
        left: (-width * M) / 2,
        top: -top * M,
        transform: `translate3d(0, ${-ROOM.rowFloor(index) * M}px, ${ROOM.rowDistance(index) * M}px)`,
      }}
    >
      {row.seats.map((s, i) => (
        <g key={s.id}>
          {s.status !== "available" && (
            <path d={`M${at(i) - 10} 22q0-9 10-10q10 1 10 10v6h-20zM${at(i) - 6} 6a6 7 0 0 1 12 0v2a6 7 0 0 1-12 0z`} fill="#120307" />
          )}
          <rect x={at(i) - seat / 2 + 1} y={16} width={seat - 2} height={42} rx={5} fill={`rgb(${58 + lit * 40} ${10 + lit * 8} ${22 + lit * 14})`} />
        </g>
      ))}
    </svg>
  );
}
