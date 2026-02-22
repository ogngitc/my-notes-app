"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/app/lib/supabaseClient";

type Order = {
  id: string;
  title: string;
  order_date: string | null;
  status: string | null;
  created_at: string;
  note: string | null;
  client_name: string | null;
  contact_name: string | null;
  due_date: string | null;
};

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

export default function OrdersDonePage() {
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
      if (!data.session) setLoading(false);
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

    loadDoneOrders().catch((e) => {
      console.error(e);
      setMsg("出荷済み一覧の読込でエラーが発生しました");
      setLoading(false);
    });
  }, [session]);

  async function loadDoneOrders() {
    setLoading(true);
    setMsg("");

    const { data, error } = await supabase
      .from("orders")
      .select("id,title,order_date,status,created_at,note,client_name,contact_name,due_date")
      .eq("status", "done")
      .order("order_date", { ascending: false });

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

  function buildDoneListCsvText() {
    const header = [
      "案件名",
      "取引先名",
      "担当者名",
      "受注日",
      "納期",
      "状態",
      "メモ",
      "作成日時",
    ];

    const rows = orders.map((o) => [
      o.title ?? "",
      o.client_name ?? "",
      o.contact_name ?? "",
      o.order_date ?? "",
      o.due_date ?? "",
      o.status ?? "",
      (o.note ?? "").replaceAll("\n", " "),
      new Date(o.created_at).toLocaleString(),
    ]);

    const csvLines = [header, ...rows].map((row) =>
      row
        .map((cell) => {
          const value = String(cell);
          return `"${value.replaceAll('"', '""')}"`;
        })
        .join(",")
    );

    return "\uFEFF" + csvLines.join("\r\n");
  }

  function downloadDoneCsv() {
    if (orders.length === 0) {
      setMsg("出力できる出荷済みデータがありません");
      return;
    }

    const csvContent = buildDoneListCsvText();
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");

    const a = document.createElement("a");
    a.href = url;
    a.download = `orders_done_${yyyy}${mm}${dd}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-xl p-6 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <h1 className="text-2xl font-bold text-slate-800">出荷済み一覧</h1>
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
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-5xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">出荷済み一覧</h1>
            <p className="text-sm text-slate-500">出荷済み案件の確認・参照</p>
          </div>

          <div className="flex gap-2 flex-wrap">
            <Link
              href="/"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              トップ
            </Link>
            <Link
              href="/dashboard"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              ダッシュボード
            </Link>
            <Link
              href="/orders"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              受注一覧
            </Link>
            <button
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
              onClick={loadDoneOrders}
            >
              再読込
            </button>
            <button
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
              onClick={downloadDoneCsv}
            >
              一覧CSV出力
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
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-semibold text-slate-800">出荷済み案件</h2>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs text-emerald-700">
                {orders.length} 件
              </span>
            </div>

            {orders.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
                出荷済み案件はまだありません
              </div>
            ) : (
              <ul className="space-y-2">
                {orders.map((o) => (
                  <li
                    key={o.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 flex items-start justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 break-words">{o.title}</div>

                      <div className="mt-1 text-sm text-slate-600">
                        取引先: {o.client_name || "（未入力）"} / 担当: {o.contact_name || "（未入力）"}
                      </div>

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

                      {o.note && (
                        <div className="mt-2 rounded-md bg-white px-2 py-1 text-sm text-slate-700 border border-slate-200 whitespace-pre-wrap">
                          {o.note}
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2 shrink-0">
                      <Link
                        href={`/orders/${o.id}`}
                        className="rounded-lg bg-blue-600 px-3 py-2 text-sm text-white hover:bg-blue-700 inline-block"
                      >
                        詳細
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </main>
  );
}