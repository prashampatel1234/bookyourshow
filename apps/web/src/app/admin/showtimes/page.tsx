"use client";

import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import toast from "react-hot-toast";
import { showClock, showDay } from "@/lib/showtimes";
import { AdminHeader, AdminTable, FIELD, Labelled, ROW_BUTTON } from "@/components/admin/parts";
import { Button, ConfirmModal, Modal } from "@/components/ui";

interface Showtime {
  id: string;
  showDate: string;
  showTime: string;
  priceMultiplier: string | number;
  movie: { title: string; posterUrl: string | null };
  screen: { name: string; theater: { name: string; city: string } };
}

interface Movie { _id: string; title: string }
interface Screen { id: string; name: string; theater: { name: string; city: string } }

const EMPTY_FORM = { movieId: "", screenId: "", showDate: "", showTime: "18:30", priceMultiplier: "1" };

const PRICE_OPTIONS = [
  { value: "0.85", label: "Matinee (×0.85)" },
  { value: "1", label: "Standard (×1.00)" },
  { value: "1.15", label: "Evening (×1.15)" },
  { value: "1.3", label: "Prime time (×1.30)" },
];

function screenFormat(name: string): string {
  const n = name.toLowerCase();
  if (n.includes("imax") || n.includes("macro")) return "IMAX";
  if (n.includes("4dx")) return "4DX";
  if (n.includes("3d")) return "3D";
  return "2D";
}

export default function AdminShowtimesPage() {
  const [showtimes, setShowtimes] = useState<Showtime[]>([]);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [screens, setScreens] = useState<Screen[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [total, setTotal] = useState(0);
  const [toDelete, setToDelete] = useState<Showtime | null>(null);

  useEffect(() => {
    Promise.all([fetchShowtimes(), fetchMovies(), fetchScreens()]);
  }, []);

  async function fetchShowtimes() {
    setLoading(true);
    try {
      const res = await api.get<{ showtimes: Showtime[]; total: number }>("/admin/showtimes?limit=50");
      setShowtimes(res.data?.showtimes || []);
      setTotal(res.data?.total || 0);
    } finally { setLoading(false); }
  }

  async function fetchMovies() {
    const res = await api.get<{ movies: Movie[] }>("/movies/now-showing?limit=50");
    setMovies(res.data?.movies || []);
  }

  async function fetchScreens() {
    const res = await api.get<{ theaters: { name: string; city: string; screens?: { id: string; name: string }[] }[] }>("/theaters");
    const allScreens: Screen[] = [];
    (res.data?.theaters || []).forEach((t) => {
      (t.screens || []).forEach((s) => {
        allScreens.push({ id: s.id, name: s.name, theater: { name: t.name, city: t.city } });
      });
    });
    setScreens(allScreens);
  }

  async function handleCreate() {
    setSaving(true);
    try {
      await api.post("/admin/showtimes", form);
      toast.success("Showtime created");
      setShowModal(false);
      setForm(EMPTY_FORM);
      await fetchShowtimes();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not create showtime");
    } finally { setSaving(false); }
  }

  async function handleDelete(id: string) {
    try {
      await api.delete(`/admin/showtimes/${id}`);
      setShowtimes((prev) => prev.filter((s) => s.id !== id));
      setTotal((t) => t - 1);
      toast.success("Showtime deleted");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete showtime");
    }
  }

  return (
    <div>
      <AdminHeader title="Showtimes" note={`${total} scheduled${total > showtimes.length ? `, next ${showtimes.length} shown` : ""}`}>
        <Button onClick={() => setShowModal(true)}>Add showtime</Button>
      </AdminHeader>

      <AdminTable columns={["Movie", "Theater", "Date and time", "Format", "Pricing", "Actions"]} minWidth={820} loading={loading} empty="No showtimes yet" count={showtimes.length}>
        {showtimes.map((s) => (
          <tr key={s.id}>
            <td className="font-semibold">{s.movie.title}</td>
            <td>
              <p>{s.screen.theater.name}</p>
              <p className="text-card-soft">{s.screen.name}, {s.screen.theater.city}</p>
            </td>
            <td>{showDay(s.showDate)}, {showClock(s.showTime)}</td>
            <td>{screenFormat(s.screen.name)}</td>
            <td>×{Number(s.priceMultiplier).toFixed(2)}</td>
            <td>
              <button onClick={() => setToDelete(s)} aria-label={`Delete ${s.movie.title}, ${s.showTime}`} className={`${ROW_BUTTON} text-alert`}>
                Delete
              </button>
            </td>
          </tr>
        ))}
      </AdminTable>

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Add showtime">
        <div className="space-y-4">
          <Select label="Movie" value={form.movieId} onChange={(v) => setForm((f) => ({ ...f, movieId: v }))}
            options={movies.map((m) => ({ value: m._id, label: m.title }))} />
          <Select label="Screen" value={form.screenId} onChange={(v) => setForm((f) => ({ ...f, screenId: v }))}
            options={screens.map((s) => ({ value: s.id, label: `${s.theater.name}, ${s.name} (${s.theater.city})` }))} />
          <Labelled label="Date">
            <input type="date" value={form.showDate} onChange={(e) => setForm((f) => ({ ...f, showDate: e.target.value }))} className={FIELD} />
          </Labelled>
          <Labelled label="Time">
            <input type="time" value={form.showTime} onChange={(e) => setForm((f) => ({ ...f, showTime: e.target.value }))} className={FIELD} />
          </Labelled>
          <Select label="Pricing" value={form.priceMultiplier} onChange={(v) => setForm((f) => ({ ...f, priceMultiplier: v }))}
            options={PRICE_OPTIONS} />
        </div>
        <Button
          size="lg"
          className="mt-6 w-full"
          onClick={handleCreate}
          isLoading={saving}
          disabled={!form.movieId || !form.screenId || !form.showDate}
        >
          Create showtime
        </Button>
      </Modal>

      <ConfirmModal isOpen={!!toDelete} title="Delete showtime" confirmLabel="Delete" onClose={() => setToDelete(null)} onConfirm={() => handleDelete(toDelete!.id)}>
        Delete <span className="font-semibold">{toDelete?.movie.title}</span> at {toDelete?.showTime}, {toDelete?.screen.theater.name}?
      </ConfirmModal>
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <Labelled label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={FIELD}>
        <option value="">Choose one</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Labelled>
  );
}
