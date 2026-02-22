"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ChangeEvent, useEffect, useState } from "react";
import { supabase } from "@/app/lib/supabaseClient";
import ExcelExportButton from "./ExcelExportButton";

type Order = {
  id: string;
  title: string;
  order_date: string;
  status: string;
  note: string | null;
  transcript_text: string | null;
  created_at: string;
  client_name: string | null;
  contact_name: string | null;
  due_date: string | null;
};

type OrderAudioFile = {
  id: string;
  order_id: string;
  file_name: string;
  storage_path: string;
  content_type: string | null;
  file_size: number | null;
  created_at: string;
};

declare global {
  interface Window {
    showSaveFilePicker?: (options?: any) => Promise<any>;
  }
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

function formatBytes(bytes: number | null) {
  if (!bytes && bytes !== 0) return "不明";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function normalizeDateTextToYYYYMMDD(input: string): string | null {
  const t = input.trim();
  const m = t.match(/(\d{4})[\/\-.年]\s*(\d{1,2})[\/\-.月]\s*(\d{1,2})日?/);
  if (!m) return null;

  const yyyy = m[1];
  const mm = String(Number(m[2])).padStart(2, "0");
  const dd = String(Number(m[3])).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function pickValueByLabels(text: string, labels: string[]): string | null {
  const lines = text.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    for (const label of labels) {
      const re = new RegExp(`^${label}\\s*[：:]\\s*(.+)$`, "i");
      const m = line.match(re);
      if (m?.[1]) return m[1].trim();
    }
  }

  return null;
}

function pickDateByLabels(text: string, labels: string[]): string | null {
  const lines = text.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();
    for (const label of labels) {
      const re = new RegExp(`^${label}\\s*[：:]\\s*(.+)$`, "i");
      const m = line.match(re);
      if (m?.[1]) {
        const parsed = normalizeDateTextToYYYYMMDD(m[1]);
        if (parsed) return parsed;
      }
    }
  }

  const anyDate = text.match(/(\d{4})[\/\-.年]\s*(\d{1,2})[\/\-.月]\s*(\d{1,2})日?/);
  if (anyDate) return normalizeDateTextToYYYYMMDD(anyDate[0]);

  return null;
}

function pickStatusByLabels(text: string): "draft" | "confirmed" | "done" | null {
  const lines = text.split(/\r?\n/);

  for (const raw of lines) {
    const line = raw.trim();

    let m = line.match(/^状態\s*[：:]\s*(draft|confirmed|done)\s*$/i);
    if (m?.[1]) return m[1].toLowerCase() as "draft" | "confirmed" | "done";

    m = line.match(/^状態\s*[：:]\s*(未確定|確定|出荷済み)\s*$/i);
    if (m?.[1]) {
      if (m[1] === "未確定") return "draft";
      if (m[1] === "確定") return "confirmed";
      if (m[1] === "出荷済み") return "done";
    }
  }

  return null;
}

function buildMemoFromTranscript(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (lines.length === 0) return "";

  const filtered = lines.filter((l) => {
    return !/^(取引先|会社名|顧客|担当|担当者|納期|受注日|日付|状態)\s*[：:]/i.test(l);
  });

  return filtered.slice(0, 5).join("\n").slice(0, 500);
}

export default function OrderDetailPage() {
  const params = useParams();
  const rawId = params?.id;
  const orderId = Array.isArray(rawId) ? rawId[0] : rawId;

  const [session, setSession] = useState<any>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [audioFiles, setAudioFiles] = useState<OrderAudioFile[]>([]);

  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAudio, setUploadingAudio] = useState(false);

  // B: 文字起こし準備枠用（ダミー）
  const [selectedAudioFileId, setSelectedAudioFileId] = useState<string>("");
  const [transcribing, setTranscribing] = useState(false);

  const [editTitle, setEditTitle] = useState("");
  const [editOrderDate, setEditOrderDate] = useState("");
  const [editStatus, setEditStatus] = useState("draft");
  const [editNote, setEditNote] = useState("");
  const [editTranscriptText, setEditTranscriptText] = useState("");
  const [editClientName, setEditClientName] = useState("");
  const [editContactName, setEditContactName] = useState("");
  const [editDueDate, setEditDueDate] = useState("");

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

    if (!orderId) {
      setMsg("案件IDが取得できません（URLを確認してください）");
      setLoading(false);
      return;
    }

    (async () => {
      try {
        await loadOrder();
        await loadAudioFiles();
      } catch (e) {
        console.error(e);
        setMsg("案件詳細の取得でエラーが発生しました");
      } finally {
        setLoading(false);
      }
    })();
  }, [session, orderId]);

  async function loadOrder() {
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,title,order_date,status,note,transcript_text,created_at,client_name,contact_name,due_date"
      )
      .eq("id", orderId)
      .single();

    if (error) {
      setMsg(`案件が見つからないか、権限がありません: ${error.message}`);
      setOrder(null);
      return;
    }

    const o = data as Order;
    setOrder(o);

    setEditTitle(o.title ?? "");
    setEditOrderDate(o.order_date ?? "");
    setEditStatus(o.status ?? "draft");
    setEditNote(o.note ?? "");
    setEditTranscriptText(o.transcript_text ?? "");
    setEditClientName(o.client_name ?? "");
    setEditContactName(o.contact_name ?? "");
    setEditDueDate(o.due_date ?? "");
  }

  async function loadAudioFiles() {
    if (!session || !orderId) return;

    const { data, error } = await supabase
      .from("order_audio_files")
      .select("id,order_id,file_name,storage_path,content_type,file_size,created_at")
      .eq("order_id", orderId)
      .order("created_at", { ascending: false });

    if (error) {
      setMsg(`音声一覧の取得に失敗: ${error.message}`);
      setAudioFiles([]);
      return;
    }

    const rows = (data ?? []) as OrderAudioFile[];
    setAudioFiles(rows);

    // 選択中のファイルが消えていたら解除
    if (selectedAudioFileId && !rows.some((f) => f.id === selectedAudioFileId)) {
      setSelectedAudioFileId("");
    }
  }

  async function saveOrder() {
    if (!order) return;

    setMsg("");

    if (!editTitle.trim()) {
      setMsg("案件名は必須です");
      return;
    }

    setSaving(true);

    const { error } = await supabase
      .from("orders")
      .update({
        title: editTitle.trim(),
        order_date: editOrderDate || null,
        status: editStatus,
        note: editNote.trim() || null,
        transcript_text: editTranscriptText.trim() || null,
        client_name: editClientName.trim() || null,
        contact_name: editContactName.trim() || null,
        due_date: editDueDate || null,
      })
      .eq("id", order.id)
      .eq("user_id", session.user.id);

    setSaving(false);

    if (error) {
      setMsg(`保存失敗: ${error.message}`);
      return;
    }

    setMsg("保存しました");
    await loadOrder();
  }

  function applyExtractedFieldsFromTranscript() {
    setMsg("");

    const text = editTranscriptText.trim();
    if (!text) {
      setMsg("文字起こしテキストが空です");
      return;
    }

    const client = pickValueByLabels(text, ["取引先", "会社名", "顧客"]);
    const contact = pickValueByLabels(text, ["担当", "担当者"]);
    const dueDate = pickDateByLabels(text, ["納期"]);
    const orderDate = pickDateByLabels(text, ["受注日", "日付"]);
    const status = pickStatusByLabels(text);
    const memoCandidate = buildMemoFromTranscript(text);

    let changed = 0;

    if (client && !editClientName.trim()) {
      setEditClientName(client);
      changed++;
    }
    if (contact && !editContactName.trim()) {
      setEditContactName(contact);
      changed++;
    }
    if (dueDate && !editDueDate) {
      setEditDueDate(dueDate);
      changed++;
    }
    if (orderDate && !editOrderDate) {
      setEditOrderDate(orderDate);
      changed++;
    }
    if (status && editStatus === "draft") {
      setEditStatus(status);
      changed++;
    }
    if (memoCandidate && !editNote.trim()) {
      setEditNote(memoCandidate);
      changed++;
    }

    if (changed === 0) {
      setMsg("抽出候補は見つかりましたが、既存入力を優先したため反映なし（または候補なし）");
    } else {
      setMsg(`文字起こしから ${changed} 件の候補を反映しました（未入力欄のみ）`);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setSession(null);
    setOrder(null);
    setAudioFiles([]);
    setLoading(false);
  }

  function buildOrderCsvText() {
    if (!order) return "";

    const rows = [
      ["項目", "値"],
      ["案件ID", order.id],
      ["案件名", order.title ?? ""],
      ["取引先名", order.client_name ?? ""],
      ["担当者名", order.contact_name ?? ""],
      ["受注日", order.order_date ?? ""],
      ["納期", order.due_date ?? ""],
      ["状態", order.status ?? ""],
      ["打合せメモ", order.note ?? ""],
      ["文字起こしテキスト", order.transcript_text ?? ""],
      ["作成日時", new Date(order.created_at).toLocaleString()],
    ];

    const csvLines = rows.map((row) =>
      row
        .map((cell) => {
          const value = String(cell).replaceAll("\n", " ");
          return `"${value.replaceAll('"', '""')}"`;
        })
        .join(",")
    );

    return "\uFEFF" + csvLines.join("\r\n");
  }

  function getOrderCsvFileName() {
    if (!order) return "order.csv";

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const dd = String(now.getDate()).padStart(2, "0");

    const safeTitle = (order.title || "order")
      .replace(/[\\/:*?"<>|]/g, "_")
      .slice(0, 20);

    return `order_${safeTitle}_${yyyy}${mm}${dd}.csv`;
  }

  function downloadOrderCsv() {
    if (!order) {
      setMsg("出力できる案件データがありません");
      return;
    }

    const csvContent = buildOrderCsvText();
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = getOrderCsvFileName();
    document.body.appendChild(a);
    a.click();
    a.remove();

    URL.revokeObjectURL(url);
  }

  async function saveOrderCsvAs() {
    if (!order) {
      setMsg("出力できる案件データがありません");
      return;
    }

    try {
      const csvContent = buildOrderCsvText();
      const fileName = getOrderCsvFileName();

      if (window.showSaveFilePicker) {
        const handle = await window.showSaveFilePicker({
          suggestedName: fileName,
          types: [
            {
              description: "CSV files",
              accept: { "text/csv": [".csv"] },
            },
          ],
        });

        const writable = await handle.createWritable();
        await writable.write(new Blob([csvContent], { type: "text/csv;charset=utf-8;" }));
        await writable.close();

        setMsg("CSVを保存しました（保存先を指定）");
        return;
      }

      downloadOrderCsv();
      setMsg("このブラウザは保存先指定に未対応のため、通常ダウンロードしました");
    } catch (e: any) {
      console.error(e);
      if (e?.name === "AbortError") {
        setMsg("保存をキャンセルしました");
      } else {
        setMsg("保存先指定でのCSV保存に失敗しました");
      }
    }
  }

  async function handleAudioUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!session || !orderId) {
      setMsg("ログイン情報または案件IDがありません");
      return;
    }

    setMsg("");

    const maxSize = 100 * 1024 * 1024;
    if (file.size > maxSize) {
      setMsg("ファイルサイズが大きすぎます（100MB以内）");
      return;
    }

    setUploadingAudio(true);

    try {
      const userId = session.user.id;
      const safeFileName = file.name.replace(/[^\w.\-()\u3000-\u30FF\u4E00-\u9FFF]/g, "_");
      const storagePath = `${userId}/${orderId}/${Date.now()}_${safeFileName}`;

      const { error: uploadError } = await supabase.storage
        .from("order-audio")
        .upload(storagePath, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type || "application/octet-stream",
        });

      if (uploadError) {
        setMsg(`アップロード失敗: ${uploadError.message}`);
        return;
      }

      const { error: insertError } = await supabase.from("order_audio_files").insert({
        user_id: userId,
        order_id: orderId,
        file_name: file.name,
        storage_path: storagePath,
        content_type: file.type || null,
        file_size: file.size,
      });

      if (insertError) {
        await supabase.storage.from("order-audio").remove([storagePath]);
        setMsg(`DB登録失敗: ${insertError.message}`);
        return;
      }

      setMsg("音声ファイルをアップロードしました");
      await loadAudioFiles();
    } catch (err: any) {
      console.error(err);
      setMsg("音声アップロード中にエラーが発生しました");
    } finally {
      setUploadingAudio(false);
    }
  }

  async function downloadAudioFile(fileRow: OrderAudioFile) {
    setMsg("");

    const { data, error } = await supabase.storage
      .from("order-audio")
      .download(fileRow.storage_path);

    if (error || !data) {
      setMsg(`ダウンロード失敗: ${error?.message ?? "不明なエラー"}`);
      return;
    }

    const url = URL.createObjectURL(data);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileRow.file_name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function deleteAudioFile(fileRow: OrderAudioFile) {
    const ok = window.confirm(`この音声ファイルを削除しますか？\n${fileRow.file_name}`);
    if (!ok) return;

    setMsg("");

    const { error: storageError } = await supabase.storage
      .from("order-audio")
      .remove([fileRow.storage_path]);

    if (storageError) {
      setMsg(`Storage削除失敗: ${storageError.message}`);
      return;
    }

    const { error: dbError } = await supabase
      .from("order_audio_files")
      .delete()
      .eq("id", fileRow.id);

    if (dbError) {
      setMsg(`DB削除失敗: ${dbError.message}`);
      return;
    }

    if (selectedAudioFileId === fileRow.id) {
      setSelectedAudioFileId("");
    }

    setMsg("音声ファイルを削除しました");
    await loadAudioFiles();
  }

  // B: ダミー文字起こし（後で本物APIに差し替え）
  async function runTranscriptionStub() {
    setMsg("");

    if (!orderId) {
      setMsg("案件IDが取得できません");
      return;
    }

    if (!selectedAudioFileId) {
      setMsg("先に音声ファイルを選択してください");
      return;
    }

    const target = audioFiles.find((f) => f.id === selectedAudioFileId);
    if (!target) {
      setMsg("選択された音声ファイルが見つかりません");
      return;
    }

    setTranscribing(true);

    try {
      // ダミー待機（後でAPI通信に差し替え）
      await new Promise((resolve) => setTimeout(resolve, 800));

      const dummyText = [
        "【自動文字起こし（ダミー）】",
        `対象ファイル: ${target.file_name}`,
        "",
        "※ ここは後で実際の文字起こし結果に置き換えます。",
        "取引先: ",
        "担当: ",
        "受注日: ",
        "納期: ",
        "状態: draft",
        "",
        "打合せ内容: ",
      ].join("\n");

      setEditTranscriptText((prev) => {
        const p = (prev || "").trim();
        if (!p) return dummyText;
        return `${p}\n\n----------------\n${dummyText}`;
      });

      setMsg("文字起こし実行（ダミー）を完了しました。内容を確認して保存してください");
    } catch (e) {
      console.error(e);
      setMsg("文字起こし実行中にエラーが発生しました");
    } finally {
      setTranscribing(false);
    }
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-slate-50">
        <div className="mx-auto max-w-xl p-6 space-y-4">
          <h1 className="text-2xl font-bold text-slate-800">案件詳細</h1>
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
              一覧
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">案件詳細</h1>
            <p className="text-sm text-slate-500">案件編集 / 音声管理 / 帳票出力</p>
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
              一覧へ戻る
            </Link>
            <Link
              href="/orders-done"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
            >
              出荷済み一覧
            </Link>

            {orderId ? <ExcelExportButton orderId={String(orderId)} /> : null}

            <button
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
              onClick={downloadOrderCsv}
            >
              帳票CSV出力
            </button>
            <button
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-700 hover:bg-slate-50"
              onClick={saveOrderCsvAs}
            >
              保存先を選んで出力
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
        ) : !order ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm text-slate-600">
            データがありません
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">現在の内容</h2>

              <div>
                <div className="text-sm text-slate-500">案件名</div>
                <div className="font-semibold text-slate-800">{order.title}</div>
              </div>

              <div className="flex items-center gap-2 flex-wrap text-sm text-slate-600">
                <span>取引先: {order.client_name || "（未入力）"}</span>
                <span>/</span>
                <span>担当: {order.contact_name || "（未入力）"}</span>
              </div>

              <div className="flex items-center gap-2 flex-wrap text-sm text-slate-600">
                <span>受注日: {order.order_date || "（未入力）"}</span>
                <span>/</span>
                <span>納期: {order.due_date || "（未入力）"}</span>
                <span>/</span>
                <span className={getStatusBadgeClass(order.status)}>
                  {getStatusLabel(order.status)}
                </span>
              </div>

              <div>
                <div className="text-sm text-slate-500">メモ</div>
                <div className="mt-1 whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-slate-700">
                  {order.note || "（なし）"}
                </div>
              </div>

              <div>
                <div className="text-sm text-slate-500">文字起こしテキスト</div>
                <div className="mt-1 whitespace-pre-wrap rounded-lg bg-amber-50 p-3 text-slate-700 border border-amber-100">
                  {order.transcript_text || "（未入力）"}
                </div>
              </div>

              <div>
                <div className="text-sm text-slate-500">作成日時</div>
                <div className="text-slate-700">{new Date(order.created_at).toLocaleString()}</div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">編集</h2>

              <div>
                <label className="text-sm text-slate-600">案件名（必須）</label>
                <input
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-sm text-slate-600">取引先名</label>
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                    value={editClientName}
                    onChange={(e) => setEditClientName(e.target.value)}
                  />
                </div>

                <div>
                  <label className="text-sm text-slate-600">担当者名</label>
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                    value={editContactName}
                    onChange={(e) => setEditContactName(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-sm text-slate-600">受注日</label>
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                    type="date"
                    value={editOrderDate}
                    onChange={(e) => setEditOrderDate(e.target.value)}
                  />
                </div>

                <div>
                  <label className="text-sm text-slate-600">納期</label>
                  <input
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                  />
                </div>

                <div>
                  <label className="text-sm text-slate-600">状態</label>
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value)}
                  >
                    <option value="draft">draft（未確定）</option>
                    <option value="confirmed">confirmed（確定）</option>
                    <option value="done">done（出荷済み）</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-sm text-slate-600">メモ</label>
                <textarea
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-blue-400"
                  rows={4}
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                />
              </div>

              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <label className="text-sm font-medium text-amber-800">
                  文字起こしテキスト（手貼り）
                </label>
                <textarea
                  className="mt-2 w-full rounded-lg border border-amber-200 bg-white px-3 py-2 outline-none focus:border-amber-400"
                  rows={10}
                  placeholder={`例:
取引先: ○○工業
担当: 田中
受注日: 2026/02/22
納期: 2026/03/10
状態: confirmed
金型の修正打合せ。材質はSKD11。`}
                  value={editTranscriptText}
                  onChange={(e) => setEditTranscriptText(e.target.value)}
                />
                <p className="text-xs text-amber-700 mt-1">
                  ※ 今は手動貼り付け。次段階で自動文字起こしをここに入れる想定です。
                </p>

                <div className="mt-2 flex gap-2 flex-wrap">
                  <button
                    type="button"
                    className="rounded-lg bg-amber-600 px-3 py-2 text-white hover:bg-amber-700"
                    onClick={applyExtractedFieldsFromTranscript}
                  >
                    文字起こしから候補抽出
                  </button>
                  <span className="text-xs text-amber-700 self-center">
                    未入力欄だけ反映します（既存入力は上書きしません）
                  </span>
                </div>
              </div>

              <div className="flex gap-2 flex-wrap">
                <button
                  className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-60"
                  onClick={saveOrder}
                  disabled={saving}
                >
                  {saving ? "保存中..." : "保存"}
                </button>

                <button
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-slate-700 hover:bg-slate-50"
                  onClick={async () => {
                    setLoading(true);
                    await loadOrder();
                    await loadAudioFiles();
                    setLoading(false);
                  }}
                  disabled={saving}
                >
                  再読込
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
              <h2 className="font-semibold text-slate-800">音声ファイル（MVP）</h2>

              <p className="text-sm text-slate-600">
                まずは「アップロードして案件に紐づける」段階です。あとで文字起こし機能を追加します。
              </p>

              {/* B: 文字起こしの準備枠（ダミー） */}
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 space-y-2">
                <div className="font-medium text-indigo-900">文字起こし（準備枠）</div>

                <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2 items-center">
                  <select
                    className="w-full rounded-lg border border-indigo-200 bg-white px-3 py-2 text-slate-700 outline-none focus:border-indigo-400"
                    value={selectedAudioFileId}
                    onChange={(e) => setSelectedAudioFileId(e.target.value)}
                    disabled={audioFiles.length === 0 || transcribing}
                  >
                    <option value="">
                      {audioFiles.length === 0
                        ? "音声ファイルがありません"
                        : "文字起こし対象の音声ファイルを選択"}
                    </option>
                    {audioFiles.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.file_name}（{new Date(f.created_at).toLocaleString()}）
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="rounded-lg bg-indigo-600 px-3 py-2 text-white hover:bg-indigo-700 disabled:opacity-60"
                    onClick={runTranscriptionStub}
                    disabled={audioFiles.length === 0 || !selectedAudioFileId || transcribing}
                  >
                    {transcribing ? "文字起こし実行中..." : "文字起こし実行"}
                  </button>
                </div>

                <p className="text-xs text-indigo-700">
                  ※ 今はダミー実装です。後で本物の文字起こしAPIに差し替えます。
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <label className="rounded-lg bg-blue-600 px-3 py-2 text-white cursor-pointer hover:bg-blue-700">
                  {uploadingAudio ? "アップロード中..." : "音声ファイルを選択"}
                  <input
                    type="file"
                    accept="audio/*,.m4a,.mp3,.wav,.aac,.mp4"
                    className="hidden"
                    onChange={handleAudioUpload}
                    disabled={uploadingAudio}
                  />
                </label>

                <span className="text-sm text-slate-500">
                  推奨: m4a / mp3 / wav（100MB以内）
                </span>
              </div>

              {audioFiles.length === 0 ? (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
                  まだ音声ファイルはありません
                </div>
              ) : (
                <ul className="space-y-2">
                  {audioFiles.map((f) => (
                    <li
                      key={f.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 break-all">{f.file_name}</div>
                        <div className="text-sm text-slate-600">
                          サイズ: {formatBytes(f.file_size)} / 種別: {f.content_type || "不明"}
                        </div>
                        <div className="text-xs text-slate-500">
                          登録: {new Date(f.created_at).toLocaleString()}
                        </div>
                      </div>

                      <div className="flex gap-2 flex-wrap shrink-0">
                        <button
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-700 hover:bg-indigo-100"
                          onClick={() => setSelectedAudioFileId(f.id)}
                        >
                          選択
                        </button>
                        <button
                          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                          onClick={() => downloadAudioFile(f)}
                        >
                          ダウンロード
                        </button>
                        <button
                          className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 hover:bg-rose-100"
                          onClick={() => deleteAudioFile(f)}
                        >
                          削除
                        </button>
                      </div>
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