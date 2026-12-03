import type { Metadata } from "next";
import { InviteView } from "./InviteView";

export const metadata: Metadata = { title: "You've been named · DeadBolt" };

export default function Invite() {
  return <InviteView />;
}
