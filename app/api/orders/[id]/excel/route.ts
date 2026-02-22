import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";

type RouteParams = {
  params: Promise<{
    id: string;
  }>;
};

type OrderRow = {
  id: string;
  title?: string | null;
  client_name: string | null;
  contact_name: string | null;
  order_date: string | null;
  due_date: string | null;
  status: string | null;
  note: string | null;
  transcript_text: string | null;
  created_at: string | null;
  updated_at?: string | null;
};

function formatDateTime(value: string | null | undefined) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);

  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");

  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

function formatDateOnly(value: string | null | undefined) {
  if (!value) return "";
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;

  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function statusLabel(status: string | null | undefined) {
  if (!status) return "";
  if (status === "draft") return "draft（未確定）";
  if (status === "confirmed") return "confirmed（確定）";
  if (status === "done") return "done（出荷済み）";
  return status;
}

function safeFileName(input: string) {
  return input.replace(/[\\/:*?"<>|]/g, "_").slice(0, 30);
}

export async function GET(req: Request, { params }: RouteParams) {
  try {
    const { id: orderId } = await params;

    // 1) Bearerトークン取得
    const authHeader = req.headers.get("authorization") || req.headers.get("Authorization");
    const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;

    if (!token) {
      return NextResponse.json(
        { error: "Unauthorized", detail: "Missing bearer token" },
        { status: 401 }
      );
    }

    // 2) トークン付きSupabaseクライアント（RLS維持）
    const supabase = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        global: {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      }
    );

    // 3) ユーザー確認
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "Unauthorized", detail: userError?.message ?? "invalid token" },
        { status: 401 }
      );
    }

    // 4) 案件取得（titleも取る）
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select(`
        id,
        title,
        client_name,
        contact_name,
        order_date,
        due_date,
        status,
        note,
        transcript_text,
        created_at,
        updated_at
      `)
      .eq("id", orderId)
      .single();

    if (orderError || !order) {
      return NextResponse.json(
        { error: "Order not found", detail: orderError?.message ?? "" },
        { status: 404 }
      );
    }

    const row = order as OrderRow;

    // 5) Excel作成（A-2見た目：帳票風）
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "HyperSoft";
    workbook.lastModifiedBy = "HyperSoft";
    workbook.created = new Date();
    workbook.modified = new Date();

    const sheet = workbook.addWorksheet("案件帳票", {
      views: [{ state: "frozen", ySplit: 2, zoomScale: 95 }],
    });

    // 列幅固定（帳票っぽく）
    sheet.columns = [
      { key: "a", width: 20 }, // 項目
      { key: "b", width: 46 }, // 内容
      { key: "c", width: 20 }, // 補助欄
    ];

    // タイトル行
    sheet.mergeCells("A1:C1");
    sheet.getCell("A1").value = "受注打合せ 個別帳票";
    sheet.getRow(1).height = 28;

    // 出力情報行
    sheet.mergeCells("A2:C2");
    sheet.getCell("A2").value = `出力日時: ${formatDateTime(new Date().toISOString())}`;
    sheet.getRow(2).height = 20;

    // ヘッダ行
    sheet.getCell("A3").value = "項目";
    sheet.getCell("B3").value = "内容";
    sheet.getCell("C3").value = "備考";
    sheet.getRow(3).height = 22;

    // データ行（縦帳票）
    const rows: Array<[string, string, string]> = [
      ["案件ID", row.id ?? "", ""],
      ["案件名", row.title ?? "", ""],
      ["取引先", row.client_name ?? "", ""],
      ["担当", row.contact_name ?? "", ""],
      ["受注日", formatDateOnly(row.order_date), ""],
      ["納期", formatDateOnly(row.due_date), ""],
      ["状態", statusLabel(row.status), ""],
      ["作成日時", formatDateTime(row.created_at), ""],
      ["更新日時", formatDateTime(row.updated_at), ""],
      ["メモ", row.note ?? "", ""],
      ["文字起こし", row.transcript_text ?? "", ""],
    ];

    rows.forEach((r, i) => {
      const rowNo = 4 + i;
      sheet.getCell(`A${rowNo}`).value = r[0];
      sheet.getCell(`B${rowNo}`).value = r[1];
      sheet.getCell(`C${rowNo}`).value = r[2];

      // 行高（長文を見やすく）
      if (r[0] === "メモ") sheet.getRow(rowNo).height = 70;
      if (r[0] === "文字起こし") sheet.getRow(rowNo).height = 140;
    });

    // 共通罫線
    const softBorder = {
      top: { style: "thin" as const, color: { argb: "FFD1D5DB" } },
      left: { style: "thin" as const, color: { argb: "FFD1D5DB" } },
      bottom: { style: "thin" as const, color: { argb: "FFD1D5DB" } },
      right: { style: "thin" as const, color: { argb: "FFD1D5DB" } },
    };

    // 全体スタイル
    sheet.eachRow((excelRow) => {
      excelRow.eachCell((cell) => {
        cell.border = softBorder;
        cell.font = { name: "Meiryo UI", size: 10 };
        cell.alignment = {
          vertical: "top",
          horizontal: "left",
          wrapText: true,
        };
      });
    });

    // 1行目 タイトル（青）
    const titleCell = sheet.getCell("A1");
    titleCell.font = {
      name: "Meiryo UI",
      size: 14,
      bold: true,
      color: { argb: "FFFFFFFF" },
    };
    titleCell.alignment = { vertical: "middle", horizontal: "center" };
    titleCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1D4ED8" },
    };

    // 2行目 サブ（薄グレー）
    const subCell = sheet.getCell("A2");
    subCell.font = { name: "Meiryo UI", size: 9, color: { argb: "FF334155" } };
    subCell.alignment = { vertical: "middle", horizontal: "left" };
    subCell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE2E8F0" },
    };

    // 3行目 ヘッダ（濃色）
    ["A3", "B3", "C3"].forEach((addr) => {
      const c = sheet.getCell(addr);
      c.font = {
        name: "Meiryo UI",
        size: 10,
        bold: true,
        color: { argb: "FFFFFFFF" },
      };
      c.alignment = { vertical: "middle", horizontal: "center" };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0F172A" },
      };
    });

    // A列（項目名）を薄色で強調
    const lastDataRow = 4 + rows.length - 1;
    for (let r = 4; r <= lastDataRow; r++) {
      const c = sheet.getCell(`A${r}`);
      c.font = {
        name: "Meiryo UI",
        size: 10,
        bold: true,
        color: { argb: "FF0F172A" },
      };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF8FAFC" },
      };
    }

    // 日付・状態系を薄青で視認性アップ
    const blueHighlightRows = [8, 9, 10]; // 受注日 / 納期 / 状態
    blueHighlightRows.forEach((r) => {
      sheet.getCell(`B${r}`).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFEFF6FF" },
      };
    });

    // 状態セルだけ内容で色分け（B10）
    const statusCell = sheet.getCell("B10");
    const statusText = String(statusCell.value ?? "");
    if (statusText.includes("draft")) {
      statusCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFEDEDED" },
      };
    } else if (statusText.includes("confirmed")) {
      statusCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFDCEBFF" },
      };
    } else if (statusText.includes("done")) {
      statusCell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFDCFCE7" },
      };
    }

    // メモ / 文字起こしを色付け
    // 行番号: メモ=13, 文字起こし=14
    sheet.getCell("B13").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFFF7CC" },
    };
    sheet.getCell("B14").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFFF2B2" },
    };

    // 備考列は薄グレー背景（入力欄感）
    for (let r = 4; r <= lastDataRow; r++) {
      sheet.getCell(`C${r}`).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFFAFAFA" },
      };
    }

    // 印刷設定（A4縦）
    sheet.pageSetup = {
      paperSize: 9, // A4
      orientation: "portrait",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.4,
        right: 0.4,
        top: 0.5,
        bottom: 0.5,
        header: 0.2,
        footer: 0.2,
      },
      printTitlesRow: "1:3",
    };

    // ファイル名
    const today = new Date();
    const y = today.getFullYear();
    const m = String(today.getMonth() + 1).padStart(2, "0");
    const d = String(today.getDate()).padStart(2, "0");
    const safeTitle = safeFileName(row.title || row.client_name || "order");
    const fileName = `order_sheet_${safeTitle}_${y}${m}${d}.xlsx`;

    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Excel export error:", error);
    return NextResponse.json(
      { error: "Failed to export excel", detail: String(error) },
      { status: 500 }
    );
  }
}