import Link from "next/link";

export default function Home() {
  return (
    <main className="max-w-xl mx-auto p-6 space-y-4">
      <h1 className="text-2xl font-bold">トップページ</h1>
      <p>メニューを選んでください。</p>

      <div className="flex gap-2">
        <Link href="/dashboard" className="border rounded px-3 py-2 inline-block">
          ダッシュボード
        </Link>
        <Link href="/orders" className="border rounded px-3 py-2 inline-block">
          受注一覧
        </Link>
      </div>
    </main>
  );
}