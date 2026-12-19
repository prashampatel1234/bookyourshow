"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api";
import { AdminHeader, FIELD, Labelled, ROW_BUTTON } from "@/components/admin/parts";
import { Button, ConfirmModal, Modal, Skeleton } from "@/components/ui";

interface Screen { id: string; name: string; totalSeats: number }
interface Theater { id: string; name: string; city: string; address: string | null; screens: Screen[] }

const CITIES = ["Mumbai", "Delhi", "Bangalore", "Hyderabad", "Chennai", "Kolkata", "Pune", "Ahmedabad", "Jaipur", "Surat"];

export default function AdminTheatersPage() {
  const [theaters, setTheaters] = useState<Theater[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", city: "Mumbai", address: "" });
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<Theater | null>(null);

  useEffect(() => { fetchTheaters(); }, []);

  async function fetchTheaters() {
    setLoading(true);
    try {
      const res = await api.get<{ theaters: Theater[] }>("/theaters");
      setTheaters(res.data?.theaters || []);
    } finally { setLoading(false); }
  }

  async function handleCreate() {
    setSaving(true);
    try {
      await api.post("/admin/theaters", form);
      setShowModal(false);
      setForm({ name: "", city: "Mumbai", address: "" });
      toast.success("Theater created");
      await fetchTheaters();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not create the theater");
    } finally { setSaving(false); }
  }

  async function handleDelete(id: string) {
    try {
      await api.delete(`/admin/theaters/${id}`);
      setTheaters((prev) => prev.filter((t) => t.id !== id));
      toast.success("Theater deleted");
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not delete the theater");
    }
  }

  return (
    <div>
      <AdminHeader title="Theaters" note={`${theaters.length} listed`}>
        <Button onClick={() => setShowModal(true)}>Add theater</Button>
      </AdminHeader>

      {loading ? (
        <Skeleton className="h-64" />
      ) : theaters.length === 0 ? (
        <p className="py-16 text-center">No theaters yet</p>
      ) : (
        <ul className="rounded-card bg-card text-card-ink">
          {theaters.map((theater) => (
            <li key={theater.id} className="border-b border-card-line px-4 py-3 last:border-0 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-x-6">
                <div className="min-w-0">
                  <p className="font-semibold">{theater.name}</p>
                  <p className="text-[15px] text-card-soft">{[theater.city, theater.address].filter(Boolean).join(", ")}</p>
                </div>
                <div className="flex gap-5 text-[15px]">
                  <button
                    onClick={() => setExpanded(expanded === theater.id ? null : theater.id)}
                    aria-label={`Screens at ${theater.name}`}
                    aria-expanded={expanded === theater.id}
                    className={ROW_BUTTON}
                  >
                    {theater.screens?.length || 0} screens
                  </button>
                  <button onClick={() => setToDelete(theater)} aria-label={`Delete ${theater.name}`} className={`${ROW_BUTTON} text-alert`}>
                    Delete
                  </button>
                </div>
              </div>
              {expanded === theater.id && (
                <ul className="mb-1 mt-2 grid gap-x-8 text-[15px] sm:grid-cols-2 md:grid-cols-3">
                  {(theater.screens || []).length === 0 && <li>No screens set up</li>}
                  {(theater.screens || []).map((screen) => (
                    <li key={screen.id} className="flex justify-between gap-3 border-t border-card-line py-2">
                      <span className="font-medium">{screen.name}</span>
                      <span>{screen.totalSeats} seats</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Add theater">
        <div className="space-y-4">
          <Labelled label="Theater name">
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="PVR Cinemas" className={FIELD} />
          </Labelled>
          <Labelled label="City">
            <select value={form.city} onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))} className={FIELD}>
              {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Labelled>
          <Labelled label="Address (optional)">
            <input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} placeholder="Mall of India, Noida" className={FIELD} />
          </Labelled>
        </div>
        <Button size="lg" className="mt-6 w-full" onClick={handleCreate} isLoading={saving} disabled={!form.name.trim()}>
          Create theater
        </Button>
      </Modal>

      <ConfirmModal isOpen={!!toDelete} title="Delete theater" confirmLabel="Delete" onClose={() => setToDelete(null)} onConfirm={() => handleDelete(toDelete!.id)}>
        Delete <span className="font-semibold">{toDelete?.name}</span> and its screens? This cannot be undone.
      </ConfirmModal>
    </div>
  );
}
