"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/app/lib/supabaseClient";

type Note = {
  id: string;
  title: string;
  created_at: string;
};

export default function Home() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [session, setSession] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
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
    loadNotes().catch((e) => {
      console.error(e);
      setMsg("notesテーブル未作成 or RLS未設定の可能性があります");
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
    setNotes([]);
  }

  async function loadNotes() {
    setMsg("");
    const { data, error } = await supabase
      .from("notes")
      .select("id,title,created_at")
      .order("created_at", { ascending: false });

    if (error) setMsg(error.message);
    else setNotes((data ?? []) as Note[]);
  }

  async function addNote() {
    setMsg("");
    if (!title.trim()) return;

    const userId = session.user.id;

    const { error } = await supabase.from("notes").insert({
      user_id: userId,
      title,
    });

    if (error) setMsg(error.message);
    else {
      setTitle("");
      loadNotes();
    }
  }

async function deleteNote(noteId: string) {
  setMsg("");
  const userId = session.user.id;

  const { error } = await supabase
    .from("notes")
    .delete()
    .eq("id", noteId)
    .eq("user_id", userId);

  if (error) setMsg(error.message);
  else loadNotes();
}

  if (!session) {
    return (
      <main className="max-w-md mx-auto p-6 space-y-4">
        <h1 className="text-xl font-bold">ログイン</h1>

        <div className="space-y-2">
          <input
            className="w-full border rounded px-3 py-2"
            placeholder="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            className="w-full border rounded px-3 py-2"
            placeholder="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <div className="flex gap-2">
            <button className="border rounded px-3 py-2" onClick={signIn}>
              ログイン
            </button>
            <button className="border rounded px-3 py-2" onClick={signUp}>
              新規登録
            </button>
          </div>

          {msg && <p className="text-sm">{msg}</p>}
        </div>
      </main>
    );
  }

  return (
    <main className="max-w-2xl mx-auto p-6 space-y-4">
      <h1 className="text-xl font-bold">メモ</h1>

      <div className="flex gap-2">
        <input
          className="flex-1 border rounded px-3 py-2"
          placeholder="メモを入力"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button className="border rounded px-3 py-2" onClick={addNote}>
          追加
        </button>
        <button className="border rounded px-3 py-2" onClick={signOut}>
          ログアウト
        </button>
      </div>

      {msg && <p className="text-sm">{msg}</p>}

      <ul className="space-y-2">
       {notes.map((n) => (
  <li key={n.id} className="border rounded p-3 flex items-start justify-between gap-4">
    <div>
      <div className="font-semibold">{n.title}</div>
      <div className="text-xs opacity-70">
        {new Date(n.created_at).toLocaleString()}
      </div>
    </div>

    <button
      className="border rounded px-3 py-2 text-sm"
      onClick={() => deleteNote(n.id)}
    >
      削除
    </button>
  </li>
))}
      </ul>
    </main>
  );
}
