import type { Metadata } from "next";
import { VitalsView } from "./VitalsView";

export const metadata: Metadata = { title: "Vitals · DeadBolt" };

export default function Vitals() {
  return <VitalsView />;
}
