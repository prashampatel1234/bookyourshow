"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Movie } from "@/lib/types";
import { useCityStore } from "@/stores/city.store";
import { AskBoxOffice } from "@/components/home/AskBoxOffice";
import { NowShowing } from "@/components/home/NowShowing";
import { Tonight } from "@/components/home/Tonight";

export default function HomePage() {
  const { city } = useCityStore();
  const [movies, setMovies] = useState<Movie[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  async function fetchMovies() {
    setIsLoading(true);
    setFailed(false);
    try {
      const res = await api.get<{ movies: Movie[] }>("/movies/now-showing");
      setMovies(res.data?.movies || []);
    } catch {
      setFailed(true);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    fetchMovies();
  }, []);

  return (
    <>
      <Tonight city={city} movies={movies} />
      <NowShowing movies={movies} isLoading={isLoading} failed={failed} onRetry={fetchMovies} />
      <AskBoxOffice />
    </>
  );
}
