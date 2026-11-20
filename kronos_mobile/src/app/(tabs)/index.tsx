import React, { useState } from "react";
import { DashboardView } from "@/features/dashboard/DashboardView";

// Home = the web's /dashboard: today's P&L and open trades first.
export default function Home() {
  const [date, setDate] = useState(() => new Date());
  return <DashboardView date={date} onDate={setDate} />;
}
