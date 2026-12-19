import type { Metadata } from "next";
import { API_BASE_URL } from "@/lib/constants";
import type { Movie } from "@/lib/types";

/** The film's own title, blurb and still in the browser tab and in shared links. */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const res = await fetch(`${API_BASE_URL}/movies/${encodeURIComponent(slug)}`, {
      next: { revalidate: 3600 },
      signal: AbortSignal.timeout(3000), // the API may be switched off
    });
    const movie: Movie | undefined = (await res.json()).data?.movie;
    if (!movie) return {};
    const title = `${movie.title}: showtimes and tickets`;
    return {
      title: { absolute: `${title} | BookYourShow` },
      description: movie.description,
      openGraph: { title, description: movie.description, ...(movie.backdrop && { images: [movie.backdrop] }) },
    };
  } catch {
    return {};
  }
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
