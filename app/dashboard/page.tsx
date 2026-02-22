"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/app/lib/supabaseClient";

type Order = {
  id: string;
  title: string;
  order_date: string | null;
  due_date: string | null;
  status: string | null;
  client_name: string | null;
  contact_name: string | null;
  note: string | null;
  created_at: string;
};

function daysDiffFromToday(dateStr: string) {
  const today = new Date();
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  const d = new Date(dateStr);
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());

  const diffMs = target.getTime() - base.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function getStatusLabel(status: string | null) {
  if (status === "draft") return "draft（未確定）";
  if (status === "confirmed") return "confirmed（確定）";
  if (status === "done") return "done（出荷済み）";
  return status || "（未入力）";
}

function getStatusBadgeClass(status: string | null) {
  if (status === "done") {
    return "inline-flex rounded-full bg-emerald-100 px-2 py-1 text-xs font-medium text-emerald-700";
  }
  if (status === "confirmed") {
    return "inline-flex rounded-full bg-blue-100 px-2 py-1 text-xs font-medium text-blue-700";
  }
  return "inline-flex rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700";
}

function getDueBadgeClass(diff: number) {
  if (diff < 0) {
    return "inline-flex rounded-full bg-rose-100 px-2 py-1 text-xs font-medium text-rose-700";
  }
  if (diff === 0) {
    return "inline-flex rounded-full bg-amber-100 px-2 py-1 text-xs font-medium text-amber-700";
  }
  if (diff <= 3) {
    return "inline-flex rounded-full bg-orange-100 px-2 py-1 text-xs font-medium text-orange-700";
  }
  return "inline-flex rounded-full bg-sky-100 px-2 py-1 text-xs font-medium text-sky-700";
}

export default function DashboardPage() {
  const [session, setSession] = useState<any>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;
      if (error) {
        setMsg(error.message);
        setLoading(false);
        return;
      }
      setSession(data.session);
      if (!data.session) {
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      if (!mounted) return;
      setSession(s);
      if (!s) setLoading(false);
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!session) return;

    loadOrders().catch((e) => {
      console.error(e);
      setMsg("ダッシュボードの読込でエラーが発生しました");
      setLoading(false);
    });
  }, [session]);

  async function loadOrders() {
    setLoading(true);
    setMsg("");

    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,title,order_date,due_date,status,client_name,contact_name,note,created_at"
      )
      .order("created_at", { ascending: false });

    if (error) {
      setMsg(error.message);
      setOrders([]);
      setLoading(false);
      return;
    }

    setOrders((data ?? []) as Order[]);
    setLoading(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setOrders([]);
    setLoading(false);
  }

  const stats = useMemo(() => {
    const total = orders.length;
    const draft = orders.filter((o) => o.status === "draft").length;
    const confirmed = orders.filter((o) => o.status === "confirmed").length;
    const done = orders.filter((o) => o.status === "done").length;

    return { total, draft, confirmed, done };
  }, [orders]);

  const dueSoonOrders = useMemo(() => {
    return orders
      .filter((o) => o.due_date && o.status !== "done")
      .map((o) => {
        const diff = daysDiffFromToday(o.due_date as string);
        return { ...o, due_in_days: diff };
      })
      .sort((a, b) => a.due_in_days - b.due_in_days)
      .slice(0, 5);
  }, [orders]);

  const recentOrders = useMemo(() => {
    return [...orders]
      .filter((o) => o.status !== "done")
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      )
      .slice(0, 5);
  }, [orders]);

  if (!session) {
    return (
      <main className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-3xl p-6 space-y-4">
          <h1 className="text-2xl font-bold text-slate-800">ダッシュボード</h1>
          <p className="text-sm text-slate-600">{msg || "ログインしてください"}</p>

          <div className="flex gap-2">
            <Link
              href="/"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              トップ
            </Link>
            <Link
              href="/orders"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              受注一覧
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-5xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">ダッシュボード</h1>
            <p className="text-sm text-slate-500">
              受注状況の確認（未出荷案件中心）
            </p>
          </div>

          <div className="flex gap-2 flex-wrap">
            <Link
              href="/"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              トップ
            </Link>
            <Link
              href="/orders"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              受注一覧
            </Link>
            <Link
              href="/orders-done"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              出荷済み一覧
            </Link>
            <button
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
              onClick={loadOrders}
            >
              再読込
            </button>
            <button
              className="rounded-lg bg-slate-800 px-3 py-2 text-white hover:bg-slate-900"
              onClick={signOut}
            >
              ログアウト
            </button>
          </div>
        </div>

        {msg && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
            {msg}
          </p>
        )}

        {loading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm text-slate-600">
            データを読み込み中...
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-sm text-slate-500">総件数</div>
                <div className="mt-1 text-2xl font-bold text-slate-800">{stats.total}</div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-sm text-slate-500">draft（未確定）</div>
                <div className="mt-1 text-2xl font-bold text-slate-700">{stats.draft}</div>
              </div>

              <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 shadow-sm">
                <div className="text-sm text-blue-600">confirmed（確定）</div>
                <div className="mt-1 text-2xl font-bold text-blue-700">{stats.confirmed}</div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
                <div className="text-sm text-emerald-600">done（出荷済み）</div>
                <div className="mt-1 text-2xl font-bold text-emerald-700">{stats.done}</div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">納期が近い案件（未出荷）</h2>

              {dueSoonOrders.length === 0 ? (
                <p className="text-sm text-slate-500">対象案件はありません</p>
              ) : (
                <ul className="space-y-2">
                  {dueSoonOrders.map((o) => (
                    <li
                      key={o.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 flex items-start justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{o.title}</div>

                        <div className="mt-1 text-sm text-slate-600">
                          取引先: {o.client_name || "（未入力）"} / 担当:{" "}
                          {o.contact_name || "（未入力）"}
                        </div>

                        <div className="mt-1 flex items-center gap-2 flex-wrap text-sm text-slate-600">
                          <span>納期: {o.due_date}</span>
                          <span> / </span>
                          <span className={getStatusBadgeClass(o.status)}>
                            {getStatusLabel(o.status)}
                          </span>
                        </div>
                      </div>

                      <div className={getDueBadgeClass(o.due_in_days)}>
                        {o.due_in_days < 0
                          ? `${Math.abs(o.due_in_days)}日超過`
                          : o.due_in_days === 0
                          ? "今日"
                          : `あと${o.due_in_days}日`}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">最新案件（未出荷）</h2>

              {recentOrders.length === 0 ? (
                <p className="text-sm text-slate-500">対象案件はありません</p>
              ) : (
                <ul className="space-y-2">
                  {recentOrders.map((o) => (
                    <li
                      key={o.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 flex items-start justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{o.title}</div>

                        <div className="mt-1 flex items-center gap-2 flex-wrap text-sm text-slate-600">
                          <span>受注日: {o.order_date || "（未入力）"}</span>
                          <span>/</span>
                          <span>納期: {o.due_date || "（未入力）"}</span>
                          <span>/</span>
                          <span className={getStatusBadgeClass(o.status)}>
                            {getStatusLabel(o.status)}
                          </span>
                        </div>

                        <div className="mt-1 text-xs text-slate-500">
                          作成: {new Date(o.created_at).toLocaleString()}
                        </div>
                      </div>

                      <Link
                        href={`/orders/${o.id}`}
                        className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700 shrink-0"
                      >
                        詳細
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}