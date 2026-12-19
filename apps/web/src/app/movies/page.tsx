"use client";

import { useEffect, useState, useCallback } from "react";
import { Search } from "lucide-react";
import { api } from "@/lib/api";
import { BoardNotice } from "@/components/foyer/BoardNotice";
import { MovieCard, MovieCardSkeleton } from "@/components/movie/MovieCard";
import { Button, ChoiceRow } from "@/components/ui";

interface Movie {
  _id: string;
  tmdbId: number;
  title: string;
  slug: string;
  genres: string[];
  language: string;
  rating: number | null;
  popularity: number;
  revenue: number;
  duration: number | null;
  poster: string | null;
  formats: string[];
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const SORT_OPTIONS = [
  { value: "rating", label: "Highest rated" },
  { value: "popularity", label: "Most popular" },
  { value: "title", label: "Title" },
  { value: "revenue", label: "Box office takings" },
] as const;

const LANGUAGES = ["English", "Hindi", "Tamil", "Telugu", "Punjabi", "Korean"];

const PAGE_SIZE = 12;

export default function MoviesPage() {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [activeGenre, setActiveGenre] = useState("");
  const [activeLanguage, setActiveLanguage] = useState("");
  const [activeSort, setActiveSort] = useState("rating");
  const [page, setPage] = useState(1);

  // Search (separate flow)
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Movie[] | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  // Fetch genres once
  useEffect(() => {
    api.get<{ genres: string[] }>("/movies/genres")
      .then((r) => setGenres(r.data?.genres || []))
      .catch(console.error);
  }, []);

  // Fetch paginated movies whenever filters/page change
  const fetchMovies = useCallback(async () => {
    if (searchQuery.trim()) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await api.get<{ movies: Movie[]; pagination: Pagination }>(
        "/movies",
        {
          page,
          limit: PAGE_SIZE,
          ...(activeGenre ? { genre: activeGenre } : {}),
          ...(activeLanguage ? { language: activeLanguage } : {}),
          sort: activeSort,
          order: "desc",
        }
      );
      setMovies(res.data?.movies || []);
      setPagination(res.data?.pagination || null);
    } catch {
      setError("We couldn't load the films. Check your connection and try again.");
    } finally {
      setIsLoading(false);
    }
  }, [page, activeGenre, activeLanguage, activeSort, searchQuery]);

  useEffect(() => {
    fetchMovies();
  }, [fetchMovies]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [activeGenre, activeLanguage, activeSort]);

  // Search debounce
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    setIsSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.get<{ movies: Movie[] }>("/movies/search", { q: searchQuery });
        setSearchResults(res.data?.movies || []);
      } catch {
        setSearchResults([]);
      } finally {
        setIsSearching(false);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const displayMovies = searchResults !== null ? searchResults : movies;
  const filtered = !!(activeGenre || activeLanguage);

  function clearFilters() {
    setActiveGenre("");
    setActiveLanguage("");
  }

  return (
    <div className="mx-auto min-h-[80vh] max-w-7xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <h1 className="font-display text-6xl !font-black sm:text-7xl">All films</h1>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <div className="relative sm:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-card-ink" />
            <input
              type="search"
              aria-label="Search films by title"
              placeholder="Search by title"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-12 w-full rounded-card border-2 border-card-ink bg-white pl-11 pr-3 text-card-ink placeholder:text-card-soft"
            />
          </div>
          {!searchQuery && (
            <label className="flex items-center gap-2">
              <span className="text-ink-soft">Sort by</span>
              <select
                aria-label="Sort movies"
                value={activeSort}
                onChange={(e) => setActiveSort(e.target.value)}
                className="h-12 flex-1 rounded-card border-2 border-card-ink bg-white px-3 font-semibold text-card-ink"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </header>

      {!searchQuery && (
        <div className="mt-6 space-y-1 border-y-2 border-ink py-2">
          {genres.length > 0 && (
            <ChoiceRow
              label="Genre"
              hideLabel
              value={activeGenre}
              onChange={setActiveGenre}
              options={[{ id: "", label: "Every genre" }, ...genres.map((g) => ({ id: g, label: g }))]}
            />
          )}
          <ChoiceRow
            label="Language"
            hideLabel
            value={activeLanguage}
            onChange={setActiveLanguage}
            options={[{ id: "", label: "Every language" }, ...LANGUAGES.map((l) => ({ id: l, label: l }))]}
          />
        </div>
      )}

      <p className="mt-4 min-h-6 text-ink-soft" aria-live="polite">
        {searchResults !== null
          ? `${searchResults.length} ${searchResults.length === 1 ? "film matches" : "films match"} “${searchQuery.trim()}”`
          : pagination && !isLoading
            ? `${pagination.total} ${pagination.total === 1 ? "film" : "films"}`
            : ""}
      </p>

      {isLoading || isSearching ? (
        <Grid>{Array.from({ length: PAGE_SIZE }, (_, i) => <MovieCardSkeleton key={i} />)}</Grid>
      ) : error ? (
        <BoardNotice as="h2" lines={["Out of", "or*d*er"]} title="Films could not be loaded">
          <p>{error}</p>
          <Button onClick={() => fetchMovies()}>Try again</Button>
        </BoardNotice>
      ) : displayMovies.length === 0 ? (
        <BoardNotice as="h2" lines={["No f*ilm", "by that", "na*me"]} title="No films found">
          <p>{searchQuery ? "Check the spelling, or search for part of the title." : "No film matches both filters."}</p>
          <Button onClick={() => (searchQuery ? setSearchQuery("") : clearFilters())}>
            {searchQuery || filtered ? "Show every film" : "Look again"}
          </Button>
        </BoardNotice>
      ) : (
        <>
          <Grid>{displayMovies.map((movie) => <MovieCard key={movie._id} movie={movie} />)}</Grid>
          {searchResults === null && pagination && pagination.totalPages > 1 && (
            <Pages page={page} total={pagination.totalPages} onChange={setPage} />
          )}
        </>
      )}
    </div>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 sm:gap-x-6 md:grid-cols-4 lg:grid-cols-6">{children}</div>;
}

const PAGE_BUTTON = "font-display flex h-11 min-w-11 items-center justify-center rounded-card px-2 text-2xl";

function Pages({ page, total, onChange }: { page: number; total: number; onChange: (page: number) => void }) {
  // A window of five pages around the current one
  const first = Math.max(1, Math.min(page - 2, total - 4));
  const numbers = Array.from({ length: Math.min(5, total) }, (_, i) => first + i);
  return (
    <nav aria-label="Pages of films" className="mt-12 flex items-center justify-center gap-1 border-t-2 border-ink pt-4">
      <button onClick={() => onChange(page - 1)} disabled={page === 1} className={`${PAGE_BUTTON} hover:underline disabled:opacity-40`}>
        Back
      </button>
      {numbers.map((n) => (
        <button
          key={n}
          onClick={() => onChange(n)}
          aria-label={`Page ${n}`}
          aria-current={n === page ? "page" : undefined}
          className={`${PAGE_BUTTON} ${n === page ? "bg-velvet text-white" : "hover:bg-ground-deep"}`}
        >
          {n}
        </button>
      ))}
      <button onClick={() => onChange(page + 1)} disabled={page === total} className={`${PAGE_BUTTON} hover:underline disabled:opacity-40`}>
        Next
      </button>
    </nav>
  );
}
