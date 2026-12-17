"use client";

import { collection, doc, getDocs, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import type { Loadable } from "@/components/dashboard/use-dashboard-data";
import { BIZ_ID, db } from "@/lib/firebase";
import type { SummaryDoc } from "@/lib/pos/dashboard";
import { daysInMonth, prevMonth } from "@/lib/pos/report";

const col = (name: string) => collection(doc(db, "pos_businesses", BIZ_ID), name);
const docsOf = (snap: Awaited<ReturnType<typeof getDocs>>) => snap.docs.map((d) => d.data() as SummaryDoc);

/** Bulan yang punya data, terbaru dulu. */
export function useMonths(): Loadable<string[]> {
  const [state, setState] = useState<Loadable<string[]>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    getDocs(query(col("monthlySummaries"), where("scope", "==", "ALL")))
      .then((snap) => alive && setState({ status: "ready", data: docsOf(snap).map((d) => d.key).sort().reverse() }))
      .catch(() => alive && setState({ status: "error", retry: () => setAttempt((n) => n + 1) }));
    return () => {
      alive = false;
    };
  }, [attempt]);
  return state;
}

export interface MonthData {
  monthly: SummaryDoc[]; // bulan ini + bulan lalu, semua scope
  daily: SummaryDoc[]; // tiap hari bulan ini + bulan lalu, semua scope
}

export function useMonthData(month: string | null) {
  const [state, setState] = useState<{ month: string; v: Loadable<MonthData> } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!month) return;
    let alive = true;
    const prev = prevMonth(month);
    const set = (v: Loadable<MonthData>) => alive && setState({ month, v });
    Promise.all([
      getDocs(query(col("monthlySummaries"), where("key", "in", [month, prev]))),
      getDocs(query(col("dailySummaries"), where("key", ">=", `${prev}-01`), where("key", "<=", `${month}-${daysInMonth(month)}`))),
    ])
      .then(([m, d]) => set({ status: "ready", data: { monthly: docsOf(m), daily: docsOf(d) } }))
      .catch(() => set({ status: "error", retry: () => setAttempt((n) => n + 1) }));
    return () => {
      alive = false;
    };
  }, [month, attempt]);
  return state && state.month === month ? state.v : ({ status: "loading" } as Loadable<MonthData>);
}
