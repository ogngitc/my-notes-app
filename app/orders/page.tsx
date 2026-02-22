"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/app/lib/supabaseClient";

type Order = {
  id: string;
  title: string;
  order_date: string;
  status: string;
  created_at: string;
  note: string | null;
  client_name: string | null;
  contact_name: string | null;
  due_date: string | null;
};

function todayYYYYMMDD() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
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

export default function OrdersPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [session, setSession] = useState<any>(null);

  const [title, setTitle] = useState("");
  const [orderDate, setOrderDate] = useState(todayYYYYMMDD());
  const [note, setNote] = useState("");

  const [clientName, setClientName] = useState("");
  const [contactName, setContactName] = useState("");
  const [dueDate, setDueDate] = useState("");

  const [orders, setOrders] = useState<Order[]>([]);
  const [msg, setMsg] = useState<string>("");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session) {
      loadOrders().catch((e) => {
        console.error(e);
        setMsg("ordersテーブル未作成 or RLS未設定の可能性があります");
      });
    }
  }, [session]);

  async function signUp() {
    setMsg("");
    const { error } = await supabase.auth.signUp({ email, password });
    if (error) setMsg(error.message);
    else setMsg("サインアップ完了（メール確認ONの場合、メール確認が必要です）");
  }

  async function signIn() {
    setMsg("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setMsg(error.message);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setOrders([]);
  }

  async function loadOrders() {
    setMsg("");
    const { data, error } = await supabase
      .from("orders")
      .select("id,title,order_date,status,created_at,note,client_name,contact_name,due_date")
      .neq("status", "done")
      .order("order_date", { ascending: false });

    if (error) setMsg(error.message);
    else setOrders((data ?? []) as Order[]);
  }

  async function addOrder() {
    setMsg("");

    if (!title.trim()) {
      setMsg("案件名は必須です");
      return;
    }

    const userId = session.user.id;

    const { error } = await supabase.from("orders").insert({
      user_id: userId,
      title: title.trim(),
      order_date: orderDate,
      status: "draft",
      note: note.trim() || null,
      client_name: clientName.trim() || null,
      contact_name: contactName.trim() || null,
      due_date: dueDate || null,
    });

    if (error) {
      setMsg(error.message);
    } else {
      setTitle("");
      setNote("");
      setOrderDate(todayYYYYMMDD());
      setClientName("");
      setContactName("");
      setDueDate("");
      loadOrders();
    }
  }

  async function deleteOrder(orderId: string) {
    setMsg("");

    const ok = window.confirm("この案件を削除しますか？\n（削除すると元に戻せません）");
    if (!ok) return;

    const userId = session.user.id;

    const { error } = await supabase
      .from("orders")
      .delete()
      .eq("id", orderId)
      .eq("user_id", userId);

    if (error) setMsg(error.message);
    else loadOrders();
  }

  function buildListCsvText() {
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

  function downloadCsv() {
    if (orders.length === 0) {
      setMsg("出力できる受注データがありません");
      return;
    }

    const csvContent = buildListCsvText();
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");

    const a = document.createElement("a");
    a.href = url;
    a.download = `orders_${yyyy}${mm}${dd}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-md p-6">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-800">ログイン</h1>
              <p className="text-sm text-slate-500">受注一覧を利用するにはログインしてください</p>
            </div>

            <div className="space-y-2">
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                placeholder="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                placeholder="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />

              <div className="flex gap-2">
                <button
                  className="rounded-lg bg-blue-600 px-3 py-2 text-white hover:bg-blue-700"
                  onClick={signIn}
                >
                  ログイン
                </button>
                <button
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
                  onClick={signUp}
                >
                  新規登録
                </button>
              </div>

              {msg && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
                  {msg}
                </p>
              )}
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
            <h1 className="text-2xl font-bold text-slate-800">受注一覧（進行中）</h1>
            <p className="text-sm text-slate-500">案件登録 / 進行中案件の確認</p>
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
              href="/orders-done"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              出荷済み一覧
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <h2 className="font-semibold text-slate-800">受注を追加</h2>

          <div>
            <label className="text-sm text-slate-600">案件名（必須）</label>
            <input
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
              placeholder="例：○○金型製作 打合せ"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-sm text-slate-600">取引先名</label>
              <input
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                placeholder="例：株式会社○○"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
              />
            </div>

            <div>
              <label className="text-sm text-slate-600">担当者名</label>
              <input
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                placeholder="例：山田様"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="text-sm text-slate-600">受注日</label>
              <input
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                type="date"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
              />
            </div>

            <div>
              <label className="text-sm text-slate-600">納期</label>
              <input
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>

            <div className="flex items-end">
              <div className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">
                初期状態: draft（未確定）
              </div>
            </div>
          </div>

          <div>
            <label className="text-sm text-slate-600">メモ（任意）</label>
            <textarea
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
              rows={3}
              placeholder="打合せ概要など"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <div className="flex gap-2 flex-wrap">
            <button
              className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
              onClick={addOrder}
            >
              追加
            </button>
            <button
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-slate-700 hover:bg-slate-50"
              onClick={downloadCsv}
            >
              一覧CSV出力
            </button>
            <button
              className="rounded-lg bg-slate-800 px-4 py-2 text-white hover:bg-slate-900"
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

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-2 flex-wrap">
            <h2 className="font-semibold text-slate-800">案件一覧</h2>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">
              {orders.length} 件
            </span>
          </div>

          {orders.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500">
              まだ案件がありません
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
                      <span>受注日: {o.order_date}</span>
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

                    <button
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 hover:bg-rose-100"
                      onClick={() => deleteOrder(o.id)}
                    >
                      削除
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}