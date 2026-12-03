import type { Metadata } from "next";
import { ClaimView } from "./ClaimView";

export const metadata: Metadata = { title: "The reading of the will · DeadBolt" };

export default function Claim() {
  return <ClaimView />;
}
