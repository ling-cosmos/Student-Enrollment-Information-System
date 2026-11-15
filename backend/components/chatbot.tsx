"use client";
import { FormEvent, useState } from "react";
import { Bot, MessageCircle, Send, X } from "lucide-react";

type Message = { from: "bot" | "user"; text: string };
export function Chatbot() {
  const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Message[]>([{ from: "bot", text: "Hello! Ask me about students, courses, enrollment, capacity, or where to find something." }]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); const message = String(form.get("message") || "").trim(); if (!message || busy) return;
    setMessages(v => [...v, { from: "user", text: message }]); event.currentTarget.reset(); setBusy(true);
    try { const response = await fetch("/api/chatbot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }) }); const data = await response.json(); setMessages(v => [...v, { from: "bot", text: data.reply || data.error || "I could not answer that." }]); }
    catch { setMessages(v => [...v, { from: "bot", text: "The assistant is temporarily unavailable." }]); } finally { setBusy(false); }
  }
  return <div className="chatbot">{open ? <section className="chat-panel" aria-label="SEIS Assistant"><header><Bot/><div><strong>SEIS Assistant</strong><small>Read-only answers</small></div><button onClick={() => setOpen(false)} aria-label="Close"><X/></button></header><div className="chat-messages">{messages.map((m, i) => <p key={i} className={m.from}>{m.text}</p>)}</div><form onSubmit={submit}><input name="message" maxLength={300} placeholder="Ask SEIS…" required/><button disabled={busy} aria-label="Send"><Send size={18}/></button></form></section> : <button className="chat-launch" onClick={() => setOpen(true)}><MessageCircle/>Ask SEIS</button>}</div>;
}
