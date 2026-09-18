"use client";
import { useState } from "react";
export function ReportButton({ letterId }: { letterId: string }) {
  const [done, setDone] = useState(false);
  async function report() {
    if (!window.confirm("Report this public letter for review?")) return;
    const response = await fetch("/api/reports", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ letterId, reason:"other" }) });
    if (response.ok) setDone(true);
  }
  return <button className="text-button" disabled={done} onClick={report}>{done ? "Reported—thank you" : "Report"}</button>;
}
