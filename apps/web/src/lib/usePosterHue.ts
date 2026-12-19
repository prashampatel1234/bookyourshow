"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { TMDB_IMAGE } from "./constants";

interface FilmColour {
  hue: number;
  chroma: number;
}

const cache = new Map<string, FilmColour | null>();

/**
 * Reads a film's own colour from its poster, for use with the `film-card` class.
 * Only hue and chroma are taken; the stylesheet fixes the lightness, so dark
 * text stays readable on every film. Returns undefined until (or unless) it is known.
 */
export function usePosterHue(poster: string | null | undefined): CSSProperties | undefined {
  const [colour, setColour] = useState<FilmColour | null>(() => (poster ? (cache.get(poster) ?? null) : null));

  useEffect(() => {
    if (!poster) return;
    let cancelled = false;
    const known = cache.get(poster);
    const reading = known !== undefined ? Promise.resolve(known) : readPoster(TMDB_IMAGE.posterThumb(poster));
    reading.then((c) => {
      cache.set(poster, c);
      if (!cancelled) setColour(c);
    });
    return () => {
      cancelled = true;
    };
  }, [poster]);

  if (!colour) return undefined;
  return { "--film-h": colour.hue.toFixed(0), "--film-c": colour.chroma.toFixed(3) } as CSSProperties;
}

function readPoster(src: string): Promise<FilmColour | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        resolve(strongestColour(img));
      } catch {
        resolve(null); // the image host does not allow reading pixels
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

const BINS = 24;

function strongestColour(img: HTMLImageElement): FilmColour | null {
  const w = 40;
  const h = 60;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  // Weigh each hue by how colourful its pixels are, then average the winner
  const bins = Array.from({ length: BINS }, () => ({ weight: 0, a: 0, b: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    const [a, b] = okAB(data[i]!, data[i + 1]!, data[i + 2]!);
    const chroma = Math.hypot(a, b);
    if (chroma < 0.04) continue;
    const bin = bins[Math.floor(((Math.atan2(b, a) / (2 * Math.PI) + 1) % 1) * BINS)]!;
    bin.weight += chroma;
    bin.a += a * chroma;
    bin.b += b * chroma;
  }
  const best = bins.reduce((x, y) => (y.weight > x.weight ? y : x));
  // A black-and-white poster gets a neutral card
  if (best.weight < 3) return { hue: 95, chroma: 0.015 };
  return {
    hue: ((Math.atan2(best.b, best.a) * 180) / Math.PI + 360) % 360,
    chroma: 0.11,
  };
}

/** sRGB (0-255) → the a and b axes of OKLab. */
function okAB(r8: number, g8: number, b8: number): [number, number] {
  const lin = (v: number) => (v <= 10.31475 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [lin(r8), lin(g8), lin(b8)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
