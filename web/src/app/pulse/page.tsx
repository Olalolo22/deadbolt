import type { Metadata } from "next";
import { PulseView } from "./PulseView";

export const metadata: Metadata = { title: "Check in · DeadBolt" };

export default function Pulse() {
  return <PulseView />;
}
