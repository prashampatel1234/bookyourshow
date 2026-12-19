"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api";
import { TMDB_IMAGE } from "@/lib/constants";
import { AdminHeader, AdminTable, FIELD, ROW_BUTTON } from "@/components/admin/parts";
import { Button, ConfirmModal } from "@/components/ui";

interface Movie {
  _id: string;
  tmdbId: number;
  title: string;
  genres: string[];
  releaseDate: string;
  rating: number;
  status: string;
  poster: string | null;
}

export default function AdminMoviesPage() {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState("");
  const [toDelete, setToDelete] = useState<Movie | null>(null);

  async function fetchMovies() {
    setLoading(true);
    try {
      const res = await api.get<{ movies: Movie[] }>("/movies?limit=50");
      setMovies(res.data?.movies || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { fetchMovies(); }, []);

  async function handleSync() {
    setSyncing(true);
    try {
      await api.post("/admin/movies/sync");
      await fetchMovies();
      toast.success("Movies synced from TMDB");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function toggleShowing(movie: Movie) {
    const isNowShowing = movie.status === "now_showing";
    try {
      await api.patch(`/admin/movies/${movie._id}`, { isNowShowing: !isNowShowing });
      setMovies((prev) => prev.map((m) => m._id === movie._id ? { ...m, status: !isNowShowing ? "now_showing" : "upcoming" } : m));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not update the movie");
    }
  }

  async function deleteMovie(id: string) {
    try {
      await api.delete(`/admin/movies/${id}`);
      setMovies((prev) => prev.filter((m) => m._id !== id));
      toast.success("Movie deleted");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete the movie");
    }
  }

  const filtered = movies.filter((m) => m.title.toLowerCase().includes(search.toLowerCase()));

  return (
    <div>
      <AdminHeader title="Movies" note={`${movies.length} in the catalogue`}>
        <Button onClick={handleSync} isLoading={syncing}>{syncing ? "Syncing…" : "Sync TMDB"}</Button>
      </AdminHeader>

      <input
        type="search"
        aria-label="Search movies"
        placeholder="Search movies"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className={`${FIELD} mb-5 max-w-md`}
      />

      <AdminTable columns={["Movie", "Genres", "Rating", "Listing", "Actions"]} minWidth={720} loading={loading} empty="No movies found" count={filtered.length}>
        {filtered.map((movie) => {
          const isLive = movie.status === "now_showing";
          return (
            <tr key={movie._id || movie.tmdbId}>
              <td>
                <span className="flex items-center gap-3">
                  <span className="relative h-12 w-8 shrink-0 bg-card-line">
                    {movie.poster && <Image src={TMDB_IMAGE.posterThumb(movie.poster)} alt="" fill sizes="32px" className="object-cover" />}
                  </span>
                  <span className="font-semibold">{movie.title}</span>
                </span>
              </td>
              <td>{(movie.genres || []).slice(0, 2).join(", ")}</td>
              <td>{movie.rating?.toFixed(1)}</td>
              <td>{isLive ? "Now showing" : "Hidden"}</td>
              <td className="whitespace-nowrap">
                <button onClick={() => toggleShowing(movie)} aria-label={`${isLive ? "Hide" : "Show"} ${movie.title}`} className={`${ROW_BUTTON} mr-5`}>
                  {isLive ? "Hide" : "Show"}
                </button>
                <button onClick={() => setToDelete(movie)} aria-label={`Delete ${movie.title}`} className={`${ROW_BUTTON} text-alert`}>
                  Delete
                </button>
              </td>
            </tr>
          );
        })}
      </AdminTable>

      <ConfirmModal isOpen={!!toDelete} title="Delete movie" confirmLabel="Delete" onClose={() => setToDelete(null)} onConfirm={() => deleteMovie(toDelete!._id)}>
        Delete <span className="font-semibold">{toDelete?.title}</span>? This cannot be undone.
      </ConfirmModal>
    </div>
  );
}
