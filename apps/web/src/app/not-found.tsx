import Link from "next/link";
import { BoardNotice } from "@/components/foyer/BoardNotice";
import { buttonClass } from "@/components/ui";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <BoardNotice lines={["404", "wro*ng s*cre*en"]} title="Page not found">
      <p>There is no page at this address.</p>
      <Link href="/" className={buttonClass()}>
        See what&apos;s on
      </Link>
    </BoardNotice>
  );
}
