"use client";

import { supabase } from "@/app/lib/supabaseClient";

type Props = {
  orderId: string;
};

export default function ExcelExportButton({ orderId }: Props) {
  const handleExport = async () => {
    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        alert("ログインセッションが見つかりません。再ログインしてください。");
        return;
      }

      const res = await fetch(`/api/orders/${orderId}/excel`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(`${err?.error || "Excel出力に失敗しました"}\n${err?.detail || ""}`);
        return;
      }

      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);

      const a = document.createElement("a");
      a.href = url;
      a.download = `order_${orderId}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();

      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error(error);
      alert("Excel出力中にエラーが発生しました");
    }
  };

  return (
    <button
      type="button"
      onClick={handleExport}
      className="border rounded px-3 py-2"
    >
      Excel出力（列固定）
    </button>
  );
}