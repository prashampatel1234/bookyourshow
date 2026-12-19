"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { api, ApiError } from "@/lib/api";
import { AdminHeader, AdminTable, FIELD, Pager, ROW_BUTTON } from "@/components/admin/parts";
import { ConfirmModal } from "@/components/ui";
import { useAuthStore } from "@/stores/auth.store";

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: "USER" | "ADMIN";
  emailVerified: boolean;
  createdAt: string;
  _count: { bookings: number };
}

export default function AdminUsersPage() {
  const { user: me } = useAuthStore();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [toChange, setToChange] = useState<AdminUser | null>(null);

  async function fetchUsers() {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "20", search });
      const res = await api.get<{ users: AdminUser[]; total: number; pages: number }>(`/admin/users?${params}`);
      setUsers(res.data?.users || []);
      setTotal(res.data?.total || 0);
      setPages(res.data?.pages || 1);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => fetchUsers(), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refetch only when the filters change
  }, [page, search]);

  async function toggleRole(user: AdminUser) {
    if (user.id === me?.id) return;
    const newRole = user.role === "ADMIN" ? "USER" : "ADMIN";
    setUpdating(user.id);
    try {
      await api.patch(`/admin/users/${user.id}/role`, { role: newRole });
      setUsers((prev) => prev.map((u) => u.id === user.id ? { ...u, role: newRole } : u));
      toast.success(`${user.name} is now ${newRole === "ADMIN" ? "an admin" : "a regular user"}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not change the role");
    } finally {
      setUpdating(null);
    }
  }

  return (
    <div>
      <AdminHeader title="Users" note={`${total} registered`} />

      <input
        type="search"
        aria-label="Search users"
        placeholder="Search by name or email"
        value={search}
        onChange={(e) => { setSearch(e.target.value); setPage(1); }}
        className={`${FIELD} mb-5 max-w-md`}
      />

      <AdminTable columns={["User", "Bookings", "Joined", "Role", "Actions"]} minWidth={720} loading={loading} empty="No users found" count={users.length}>
        {users.map((u) => (
          <tr key={u.id}>
            <td>
              <p className="font-semibold">{u.name}{u.id === me?.id && " (you)"}</p>
              <p className="text-card-soft">{u.email}</p>
            </td>
            <td>{u._count.bookings}</td>
            <td>{new Date(u.createdAt).toLocaleDateString("en-IN")}</td>
            <td>{u.role === "ADMIN" ? "Admin" : "User"}</td>
            <td>
              <button
                onClick={() => setToChange(u)}
                aria-label={`Change role of ${u.name} (${u.role})`}
                disabled={u.id === me?.id || updating === u.id}
                className={`${ROW_BUTTON} whitespace-nowrap`}
              >
                {u.role === "ADMIN" ? "Remove admin" : "Make admin"}
              </button>
            </td>
          </tr>
        ))}
      </AdminTable>
      <Pager page={page} pages={pages} onChange={setPage} />

      <ConfirmModal
        isOpen={!!toChange}
        title={toChange?.role === "ADMIN" ? "Remove admin access" : "Make admin"}
        confirmLabel={toChange?.role === "ADMIN" ? "Remove" : "Make admin"}
        variant={toChange?.role === "ADMIN" ? "danger" : "primary"}
        onClose={() => setToChange(null)}
        onConfirm={() => toggleRole(toChange!)}
      >
        <span className="font-semibold">{toChange?.name}</span> <span className="break-all">({toChange?.email})</span>{" "}
        {toChange?.role === "ADMIN" ? "will lose access to this admin panel." : "will be able to change movies, theaters, showtimes and users."}
      </ConfirmModal>
    </div>
  );
}
